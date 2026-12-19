set local lock_timeout = '3s';

create table public.service_vat_settings (
  id smallint primary key check (id = 1),
  rate numeric check (rate between 0 and 100 and rate = round(rate, 2))
);

-- NULL until an administrator sets the first rate. Zero explicitly records no VAT.
insert into public.service_vat_settings (id) values (1);

alter table public.service_vat_settings enable row level security;
revoke all on public.service_vat_settings from public, anon, authenticated;
grant select, update (rate) on public.service_vat_settings to authenticated;

create policy "Signed-in users can read the service VAT rate"
  on public.service_vat_settings for select to authenticated using (true);

create policy "Admins can set the service VAT rate"
  on public.service_vat_settings for update to authenticated
  using ((select public.current_user_can_manage_app_settings()))
  with check (rate is not null and (select public.current_user_can_manage_app_settings()));

alter table public.funeral_service_requests add column "serviceVatRate" numeric(5, 2);

comment on column public.funeral_service_requests."serviceVatRate" is
  'Platform VAT percentage at acceptance. NULL for requests without a recorded rate.';
comment on column public.funeral_service_requests."serviceVatAmount" is
  'VAT included in the full service price at acceptance. NULL means unrecorded.';

create or replace function public.protect_service_request_vat()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  full_price numeric;
begin
  if tg_op = 'UPDATE' then
    -- The earlier enforce_funeral_service_request_flow trigger resolves the agreed
    -- price and normalizes accepted_by_shop to awaiting_payment before this runs.
    if old.status = 'pending_shop_acceptance' and new.status = 'awaiting_payment' then
      select rate into strict new."serviceVatRate" from public.service_vat_settings where id = 1;
      full_price := case when new."requestType" = 'catalog_product'
        then coalesce(nullif(new."productFullPrice", 0), new."paymentAmount")
        else new."paymentAmount" end;
      -- Also replaces any per-request amount sent by older app versions.
      new."serviceVatAmount" := round(full_price * new."serviceVatRate" / (100 + new."serviceVatRate"), 2);
      return new;
    end if;
    if new."serviceVatRate" is not distinct from old."serviceVatRate"
       and new."serviceVatAmount" is not distinct from old."serviceVatAmount" then
      return new;
    end if;
  elsif new."serviceVatRate" is null and new."serviceVatAmount" is null then
    return new;
  end if;

  raise exception 'Service VAT is calculated automatically at acceptance.' using errcode = '42501';
end;
$$;

drop trigger protect_service_request_vat on public.funeral_service_requests;
create trigger protect_service_request_vat
before insert or update of status, "serviceVatAmount", "serviceVatRate" on public.funeral_service_requests
for each row execute function public.protect_service_request_vat();

notify pgrst, 'reload schema';
