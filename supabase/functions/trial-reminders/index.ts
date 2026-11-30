// Daily job: email creators 7 days before their 30-day free trial ends (day 23).
// Runs daily at 9:17am Pacific via pg_cron (migration 005), which sends the
// Vault secret in the `x-cron-secret` header.
// Pass {"dry_run": true} to see who would be emailed without sending.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, optional CRON_SECRET,
//      RESEND_API_KEY. Sends from hello@createry.app (verified in Resend);
//      REMINDER_FROM_EMAIL overrides the sender.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const APP_URL = 'https://createry.app'

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

function firstName(meta: Record<string, unknown> | undefined, email: string | undefined): string {
  const raw = (meta?.first_name || meta?.full_name || meta?.name || email?.split('@')[0] || 'there') as string
  const first = String(raw).trim().split(/[\s._-]+/)[0] || 'there'
  return first.charAt(0).toUpperCase() + first.slice(1)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Los_Angeles' })
}

export function buildEmail(p: { name: string; brand: string; endsOn: string; households: number; plan: string }) {
  const price = p.plan === 'annual' ? '$999 a year' : '$99 a month'
  const subject = `${p.brand} has 7 days left in its free month`
  const audience = p.households === 1
    ? '1 household is already planning with your recipes.'
    : p.households > 1
      ? `${p.households} households are already planning with your recipes.`
      : 'No households have joined yet, so this week is a great time to share your link.'
  const text = [
    `Hi ${p.name},`,
    '',
    `Your free month of Createry for ${p.brand} ends on ${p.endsOn}. ${audience}`,
    '',
    `Your plan (${price}) starts that day. You don't need to do anything to keep going.`,
    '',
    'Three things that help most this week:',
    '1. Put your app link in your bio and your next newsletter.',
    '2. Add 10 or more recipes so every household gets a full week.',
    '3. Post one "here is my week" story that shows the plan and the Instacart cart.',
    '',
    `Open your Studio: ${APP_URL}`,
    '',
    'Want to cancel instead? Open Profile, then Manage plan and billing, before your trial ends and you won\'t be charged. Or just reply to this email.',
    '',
    'Erica',
    'Founder, Createry',
  ].join('\n')
  const e = escapeHtml
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#14231C;line-height:1.6">
  <p style="font-size:20px;font-weight:800;margin:0 0 20px">createry</p>
  <p>Hi ${e(p.name)},</p>
  <p>Your free month of Createry for <strong>${e(p.brand)}</strong> ends on <strong>${e(p.endsOn)}</strong>. ${e(audience)}</p>
  <p>Your plan (${price}) starts that day. You don't need to do anything to keep going.</p>
  <p style="margin-bottom:6px"><strong>Three things that help most this week:</strong></p>
  <ol style="margin-top:0;padding-left:20px">
    <li>Put your app link in your bio and your next newsletter.</li>
    <li>Add 10 or more recipes so every household gets a full week.</li>
    <li>Post one "here is my week" story that shows the plan and the Instacart cart.</li>
  </ol>
  <p><a href="${APP_URL}" style="display:inline-block;background:#14231C;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:700">Open your Studio</a></p>
  <p style="color:#5C6B62;font-size:14px">Want to cancel instead? Open Profile, then Manage plan and billing, before your trial ends and you won't be charged. Or just reply to this email.</p>
  <p>Erica<br><span style="color:#5C6B62">Founder, Createry</span></p>
</div>`
  return { subject, text, html }
}

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  // The daily pg_cron job sends the secret kept in Supabase Vault (migration 005).
  // CRON_SECRET, if set, also works for manual runs.
  const provided = req.headers.get('x-cron-secret') || ''
  const envSecret = Deno.env.get('CRON_SECRET')
  let authorized = !!envSecret && provided === envSecret
  if (!authorized && provided) {
    const { data } = await supabase.rpc('verify_trial_reminders_secret', { p_secret: provided })
    authorized = data === true
  }
  if (!authorized) return json({ error: 'Unauthorized' }, 401)

  let dryRun = false
  try { dryRun = !!(await req.json())?.dry_run } catch { /* no body */ }
  const from = Deno.env.get('REMINDER_FROM_EMAIL') || 'Erica at Createry <hello@createry.app>'
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) dryRun = true

  // Trials ending 6 to 8 days from now. The window is wider than a day so a
  // missed run is caught the next day; trial_reminder_sent_at prevents repeats.
  const now = Date.now()
  const { data: subs, error } = await supabase
    .from('creator_subscriptions')
    .select('creator_id, tenant_id, plan, trial_ends_at')
    .eq('status', 'trialing')
    .is('trial_reminder_sent_at', null)
    .gte('trial_ends_at', new Date(now + 6 * 86400000).toISOString())
    .lte('trial_ends_at', new Date(now + 8 * 86400000).toISOString())
  if (error) return json({ error: error.message }, 500)

  const results: Array<Record<string, unknown>> = []
  for (const sub of subs || []) {
    try {
      const [{ data: userRes }, { data: tenant }, { count }] = await Promise.all([
        supabase.auth.admin.getUserById(sub.creator_id),
        supabase.from('tenants').select('brand_name').eq('id', sub.tenant_id).maybeSingle(),
        supabase.from('family_profiles').select('id', { count: 'exact', head: true }).eq('tenant_id', sub.tenant_id),
      ])
      const user = userRes?.user
      if (!user?.email) { results.push({ creator_id: sub.creator_id, skipped: 'no email' }); continue }

      const email = buildEmail({
        name: firstName(user.user_metadata, user.email),
        brand: tenant?.brand_name || 'your app',
        endsOn: formatDate(sub.trial_ends_at),
        households: count || 0,
        plan: sub.plan || 'monthly',
      })

      if (dryRun) { results.push({ to: user.email, subject: email.subject, dry_run: true }); continue }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${resendKey}` },
        body: JSON.stringify({
          from,
          to: user.email,
          reply_to: Deno.env.get('REMINDER_REPLY_TO') || 'erica@momentummasteryhq.com',
          subject: email.subject,
          text: email.text,
          html: email.html,
        }),
      })
      if (!res.ok) { results.push({ to: user.email, error: `resend ${res.status}` }); continue }

      await supabase.from('creator_subscriptions')
        .update({ trial_reminder_sent_at: new Date().toISOString() })
        .eq('creator_id', sub.creator_id)
      results.push({ to: user.email, sent: true })
    } catch (e) {
      results.push({ creator_id: sub.creator_id, error: String(e) })
    }
  }

  return json({ dry_run: dryRun, checked: subs?.length || 0, results })
})
