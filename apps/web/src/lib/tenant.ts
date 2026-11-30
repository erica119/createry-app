import { supabase } from './supabase'

export interface TenantConfig {
  id: string
  brand_name: string
  primary_color: string
  tagline: string | null
  logo_url: string | null
  subdomain: string
}

const TEST_TENANT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

const DEFAULT_TENANT: TenantConfig = {
  id: TEST_TENANT_ID,
  brand_name: 'Createry',
  primary_color: '#B8401B',
  tagline: 'Your recipes, your week, your way.',
  logo_url: null,
  subdomain: 'default',
}

const ROOT_DOMAINS = ['createry.app']
const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'api', 'admin', 'studio', 'help', 'mail', 'staging', 'preview'])

/** Creator subdomain from the hostname, e.g. littlekitchen.createry.app -> "littlekitchen". */
export function subdomainFromHost(hostname: string = window.location.hostname): string | null {
  const host = hostname.toLowerCase()
  for (const root of ROOT_DOMAINS) {
    if (host.endsWith(`.${root}`)) {
      const sub = host.slice(0, -(root.length + 1))
      if (sub && !sub.includes('.') && !RESERVED_SUBDOMAINS.has(sub)) return sub
    }
  }
  return null
}

/** The creator this visit is for: hostname first, then ?creator=, then the last one remembered. */
export function getRequestedSubdomain(): string | null {
  const fromHost = subdomainFromHost()
  const fromParam = new URLSearchParams(window.location.search).get('creator')
  const explicit = fromHost || fromParam
  if (explicit) {
    try { localStorage.setItem('creator_subdomain', explicit) } catch { /* storage unavailable */ }
    return explicit
  }
  try { return localStorage.getItem('creator_subdomain') } catch { return null }
}

export async function resolveTenant(): Promise<TenantConfig> {
  const subdomain = getRequestedSubdomain()

  if (!subdomain) return DEFAULT_TENANT

  const { data, error } = await supabase
    .rpc('tenant_branding')
    .select('id, brand_name, primary_color, tagline, logo_url, subdomain')
    .eq('subdomain', subdomain)
    .maybeSingle()

  if (error || !data) {
    console.warn(`Tenant not found for subdomain: ${subdomain}`, error)
    return DEFAULT_TENANT
  }

  return {
    id: data.id,
    brand_name: data.brand_name || 'Createry',
    primary_color: data.primary_color || '#B8401B',
    tagline: data.tagline,
    logo_url: data.logo_url,
    subdomain: data.subdomain,
  }
}

export function clearCreatorSession() {
  localStorage.removeItem('creator_subdomain')
  localStorage.removeItem('pending_tenant_id')
}

/**
 * The link a creator shares with their audience. Subdomains need wildcard DNS
 * on Netlify (*.createry.app). Until VITE_SUBDOMAINS_LIVE=true is set, links use
 * ?creator= so they always work.
 */
export const SUBDOMAINS_LIVE = import.meta.env.VITE_SUBDOMAINS_LIVE === 'true'

export function audienceUrl(subdomain: string | null | undefined): string {
  if (!subdomain) return ''
  const slug = encodeURIComponent(subdomain)
  return SUBDOMAINS_LIVE ? `https://${slug}.createry.app` : `https://createry.app/?creator=${slug}`
}

export function audienceUrlLabel(subdomain: string | null | undefined): string {
  return audienceUrl(subdomain).replace(/^https:\/\//, '')
}
