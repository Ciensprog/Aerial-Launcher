import type { AccountData } from '../../types/accounts'

import { fortniteEOSDeploymentId } from '../../config/fortnite/app'

import { Authentication } from './authentication'
import { EpicParty } from './epic-party'

import {
  joinEpicParty,
  queryEpicPartyUserInfo,
  removeEpicPartyMember,
} from '../../services/endpoints/epic-party'

const MAX_ATTEMPTS = 3

/**
 * EXPERIMENT: moves an account into another EOS party server-side, reusing
 * the connection id of the account's running game client.
 *
 * Why: the game only auto-accepts an invite when the CLIENT itself sent the
 * matching "Request to Join". Requests sent by the launcher are unknown to
 * the client, so the helper invite just sits there. Joining with the game's
 * own connection id may make the client follow the server.
 *
 * Route: POST /epic/party/internal/v2/parties/:partyId/members/:accountId/join
 * (PartyService/V2/Party/Join.md).
 */

export type ForceJoinResult = {
  ok: boolean
  detail: string
}

type EpicConnection = {
  id?: string
  deployment_id?: string
  is_first_party?: boolean
  meta?: Record<string, unknown>
}

export class ForceJoin {
  static async intoParty(
    account: AccountData,
    targetPartyId: string,
  ): Promise<ForceJoinResult> {
    const legacyAccessToken = await Authentication.verifyAccessToken(account)

    if (!legacyAccessToken) {
      return { ok: false, detail: 'authentication_failed' }
    }

    const session = await EpicParty.getSession(account, legacyAccessToken)

    if (!session) {
      return { ok: false, detail: 'eos_session_failed' }
    }

    const epicAccessToken = session.epicAccessToken
    const notes: Array<string> = []
    let gameConnection: EpicConnection | null = null

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const state = await ForceJoin.readCurrent(account, epicAccessToken)

      if (!state.ok) {
        return { ok: false, detail: [...notes, state.detail].join(' | ') }
      }

      if (state.partyId === targetPartyId) {
        return { ok: true, detail: [...notes, 'already in target'].join(' | ') }
      }

      // The game connection is remembered from the first read: after we
      // leave, the account has no party to read it from.
      gameConnection = state.connection ?? gameConnection
      const connection = gameConnection

      if (!connection?.id) {
        return {
          ok: false,
          detail: [...notes, 'no_game_connection_found'].join(' | '),
        }
      }

      // 409 user_has_party: leave the current party first, then join right
      // away, before the game client recreates a party of its own
      if (state.partyId) {
        try {
          await removeEpicPartyMember({
            epicAccessToken,
            partyId: state.partyId,
            leaverId: account.accountId,
          })
          notes.push(`left ${state.partyId.slice(0, 8)}`)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } catch (error: any) {
          notes.push(
            `leave failed: HTTP ${error?.response?.status ?? '?'} ${error?.response?.data?.errorCode ?? error?.message}`,
          )
        }
      }

      try {
        const response = await joinEpicParty({
          epicAccessToken,
          partyId: targetPartyId,
          accountId: account.accountId,
          body: {
            connection: {
              id: connection.id,
              deployment_id:
                connection.deployment_id ?? fortniteEOSDeploymentId,
              meta: connection.meta ?? { game: 'fn', platform: 'WIN' },
            },
          },
        })
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const status = (response.data as any)?.status ?? 'ok'

        return {
          ok: true,
          detail: [...notes, `join -> ${status} (attempt ${attempt})`].join(
            ' | ',
          ),
        }
      } catch (error) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const err = error as any
        const code =
          err?.response?.data?.errorCode ?? err?.message ?? 'unknown'

        notes.push(
          `join #${attempt}: HTTP ${err?.response?.status ?? '?'} ${code}`,
        )

        // The client recreated a party before our join: loop and retry
        if (!String(code).includes('user_has_party')) {
          break
        }
      }
    }

    return { ok: false, detail: notes.join(' | ') }
  }

  private static async readCurrent(
    account: AccountData,
    epicAccessToken: string,
  ): Promise<
    | {
        ok: true
        partyId: string | null
        connection: EpicConnection | null
      }
    | { ok: false; detail: string }
  > {
    try {
      const response = await queryEpicPartyUserInfo({
        epicAccessToken,
        accountId: account.accountId,
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw = response.data as Record<string, any>
      const current = Array.isArray(raw?.current)
        ? raw.current[0]
        : (raw?.current ?? null)
      const me = ((current?.members ?? []) as Array<{
        account_id?: string
        connections?: Array<EpicConnection>
      }>).find((member) => member.account_id === account.accountId)
      const connections = me?.connections ?? []

      return {
        ok: true,
        partyId: (current?.id ?? current?.party_id ?? null) as string | null,
        connection:
          connections.find((item) => item.is_first_party && item.id) ??
          connections.find((item) => item.id) ??
          null,
      }
    } catch (error) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const err = error as any

      return {
        ok: false,
        detail: `user_info_failed ${err?.response?.status ?? ''}`.trim(),
      }
    }
  }
}
