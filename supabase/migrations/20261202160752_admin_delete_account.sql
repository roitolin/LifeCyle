create or replace function private.admin_delete_account(p_user_id uuid, p_confirmation text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text;
  target_role text;
begin
  if actor_id is null then
    raise exception 'Sign in to System Admin and try again.' using errcode = '42501';
  end if;

  select profile.role into actor_role
  from public.users profile
  where profile.id = actor_id and not coalesce(profile.disabled, false)
  for share;

  if actor_role is null or actor_role not in ('admin', 'super_admin') then
    raise exception 'You do not have permission to delete accounts.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.sessions session
    where session.user_id = actor_id
      and session.id = nullif(auth.jwt()->>'session_id', '')::uuid
      and (session.not_after is null or session.not_after > now())
    for share
  ) then
    raise exception 'Sign in to System Admin again before deleting an account.' using errcode = '42501';
  end if;

  if p_confirmation is distinct from 'DELETE' or p_user_id is null then
    raise exception 'Select an account and type DELETE exactly.' using errcode = '22023';
  end if;
  if p_user_id = actor_id then
    raise exception 'Use Privacy & Data to delete your own account.' using errcode = '42501';
  end if;

  -- Lock the profile so new rows with foreign keys to this account must wait.
  select profile.role into target_role from public.users profile
  where profile.id = p_user_id for update;
  if not found then
    if exists (select 1 from auth.users account where account.id = p_user_id) then
      raise exception 'This account has no profile in the Users list.' using errcode = 'P0002';
    end if;
    return true;
  end if;
  if target_role = 'super_admin'
    or (target_role in ('admin', 'funeral_admin') and actor_role <> 'super_admin') then
    raise exception 'You do not have permission to delete this administrator.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.funeral_service_requests request
    where (request."requesterId" = p_user_id or request."shopId" = p_user_id)
      and coalesce(request.status, '') not in ('completed', 'declined_by_shop', 'cancelled_by_requester')
  ) then
    raise exception 'Resolve this account’s open service requests before deleting it.';
  end if;
  if exists (
    select 1 from public.funeral_shops shop
    where shop.id = p_user_id and shop.status is distinct from 'deleted'
  ) then
    raise exception 'Settle any outstanding funds and close this account’s shop in Shop Center before deleting the account.';
  end if;
  if exists (
    select 1 from public.funeral_service_requests request
    where (request."requesterId" = p_user_id or request."shopId" = p_user_id)
      and request.status = 'completed'
  ) or exists (
    select 1 from public.shop_payments payment
    where payment."shopId" = p_user_id and payment.status in ('pending', 'verified')
  ) or exists (
    select 1 from public.shop_withdrawals withdrawal where withdrawal."shopId" = p_user_id
  ) then
    raise exception 'This account has service, payment, or withdrawal records that must be retained.';
  end if;

  -- Retain stored files under system ownership. Directly deleting their metadata
  -- would leave the actual file behind and could break links in other records.
  update storage.objects
  set owner = null, owner_id = null
  where owner_id = p_user_id::text or (owner_id is null and owner = p_user_id);

  delete from auth.users account where account.id = p_user_id;
  if not found then
    raise exception 'The sign-in record for this account could not be found.' using errcode = 'P0002';
  end if;

  insert into public.admin_audit_logs ("adminId", action, "targetType", "targetId", summary)
  values (actor_id, 'account_deleted', 'user', p_user_id::text, 'Deleted an account from System Admin');

  return true;
exception
  when foreign_key_violation then
    raise exception 'This account has linked records that must be retained.';
end;
$$;

create or replace function public.admin_delete_account(p_user_id uuid, p_confirmation text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select private.admin_delete_account(p_user_id, p_confirmation);
$$;

revoke all on function private.admin_delete_account(uuid, text), public.admin_delete_account(uuid, text)
from public, anon;
grant execute on function private.admin_delete_account(uuid, text), public.admin_delete_account(uuid, text)
to authenticated;

-- Keep account-management roles from being rewritten by lower-privilege
-- administrators before a destructive account action.
create or replace function private.protect_account_role_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not exists (
    select 1 from public.users profile
    where profile.id = auth.uid() and profile.role = 'super_admin' and not coalesce(profile.disabled, false)
  ) then
    raise exception 'Only a System Admin can change account roles.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_account_role_changes() from public, anon, authenticated;

create trigger protect_account_role_changes before update of role on public.users
for each row when (old.role is distinct from new.role)
execute function private.protect_account_role_changes();
