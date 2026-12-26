import crypto from 'crypto'
import { postWebhook, signBody } from '../webhook'

test('signature is hmac sha256 of raw body', () => { expect(signBody('x', 's')).toBe('sha256=' + crypto.createHmac('sha256', 's').update('x').digest('hex')) })
test('retries non-2xx then succeeds, signed', async () => {
  const calls: any[] = []; const f: any = async (_u: string, i: any) => { calls.push(i); return { ok: calls.length === 3 } }
  expect(await postWebhook({ a: 1 }, { url: 'http://x', secret: 's', fetchImpl: f, delayMs: 0 })).toBe(true)
  expect(calls).toHaveLength(3); expect(calls[0].headers['X-Signature']).toBe(signBody('{"a":1}', 's'))
})
test('gives up after 3', async () => { const f: any = async () => ({ ok: false }); expect(await postWebhook({}, { url: 'http://x', secret: 's', fetchImpl: f, delayMs: 0 })).toBe(false) })

test('logs the status of every failed attempt and an empty URL, so a wrong path or secret is visible in pm2 logs', async () => {
  const lines: string[] = []
  const f: any = async () => ({ ok: false, status: 401 })
  await postWebhook({ type: 'text', session: 'c3' }, { url: 'http://x/hook', secret: 's', fetchImpl: f, delayMs: 0, log: m => lines.push(m) })
  expect(lines).toEqual(['webhook text c3 -> 401 (attempt 1/3)', 'webhook text c3 -> 401 (attempt 2/3)', 'webhook text c3 -> 401 (attempt 3/3)', 'webhook text c3 gave up after 3 attempts'])

  const none: string[] = []
  expect(await postWebhook({ type: 'text', session: 'c3' }, { url: '', secret: 's', log: m => none.push(m) })).toBe(false)
  expect(none[0]).toMatch(/GATEWAY_WEBHOOK_URL is empty/)

  const thrown: string[] = []
  await postWebhook({ type: 'status', session: 'c3' }, { url: 'http://x', secret: 's', fetchImpl: (async () => { throw new Error('ECONNREFUSED') }) as any, retries: 1, delayMs: 0, log: m => thrown.push(m) })
  expect(thrown[0]).toBe('webhook status c3 -> ECONNREFUSED (attempt 1/1)')
})
