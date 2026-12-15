-- LiDress migration 4: maintenance mode ("under construction") with an access code.
-- Run after admin.sql. Safe to run again. The code is kept here, never in the website's files.

create table if not exists public.site_settings (
  id int primary key default 1 check (id = 1),
  maintenance boolean not null default true,
  preview_code text not null check (preview_code ~ '^[0-9A-Za-z]{4,12}$'),
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;   -- no policies and no grants: not readable through the API
revoke all on public.site_settings from anon, authenticated;
insert into public.site_settings (id, maintenance, preview_code) values (1, true, '300100') on conflict (id) do nothing;

-- Anyone may ask: is the site in maintenance, and does this code open it?
create or replace function public.site_gate(p_code text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'maintenance', s.maintenance,
    'ok', (not s.maintenance) or (p_code is not null and p_code = s.preview_code))
  from public.site_settings s where s.id = 1;
$$;

-- Managers read and change the settings from the admin.
create or replace function public.admin_site_settings() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff(array['manager']);
  return (select jsonb_build_object('maintenance', maintenance, 'code', preview_code, 'updated_at', updated_at)
            from public.site_settings where id = 1);
end $$;

create or replace function public.admin_set_site_settings(p_maintenance boolean, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare prev public.site_settings;
begin
  perform public.require_staff(array['manager']);
  if p_code is null or p_code !~ '^[0-9A-Za-z]{4,12}$' then raise exception 'הקוד צריך להיות 4 עד 12 ספרות או אותיות באנגלית'; end if;
  select * into prev from public.site_settings where id = 1 for update;
  update public.site_settings set maintenance = p_maintenance, preview_code = p_code, updated_at = now() where id = 1;
  perform public.audit('site.settings', 'site', null, null,
                       jsonb_build_object('maintenance', prev.maintenance, 'code_changed', false),
                       jsonb_build_object('maintenance', p_maintenance, 'code_changed', prev.preview_code is distinct from p_code));
end $$;

revoke execute on function public.admin_site_settings() from public, anon;
revoke execute on function public.admin_set_site_settings(boolean, text) from public, anon;
grant execute on function public.site_gate(text) to anon, authenticated;
grant execute on function public.admin_site_settings(), public.admin_set_site_settings(boolean, text) to authenticated;
