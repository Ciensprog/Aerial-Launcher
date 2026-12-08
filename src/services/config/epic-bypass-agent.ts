import dns from 'node:dns'
import { Resolver } from 'node:dns/promises'
import https from 'node:https'

/**
 * Hosts redirected to 127.0.0.1 (hosts file) while the Auto Responder is on,
 * so the GAME talks to the local proxy.
 */
export const AUTO_RESPONDER_HOSTS = [
  'fngw-mcp-gc-livefn.ol.epicgames.com',
  'mcp-gc.live.fngw.ol.epicgames.com',
  'fortnite-public-service-prod11.ol.epicgames.com',
]

const interceptedHosts = new Set(AUTO_RESPONDER_HOSTS)

const resolver = new Resolver()
resolver.setServers(['1.1.1.1', '8.8.8.8'])

const CACHE_TTL_MS = 5 * 60_000
const cache = new Map<string, { address: string; expiresAt: number }>()

/**
 * Real IPv4 of an Epic host using public DNS, ignoring the hosts file.
 */
export async function resolvePublicIPv4(hostname: string) {
  const key = hostname.toLowerCase()
  const cached = cache.get(key)

  if (cached && cached.expiresAt > Date.now()) {
    return cached.address
  }

  const addresses = await resolver.resolve4(key)

  if (!addresses.length) {
    throw new Error(`Could not resolve ${hostname}`)
  }

  cache.set(key, { address: addresses[0], expiresAt: Date.now() + CACHE_TTL_MS })

  return addresses[0]
}

/**
 * dns.lookup replacement: intercepted hosts are resolved with public DNS,
 * everything else goes through the system resolver as usual.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function bypassLookup(hostname: string, options: any, callback?: any) {
  if (typeof options === 'function') {
    callback = options
    options = {}
  }

  const lookupOptions = typeof options === 'number' ? { family: options } : (options ?? {})

  if (!interceptedHosts.has(hostname.toLowerCase())) {
    dns.lookup(hostname, lookupOptions, callback)
    return
  }

  resolvePublicIPv4(hostname).then(
    (address) => {
      if (lookupOptions.all) {
        callback(null, [{ address, family: 4 }])
      } else {
        callback(null, address, 4)
      }
    },
    () => dns.lookup(hostname, lookupOptions, callback),
  )
}

/**
 * HTTPS agent for the launcher's own requests to the intercepted hosts.
 *
 * Without it, while the Auto Responder is on the launcher would also be
 * sent to the local proxy, whose certificate Node does not trust, and every
 * MCP call (Auto-Kick polling, claims, ...) would fail.
 */
export const epicBypassAgent = new https.Agent({
  keepAlive: true,
  lookup: bypassLookup as unknown as https.AgentOptions['lookup'],
})

/**
 * Makes the bypass the default for every HTTPS request of the main process
 * (axios instances without their own agent, https.request, ...), so any
 * service pointing to an intercepted host (game, matchmaking, storefront,
 * storeaccess, ...) keeps working while the Auto Responder is on. Hosts
 * that are not intercepted behave exactly as before.
 */
export function installEpicBypassGlobally() {
  // Object.assign: `globalAgent` is typed as a module binding, but at
  // runtime it is a writable property read on every https.request
  Object.assign(https, { globalAgent: epicBypassAgent })
}
