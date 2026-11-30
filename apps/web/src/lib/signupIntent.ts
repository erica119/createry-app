// Carries a creator's choices from the marketing site "See your app" demo
// (createry.app/?signup=creator&brand=...&color=...) through sign up and
// OAuth redirects into creator onboarding.

const KEY = 'createry:signup-intent'

export interface SignupIntent {
  role: 'creator'
  brand?: string
  color?: string
}

const HEX = /^#[0-9a-f]{6}$/i

export function captureSignupIntent(search: string = window.location.search): SignupIntent | null {
  const params = new URLSearchParams(search)
  if (params.get('signup') !== 'creator') return readSignupIntent()

  const intent: SignupIntent = { role: 'creator' }
  const brand = (params.get('brand') || '').trim().slice(0, 60)
  if (brand) intent.brand = brand
  let color = (params.get('color') || '').trim()
  if (color && !color.startsWith('#')) color = `#${color}`
  if (HEX.test(color)) intent.color = color.toUpperCase()

  try { localStorage.setItem(KEY, JSON.stringify(intent)) } catch { /* storage unavailable */ }
  return intent
}

export function readSignupIntent(): SignupIntent | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed?.role === 'creator' ? parsed as SignupIntent : null
  } catch {
    return null
  }
}

export function clearSignupIntent() {
  try { localStorage.removeItem(KEY) } catch { /* storage unavailable */ }
}

export function slugifyBrand(brand: string): string {
  return brand
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}
