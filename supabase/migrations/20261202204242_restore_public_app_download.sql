-- Guests can read the published download without evaluating the admin check.
alter policy "Anyone can read active app download settings"
  on public.app_download_settings
  using (is_active and download_url is not null);

create policy "Admins can read app download settings"
  on public.app_download_settings
  for select
  to authenticated
  using ((select public.current_user_can_manage_app_settings()));

-- The public download only needs the singleton ID, publication flag, and URL.
revoke select on public.app_download_settings from anon;
grant select (id, is_active, download_url) on public.app_download_settings to anon;
