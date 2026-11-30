create table public.shop_chat_quick_replies (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.funeral_shops(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 100),
  response_type text not null check (response_type in ('text', 'image', 'video')),
  response_body text not null,
  created_at timestamptz not null default now(),
  constraint shop_chat_quick_reply_body_valid check (
    (response_type = 'text' and char_length(btrim(response_body)) between 1 and 1200)
    or (
      response_type in ('image', 'video') and char_length(response_body) <= 2048
      and response_body ~ '^https://[^/?#@]+([/?#].*)?$'
      and response_body !~ '[[:space:][:cntrl:]]'
      and position(chr(92) in response_body) = 0
    )
  )
);

create index shop_chat_quick_replies_shop_order_idx
  on public.shop_chat_quick_replies (shop_id, created_at, id);

alter table public.shop_chat_quick_replies enable row level security;
revoke all on table public.shop_chat_quick_replies from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_chat_quick_replies to authenticated;

create policy "Shops manage their chat replies"
  on public.shop_chat_quick_replies for all to authenticated
  using (shop_id = (select auth.uid()))
  with check (shop_id = (select auth.uid()));

create policy "Customers can read replies for their shop conversations"
  on public.shop_chat_quick_replies for select to authenticated
  using (
    exists (
      select 1 from public.conversations as chat
      where chat."shopId" = shop_chat_quick_replies.shop_id
        and (select auth.uid()) = any(chat.participants)
        and chat."shopId" = any(chat.participants)
        and cardinality(chat.participants) = 2
    )
  );

-- Retain the source of generated messages for rate limiting. The existing
-- column grants keep clients from setting this field on regular messages.
alter table public.messages add column automated_reply boolean not null default false;

create function private.send_shop_quick_reply(p_conversation_id uuid, p_reply_id uuid, p_click_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer_id uuid := (select auth.uid());
  chat public.conversations%rowtype;
  reply public.shop_chat_quick_replies%rowtype;
  message_time timestamptz;
  attachment_type text;
  message_text text;
  applied_id uuid;
begin
  if customer_id is null or p_click_id is null then
    raise exception 'Authentication and a valid click ID are required.' using errcode = '42501';
  end if;

  select c.* into chat
  from public.conversations as c
  where c.id = p_conversation_id
    and c."shopId" <> customer_id
    and customer_id = any(c.participants)
    and c."shopId" = any(c.participants)
    and cardinality(c.participants) = 2
  for update;
  if not found then
    raise exception 'Quick replies are available only in your shop conversations.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.messages as m
    where m.id = p_click_id and m."conversationId" = chat.id and m.automated_reply
  ) then
    return p_click_id;
  end if;

  if exists (
    select 1 from public.user_blocks as b
    where (b."blockerId" = customer_id and b."blockedId" = chat."shopId")
       or (b."blockerId" = chat."shopId" and b."blockedId" = customer_id)
  ) then
    raise exception 'Messaging is unavailable for this conversation.' using errcode = '42501';
  end if;

  select template.* into reply
  from public.shop_chat_quick_replies as template
  join public.funeral_shops as shop on shop.id = template.shop_id
  where template.id = p_reply_id and template.shop_id = chat."shopId"
    and shop.status in ('verified', 'live', 'offline');
  if not found then
    raise exception 'This quick reply is no longer available.' using errcode = '22023';
  end if;

  message_time := clock_timestamp();
  if exists (
    select 1 from public.messages as m
    where m."conversationId" = chat.id and m.automated_reply
      and m.timestamp > message_time - interval '750 milliseconds'
  ) then
    raise exception 'Please wait a moment before choosing another quick reply.' using errcode = '22023';
  end if;

  message_text := 'Automated reply' || chr(10) || btrim(reply.question);
  if reply.response_type = 'text' then
    message_text := message_text || chr(10) || chr(10) || btrim(reply.response_body);
  else
    attachment_type := reply.response_type;
  end if;

  insert into public.messages (
    id, "conversationId", "senderId", text, "readBy", timestamp,
    "mediaUrl", "mediaType", "mediaName", automated_reply
  ) values (
    p_click_id, chat.id, chat."shopId", message_text, array[chat."shopId", customer_id], message_time,
    case when attachment_type is not null then reply.response_body end,
    attachment_type,
    case reply.response_type when 'video' then 'Play video' when 'image' then 'Shop photo' end,
    true
  )
  on conflict (id) do nothing
  returning id into applied_id;
  if applied_id is null then
    raise exception 'This quick reply could not be sent. Try again.' using errcode = '22023';
  end if;

  update public.conversations
  set "lastMessage" = jsonb_build_object(
        'id', applied_id, 'text', 'Automated reply', 'senderId', chat."shopId",
        'timestamp', message_time, 'readBy', array[chat."shopId", customer_id], 'mediaType', attachment_type
      ),
      "updatedAt" = message_time
  where id = chat.id and "updatedAt" <= message_time;

  return applied_id;
end;
$$;

create function public.send_shop_quick_reply(p_conversation_id uuid, p_reply_id uuid, p_click_id uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.send_shop_quick_reply(p_conversation_id, p_reply_id, p_click_id);
$$;

revoke all on function private.send_shop_quick_reply(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.send_shop_quick_reply(uuid, uuid, uuid) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.send_shop_quick_reply(uuid, uuid, uuid) to authenticated;
grant execute on function public.send_shop_quick_reply(uuid, uuid, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shop_chat_quick_replies'
    ) then
    alter publication supabase_realtime add table public.shop_chat_quick_replies;
  end if;
end;
$$;

notify pgrst, 'reload schema';
