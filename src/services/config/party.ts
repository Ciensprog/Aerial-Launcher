import axios from 'axios'

import { Manifest } from '../../kernel/core/manifest'

/**
 * Party Service
 */

export const partyService = axios.create({
  // Without a timeout a hung request blocks bulk operations forever
  timeout: 30_000,
  baseURL:
    'https://party-service-prod.ol.epicgames.com/party/api/v1/Fortnite',
})

partyService.interceptors.request.use(async (config) => {
  const userAgent = await Manifest.getUserAgent()

  config.headers.setUserAgent(userAgent)

  return config
})

partyService.interceptors.response.use(
  (response) => response,
  (error) => {
    const method = error?.config?.method?.toUpperCase() ?? '?'
    const url = error?.config?.url ?? '?'
    const ua = error?.config?.headers?.['User-Agent'] ?? '(empty)'
    const status = error?.response?.status ?? 'NO_RESPONSE'
    const data = error?.response?.data ?? error?.message

    console.error(
      `[PartyService] ${method} ${url} -> ${status} | UA=${ua} |`,
      typeof data === 'object' ? JSON.stringify(data) : data,
    )

    return Promise.reject(error)
  },
)