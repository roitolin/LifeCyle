-- Allow the data API to read the ledger through its existing shop-owner RLS policy.
grant select on table public.shop_withdrawals to authenticated;

notify pgrst, 'reload schema';
