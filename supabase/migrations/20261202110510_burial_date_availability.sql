alter table public.shop_schedule_events
  add column burial_only boolean not null default false,
  add constraint shop_schedule_events_burial_only_requires_blocked
    check (not burial_only or event_type = 'blocked');

create unique index shop_schedule_events_one_burial_closure_per_day
  on public.shop_schedule_events (shop_id, event_date)
  where burial_only;

-- The booking guard locks the shop before accepting a service request.
-- Take the same lock when a burial closure changes.
create function private.lock_shop_for_burial_closure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_shop_id uuid;
begin
  if tg_op <> 'DELETE' and new.burial_only then
    affected_shop_id := new.shop_id;
  elsif tg_op <> 'INSERT' and old.burial_only then
    affected_shop_id := old.shop_id;
  end if;

  if affected_shop_id is not null then
    perform 1 from public.funeral_shops where id = affected_shop_id for update;
  end if;
  return null;
end;
$$;

revoke all on function private.lock_shop_for_burial_closure() from public, anon, authenticated;

create trigger lock_shop_for_burial_closure
after insert or update or delete on public.shop_schedule_events
for each row execute function private.lock_shop_for_burial_closure();

create or replace function public.get_funeral_service_availability(
  p_shop_id uuid,
  p_wake_start_date date,
  p_wake_end_date date,
  p_product_id text default null,
  p_exclude_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_bookings integer;
  blocked_date date;
  product_stock integer;
  product_active boolean;
  product_shop_id uuid;
  availability_reason text;
  nearby_burial_dates text;
begin
  if p_shop_id is null or not exists (select 1 from public.funeral_shops where id = p_shop_id) then
    return jsonb_build_object(
      'available', false, 'reason', 'shop_not_found', 'message', 'The selected funeral shop is unavailable.'
    );
  end if;

  if p_wake_start_date is null or p_wake_end_date is null or p_wake_end_date < p_wake_start_date then
    return jsonb_build_object(
      'available', false, 'reason', 'invalid_schedule', 'message', 'Choose a valid wake start and end date.'
    );
  end if;

  if nullif(btrim(p_product_id), '') is not null and p_product_id <> 'custom_casket_design' then
    select product.stock, product.active, product."shopId"
      into product_stock, product_active, product_shop_id
    from public.funeral_products as product
    where product.id::text = p_product_id;

    if not found or product_shop_id is distinct from p_shop_id then
      availability_reason := 'product_unavailable';
    elsif not coalesce(product_active, false) or coalesce(product_stock, 0) <= 0 then
      availability_reason := 'out_of_stock';
    end if;
  end if;

  select event.event_date into blocked_date
  from public.shop_schedule_events as event
  where event.shop_id = p_shop_id
    and event.event_type = 'blocked'
    and not event.burial_only
    and event.event_date between p_wake_start_date and p_wake_end_date
  order by event.event_date
  limit 1;

  if availability_reason is null and blocked_date is not null then
    availability_reason := 'blocked_date';
  elsif availability_reason is null and exists (
    select 1 from public.shop_schedule_events as event
    where event.shop_id = p_shop_id and event.burial_only and event.event_date = p_wake_end_date
  ) then
    availability_reason := 'burial_fully_booked';
    blocked_date := p_wake_end_date;

    select string_agg(to_char(candidate.burial_date, 'FMDay, FMMon FMDD, YYYY'), ' or ' order by candidate.distance, candidate.burial_date)
      into nearby_burial_dates
    from (
      select p_wake_end_date + days.delta as burial_date, abs(days.delta) as distance
      from generate_series(-7, 7) as days(delta)
      where days.delta <> 0
        and p_wake_end_date + days.delta >= greatest(p_wake_start_date, (now() at time zone 'Asia/Manila')::date)
        and not exists (
          select 1 from public.shop_schedule_events as event
          where event.shop_id = p_shop_id and event.event_type = 'blocked'
            and case when event.burial_only then event.event_date = p_wake_end_date + days.delta
                     else event.event_date between p_wake_start_date and p_wake_end_date + days.delta end
        )
      order by distance, burial_date
      limit 2
    ) candidate;
  end if;

  select count(*)::integer into active_bookings
  from public.funeral_service_requests as request
  where request."shopId" = p_shop_id
    and (p_exclude_request_id is null or request.id <> p_exclude_request_id)
    and request.status in ('accepted_by_shop', 'awaiting_payment', 'payment_submitted', 'payment_verified', 'awaiting_customer_confirmation')
    and request."wakeStartDate" <= p_wake_end_date
    and request."wakeEndDate" >= p_wake_start_date;

  return jsonb_build_object(
    'available', availability_reason is null,
    'reason', availability_reason,
    'message', case availability_reason
      when 'product_unavailable' then 'This casket is not available from the selected shop.'
      when 'out_of_stock' then 'This casket is currently out of stock.'
      when 'blocked_date' then 'The shop marked part of this wake schedule as unavailable.'
      when 'burial_fully_booked' then 'The shop is fully booked for burials on ' || to_char(p_wake_end_date, 'FMDay, FMMon FMDD, YYYY') || '. '
        || coalesce('Try changing the wake end date to ' || nearby_burial_dates || '.', 'Choose another wake end date or contact the shop for help.')
      else 'The shop is available for these dates.'
    end,
    'capacity', null,
    'activeBookings', active_bookings,
    'remainingCapacity', null,
    'blockedDate', blocked_date,
    'stock', product_stock
  );
end;
$$;

comment on function public.get_funeral_service_availability(uuid, date, date, text, uuid) is
  'Checks casket stock, unavailable wake dates, and burial closures on the wake end date.';
