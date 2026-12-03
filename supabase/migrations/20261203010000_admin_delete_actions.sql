-- Use the same guarded shop deletion for shop owners and administrators.
-- Shop history, requests, payments, and conversations remain linked for auditability.

create or replace function private.shop_deletion_for(p_shop_id uuid, p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  shop_status text;
  blockers jsonb;
begin
  if p_shop_id is null then
    raise exception 'Select a funeral shop to delete.' using errcode = '22023';
  end if;
  if p_confirmation is not null and p_confirmation <> 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;

  if p_confirmation = 'DELETE' then
    select s.status into shop_status from public.funeral_shops s where s.id = p_shop_id for update;
  else
    select s.status into shop_status from public.funeral_shops s where s.id = p_shop_id;
  end if;
  if not found then
    raise exception 'No funeral shop was found for this account.' using errcode = 'P0002';
  end if;
  if shop_status = 'deleted' then
    return jsonb_build_object('deleted', true, 'blockers', null);
  end if;

  with requests as materialized (
    select r.* from public.funeral_service_requests r where r."shopId" = p_shop_id
  ), withdrawals as materialized (
    select w.amount, w.status, w."payoutId" from public.shop_withdrawals w where w."shopId" = p_shop_id
  ), active_withdrawals as (
    select w.* from withdrawals w
    where lower(coalesce(w.status, '')) not in ('failed', 'cancelled', 'canceled', 'reversed')
  ), paid_sales as (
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
      select count(*) from public.cash_service_bookings b where b.shop_id = p_shop_id and b.status = 'reserved'
    ),
    'pendingPayments', (
      select count(*) from public.shop_payments p where p."shopId" = p_shop_id and lower(p.status) = 'pending'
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
      select b.available from public.shop_commission_balances b where b.shop_id = p_shop_id
    ), 0))
  ) into blockers;

  if p_confirmation is null or exists (
    select 1 from jsonb_each_text(blockers) entry where entry.value::numeric > 0
  ) then
    return jsonb_build_object('deleted', false, 'blockers', blockers);
  end if;

  update public.funeral_shops set status = 'deleted', "updatedAt" = now() where id = p_shop_id;
  update public.funeral_products set active = false where "shopId" = p_shop_id and active;
  return jsonb_build_object('deleted', true, 'blockers', null);
end;
$$;

revoke all on function private.shop_deletion_for(uuid, text) from public, anon, authenticated;

-- Keep the existing owner flow on the shared deletion checks.
create or replace function private.shop_deletion(p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_shop_id uuid := auth.uid();
begin
  if owner_shop_id is null then
    raise exception 'Sign in to manage your shop.' using errcode = '42501';
  end if;
  return private.shop_deletion_for(owner_shop_id, p_confirmation);
end;
$$;

create or replace function private.admin_delete_funeral_shop(p_shop_id uuid, p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
  result jsonb;
begin
  if actor_id is null then
    raise exception 'Sign in to System Admin and try again.' using errcode = '42501';
  end if;

  select profile.role into actor_role
  from public.users profile
  where profile.id = actor_id and not coalesce(profile.disabled, false)
  for share;

  if actor_role is null or actor_role not in ('admin', 'super_admin') then
    raise exception 'You do not have permission to delete funeral shops.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.sessions session
    where session.user_id = actor_id
      and session.id = nullif(auth.jwt()->>'session_id', '')::uuid
      and (session.not_after is null or session.not_after > now())
    for share
  ) then
    raise exception 'Sign in to System Admin again before deleting a funeral shop.' using errcode = '42501';
  end if;
  if p_confirmation is not null and p_confirmation <> 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;

  result := private.shop_deletion_for(p_shop_id, p_confirmation);
  if (result->>'deleted')::boolean then
    insert into public.admin_audit_logs ("adminId", action, "targetType", "targetId", summary, metadata)
    values (
      actor_id,
      'funeral_shop_deleted',
      'funeral_shop',
      p_shop_id::text,
      'Deleted a funeral shop after checking for active services and outstanding balances.',
      jsonb_build_object('source', 'database_rpc', 'blockersChecked', true)
    );
  end if;
  return result;
end;
$$;

revoke all on function private.admin_delete_funeral_shop(uuid, text) from public, anon;
grant execute on function private.admin_delete_funeral_shop(uuid, text) to authenticated;

create or replace function public.admin_delete_funeral_shop(p_shop_id uuid, p_confirmation text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.admin_delete_funeral_shop(p_shop_id, p_confirmation);
$$;

revoke all on function public.admin_delete_funeral_shop(uuid, text) from public, anon;
grant execute on function public.admin_delete_funeral_shop(uuid, text) to authenticated;

-- The admin products screen may remove catalog rows, while normal owners keep
-- their existing delete permission.
drop policy if exists "Shop owners can delete their products" on public.funeral_products;
drop policy if exists "Admins and shop owners can delete funeral products" on public.funeral_products;
create policy "Admins and shop owners can delete funeral products"
  on public.funeral_products for delete to authenticated
  using (
    "shopId" = (select auth.uid())
    or public.current_user_can_manage_users()
  );

notify pgrst, 'reload schema';
