create table if not exists public.abuse_reports (
  id uuid primary key default gen_random_uuid(),
  "reporterId" uuid not null,
  "targetUserId" uuid not null,
  "reporterName" text,
  "targetName" text,
  "conversationId" uuid references public.conversations(id) on delete set null,
  "requestId" uuid references public.funeral_service_requests(id) on delete set null,
  source text not null default 'app',
  reason text not null check (char_length(btrim(reason)) between 1 and 80),
  details text check (char_length(details) <= 1500),
  "evidenceURL" text,
  "evidencePath" text,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

alter table public.abuse_reports add column if not exists "evidencePath" text;
alter table public.abuse_reports enable row level security;
revoke all on table public.abuse_reports from public, anon, authenticated;
grant select, insert on table public.abuse_reports to authenticated;
grant update (status, "updatedAt") on table public.abuse_reports to authenticated;

create index if not exists abuse_reports_reporter_idx on public.abuse_reports ("reporterId");
create index if not exists abuse_reports_created_at_idx on public.abuse_reports ("createdAt" desc);
create index if not exists abuse_reports_evidence_path_idx on public.abuse_reports ("evidencePath") where "evidencePath" is not null;

-- Storage checks attachment without re-entering the report insert policy.
create function private.has_abuse_report_evidence(object_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.abuse_reports r
    where r."evidencePath" = object_path
      and (r."reporterId" = (select auth.uid()) or (select private.is_admin_notification_recipient(auth.uid())))
  );
$$;
revoke all on function private.has_abuse_report_evidence(text) from public, anon, authenticated;
grant execute on function private.has_abuse_report_evidence(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('abuse-report-evidence', 'abuse-report-evidence', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Reporters and admins can read abuse reports"
on public.abuse_reports for select to authenticated
using ("reporterId" = (select auth.uid()) or (select private.is_admin_notification_recipient(auth.uid())));

create policy "Members can submit their own abuse reports"
on public.abuse_reports for insert to authenticated
with check (
  "reporterId" = (select auth.uid())
  and "targetUserId" <> (select auth.uid())
  and status = 'open'
  and (source <> 'chat' or "conversationId" is not null)
  and ("conversationId" is null or exists (
    select 1 from public.conversations c
    where c.id = abuse_reports."conversationId"
      and (select auth.uid()) = any(c.participants)
      and abuse_reports."targetUserId" = any(c.participants)
  ))
  and ("evidencePath" is null or (
    "evidencePath" in (
      "reporterId"::text || '/' || id::text || '.jpg',
      "reporterId"::text || '/' || id::text || '.png',
      "reporterId"::text || '/' || id::text || '.webp'
    )
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'abuse-report-evidence' and o.name = abuse_reports."evidencePath"
    )
  ))
);

create policy "Moderation admins can update report status"
on public.abuse_reports for update to authenticated
using ((select private.is_admin_notification_recipient(auth.uid())))
with check ((select private.is_admin_notification_recipient(auth.uid())));

create policy "Reporters can upload their own evidence photos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'abuse-report-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
);

create policy "Reporters and moderation admins can read private evidence"
on storage.objects for select to authenticated
using (
  bucket_id = 'abuse-report-evidence'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((select private.is_admin_notification_recipient(auth.uid())) and private.has_abuse_report_evidence(name))
  )
);

create policy "Reporters can remove uploads not attached to a report"
on storage.objects for delete to authenticated
using (
  bucket_id = 'abuse-report-evidence'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not private.has_abuse_report_evidence(name)
);

create or replace trigger notify_admins_on_abuse_report
after insert on public.abuse_reports
for each row execute function private.notify_admins_from_saved_activity();

create or replace trigger clear_admin_attention_on_report_review
after update of status on public.abuse_reports
for each row execute function private.notify_admin_work_attention();
