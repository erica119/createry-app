import Stripe from 'https://esm.sh/stripe@13.3.0?target=deno&no-check'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  apiVersion: '2023-08-16',
  httpClient: Stripe.createFetchHttpClient(),
})

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}


// Creator plan: $99 a month or $999 a year, after a 30-day free trial.
// Uses the saved Stripe prices below (created Nov 29, 2026 on the Plate Creator products).
// STRIPE_CREATOR_PRICE_MONTHLY / STRIPE_CREATOR_PRICE_ANNUAL override them.
const CREATOR_TRIAL_DAYS = 30
const CREATOR_PLANS = {
  monthly: { amount: 9900, interval: 'month' as const, env: 'STRIPE_CREATOR_PRICE_MONTHLY', price: 'price_1UhLHrJzNLT19PhaiqO1zjZA' },
  annual: { amount: 99900, interval: 'year' as const, env: 'STRIPE_CREATOR_PRICE_ANNUAL', price: 'price_1UhLIdJzNLT19PhaQ5CyOOCy' },
}
const LEGACY_MONTHLY_PRICE = 'price_1TNdqeJzNLT19Phao9z7oH4u'
const LEGACY_ANNUAL_PRICE = 'price_1TNdwNJzNLT19PhaZF15La1v'

function creatorLineItem(plan: 'monthly' | 'annual') {
  const cfg = CREATOR_PLANS[plan]
  const savedPrice = Deno.env.get(cfg.env) || cfg.price
  if (savedPrice) return { price: savedPrice, quantity: 1 }
  const product = Deno.env.get('STRIPE_CREATOR_PRODUCT_ID')
  return {
    quantity: 1,
    price_data: {
      currency: 'usd',
      unit_amount: cfg.amount,
      recurring: { interval: cfg.interval },
      ...(product ? { product } : { product_data: { name: plan === 'annual' ? 'Createry creator plan (annual)' : 'Createry creator plan (monthly)' } }),
    },
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return new Response(JSON.stringify({ error: 'Sign in required' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return new Response(JSON.stringify({ error: 'Invalid session' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
    const body = await req.json()
    const tenant_id = body.tenant_id
    // Accept the plan name; map legacy price IDs from older app builds to a plan.
    const plan = body.plan === 'annual' || body.price_id === LEGACY_ANNUAL_PRICE ? 'annual'
      : body.plan === 'monthly' || body.price_id === LEGACY_MONTHLY_PRICE ? 'monthly'
      : null
    if (!tenant_id || !plan) throw new Error('Invalid subscription request')
    const { data: tenant } = await supabase.from('tenants').select('id').eq('id', tenant_id).eq('owner_id', user.id).maybeSingle()
    if (!tenant) throw new Error('Creator account not found')
    const creator_id = user.id

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [creatorLineItem(plan)],
      subscription_data: {
        trial_period_days: CREATOR_TRIAL_DAYS,
        metadata: { creator_id, tenant_id },
      },
      metadata: { creator_id, tenant_id, plan },
      success_url: 'https://createry.app?subscription=success',
      cancel_url: 'https://createry.app?subscription=cancelled',
      allow_promotion_codes: true,
    })

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('creator-subscription error:', err.message)
    return new Response(JSON.stringify({ error: err.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
