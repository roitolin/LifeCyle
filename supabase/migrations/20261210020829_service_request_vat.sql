set local lock_timeout = '3s';

alter table public.funeral_service_requests
  add column "serviceVatAmount" numeric(14, 2);

comment on column public.funeral_service_requests."serviceVatAmount" is
  'VAT already included in the full service price, recorded at acceptance. NULL means unrecorded and 0 means no VAT was reported.';

create function public.protect_service_request_vat()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new."serviceVatAmount" is not null then
      raise exception 'Record VAT when accepting the service request.' using errcode = '42501';
    end if;
  elsif new."serviceVatAmount" is distinct from old."serviceVatAmount" and (
    current_user in ('anon', 'authenticated')
    or old."serviceVatAmount" is not null
    or old.status is distinct from 'pending_shop_acceptance'
    or new.status is distinct from 'awaiting_payment'
  ) then
    raise exception 'VAT can only be recorded during service request acceptance.' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.protect_service_request_vat() from public, anon, authenticated;

create trigger protect_service_request_vat
before insert or update of "serviceVatAmount" on public.funeral_service_requests
for each row execute function public.protect_service_request_vat();

-- Keep existing callers working with the same request and optional custom price arguments.
drop function public.accept_funeral_service_request(uuid, numeric);

create function public.accept_funeral_service_request(
  p_request_id uuid,
  p_custom_price numeric default null,
  p_vat_amount numeric default null
)
returns setof public.funeral_service_requests
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.funeral_service_requests%rowtype;
  shop_amount numeric;
  actor_is_admin boolean := false;
  is_custom_request boolean := false;
  computed_amount numeric;
begin
  select *
  into request_row
  from public.funeral_service_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Service request not found.';
  end if;

  select exists (
    select 1
    from public.users
    where id = (select auth.uid())
      and role in ('admin', 'super_admin')
  ) into actor_is_admin;

  if (select auth.uid()) is distinct from request_row."shopId" and not actor_is_admin then
    raise exception 'Only the assigned shop can accept this request.';
  end if;

  if request_row.status <> 'pending_shop_acceptance' then
    raise exception 'This request has already been processed.';
  end if;

  is_custom_request := request_row."requestType" = 'custom_casket'
    or request_row."productId" = 'custom_casket_design';

  select "serviceFeeAmount"
  into shop_amount
  from public.funeral_shops
  where id = request_row."shopId";

  if is_custom_request then
    if p_custom_price is null or p_custom_price <= 0 then
      raise exception 'Enter the custom casket price before accepting this request.';
    end if;
    if p_custom_price > 999999999.99 then
      raise exception 'The custom casket price is too large.';
    end if;
    computed_amount := round(p_custom_price, 2);
  else
    if p_custom_price is not null then
      raise exception 'A custom price can only be supplied for a custom casket request.';
    end if;
    computed_amount := coalesce(nullif(request_row."productPrice", 0), shop_amount, 0);
  end if;

  if computed_amount <= 0 then
    raise exception 'Configure the casket product price or shop default amount before accepting requests.';
  end if;

  if p_vat_amount is not null and (
    p_vat_amount not between 0 and least(computed_amount, 999999999999.99)
    or p_vat_amount <> round(p_vat_amount, 2)
  ) then
    raise exception 'Enter a VAT amount between zero and the total service price, with up to two decimal places.';
  end if;

  return query
  update public.funeral_service_requests
  set
    status = 'awaiting_payment',
    "productPrice" = case when is_custom_request then computed_amount else request_row."productPrice" end,
    "paymentProvider" = 'xendit',
    "paymentAmount" = computed_amount,
    "serviceVatAmount" = p_vat_amount,
    "paymentPayerName" = null,
    "paymentGcashName" = null,
    "paymentGcashNumber" = null,
    "paymentReferenceNumber" = null,
    "paymentProofImageUrl" = null,
    "paymentSubmittedAt" = null,
    "paymentVerifiedAt" = null,
    "paymentRejectionReason" = null,
    "acceptedAt" = now(),
    "shopRespondedAt" = now(),
    "handledByShopId" = (select auth.uid()),
    "updatedAt" = now()
  where id = p_request_id
  returning *;
end;
$$;

revoke all on function public.accept_funeral_service_request(uuid, numeric, numeric)
  from public, anon, authenticated;
grant execute on function public.accept_funeral_service_request(uuid, numeric, numeric) to authenticated;

notify pgrst, 'reload schema';
