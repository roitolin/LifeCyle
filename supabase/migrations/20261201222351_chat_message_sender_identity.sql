alter table public.messages add column "sentAsShop" boolean;

comment on column public.messages."sentAsShop" is
  'Identity selected by the sending surface. Null denotes messages from clients that did not record it.';

create function private.guard_chat_sender_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE' then
    if new."sentAsShop" is distinct from old."sentAsShop" then
      raise exception 'The sender identity cannot be changed.' using errcode = '42501';
    end if;
  elsif new."sentAsShop" is true and not exists (
    select 1 from public.funeral_shops as shop where shop.id = new."senderId"
  ) then
    raise exception 'A registered shop is required to send as a shop.' using errcode = '42501';
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_chat_sender_identity() from public, anon, authenticated;
create trigger guard_chat_sender_identity
before insert or update of "sentAsShop" on public.messages
for each row execute function private.guard_chat_sender_identity();

grant select ("sentAsShop"), insert ("sentAsShop") on public.messages to authenticated;

create or replace view public.chat_messages
with (security_invoker = true)
as
select
  message.id,
  message."conversationId",
  message."senderId",
  private.decrypt_chat_message(message.id, message.text) as text,
  message."readBy",
  message.timestamp,
  message."deliveredTo",
  message.reactions,
  message."replyToId",
  message."editedAt",
  message."mediaUrl",
  message."mediaType",
  message."mediaDuration",
  message."mediaName",
  message."sentAsShop"
from public.messages as message;

-- The header and list use the most recent incoming message, even after the
-- viewer replies. Keep both profiles available for older messages in the thread.
create function private.get_chat_conversation_identities(target_conversation_ids uuid[])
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
  select chat.id, partner.id, nullif(btrim(profile."fullName"), ''),
    profile."photoURL", profile.gender, shop."shopName", shop."shopImageUrl",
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

create function public.get_chat_conversation_identities(target_conversation_ids uuid[])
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
security invoker
set search_path = ''
as $function$
  select * from private.get_chat_conversation_identities(target_conversation_ids);
$function$;

revoke all on function private.get_chat_conversation_identities(uuid[]) from public, anon, authenticated;
revoke all on function public.get_chat_conversation_identities(uuid[]) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.get_chat_conversation_identities(uuid[]) to authenticated;
grant execute on function public.get_chat_conversation_identities(uuid[]) to authenticated;

create or replace function public.create_chat_message_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  sender_label text;
begin
  select coalesce(
    nullif(btrim(shop."shopName"), ''),
    nullif(btrim(sender."fullName"), ''),
    nullif(split_part(sender.email, '@', 1), ''),
    'Someone'
  )
  into sender_label
  from public.users as sender
  left join public.funeral_shops as shop on shop.id = sender.id and new."sentAsShop" is true
  where sender.id = new."senderId";

  insert into public.notifications ("userId", type, title, body, data, read, "createdAt")
  select
    participant.id,
    'chat_message',
    'New message from ' || coalesce(sender_label, 'Someone'),
    'You received a new encrypted message.',
    jsonb_build_object(
      'conversationId', new."conversationId",
      'otherUserId', new."senderId",
      'senderId', new."senderId",
      'messageId', new.id,
      'screen', 'Chat'
    ),
    false,
    coalesce(new.timestamp, now())
  from public.conversations as conversation
  cross join lateral unnest(conversation.participants) as participant(id)
  where conversation.id = new."conversationId"
    and participant.id <> new."senderId"
    and not (participant.id = any(coalesce(new."readBy", array[]::uuid[])));

  return new;
end;
$function$;

notify pgrst, 'reload schema';
