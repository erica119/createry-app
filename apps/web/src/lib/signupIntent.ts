// Carries a creator's choices from the marketing site "See your app" demo
// (createry.app/?signup=creator&brand=...&color=...#demo=...) through sign up and
// OAuth redirects into creator onboarding. The fragment holds the bigger pieces
// (a downscaled logo and up to three recipe links) so they never reach a server log.

const KEY = 'createry:signup-intent'

export interface StarterRecipe {
  url: string
  title: string
}

export interface SignupIntent {
  role: 'creator'
  brand?: string
  color?: string
  logo?: string
  recipes?: StarterRecipe[]
}

const HEX = /^#[0-9a-f]{6}$/i
const LOGO = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i
const MAX_LOGO_CHARS = 300_000

function readDemoFragment(hash: string): { logo?: string; recipes?: StarterRecipe[] } {
  const raw = new URLSearchParams(hash.replace(/^#/, '')).get('demo')
  if (!raw) return {}
  try {
    const bytes = Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    const parsed = JSON.parse(new TextDecoder().decode(bytes))
    const out: { logo?: string; recipes?: StarterRecipe[] } = {}
    if (typeof parsed?.logo === 'string' && parsed.logo.length <= MAX_LOGO_CHARS && LOGO.test(parsed.logo)) out.logo = parsed.logo
    if (Array.isArray(parsed?.recipes)) {
      const recipes = parsed.recipes.slice(0, 3).flatMap((r: any) => {
        try {
          const u = new URL(String(r?.url || ''))
          if (u.protocol !== 'https:' && u.protocol !== 'http:') return []
          return [{ url: u.toString(), title: String(r?.title || '').trim().slice(0, 120) || 'Your recipe' }]
        } catch { return [] }
      })
      if (recipes.length) out.recipes = recipes
    }
    return out
  } catch {
    return {}
  }
}

export function captureSignupIntent(search: string = window.location.search): SignupIntent | null {
  const params = new URLSearchParams(search)
  if (params.get('signup') !== 'creator') return readSignupIntent()

  const intent: SignupIntent = { role: 'creator' }
  const brand = (params.get('brand') || '').trim().slice(0, 60)
  if (brand) intent.brand = brand
  let color = (params.get('color') || '').trim()
  if (color && !color.startsWith('#')) color = `#${color}`
  if (HEX.test(color)) intent.color = color.toUpperCase()
  Object.assign(intent, readDemoFragment(window.location.hash))
  if (window.location.hash.includes('demo=')) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }

  try {
    localStorage.setItem(KEY, JSON.stringify(intent))
  } catch {
    // Storage full or unavailable: keep the small parts at least.
    try { localStorage.setItem(KEY, JSON.stringify({ ...intent, logo: undefined })) } catch { /* unavailable */ }
  }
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

// Recipe links from the demo wait on the creator's Recipes page until they add or dismiss them.
const starterKey = (tenantId: string) => `createry:starter-recipes:${tenantId}`

export function saveStarterRecipes(tenantId: string, recipes: StarterRecipe[]) {
  try { localStorage.setItem(starterKey(tenantId), JSON.stringify(recipes)) } catch { /* storage unavailable */ }
}

export function readStarterRecipes(tenantId: string): StarterRecipe[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(starterKey(tenantId)) || '[]')
    return Array.isArray(parsed) ? parsed.filter(r => typeof r?.url === 'string' && typeof r?.title === 'string') : []
  } catch {
    return []
  }
}

export function removeStarterRecipe(tenantId: string, url: string): StarterRecipe[] {
  const next = readStarterRecipes(tenantId).filter(r => r.url !== url)
  try {
    if (next.length) localStorage.setItem(starterKey(tenantId), JSON.stringify(next))
    else localStorage.removeItem(starterKey(tenantId))
  } catch { /* storage unavailable */ }
  return next
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',')
  const type = head.match(/^data:([^;]+)/)?.[1] || 'image/png'
  return new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type })
}
