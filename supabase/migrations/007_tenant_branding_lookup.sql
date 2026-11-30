-- Public, read-only view of a creator app's branding.
-- The app uses this (supabase.rpc('tenant_branding')) instead of reading the
-- tenants table, so the table itself can stay private to the app's owner and
-- platform admins (see 008). Returns branding fields only: no Stripe IDs,
-- billing status, owner or agreement dates.

create or replace function public.tenant_branding()
returns table (
  id uuid,
  name text,
  subdomain text,
  brand_name text,
  primary_color text,
  tagline text,
  logo_url text,
  custom_domain text
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.name, t.subdomain, t.brand_name, t.primary_color, t.tagline, t.logo_url, t.custom_domain
  from public.tenants t
$$;

revoke all on function public.tenant_branding() from public;
grant execute on function public.tenant_branding() to anon, authenticated;
