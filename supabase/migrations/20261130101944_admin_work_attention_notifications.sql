create function private.notify_admin_work_attention()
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
  needs_review boolean;
  event_key text;
begin
  case tg_table_name
    when 'funeral_shops' then
      if tg_op = 'UPDATE' and old.status is not distinct from new.status then
        return null;
      end if;
      alert_type := 'shop_application_submitted';
      alert_title := 'New Funeral Shop Application';
      alert_body := 'A funeral shop application is ready for review.';
      alert_data := jsonb_build_object('shopId', new.id);
      needs_review := new.status = 'pending';
    when 'funeral_shop_payout_accounts' then
      if new."channelCode" not in ('PH_BDO', 'PH_BPI', 'PH_UBP', 'PH_METROBANK', 'PH_LANDBANK', 'PH_PNB', 'PH_RCBC', 'PH_CHINABANK', 'PH_SECURITYBANK') then
        return null;
      end if;
      if tg_op = 'UPDATE' and (old."verifiedByAdmin", old."accountName", old."accountNumber", old."accountEmail")
         is not distinct from (new."verifiedByAdmin", new."accountName", new."accountNumber", new."accountEmail") then
        return null;
      end if;
      alert_type := 'withdrawal_account_submitted';
      alert_title := 'Bank Withdrawal Account Submitted';
      alert_body := 'A shop submitted a bank account for withdrawal review.';
      alert_data := jsonb_build_object('shopId', new."shopId", 'payoutAccountId', new.id);
      needs_review := new."verifiedByAdmin" is not true;
    when 'funeral_service_requests' then
      alert_type := 'service_request_created';
      alert_title := 'New Service Request';
      alert_body := 'A customer submitted a funeral service request.';
      alert_data := jsonb_build_object('requestId', new.id, 'shopId', new."shopId");
      needs_review := true;
    when 'abuse_reports' then
      if old.status is not distinct from new.status or coalesce(new.status, 'open') = 'open' then
        return null;
      end if;
      alert_type := 'abuse_report';
      alert_data := jsonb_build_object('reportId', new.id);
      needs_review := false;
    else
      return null;
  end case;

  if tg_op = 'UPDATE' then
    update public.notifications
    set read = true
    where read = false and type = alert_type and data @> alert_data;
  end if;

  if needs_review is not true then
    return null;
  end if;

  event_key := 'admin:' || alert_type || ':' || new.id::text || ':' || statement_timestamp()::text;
  insert into public.notifications ("userId", type, title, body, data, read, dedupe_key)
  select id, alert_type, alert_title, alert_body, alert_data, false, event_key
  from public.users
  where role in ('admin', 'super_admin') and not coalesce(disabled, false)
  on conflict ("userId", dedupe_key) do nothing;

  return null;
end;
$function$;

revoke all on function private.notify_admin_work_attention() from public, anon, authenticated;

create trigger notify_admin_attention_on_shop_application
after insert or update of status on public.funeral_shops
for each row execute function private.notify_admin_work_attention();

create trigger notify_admin_attention_on_withdrawal_account
after insert or update of "verifiedByAdmin", "accountName", "accountNumber", "accountEmail" on public.funeral_shop_payout_accounts
for each row execute function private.notify_admin_work_attention();

create trigger notify_admin_attention_on_service_request
after insert on public.funeral_service_requests
for each row execute function private.notify_admin_work_attention();

do $migration$
begin
  if to_regclass('public.abuse_reports') is not null then
    execute 'create trigger clear_admin_attention_on_report_review after update of status on public.abuse_reports
      for each row execute function private.notify_admin_work_attention()';
  end if;
end;
$migration$;
