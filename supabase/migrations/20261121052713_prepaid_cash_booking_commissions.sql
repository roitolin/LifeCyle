begin;

alter table public.funeral_service_requests
  add column "cashBookingStatus" text check ("cashBookingStatus" in ('reserved', 'collected'));

create table public.shop_commission_balances (
  shop_id uuid primary key references public.funeral_shops(id),
  available numeric(14,2) not null check (available >= 0)
);

create table public.shop_commission_topups (
  reference text primary key,
  shop_id uuid not null references public.funeral_shops(id),
  amount numeric(14,2) not null check (amount > 0),
  verified_by uuid not null references public.users(id),
  created_at timestamptz not null default now()
);

create table public.cash_service_bookings (
  request_id uuid primary key references public.funeral_service_requests(id),
  shop_id uuid not null references public.funeral_shops(id),
  amount numeric(14,2) not null check (amount > 0),
  commission numeric(14,2) not null check (commission > 0 and commission <= amount),
  payment_option text not null default 'full' check (payment_option in ('full', 'downpayment')),
  status text not null default 'reserved' check (status in ('reserved', 'collected', 'released')),
  receipt_number text,
  booked_at timestamptz not null default now(),
  collected_at timestamptz,
  check ((status = 'collected') = (receipt_number is not null and collected_at is not null)),
  unique (shop_id, receipt_number)
);

create index on public.shop_commission_topups (shop_id);
create index on public.cash_service_bookings (shop_id) where status <> 'released';

alter table public.shop_commission_topups enable row level security;
alter table public.cash_service_bookings enable row level security;
alter table public.shop_commission_balances enable row level security;
revoke all on public.shop_commission_topups, public.cash_service_bookings, public.shop_commission_balances
  from public, anon, authenticated;

create function public.available_prepaid_commission(p_shop_id uuid)
returns numeric
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select coalesce((select available from public.shop_commission_balances where shop_id = p_shop_id), 0);
$$;

create function public.get_prepaid_commission_balance()
returns numeric
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select public.available_prepaid_commission(auth.uid());
$$;

create function public.record_verified_commission_topup(p_shop_id uuid, p_amount numeric, p_reference text)
returns void
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  payment_reference text := upper(trim(p_reference));
  existing public.shop_commission_topups%rowtype;
begin
  if not exists (select 1 from public.users where id = auth.uid() and role in ('admin', 'super_admin')) then
    raise exception 'Only a LifeCycle admin can record a cleared top-up.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount >= 1000000000000
     or p_amount <> round(p_amount, 2) or p_amount::text = 'NaN'
     or coalesce(length(payment_reference), 0) not between 3 and 120 then
    raise exception 'Enter a valid amount and cleared transaction reference.';
  end if;
  perform 1 from public.funeral_shops where id = p_shop_id;
  if not found then
    raise exception 'Funeral shop not found.';
  end if;
  insert into public.shop_commission_topups(reference, shop_id, amount, verified_by)
  values (payment_reference, p_shop_id, p_amount, auth.uid())
  on conflict (reference) do nothing;
  if found then
    insert into public.shop_commission_balances as balance (shop_id, available)
    values (p_shop_id, p_amount)
    on conflict (shop_id) do update set available = balance.available + excluded.available;
    return;
  end if;
  select * into existing from public.shop_commission_topups where reference = payment_reference;
  if existing.shop_id is distinct from p_shop_id or existing.amount is distinct from p_amount then
    raise exception 'This payment reference already belongs to another top-up.';
  end if;
end;
$$;

create function public.cash_service_price(p_request public.funeral_service_requests, p_payment_option text)
returns numeric
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select case when p_payment_option = 'downpayment' then
    case when p_request."requestType" = 'catalog_product'
      and p_request."downpaymentPercentageSnapshot" > 0
      and p_request."downpaymentAmountSnapshot" > 0
      and p_request."downpaymentAmountSnapshot" <= coalesce(p_request."productFullPrice", p_request."productPrice")
    then round(p_request."downpaymentAmountSnapshot", 2) end
  else round(coalesce(
    (select total from public.service_request_quotes
     where service_request_id = p_request.id and status = 'accepted' and total > 0
     order by version desc, updated_at desc limit 1),
    nullif(p_request."productFullPrice", 0),
    nullif(p_request."productPrice", 0),
    case when p_request."paymentOption" is distinct from 'downpayment'
      then nullif(p_request."paymentAmount", 0) end
  ), 2) end;
$$;

create function public.get_cash_service_booking(p_request_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.funeral_service_requests%rowtype;
  booking public.cash_service_bookings%rowtype;
  price numeric;
  downpayment numeric;
  available_commission numeric;
begin
  select * into request_row from public.funeral_service_requests where id = p_request_id;
  if not found or auth.uid() is null or
     (auth.uid() is distinct from request_row."requesterId" and auth.uid() is distinct from request_row."shopId") then
    return jsonb_build_object('available', false);
  end if;
  select * into booking from public.cash_service_bookings where request_id = p_request_id;
  if booking.status in ('reserved', 'collected') then
    return jsonb_build_object('available', false, 'status', booking.status, 'amount', booking.amount,
                              'paymentOption', booking.payment_option,
                              'receiptNumber', booking.receipt_number);
  end if;
  if request_row.status <> 'awaiting_payment' or request_row."providerCheckoutId" is not null
     or request_row."providerCheckoutClaimId" is not null or request_row."paymentVerifiedAt" is not null
     or request_row."paymentSubmittedAt" is not null or booking.request_id is not null
     or auth.uid() is distinct from request_row."requesterId" then
    return jsonb_build_object('available', false);
  end if;
  price := public.cash_service_price(request_row, 'full');
  downpayment := public.cash_service_price(request_row, 'downpayment');
  available_commission := public.available_prepaid_commission(request_row."shopId");
  return jsonb_build_object('available', coalesce(round(price * 0.30, 2) > 0
    and available_commission >= round(price * 0.30, 2), false),
    'downpaymentAvailable', coalesce(round(downpayment * 0.30, 2) > 0
      and available_commission >= round(downpayment * 0.30, 2), false),
    'downpaymentAmount', downpayment,
    'amount', price);
end;
$$;

create function public.reserve_cash_service_booking(
  p_request_id uuid, p_expected_amount numeric, p_payment_option text default 'full'
)
returns void
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.funeral_service_requests%rowtype;
  existing public.cash_service_bookings%rowtype;
  price numeric;
  fee numeric;
begin
  if p_payment_option is null or p_payment_option not in ('full', 'downpayment') then
    raise exception 'Choose full payment or down payment.';
  end if;
  select * into request_row from public.funeral_service_requests where id = p_request_id for update;
  if not found or auth.uid() is null or auth.uid() is distinct from request_row."requesterId" then
    raise exception 'Only the customer can choose cash for this booking.';
  end if;
  select * into existing from public.cash_service_bookings where request_id = p_request_id;
  if existing.status in ('reserved', 'collected') and existing.amount = p_expected_amount
     and existing.payment_option = p_payment_option then
    return;
  end if;
  if request_row.status <> 'awaiting_payment' or request_row."providerCheckoutId" is not null
     or request_row."providerCheckoutClaimId" is not null or request_row."paymentVerifiedAt" is not null
     or request_row."paymentSubmittedAt" is not null or existing.request_id is not null then
    raise exception 'Cash is no longer available for this booking.';
  end if;
  price := public.cash_service_price(request_row, p_payment_option);
  fee := round(price * 0.30, 2);
  if fee is null or fee <= 0 or price is distinct from p_expected_amount then
    raise exception 'The quoted amount changed. Refresh the payment options.';
  end if;
  update public.shop_commission_balances
  set available = available - fee
  where shop_id = request_row."shopId" and available >= fee;
  if not found then
    raise exception 'Cash is no longer available. Choose another payment method.';
  end if;
  perform public.choose_funeral_request_payment_option(p_request_id, p_payment_option);
  perform set_config('lifecycle.payment_selection', '', true);
  insert into public.cash_service_bookings(request_id, shop_id, amount, commission, payment_option)
  values (p_request_id, request_row."shopId", price, fee, p_payment_option);
  -- Refresh the existing booking views and realtime subscriptions.
  update public.funeral_service_requests set "updatedAt" = now() where id = p_request_id;
end;
$$;

create function public.record_cash_service_receipt(p_request_id uuid, p_receipt_number text)
returns void
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  request_row public.funeral_service_requests%rowtype;
  booking public.cash_service_bookings%rowtype;
  receipt text := upper(trim(p_receipt_number));
begin
  select * into request_row from public.funeral_service_requests where id = p_request_id for update;
  if not found or auth.uid() is null or auth.uid() is distinct from request_row."shopId" then
    raise exception 'Only the assigned shop can record the cash receipt.';
  end if;
  if coalesce(length(receipt), 0) not between 1 and 100 then
    raise exception 'Enter the receipt number given to the customer.';
  end if;
  select * into booking from public.cash_service_bookings where request_id = p_request_id for update;
  if booking.status = 'collected' and booking.receipt_number = receipt then
    return;
  end if;
  if request_row.status <> 'awaiting_payment' or booking.status is distinct from 'reserved'
     or booking.shop_id is distinct from auth.uid()
     or request_row."paymentOption" is distinct from booking.payment_option then
    raise exception 'This booking is no longer awaiting a cash receipt.';
  end if;
  update public.cash_service_bookings set status = 'collected', receipt_number = receipt, collected_at = now()
  where request_id = p_request_id;
  update public.funeral_service_requests
  set status = 'payment_verified', "paymentProvider" = 'manual', "paymentAmount" = booking.amount,
      "paymentSubmittedAt" = now(), "paymentVerifiedAt" = now(), "paymentRejectionReason" = null
  where id = p_request_id;
exception when unique_violation then
  raise exception 'This receipt number is already recorded for another booking.';
end;
$$;

create function public.cancel_unpaid_cash_service_booking(p_request_id uuid)
returns void
language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  update public.funeral_service_requests
  set status = 'cancelled_by_requester', "cancelledAt" = now()
  where id = p_request_id and "requesterId" = auth.uid()
    and status = 'awaiting_payment' and "cashBookingStatus" = 'reserved';
  if not found then
    raise exception 'This booking is no longer awaiting a cash payment.';
  end if;
end;
$$;

-- Both legacy payment triggers accept the cash transition only after the
-- assigned shop's receipt RPC has written its protected ledger entry.
create function public.is_cash_service_receipt_transition(
  p_old public.funeral_service_requests, p_new public.funeral_service_requests
)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select p_old.status = 'awaiting_payment' and p_new.status = 'payment_verified'
    and p_new."paymentProvider" = 'manual'
    and p_new."paymentVerifiedAt" = now()
    and auth.uid() = p_old."shopId"
    and exists (
      select 1 from public.cash_service_bookings
      where request_id = p_old.id and shop_id = p_old."shopId" and status = 'collected'
        and amount = p_new."paymentAmount" and collected_at = p_new."paymentVerifiedAt"
    );
$$;

do $$
declare
  definition text;
  marker text;
begin
  select pg_get_functiondef('public.enforce_funeral_service_request_flow()'::regprocedure) into definition;
  marker := '  if old.status is distinct from new.status and actor_id is not null and not actor_is_admin then';
  if strpos(definition, marker) = 0 then
    raise exception 'Cash booking migration requires the standard service request transition guard.';
  end if;
  execute replace(definition, marker, $patch$  if public.is_cash_service_receipt_transition(old, new) then
    new."updatedAt" := now();
    return new;
  end if;
$patch$ || marker);

  select pg_get_functiondef('public.protect_xendit_service_payment_fields()'::regprocedure) into definition;
  marker := '  if actor_is_service_role then';
  if strpos(definition, marker) = 0 then
    raise exception 'Cash booking migration requires the standard Xendit payment guard.';
  end if;
  execute replace(definition, marker, $patch$  if tg_op = 'UPDATE' and public.is_cash_service_receipt_transition(old, new) then
    return new;
  end if;
$patch$ || marker);
end;
$$;

create function public.guard_cash_service_booking()
returns trigger
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  released_commission numeric;
begin
  if tg_op = 'INSERT' then
    new."cashBookingStatus" := null;
    return new;
  end if;
  select status into new."cashBookingStatus" from public.cash_service_bookings
  where request_id = old.id and status <> 'released';
  if public.is_cash_service_receipt_transition(old, new) then
    return new;
  end if;
  if new."cashBookingStatus" = 'collected' and (
    new."payoutStatus" is distinct from old."payoutStatus"
    or new."payoutAmount" is distinct from old."payoutAmount"
    or new."payoutId" is distinct from old."payoutId"
    or new."payoutReferenceId" is distinct from old."payoutReferenceId"
    or new."paymentProvider" is distinct from old."paymentProvider"
    or new."paymentAmount" is distinct from old."paymentAmount"
    or new."paymentVerifiedAt" is distinct from old."paymentVerifiedAt"
    or new."providerCheckoutClaimId" is distinct from old."providerCheckoutClaimId"
    or new."providerCheckoutId" is distinct from old."providerCheckoutId"
  ) then
    raise exception 'The shop already received this payment in cash.';
  end if;
  if new."cashBookingStatus" = 'reserved' then
    if new.status in ('cancelled', 'cancelled_by_requester', 'declined_by_shop')
       and new."providerCheckoutClaimId" is null and new."providerCheckoutId" is null then
      update public.cash_service_bookings set status = 'released' where request_id = old.id
      returning commission into released_commission;
      update public.shop_commission_balances set available = available + released_commission
      where shop_id = old."shopId";
      new."cashBookingStatus" := null;
    elsif new.status is distinct from old.status
       or new."requesterId" is distinct from old."requesterId" or new."shopId" is distinct from old."shopId"
       or new."providerCheckoutClaimId" is distinct from old."providerCheckoutClaimId"
       or new."providerCheckoutId" is distinct from old."providerCheckoutId"
       or new."paymentProvider" is distinct from old."paymentProvider"
       or new."paymentOption" is distinct from old."paymentOption"
       or new."paymentAmount" is distinct from old."paymentAmount"
       or new."paymentSubmittedAt" is distinct from old."paymentSubmittedAt"
       or new."paymentVerifiedAt" is distinct from old."paymentVerifiedAt" then
      raise exception 'This booking is reserved for cash at the shop.';
    end if;
  end if;
  return new;
end;
$$;

create trigger guard_cash_service_booking before insert or update on public.funeral_service_requests
for each row execute function public.guard_cash_service_booking();

revoke all on function public.available_prepaid_commission(uuid),
  public.cash_service_price(public.funeral_service_requests, text),
  public.is_cash_service_receipt_transition(public.funeral_service_requests, public.funeral_service_requests),
  public.guard_cash_service_booking() from public, anon, authenticated;
revoke all on function public.get_prepaid_commission_balance(),
  public.record_verified_commission_topup(uuid, numeric, text),
  public.get_cash_service_booking(uuid), public.reserve_cash_service_booking(uuid, numeric, text),
  public.record_cash_service_receipt(uuid, text), public.cancel_unpaid_cash_service_booking(uuid)
  from public, anon, authenticated;
grant execute on function public.get_prepaid_commission_balance(),
  public.record_verified_commission_topup(uuid, numeric, text),
  public.get_cash_service_booking(uuid), public.reserve_cash_service_booking(uuid, numeric, text),
  public.record_cash_service_receipt(uuid, text), public.cancel_unpaid_cash_service_booking(uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;
