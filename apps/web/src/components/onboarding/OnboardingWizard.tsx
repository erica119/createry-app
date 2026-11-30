import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import type { User } from '@supabase/supabase-js'
import StepHousehold from './StepHousehold'
import StepYourWeek from './StepYourWeek'
import SubscriptionPlanSelector from '../shared/SubscriptionPlanSelector'

interface Props {
  user: User
  tenantId: string
  onComplete: () => void
  brandName?: string
  brandColor?: string
  /** Creators set up their own meal plan here; they don't buy a household plan. */
  skipPlan?: boolean
}

const AI_POINTS = [
  'Your household details are used to pick from this recipe library.',
  'To build the plan, we send our AI provider (Anthropic) your household size, dietary restrictions and allergies. Never names, ages, contact details or notes.',
  'AI builds your weekly plan from those recipes. You can swap or change any meal.',
  'Plans are not medical or nutritional advice.',
]

export default function OnboardingWizard({ user, tenantId, onComplete, brandName, skipPlan = false }: Props) {
  const steps = ['Your household', 'Your week', skipPlan ? 'Finish' : 'Start your free week']
  const [currentStep, setCurrentStep] = useState(0)
  const [familyId, setFamilyId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [aiConsented, setAiConsented] = useState(false)
  const [consentSaved, setConsentSaved] = useState(false)
  const [savingConsent, setSavingConsent] = useState(false)
  const [consentError, setConsentError] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('family_profiles').select('id').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (data?.id) setFamilyId(data.id); setLoading(false) })
  }, [user.id])

  // Records AI consent on the family and on the user's profile. Updates the
  // existing profile (keeping a creator's role) or creates one for a new household.
  const saveConsent = async () => {
    setSavingConsent(true)
    setConsentError(null)
    const now = new Date().toISOString()
    try {
      if (familyId) {
        await supabase.from('family_profiles').update({ ai_consent_acknowledged_at: now }).eq('id', familyId)
      }
      const { data: existing } = await supabase.from('user_profiles').select('role').eq('user_id', user.id).maybeSingle()
      if (existing) {
        const patch: Record<string, string> = { ai_consent_acknowledged_at: now }
        if (existing.role !== 'creator') patch.tenant_id = tenantId
        const { error } = await supabase.from('user_profiles').update(patch).eq('user_id', user.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('user_profiles').insert({ user_id: user.id, tenant_id: tenantId, role: 'user', ai_consent_acknowledged_at: now })
        if (error) throw error
      }
      setConsentSaved(true)
      if (skipPlan) onComplete()
    } catch (err: any) {
      setConsentError(err.message || 'Could not save that. Please try again.')
    } finally {
      setSavingConsent(false)
    }
  }

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}><div className="spinner" /></div>

  return (
    <div className="ob-shell">
      <div className="ob-frame">
        <header className="ob-head">
          <p className="ob-eyebrow">{brandName ? `Welcome to ${brandName}` : 'Welcome'}</p>
          <h1>Let's plan your first week</h1>
          <ol className="ob-progress" aria-label="Setup progress">
            {steps.map((s, i) => (
              <li key={s} className={i < currentStep ? 'is-done' : i === currentStep ? 'is-current' : ''} aria-current={i === currentStep ? 'step' : undefined}>
                <span>{i + 1}</span>{s}
              </li>
            ))}
          </ol>
        </header>

        <div className="card onboarding-card ob-card">
          {currentStep === 0 && (
            <StepHousehold userId={user.id} tenantId={tenantId} familyId={familyId}
              onNext={id => { setFamilyId(id); setCurrentStep(1) }} />
          )}

          {currentStep === 1 && familyId && (
            <StepYourWeek familyId={familyId} tenantId={tenantId}
              onNext={() => setCurrentStep(2)} onBack={() => setCurrentStep(0)} />
          )}

          {currentStep === 2 && (
            <div className="ob-step">
              <h2>{skipPlan ? 'One last thing' : 'Your first week is ready to plan'}</h2>
              <p className="ob-muted">Here's how your meal plans are made.</p>
              <ul className="ob-points">
                {AI_POINTS.map(p => <li key={p}>{p}</li>)}
              </ul>

              <label className="ob-consent">
                <input type="checkbox" checked={aiConsented} disabled={consentSaved}
                  onChange={e => { setAiConsented(e.target.checked); setConsentError(null) }} />
                <span>I understand that my weekly meal plans are generated with AI from my household preferences, and that they are not a substitute for professional dietary or medical advice.</span>
              </label>
              {consentError && <p className="ob-error" role="alert">{consentError}</p>}

              {!consentSaved && (
                <button type="button" className="btn-primary ob-next" disabled={!aiConsented || savingConsent} onClick={saveConsent}>
                  {savingConsent ? 'Saving…' : skipPlan ? 'Finish setup' : 'Continue'}
                </button>
              )}

              {consentSaved && !skipPlan && (
                <div className="ob-plan">
                  <h3>Start with 7 days free</h3>
                  <p className="ob-muted ob-small">You won't be charged until your free week ends. Cancel anytime.</p>
                  <SubscriptionPlanSelector userId={user.id} tenantId={tenantId} tenantName={brandName || ''} onSuccess={onComplete} />
                </div>
              )}

              {!consentSaved && <button type="button" className="ob-back" onClick={() => setCurrentStep(1)}>Back</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
