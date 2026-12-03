-- Use the public profile name first, then the name the user supplied at sign-up.
-- Never return the customer's email address through a chat identity endpoint.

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
  select roles.id,
    coalesce(
      case when lower(btrim(profile."fullName")) not in ('customer', 'user')
        then nullif(btrim(profile."fullName"), '') end,
      case when lower(btrim(account.raw_user_meta_data->>'fullName')) not in ('customer', 'user')
        then nullif(btrim(account.raw_user_meta_data->>'fullName'), '') end,
      case when lower(btrim(account.raw_user_meta_data->>'full_name')) not in ('customer', 'user')
        then nullif(btrim(account.raw_user_meta_data->>'full_name'), '') end,
      case when lower(btrim(account.raw_user_meta_data->>'name')) not in ('customer', 'user')
        then nullif(btrim(account.raw_user_meta_data->>'name'), '') end
    ),
    coalesce(
      nullif(btrim(profile."photoURL"), ''),
      nullif(btrim(account.raw_user_meta_data->>'photoURL'), ''),
      nullif(btrim(account.raw_user_meta_data->>'avatar_url'), '')
    ),
    coalesce(profile.gender, account.raw_user_meta_data->>'gender'),
    shop."shopName", shop."shopImageUrl"
  from roles
  left join public.users as profile on profile.id = roles.id
  left join auth.users as account on account.id = roles.id
  left join public.funeral_shops as shop on shop.id = roles.id and roles.receives_shop_chat;
$function$;

create or replace function private.get_chat_conversation_identities(target_conversation_ids uuid[])
returns table (
  "conversationId" uuid,
  id uuid,
  "fullName" text,
  "photoURL" text,
  gender text,
  "shopName" text,
  "shopImageUrl" text,
  "showShop" boolean
)
language sql
stable
security definer
set search_path = ''
as $function$
  with viewer as (select auth.uid() as id)
  select chat.id, partner.id,
    coalesce(
      case when lower(btrim(profile."fullName")) not in ('customer', 'user')
        then nullif(btrim(profile."fullName"), '') end,
      case when lower(btrim(account.raw_user_meta_data->>'fullName')) not in ('customer', 'user')
        then nullif(btrim(account.raw_user_meta_data->>'fullName'), '') end,
      case when lower(btrim(account.raw_user_meta_data->>'full_name')) not in ('customer', 'user')
        then nullif(btrim(account.raw_user_meta_data->>'full_name'), '') end,
      case when lower(btrim(account.raw_user_meta_data->>'name')) not in ('customer', 'user')
        then nullif(btrim(account.raw_user_meta_data->>'name'), '') end
    ),
    coalesce(
      nullif(btrim(profile."photoURL"), ''),
      nullif(btrim(account.raw_user_meta_data->>'photoURL'), ''),
      nullif(btrim(account.raw_user_meta_data->>'avatar_url'), '')
    ),
    coalesce(profile.gender, account.raw_user_meta_data->>'gender'),
    shop."shopName", shop."shopImageUrl",
    coalesce(latest."sentAsShop", chat."shopId" = partner.id, false)
  from viewer
  join public.conversations as chat on chat.participants @> array[viewer.id]
  cross join lateral (
    select member.id
    from unnest(chat.participants) as member(id)
    where member.id <> viewer.id
    limit 1
  ) as partner
  left join lateral (
    select message."sentAsShop"
    from public.messages as message
    where message."conversationId" = chat.id and message."senderId" = partner.id
    order by message.timestamp desc, message.id desc
    limit 1
  ) as latest on true
  left join public.users as profile on profile.id = partner.id
  left join auth.users as account on account.id = partner.id
  left join public.funeral_shops as shop on shop.id = partner.id and (
    chat."shopId" = partner.id
    or latest."sentAsShop" is true
    or exists (
      select 1 from public.messages as message
      where message."conversationId" = chat.id and message."senderId" = partner.id
        and message."sentAsShop" is true
    )
  )
  where viewer.id is not null and chat.id = any(target_conversation_ids);
$function$;

-- The public RPCs use POST. PostgREST must allow the rate limit hook to
-- update its counter before either read-only identity lookup runs.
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
volatile
security invoker
set search_path = ''
as $function$
  select * from private.get_chat_partner_identities(target_ids);
$function$;

create or replace function public.get_chat_conversation_identities(target_conversation_ids uuid[])
returns table (
  "conversationId" uuid,
  id uuid,
  "fullName" text,
  "photoURL" text,
  gender text,
  "shopName" text,
  "shopImageUrl" text,
  "showShop" boolean
)
language sql
volatile
security invoker
set search_path = ''
as $function$
  select * from private.get_chat_conversation_identities(target_conversation_ids);
$function$;

revoke all on function private.get_chat_partner_identities(uuid[]) from public, anon, authenticated;
revoke all on function private.get_chat_conversation_identities(uuid[]) from public, anon, authenticated;
revoke all on function public.get_chat_partner_identities(uuid[]) from public, anon, authenticated;
revoke all on function public.get_chat_conversation_identities(uuid[]) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.get_chat_partner_identities(uuid[]) to authenticated;
grant execute on function private.get_chat_conversation_identities(uuid[]) to authenticated;
grant execute on function public.get_chat_partner_identities(uuid[]) to authenticated;
grant execute on function public.get_chat_conversation_identities(uuid[]) to authenticated;

notify pgrst, 'reload schema';
