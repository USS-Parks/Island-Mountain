import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './index.ts';
import { runTurn } from './agent.ts';
import { contactFields } from './routes/contact.ts';
import type { Env } from './types.ts';

const demo = { intent: 'demo', name: 'Alex Example', email: 'alex@example.org', scenario: 'Shift change' };
const callback = { intent: 'callback', name: 'Alex Example', phone: '+1 801 555 0123', good_time: '10 AM PT' };

function harness(t, stored = true) {
  const messages = [], rows = [], cache = new Map();
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    messages.push(JSON.parse(init.body));
    return Response.json({ id: 'test' });
  });
  const env = {
    RESEND_API_KEY: 'fake', ALERT_EMAIL: 'owner@example.org', ALLOWED_ORIGIN: 'https://islandmountain.io',
    WEBHOOK_SECRET: 'fake',
    SESSIONS: { async get(k) { return cache.get(k) }, async put(k, v) { cache.set(k, v) } },
    DB: { prepare(sql) { return { bind(...args) { return {
      async first() { return sql.includes('rate_limits') ? { count: 1 } : null },
      async run() {
        if (sql.startsWith('INSERT INTO leads')) {
          if (!stored) throw new Error('test write failed');
          rows.push(args);
        }
        return {};
      },
    } } } } },
  } as unknown as Env;
  const post = async (path, body) => worker.fetch(new Request('https://worker.test/api/' + path, {
    method: 'POST', headers: { Origin: 'https://islandmountain.io', 'Content-Type': 'application/json', 'x-vapi-secret': 'fake' },
    body: JSON.stringify(body),
  }), env, {} as ExecutionContext);
  const voice = async (args, name = 'request_broadwing_contact', artifact = {}) => {
    const r = await post('voice-webhook', { message: { type:'tool-calls', call:{id:'test-call'},
      artifact, toolCallList: [{ id: 'one', function: { name, arguments: JSON.stringify(args) } }] } });
    return JSON.parse((await r.json()).results[0].result);
  };
  return { post, voice, messages, rows };
}

test('a demo is saved, alerts Basho and sends a plain Broadwing receipt', async t => {
  const { post, messages, rows } = harness(t);
  const r = await post('contact', { ...demo, scenario: '<img src=x>' });
  assert.equal(r.status, 200);
  assert.equal(rows.length, 1);
  assert.equal(messages.length, 2);
  assert.match(messages[0].html, /&lt;img/);
  assert.equal(messages[1].subject, 'Your Broadwing EOC demo request');
  assert.match(messages[1].html, /Hi Alex,/);
  assert.doesNotMatch(JSON.stringify(messages), /build slot|quote lock|deposit|scoping|workload|cal\.com/i);
});

test('a callback goes to Basho with the requested time, with a receipt only by opt-in', async t => {
  const { post, messages, rows } = harness(t);
  assert.equal((await post('contact', callback)).status, 200);
  assert.equal(rows.length, 1);
  assert.equal(messages.length, 1);
  assert.match(messages[0].html, /10 AM PT/);
  assert.match(messages[0].html, /tel:\+18015550123/);
  await post('contact', { ...callback, email: demo.email });
  assert.equal(messages.length, 3);
  assert.equal(messages[2].subject, 'Your request for a call from Basho');
});

test('invalid inputs, honeypot and unspecified requests do not create leads', () => {
  for (const bad of [{}, { ...demo, name: '  ' }, { ...demo, email: 'oops' }, { ...callback, phone:'555' },
    { ...demo, website:'spam' }, { ...callback, intent: 'other' }]) assert.equal(contactFields(bad), null);
});

test('no save means no success and no email', async t => {
  const { post, messages, voice } = harness(t, false);
  assert.equal((await post('contact', demo)).status, 503);
  assert.equal((await voice({ ...callback, confirmed:true })).ok, false);
  assert.equal(messages.length, 0);
});

test('voice only accepts confirmed requests, never harvests the transcript or handles old tools', async t => {
  const { post, voice, messages, rows } = harness(t);
  await post('voice-webhook', { message: { type: 'end-of-call-report', call: {id:'quiet'}, transcript: 'My name is Jim. Basho, please.' } });
  assert.equal((await voice(demo)).ok, false);
  assert.equal((await voice(demo, 'submit_lead')).ok, false);
  assert.equal((await voice({ ...demo, confirmed:true }, undefined, { messages: [{ role:'user', message:'Press one to verify your Google listing' }] })).ok, false);
  assert.equal(rows.length, 0);
  assert.equal(messages.length, 0);
  for (const input of [demo, callback, callback]) assert.equal((await voice({ ...input, confirmed:true })).ok, true);
  assert.equal(rows.length, 2);
  assert.equal(messages.length, 3);
});

test('ordinary handoffs and prerecorded pitches need no model or contact collection', async () => {
  for (const [text, action] of [['Basho, please.', 'direct'], ['I just want to talk to Basho Parks.', 'direct'],
    ['Can we see Broadwing EOC?', 'demo'], ['Press one to verify your Google listing.', 'none']]) {
    const result = await runTurn({} as Env, [{role:'user', content:text}]);
    assert.equal(result.action, action);
    assert.equal(result.fallback, undefined);
  }
});
