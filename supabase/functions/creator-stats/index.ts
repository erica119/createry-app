// Creator Studio numbers: subscribers, trials, estimated earnings, recipe pack sales and menu activity.
// Runs with the service role because creators can't read other users' subscriptions directly;
// it only answers for a tenant the signed-in user owns, and returns counts, never personal data.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const CREATOR_SHARE = 0.8
const MONTHLY_PRICE = 9
const ANNUAL_PRICE = 90

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return json({ error: 'Sign in required' }, 401)
    const { data: { user }, error: authError } = await admin.auth.getUser(token)
    if (authError || !user) return json({ error: 'Invalid session' }, 401)

    const { tenant_id, week_start } = await req.json()
    if (!tenant_id || typeof week_start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(week_start)) {
      return json({ error: 'tenant_id and week_start (YYYY-MM-DD) are required' }, 400)
    }

    const { data: tenant } = await admin.from('tenants').select('id').eq('id', tenant_id).eq('owner_id', user.id).maybeSingle()
    if (!tenant) return json({ error: 'Creator account not found' }, 403)

    const [subsRes, householdsRes, menusRes, listsRes, purchasesRes, packsRes] = await Promise.all([
      admin.from('user_subscriptions').select('status, plan, trial_ends_at, created_at').eq('tenant_id', tenant_id),
      admin.from('family_profiles').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant_id),
      admin.from('weekly_menus').select('family_id, week_start_date, menu_data').eq('tenant_id', tenant_id),
      admin.from('grocery_lists').select('family_id, instacart_cart_url').eq('tenant_id', tenant_id).gte('created_at', `${week_start}T00:00:00Z`),
      admin.from('user_purchases').select('amount_cents, recipe_pack_id, purchased_at, created_at').eq('tenant_id', tenant_id).eq('status', 'paid'),
      admin.from('recipe_packs').select('id, name').eq('tenant_id', tenant_id),
    ])
    if (subsRes.error) throw subsRes.error
    if (menusRes.error) throw menusRes.error
    if (purchasesRes.error) throw purchasesRes.error

    // Menus: totals and how often each recipe was planned. No household-level rows leave this function.
    const menus = menusRes.data || []
    const recipeAppearances: Record<string, number> = {}
    for (const m of menus) {
      const days = (m.menu_data as any)?.days || {}
      for (const day of Object.values(days) as any[]) {
        for (const slot of ['breakfast', 'lunch', 'dinner']) {
          const id = day?.[slot]
          if (typeof id === 'string') recipeAppearances[id] = (recipeAppearances[id] || 0) + 1
        }
      }
    }
    const menusThisWeek = menus.filter(m => m.week_start_date === week_start)

    // Recipe pack sales, rolled up per pack and for the current calendar month (UTC).
    const packNames = new Map((packsRes.data || []).map(p => [p.id, p.name]))
    const byPack: Record<string, { pack_id: string; pack_name: string; units_sold: number; gross_cents: number }> = {}
    const monthStart = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)
    const packThisMonth = { gross_cents: 0, units: 0 }
    for (const p of purchasesRes.data || []) {
      const id = p.recipe_pack_id || 'unknown'
      byPack[id] ||= { pack_id: id, pack_name: packNames.get(id) || 'Unknown', units_sold: 0, gross_cents: 0 }
      byPack[id].units_sold += 1
      byPack[id].gross_cents += p.amount_cents || 0
      if (Date.parse(p.purchased_at || p.created_at || '') >= monthStart) {
        packThisMonth.units += 1
        packThisMonth.gross_cents += p.amount_cents || 0
      }
    }

    const subs = subsRes.data || []
    const now = Date.now()
    const in3Days = now + 3 * 24 * 60 * 60 * 1000
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000
    const active = subs.filter(s => s.status === 'active')
    const trialing = subs.filter(s => s.status === 'trialing')
    const monthlyActive = active.filter(s => s.plan !== 'annual').length
    const annualActive = active.filter(s => s.plan === 'annual').length

    return json({
      paying_subscribers: active.length,
      new_paying_this_week: active.filter(s => s.created_at && Date.parse(s.created_at) >= weekAgo).length,
      in_trial: trialing.length,
      trials_ending_soon: trialing.filter(s => s.trial_ends_at && Date.parse(s.trial_ends_at) <= in3Days).length,
      grandfathered: subs.filter(s => s.status === 'grandfathered').length,
      // Monthly run rate of the creator's 80% share, before Stripe fees, refunds and taxes.
      estimated_monthly_earnings_cents: Math.round((monthlyActive * MONTHLY_PRICE + annualActive * ANNUAL_PRICE / 12) * CREATOR_SHARE * 100),
      households_total: householdsRes.count || 0,
      households_planned_this_week: new Set(menusThisWeek.map(m => m.family_id)).size,
      households_with_menu: new Set(menus.map(m => m.family_id)).size,
      menus_total: menus.length,
      menus_this_week: menusThisWeek.length,
      recipe_appearances: recipeAppearances,
      pack_sales: Object.values(byPack),
      pack_this_month: packThisMonth,
      households_sent_cart_this_week: new Set((listsRes.data || []).filter(l => (l.instacart_cart_url || '').includes('instacart.com')).map(l => l.family_id)).size,
    })
  } catch (err) {
    console.error('creator-stats error:', (err as Error).message)
    return json({ error: 'Could not load stats' }, 500)
  }
})
