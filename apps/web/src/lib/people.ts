import type { User } from '@supabase/supabase-js'

/** A friendly first name for greetings: the account's name if it has one, else the email's first word. */
export function firstNameOf(user: User | null | undefined, fallback = 'there'): string {
  const meta = (user?.user_metadata || {}) as Record<string, unknown>
  const full = [meta.first_name, meta.full_name, meta.name].find(v => typeof v === 'string' && v.trim()) as string | undefined
  const source = full?.trim().split(/\s+/)[0] || user?.email?.split('@')[0]?.split(/[._+-]/)[0] || ''
  if (!source) return fallback
  return source.charAt(0).toUpperCase() + source.slice(1).toLowerCase()
}
