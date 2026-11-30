// Public, read-only recipe preview for the marketing site "See your app" demo.
// Takes up to 3 public recipe URLs and returns { url, title, image } for each,
// read from the page's schema.org Recipe JSON-LD (falling back to Open Graph).
// No auth, no database writes, no AI calls.

const ALLOWED_ORIGINS = [
  'https://createry.app',
  'https://www.createry.app',
  'https://createryweb.netlify.app',
]

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || ''
  const allowed = ALLOWED_ORIGINS.includes(origin) ||
    /^https:\/\/[a-z0-9-]+--createryweb\.netlify\.app$/.test(origin) ||
    /^http:\/\/localhost:\d+$/.test(origin)
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

const MAX_URLS = 3
const MAX_BYTES = 1_500_000
const TIMEOUT_MS = 6000

function validatePublicUrl(value: string): URL {
  let url: URL
  try { url = new URL(value) } catch { throw new Error('invalid url') }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('invalid url')
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.test') ||
      host.endsWith('.invalid') || host.endsWith('.example') ||
      /^[0-9.]+$/.test(host) || host.includes(':') || host.startsWith('[')) {
    throw new Error('invalid url')
  }
  return url
}

function isPrivateAddress(ip: string): boolean {
  if (ip.includes(':')) {
    const v = ip.toLowerCase()
    return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') ||
      v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') ||
      v.startsWith('feb') || v.startsWith('2001:db8') || v.includes('ffff:')
  }
  const p = ip.split('.').map(Number)
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 192 && p[1] === 0) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19))
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) { await reader.cancel(); break }
    chunks.push(value)
  }
  const buf = new Uint8Array(Math.min(total, MAX_BYTES))
  let offset = 0
  for (const c of chunks) { buf.set(c, offset); offset += c.byteLength }
  return new TextDecoder().decode(buf.subarray(0, offset))
}

async function fetchHtml(value: string): Promise<{ html: string; finalUrl: URL }> {
  let url = validatePublicUrl(value)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    for (let redirect = 0; redirect < 4; redirect++) {
      const addresses = [
        ...await Deno.resolveDns(url.hostname, 'A').catch(() => [] as string[]),
        ...await Deno.resolveDns(url.hostname, 'AAAA').catch(() => [] as string[]),
      ]
      if (!addresses.length) throw new Error('dns unavailable')
      if (addresses.some(isPrivateAddress)) throw new Error('private address')
      const res = await fetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CreateryPreview/1.0)', 'Accept': 'text/html' },
      })
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get('location')
        if (!location) throw new Error('bad redirect')
        url = validatePublicUrl(new URL(location, url).href)
        continue
      }
      if (!res.ok) throw new Error(`status ${res.status}`)
      if (!res.headers.get('content-type')?.toLowerCase().includes('text/html')) throw new Error('not html')
      return { html: await readCapped(res), finalUrl: url }
    }
    throw new Error('too many redirects')
  } finally {
    clearTimeout(timer)
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function isRecipeType(t: unknown): boolean {
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))
}

// deno-lint-ignore no-explicit-any
function findRecipe(node: any, depth = 0): any | null {
  if (!node || typeof node !== 'object' || depth > 6) return null
  if (Array.isArray(node)) {
    for (const item of node) { const r = findRecipe(item, depth + 1); if (r) return r }
    return null
  }
  if (isRecipeType(node['@type'])) return node
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    if (node[key]) { const r = findRecipe(node[key], depth + 1); if (r) return r }
  }
  return null
}

// deno-lint-ignore no-explicit-any
function imageFrom(value: any): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return imageFrom(value[0])
  if (typeof value === 'object') return value.url || value.contentUrl || null
  return null
}

function metaContent(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i')
  const tag = html.match(re)?.[0]
  return tag?.match(/content=["']([^"']*)["']/i)?.[1] ?? null
}

function safeImage(value: string | null, base: URL): string | null {
  if (!value) return null
  try {
    const u = new URL(decodeEntities(value), base)
    return u.protocol === 'https:' ? u.href : null
  } catch { return null }
}

function cleanTitle(value: string | null): string | null {
  if (!value) return null
  const t = decodeEntities(value).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, 120) : null
}

function parsePreview(html: string, base: URL): { title: string | null; image: string | null } {
  const scripts = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)
  for (const m of scripts) {
    try {
      const recipe = findRecipe(JSON.parse(m[1].trim()))
      if (recipe) {
        return { title: cleanTitle(recipe.name), image: safeImage(imageFrom(recipe.image), base) }
      }
    } catch { /* ignore malformed JSON-LD */ }
  }
  const ogTitle = metaContent(html, 'og:title') || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || null
  return { title: cleanTitle(ogTitle), image: safeImage(metaContent(html, 'og:image'), base) }
}

Deno.serve(async (req) => {
  const cors = corsFor(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let urls: unknown
  try { ({ urls } = await req.json()) } catch { return json({ error: 'Invalid JSON' }, 400) }
  if (!Array.isArray(urls) || !urls.length) return json({ error: 'Send up to 3 recipe links' }, 400)

  const list = [...new Set(urls.filter((u): u is string => typeof u === 'string' && u.length < 2048))].slice(0, MAX_URLS)

  const recipes = await Promise.all(list.map(async (url) => {
    try {
      const { html, finalUrl } = await fetchHtml(url)
      const { title, image } = parsePreview(html, finalUrl)
      return { url, title, image }
    } catch (e) {
      const reason = String((e as Error)?.message || e).slice(0, 60)
      return { url, title: null, image: null, error: reason }
    }
  }))

  return json({ recipes })
})
