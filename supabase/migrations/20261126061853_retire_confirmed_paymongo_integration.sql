-- Remove the retired PayMongo objects from projects that still have them.
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $migration$
begin
  if to_regclass('public.paymongo_webhook_events') is not null then
    lock table public.paymongo_webhook_events in access exclusive mode;
    if exists (select 1 from public.paymongo_webhook_events) then
      raise exception 'PayMongo shop webhook events still exist.';
    end if;
  end if;

  if to_regclass('public.paymongo_service_webhook_events') is not null then
    lock table public.paymongo_service_webhook_events in access exclusive mode;
    if exists (select 1 from public.paymongo_service_webhook_events) then
      raise exception 'PayMongo service webhook events still exist.';
    end if;
  end if;

  if exists (select 1 from public.shop_payments where lower("paymentProvider") = 'paymongo')
    or exists (select 1 from public.funeral_service_requests where lower("paymentProvider") = 'paymongo') then
    raise exception 'PayMongo payment records still exist.';
  end if;
end;
$migration$;

drop function if exists public.complete_paymongo_shop_payment(text, text, text, text, text, bigint, boolean, text);
drop function if exists public.complete_paymongo_service_payment(text, text, text, text, text, bigint, boolean, text);
drop index if exists public.shop_payments_paymongo_pending_per_shop;
drop table if exists public.paymongo_webhook_events;
drop table if exists public.paymongo_service_webhook_events;

notify pgrst, 'reload schema';
