import type { Env } from '../types'
import { jsonResponse } from '../cors'
import { attachVoiceArtifacts } from '../integrations/d1'
import { secureEqual } from '../security'
import { contactFields, saveContact } from './contact'
import { automatedPitch } from '../persona'

interface VapiToolCall {
  id: string
  // Some Vapi shapes nest under `function`, others put name/arguments flat.
  name?: string
  arguments?: unknown
  function?: { name?: string; arguments?: unknown }
}

interface VapiMessage {
  type?: string
  call?: { id?: string }
  // tool-calls (current)
  toolCallList?: VapiToolCall[]
  toolCalls?: VapiToolCall[]
  // end-of-call-report
  artifact?: {
    messages?: { role: string; content?: string; message?: string }[]
    recordingUrl?: string
  }
  recordingUrl?: string
  transcript?: string
}

const callKey = (callId: string) => `voicecall:${callId}`

async function submit(env: Env, callId: string, tc: VapiToolCall, msg: VapiMessage) {
  if (!callId || (tc.function?.name ?? tc.name) !== 'request_broadwing_contact') {
    return { ok: false, error: 'No confirmed contact request.' }
  }
  let data = tc.function?.arguments ?? tc.arguments
  if (typeof data === 'string') {
    try { data = JSON.parse(data) } catch { return { ok: false } }
  }
  const input = data as Record<string, unknown>
  const pitch = msg.artifact?.messages?.some(m =>
    m.role === 'user' && automatedPitch(m.message || m.content || ''))
  if (pitch || input?.confirmed !== true) return { ok: false, error: 'Confirmation required.' }
  const contact = contactFields(input)
  if (!contact) return { ok: false, error: 'Check the name and contact details.' }
  const result = await saveContact(env, contact, {
    sessionId: 'voice:' + callId + ':' + contact.intent,
    source: 'voice', meta: { landing_page: 'voice' }, transcript: []
  })
  if (!result.persisted) return { ok: false, error: 'Request was not saved.' }
  await env.SESSIONS.put(callKey(callId), result.id, { expirationTtl: 86400 }).catch(() => {})
  return { ok: true, intent: contact.intent, emailSent: result.confirmed }
}

export async function handleVoiceWebhook(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin')

  // Shared-secret check (Vapi "Server URL Secret"). Missing configuration is
  // an unavailable authentication boundary, never an allow-all development mode.
  if (!env.WEBHOOK_SECRET) {
    return jsonResponse(
      { success: false, error: 'Webhook authentication unavailable.' },
      503,
      origin,
      env
    )
  }
  const got = request.headers.get('x-vapi-secret') || request.headers.get('X-Vapi-Secret') || ''
  if (!(await secureEqual(got, env.WEBHOOK_SECRET))) {
    return jsonResponse({ success: false, error: 'Invalid secret.' }, 401, origin, env)
  }

  let body: { message?: VapiMessage }
  try {
    body = (await request.json()) as { message?: VapiMessage }
  } catch {
    return jsonResponse({ success: false, error: 'Invalid JSON.' }, 400, origin, env)
  }

  const msg = body.message ?? {}
  const callId = msg.call?.id || ''

  // A recording, silence, caller ID or a transcript alone must never create a lead.
  if (msg.type === 'end-of-call-report') {
    const leadId = callId ? await env.SESSIONS.get(callKey(callId)).catch(() => null) : null
    if (leadId) {
      const transcript = msg.artifact?.messages?.map(m => ({
        role: m.role, content: m.content ?? m.message ?? ''
      })) ?? (msg.transcript ? [{ role: 'transcript', content: msg.transcript }] : [])
      await attachVoiceArtifacts(env, leadId, transcript, msg.artifact?.recordingUrl || msg.recordingUrl)
    }
    return jsonResponse({ success: true, data: { lead_id: leadId } }, 200, origin, env)
  }
  const tools = msg.toolCallList || msg.toolCalls
  if (msg.type === 'tool-calls' && Array.isArray(tools)) {
    const results = []
    for (const tool of tools) {
      const result = await submit(env, callId, tool, msg)
      results.push({ toolCallId: tool.id, result: JSON.stringify(result) })
    }
    return jsonResponse({ results }, 200, origin, env)
  }
  return jsonResponse({ success: true, data: { ignored: msg.type ?? 'unknown' } }, 200, origin, env)
}
