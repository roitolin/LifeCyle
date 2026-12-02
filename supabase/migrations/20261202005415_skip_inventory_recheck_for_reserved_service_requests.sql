create or replace function public.guard_funeral_service_availability()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  availability jsonb;
  active_statuses constant text[] := array[
    'accepted_by_shop',
    'awaiting_payment',
    'payment_submitted',
    'payment_verified',
    'awaiting_customer_confirmation'
  ];
begin
  if new."requestType" not in ('catalog_product', 'custom_casket') then
    return new;
  end if;

  if new.status <> 'pending_shop_acceptance' and not (new.status = any(active_statuses)) then
    return new;
  end if;

  -- Acceptance already reserved the casket. Recheck availability only when
  -- entering the booking flow or changing what that reservation covers.
  if tg_op = 'UPDATE' then
    if (old.status = any(active_statuses) or old.status = 'paid_waiting_for_split')
       and new.status = any(active_statuses)
       and row(new."shopId", new."productId", new."requestType", new."wakeStartDate", new."wakeEndDate")
           is not distinct from row(old."shopId", old."productId", old."requestType", old."wakeStartDate", old."wakeEndDate") then
      return new;
    end if;
  end if;

  if new."wakeStartDate" is null or new."wakeEndDate" is null then
    raise exception 'Wake start and end dates are required for availability checking.';
  end if;

  if new.status = any(active_statuses) then
    perform 1
    from public.funeral_shops
    where id = new."shopId"
    for update;
  end if;

  availability := public.get_funeral_service_availability(
    new."shopId",
    new."wakeStartDate",
    new."wakeEndDate",
    new."productId",
    case when tg_op = 'UPDATE' then new.id else null end
  );

  if not coalesce((availability ->> 'available')::boolean, false) then
    raise exception '%', coalesce(availability ->> 'message', 'The shop is unavailable for the selected dates.');
  end if;

  return new;
end;
$function$;
