import { BarChart3, UtensilsCrossed } from 'lucide-react'
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

interface Props {
  tenantId: string
  primaryColor: string
  onOpenEarnings?: () => void
}

interface RecipeStats {
  id: string
  title: string
  meal_type: string[]
  complexity: string
  image_url: string | null
  appearances: number
}

interface MonthlySales {
  month: string
  count: number
  revenue_cents: number
}

interface AnalyticsData {
  totalUsers: number
  totalMenus: number
  totalRevenue: number
  totalSales: number
  recipeStats: RecipeStats[]
  monthlySales: MonthlySales[]
}

export default function CreatorAnalytics({ tenantId, primaryColor, onOpenEarnings }: Props) {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const color = primaryColor || '#B8401B'

  useEffect(() => {
    fetchAnalytics()
  }, [tenantId])

  async function fetchAnalytics() {
    setLoading(true)

    const [
      { count: totalUsers },
      { data: menus },
      { data: purchases },
      { data: recipes },
    ] = await Promise.all([
      supabase.from('family_profiles').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId),
      supabase.from('weekly_menus').select('menu_data, created_at').eq('tenant_id', tenantId),
      supabase.from('user_purchases').select('amount_cents, created_at, status').eq('tenant_id', tenantId).eq('status', 'paid'),
      supabase.from('recipes').select('id, title, meal_type, complexity, image_url').eq('tenant_id', tenantId).eq('source', 'creator').eq('is_active', true),
    ])

    const recipeMap: Record<string, number> = {}
    for (const menu of menus || []) {
      const days = menu.menu_data?.days || {}
      for (const day of Object.values(days) as any[]) {
        for (const slot of ['breakfast', 'lunch', 'dinner']) {
          if (day[slot]) {
            recipeMap[day[slot]] = (recipeMap[day[slot]] || 0) + 1
          }
        }
      }
    }

    const recipeStats: RecipeStats[] = (recipes || [])
      .map(r => ({ ...r, appearances: recipeMap[r.id] || 0 }))
      .sort((a, b) => b.appearances - a.appearances)
      .slice(0, 20)

    const monthMap: Record<string, MonthlySales> = {}
    for (const p of purchases || []) {
      const d = new Date(p.created_at)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      if (!monthMap[key]) monthMap[key] = { month: label, count: 0, revenue_cents: 0 }
      monthMap[key].count += 1
      monthMap[key].revenue_cents += p.amount_cents
    }
    const monthlySales = Object.entries(monthMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v)
      .slice(-6)

    setData({
      totalUsers: totalUsers || 0,
      totalMenus: (menus || []).length,
      totalRevenue: (purchases || []).reduce((s, p) => s + p.amount_cents, 0),
      totalSales: (purchases || []).length,
      recipeStats,
      monthlySales,
    })
    setLoading(false)
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4rem', color: '#5C6B62', fontSize: '0.9rem' }}>
      Loading analytics…
    </div>
  )

  if (!data) return null

  const maxAppearances = Math.max(...data.recipeStats.map(r => r.appearances), 1)

  const statCard = (_icon: string, label: string, value: string | number, sub?: string) => (
    <div style={{ background: 'white', borderRadius: '14px', padding: '1.25rem 1.5rem', border: '1px solid #E6E0D5', boxShadow: '0 1px 4px rgba(44,24,16,0.05)' }}>
      <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#14231C', fontFamily: 'var(--font-display)', lineHeight: 1 }}>{value}</div>
      <div style={{ color: '#3F4D45', fontSize: '0.82rem', marginTop: '0.3rem', fontWeight: '600' }}>{label}</div>
      {sub && <div style={{ color: '#5C6B62', fontSize: '0.75rem', marginTop: '0.15rem' }}>{sub}</div>}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

      <div>
        <h2 style={{ fontFamily: 'var(--font-display)', color: '#14231C', margin: '0 0 0.25rem', fontSize: '1.5rem' }}>Analytics</h2>
        <p style={{ color: '#3F4D45', margin: 0, fontSize: '0.9rem' }}>
          How your audience uses your recipes.{' '}
          {onOpenEarnings && <>Income from subscriptions and recipe packs is in <button type="button" className="link-button" onClick={onOpenEarnings}>Earnings</button>.</>}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '1rem' }}>
        {statCard('', 'Households', data.totalUsers, 'in your app')}
        {statCard('', 'Menus generated', data.totalMenus, 'all time')}
      </div>

      {data.recipeStats.length > 0 && (
        <div style={{ background: 'white', borderRadius: '16px', border: '1px solid #E6E0D5', overflow: 'hidden' }}>
          <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #F2EEE7' }}>
            <h3 style={{ fontFamily: 'var(--font-display)', color: '#14231C', margin: '0 0 0.15rem', fontSize: '1.1rem' }}>Recipe Performance</h3>
            <p style={{ color: '#5C6B62', margin: 0, fontSize: '0.8rem' }}>How often each recipe appears in generated menus</p>
          </div>
          <div style={{ maxHeight: '480px', overflowY: 'auto' }}>
            {data.recipeStats.map((r, i) => {
              const barWidth = Math.max(2, Math.round((r.appearances / maxAppearances) * 100))
              return (
                <div key={r.id} style={{
                  display: 'flex', alignItems: 'center', gap: '1rem',
                  padding: '0.85rem 1.5rem',
                  borderBottom: i < data.recipeStats.length - 1 ? '1px solid #F2EEE7' : 'none',
                  background: i % 2 === 0 ? 'white' : '#FDFAF6',
                }}>
                  <div style={{ width: '24px', textAlign: 'right', color: '#5C6B62', fontSize: '0.78rem', fontWeight: '700', flexShrink: 0 }}>
                    {i + 1}
                  </div>
                  {r.image_url ? (
                    <img src={r.image_url} alt={r.title} style={{ width: '36px', height: '36px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: '#F2EEE7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', flexShrink: 0, color: '#5C6B62' }}><UtensilsCrossed size={16} aria-hidden="true" /></div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: '600', color: '#14231C', fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.3rem' }}>
                      <div style={{ flex: 1, height: '5px', background: '#F2EEE7', borderRadius: '999px', overflow: 'hidden' }}>
                        <div style={{ width: `${barWidth}%`, height: '100%', background: color, borderRadius: '999px', opacity: r.appearances === 0 ? 0.2 : 0.8 }} />
                      </div>
                    </div>
                  </div>
                  <div style={{ flexShrink: 0, textAlign: 'right' }}>
                    <div style={{ fontSize: '1rem', fontWeight: '700', color: r.appearances > 0 ? color : '#5C6B62' }}>{r.appearances}</div>
                    <div style={{ fontSize: '0.68rem', color: '#5C6B62' }}>uses</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {data.recipeStats.length === 0 && (
        <div style={{ textAlign: 'center', padding: '3rem', background: '#F2EEE7', borderRadius: '16px', border: '1px dashed #D3CBBE' }}>
          <div className="empty-icon" aria-hidden="true"><BarChart3 size={26} /></div>
          <p style={{ color: '#3F4D45', margin: 0 }}>Analytics will fill in as households plan menus with your recipes.</p>
        </div>
      )}

    </div>
  )
}
