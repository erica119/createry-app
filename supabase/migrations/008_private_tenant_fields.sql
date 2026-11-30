-- Make the tenants table private.
-- Before: tenants_public_select (using true) let anyone, signed in or not, read
-- every column, including stripe_account_id, stripe_customer_id, owner_id,
-- subscription_status and agreement dates. tenants_select also let any
-- household read its app's full row through the app_tenant_id claim.
-- After: only the app's owner and platform admins can read the row. Everyone
-- else reads branding through public.tenant_branding() (007).
-- Apply only after the app build that uses tenant_branding() is live.

drop policy if exists tenants_public_select on public.tenants;
drop policy if exists tenants_select on public.tenants;

create policy tenants_select on public.tenants
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
  );
