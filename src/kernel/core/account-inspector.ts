import { AccountsManager } from '../startup/accounts'
import { HelperManager, type HelperStatusInfo } from '../startup/helper'
import { Authentication } from './authentication'
import { EpicParty, rememberBuildId, resolveBuildId } from './epic-party'
import { Manifest } from './manifest'

import { getQueryProfile } from '../../services/endpoints/mcp'
import { findPlayer } from '../../services/endpoints/matchmaking'
import { fetchParty } from '../../services/endpoints/party'
import { queryEpicPartyUserInfo } from '../../services/endpoints/epic-party'

import { extractCommanderProgress } from '../../lib/parsers/query-profile'

/**
 * Debug view of an account. Everything that could identify a session
 * (tokens, auth codes, connection ids) is stripped before it reaches the UI,
 * so the result can be copied and shared safely.
 */

export type AccountInspectorSection<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string }

export type AccountInspectorResult = {
  accountId: string
  displayName: string
  fetchedAt: string
  commander: AccountInspectorSection<
    ReturnType<typeof extractCommanderProgress> & {
      profileRevision: number | null
      attributes: Record<string, unknown>
    }
  >
  legacyParty: AccountInspectorSection<{
    partyId: string | null
    partyState: string | null
    members: Array<{ accountId: string; role: string }>
    intentions: Array<unknown>
    invites: Array<unknown>
    pending: Array<unknown>
    pings: Array<unknown>
    raw: unknown
  }>
  epicParty: AccountInspectorSection<{
    partyId: string | null
    members: Array<string>
    invites: Array<unknown>
    joinRequests: Array<unknown>
    raw: unknown
  }>
  matchmaking: AccountInspectorSection<{
    started: boolean | null
    raw: unknown
  }>
  helper: HelperStatusInfo
  gameVersion: {
    /** Version found in the Epic Games Launcher files (null = not found) */
    installed: string | null
    /** Build id the helper lobby uses right now */
    buildId: string
  }
}

const SENSITIVE_KEY =
  /token|auth|secret|password|passcode|exchange|code|jid|connection_id|connectionid|session_?key/i

/**
 * Removes values whose key looks sensitive. Keeps the key so we can still
 * see that the field exists.
 */
function redact(value: unknown, depth = 0): unknown {
  if (depth > 12) {
    return '[depth]'
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1))
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        SENSITIVE_KEY.test(key) && typeof item !== 'object'
          ? '[redacted]'
          : redact(item, depth + 1),
      ]),
    )
  }

  return value
}

function errorMessage(error: unknown) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const err = error as any
  const data = err?.response?.data

  return (
    data?.errorCode ??
    data?.errorMessage ??
    (err?.response?.status ? `HTTP ${err.response.status}` : null) ??
    err?.message ??
    String(error)
  )
}

async function section<T>(
  run: () => Promise<T>,
): Promise<AccountInspectorSection<T>> {
  try {
    return { ok: true, data: await run() }
  } catch (error) {
    return { ok: false, error: errorMessage(error) }
  }
}

export class AccountInspector {
  static async inspect(accountId: string): Promise<AccountInspectorResult> {
    const account = AccountsManager.getAccountById(accountId)

    if (!account) {
      throw new Error('account_not_found')
    }

    const accessToken = await Authentication.verifyAccessToken(account)

    if (!accessToken) {
      throw new Error('authentication_failed')
    }

    const [commander, legacyParty, epicParty, matchmaking] =
      await Promise.all([
        section(async () => {
          const response = await getQueryProfile({ accessToken, accountId })
          const changes = response.data.profileChanges?.[0] ?? null
          const attributes = (changes?.profile?.stats?.attributes ??
            {}) as Record<string, unknown>

          // Only scalar attributes: the full object is huge (quests,
          // research, mission alert records...). Scalars are what we need
          // to find trigger candidates.
          const scalarAttributes = Object.fromEntries(
            Object.entries(attributes).filter(
              ([, value]) =>
                value === null ||
                ['string', 'number', 'boolean'].includes(typeof value),
            ),
          )

          return {
            ...extractCommanderProgress(changes),
            profileRevision: response.data.profileRevision ?? null,
            attributes: redact(scalarAttributes) as Record<string, unknown>,
          }
        }),

        section(async () => {
          const response = await fetchParty({ accessToken, accountId })
          const party = response.data.current?.[0] ?? null

          rememberBuildId(party)

          return {
            partyId: party?.id ?? null,
            partyState: party?.meta?.['Default:PartyState_s'] ?? null,
            members:
              party?.members.map((member) => ({
                accountId: member.account_id,
                role: String(member.role),
              })) ?? [],
            intentions: (redact(party?.intentions ?? []) as Array<unknown>),
            invites: redact(response.data.invites ?? []) as Array<unknown>,
            pending: redact(response.data.pending ?? []) as Array<unknown>,
            pings: redact(response.data.pings ?? []) as Array<unknown>,
            raw: redact(
              party
                ? {
                    id: party.id,
                    config: party.config,
                    revision: party.revision,
                    applicants: party.applicants,
                    meta: party.meta,
                    /**
                     * Each member's meta (matchmaking progress, readiness,
                     * stats): used to compare what the game publishes
                     * for each member, e.g. a taxi vs the leader
                     */
                    members: party.members.map((member) => ({
                      account_id: member.account_id,
                      role: member.role,
                      revision: member.revision,
                      meta: member.meta,
                    })),
                  }
                : null,
            ),
          }
        }),

        section(async () => {
          const epicSession = await EpicParty.getSession(account, accessToken)

          if (!epicSession) {
            throw new Error('eos_session_failed')
          }

          const response = await queryEpicPartyUserInfo({
            epicAccessToken: epicSession.epicAccessToken,
            accountId,
          })
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const raw = response.data as Record<string, any>
          const current = Array.isArray(raw?.current)
            ? raw.current[0]
            : (raw?.current ?? null)

          return {
            partyId: current?.id ?? current?.party_id ?? null,
            members: ((current?.members ?? []) as Array<{
              account_id?: string
            }>)
              .map((member) => member.account_id)
              .filter((value): value is string => Boolean(value)),
            invites: redact(raw?.invites ?? []) as Array<unknown>,
            joinRequests: redact(raw?.join_requests ?? []) as Array<unknown>,
            raw: redact(raw),
          }
        }),

        section(async () => {
          const response = await findPlayer({ accessToken, accountId })
          const data = response.data
          const first = Array.isArray(data) ? data[0] : undefined

          return {
            started: Array.isArray(data)
              ? data.length === 0
                ? false
                : (first?.started ?? null)
              : null,
            raw: redact(data),
          }
        }),
      ])

    return {
      accountId,
      displayName: account.displayName,
      fetchedAt: new Date().toISOString(),
      commander,
      legacyParty,
      epicParty,
      matchmaking,
      helper: HelperManager.getStatus(),
      gameVersion: {
        installed: Manifest.getData()?.AppVersionString || null,
        buildId: resolveBuildId(),
      },
    }
  }
}
