import dns from 'dns/promises'
import net from 'net'

export class BlockedUrl extends Error {}

/** True for loopback, private, link-local (cloud metadata), CGNAT, unspecified and unique-local addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip)
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  if (v === 6) {
    const x = ip.toLowerCase()
    if (x === '::' || x === '::1') return true
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateAddress(mapped[1])
    return /^f[cd]/.test(x) || /^fe[89ab]/.test(x)
  }
  return true
}

/** The gateway fetches media URLs itself, so only public https hosts are allowed (no internal services, no metadata endpoint). */
export async function assertPublicHttpsUrl(raw: string): Promise<void> {
  let u: URL
  try { u = new URL(raw) } catch { throw new BlockedUrl('invalid url') }
  if (u.protocol !== 'https:') throw new BlockedUrl('media url must be https')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new BlockedUrl('media url host not allowed')
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw new BlockedUrl('media url host does not resolve') })).map(a => a.address)
  if (!addrs.length || addrs.some(isPrivateAddress)) throw new BlockedUrl('media url host not allowed')
}
