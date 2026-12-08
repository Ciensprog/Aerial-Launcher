import type { AccountData } from '../../types/accounts'
import type { PartyData } from '../../types/services/party'

import { AccountService } from '../core/automation/account-service'
import { Authentication } from '../core/authentication'
import {
  EpicParty,
  rememberBuildId,
  resolveBuildId,
  type HelperLobbySession,
} from '../core/epic-party'
import { ForceJoin } from '../core/force-join'
import { Manifest } from '../core/manifest'
import { AccountsManager } from './accounts'
import { SettingsManager } from './settings'

import { kick as kickLegacyPartyMember } from '../../services/endpoints/party'
import {
  inviteEpicPartyMember,
  queryEpicPartyUserInfo,
  removeEpicPartyMember,
  sendEpicPartyInvite,
} from '../../services/endpoints/epic-party'

/**
 * Persistent helper account used to pull a solo player out of a finished
 * mission.
 *
 * Previously the helper was built from scratch on every solo kick (XMPP +
 * EOS STOMP + presence + Party v2 + lobby meta), which took several seconds.
 * Now the session is opened as soon as the launcher loads its accounts and
 * kept alive: health checks every minute, automatic rebuild when the EOS
 * socket drops, and a proactive rebuild before the EOS token expires.
 */

export type HelperStatus =
  | 'disabled'
  | 'starting'
  | 'ready'
  | 'busy'
  | 'error'

export type SoloExitResult = {
  ok: boolean
  steps: Array<string>
}

export type HelperStatusInfo = {
  status: HelperStatus
  accountId: string | null
  displayName: string | null
  partyId: string | null
  lobbyId: string | null
  readySince: number | null
  lastError: string | null
}

const HEALTH_CHECK_INTERVAL_MS = 60_000
const RETRY_DELAY_MS = 30_000
const XMPP_TIMEOUT_MS = 15_000
const EPIC_TOKEN_REFRESH_BUFFER_MS = 5 * 60_000
const JOIN_WAIT_TIMEOUT_MS = 30_000
const FORCE_JOIN_CONFIRM_MS = 5_000
const JOIN_POLL_INTERVAL_MS = 1_500
const AFTER_JOIN_DELAY_MS = 2_000

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class HelperManager {
  private static _account: AccountData | null = null
  private static _xmpp: AccountService | null = null
  private static _session: HelperLobbySession | null = null
  private static _status: HelperStatus = 'disabled'
  private static _readySince: number | null = null
  private static _lastError: string | null = null

  private static _healthTimer: NodeJS.Timeout | null = null
  private static _retryTimer: NodeJS.Timeout | null = null
  private static _starting: Promise<void> | null = null
  private static _generation = 0
  private static _kickQueue: Promise<unknown> = Promise.resolve()

  static getStatus(): HelperStatusInfo {
    return {
      status: HelperManager._status,
      accountId: HelperManager._account?.accountId ?? null,
      displayName: HelperManager._account?.displayName ?? null,
      partyId: HelperManager._session?.partyId ?? null,
      lobbyId: HelperManager._session?.lobbyId ?? null,
      readySince: HelperManager._readySince,
      lastError: HelperManager._lastError,
    }
  }

  /**
   * Starts the helper configured in settings. Safe to call many times: if
   * the same helper is already running (or starting) nothing happens.
   */
  static async start() {
    const settings = await SettingsManager.getData()
    const helperAccountId = settings.helperAccountId?.trim() ?? ''

    if (!helperAccountId) {
      await HelperManager.stop()
      return
    }

    if (
      HelperManager._account?.accountId === helperAccountId &&
      (HelperManager._status === 'ready' ||
        HelperManager._status === 'busy' ||
        HelperManager._starting)
    ) {
      return
    }

    await HelperManager.restart()
  }

  static async restart() {
    await HelperManager.stop()

    const settings = await SettingsManager.getData()
    const helperAccountId = settings.helperAccountId?.trim() ?? ''
    const account = helperAccountId
      ? AccountsManager.getAccountById(helperAccountId)
      : undefined

    if (!account) {
      HelperManager._status = 'disabled'
      return
    }

    HelperManager._account = account
    HelperManager._generation += 1

    const generation = HelperManager._generation
    HelperManager._starting = HelperManager.open(generation).finally(() => {
      if (HelperManager._generation === generation) {
        HelperManager._starting = null
      }
    })

    await HelperManager._starting
  }

  static async stop() {
    HelperManager._generation += 1

    if (HelperManager._healthTimer) {
      clearInterval(HelperManager._healthTimer)
      HelperManager._healthTimer = null
    }

    if (HelperManager._retryTimer) {
      clearTimeout(HelperManager._retryTimer)
      HelperManager._retryTimer = null
    }

    await HelperManager.teardownConnections()

    HelperManager._account = null
    HelperManager._status = 'disabled'
    HelperManager._readySince = null
    HelperManager._starting = null
  }

  /**
   * Pulls a solo account out of its finished mission:
   * 1. force-join: the main account leaves its party server-side and joins
   *    the helper party using its own game connection (see ForceJoin)
   * 2. fallback only if that fails: invite (can be accepted by hand)
   * 3. once the main account shows up in the helper party, the helper kicks
   *    it, leaving it alone in the main menu, and the helper party stays
   *    alive for the next time
   *
   * Calls are queued so two accounts never use the helper at the same time.
   */
  static async kickSolo(
    mainAccount: AccountData,
    legacyParty?: PartyData,
  ): Promise<boolean> {
    const result = await HelperManager.runSoloExit(mainAccount, legacyParty)

    return result.ok
  }

  /**
   * Test from the Account Inspector: runs the whole solo exit for
   * `accountId` and returns every step, so it can be tried from the lobby.
   */
  static async testSoloExit(accountId: string): Promise<SoloExitResult> {
    const account = AccountsManager.getAccountById(accountId)

    if (!account) {
      return { ok: false, steps: ['account_not_found'] }
    }

    return HelperManager.runSoloExit(account)
  }

  /**
   * Private
   */

  private static runSoloExit(
    mainAccount: AccountData,
    legacyParty?: PartyData,
  ): Promise<SoloExitResult> {
    const run = () => HelperManager.kickSoloNow(mainAccount, legacyParty)
    const next = HelperManager._kickQueue.then(run, run)

    HelperManager._kickQueue = next.catch(() => {})

    return next
  }

  private static async kickSoloNow(
    mainAccount: AccountData,
    legacyParty?: PartyData,
  ): Promise<SoloExitResult> {
    // The main account's party carries the real game version; if the
    // helper lobby is behind, the health check after this exit rebuilds it
    rememberBuildId(legacyParty)

    const steps: Array<string> = []
    const startedAt = Date.now()
    const log = (message: string) => {
      const line = `+${Date.now() - startedAt}ms ${message}`

      steps.push(line)
      console.log(`[Helper] ${mainAccount.displayName}: ${line}`)
    }
    const fail = (message: string): SoloExitResult => {
      log(message)

      return { ok: false, steps }
    }

    const helper = HelperManager._account

    if (!helper) {
      return fail('no helper account configured')
    }

    if (helper.accountId === mainAccount.accountId) {
      return fail('this account is the helper itself')
    }

    if (HelperManager._status !== 'ready' || !HelperManager._session) {
      log(`helper not ready (${HelperManager._status}); waiting/restarting`)

      if (HelperManager._starting) {
        await HelperManager._starting
      } else {
        await HelperManager.restart()
      }
    }

    const session = HelperManager._session

    if (HelperManager._status !== 'ready' || !session) {
      return fail('helper is not ready; solo exit skipped')
    }

    HelperManager._status = 'busy'

    try {
      // 1) Force-join: leave the current party server-side and join the
      // helper party with the game's own connection. Verified to pull a
      // solo player out of a finished mission back to the lobby.
      const forced = await ForceJoin.intoParty(mainAccount, session.partyId)
      log(`force-join: ${forced.ok ? 'ok' : 'failed'} (${forced.detail})`)

      let joined = forced.ok
        ? await HelperManager.waitForMember(
            session,
            mainAccount.accountId,
            FORCE_JOIN_CONFIRM_MS,
          )
        : false

      // 2) Fallback: invite (auto=true). The game does not accept it on
      // its own, but the player can still accept it by hand.
      if (!joined) {
        log('force-join not confirmed; falling back to invite')

        const inviteSent = await HelperManager.sendInvite(
          mainAccount,
          session,
        )
        log(`invite: ${inviteSent ? 'sent' : 'failed'}`)

        joined = await HelperManager.waitForMember(
          session,
          mainAccount.accountId,
          JOIN_WAIT_TIMEOUT_MS,
        )
      }

      if (!joined) {
        return fail(
          `not in helper party after ${JOIN_WAIT_TIMEOUT_MS / 1_000}s`,
        )
      }

      log('main account is in the helper party; kicking')

      // Give the client a moment to finish loading into the party
      await delay(AFTER_JOIN_DELAY_MS)

      // 5) Kick from the helper party (EOS + linked legacy lobby)
      try {
        await removeEpicPartyMember({
          epicAccessToken: session.epicAccessToken,
          partyId: session.partyId,
          leaverId: mainAccount.accountId,
        })
        log('EOS kick: ok')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (error: any) {
        log(
          `EOS kick: failed (${error?.response?.data?.errorCode ?? error?.message})`,
        )
      }

      const helperToken =
        (await Authentication.verifyAccessToken(helper)) ??
        session.accessToken

      await kickLegacyPartyMember({
        accessToken: helperToken,
        partyId: session.lobbyId,
        accountId: mainAccount.accountId,
      }).catch(() => {})

      log('done')

      return { ok: true, steps }
    } catch (error) {
      return fail(
        `unexpected error: ${error instanceof Error ? error.message : String(error)}`,
      )
    } finally {
      if (HelperManager._status === 'busy') {
        HelperManager._status = 'ready'
      }

      // Make sure the party is still healthy for the next mission
      HelperManager.healthCheck().catch(() => {})
    }
  }

  private static async sendInvite(
    mainAccount: AccountData,
    session: HelperLobbySession,
  ) {
    try {
      await sendEpicPartyInvite({
        epicAccessToken: session.epicAccessToken,
        inviteeId: mainAccount.accountId,
        inviterId: session.account.accountId,
        body: { partyId: session.partyId },
        auto: true,
      })

      return true
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.warn(
        '[Helper] sendEpicPartyInvite failed, trying member invite:',
        error?.response?.data ?? error?.message,
      )
    }

    try {
      await inviteEpicPartyMember({
        epicAccessToken: session.epicAccessToken,
        partyId: session.partyId,
        accountId: mainAccount.accountId,
      })

      return true
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.warn(
        '[Helper] inviteEpicPartyMember failed:',
        error?.response?.data ?? error?.message,
      )
    }

    return false
  }

  private static async waitForMember(
    session: HelperLobbySession,
    accountId: string,
    timeoutMs: number,
  ) {
    const deadline = Date.now() + timeoutMs

    while (Date.now() < deadline) {
      try {
        const members = await HelperManager.getPartyMembers(session)

        if (members.includes(accountId)) {
          return true
        }
      } catch {
        // transient, keep polling
      }

      await delay(JOIN_POLL_INTERVAL_MS)
    }

    return false
  }

  private static async getPartyMembers(session: HelperLobbySession) {
    const response = await queryEpicPartyUserInfo({
      epicAccessToken: session.epicAccessToken,
      accountId: session.account.accountId,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = response.data as Record<string, any>
    const current = Array.isArray(raw?.current)
      ? raw.current[0]
      : (raw?.current ?? null)

    const members = (current?.members ?? []) as Array<{
      account_id?: string
    }>

    return members
      .map((member) => member.account_id)
      .filter((value): value is string => Boolean(value))
  }

  private static async open(generation: number) {
    const account = HelperManager._account

    if (!account) {
      return
    }

    const isStale = () => generation !== HelperManager._generation

    HelperManager._status = 'starting'
    HelperManager._readySince = null

    // Real game version for the helper lobby (see resolveBuildId). The
    // user agent setting is only used when the Epic manifest is not found,
    // because it may be older than the installed game.
    if (!Manifest.getData()?.AppVersionString) {
      rememberBuildId((await SettingsManager.getData()).userAgent)
    }

    try {
      const accessToken = await Authentication.verifyAccessToken(account)

      if (!accessToken) {
        throw new Error('helper_authentication_failed')
      }

      // Leave any EOS party the helper may still be in (old session, game)
      await HelperManager.leaveCurrentEpicParty(account, accessToken)

      if (isStale()) {
        return
      }

      // 1) XMPP connection (needed as connection id for the MCP lobby)
      const xmpp = new AccountService({
        accessToken,
        account,
      })
      HelperManager._xmpp = xmpp

      const jid = await new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), XMPP_TIMEOUT_MS)

        xmpp.onceSessionStarted(() => {
          clearTimeout(timer)
          resolve(xmpp.JID || null)
        })
      })

      if (!jid || isStale()) {
        throw new Error('helper_xmpp_timeout')
      }

      xmpp.onDisconnected(() => {
        if (!isStale()) {
          HelperManager.scheduleRebuild('xmpp_disconnected')
        }
      })

      // 2) EOS STOMP + presence + Party v2 + lobby
      const session = await EpicParty.openHelperLobbySession({
        account,
        accessToken,
        xmppConnectionId: jid,
        onConnectionLost: () => {
          if (!isStale()) {
            HelperManager.scheduleRebuild('eos_connection_lost')
          }
        },
      })

      if (!session) {
        throw new Error('helper_lobby_failed')
      }

      if (isStale()) {
        await session.cleanup().catch(() => {})
        return
      }

      HelperManager._session = session
      HelperManager._status = 'ready'
      HelperManager._readySince = Date.now()
      HelperManager._lastError = null

      console.log(
        `[Helper] ${account.displayName} ready (party=${session.partyId}).`,
      )

      if (HelperManager._healthTimer) {
        clearInterval(HelperManager._healthTimer)
      }

      HelperManager._healthTimer = setInterval(() => {
        HelperManager.healthCheck().catch(() => {})
      }, HEALTH_CHECK_INTERVAL_MS)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)

      console.error(
        `[Helper] Failed to start ${account.displayName}: ${message}`,
      )

      if (isStale()) {
        return
      }

      HelperManager._lastError = message
      HelperManager._status = 'error'
      await HelperManager.teardownConnections()
      HelperManager.scheduleRetry()
    }
  }

  private static async healthCheck() {
    const session = HelperManager._session

    if (HelperManager._status !== 'ready' || !session) {
      return
    }

    // Rebuild before the EOS token expires (STOMP + Party v2 depend on it)
    if (session.epicExpiresAt - EPIC_TOKEN_REFRESH_BUFFER_MS < Date.now()) {
      HelperManager.scheduleRebuild('eos_token_expiring')
      return
    }

    if (!HelperManager._xmpp) {
      HelperManager.scheduleRebuild('xmpp_missing')
      return
    }

    // Game updated while the launcher was open: advertise the new version
    if (resolveBuildId() !== session.buildId) {
      HelperManager.scheduleRebuild('game_version_changed')
      return
    }

    try {
      const response = await queryEpicPartyUserInfo({
        epicAccessToken: session.epicAccessToken,
        accountId: session.account.accountId,
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw = response.data as Record<string, any>
      const current = Array.isArray(raw?.current)
        ? raw.current[0]
        : (raw?.current ?? null)
      const currentPartyId = current?.id ?? current?.party_id ?? null

      if (currentPartyId !== session.partyId) {
        HelperManager.scheduleRebuild('party_lost')
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      if (error?.response?.status === 401) {
        HelperManager.scheduleRebuild('eos_unauthorized')
      }
      // Other errors: transient, try again on the next check
    }
  }

  private static scheduleRebuild(reason: string) {
    if (HelperManager._status === 'busy') {
      // Never tear down mid-kick; the post-kick health check will retry
      return
    }

    if (HelperManager._starting) {
      return
    }

    console.warn(`[Helper] Rebuilding session (${reason})...`)
    HelperManager._lastError = reason
    HelperManager.restart().catch(() => {})
  }

  private static scheduleRetry() {
    if (HelperManager._retryTimer) {
      return
    }

    HelperManager._retryTimer = setTimeout(() => {
      HelperManager._retryTimer = null
      HelperManager.start().catch(() => {})
    }, RETRY_DELAY_MS)
  }

  private static async teardownConnections() {
    const session = HelperManager._session
    const xmpp = HelperManager._xmpp

    HelperManager._session = null
    HelperManager._xmpp = null

    if (session) {
      await session.cleanup().catch(() => {})
    }

    if (xmpp) {
      try {
        xmpp.destroy()
      } catch {
        //
      }
    }
  }

  private static async leaveCurrentEpicParty(
    account: AccountData,
    accessToken: string,
  ) {
    try {
      const lookup = await EpicParty.fetchCurrentPartyWithAuth(
        account,
        accessToken,
      )
      const partyId = lookup?.party?.id ?? lookup?.party?.party_id ?? null

      if (lookup && partyId) {
        await removeEpicPartyMember({
          epicAccessToken: lookup.session.epicAccessToken,
          partyId,
          leaverId: account.accountId,
        }).catch(() => {})
      }
    } catch {
      //
    }
  }
}
