import fs from 'fs'
import path from 'path'

export type State = 'qr' | 'connecting' | 'open' | 'logged_out' | 'none'
export interface Sock {
  ev: { on(event: string, cb: (...a: any[]) => void): void }
  sendMessage(jid: string, content: any): Promise<{ key?: { id?: string | null } } | undefined>
  end?(e?: Error): void
  requestPairingCode?(phone: string): Promise<string>   // log in with a phone number instead of the QR
  user?: { id?: string; name?: string }   // set by Baileys once the number is linked
}
export type MakeSocket = (id: string, authDir: string) => Promise<Sock>
export type GatewayEvent =
  | { type: 'status'; session: string; state: State }
  | { type: 'message'; session: string; message: any }

type Entry = { sock?: Sock; state: State; qr?: string; attempt: number; removed?: boolean; pairPhone?: string; pairingCode?: string }

export class SessionManager {
  private sessions = new Map<string, Entry>()
  private listeners: Array<(e: GatewayEvent) => void> = []
  constructor(private opts: { dataDir: string; makeSocket: MakeSocket; reconnectDelayMs?: (attempt: number) => number }) {}

  private authDir(id: string) { return path.join(this.opts.dataDir, 'sessions', id) }
  onEvent(cb: (e: GatewayEvent) => void) { this.listeners.push(cb) }
  private emit(e: GatewayEvent) { this.listeners.forEach(l => { try { l(e) } catch { /* a listener must not break the socket */ } }) }

  async startAll() {
    const root = path.join(this.opts.dataDir, 'sessions')
    if (!fs.existsSync(root)) return
    for (const id of fs.readdirSync(root)) await this.start(id)
  }

  async start(id: string, phone?: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('invalid session id')
    const entry: Entry = this.sessions.get(id) ?? { state: 'none', attempt: 0 }
    if (entry.state === 'open' && entry.sock) return   // already linked: a second socket on the same login would knock the first off
    this.sessions.set(id, entry)
    const prev = entry.sock                            // starting again (New code / Link now): retire the old socket first
    if (prev) { entry.sock = undefined; try { prev.end?.() } catch { /* already closed */ } }
    entry.removed = false
    if (phone) entry.pairPhone = phone.replace(/\D/g, '')
    entry.pairingCode = undefined
    let asked = false   // one pairing code per socket
    this.set(id, entry, 'connecting')
    const sock = await this.opts.makeSocket(id, this.authDir(id))
    if (entry.sock) { const racing = entry.sock; entry.sock = undefined; try { racing.end?.() } catch { /* already closed */ } }   // a concurrent start got there first
    entry.sock = sock
    sock.ev.on('connection.update', (u: any) => {
      if (entry.sock !== sock) return                  // an event from a socket that has been replaced
      if (u.qr) {
        entry.qr = u.qr; this.set(id, entry, 'qr')
        if (entry.pairPhone && !asked && sock.requestPairingCode) {
          asked = true
          sock.requestPairingCode(entry.pairPhone).then(code => { if (entry.sock === sock) entry.pairingCode = code }).catch(e => console.log(`session ${id} pairing code failed: ${e?.message ?? e}`))
        }
      }
      if (u.connection === 'open') { entry.qr = undefined; entry.pairingCode = undefined; entry.attempt = 0; this.set(id, entry, 'open') }
      if (u.connection === 'close') {
        const code = u.lastDisconnect?.error?.output?.statusCode
        console.log(`session ${id} closed: code=${code} ${u.lastDisconnect?.error?.message ?? ''}`)
        entry.sock = undefined; entry.pairingCode = undefined
        if (code === 401) {
          fs.rmSync(this.authDir(id), { recursive: true, force: true })
          this.sessions.delete(id)
          this.emit({ type: 'status', session: id, state: 'logged_out' })
          return
        }
        if (entry.removed) return
        this.set(id, entry, 'connecting')
        const delay = (this.opts.reconnectDelayMs ?? (a => Math.min(30000, 2000 * a)))(++entry.attempt)
        setTimeout(() => { if (!entry.removed) void this.start(id).catch(() => {}) }, delay)
      }
    })
    sock.ev.on('messages.upsert', (m: any) => {
      if (entry.sock !== sock) return
      for (const message of m?.messages ?? []) this.emit({ type: 'message', session: id, message })
    })
  }

  private set(id: string, e: Entry, state: State) { if (e.state !== state) { e.state = state; this.emit({ type: 'status', session: id, state }) } }

  status(id: string): { state: State; qr?: string; phone: string | null; name: string | null; pairingCode: string | null } {
    const e = this.sessions.get(id)
    if (!e) return { state: 'none', phone: null, name: null, pairingCode: null }
    const jid = e.state === 'open' ? e.sock?.user?.id : undefined   // "919876543210:7@s.whatsapp.net"
    return { state: e.state, qr: e.qr, phone: jid ? jid.split('@')[0].split(':')[0] : null, name: (e.state === 'open' && e.sock?.user?.name) || null, pairingCode: e.state === 'qr' ? e.pairingCode ?? null : null }
  }
  socket(id: string) { const e = this.sessions.get(id); return e?.state === 'open' ? e.sock : undefined }
  list() { return [...this.sessions.entries()].map(([id, e]) => ({ id, state: e.state })) }

  stop(id: string) { const e = this.sessions.get(id); if (e) { e.removed = true; e.sock?.end?.(); this.sessions.delete(id) } }
  remove(id: string) { this.stop(id); fs.rmSync(this.authDir(id), { recursive: true, force: true }) }
}
