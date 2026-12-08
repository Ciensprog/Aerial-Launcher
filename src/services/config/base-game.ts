import axios from 'axios'

import { Manifest } from '../../kernel/core/manifest'
import { epicBypassAgent } from './epic-bypass-agent'

/**
 * Base Game Service
 */

export const baseGameService = axios.create({
  // Without a timeout a hung request blocks bulk operations forever
  timeout: 30_000,
  // Reach the real Epic servers even while the Auto Responder redirects
  // this host to the local proxy (see epic-bypass-agent.ts)
  httpsAgent: epicBypassAgent,
  baseURL:
    'https://fngw-mcp-gc-livefn.ol.epicgames.com/fortnite/api/game/v2',
})

baseGameService.interceptors.request.use(async (config) => {
  const userAgent = await Manifest.getUserAgent()

  config.headers.setUserAgent(userAgent)

  return config
})
