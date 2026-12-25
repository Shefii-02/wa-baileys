import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from '@whiskeysockets/baileys'
import pino from 'pino'
import { MakeSocket } from './sessions'

export const makeBaileysSocket: MakeSocket = async (_id, authDir) => {
  const { state, saveCreds } = await useMultiFileAuthState(authDir)
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined as any }))
  const sock: any = makeWASocket({ ...(version ? { version } : {}), auth: state, logger: pino({ level: 'warn' }), printQRInTerminal: false, browser: ['Teamzo Buttons', 'Chrome', '1.0'] })
  sock.ev.on('creds.update', saveCreds)
  void DisconnectReason
  return sock
}
