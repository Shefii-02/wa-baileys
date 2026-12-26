import { extractReply, extractText } from '../inbound'
import { remember } from '../pending'

const key = (o: any = {}) => ({ remoteJid: '9198@s.whatsapp.net', id: 'M1', fromMe: false, ...o })
test('native buttons / list / template', () => {
  expect(extractReply('s', { key: key(), message: { buttonsResponseMessage: { selectedButtonId: 'b', selectedDisplayText: 'B' } } })).toMatchObject({ buttonId: 'b', via: 'native' })
  expect(extractReply('s', { key: key(), message: { listResponseMessage: { title: 'L', singleSelectReply: { selectedRowId: 'r' } } } })).toMatchObject({ buttonId: 'r', title: 'L' })
  expect(extractReply('s', { key: key(), message: { templateButtonReplyMessage: { selectedId: 't', selectedDisplayText: 'T' } } })).toMatchObject({ buttonId: 't' })
})
test('typed number maps via pending; unrelated text and own messages ignored', () => {
  remember('s', '9198@s.whatsapp.net', [{ id: 'a', title: 'Today' }, { id: 'b', title: 'Tomorrow' }])
  expect(extractReply('s', { key: key(), message: { conversation: '2' } })).toMatchObject({ buttonId: 'b', via: 'text' })
  expect(extractReply('s', { key: key(), message: { conversation: 'hello' } })).toBeNull()
  expect(extractReply('s', { key: key({ fromMe: true }), message: { conversation: '1' } })).toBeNull()
  expect(extractReply('other', { key: key(), message: { conversation: '1' } })).toBeNull()
})

test('extractText returns plain typed text', () => {
  expect(extractText('t', { key: key({ id: 'M7' }), message: { conversation: 'hello' } })).toEqual({ chatId: '9198@s.whatsapp.net', messageId: 'M7', text: 'hello', name: null })
  expect(extractText('t', { key: key(), message: { extendedTextMessage: { text: 'hi there' } } })).toMatchObject({ text: 'hi there' })
})
test('extractText ignores own messages, groups and empty text', () => {
  expect(extractText('t', { key: key({ fromMe: true }), message: { conversation: 'x' } })).toBeNull()
  expect(extractText('t', { key: key({ remoteJid: '123-456@g.us' }), message: { conversation: 'x' } })).toBeNull()
  expect(extractText('t', { key: key(), message: { conversation: '  ' } })).toBeNull()
})
test('extractText is null when the text is a pending numbered option', () => {
  remember('u', '9198@s.whatsapp.net', [{ id: 'a', title: 'Today' }])
  expect(extractReply('u', { key: key(), message: { conversation: '1' } })).toMatchObject({ buttonId: 'a' })
  expect(extractText('u', { key: key(), message: { conversation: '1' } })).toBeNull()
})

test('text and button replies are found inside disappearing-message / view-once wrappers', () => {
  const wrapped = (inner: any) => ({ key: key({ id: 'W1' }), message: { ephemeralMessage: { message: inner } } })
  expect(extractText('w', wrapped({ conversation: 'hi there' }))).toMatchObject({ messageId: 'W1', text: 'hi there' })
  expect(extractText('w', wrapped({ extendedTextMessage: { text: 'menu' } }))).toMatchObject({ text: 'menu' })
  expect(extractReply('w', wrapped({ buttonsResponseMessage: { selectedButtonId: 'b', selectedDisplayText: 'B' } }))).toMatchObject({ buttonId: 'b' })
  expect(extractText('w', { key: key(), message: { viewOnceMessage: { message: { conversation: 'once' } } } })).toMatchObject({ text: 'once' })
  expect(extractText('w', { key: key(), message: { documentWithCaptionMessage: { message: { documentMessage: { caption: 'invoice please' } } } } })).toMatchObject({ text: 'invoice please' })
})

test('the sender\'s WhatsApp name travels with text and replies', () => {
  expect(extractText('n', { key: key(), pushName: 'Asha', message: { conversation: 'hello' } })).toMatchObject({ name: 'Asha' })
  expect(extractReply('n', { key: key(), pushName: 'Asha', message: { buttonsResponseMessage: { selectedButtonId: 'b', selectedDisplayText: 'B' } } })).toMatchObject({ name: 'Asha' })
  expect(extractText('n', { key: key(), message: { conversation: 'no name' } })!.name).toBeNull()
})

test('only one-to-one chats are forwarded: not groups, status updates, broadcasts or newsletters', () => {
  for (const jid of ['123-456@g.us', 'status@broadcast', '1203630@newsletter', '99999@broadcast'])
    expect(extractText('s', { key: key({ remoteJid: jid }), message: { conversation: 'hi' } })).toBeNull()
  expect(extractText('s', { key: key({ remoteJid: '9198@s.whatsapp.net' }), message: { conversation: 'hi' } })).not.toBeNull()
  expect(extractText('s', { key: key({ remoteJid: '1234567@lid' }), message: { conversation: 'hi' } })).not.toBeNull()
})
