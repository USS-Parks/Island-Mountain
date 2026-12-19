import type { Env } from '../types'
import { jsonResponse } from '../cors'
import { enforceLimits } from '../ratelimit'
import { processLead, type LeadContext } from '../lead-processor'
import type { LeadFields } from '../qualifier'

type Intake = Record<string, unknown>
const clean = (v: unknown, size: number) =>
  typeof v === 'string' ? v.trim().replace(/[\r\n\t]+/g, ' ').slice(0, size) : ''

// Web and phone share the same two requests. A phone number never implies email consent.
export function contactFields(body: Intake) {
  const { intent } = body
  const name = clean(body.name, 120)
  if (!name || !/\p{L}/u.test(name) || body.website || /https?:\/\//i.test(name)) return null
  if (intent !== 'demo' && intent !== 'callback') return null
  const email = clean(body.email, 255).toLowerCase()
  if ((email || intent === 'demo') && (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(email))) return null
  const phone = intent === 'callback' ? clean(body.phone, 40) : ''
  if (intent === 'callback' && (!/^\+?[\d ().-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, '')))) return null
  const fields: LeadFields = {
    name, email: email || undefined, phone: phone || undefined,
    system_interest: intent === 'demo' ? 'Broadwing EOC demo' : 'Broadwing EOC callback',
    use_case: intent === 'demo' ? clean(body.scenario, 500) || undefined : undefined,
    timeline: intent === 'callback' ? clean(body.good_time, 140) || undefined : undefined
  }
  return { intent, fields } as const
}

export function saveContact(env: Env, request: NonNullable<ReturnType<typeof contactFields>>, ctx: LeadContext) {
  return processLead(env, request.fields, {
    score: 'hot', recommendedAction: request.intent, reason: request.fields.system_interest!, points: 0
  }, ctx)
}

export async function handleContact(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin')
  const body: Intake | null = await request.json<Intake>().catch(() => null)
  const contact = body && contactFields(body)
  if (!body || !contact) {
    return jsonResponse({ success: false, error: 'Check your name and contact details.' }, 400, origin, env)
  }
  const ip = request.headers.get('CF-Connecting-IP') ?? '0.0.0.0'
  const sessionId = crypto.randomUUID()
  const limit = await enforceLimits(env, ip, sessionId, new Date())
  if (!limit.allowed) return jsonResponse({ success: false, error: 'Rate limit exceeded.' }, 429, origin, env)
  const processed = await saveContact(env, contact, {
    sessionId, source: 'form', transcript: [],
    meta: {
      utm_source: clean(body.utm_source, 120), utm_medium: clean(body.utm_medium, 120),
      utm_campaign: clean(body.utm_campaign, 120), utm_content: clean(body.utm_content, 120),
      landing_page: clean(body.landing_page, 200), referrer: clean(body.referrer, 300)
    }
  })
  if (!processed.persisted) return jsonResponse({ success: false, error: 'Could not save this request.' }, 503, origin, env)
  return jsonResponse({ success: true, data: { confirmed: processed.confirmed, alerted: processed.emailed } }, 200, origin, env)
}
