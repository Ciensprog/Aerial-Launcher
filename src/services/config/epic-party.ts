import axios from 'axios'

import { Manifest } from '../../kernel/core/manifest'

const DEBUG_EPIC_PARTY_LOGS = true

/**
 * Epic Account Services / Epic Party v2
 */

export const epicPartyService = axios.create({
  timeout: 30_000,
  baseURL: 'https://api.epicgames.dev',
})

epicPartyService.interceptors.request.use(async (config) => {
  const userAgent = await Manifest.getUserAgent()

  config.headers.setUserAgent(userAgent)

  return config
})

epicPartyService.interceptors.response.use(
  (response) => {
    if (DEBUG_EPIC_PARTY_LOGS) {
      const method = response.config?.method?.toUpperCase() ?? '?'
      const url = response.config?.url ?? '?'
      console.log(`[EpicParty OK] ${method} ${url} -> ${response.status}`)
    }

    return response
  },
  (error) => {
    const method = error?.config?.method?.toUpperCase() ?? '?'
    const url = error?.config?.url ?? '?'
    const status = error?.response?.status ?? 'NO_RESPONSE'
    const data = error?.response?.data ?? error?.message

    console.error(
      `[EpicParty ERR] ${method} ${url} -> ${status} |`,
      typeof data === 'object' ? JSON.stringify(data) : data,
    )

    return Promise.reject(error)
  },
)