-- Retire payment QR snapshots. The platform checkout uses hosted sessions and
-- the request's saved payment amount. Refuse to remove any stored image URL.
set local lock_timeout = '3s';
set local statement_timeout = '30s';

lock table public.funeral_service_requests, public.funeral_shops in access exclusive mode;

do $migration$
begin
  if exists (
    select 1 from public.funeral_shops
    where nullif(trim("paymentQrUrl"), '') is not null
  ) or exists (
    select 1 from public.funeral_service_requests
    where nullif(trim("paymentQrUrl"), '') is not null
      and trim("paymentQrUrl") <> 'xendit://hosted'
  ) then
    raise exception 'Stored payment QR URLs still exist. Review them before dropping the legacy columns.';
  end if;
end;
$migration$;


CREATE OR REPLACE FUNCTION public.enforce_funeral_service_request_flow()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor_id uuid := auth.uid();
  actor_is_admin boolean := false;
  actor_is_shop boolean := false;
  actor_is_requester boolean := false;
  shop_amount numeric;
  final_amount numeric;
begin
  if actor_id is not null then
    select exists (
      select 1
      from public.users
      where id = actor_id
        and role in ('admin', 'super_admin')
    ) into actor_is_admin;

    actor_is_shop := actor_id = old."shopId";
    actor_is_requester := actor_id = old."requesterId";
  end if;

  -- Acceptance transition: pending_shop_acceptance -> awaiting_payment
  -- (or legacy transitional accepted_by_shop)
  if old.status = 'pending_shop_acceptance'
     and new.status in ('accepted_by_shop', 'awaiting_payment') then
    if actor_id is not null and not actor_is_shop and not actor_is_admin then
      raise exception 'Only the assigned shop can accept this request.';
    end if;

    select "serviceFeeAmount"
    into shop_amount
    from public.funeral_shops
    where id = old."shopId";

    -- Resolve payment amount: explicit new amount -> casket product price -> shop default fee
    final_amount := coalesce(
      nullif(new."paymentAmount", 0),
      nullif(old."productPrice", 0),
      shop_amount,
      0
    );

    if final_amount <= 0 then
      raise exception 'Configure the casket product price or shop default amount before accepting requests.';
    end if;

    -- Stock handling for catalog products
    if old."productId" is not null
       and old."productId" <> 'custom_casket_design' then
      update public.funeral_products
      set
        stock = greatest(coalesce(stock, 0) - 1, 0),
        "updatedAt" = now()
      where id::text = old."productId"
        and "shopId" = old."shopId"
        and coalesce(stock, 0) > 0;

      if not found then
        raise exception 'This product is out of stock.';
      end if;
    end if;

    new.status := 'awaiting_payment';
    new."paymentProvider" := coalesce(new."paymentProvider", 'xendit');
    new."paymentAmount" := final_amount;
    new."paymentPayerName" := null;
    new."paymentGcashName" := null;
    new."paymentGcashNumber" := null;
    new."paymentReferenceNumber" := null;
    new."paymentProofImageUrl" := null;
    new."paymentSubmittedAt" := null;
    new."paymentVerifiedAt" := null;
    new."paymentRejectionReason" := null;
    new."acceptedAt" := coalesce(new."acceptedAt", now());
    new."shopRespondedAt" := coalesce(new."shopRespondedAt", now());
    new."handledByShopId" := coalesce(new."handledByShopId", actor_id);
  end if;

  if old.status is distinct from new.status and actor_id is not null and not actor_is_admin then
    if old.status = 'pending_shop_acceptance' and new.status = 'cancelled_by_requester' then
      if not actor_is_requester then
        raise exception 'Only the requester can cancel this request.';
      end if;
    elsif old.status = 'pending_shop_acceptance' and new.status in ('awaiting_payment', 'declined_by_shop') then
      if not actor_is_shop then
        raise exception 'Only the assigned shop can respond to this request.';
      end if;
    elsif old.status = 'accepted_by_shop' and new.status = 'awaiting_payment' then
      if not actor_is_shop then
        raise exception 'Only the assigned shop can prepare payment.';
      end if;
    elsif old.status = 'accepted_by_shop' and new.status = 'cancelled_by_requester' then
      if not actor_is_requester then
        raise exception 'Only the requester can cancel this request.';
      end if;
    elsif old.status = 'awaiting_payment' and new.status = 'payment_submitted' then
      if not actor_is_requester then
        raise exception 'Only the requester can submit payment.';
      end if;
      if coalesce(old."paymentAmount", 0) <= 0 then
        raise exception 'The shop payment details are incomplete.';
      end if;
      if nullif(trim(new."paymentPayerName"), '') is null
         or nullif(trim(new."paymentGcashName"), '') is null
         or nullif(trim(new."paymentGcashNumber"), '') is null
         or nullif(trim(new."paymentProofImageUrl"), '') is null then
        raise exception 'Sender name, GCash name, GCash number, and payment proof are required.';
      end if;
      new."paymentSubmittedAt" := coalesce(new."paymentSubmittedAt", now());
      new."paymentRejectionReason" := null;
    elsif old.status = 'awaiting_payment' and new.status = 'cancelled_by_requester' then
      if not actor_is_requester then
        raise exception 'Only the requester can cancel this request.';
      end if;
    elsif old.status = 'payment_submitted' and new.status = 'payment_verified' then
      if not actor_is_shop then
        raise exception 'Only the assigned shop can verify payment.';
      end if;
      new."paymentVerifiedAt" := coalesce(new."paymentVerifiedAt", now());
      new."paymentRejectionReason" := null;
    elsif old.status = 'payment_submitted' and new.status = 'awaiting_payment' then
      if not actor_is_shop then
        raise exception 'Only the assigned shop can reject payment.';
      end if;
      if nullif(trim(new."paymentRejectionReason"), '') is null then
        raise exception 'A payment rejection reason is required.';
      end if;
      new."paymentPayerName" := null;
      new."paymentGcashName" := null;
      new."paymentGcashNumber" := null;
      new."paymentReferenceNumber" := null;
      new."paymentProofImageUrl" := null;
      new."paymentSubmittedAt" := null;
      new."paymentVerifiedAt" := null;
    elsif old.status = 'payment_verified' and new.status = 'awaiting_customer_confirmation' then
      if not actor_is_shop then
        raise exception 'Only the assigned shop can mark this request as delivered.';
      end if;
      if nullif(trim(new."completionProofImageUrl"), '') is null then
        raise exception 'Attach a completion proof photo before marking the request as delivered.';
      end if;
      new."shopMarkedCompletedAt" := coalesce(new."shopMarkedCompletedAt", now());
      new."completedAt" := null;
    elsif old.status = 'awaiting_customer_confirmation' and new.status = 'completed' then
      if not actor_is_requester then
        raise exception 'Only the requester can confirm this request as done.';
      end if;
      new."completedAt" := coalesce(new."completedAt", now());
    elsif old.status = 'awaiting_customer_confirmation' and new.status = 'payment_verified' then
      if not actor_is_shop then
        raise exception 'Only the assigned shop can reopen this request for correction.';
      end if;
      new."shopMarkedCompletedAt" := null;
      new."completionProofImageUrl" := null;
      new."completedAt" := null;
    else
      raise exception 'Invalid service request transition: % -> %', old.status, new.status;
    end if;
  end if;

  new."updatedAt" := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_funeral_service_request(p_request_id uuid, p_custom_price numeric DEFAULT NULL::numeric)
 RETURNS SETOF funeral_service_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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

  return query
  update public.funeral_service_requests
  set
    status = 'awaiting_payment',
    "productPrice" = case when is_custom_request then computed_amount else request_row."productPrice" end,
    "paymentProvider" = 'xendit',
    "paymentAmount" = computed_amount,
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
$function$;

CREATE OR REPLACE FUNCTION public.claim_xendit_service_checkout(p_request_id uuid, p_idempotency_key text, p_currency text DEFAULT 'PHP'::text, p_livemode boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  request_row public.funeral_service_requests%rowtype;
  shop_row public.funeral_shops%rowtype;
  authoritative_amount numeric(14,2);
  commission_amount numeric(14,2);
  shop_net_amount numeric(14,2);
  idempotency_key text := nullif(trim(p_idempotency_key), '');
  currency_code text := upper(trim(coalesce(p_currency, '')));
  claim_id uuid;
  should_create boolean := false;
  in_progress boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'This function is restricted to the Xendit payment service.';
  end if;
  if p_livemode then
    raise exception 'This integration is restricted to Xendit Test Mode.';
  end if;
  if idempotency_key is null or char_length(idempotency_key) > 255 then
    raise exception 'A valid Xendit idempotency key is required.';
  end if;
  if currency_code <> 'PHP' then
    raise exception 'LifeCycle Xendit casket checkout supports PHP only.';
  end if;

  select * into request_row
  from public.funeral_service_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Funeral service request not found.';
  end if;

  select * into shop_row
  from public.funeral_shops
  where id = request_row."shopId"
  for share;

  if not found then
    raise exception 'The assigned shop was not found.';
  end if;

  select round(quote.total, 2)
  into authoritative_amount
  from public.service_request_quotes quote
  where quote.service_request_id = request_row.id
    and quote.status = 'accepted'
    and quote.total > 0
  order by quote.version desc, quote.updated_at desc
  limit 1
  for share;

  authoritative_amount := coalesce(
    case when request_row."requestType" = 'catalog_product'
            and request_row."paymentOption" = 'downpayment'
      then nullif(round(request_row."downpaymentAmountSnapshot", 2), 0)
    end,
    authoritative_amount,
    nullif(round(request_row."paymentAmount", 2), 0),
    nullif(round(request_row."productPrice", 2), 0)
  );
  if authoritative_amount is null or authoritative_amount <= 0 then
    raise exception 'The selected casket does not have a valid saved product or accepted quote price.';
  end if;

  commission_amount := round(authoritative_amount * 0.3000, 2);
  shop_net_amount := round(authoritative_amount - commission_amount, 2);
  if commission_amount <= 0 or shop_net_amount < 0 then
    raise exception 'The calculated Xendit commission is invalid.';
  end if;

  if request_row."paymentProvider" = 'xendit'
     and request_row."providerCheckoutClaimId" is not null
     and request_row."providerReferenceId" is not null
     and request_row."providerCurrency" is not null
     and request_row."providerLivemode" is not null then

    if request_row."providerCurrency" <> currency_code
       or request_row."providerLivemode" is distinct from p_livemode then
      raise exception 'The checkout request does not match its saved Xendit snapshots.';
    end if;

    if request_row."providerCheckoutId" is not null then
      return jsonb_build_object(
        'requestId', request_row.id,
        'referenceId', request_row."providerReferenceId",
        'amount', coalesce(request_row."paymentAmount", authoritative_amount),
        'currency', request_row."providerCurrency",
        'commissionRate', coalesce(request_row."commissionRate", 0.3000),
        'commissionAmount', coalesce(request_row."commissionAmount", commission_amount),
        'shopNetAmount', coalesce(request_row."shopNetAmount", shop_net_amount),
        'idempotencyKey', request_row."providerIdempotencyKey",
        'checkoutClaimId', request_row."providerCheckoutClaimId",
        'checkoutId', request_row."providerCheckoutId",
        'checkoutUrl', request_row."providerCheckoutUrl",
        'shouldCreate', false,
        'inProgress', false,
        'livemode', request_row."providerLivemode"
      );
    end if;

    if request_row.status <> 'awaiting_payment' then
      raise exception 'This Xendit order cannot create another checkout in its current state.';
    end if;

    if request_row."providerCheckoutClaimedAt" > now() - interval '10 minutes' then
      claim_id := request_row."providerCheckoutClaimId";
      in_progress := true;
    else
      claim_id := gen_random_uuid();
      should_create := true;
      update public.funeral_service_requests
      set "paymentAmount" = authoritative_amount,
          "commissionRate" = 0.3000,
          "commissionAmount" = commission_amount,
          "shopNetAmount" = shop_net_amount,
          "payoutAmount" = shop_net_amount,
          "providerIdempotencyKey" = idempotency_key,
          "providerCheckoutClaimId" = claim_id,
          "providerCheckoutClaimedAt" = now(),
          "providerStatus" = 'checkout_claimed',
          "updatedAt" = now()
      where id = request_row.id
      returning * into request_row;
    end if;
  else
    if coalesce(request_row."paymentProvider", '') not in ('manual', '', 'paymongo', 'xendit') then
      raise exception 'This request already belongs to another unsupported payment provider.';
    end if;
    if request_row.status <> 'awaiting_payment' then
      raise exception 'The service request is not awaiting customer payment.';
    end if;

    claim_id := gen_random_uuid();
    should_create := true;

    update public.funeral_service_requests
    set "paymentProvider" = 'xendit',
        "paymentAmount" = authoritative_amount,
        "paymentPayerName" = null,
        "paymentGcashName" = null,
        "paymentGcashNumber" = null,
        "paymentReferenceNumber" = null,
        "paymentProofImageUrl" = null,
        "paymentSubmittedAt" = null,
        "paymentVerifiedAt" = null,
        "paymentRejectionReason" = null,
        "providerIdempotencyKey" = idempotency_key,
        "providerReferenceId" = request_row.id::text,
        "providerShopAccountId" = null,
        "providerSplitRuleId" = null,
        "providerSplitDestinationAccountId" = null,
        "providerCheckoutClaimId" = claim_id,
        "providerCheckoutClaimedAt" = now(),
        "providerCheckoutId" = null,
        "providerCheckoutUrl" = null,
        "providerCheckoutCreatedAt" = null,
        "providerPaymentId" = null,
        "providerPaymentMethod" = null,
        "providerStatus" = 'checkout_claimed',
        "providerLivemode" = p_livemode,
        "providerEventId" = null,
        "providerPaymentCompletedAt" = null,
        "providerSplitCompletedAt" = null,
        "providerSplitPaymentId" = null,
        "providerCurrency" = currency_code,
        "commissionRate" = 0.3000,
        "commissionAmount" = commission_amount,
        "shopNetAmount" = shop_net_amount,
        "commissionStatus" = 'pending',
        "payoutId" = null,
        "payoutStatus" = null,
        "payoutAmount" = shop_net_amount,
        "payoutCompletedAt" = null,
        "payoutFailureCode" = null,
        "payoutChannelCode" = null,
        "payoutReferenceId" = null,
        "updatedAt" = now()
    where id = request_row.id
    returning * into request_row;
  end if;

  return jsonb_build_object(
    'requestId', request_row.id,
    'referenceId', request_row."providerReferenceId",
    'amount', request_row."paymentAmount",
    'currency', request_row."providerCurrency",
    'commissionRate', request_row."commissionRate",
    'commissionAmount', request_row."commissionAmount",
    'shopNetAmount', request_row."shopNetAmount",
    'idempotencyKey', request_row."providerIdempotencyKey",
    'checkoutClaimId', claim_id,
    'checkoutId', request_row."providerCheckoutId",
    'checkoutUrl', request_row."providerCheckoutUrl",
    'shouldCreate', should_create,
    'inProgress', in_progress,
    'livemode', request_row."providerLivemode"
  );
end;
$function$;

drop trigger if exists apply_shop_payment_settings_to_accepted_requests on public.funeral_shops;
drop function if exists public.apply_shop_payment_settings_to_accepted_requests();

alter table public.funeral_service_requests drop column "paymentQrUrl";
alter table public.funeral_shops drop column "paymentQrUrl";

notify pgrst, 'reload schema';
