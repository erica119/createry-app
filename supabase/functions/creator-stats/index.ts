// Creator Studio numbers: subscribers, trials, estimated earnings and this week's activity.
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

    const [subsRes, householdsRes, menusRes, listsRes] = await Promise.all([
      admin.from('user_subscriptions').select('status, plan, trial_ends_at, created_at').eq('tenant_id', tenant_id),
      admin.from('family_profiles').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant_id),
      admin.from('weekly_menus').select('family_id').eq('tenant_id', tenant_id).eq('week_start_date', week_start),
      admin.from('grocery_lists').select('family_id, instacart_cart_url').eq('tenant_id', tenant_id).gte('created_at', `${week_start}T00:00:00Z`),
    ])
    if (subsRes.error) throw subsRes.error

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
      households_planned_this_week: new Set((menusRes.data || []).map(m => m.family_id)).size,
      households_sent_cart_this_week: new Set((listsRes.data || []).filter(l => (l.instacart_cart_url || '').includes('instacart.com')).map(l => l.family_id)).size,
    })
  } catch (err) {
    console.error('creator-stats error:', (err as Error).message)
    return json({ error: 'Could not load stats' }, 500)
  }
})
