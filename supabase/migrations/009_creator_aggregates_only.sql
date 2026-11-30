-- Creators see totals, never household rows.
-- Privacy Policy 3.2 and the Platform Content License Agreement 7.1 promise that a creator
-- can see aggregate numbers only. Creator Studio now gets every number it shows from the
-- creator-stats edge function, so the tenant-owner read paths on household data are removed.
-- Households keep full access to their own rows; platform admins are unaffected.

drop policy if exists family_profiles_select on public.family_profiles;
create policy family_profiles_select on public.family_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists weekly_menus_select on public.weekly_menus;
create policy weekly_menus_select on public.weekly_menus
  for select to authenticated
  using (family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid())));

drop policy if exists user_profiles_select_own on public.user_profiles;
create policy user_profiles_select_own on public.user_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Individual purchase rows (who bought what, and when) stay with the buyer and platform admins.
drop policy if exists creators_select_tenant_purchases on public.user_purchases;
