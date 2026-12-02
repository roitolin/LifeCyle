create or replace function private.shop_deletion(p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_shop_id uuid := auth.uid();
  shop_status text;
  blockers jsonb;
begin
  if owner_shop_id is null then
    raise exception 'Sign in to manage your shop.' using errcode = '42501';
  end if;
  if p_confirmation is not null and p_confirmation <> 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;

  if p_confirmation = 'DELETE' then
    select s.status into shop_status from public.funeral_shops s where s.id = owner_shop_id for update;
  else
    select s.status into shop_status from public.funeral_shops s where s.id = owner_shop_id;
  end if;
  if not found then
    raise exception 'No shop is registered to this account.' using errcode = 'P0002';
  end if;
  if shop_status = 'deleted' then
    return jsonb_build_object('deleted', true, 'blockers', null);
  end if;

  with requests as materialized (
    select r.* from public.funeral_service_requests r where r."shopId" = owner_shop_id
  ), withdrawals as materialized (
    select w.amount, w.status, w."payoutId" from public.shop_withdrawals w where w."shopId" = owner_shop_id
  ), active_withdrawals as (
    select w.* from withdrawals w
    where lower(coalesce(w.status, '')) not in ('failed', 'cancelled', 'canceled', 'reversed')
  ), paid_sales as (
    -- Match the withdrawal endpoint's settled-sale and legacy payout calculations.
    select r."payoutId", r."payoutStatus",
      case when coalesce(r."payoutAmount", r."shopNetAmount", 0) > 0
        then round(coalesce(r."payoutAmount", r."shopNetAmount")::numeric, 2)
        else greatest(0, round(amount.gross - round(amount.gross * 0.30, 2), 2))
      end as shop_share
    from requests r
    cross join lateral (
      select coalesce(nullif(r."paymentAmount", 0),
        case when r."paymentOption" = 'downpayment' then r."downpaymentAmountSnapshot"
          else coalesce(r."productFullPrice", r."productPrice") end, 0)::numeric as gross
    ) amount
    where nullif(r."cashBookingStatus", '') is null and (
      lower(r.status) in ('payment_verified', 'awaiting_customer_confirmation', 'completed')
      or (
        (r."paymentVerifiedAt" is not null or r."providerPaymentCompletedAt" is not null)
        and (lower(r."paymentProvider") = 'xendit' or r."providerPaymentCompletedAt" is not null or r."shopNetAmount" > 0)
      )
    )
  )
  select jsonb_build_object(
    'activeServices', (
      select count(*) from requests r
      where lower(coalesce(r.status, '')) not in ('completed', 'declined_by_shop', 'cancelled_by_requester')
    ),
    'pendingCashBookings', (
      select count(*) from public.cash_service_bookings b where b.shop_id = owner_shop_id and b.status = 'reserved'
    ),
    'pendingPayments', (
      select count(*) from public.shop_payments p where p."shopId" = owner_shop_id and lower(p.status) = 'pending'
    ),
    'pendingWithdrawals', (
      select count(*) from withdrawals w
      where lower(coalesce(w.status, '')) not in ('transferred', 'succeeded', 'completed', 'paid', 'failed', 'cancelled', 'canceled', 'reversed')
    ) + (
      select count(*) from requests r
      where lower(r."payoutStatus") in ('pending', 'in_progress', 'requested', 'processing')
        and not exists (select 1 from withdrawals w where w."payoutId" = r."payoutId")
    ),
    'withdrawableBalance', greatest(0, round(
      coalesce((select sum(s.shop_share) from paid_sales s), 0)
      - coalesce((select sum(w.amount)::numeric from active_withdrawals w), 0)
      - coalesce((
        select sum(s.shop_share) from paid_sales s
        where nullif(s."payoutId"::text, '') is not null
          and lower(coalesce(s."payoutStatus", '')) not in ('failed', 'cancelled', 'canceled', 'reversed')
          and not exists (select 1 from active_withdrawals w where w."payoutId" = s."payoutId")
      ), 0), 2)),
    'prepaidCommissionBalance', greatest(0, coalesce((
      select b.available from public.shop_commission_balances b where b.shop_id = owner_shop_id
    ), 0))
  ) into blockers;

  if p_confirmation is null or exists (
    select 1 from jsonb_each_text(blockers) entry where entry.value::numeric > 0
  ) then
    return jsonb_build_object('deleted', false, 'blockers', blockers);
  end if;

  -- Keep historical transactions and conversations linked to their original shop.
  update public.funeral_shops set status = 'deleted', "updatedAt" = now() where id = owner_shop_id;
  update public.funeral_products set active = false where "shopId" = owner_shop_id and active;
  return jsonb_build_object('deleted', true, 'blockers', null);
end;
$$;

create or replace function public.shop_deletion(p_confirmation text default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.shop_deletion(p_confirmation);
$$;

revoke all on function private.shop_deletion(text), public.shop_deletion(text) from public, anon;
grant execute on function private.shop_deletion(text), public.shop_deletion(text) to authenticated;

create or replace function private.protect_deleted_shop_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'deleted' and new.status is distinct from old.status then
    raise exception 'A deleted shop cannot be reopened.' using errcode = '23514';
  end if;
  if new.status = 'deleted' and old.status is distinct from new.status and current_user <> 'postgres' then
    raise exception 'Use the Shop Center deletion flow.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger protect_deleted_shop_status before update of status on public.funeral_shops
for each row execute function private.protect_deleted_shop_status();

create or replace function private.require_open_shop_for_new_work()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  shop_status text;
begin
  -- Share the shop row lock with the deletion RPC so new obligations cannot slip in.
  select s.status into shop_status from public.funeral_shops s
  where s.id = (to_jsonb(new)->>tg_argv[0])::uuid
  for share;
  if shop_status = 'deleted' then
    raise exception 'This funeral shop has been deleted.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_deleted_shop_status(), private.require_open_shop_for_new_work()
  from public, anon, authenticated;

create trigger require_open_shop_for_service_request before insert on public.funeral_service_requests
for each row execute function private.require_open_shop_for_new_work('shopId');
create trigger require_open_shop_for_withdrawal before insert on public.shop_withdrawals
for each row execute function private.require_open_shop_for_new_work('shopId');
create trigger require_open_shop_for_payment before insert on public.shop_payments
for each row execute function private.require_open_shop_for_new_work('shopId');
create trigger require_open_shop_for_cash_booking before insert on public.cash_service_bookings
for each row execute function private.require_open_shop_for_new_work('shop_id');
create trigger require_open_shop_for_commission_topup before insert on public.shop_commission_topups
for each row execute function private.require_open_shop_for_new_work('shop_id');
create trigger require_open_shop_for_new_listing before insert on public.funeral_products
for each row execute function private.require_open_shop_for_new_work('shopId');
create trigger require_open_shop_for_relisted_product before update of active, "shopId" on public.funeral_products
for each row when (new.active and (old.active is distinct from new.active or old."shopId" is distinct from new."shopId"))
execute function private.require_open_shop_for_new_work('shopId');
create trigger require_open_shop_for_reopened_service before update of status on public.funeral_service_requests
for each row when (
  old.status in ('completed', 'declined_by_shop', 'cancelled_by_requester')
  and new.status is distinct from old.status
  and coalesce(new.status, '') not in ('completed', 'declined_by_shop', 'cancelled_by_requester')
) execute function private.require_open_shop_for_new_work('shopId');
create trigger require_open_shop_for_legacy_payout before update of "payoutStatus" on public.funeral_service_requests
for each row when (
  new."payoutStatus" is distinct from old."payoutStatus"
  and new."payoutStatus" in ('pending', 'in_progress', 'requested', 'processing')
) execute function private.require_open_shop_for_new_work('shopId');
