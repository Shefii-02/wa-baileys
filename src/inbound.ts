import { matchReply } from './mapper'
import { recall } from './pending'

/** Messages can arrive inside a wrapper (disappearing messages, view-once, a document with a caption): the real content is one level down. */
export function unwrap(message: any): any {
  let m = message ?? {}
  for (let i = 0; i < 4; i++) {
    const inner = m.ephemeralMessage?.message ?? m.viewOnceMessage?.message ?? m.viewOnceMessageV2?.message ?? m.documentWithCaptionMessage?.message ?? m.editedMessage?.message
    if (!inner) break
    m = inner
  }
  return m
}

export type Reply = { chatId: string; messageId: string; buttonId: string; title: string; via: 'native' | 'text'; name: string | null }
const nameOf = (msg: any): string | null => (typeof msg?.pushName === 'string' && msg.pushName.trim()) ? msg.pushName.trim() : null   // the name the sender set in WhatsApp

/** A WhatsApp message → the button/list choice it represents, or null (own messages, unrelated chat). */
export function extractReply(session: string, msg: any): Reply | null {
  if (!msg || msg.key?.fromMe) return null
  const chatId: string = msg.key?.remoteJid ?? ''
  const messageId: string = msg.key?.id ?? ''
  const m = unwrap(msg.message)
  const native =
    m.buttonsResponseMessage ? { id: m.buttonsResponseMessage.selectedButtonId, title: m.buttonsResponseMessage.selectedDisplayText }
    : m.listResponseMessage ? { id: m.listResponseMessage.singleSelectReply?.selectedRowId, title: m.listResponseMessage.title }
    : m.templateButtonReplyMessage ? { id: m.templateButtonReplyMessage.selectedId, title: m.templateButtonReplyMessage.selectedDisplayText }
    : null
  if (native?.id) return { chatId, messageId, buttonId: String(native.id), title: String(native.title ?? ''), via: 'native', name: nameOf(msg) }
  const text: string = m.conversation ?? m.extendedTextMessage?.text ?? ''
  const hit = text ? matchReply(text, recall(session, chatId)) : null
  return hit ? { chatId, messageId, buttonId: hit.id, title: hit.title, via: 'text', name: nameOf(msg) } : null
}

export type InboundText = { chatId: string; messageId: string; text: string; name: string | null }

/** A plain typed message that is not a button choice (keyword triggers, captured answers). Own messages and groups are ignored. */
export function extractText(session: string, msg: any): InboundText | null {
  if (!msg || msg.key?.fromMe) return null
  const chatId: string = msg.key?.remoteJid ?? ''
  if (!/@(s\.whatsapp\.net|lid)$/.test(chatId)) return null   // one-to-one chats only: not groups, status updates, broadcasts or newsletters
  const m = unwrap(msg.message)
  const text = String(m.conversation ?? m.extendedTextMessage?.text ?? m.documentMessage?.caption ?? m.imageMessage?.caption ?? m.videoMessage?.caption ?? '').trim()
  if (!text || extractReply(session, msg)) return null
  return { chatId, messageId: String(msg.key?.id ?? ''), text, name: nameOf(msg) }
}
