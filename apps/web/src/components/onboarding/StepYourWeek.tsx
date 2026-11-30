import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

// Screen 2 of household setup: which meals to plan, when they shop, how long
// they can cook. Writes weekly_schedule, grocery_schedule and the
// cook_time_max_minutes row of meal_preferences (cuisine likes and dislikes
// are left alone and can be set later in Profile).

interface Props {
  familyId: string
  tenantId: string
  onNext: () => void
  onBack: () => void
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const COOK_TIMES = [
  { id: '15', label: '15 min' },
  { id: '30', label: '30 min' },
  { id: '45', label: '45 min' },
  { id: '60', label: '1 hour' },
]

export default function StepYourWeek({ familyId, tenantId, onNext, onBack }: Props) {
  const [dinnerDays, setDinnerDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])
  const [breakfast, setBreakfast] = useState(false)
  const [lunch, setLunch] = useState(false)
  const [shopDays, setShopDays] = useState<number[]>([0])
  const [cookTime, setCookTime] = useState('30')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [{ data: week }, { data: shop }, { data: prefs }] = await Promise.all([
        supabase.from('weekly_schedule').select('day_of_week, dinner, breakfast, lunch').eq('family_id', familyId),
        supabase.from('grocery_schedule').select('day_of_week').eq('family_id', familyId),
        supabase.from('meal_preferences').select('value').eq('family_id', familyId).eq('preference_type', 'cook_time_max_minutes'),
      ])
      if (cancelled) return
      if (week?.length) {
        setDinnerDays(week.filter(d => d.dinner).map(d => d.day_of_week).sort())
        setBreakfast(week.some(d => d.breakfast))
        setLunch(week.some(d => d.lunch))
      }
      if (shop?.length) setShopDays(shop.map(d => d.day_of_week).sort())
      if (prefs?.[0]?.value) setCookTime(prefs[0].value)
    })()
    return () => { cancelled = true }
  }, [familyId])

  const toggle = (list: number[], set: (v: number[]) => void, day: number) =>
    set(list.includes(day) ? list.filter(d => d !== day) : [...list, day].sort())

  const handleSave = async () => {
    if (dinnerDays.length === 0 && !breakfast && !lunch) { setError('Pick at least one night to plan.'); return }
    if (shopDays.length === 0) { setError('Pick a shopping day.'); return }
    setSaving(true)
    setError(null)
    try {
      await supabase.from('weekly_schedule').delete().eq('family_id', familyId)
      const { error: weekError } = await supabase.from('weekly_schedule').insert(
        DAYS.map((_, day) => {
          const dinner = dinnerDays.includes(day)
          const b = breakfast && dinner
          const l = lunch && dinner
          return { tenant_id: tenantId, family_id: familyId, day_of_week: day, is_home: dinner || b || l, breakfast: b, lunch: l, dinner }
        })
      )
      if (weekError) throw weekError

      await supabase.from('grocery_schedule').delete().eq('family_id', familyId)
      const { error: shopError } = await supabase.from('grocery_schedule').insert(
        shopDays.map((day, i) => ({ tenant_id: tenantId, family_id: familyId, day_of_week: day, order_index: i }))
      )
      if (shopError) throw shopError

      await supabase.from('meal_preferences').delete().eq('family_id', familyId).eq('preference_type', 'cook_time_max_minutes')
      const { error: prefError } = await supabase.from('meal_preferences').insert({ tenant_id: tenantId, family_id: familyId, preference_type: 'cook_time_max_minutes', value: cookTime })
      if (prefError) throw prefError

      onNext()
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const dayChips = (list: number[], set: (v: number[]) => void, label: string) => (
    <div className="ob-days" role="group" aria-label={label}>
      {DAYS.map((d, i) => {
        const on = list.includes(i)
        return (
          <button key={d} type="button" className={`ob-day${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={DAY_NAMES[i]} onClick={() => toggle(list, set, i)}>
            {d}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="ob-step">
      <h2>What does your week look like?</h2>
      <p className="ob-muted">We'll plan around it. You can change any of this later.</p>

      <h3>Which nights should we plan dinner?</h3>
      {dayChips(dinnerDays, setDinnerDays, 'Dinner nights')}
      <div className="ob-checks">
        <label><input type="checkbox" checked={breakfast} onChange={e => setBreakfast(e.target.checked)} /> Plan breakfast too</label>
        <label><input type="checkbox" checked={lunch} onChange={e => setLunch(e.target.checked)} /> Plan lunch too</label>
      </div>

      <h3>When do you usually shop?</h3>
      {dayChips(shopDays, setShopDays, 'Shopping days')}

      <h3>How long can you spend cooking on a weeknight?</h3>
      <div className="ob-segment" role="radiogroup" aria-label="Weeknight cook time">
        {COOK_TIMES.map(t => (
          <button key={t.id} type="button" role="radio" aria-checked={cookTime === t.id} className={cookTime === t.id ? 'is-on' : ''} onClick={() => setCookTime(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn-primary ob-next" onClick={handleSave} disabled={saving}>
        {saving ? 'Saving…' : 'Next'}
      </button>
      <button type="button" className="ob-back" onClick={onBack}>Back</button>
    </div>
  )
}
