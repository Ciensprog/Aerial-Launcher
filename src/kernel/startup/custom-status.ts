import type { AccountData } from '../../types/accounts'
import type {
  CustomStatusAccountState,
  CustomStatusBackend,
  CustomStatusFileEntry,
  CustomStatusFileRecord,
  CustomStatusOnlineType,
  CustomStatusPlatform,
  CustomStatusSnapshot,
  CustomStatusUpdatePatch,
} from '../../types/custom-status'

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import axios from 'axios'

import { AutomationStatusType } from '../../config/constants/automation'
import { fortniteEOSDeploymentId } from '../../config/fortnite/app'

import {
  deleteEpicPresence,
  setEpicPresence,
} from '../../services/endpoints/epic-party'
import { getAccessTokenUsingDeviceAuth } from '../../services/endpoints/oauth'

import { Authentication } from '../core/authentication'
import { AccountService } from '../core/automation/account-service'
import {
  EpicConnectClient,
  type EpicConnectSession,
} from '../core/epic-connect'
import { EpicParty } from '../core/epic-party'
import { Manifest } from '../core/manifest'
import { AccountsManager } from './accounts'
import { DataDirectory } from './data-directory'
import { MainWindow } from './windows/main'

const DEBUG_CUSTOM_STATUS_LOGS = false
const ENABLE_XMPP_BACKEND = false

type ActiveSession =
  | {
      backend: 'xmpp'
      runId: number
      accountId: string
      xmpp: AccountService
      publishTimer: NodeJS.Timeout | null
      refreshTimer: NodeJS.Timeout | null
    }
  | {
      backend: 'eos'
      runId: number
      accountId: string
      epicAccessToken: string
      productVersion: string
      epicConnect: EpicConnectSession
      publishTimer: NodeJS.Timeout | null
      refreshTimer: NodeJS.Timeout | null
    }

type PlatformPresenceConfig = {
  eosPlatform: string | null
  integratedPlatform: string | null
  onlinePlatformType: string | null
  xmppPlatform: string
}

const PLATFORM_PRESENCE_MAP: Record<
  CustomStatusPlatform,
  PlatformPresenceConfig
> = {
  NONE: {
    eosPlatform: null,
    integratedPlatform: null,
    onlinePlatformType: null,
    xmppPlatform: 'WIN',
  },
  WIN: {
    eosPlatform: 'WIN',
    integratedPlatform: 'EGS',
    onlinePlatformType: '100',
    xmppPlatform: 'WIN',
  },
  PSN: {
    eosPlatform: 'PSN',
    integratedPlatform: 'UNKNOWN',
    onlinePlatformType: '1000',
    xmppPlatform: 'PSN',
  },
  XBL: {
    eosPlatform: 'XBL',
    integratedPlatform: 'UNKNOWN',
    onlinePlatformType: '2000',
    xmppPlatform: 'XBL',
  },
  SWT: {
    eosPlatform: 'SWT',
    integratedPlatform: 'UNKNOWN',
    onlinePlatformType: '3000',
    xmppPlatform: 'SWT',
  },
  AND: {
    eosPlatform: 'AND',
    integratedPlatform: 'UNKNOWN',
    onlinePlatformType: '100',
    xmppPlatform: 'AND',
  },
}

const MAX_RETRIES = 3
const TOKEN_REFRESH_INTERVAL_MS = 45 * 60 * 1_000
const XMPP_CONNECT_TIMEOUT_MS = 15_000
const EOS_OVERWRITE_INTERVAL_MS = 30_000
const IDLE_KEEPALIVE_INTERVAL_MS = 4 * 60 * 1_000
const RECONNECT_DELAY_MS = 5_000

const VALID_PLATFORMS = Object.keys(
  PLATFORM_PRESENCE_MAP,
) as Array<CustomStatusPlatform>

function shortId(accountId: string): string {
  return accountId.length > 8 ? `${accountId.slice(0, 8)}...` : accountId
}

function sanitizeBackend(value: unknown): CustomStatusBackend {
  if (!ENABLE_XMPP_BACKEND) {
    return 'eos'
  }
  return value === 'xmpp' ? 'xmpp' : 'eos'
}

function sanitizeOnlineType(value: unknown): CustomStatusOnlineType {
  return value === 'away' ? 'away' : 'online'
}

function sanitizePlatform(value: unknown): CustomStatusPlatform {
  if (value === 'NONE') {
    return 'NONE'
  }
  if (value === 'PS5') {
    return 'PSN'
  }
  if (value === 'XSX') {
    return 'XBL'
  }
  if (value === 'IOS') {
    return 'AND'
  }
  if (value === 'MAC') {
    return 'WIN'
  }
  return VALID_PLATFORMS.includes(value as CustomStatusPlatform)
    ? (value as CustomStatusPlatform)
    : 'WIN'
}

function sanitizeAutoOverwrite(value: unknown): boolean {
  return typeof value === 'boolean' ? value : true
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractSafeError(error: any): {
  httpStatus: number | 'none'
  errorCode: string
  retryAfterMs: number | null
} {
  const httpStatus =
    typeof error?.response?.status === 'number'
      ? error.response.status
      : 'none'
  const rawCode =
    error?.response?.data?.errorCode ??
    error?.code ??
    error?.message ??
    'unknown'
  const errorCode = String(rawCode).slice(0, 80)

  const retryHeader = error?.response?.headers?.['retry-after']
  const retrySec = retryHeader ? Number(retryHeader) : Number.NaN
  const retryAfterMs =
    Number.isFinite(retrySec) && retrySec > 0 ? retrySec * 1_000 : null

  return { httpStatus, errorCode, retryAfterMs }
}

function logEvent(params: {
  runId: number
  accountId: string
  backend: CustomStatusBackend
  phase: 'connect' | 'publish' | 'disconnect' | 'refresh' | 'kill_sessions'
  result: 'ok' | 'error'
  httpStatus?: number | 'none'
  errorCode?: string
  latencyMs?: number
  desiredLength?: number
  futureDelay?: boolean
}) {
  if (!DEBUG_CUSTOM_STATUS_LOGS) {
    return
  }

  const parts = [
    `[CustomStatus]`,
    `run=${params.runId}`,
    `acc=${shortId(params.accountId)}`,
    `backend=${params.backend.toUpperCase()}`,
    `phase=${params.phase}`,
    `result=${params.result}`,
    `httpStatus=${params.httpStatus ?? 'none'}`,
    `errorCode=${params.errorCode ?? 'none'}`,
    `sessionKind=own`,
  ]
  if (typeof params.futureDelay === 'boolean') {
    parts.push(`futureDelay=${params.futureDelay}`)
  }
  if (typeof params.latencyMs === 'number') {
    parts.push(`latencyMs=${params.latencyMs}`)
  }
  if (typeof params.desiredLength === 'number') {
    parts.push(`desiredLength=${params.desiredLength}`)
  }
  console.log(parts.join(' '))
}

async function resolveProductVersion(): Promise<string> {
  try {
    const rawUa = await Manifest.getUserAgent()
    return rawUa.replace(/^Fortnite\//i, '')
  } catch {
    return ''
  }
}

function connectDedicatedXmpp({
  account,
  accessToken,
  platform,
  onUnexpectedClose,
}: {
  account: AccountData
  accessToken: string
  platform: CustomStatusPlatform
  onUnexpectedClose: () => void
}): Promise<AccountService> {
  const xmppPlatform = PLATFORM_PRESENCE_MAP[platform].xmppPlatform

  return new Promise<AccountService>((resolve, reject) => {
    let settled = false

    const svc = new AccountService({
      accessToken,
      account,
      platform: xmppPlatform,
      autoConnect: false,
      loadRosterOnBind: true,
    })

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        svc.destroy()
        reject(new Error('xmpp_session_timeout'))
      }
    }, XMPP_CONNECT_TIMEOUT_MS)

    svc.onceSessionStarted(() => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        resolve(svc)
      }
    })

    svc.onDisconnected(() => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        svc.destroy()
        reject(new Error('xmpp_disconnected_before_ready'))
      } else {
        onUnexpectedClose()
      }
    })

    svc.connect()
  })
}

export class CustomStatus {
  private static _initialized = false
  private static _loadingPromise: Promise<void> | null = null
  private static _saveQueue: Promise<void> = Promise.resolve()
  private static _runSeq = 0
  private static _generations = new Map<string, number>()
  private static _accounts = new Map<string, CustomStatusAccountState>()
  private static _sessions = new Map<string, ActiveSession>()
  private static _retryCounters = new Map<string, number>()
  private static _reconnectTimers = new Map<string, NodeJS.Timeout>()

  private static get filePath() {
    return path.join(
      DataDirectory.getDataDirectoryPath(),
      'custom-status.json',
    )
  }

  static getSnapshot(): CustomStatusSnapshot {
    const accounts: Record<string, CustomStatusAccountState> = {}
    for (const [accountId, state] of CustomStatus._accounts.entries()) {
      accounts[accountId] = { ...state }
    }
    return { accounts }
  }

  private static broadcast() {
    if (MainWindow.instance && !MainWindow.instance.isDestroyed()) {
      MainWindow.instance.webContents.send(
        'custom-status:updated',
        CustomStatus.getSnapshot(),
      )
    }
  }

  private static nextGeneration(accountId: string): number {
    const runId = ++CustomStatus._runSeq
    CustomStatus._generations.set(accountId, runId)
    return runId
  }

  private static isCurrentGeneration(
    accountId: string,
    runId: number,
  ): boolean {
    return (
      CustomStatus._accounts.has(accountId) &&
      CustomStatus._generations.get(accountId) === runId
    )
  }

  private static async readFileRecord(): Promise<CustomStatusFileRecord> {
    try {
      const raw = await readFile(CustomStatus.filePath, { encoding: 'utf8' })
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object') {
        return {}
      }

      const cleaned: CustomStatusFileRecord = {}
      for (const [accountId, entry] of Object.entries(parsed)) {
        if (!entry || typeof entry !== 'object') {
          continue
        }
        const record = entry as Partial<CustomStatusFileEntry>
        cleaned[accountId] = {
          accountId,
          statusText:
            typeof record.statusText === 'string' ? record.statusText : '',
          onlineType: sanitizeOnlineType(record.onlineType),
          platform: sanitizePlatform(record.platform),
          autoOverwrite: sanitizeAutoOverwrite(record.autoOverwrite),
          backend: sanitizeBackend(record.backend),
        }
      }
      return cleaned
    } catch {
      return {}
    }
  }

  private static saveFileRecord(): Promise<void> {
    CustomStatus._saveQueue = CustomStatus._saveQueue
      .catch(() => {})
      .then(async () => {
        const record: CustomStatusFileRecord = {}
        for (const [accountId, state] of CustomStatus._accounts.entries()) {
          record[accountId] = {
            accountId,
            statusText: state.statusText,
            onlineType: state.onlineType,
            platform: state.platform,
            autoOverwrite: state.autoOverwrite,
            backend: state.backend,
          }
        }

        try {
          await writeFile(
            CustomStatus.filePath,
            JSON.stringify(record, null, 2),
            { encoding: 'utf8' },
          )
        } catch (error) {
          if (DEBUG_CUSTOM_STATUS_LOGS) {
            console.error(
              '[CustomStatus] Failed to save custom-status.json:',
              extractSafeError(error).errorCode,
            )
          }
        }
      })

    return CustomStatus._saveQueue
  }

  static async ensureLoaded(): Promise<CustomStatusSnapshot> {
    if (CustomStatus._initialized) {
      return CustomStatus.getSnapshot()
    }

    if (AccountsManager.getAccounts().size === 0) {
      return CustomStatus.getSnapshot()
    }

    if (!CustomStatus._loadingPromise) {
      CustomStatus._loadingPromise = (async () => {
        const saved = await CustomStatus.readFileRecord()
        const registeredAccounts = AccountsManager.getAccounts()

        for (const entry of Object.values(saved)) {
          if (!registeredAccounts.has(entry.accountId)) {
            continue
          }

          CustomStatus._accounts.set(entry.accountId, {
            ...entry,
            status: AutomationStatusType.LOADING,
            lastError: null,
          })
          void CustomStatus.connectAccount(entry.accountId)
        }

        CustomStatus._initialized = true
        CustomStatus.broadcast()
      })().finally(() => {
        CustomStatus._loadingPromise = null
      })
    }

    await CustomStatus._loadingPromise
    return CustomStatus.getSnapshot()
  }

  static async addAccount(
    accountId: string,
    statusText = '',
    onlineType: CustomStatusOnlineType = 'online',
    platform: CustomStatusPlatform = 'WIN',
    autoOverwrite = true,
    backend: CustomStatusBackend = 'eos',
  ): Promise<CustomStatusSnapshot> {
    await CustomStatus.ensureLoaded()

    if (!AccountsManager.getAccountById(accountId)) {
      return CustomStatus.getSnapshot()
    }

    CustomStatus.clearReconnectTimer(accountId)
    CustomStatus._retryCounters.delete(accountId)
    CustomStatus._accounts.set(accountId, {
      accountId,
      statusText: statusText.trim(),
      onlineType: sanitizeOnlineType(onlineType),
      platform: sanitizePlatform(platform),
      autoOverwrite: sanitizeAutoOverwrite(autoOverwrite),
      backend: sanitizeBackend(backend),
      status: AutomationStatusType.LOADING,
      lastError: null,
    })

    await CustomStatus.saveFileRecord()
    CustomStatus.broadcast()

    void CustomStatus.connectAccount(accountId)

    return CustomStatus.getSnapshot()
  }

  static async removeAccount(
    accountId: string,
  ): Promise<CustomStatusSnapshot> {
    CustomStatus.nextGeneration(accountId)
    CustomStatus.clearReconnectTimer(accountId)
    CustomStatus._retryCounters.delete(accountId)
    CustomStatus._accounts.delete(accountId)

    await CustomStatus.disconnectSession(accountId)
    await CustomStatus.saveFileRecord()
    CustomStatus.broadcast()

    return CustomStatus.getSnapshot()
  }

  static async removeAll(): Promise<CustomStatusSnapshot> {
    const ids = [...CustomStatus._accounts.keys()]
    for (const accountId of ids) {
      CustomStatus.nextGeneration(accountId)
      CustomStatus.clearReconnectTimer(accountId)
      CustomStatus._retryCounters.delete(accountId)
      CustomStatus._accounts.delete(accountId)
    }

    await Promise.allSettled(
      ids.map((accountId) => CustomStatus.disconnectSession(accountId)),
    )
    await CustomStatus.saveFileRecord()
    CustomStatus.broadcast()

    return CustomStatus.getSnapshot()
  }

  static async reloadAccounts(
    accountIds: Array<string>,
  ): Promise<CustomStatusSnapshot> {
    for (const accountId of accountIds) {
      const current = CustomStatus._accounts.get(accountId)
      if (!current) {
        continue
      }

      CustomStatus.nextGeneration(accountId)
      CustomStatus.clearReconnectTimer(accountId)
      CustomStatus._retryCounters.delete(accountId)
      current.status = AutomationStatusType.LOADING
      current.lastError = null
      CustomStatus.broadcast()

      await CustomStatus.disconnectSession(accountId)
      if (CustomStatus._accounts.has(accountId)) {
        void CustomStatus.connectAccount(accountId, true)
      }
    }

    return CustomStatus.getSnapshot()
  }

  static async killOtherSessions(
    accountId: string,
  ): Promise<CustomStatusSnapshot> {
    const current = CustomStatus._accounts.get(accountId)
    const account = AccountsManager.getAccountById(accountId)
    if (!current || !account) {
      return CustomStatus.getSnapshot()
    }

    const runId = CustomStatus.nextGeneration(accountId)
    const startedAt = Date.now()

    CustomStatus.clearReconnectTimer(accountId)
    CustomStatus._retryCounters.delete(accountId)
    current.status = AutomationStatusType.LOADING
    current.lastError = null
    CustomStatus.broadcast()

    await CustomStatus.disconnectSession(accountId)

    try {
      const legacyToken = await Authentication.verifyAccessToken(account)
      if (!legacyToken) {
        throw new Error('access_token_verification_failed')
      }

      if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
        return CustomStatus.getSnapshot()
      }

      const res = await axios.delete(
        'https://account-public-service-prod.ol.epicgames.com/account/api/oauth/sessions/kill',
        {
          params: {
            killType: 'OTHERS_ACCOUNT_CLIENT_SERVICE',
          },
          headers: {
            Authorization: `Bearer ${legacyToken}`,
          },
          timeout: 10_000,
        },
      )

      logEvent({
        runId,
        accountId,
        backend: current.backend,
        phase: 'kill_sessions',
        result: 'ok',
        httpStatus: res.status,
        latencyMs: Date.now() - startedAt,
      })

      // Wait briefly so Epic presence nodes clear the terminated sessions
      await new Promise((resolve) => setTimeout(resolve, 1_500))

      if (CustomStatus.isCurrentGeneration(accountId, runId)) {
        void CustomStatus.connectAccount(accountId, true)
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      const { httpStatus, errorCode } = extractSafeError(error)

      logEvent({
        runId,
        accountId,
        backend: current.backend,
        phase: 'kill_sessions',
        result: 'error',
        httpStatus,
        errorCode,
        latencyMs: Date.now() - startedAt,
      })

      if (CustomStatus.isCurrentGeneration(accountId, runId)) {
        const latest = CustomStatus._accounts.get(accountId)
        if (latest) {
          latest.status = AutomationStatusType.ERROR
          latest.lastError = errorCode
          CustomStatus.broadcast()
        }
      }
    }

    return CustomStatus.getSnapshot()
  }

  static async updateConfig(
    accountId: string,
    patch: CustomStatusUpdatePatch,
  ): Promise<CustomStatusSnapshot> {
    const current = CustomStatus._accounts.get(accountId)
    if (!current) {
      return CustomStatus.getSnapshot()
    }

    const previousPlatform = current.platform
    const previousBackend = current.backend
    const previousAutoOverwrite = current.autoOverwrite

    if (typeof patch.statusText === 'string') {
      current.statusText = patch.statusText.replace(/\s+/g, ' ').trim()
    }

    if (patch.onlineType) {
      current.onlineType = sanitizeOnlineType(patch.onlineType)
    }

    if (patch.platform) {
      current.platform = sanitizePlatform(patch.platform)
    }

    if (typeof patch.autoOverwrite === 'boolean') {
      current.autoOverwrite = patch.autoOverwrite
    }

    if (patch.backend) {
      current.backend = sanitizeBackend(patch.backend)
    }

    await CustomStatus.saveFileRecord()
    CustomStatus.broadcast()

    const disabledXmppFutureDelay =
      current.backend === 'xmpp' &&
      previousAutoOverwrite &&
      !current.autoOverwrite

    if (
      current.platform !== previousPlatform ||
      current.backend !== previousBackend ||
      disabledXmppFutureDelay
    ) {
      return CustomStatus.reloadAccounts([accountId])
    }

    const session = CustomStatus._sessions.get(accountId)
    if (session && current.status === AutomationStatusType.LISTENING) {
      if (current.autoOverwrite !== previousAutoOverwrite) {
        CustomStatus.configurePublishTimer(session, current)
      }

      if (
        typeof patch.statusText === 'string' ||
        patch.onlineType !== undefined ||
        (current.autoOverwrite && !previousAutoOverwrite)
      ) {
        await CustomStatus.safePublish(session, current)
      }
    }

    return CustomStatus.getSnapshot()
  }

  static async stopAll() {
    const ids = new Set<string>([
      ...CustomStatus._accounts.keys(),
      ...CustomStatus._sessions.keys(),
      ...CustomStatus._reconnectTimers.keys(),
    ])
    for (const accountId of ids) {
      CustomStatus.nextGeneration(accountId)
      CustomStatus.clearReconnectTimer(accountId)
    }
    await Promise.allSettled(
      [...ids].map((accountId) => CustomStatus.disconnectSession(accountId)),
    )
  }

  private static clearReconnectTimer(accountId: string) {
    const timer = CustomStatus._reconnectTimers.get(accountId)
    if (timer) {
      clearTimeout(timer)
      CustomStatus._reconnectTimers.delete(accountId)
    }
  }

  private static configurePublishTimer(
    session: ActiveSession,
    state: CustomStatusAccountState,
  ) {
    if (session.publishTimer) {
      clearInterval(session.publishTimer)
      session.publishTimer = null
    }

    // XMPP relies on Stanza's 30s transport keepalive rather than re-publishing every 15s
    if (session.backend === 'xmpp') {
      return
    }

    const intervalMs = state.autoOverwrite
      ? EOS_OVERWRITE_INTERVAL_MS
      : IDLE_KEEPALIVE_INTERVAL_MS

    session.publishTimer = setInterval(() => {
      const active = CustomStatus._sessions.get(session.accountId)
      const latest = CustomStatus._accounts.get(session.accountId)
      if (!active || active.runId !== session.runId || !latest) {
        return
      }
      void CustomStatus.safePublish(active, latest)
    }, intervalMs)
  }

  private static async cleanupSession(session: ActiveSession) {
    if (session.publishTimer) {
      clearInterval(session.publishTimer)
      session.publishTimer = null
    }

    if (session.refreshTimer) {
      clearInterval(session.refreshTimer)
      session.refreshTimer = null
    }

    if (session.backend === 'xmpp') {
      try {
        session.xmpp.resetMinimalPresence()
      } catch {
        // Ignore reset error on closing socket
      }
      session.xmpp.destroy()
      logEvent({
        runId: session.runId,
        accountId: session.accountId,
        backend: 'xmpp',
        phase: 'disconnect',
        result: 'ok',
      })
      return
    }

    await deleteEpicPresence({
      epicAccessToken: session.epicAccessToken,
      basePrefix: '/epic/presence',
      namespace: fortniteEOSDeploymentId,
      accountId: session.accountId,
      connectionId: session.epicConnect.sessionId,
    }).catch(() => {})

    session.epicConnect.close()
    logEvent({
      runId: session.runId,
      accountId: session.accountId,
      backend: 'eos',
      phase: 'disconnect',
      result: 'ok',
    })
  }

  private static async disconnectSession(
    accountId: string,
    expectedRunId?: number,
  ) {
    const session = CustomStatus._sessions.get(accountId)
    if (!session) {
      return
    }
    if (expectedRunId !== undefined && session.runId !== expectedRunId) {
      return
    }
    CustomStatus._sessions.delete(accountId)
    await CustomStatus.cleanupSession(session)
  }

  private static async safePublish(
    session: ActiveSession,
    state: CustomStatusAccountState,
  ): Promise<'published' | 'skipped_empty' | 'error'> {
    const startedAt = Date.now()
    const statusText = state.statusText.trim()

    try {
      if (session.backend === 'xmpp') {
        if (!statusText) {
          logEvent({
            runId: session.runId,
            accountId: state.accountId,
            backend: 'xmpp',
            phase: 'publish',
            result: 'ok',
            errorCode: 'skipped_empty_text',
            desiredLength: 0,
          })
          return 'skipped_empty'
        }
        session.xmpp.sendMinimalPresence(
          statusText,
          state.onlineType,
          state.autoOverwrite,
        )
      } else {
        const platformCfg = PLATFORM_PRESENCE_MAP[state.platform]
        const props: Record<string, string> = {
          EOS_ProductName: 'Fortnite',
          EOS_Session: '{"version":3}',
          EOS_Lobby: '{"version":3}',
        }

        if (platformCfg.eosPlatform) {
          props.EOS_Platform = platformCfg.eosPlatform
        }
        if (platformCfg.integratedPlatform) {
          props.EOS_IntegratedPlatform = platformCfg.integratedPlatform
        }
        if (platformCfg.onlinePlatformType) {
          props.EOS_OnlinePlatformType = platformCfg.onlinePlatformType
        }
        if (session.productVersion) {
          props.EOS_ProductVersion = session.productVersion
        }

        const res = await setEpicPresence({
          epicAccessToken: session.epicAccessToken,
          basePrefix: '/epic/presence',
          namespace: fortniteEOSDeploymentId,
          accountId: state.accountId,
          connectionId: session.epicConnect.sessionId,
          body: {
            status: state.onlineType,
            activity: {
              value: statusText,
            },
            props,
            conn: {
              id: session.epicConnect.deployConnectionId,
              props: {},
            },
          },
        })

        if (DEBUG_CUSTOM_STATUS_LOGS) {
          console.log(
            `[CustomStatus][PATCH RES] acc=${shortId(state.accountId)} data=${JSON.stringify(res.data)}`,
          )
        }
      }

      if (state.lastError) {
        state.lastError = null
        CustomStatus.broadcast()
      }

      return 'published'
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      const { httpStatus, errorCode, retryAfterMs } = extractSafeError(error)

      logEvent({
        runId: session.runId,
        accountId: state.accountId,
        backend: session.backend,
        phase: 'publish',
        result: 'error',
        httpStatus,
        errorCode,
        latencyMs: Date.now() - startedAt,
        desiredLength: statusText.length,
      })

      if (!CustomStatus.isCurrentGeneration(state.accountId, session.runId)) {
        return 'error'
      }

      // On 429 rate-limit, stop spamming and wait Retry-After before retrying
      if (httpStatus === 429) {
        state.lastError = `Rate limited (${errorCode})`
        CustomStatus.broadcast()
        CustomStatus.handleUnexpectedDisconnect(
          state.accountId,
          session.runId,
          retryAfterMs ?? 60_000,
        )
        return 'error'
      }

      // Reconnect cleanly on auth/session expiry
      if (httpStatus === 401 || httpStatus === 404) {
        CustomStatus.handleUnexpectedDisconnect(state.accountId, session.runId)
        return 'error'
      }

      state.lastError = errorCode
      CustomStatus.broadcast()
      return 'error'
    }
  }

  private static async connectAccount(
    accountId: string,
    forceRefreshToken = false,
  ) {
    const state = CustomStatus._accounts.get(accountId)
    const account = AccountsManager.getAccountById(accountId)
    if (!state || !account) {
      return
    }

    const runId = CustomStatus.nextGeneration(accountId)
    const backend = state.backend
    const startedAt = Date.now()

    state.status = AutomationStatusType.LOADING
    state.lastError = null
    CustomStatus.broadcast()

    let createdXmpp: AccountService | null = null
    let createdEpicConnect: EpicConnectSession | null = null

    try {
      let session: ActiveSession

      if (backend === 'xmpp') {
        const eg1Response = await getAccessTokenUsingDeviceAuth({
          accountId: account.accountId,
          deviceId: account.deviceId,
          secret: account.secret,
          token_type: 'eg1',
        })

        const xmppToken = eg1Response.data?.access_token
        const tokenMeta = eg1Response.data as {
          client_id?: string
          token_type?: string
        }

        if (DEBUG_CUSTOM_STATUS_LOGS) {
          console.log(
            `[CustomStatus] XMPP token meta acc=${shortId(accountId)} clientId=${tokenMeta?.client_id ?? 'unknown'} isEg1=${typeof xmppToken === 'string' && xmppToken.startsWith('eg1~')}`,
          )
        }

        if (!xmppToken) {
          throw new Error('xmpp_eg1_token_failed')
        }

        if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
          return
        }

        createdXmpp = await connectDedicatedXmpp({
          account,
          accessToken: xmppToken,
          platform: state.platform,
          onUnexpectedClose: () => {
            CustomStatus.handleUnexpectedDisconnect(accountId, runId)
          },
        })

        if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
          createdXmpp.destroy()
          return
        }

        session = {
          backend: 'xmpp',
          runId,
          accountId,
          xmpp: createdXmpp,
          publishTimer: null,
          refreshTimer: null,
        }
      } else {
        const legacyToken = await Authentication.verifyAccessToken(account)
        if (!legacyToken) {
          throw new Error('access_token_verification_failed')
        }

        if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
          return
        }

        const [productVersion, epicSession] = await Promise.all([
          resolveProductVersion(),
          EpicParty.getSession(account, legacyToken, forceRefreshToken),
        ])

        if (!epicSession) {
          throw new Error('eos_session_token_failed')
        }

        if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
          return
        }

        createdEpicConnect = await EpicConnectClient.connect({
          accountId,
          epicAccessToken: epicSession.epicAccessToken,
          onMessage: (frame) => {
            if (DEBUG_CUSTOM_STATUS_LOGS && frame.body.includes(accountId)) {
              console.log(
                `[CustomStatus][STOMP IN] acc=${shortId(accountId)} dest=${frame.headers.destination ?? 'none'} body=${frame.body}`,
              )
            }
          },
          onClose: () => {
            CustomStatus.handleUnexpectedDisconnect(accountId, runId)
          },
        })

        if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
          createdEpicConnect.close()
          return
        }

        session = {
          backend: 'eos',
          runId,
          accountId,
          epicAccessToken: epicSession.epicAccessToken,
          productVersion,
          epicConnect: createdEpicConnect,
          publishTimer: null,
          refreshTimer: null,
        }
      }

      CustomStatus._sessions.set(accountId, session)

      const publishResult = await CustomStatus.safePublish(session, state)
      if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
        if (CustomStatus._sessions.get(accountId)?.runId === runId) {
          CustomStatus._sessions.delete(accountId)
        }
        await CustomStatus.cleanupSession(session)
        return
      }

      if (publishResult === 'error') {
        return
      }

      CustomStatus.configurePublishTimer(session, state)

      session.refreshTimer = setInterval(() => {
        if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
          return
        }
        logEvent({
          runId,
          accountId,
          backend,
          phase: 'refresh',
          result: 'ok',
        })
        void CustomStatus.reloadAccounts([accountId])
      }, TOKEN_REFRESH_INTERVAL_MS)

      CustomStatus._retryCounters.delete(accountId)

      state.status = AutomationStatusType.LISTENING
      state.lastError = null
      CustomStatus.broadcast()

      logEvent({
        runId,
        accountId,
        backend,
        phase: 'connect',
        result: 'ok',
        httpStatus: backend === 'eos' ? 200 : 'none',
        latencyMs: Date.now() - startedAt,
        desiredLength: state.statusText.trim().length,
        futureDelay: backend === 'xmpp' ? state.autoOverwrite : undefined,
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      createdXmpp?.destroy()
      createdEpicConnect?.close()

      const { httpStatus, errorCode } = extractSafeError(error)

      logEvent({
        runId,
        accountId,
        backend,
        phase: 'connect',
        result: 'error',
        httpStatus,
        errorCode,
        latencyMs: Date.now() - startedAt,
      })

      if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
        return
      }

      const latest = CustomStatus._accounts.get(accountId)
      if (!latest) {
        return
      }

      latest.status = AutomationStatusType.ERROR
      latest.lastError = errorCode
      CustomStatus.broadcast()
    }
  }

  private static handleUnexpectedDisconnect(
    accountId: string,
    runId: number,
    delayMs = RECONNECT_DELAY_MS,
  ) {
    if (!CustomStatus.isCurrentGeneration(accountId, runId)) {
      return
    }

    const state = CustomStatus._accounts.get(accountId)
    if (!state) {
      return
    }

    void CustomStatus.disconnectSession(accountId, runId)
    state.status = AutomationStatusType.DISCONNECTED
    CustomStatus.broadcast()

    const retries = CustomStatus._retryCounters.get(accountId) ?? 0
    if (retries >= MAX_RETRIES) {
      CustomStatus._retryCounters.delete(accountId)
      return
    }

    CustomStatus._retryCounters.set(accountId, retries + 1)
    CustomStatus.clearReconnectTimer(accountId)

    const timer = setTimeout(() => {
      CustomStatus._reconnectTimers.delete(accountId)
      if (CustomStatus.isCurrentGeneration(accountId, runId)) {
        void CustomStatus.connectAccount(accountId, true)
      }
    }, delayMs)

    CustomStatus._reconnectTimers.set(accountId, timer)
  }
}