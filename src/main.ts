import { createApp } from './app'
import { makeBaileysSocket } from './baileysFactory'
import { config } from './config'
import { extractReply, extractText } from './inbound'
import { SessionManager } from './sessions'
import { postWebhook } from './webhook'

const sessions = new SessionManager({ dataDir: config.dataDir, makeSocket: makeBaileysSocket })
const hook = (e: object) => postWebhook(e, { url: config.webhookUrl, secret: config.webhookSecret })
sessions.onEvent(e => {
  if (e.type === 'status') void hook(e)
  else {
    const msg: any = e.message
    console.log(`inbound ${e.session} from=${msg?.key?.remoteJid ?? '?'} fromMe=${!!msg?.key?.fromMe} kind=${Object.keys(msg?.message ?? {})[0] ?? 'none'}`)
    const r = extractReply(e.session, e.message)
    if (r) void hook({ type: 'reply', session: e.session, ...r })
    else { const t = extractText(e.session, e.message); if (t) void hook({ type: 'text', session: e.session, ...t }) }
  }
})
createApp({ sessions }).listen(config.port, () => console.log(`button-gateway on :${config.port}`))
void sessions.startAll()
