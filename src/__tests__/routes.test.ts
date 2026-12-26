import request from 'supertest'
import { createApp } from '../app'
import { SessionManager } from '../sessions'
import { fakeSock } from '../testHelpers'

const btn = (n: number) => ({ type: 'interactive', interactive: { type: 'button', body: { text: 'When?' }, action: { buttons: Array.from({ length: n }, (_, i) => ({ type: 'reply', reply: { id: `i${i}`, title: `T${i}` } })) } } })
async function open(send?: any, native = false) {
  const f = fakeSock(send); const m = new SessionManager({ dataDir: '/tmp/bg-r', makeSocket: async () => f.sock })
  await m.start('s'); f.ee.emit('connection.update', { connection: 'open' })
  return { f, app: createApp({ sessions: m, apiKey: () => 'k', native: () => native }) }
}
const post = (app: any, body: any) => request(app).post('/sessions/s/send/interactive').set('X-API-Key', 'k').send(body)

test('native ok → mode native, jid built', async () => { const { f, app } = await open(undefined, true); const r = await post(app, { to: '+91 98765', payload: btn(2) }); expect(r.body).toMatchObject({ ok: true, mode: 'native' }); expect(f.sent[0].jid).toBe('9198765@s.whatsapp.net') })
test('native throws → text fallback reported as text', async () => {
  const { f, app } = await open(async (_j: string, c: any) => { if (c.buttons) throw new Error('nope') }, true)
  const r = await post(app, { to: '9198', payload: btn(2) }); expect(r.body.mode).toBe('text'); expect(f.sent[1].content.text).toContain('1. T0')
})
test('fallback disabled → 502', async () => { const { app } = await open(async (_j: string, c: any) => { if (c.buttons) throw new Error('nope') }, true); expect((await post(app, { to: '9', payload: btn(2), allowFallback: false })).status).toBe(502) })
test('>3 buttons → 422', async () => { const { app } = await open(); expect((await post(app, { to: '9', payload: btn(4) })).status).toBe(422) })
test('session not open → 409', async () => { const m = new SessionManager({ dataDir: '/tmp/bg-r2', makeSocket: async () => fakeSock().sock }); expect((await post(createApp({ sessions: m, apiKey: () => 'k' }), { to: '9', payload: btn(1) })).status).toBe(409) })

const media = (app: any, key: string | null, body: any) => { const r = request(app).post('/sessions/s/send/media'); return (key ? r.set('X-API-Key', key) : r).send(body) }
test('send/media image → sendMessage {image:{url},caption}', async () => {
  const { f, app } = await open()
  const r = await media(app, 'k', { to: '+91 98765', type: 'image', url: 'https://93.184.216.34/y.png', caption: 'Hi' })
  expect(r.body).toMatchObject({ ok: true, messageId: 'MSG1' })
  expect(f.sent[0]).toEqual({ jid: '9198765@s.whatsapp.net', content: { image: { url: 'https://93.184.216.34/y.png' }, caption: 'Hi' } })
})
test('send/media document carries a file name; bad type → 422; no key → 401', async () => {
  const { f, app } = await open()
  await media(app, 'k', { to: '9198', type: 'document', url: 'https://93.184.216.34/a.pdf' })
  expect(f.sent[0].content).toMatchObject({ document: { url: 'https://93.184.216.34/a.pdf' }, fileName: 'a.pdf' })
  expect((await media(app, 'k', { to: '9198', type: 'gif', url: 'https://93.184.216.34' })).status).toBe(422)
  expect((await media(app, null, { to: '9198', type: 'image', url: 'https://93.184.216.34' })).status).toBe(401)
})

test('send/media refuses non-https, localhost and private / metadata addresses', async () => {
  const { f, app } = await open()
  for (const url of ['http://example.com/a.png', 'https://localhost/a.png', 'https://127.0.0.1/a.png', 'https://169.254.169.254/latest/meta-data', 'https://10.0.0.5/a.png', 'https://192.168.1.2/a.png', 'https://[::1]/a.png', 'https://172.16.0.1/a.png']) {
    const r = await media(app, 'k', { to: '9198', type: 'image', url })
    expect([url, r.status]).toEqual([url, 422])
  }
  expect(f.sent).toHaveLength(0)
})

test('GET session reports the linked phone number and name once open', async () => {
  const { f, app } = await open();
  (f.sock as any).user = { id: '919876543210:7@s.whatsapp.net', name: 'Asha Shop' }
  const r = await request(app).get('/sessions/s').set('X-API-Key', 'k')
  expect(r.body).toMatchObject({ ok: true, state: 'open', phone: '919876543210', name: 'Asha Shop' })
})
test('GET session has no phone before the number is linked', async () => {
  const m = new SessionManager({ dataDir: '/tmp/bg-r3', makeSocket: async () => fakeSock().sock })
  await m.start('s')
  const r = await request(createApp({ sessions: m, apiKey: () => 'k' })).get('/sessions/s').set('X-API-Key', 'k')
  expect(r.body.phone).toBeNull()
})

test('POST /sessions passes the phone and GET returns the pairing code', async () => {
  const f = fakeSock(); (f.sock as any).requestPairingCode = async () => 'WXYZ1234'
  const made: string[] = []
  const m = new SessionManager({ dataDir: '/tmp/bg-r4', makeSocket: async (id) => { made.push(id); return f.sock } })
  const app = createApp({ sessions: m, apiKey: () => 'k' })
  expect((await request(app).post('/sessions').set('X-API-Key', 'k').send({ id: 's', phone: '+91 98765 43210' })).status).toBe(201)
  f.ee.emit('connection.update', { qr: 'QR' }); await new Promise(r => setTimeout(r, 10))
  const r = await request(app).get('/sessions/s').set('X-API-Key', 'k')
  expect(r.body).toMatchObject({ state: 'qr', pairingCode: 'WXYZ1234' })
})

test('by default options go out as a numbered text: this WhatsApp library cannot draw real buttons, so nothing is sent as a "buttons" message', async () => {
  const { f, app } = await open()
  const r = await post(app, { to: '9198', payload: btn(2) })
  expect(r.body).toMatchObject({ ok: true, mode: 'text' })
  expect(f.sent).toHaveLength(1)
  expect(f.sent[0].content).toEqual({ text: 'When?\n\n1. T0\n2. T1\n\nReply with the number.' })
})
test('a list also goes out numbered by default', async () => {
  const { f, app } = await open()
  const list = { type: 'interactive', interactive: { type: 'list', body: { text: 'Pick' }, action: { button: 'Options', sections: [{ rows: [{ id: 'a', title: 'Mobiles' }, { id: 'b', title: 'Laptops' }] }] } } }
  expect((await post(app, { to: '9198', payload: list })).body.mode).toBe('text')
  expect(f.sent[0].content.text).toContain('1. Mobiles'); expect(f.sent[0].content.text).toContain('2. Laptops')
})
