alter table public.funeral_service_requests
  add column shop_first_viewed_at timestamptz;

create function public.set_shop_request_first_view()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if TG_OP = 'INSERT' then
    new.shop_first_viewed_at := null;
  elsif new.shop_first_viewed_at is distinct from old.shop_first_viewed_at then
    if (select auth.uid()) is distinct from old."shopId"
      or old."shopId" is null
      or new."shopId" is distinct from old."shopId"
      or old.status is distinct from 'pending_shop_acceptance'
      or old.shop_first_viewed_at is not null
      or new.shop_first_viewed_at is null then
      raise exception 'Only the assigned shop can mark a pending request as viewed once.'
        using errcode = '42501';
    end if;
    new.shop_first_viewed_at := now();
  end if;
  return new;
end;
$$;

create trigger set_shop_request_first_view
before insert or update of shop_first_viewed_at on public.funeral_service_requests
for each row execute function public.set_shop_request_first_view();
