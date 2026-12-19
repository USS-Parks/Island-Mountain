import type { Env } from './types';
import { SUPPORT_PHONE, automatedPitch, buildSystemPrompt } from './persona';
import type { ChatTurn } from './session';
import { callMessages, blocksToText } from './anthropic';

export type ChatAction = 'direct' | 'demo' | 'both' | 'none';
interface TurnResult { finalText: string; action: ChatAction; fallback?: boolean }

const direct = `You can call or text Basho directly at ${SUPPORT_PHONE}. If you’d prefer, ask him to call you back.`;
const demo = 'Basho can walk you through Broadwing EOC with your team. Send him your name and email and he’ll find a time with you.';

// Keep the handoff available even when the language model is offline.
// Chat has no tools for calling, booking or creating leads.
export async function runTurn(env: Env, history: ChatTurn[]): Promise<TurnResult> {
  const text = history[history.length - 1].content;
  if (automatedPitch(text)) return { finalText: 'We don’t accept automated pitches.', action: 'none' };
  if (/\b(?:human|person|operator|phone|telephone|number|callback|call me|call back|text me)\b|(?:talk|speak|connect|reach|transfer|contact|text|call|put me through)\b.{0,35}\bbasho\b|^\s*(?:basho(?: parks)?|talk to someone|call|text)[ ,.!?]*(?:please)?[.!?]*$/i.test(text)) {
    return { finalText: direct, action: 'direct' };
  }
  if (/\b(?:demo(?:nstration)?|walk[ -]?through|see (?:a |the )?broadwing|show (?:me|us))\b/i.test(text)) {
    return { finalText: demo, action: 'demo' };
  }
  const result = await callMessages({
    env, model: env.CHAT_MODEL_ROUTINE, system: buildSystemPrompt(),
    messages: history.map(({ role, content }) => ({ role, content })),
  });
  const reply = result.ok ? blocksToText(result.blocks).trim() : '';
  if (!reply || /build[ -]slot|deposit|quote lock|private AI|cal\.com|scoping call/i.test(reply)) {
    return { finalText: `You can request a Broadwing EOC demo or call or text Basho at ${SUPPORT_PHONE}.`, action: 'both', fallback: true };
  }
  return { finalText: reply, action: 'both' };
}
