alter policy "Admins can read permitted activity logs"
on public.admin_audit_logs
to authenticated
using (
  (select exists (
    select 1
    from public.users as viewer
    where viewer.id = (select auth.uid())
      and viewer.role in ('admin', 'super_admin')
      and not coalesce(viewer.disabled, false)
  ))
);
