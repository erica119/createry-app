-- Household data isolation.
--
-- Before this migration, several policies matched on the creator's app (tenant) alone:
--   * any signed-in household could read every other household's weekly menus,
--     shopping lists, family profile and user profile in the same creator's app,
--     and could change their weekly menus;
--   * a signed-in user with no tenant claim fell back to the default tenant and
--     could read that tenant's households;
--   * any user could set role = 'creator' on their own profile, which unlocked
--     editing that creator's recipes, packs and premium content.
--
-- After it:
--   * a household reads and writes only rows for its own family;
--   * the creator who owns an app (tenants.owner_id) can read, not change, the
--     family profiles, weekly menus and user profiles in that app, for analytics;
--   * role = 'creator' is only allowed on a profile whose tenant the user owns,
--     and is_platform_admin can never be set from the app.
-- Edge functions use the service role and are not affected.

-- family_profiles -----------------------------------------------------------
drop policy if exists family_profiles_select on public.family_profiles;
drop policy if exists family_profiles_insert on public.family_profiles;
drop policy if exists family_profiles_update on public.family_profiles;
drop policy if exists family_profiles_delete on public.family_profiles;

create policy family_profiles_select on public.family_profiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or tenant_id in (select t.id from public.tenants t where t.owner_id = (select auth.uid()))
  );

create policy family_profiles_insert on public.family_profiles
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy family_profiles_update on public.family_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy family_profiles_delete on public.family_profiles
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- weekly_menus --------------------------------------------------------------
drop policy if exists weekly_menus_select on public.weekly_menus;
drop policy if exists weekly_menus_creator_select on public.weekly_menus;
drop policy if exists weekly_menus_insert on public.weekly_menus;
drop policy if exists weekly_menus_update on public.weekly_menus;
drop policy if exists weekly_menus_update_approval on public.weekly_menus;

create policy weekly_menus_select on public.weekly_menus
  for select to authenticated
  using (
    family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid()))
    or tenant_id in (select t.id from public.tenants t where t.owner_id = (select auth.uid()))
  );

create policy weekly_menus_insert on public.weekly_menus
  for insert to authenticated
  with check (family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid())));

create policy weekly_menus_update on public.weekly_menus
  for update to authenticated
  using (family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid())))
  with check (family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid())));

-- grocery_lists -------------------------------------------------------------
drop policy if exists grocery_lists_select on public.grocery_lists;
drop policy if exists grocery_lists_insert on public.grocery_lists;

create policy grocery_lists_select on public.grocery_lists
  for select to authenticated
  using (family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid())));

create policy grocery_lists_insert on public.grocery_lists
  for insert to authenticated
  with check (family_id in (select f.id from public.family_profiles f where f.user_id = (select auth.uid())));

-- user_profiles -------------------------------------------------------------
drop policy if exists user_profiles_select_own on public.user_profiles;
drop policy if exists user_profiles_insert_own on public.user_profiles;
drop policy if exists user_profiles_update_own on public.user_profiles;

create policy user_profiles_select_own on public.user_profiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or tenant_id in (select t.id from public.tenants t where t.owner_id = (select auth.uid()))
  );

create policy user_profiles_insert_own on public.user_profiles
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and coalesce(is_platform_admin, false) = false
    and (role is distinct from 'creator'
         or tenant_id in (select t.id from public.tenants t where t.owner_id = (select auth.uid())))
  );

create policy user_profiles_update_own on public.user_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and coalesce(is_platform_admin, false) = false
    and (role is distinct from 'creator'
         or tenant_id in (select t.id from public.tenants t where t.owner_id = (select auth.uid())))
  );
