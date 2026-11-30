create policy "Conversation participants can receive typing indicators"
  on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.id = (select substring(realtime.topic() from '^chat-typing:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$')::uuid)
        and (select auth.uid()) = any(conversation.participants)
        and not exists (
          select 1
          from public.user_blocks as block
          where block."blockerId" = any(conversation.participants)
            and block."blockedId" = any(conversation.participants)
        )
    )
  );

create policy "Conversation participants can send typing indicators"
  on realtime.messages for insert to authenticated
  with check (
    extension = 'broadcast'
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.id = (select substring(realtime.topic() from '^chat-typing:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$')::uuid)
        and (select auth.uid()) = any(conversation.participants)
        and not exists (
          select 1
          from public.user_blocks as block
          where block."blockerId" = any(conversation.participants)
            and block."blockedId" = any(conversation.participants)
        )
    )
  );
