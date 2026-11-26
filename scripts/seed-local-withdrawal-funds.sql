-- Run through seed-local-withdrawal-funds.ps1 against the local Supabase stack.
-- A fixture sale exercises the same withdrawal calculations as a paid sale.
with seeded as (
  insert into public.funeral_service_requests (
    id, "requesterId", "shopId", "shopName", "productName", "deceasedFullName",
    "requestType", "productPrice", status, "paymentOption", "paymentAmount",
    "paymentVerifiedAt", "completedAt", "paymentProvider", "providerReferenceId",
    "providerCurrency", "providerLivemode", "providerStatus", "providerPaymentCompletedAt",
    "commissionRate", "commissionAmount", "shopNetAmount", "commissionStatus"
  )
  select
    md5('lifecycle-local-withdrawal-fixture:' || shop.id::text)::uuid,
    shop.id, shop.id, shop."shopName", 'Test withdrawal funds', 'Local test fixture',
    'custom_casket', 285714.29, 'completed', 'full', 285714.29,
    now(), now(), 'xendit', 'local-withdrawal-fixture-' || shop.id::text,
    'PHP', false, 'PAID', now(), 0.30, 85714.29, 200000.00, 'completed'
  from public.funeral_shops shop
  on conflict (id) do nothing
  returning "shopId"
)
select count(*) as shops_credited, 200000.00 as test_credit_php_per_shop
from seeded;
