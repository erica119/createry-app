import { supabase } from './supabase'
import { getLocalWeekStartKey } from './dates'

// Aggregate numbers for a creator's app. Creators never read household rows directly
// (Privacy Policy 3.2, Platform Content License Agreement 7.1); the creator-stats
// edge function checks ownership and returns counts and totals only.
export interface CreatorStats {
  paying_subscribers: number
  new_paying_this_week: number
  in_trial: number
  trials_ending_soon: number
  estimated_monthly_earnings_cents: number
  households_total: number
  households_planned_this_week: number
  households_sent_cart_this_week: number
  households_with_menu: number
  menus_total: number
  menus_this_week: number
  recipe_appearances: Record<string, number>
  pack_sales: { pack_id: string; pack_name: string; units_sold: number; gross_cents: number }[]
  pack_this_month: { gross_cents: number; units: number }
}

export async function fetchCreatorStats(tenantId: string): Promise<CreatorStats> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Not signed in')
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/creator-stats`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
      'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ tenant_id: tenantId, week_start: getLocalWeekStartKey() }),
  })
  if (!res.ok) throw new Error(`creator-stats ${res.status}`)
  return res.json()
}
