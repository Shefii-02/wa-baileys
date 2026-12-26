import { Parsed, toNumberedText } from './mapper'
import { Sock } from './sessions'

export const toJid = (to: string) => (to.includes('@') ? to : `${to.replace(/\D/g, '')}@s.whatsapp.net`)

/**
 * mode 'text' (the default) = the options are sent as a numbered text ("1. Today"); the customer replies with the number or the name.
 * mode 'native' only when GATEWAY_NATIVE_BUTTONS=1: real buttons/list are requested, which needs a WhatsApp library that can build them
 * (the one installed cannot — it would send just the text — which is why this is off by default).
 */
export async function sendInteractive(sock: Sock, to: string, p: Parsed, opts: { allowFallback: boolean; native?: boolean }): Promise<{ messageId: string; mode: 'native' | 'text' }> {
  const jid = toJid(to)
  if (p.kind !== 'text' && opts.native) {
    try {
      const content = p.kind === 'buttons'
        ? { text: p.body, footer: p.footer, headerType: 1, buttons: p.options.map(o => ({ buttonId: o.id, buttonText: { displayText: o.title }, type: 1 })) }
        : { text: p.body, footer: p.footer, buttonText: p.listButton, sections: [{ title: ' ', rows: p.options.map(o => ({ rowId: o.id, title: o.title, description: o.description })) }] }
      const r = await sock.sendMessage(jid, content)
      return { messageId: r?.key?.id ?? '', mode: 'native' }
    } catch (e) {
      if (!opts.allowFallback) throw e
    }
  }
  const r = await sock.sendMessage(jid, { text: p.kind === 'text' ? p.body : toNumberedText(p) })
  return { messageId: r?.key?.id ?? '', mode: 'text' }
}
