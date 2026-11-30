import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { supabase } from '../../lib/supabase'

// Screen 1 of household setup: who's eating and what to avoid.
// Writes family_profiles and dietary_constraints exactly as the old
// StepFamilySize and StepDietaryConstraints did.

interface Props {
  userId: string
  tenantId: string
  familyId: string | null
  onNext: (familyId: string) => void
}

type Option = { id: string; label: string; type: 'allergy' | 'intolerance' | 'lifestyle' | 'preference' | 'religious' }

const ALLERGIES: Option[] = [
  { id: 'peanuts', label: 'Peanuts', type: 'allergy' },
  { id: 'tree_nuts', label: 'Tree nuts', type: 'allergy' },
  { id: 'dairy', label: 'Dairy', type: 'intolerance' },
  { id: 'eggs', label: 'Eggs', type: 'allergy' },
  { id: 'gluten', label: 'Gluten', type: 'intolerance' },
  { id: 'soy', label: 'Soy', type: 'allergy' },
  { id: 'shellfish', label: 'Shellfish', type: 'allergy' },
  { id: 'fish', label: 'Fish', type: 'allergy' },
]

const DIETS: Option[] = [
  { id: 'vegetarian', label: 'Vegetarian', type: 'lifestyle' },
  { id: 'vegan', label: 'Vegan', type: 'lifestyle' },
  { id: 'pescatarian', label: 'Pescatarian', type: 'lifestyle' },
  { id: 'gluten_free', label: 'Gluten-free', type: 'intolerance' },
  { id: 'keto', label: 'Keto', type: 'preference' },
  { id: 'paleo', label: 'Paleo', type: 'preference' },
  { id: 'halal', label: 'Halal', type: 'religious' },
  { id: 'kosher', label: 'Kosher', type: 'religious' },
]

function Stepper({ label, hint, value, min, onChange }: { label: string; hint: string; value: number; min: number; onChange: (v: number) => void }) {
  return (
    <div className="ob-stepper">
      <div>
        <strong>{label}</strong>
        <span>{hint}</span>
      </div>
      <div className="ob-stepper-controls">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><Minus size={18} /></button>
        <output aria-live="polite">{value}</output>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= 12} onClick={() => onChange(Math.min(12, value + 1))}><Plus size={18} /></button>
      </div>
    </div>
  )
}

export default function StepHousehold({ userId, tenantId, familyId, onNext }: Props) {
  const [adults, setAdults] = useState(2)
  const [children, setChildren] = useState(0)
  const [familyName, setFamilyName] = useState('My Family')
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(!!familyId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!familyId) return
    let cancelled = false
    ;(async () => {
      const [{ data: fam }, { data: diet }] = await Promise.all([
        supabase.from('family_profiles').select('family_name, adults, children').eq('id', familyId).maybeSingle(),
        supabase.from('dietary_constraints').select('value').eq('family_id', familyId),
      ])
      if (cancelled) return
      if (fam) { setAdults(fam.adults); setChildren(fam.children); setFamilyName(fam.family_name || 'My Family') }
      if (diet) setSelected(diet.map(d => d.value))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [familyId])

  const toggle = (id: string) => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      let id = familyId
      if (id) {
        const { error } = await supabase.from('family_profiles').update({ family_name: familyName, adults, children }).eq('id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('family_profiles')
          .insert({ tenant_id: tenantId, user_id: userId, family_name: familyName, adults, children })
          .select('id').single()
        if (error) throw error
        id = data.id
      }

      await supabase.from('dietary_constraints').delete().eq('family_id', id)
      const all = [...ALLERGIES, ...DIETS]
      const rows = selected.map(value => {
        const opt = all.find(o => o.id === value)!
        return {
          tenant_id: tenantId,
          family_id: id,
          constraint_type: opt.type,
          value,
          severity: opt.type === 'allergy' ? 'allergy' : opt.type === 'intolerance' ? 'intolerance' : 'preference',
        }
      })
      if (rows.length) {
        const { error } = await supabase.from('dietary_constraints').insert(rows)
        if (error) throw error
      }
      onNext(id!)
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p role="status" className="ob-muted">Loading your household…</p>

  const chips = (options: Option[]) => (
    <div className="ob-chips">
      {options.map(o => {
        const on = selected.includes(o.id)
        return (
          <button key={o.id} type="button" className={`ob-chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggle(o.id)}>
            {o.label}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="ob-step">
      <h2>Who are we cooking for?</h2>
      <p className="ob-muted">We size every recipe and shopping list to your household.</p>

      <div className="ob-steppers">
        <Stepper label="Adults" hint="13 and up" value={adults} min={1} onChange={setAdults} />
        <Stepper label="Kids" hint="Under 13" value={children} min={0} onChange={setChildren} />
      </div>

      <h3>Anything we should avoid?</h3>
      <p className="ob-muted ob-small">Allergies are never included in your plan. Pick any that apply, or skip.</p>
      {chips(ALLERGIES)}

      <h3>Any way you eat?</h3>
      {chips(DIETS)}

      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="button" className="btn-primary ob-next" onClick={handleSave} disabled={saving}>
        {saving ? 'Saving…' : 'Next'}
      </button>
    </div>
  )
}
