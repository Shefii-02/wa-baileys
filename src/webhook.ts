import crypto from 'crypto'

export const signBody = (raw: string, secret: string) => 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')

export async function postWebhook(event: object, o: { url: string; secret: string; fetchImpl?: typeof fetch; retries?: number; delayMs?: number; log?: (m: string) => void }): Promise<boolean> {
  const log = o.log ?? ((m: string) => console.log(m))
  const e: any = event
  const tag = `webhook ${e.type ?? '?'} ${e.session ?? '?'}`
  if (!o.url) { log(`${tag} not sent: GATEWAY_WEBHOOK_URL is empty`); return false }
  const raw = JSON.stringify(event)
  const f = o.fetchImpl ?? fetch
  const tries = o.retries ?? 3
  for (let i = 0; i < tries; i++) {
    try {
      const res = await f(o.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': signBody(raw, o.secret) }, body: raw })
      if (res.ok) return true
      log(`${tag} -> ${(res as any).status ?? 'error'} (attempt ${i + 1}/${tries})`)   // 404 = wrong URL path, 401 = secret mismatch
    } catch (err: any) { log(`${tag} -> ${err?.message ?? err} (attempt ${i + 1}/${tries})`) }
    await new Promise(r => setTimeout(r, o.delayMs ?? 500 * (i + 1)))
  }
  log(`${tag} gave up after ${tries} attempts`)
  return false
}
