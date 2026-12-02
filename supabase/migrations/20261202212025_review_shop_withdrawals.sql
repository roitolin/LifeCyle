alter table public.shop_withdrawals
  add column "withdrawalDay" date,
  add column "providerStatus" text,
  add column "confirmedAt" timestamptz,
  add column "confirmedBy" uuid references public.users(id) on delete set null,
  add column "serviceRequestId" uuid references public.funeral_service_requests(id) on delete set null,
  add constraint shop_withdrawals_daily_amount_cap
    check ("withdrawalDay" is null or amount <= 100000);

-- Preserve historical entries, including earlier days with multiple withdrawals.
create unique index shop_withdrawals_one_per_manila_day
  on public.shop_withdrawals ("shopId", "withdrawalDay")
  where "withdrawalDay" is not null;

create function public.reserve_shop_withdrawal(
  p_shop_id uuid,
  p_amount numeric,
  p_channel_code text,
  p_reference_id text,
  p_reference_no text,
  p_service_request_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  shop_status text;
  business_day date;
  requested_at timestamptz;
  day_start timestamptz;
  day_end timestamptz;
  receiver public.funeral_shop_payout_accounts%rowtype;
  withdrawal public.shop_withdrawals%rowtype;
  sale_payout_id text;
  sale_payout_status text;
  sale_amount numeric;
  available_amount numeric;
  requested_amount numeric := p_amount;
begin
  -- Serialize reservations for this shop, including requests on either side of midnight.
  select s.status into shop_status
  from public.funeral_shops s where s.id = p_shop_id for update;
  if not found or shop_status = 'deleted' then
    raise exception 'This shop cannot request withdrawals.' using errcode = '42501';
  end if;

  if p_service_request_id is not null then
    select w.* into withdrawal from public.shop_withdrawals w
    where w."shopId" = p_shop_id and w."serviceRequestId" = p_service_request_id
      and w.status not in ('failed', 'cancelled', 'canceled', 'reversed')
    order by w."createdAt" desc limit 1;
    if found then
      return jsonb_build_object('alreadyInitiated', true, 'id', withdrawal.id,
        'payoutId', withdrawal."payoutId", 'payoutStatus', withdrawal.status,
        'referenceNo', withdrawal."referenceNo", 'payoutAmount', withdrawal.amount);
    end if;

    select r."payoutId", r."payoutStatus" into sale_payout_id, sale_payout_status
    from public.funeral_service_requests r
    where r.id = p_service_request_id and r."shopId" = p_shop_id for update;
    if not found then
      raise exception 'This sale was not found for your shop.' using errcode = 'P0002';
    end if;
    if (sale_payout_id is not null or sale_payout_status = 'succeeded')
        and lower(coalesce(sale_payout_status, 'pending')) not in ('failed', 'cancelled', 'canceled', 'reversed') then
      select w.* into withdrawal from public.shop_withdrawals w
      where w."shopId" = p_shop_id and w."payoutId" = sale_payout_id
      order by w."createdAt" desc limit 1;
      return jsonb_build_object('alreadyInitiated', true, 'id', withdrawal.id,
        'payoutId', sale_payout_id, 'payoutStatus',
        coalesce(withdrawal.status, case when sale_payout_status = 'succeeded' then 'transferred' else 'in_progress' end),
        'referenceNo', withdrawal."referenceNo", 'payoutAmount', withdrawal.amount);
    end if;
  end if;

  requested_at := clock_timestamp();
  business_day := (requested_at at time zone 'Asia/Manila')::date;
  day_start := business_day::timestamp at time zone 'Asia/Manila';
  day_end := (business_day + 1)::timestamp at time zone 'Asia/Manila';
  if exists (
    select 1 from public.shop_withdrawals w where w."shopId" = p_shop_id
      and w."createdAt" >= day_start and w."createdAt" < day_end
  ) then
    raise exception 'You already requested a withdrawal today. You can request another after midnight Philippine time.'
      using errcode = '23505';
  end if;

  select a.* into receiver from public.funeral_shop_payout_accounts a
  where a."shopId" = p_shop_id and a.active and a."verifiedByAdmin"
    and a."channelCode" in ('PH_BDO', 'PH_BPI', 'PH_UBP', 'PH_METROBANK',
      'PH_LANDBANK', 'PH_PNB', 'PH_RCBC', 'PH_CHINABANK', 'PH_SECURITYBANK')
    and (nullif(p_channel_code, '') is null or a."channelCode" = p_channel_code)
  order by a."verifiedAt" desc nulls last, a."createdAt" desc
  limit 1 for share;
  if not found then
    raise exception 'Add an active bank payout method and have an administrator verify it first.'
      using errcode = '23514';
  end if;

  with paid_sales as materialized (
    select r.id, r."payoutId", r."payoutStatus",
      case
        when coalesce(r."payoutAmount", r."shopNetAmount", 0) > 0
          then round(coalesce(r."payoutAmount", r."shopNetAmount")::numeric, 2)
        else greatest(0, round(payment.gross - round(payment.gross * 0.30, 2), 2))
      end as shop_share
    from public.funeral_service_requests r
    cross join lateral (
      select coalesce(nullif(r."paymentAmount", 0),
        case when r."paymentOption" = 'downpayment' then r."downpaymentAmountSnapshot"
        else coalesce(r."productFullPrice", r."productPrice") end, 0)::numeric as gross
    ) payment
    where r."shopId" = p_shop_id and nullif(r."cashBookingStatus", '') is null
      and (lower(r.status) in ('payment_verified', 'awaiting_customer_confirmation', 'completed')
        or ((r."paymentVerifiedAt" is not null or r."providerPaymentCompletedAt" is not null)
          and (lower(r."paymentProvider") = 'xendit' or r."providerPaymentCompletedAt" is not null or r."shopNetAmount" > 0)))
  ), held_withdrawals as materialized (
    select w.amount, w."payoutId" from public.shop_withdrawals w
    where w."shopId" = p_shop_id and w.status not in ('failed', 'cancelled', 'canceled', 'reversed')
  )
  select greatest(0, coalesce(sum(s.shop_share), 0)
    - coalesce((select sum(w.amount) from held_withdrawals w), 0)
    - coalesce(sum(s.shop_share) filter (
      where s."payoutId" is not null
        and lower(coalesce(s."payoutStatus", '')) not in ('failed', 'cancelled', 'canceled', 'reversed')
        and not exists (select 1 from held_withdrawals w where w."payoutId" = s."payoutId")
    ), 0)),
    max(s.shop_share) filter (where s.id = p_service_request_id)
  into available_amount, sale_amount
  from paid_sales s;

  if p_service_request_id is not null then
    if sale_amount is null or sale_amount <= 0 then
      raise exception 'Only paid service sales are available to withdraw.' using errcode = '23514';
    end if;
    requested_amount := sale_amount;
  end if;
  if requested_amount is null or requested_amount <= 0 or requested_amount <> round(requested_amount, 2) then
    raise exception 'Enter a positive withdrawal amount with up to two decimal places.' using errcode = '22023';
  end if;
  if requested_amount > 100000 then
    raise exception 'The maximum withdrawal is ₱100,000 per day.' using errcode = '22023';
  end if;
  if requested_amount > available_amount then
    raise exception 'The amount exceeds your available withdrawal balance of ₱%.', to_char(available_amount, 'FM999999999999990.00')
      using errcode = '23514';
  end if;

  insert into public.shop_withdrawals (
    "shopId", amount, "channelCode", "accountName", "accountNumber", "referenceNo",
    "payoutReferenceId", status, "providerStatus", "withdrawalDay", "serviceRequestId", "createdAt", "updatedAt"
  ) values (
    p_shop_id, requested_amount, receiver."channelCode", receiver."accountName", receiver."accountNumber",
    p_reference_no, p_reference_id, 'in_progress', 'pending', business_day, p_service_request_id,
    requested_at, requested_at
  ) returning * into withdrawal;

  if p_service_request_id is not null then
    update public.funeral_service_requests
      set "payoutStatus" = 'pending', "payoutFailureCode" = null, "payoutId" = null,
        "payoutReferenceId" = p_reference_id, "payoutAmount" = requested_amount,
        "payoutChannelCode" = receiver."channelCode", "payoutCompletedAt" = null, "updatedAt" = now()
      where id = p_service_request_id;
  end if;
  return jsonb_build_object('alreadyInitiated', false, 'id', withdrawal.id,
    'payoutStatus', withdrawal.status, 'referenceNo', withdrawal."referenceNo", 'payoutAmount', withdrawal.amount,
    'createdAt', withdrawal."createdAt", 'withdrawalDay', withdrawal."withdrawalDay",
    'channelCode', withdrawal."channelCode", 'accountName', withdrawal."accountName",
    'accountNumber', withdrawal."accountNumber");
end;
$$;

create function public.record_shop_withdrawal_provider_status(
  p_reference_id text, p_payout_id text, p_provider_status text, p_amount numeric,
  p_failure_code text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  withdrawal public.shop_withdrawals%rowtype;
  provider_status text := lower(p_provider_status);
begin
  select w.* into withdrawal from public.shop_withdrawals w
  where w."payoutReferenceId" = p_reference_id for update;
  if not found then return null; end if;

  if p_amount is distinct from withdrawal.amount
      or (p_payout_id is not null and withdrawal."payoutId" is not null and withdrawal."payoutId" <> p_payout_id) then
    raise exception 'The payout does not match the stored withdrawal.' using errcode = '23514';
  end if;
  if provider_status is null or provider_status not in ('pending', 'succeeded', 'failed', 'cancelled', 'reversed')
      or (provider_status in ('succeeded', 'reversed') and p_payout_id is null) then
    raise exception 'Invalid withdrawal provider status.' using errcode = '22023';
  end if;
  -- A creation response and the webhook can arrive in either order.
  if withdrawal."providerStatus" = 'reversed'
      or (withdrawal."providerStatus" = 'succeeded' and provider_status <> 'reversed')
      or (withdrawal."providerStatus" in ('failed', 'cancelled') and provider_status = 'pending') then
    return jsonb_build_object('id', withdrawal.id, 'payoutStatus', withdrawal.status);
  end if;

  update public.shop_withdrawals w
  set "payoutId" = coalesce(p_payout_id, w."payoutId"), "providerStatus" = provider_status,
    status = case
      when provider_status in ('failed', 'cancelled', 'reversed') then provider_status
      when provider_status = 'succeeded' and w.status in ('failed', 'cancelled') then 'in_progress'
      else w.status
    end,
    "failureCode" = p_failure_code,
    "completedAt" = case when provider_status = 'succeeded' then coalesce(w."completedAt", now()) else w."completedAt" end,
    "updatedAt" = now()
  where w.id = withdrawal.id returning * into withdrawal;

  if withdrawal."serviceRequestId" is not null then
    update public.funeral_service_requests
      set "payoutId" = withdrawal."payoutId", "payoutFailureCode" = withdrawal."failureCode",
        "payoutStatus" = case when provider_status in ('failed', 'cancelled', 'reversed') then 'failed' else 'pending' end,
        "updatedAt" = now()
      where id = withdrawal."serviceRequestId" and "payoutReferenceId" = p_reference_id;
  end if;
  return jsonb_build_object('id', withdrawal.id, 'payoutStatus', withdrawal.status);
end;
$$;

create function private.confirm_shop_withdrawal(p_withdrawal_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  withdrawal public.shop_withdrawals%rowtype;
begin
  if not public.current_user_can_manage_app_settings() then
    raise exception 'Only administrators can confirm shop withdrawals.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.sessions s
    where s.user_id = auth.uid() and s.id = nullif(auth.jwt()->>'session_id', '')::uuid
      and (s.not_after is null or s.not_after > now())
    for share
  ) then
    raise exception 'Sign in to System Admin again before confirming a withdrawal.' using errcode = '42501';
  end if;
  select w.* into withdrawal from public.shop_withdrawals w where w.id = p_withdrawal_id for update;
  if not found then raise exception 'Withdrawal not found.' using errcode = 'P0002'; end if;
  if withdrawal.status = 'transferred' and withdrawal."confirmedAt" is not null then
    return withdrawal."confirmedAt";
  end if;
  if withdrawal.status <> 'in_progress' or withdrawal."providerStatus" is distinct from 'succeeded' then
    raise exception 'Only successful provider payouts can be confirmed.' using errcode = '23514';
  end if;

  update public.shop_withdrawals
    set status = 'transferred', "confirmedAt" = now(), "confirmedBy" = auth.uid(), "updatedAt" = now()
    where id = p_withdrawal_id returning * into withdrawal;
  insert into public.admin_audit_logs ("adminId", action, "targetType", "targetId", summary)
    values (auth.uid(), 'shop_withdrawal_confirmed', 'shop_withdrawal', p_withdrawal_id::text,
      'Confirmed shop withdrawal ' || withdrawal."referenceNo" || ' as transferred.');
  if withdrawal."serviceRequestId" is not null then
    update public.funeral_service_requests
      set "payoutStatus" = 'succeeded', "payoutCompletedAt" = withdrawal."completedAt", "updatedAt" = now()
      where id = withdrawal."serviceRequestId" and "payoutReferenceId" = withdrawal."payoutReferenceId";
  end if;
  return withdrawal."confirmedAt";
end;
$$;

create function private.list_shop_withdrawal_reviews(p_offset integer, p_needs_review boolean)
returns table (
  id uuid, "shopName" text, amount numeric, "referenceNo" text, "payoutId" text,
  status text, "providerStatus" text, "createdAt" timestamptz, "confirmedAt" timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.current_user_can_manage_app_settings() then
    raise exception 'Only administrators can review shop withdrawals.' using errcode = '42501';
  end if;
  return query
    select w.id, s."shopName", w.amount, w."referenceNo", w."payoutId",
      w.status, w."providerStatus", w."createdAt", w."confirmedAt"
    from public.shop_withdrawals w join public.funeral_shops s on s.id = w."shopId"
    where not coalesce(p_needs_review, false) or (w.status = 'in_progress' and w."providerStatus" = 'succeeded')
    order by w."createdAt" desc, w.id desc
    limit 51 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create function public.confirm_shop_withdrawal(p_withdrawal_id uuid)
returns timestamptz
language sql security invoker set search_path = ''
as $$ select private.confirm_shop_withdrawal(p_withdrawal_id); $$;

create function public.list_shop_withdrawal_reviews(p_offset integer default 0, p_needs_review boolean default false)
returns table (
  id uuid, "shopName" text, amount numeric, "referenceNo" text, "payoutId" text,
  status text, "providerStatus" text, "createdAt" timestamptz, "confirmedAt" timestamptz
)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_shop_withdrawal_reviews(p_offset, p_needs_review); $$;

revoke all on function public.reserve_shop_withdrawal(uuid, numeric, text, text, text, uuid),
  public.record_shop_withdrawal_provider_status(text, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.reserve_shop_withdrawal(uuid, numeric, text, text, text, uuid),
  public.record_shop_withdrawal_provider_status(text, text, text, numeric, text) to service_role;

revoke all on function private.confirm_shop_withdrawal(uuid), public.confirm_shop_withdrawal(uuid),
  private.list_shop_withdrawal_reviews(integer, boolean), public.list_shop_withdrawal_reviews(integer, boolean)
  from public, anon, authenticated;
grant execute on function private.confirm_shop_withdrawal(uuid), public.confirm_shop_withdrawal(uuid),
  private.list_shop_withdrawal_reviews(integer, boolean), public.list_shop_withdrawal_reviews(integer, boolean)
  to authenticated;

notify pgrst, 'reload schema';
