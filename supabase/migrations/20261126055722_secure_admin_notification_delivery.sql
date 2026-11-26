create or replace function private.is_admin_notification_recipient(recipient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.users
    where id = recipient_id and role in ('admin', 'super_admin')
  );
$function$;

revoke all on function private.is_admin_notification_recipient(uuid) from public, anon, authenticated;
grant execute on function private.is_admin_notification_recipient(uuid) to authenticated;

create policy "Admin notifications must come from the server"
on public.notifications as restrictive
for insert to authenticated
with check (not private.is_admin_notification_recipient("userId"));

create or replace function private.notify_admins_from_saved_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  alert_type text;
  alert_title text;
  alert_body text;
  alert_data jsonb;
  event_key text;
  rating_day date := (statement_timestamp() at time zone 'UTC')::date;
  rating_user_id uuid;
begin
  case tg_table_name
    when 'app_feedback' then
      alert_type := 'feedback_new';
      alert_title := 'New App Feedback';
      alert_body := 'A member posted app feedback.';
      alert_data := jsonb_build_object('feedbackId', new.id);
      event_key := 'admin:feedback_new:' || new.id;
    when 'app_ratings' then
      if tg_op = 'DELETE' then
        if (select auth.uid()) is distinct from old."userId" then
          return null;
        end if;
        rating_user_id := old."userId";
      else
        if tg_op = 'UPDATE' then
          if (old.rating, old."isAnonymous") is not distinct from (new.rating, new."isAnonymous") then
            return null;
          end if;
        end if;
        rating_user_id := new."userId";
      end if;
      alert_type := 'rating_update';
      alert_title := 'App Rating Updated';
      alert_body := 'A member updated their app rating.';
      event_key := format('admin:rating_update:app:%s:%s', rating_user_id, rating_day);
    when 'funeral_product_feedback' then
      alert_type := 'feedback_new';
      alert_title := 'New Funeral Product Feedback';
      alert_body := 'A verified customer posted product feedback.';
      alert_data := jsonb_build_object('productId', new."productId", 'shopId', new."shopId");
      event_key := 'admin:feedback_new:product:' || new.id;
    when 'funeral_product_ratings' then
      if tg_op = 'UPDATE' then
        if old.rating is not distinct from new.rating then
          return null;
        end if;
      end if;
      alert_type := 'rating_update';
      alert_title := 'Funeral Product Rating';
      alert_body := 'A verified customer updated a product rating.';
      alert_data := jsonb_build_object('productId', new."productId", 'shopId', new."shopId");
      event_key := format('admin:rating_update:product:%s:%s:%s', new."productId", new."userId", rating_day);
    when 'abuse_reports' then
      alert_type := 'abuse_report';
      alert_title := 'New Abuse Report';
      alert_body := 'A user submitted an abuse report.';
      alert_data := jsonb_build_object('reportId', new.id, 'reporterId', new."reporterId", 'targetUserId', new."targetUserId");
      event_key := 'admin:abuse_report:' || new.id;
    else
      raise exception 'Unsupported admin notification source.';
  end case;

  insert into public.notifications ("userId", type, title, body, data, read, dedupe_key)
  select id, alert_type, alert_title, alert_body, alert_data, false, event_key
  from public.users
  where role in ('admin', 'super_admin') and not coalesce(disabled, false)
  on conflict ("userId", dedupe_key) do nothing;

  return null;
end;
$function$;

revoke all on function private.notify_admins_from_saved_activity() from public, anon, authenticated;

create trigger notify_admins_on_app_feedback
after insert on public.app_feedback
for each row execute function private.notify_admins_from_saved_activity();

create trigger notify_admins_on_app_rating
after insert or update of rating, "isAnonymous" or delete on public.app_ratings
for each row execute function private.notify_admins_from_saved_activity();

create trigger notify_admins_on_product_feedback
after insert on public.funeral_product_feedback
for each row execute function private.notify_admins_from_saved_activity();

create trigger notify_admins_on_product_rating
after insert or update of rating on public.funeral_product_ratings
for each row execute function private.notify_admins_from_saved_activity();

do $migration$
begin
  if to_regclass('public.abuse_reports') is not null then
    execute 'create trigger notify_admins_on_abuse_report after insert on public.abuse_reports
      for each row execute function private.notify_admins_from_saved_activity()';
  end if;
end;
$migration$;

-- Older clients still call this after saving the source record. Delivery now
-- happens in the source transaction, so acknowledge the legacy call without an insert.
create or replace function public.notify_active_admins(
  p_type text,
  p_title text,
  p_body text,
  p_data jsonb default null,
  p_dedupe_key text default null
)
returns integer
language sql
security invoker
set search_path = ''
as $function$
  select 0;
$function$;

revoke execute on function public.notify_active_admins(text, text, text, jsonb, text) from public, anon;
grant execute on function public.notify_active_admins(text, text, text, jsonb, text) to authenticated;

notify pgrst, 'reload schema';
