-- Return only the identity fields needed by a participant in an existing chat.
create schema if not exists private;

create or replace function private.get_chat_partner_identities(target_ids uuid[])
returns table (
  id uuid,
  "fullName" text,
  "photoURL" text,
  gender text,
  "shopName" text,
  "shopImageUrl" text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with viewer as (
    select auth.uid() as id
  ), roles as (
    select target.id, bool_or(chat."shopId" = target.id) as receives_shop_chat
    from viewer
    cross join (select distinct unnest(target_ids) as id) as target
    join public.conversations as chat on chat.participants @> array[viewer.id, target.id]
    where viewer.id is not null and target.id <> viewer.id
    group by target.id
  )
  select roles.id, profile."fullName", to_jsonb(profile)->>'photoURL', profile.gender,
    shop."shopName", shop."shopImageUrl"
  from roles
  left join public.users as profile on profile.id = roles.id
  left join public.funeral_shops as shop on shop.id = roles.id and roles.receives_shop_chat;
$function$;

create or replace function public.get_chat_partner_identities(target_ids uuid[])
returns table (
  id uuid,
  "fullName" text,
  "photoURL" text,
  gender text,
  "shopName" text,
  "shopImageUrl" text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select * from private.get_chat_partner_identities(target_ids);
$function$;

revoke all on function private.get_chat_partner_identities(uuid[]) from public, anon, authenticated;
revoke all on function public.get_chat_partner_identities(uuid[]) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.get_chat_partner_identities(uuid[]) to authenticated;
grant execute on function public.get_chat_partner_identities(uuid[]) to authenticated;

notify pgrst, 'reload schema';
