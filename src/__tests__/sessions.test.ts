import fs from 'fs'
import os from 'os'
import path from 'path'
import { SessionManager } from '../sessions'
import { fakeSock } from '../testHelpers'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bg-'))

test('qr → open', async () => {
  const f = fakeSock(); const m = new SessionManager({ dataDir: tmp(), makeSocket: async () => f.sock })
  await m.start('a'); f.ee.emit('connection.update', { qr: 'QR' })
  expect(m.status('a')).toEqual({ state: 'qr', qr: 'QR', phone: null, name: null, pairingCode: null })
  f.ee.emit('connection.update', { connection: 'open' })
  expect(m.status('a').state).toBe('open'); expect(m.socket('a')).toBe(f.sock)
})
test('401 → logged_out, auth dir removed', async () => {
  const dir = tmp(); const f = fakeSock(); const m = new SessionManager({ dataDir: dir, makeSocket: async () => f.sock })
  fs.mkdirSync(path.join(dir, 'sessions', 'a'), { recursive: true })
  const seen: string[] = []; m.onEvent(e => { if (e.type === 'status') seen.push(e.state) })
  await m.start('a'); f.ee.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } })
  expect(seen).toContain('logged_out'); expect(fs.existsSync(path.join(dir, 'sessions', 'a'))).toBe(false); expect(m.status('a').state).toBe('none')
})
test('other close → reconnects', async () => {
  const made: number[] = []; const m = new SessionManager({ dataDir: tmp(), reconnectDelayMs: () => 0, makeSocket: async () => { made.push(1); return fakeSock().sock } })
  let first: any
  const m2 = new SessionManager({ dataDir: tmp(), reconnectDelayMs: () => 0, makeSocket: async () => { const f = fakeSock(); made.push(1); first ??= f; return f.sock } })
  await m2.start('a'); first.ee.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } })
  await new Promise(r => setTimeout(r, 20)); expect(made.length).toBe(2); void m
})
test('startAll restores sessions from disk', async () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'sessions', 'x'), { recursive: true }); fs.mkdirSync(path.join(dir, 'sessions', 'y'), { recursive: true })
  const ids: string[] = []; const m = new SessionManager({ dataDir: dir, makeSocket: async (id) => { ids.push(id); return fakeSock().sock } })
  await m.startAll(); expect(ids.sort()).toEqual(['x', 'y'])
})
test('invalid id rejected', async () => { await expect(new SessionManager({ dataDir: tmp(), makeSocket: async () => fakeSock().sock }).start('../x')).rejects.toThrow() })

test('with a phone, the first qr event requests a pairing code once and exposes it', async () => {
  const f = fakeSock(); const ask = jest.fn(async (_p: string) => 'ABCD1234'); (f.sock as any).requestPairingCode = ask
  const m = new SessionManager({ dataDir: tmp(), makeSocket: async () => f.sock })
  await m.start('a', '919876543210')
  f.ee.emit('connection.update', { qr: 'QR1' }); f.ee.emit('connection.update', { qr: 'QR2' })
  await new Promise(r => setTimeout(r, 10))
  expect(ask).toHaveBeenCalledTimes(1); expect(ask).toHaveBeenCalledWith('919876543210')
  expect(m.status('a').pairingCode).toBe('ABCD1234')
  f.ee.emit('connection.update', { connection: 'open' })
  expect(m.status('a').pairingCode).toBeNull()
})
test('without a phone it never asks for a pairing code', async () => {
  const f = fakeSock(); const ask = jest.fn(async () => 'X'); (f.sock as any).requestPairingCode = ask
  const m = new SessionManager({ dataDir: tmp(), makeSocket: async () => f.sock })
  await m.start('a'); f.ee.emit('connection.update', { qr: 'QR' }); await new Promise(r => setTimeout(r, 10))
  expect(ask).not.toHaveBeenCalled(); expect(m.status('a').pairingCode).toBeNull()
})
test('a new socket after a close asks for a new pairing code', async () => {
  const socks: any[] = []
  const m = new SessionManager({ dataDir: tmp(), reconnectDelayMs: () => 0, makeSocket: async () => { const f = fakeSock(); (f.sock as any).requestPairingCode = jest.fn(async () => 'CODE' + socks.length); socks.push(f); return f.sock } })
  await m.start('a', '919876543210'); socks[0].ee.emit('connection.update', { qr: 'Q' }); await new Promise(r => setTimeout(r, 10))
  socks[0].ee.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } })
  await new Promise(r => setTimeout(r, 30)); socks[1].ee.emit('connection.update', { qr: 'Q2' }); await new Promise(r => setTimeout(r, 10))
  expect(m.status('a').pairingCode).toBe('CODE2')   // CODE1 came from the first socket
})

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
function twoSockets(codes?: Array<() => Promise<string>>) {
  const socks: any[] = []
  const make = async () => {
    const f = fakeSock(); const i = socks.length
    ;(f.sock as any).end = jest.fn(); (f.sock as any).requestPairingCode = codes ? codes[i] : async () => 'CODE' + i
    socks.push(f); return f.sock
  }
  return { socks, make }
}
test('starting again on a linking session ends the old socket; its late close cannot wipe the new one', async () => {
  const { socks, make } = twoSockets()
  const m = new SessionManager({ dataDir: tmp(), reconnectDelayMs: () => 0, makeSocket: make })
  await m.start('a', '919876543210'); socks[0].ee.emit('connection.update', { qr: 'Q' })
  await m.start('a', '919876543210')                                           // "New code" / "Link now"
  expect(socks[0].sock.end).toHaveBeenCalled()
  socks[1].ee.emit('connection.update', { qr: 'Q2' }); await wait(10)
  socks[1].ee.emit('connection.update', { connection: 'open' })
  socks[0].ee.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } })   // the old one dies late
  await wait(30)
  expect(m.socket('a')).toBe(socks[1].sock)
  expect(m.status('a').state).toBe('open')
  expect(socks).toHaveLength(2)                                                // and no reconnect loop was started
})
test('a pairing code that arrives late from a replaced socket is ignored', async () => {
  let release!: (c: string) => void
  const { socks, make } = twoSockets([() => new Promise<string>(r => { release = r }), async () => 'NEWCODE1'])
  const m = new SessionManager({ dataDir: tmp(), makeSocket: make })
  await m.start('a', '919876543210'); socks[0].ee.emit('connection.update', { qr: 'Q' }); await wait(5)
  await m.start('a', '919876543210'); socks[1].ee.emit('connection.update', { qr: 'Q2' }); await wait(10)
  release('OLDCODE1'); await wait(10)
  expect(m.status('a').pairingCode).toBe('NEWCODE1')
})
test('start on a session that is already open does nothing', async () => {
  const { socks, make } = twoSockets()
  const m = new SessionManager({ dataDir: tmp(), makeSocket: make })
  await m.start('a'); socks[0].ee.emit('connection.update', { connection: 'open' })
  await m.start('a', '919876543210')
  expect(socks).toHaveLength(1); expect(socks[0].sock.end).not.toHaveBeenCalled(); expect(m.status('a').state).toBe('open')
})
