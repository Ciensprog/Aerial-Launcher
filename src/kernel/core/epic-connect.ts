import NodeCrypto from 'node:crypto'
import axios from 'axios'
import { WebSocket } from 'ws'

import { fortniteEOSDeploymentId } from '../../config/fortnite/app'
import { Manifest } from './manifest'

export type StompFrame = {
  command: string
  headers: Record<string, string>
  body: string
}

export type EpicConnectSession = {
  sessionId: string
  privateConnectionId: string
  deployConnectionId: string
  close: () => void
}

const DEFAULT_EPIC_CONNECT_URL = 'wss://connect.epicgames.dev'
const DEBUG_EPIC_CONNECT_LOGS = false
let cachedEpicConnectUrl: string | null = null

function findWssConnectUrl(node: unknown): string | null {
  if (typeof node === 'string') {
    if (
      node.startsWith('wss://') &&
      node.toLowerCase().includes('connect.epicgames')
    ) {
      return node
    }
    return null
  }

  if (node && typeof node === 'object') {
    for (const value of Object.values(node as Record<string, unknown>)) {
      const found = findWssConnectUrl(value)
      if (found) {
        return found
      }
    }
  }

  return null
}

async function resolveEpicConnectUrl(): Promise<string> {
  if (cachedEpicConnectUrl) {
    return cachedEpicConnectUrl
  }

  try {
    const res = await axios.get(
      'https://api.epicgames.dev/sdk/v1/default?platformId=WIN',
      { timeout: 10_000 },
    )
    const directUrl = res.data?.client?.['Messaging.EpicConnect']?.Url
    const discovered =
      typeof directUrl === 'string' && directUrl.startsWith('wss://')
        ? directUrl
        : findWssConnectUrl(res.data)

    cachedEpicConnectUrl = discovered ?? DEFAULT_EPIC_CONNECT_URL
  if (DEBUG_EPIC_CONNECT_LOGS) {
    console.log(
      `[EpicConnect] Resolved URL: ${cachedEpicConnectUrl} (${discovered ? 'sdk' : 'fallback'})`,
    )}
    return cachedEpicConnectUrl
  } catch {
    return DEFAULT_EPIC_CONNECT_URL
  }
}

function buildStompFrame(
  command: string,
  headers: Record<string, string>,
  body = '',
) {
  const headerLines = Object.entries(headers)
    .map(([key, value]) => `${key}:${value}`)
    .join('\n')

  return `${command}\n${headerLines}\n\n${body}\0`
}

function parseStompFrames(raw: string): StompFrame[] {
  const frames: StompFrame[] = []
  const chunks = raw.split('\0')

  for (const chunk of chunks) {
    const normalized = chunk.replace(/\r\n/g, '\n').replace(/^\n+/, '')
    if (!normalized.trim()) {
      continue
    }

    const separatorIdx = normalized.indexOf('\n\n')
    const headerPart =
      separatorIdx >= 0 ? normalized.slice(0, separatorIdx) : normalized
    const body = separatorIdx >= 0 ? normalized.slice(separatorIdx + 2) : ''

    const lines = headerPart.split('\n')
    const command = lines[0]?.trim()
    if (!command) {
      continue
    }

    const headers: Record<string, string> = {}
    for (let i = 1; i < lines.length; i += 1) {
      const colonIdx = lines[i].indexOf(':')
      if (colonIdx > 0) {
        const key = lines[i].slice(0, colonIdx).trim()
        const value = lines[i].slice(colonIdx + 1).trim()
        headers[key] = value
      }
    }

    frames.push({ command, headers, body })
  }

  return frames
}

export class EpicConnectClient {
  static async connect({
    accountId,
    epicAccessToken,
    timeoutMs = 10_000,
    onMessage,
    onClose,
  }: {
    accountId: string
    epicAccessToken: string
    timeoutMs?: number
    onMessage?: (frame: StompFrame) => void
    onClose?: (code: number, reason: string) => void
  }): Promise<EpicConnectSession> {
    const url = await resolveEpicConnectUrl()
    const parsedHost = new URL(url).host
    const userAgent = await Manifest.getUserAgent()
    const deviceId = NodeCrypto.randomUUID().replace(/-/g, '')
    const correlationId = `EOS-${NodeCrypto.randomBytes(16).toString('base64url')}`
    const subNumber = NodeCrypto.randomInt(1_000_000_000, 4_294_967_295)

    const privateSubId = `sub-eas-private-${subNumber}`
    const deploySubId = `sub-eas-${subNumber}`

    return new Promise<EpicConnectSession>((resolve, reject) => {
      let settled = false
      let closedByClient = false
      let stompSessionId: string | null = null
      let heartbeatTimer: NodeJS.Timeout | null = null
      const connectedSubs = new Set<string>()

      const ws = new WebSocket(url, {
        headers: {
          Authorization: `Bearer ${epicAccessToken}`,
          'Epic-Connect-Protocol': 'stomp',
          'Epic-Connect-Device-Id': deviceId,
          'X-Epic-CorrelationId': correlationId,
          'User-Agent': userAgent,
        },
      })

      const cleanupTimer = setTimeout(() => {
        if (!settled) {
          settled = true
          closeSocket()
          reject(new Error('EpicConnect STOMP connection timed out'))
        }
      }, timeoutMs)

      const closeSocket = () => {
        closedByClient = true
        clearTimeout(cleanupTimer)
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer)
          heartbeatTimer = null
        }
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(buildStompFrame('DISCONNECT', {}))
          }
          ws.close()
        } catch {
          // ignore close errors
        }
      }

      const fail = (err: Error) => {
        if (!settled) {
          settled = true
          closeSocket()
          reject(err)
        }
      }

      ws.on('unexpected-response', (_req, res) => {
        let body = ''
        res.on('data', (chunk) => {
          body += chunk.toString('utf8')
        })
        res.on('end', () => {
          console.error(
            `[EpicConnect] Handshake rejected -> HTTP ${res.statusCode} | headers=${JSON.stringify(res.headers)} | body=${body}`,
          )
          fail(
            new Error(
              `EpicConnect HTTP ${res.statusCode}: ${body || 'no body'}`,
            ),
          )
        })
      })

      ws.on('open', () => {
    if (DEBUG_EPIC_CONNECT_LOGS) {
        console.log('[EpicConnect] WebSocket open, sending STOMP CONNECT...')}
        ws.send(
          buildStompFrame('CONNECT', {
            'accept-version': '1.0,1.1,1.2',
            host: parsedHost,
            'heart-beat': '30000,0',
          }),
        )
      })

      ws.on('message', (data) => {
        const text = typeof data === 'string' ? data : data.toString('utf8')
        const frames = parseStompFrames(text)

        for (const frame of frames) {
          if (frame.command === 'CONNECTED') {
            stompSessionId =
              frame.headers.session ?? frame.headers['session-id'] ?? null
      if (DEBUG_EPIC_CONNECT_LOGS) {
            console.log(
              `[EpicConnect] STOMP CONNECTED | session=${stompSessionId ?? 'NONE'}`,
            )}

            heartbeatTimer = setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send('\n')
              }
            }, 25_000)

            ws.send(
              buildStompFrame('SUBSCRIBE', {
                id: privateSubId,
                destination: `epicAccountId/${accountId}`,
                passcode: epicAccessToken,
                receipt: 'rcpt-private',
              }),
            )
            ws.send(
              buildStompFrame('SUBSCRIBE', {
                id: deploySubId,
                destination: `deploymentId/${fortniteEOSDeploymentId}/epicAccountId/${accountId}`,
                passcode: epicAccessToken,
                receipt: 'rcpt-deploy',
              }),
            )
          } else if (frame.command === 'ERROR') {
            console.error(
              `[EpicConnect] STOMP ERROR | headers=${JSON.stringify(frame.headers)} | body=${frame.body}`,
            )
            fail(
              new Error(
                `EpicConnect STOMP ERROR: ${frame.headers.message ?? frame.body ?? 'unknown'}`,
              ),
            )
          } else if (frame.command === 'MESSAGE') {
            if (frame.body.includes('"core.connect.v1.connected"')) {
              const sub = frame.headers.subscription ?? ''
        if (DEBUG_EPIC_CONNECT_LOGS) {
              console.log(
                `[EpicConnect] Sub connected | sub=${sub} | body=${frame.body}`,
              )}
              connectedSubs.add(sub)

              if (
                !settled &&
                stompSessionId &&
                connectedSubs.has(privateSubId) &&
                connectedSubs.has(deploySubId)
              ) {
                settled = true
                clearTimeout(cleanupTimer)
                resolve({
                  sessionId: stompSessionId,
                  privateConnectionId: `${stompSessionId}#${privateSubId}`,
                  deployConnectionId: `${stompSessionId}#${deploySubId}`,
                  close: closeSocket,
                })
              }
            } else if (settled) {
              onMessage?.(frame)
            }
          }
        }
      })

      ws.on('error', (err) => {
        console.error('[EpicConnect] WebSocket error:', err.message)
        fail(err)
      })

      ws.on('close', (code, reason) => {
        const reasonText = reason?.toString('utf8') ?? ''
    if (DEBUG_EPIC_CONNECT_LOGS) {
        console.log(
          `[EpicConnect] WebSocket closed (${code}${reasonText ? `: ${reasonText}` : ''})`,
        )}

        if (!settled) {
          fail(new Error(`EpicConnect closed before ready (${code})`))
        } else if (!closedByClient) {
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer)
            heartbeatTimer = null
          }
          onClose?.(code, reasonText)
        }
      })
    })
  }
}