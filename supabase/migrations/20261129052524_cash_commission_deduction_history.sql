begin;

alter table public.cash_service_bookings
  add column deduction_notice_seen_at timestamptz;

-- The existing cash ledger stays authoritative. Shops can read only the
-- collected deduction fields for their own bookings and mark the notice seen.
grant select (request_id, shop_id, commission, status, payment_option, receipt_number,
  collected_at, deduction_notice_seen_at) on public.cash_service_bookings to authenticated;
grant update (deduction_notice_seen_at) on public.cash_service_bookings to authenticated;

create policy "Shops can read their collected cash deductions"
  on public.cash_service_bookings for select to authenticated
  using (shop_id = (select auth.uid()) and status = 'collected');

create policy "Shops can mark their cash deduction notice seen"
  on public.cash_service_bookings for update to authenticated
  using (shop_id = (select auth.uid()) and status = 'collected' and deduction_notice_seen_at is null)
  with check (shop_id = (select auth.uid()) and status = 'collected' and deduction_notice_seen_at is not null);

create index cash_service_bookings_collected_history_idx
  on public.cash_service_bookings (shop_id, collected_at desc, request_id)
  where status = 'collected';

create index cash_service_bookings_unseen_deduction_idx
  on public.cash_service_bookings (shop_id)
  where status = 'collected' and deduction_notice_seen_at is null;

-- Updating and summing in one statement lets only one opener receive each
-- deduction, even when the shop opens Withdrawals on two devices at once.
create function public.claim_cash_deduction_notice(p_shop_id uuid)
returns numeric
language sql
security invoker
set search_path = ''
as $$
  with claimed as (
    update public.cash_service_bookings
    set deduction_notice_seen_at = now()
    where shop_id = p_shop_id and shop_id = (select auth.uid())
      and status = 'collected' and deduction_notice_seen_at is null
    returning commission
  )
  select coalesce(sum(commission), 0) from claimed;
$$;

revoke all on function public.claim_cash_deduction_notice(uuid) from public, anon, authenticated;
grant execute on function public.claim_cash_deduction_notice(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
