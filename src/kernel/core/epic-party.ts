import type { AccountData } from '../../types/accounts'
import type { PartyData } from '../../types/services/party'
import type { EpicPartyObject } from '../../services/endpoints/epic-party'

import NodeCrypto from 'node:crypto'

import { fortniteEOSDeploymentId } from '../../config/fortnite/app'
import {
  fortniteAndroidGameClient,
  fortnitePCGameClient,
} from '../../config/fortnite/clients'

import {
  joinEpicPartyLobby,
  kick as kickLegacyPartyMember,
  patchPartyMemberMeta,
  patchPartyMeta,
} from '../../services/endpoints/party'
import { getExchangeCodeUsingAccessToken } from '../../services/endpoints/oauth'
import {
  connectEpicPartyMember,
  createEpicParty,
  deleteEpicPresence,
  getEOSEpicToken,
  queryEpicPartyUserInfo,
  removeEpicPartyMember,
  sendEpicPartyInvite,
  setEpicPresence,
} from '../../services/endpoints/epic-party'

import { Authentication } from './authentication'
import { Manifest } from './manifest'
import { EpicConnectClient, type EpicConnectSession } from './epic-connect'

const DEBUG_EPIC_PARTY_LOGS = true

function debugLog(...args: Array<unknown>) {
  if (DEBUG_EPIC_PARTY_LOGS) {
    console.log(...args)
  }
}

function debugWarn(...args: Array<unknown>) {
  if (DEBUG_EPIC_PARTY_LOGS) {
    console.warn(...args)
  }
}

type EpicPartySession = {
  epicAccessToken: string
  expiresAt: number
}

export type HelperLobbySession = {
  account: AccountData
  accessToken: string
  epicAccessToken: string
  partyId: string
  lobbyId: string
  buildId: string
  epicConnect: EpicConnectSession
  epicExpiresAt: number
  cleanup: () => Promise<void>
}

const SESSION_REFRESH_BUFFER_MS = 120_000
const DEFAULT_BUILD_ID = '1:3:59543849'

let rememberedBuildId: string | null = null
let rememberedFromParty = false

/**
 * Remembers the real game build id whenever the launcher sees one: a party
 * meta (`urn:epic:cfg:build-id_s`) or any text with `CL-<number>` (user
 * agent, manifest version string).
 *
 * A party is the source of truth (it comes from the running game), so once
 * one has been seen, text sources such as the user agent setting (which can
 * be outdated) never overwrite it.
 */
export function rememberBuildId(source?: PartyData | string | null) {
  if (!source) {
    return
  }

  if (typeof source !== 'string') {
    const fromParty = source.meta?.['urn:epic:cfg:build-id_s']

    if (fromParty) {
      rememberedBuildId = fromParty
      rememberedFromParty = true
    }

    return
  }

  if (rememberedFromParty) {
    return
  }

  const changelist = source.match(/CL-(\d+)/i)?.[1]

  if (changelist) {
    rememberedBuildId = `1:3:${changelist}`
  }
}

/**
 * Party build id (`1:3:<CL>`). Order: the given party's meta, the last real
 * build id seen (parties, user agent), the Epic launcher manifest, and a
 * hardcoded default as last resort. A stale default makes the helper lobby
 * advertise an old game version.
 */
export function resolveBuildId(legacyParty?: PartyData) {
  const fromParty = legacyParty?.meta?.['urn:epic:cfg:build-id_s']

  if (fromParty) {
    return fromParty
  }

  if (rememberedBuildId) {
    return rememberedBuildId
  }

  const changelist = Manifest.getData()?.AppVersionString?.match(
    /CL-(\d+)/i,
  )?.[1]

  return changelist ? `1:3:${changelist}` : DEFAULT_BUILD_ID
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function patchWithRevisionRetry(
  label: string,
  initialRevision: number,
  run: (revision: number) => Promise<unknown>,
) {
  try {
    await run(initialRevision)
    debugLog(`[EpicParty] ${label} OK`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    const expectedRev = Number(err?.response?.data?.messageVars?.[0])
    if (err?.response?.status === 409 && !Number.isNaN(expectedRev)) {
      await run(expectedRev)
      debugLog(`[EpicParty] ${label} OK (rev=${expectedRev})`)
    } else {
      debugWarn(
        `[EpicParty] ${label} failed:`,
        err?.response?.data ?? err?.message,
      )
    }
  }
}

function buildDefaultMainLobbyMeta({
  account,
  buildId,
  partyMetaOverrides,
  memberMetaOverrides,
}: {
  account: AccountData
  buildId: string
  partyMetaOverrides?: Record<string, string>
  memberMetaOverrides?: Record<string, string>
}) {
  const islandJson = JSON.stringify({
    LinkId: '',
    Session: {
      iD: '',
      joinInfo: {
        joinability: 'CanNotBeJoinedOrWatched',
        sessionKey: '',
      },
    },
    MatchmakingSettingsV2: {
      '/Fortnite.com/Matchmaking:Region': 'NA',
    },
  })

  const partyMeta: Record<string, string> = {
    'Default:LeaderData_j': JSON.stringify({
      LeaderData: {
        bLeaderUnavail: false,
        epicPartyId: '',
      },
    }),
    'Default:PartyState_s': 'BattleRoyaleView',
    'Default:PrimaryGameSessionId_s': '',
    'Default:GameSessionKey_s': '',
    'Default:ZoneInstanceId_s': '',
    'Default:PreferredPrivacy_s': 'NoFill',
    'Default:AllowJoinInProgress_b': 'false',
    'Default:PartyIsJoinedInProgress_b': 'false',
    'Default:RegionId_s': 'NA',
    'Default:CampaignInfo_j': JSON.stringify({
      CampaignInfo: {
        lobbyConnectionStarted: false,
        matchmakingResult: 'NotStarted',
        matchmakingState: 'NotMatchmaking',
        sessionIsCriticalMission: false,
        zoneTileIndex: -1,
        theaterId: '',
        tileStates: { tileStates: [], numSetBits: 0 },
        allowSittingOutPlayersToJumpIn: true,
      },
    }),
    'Default:PrivacySettings_j': JSON.stringify({
      PrivacySettings: {
        partyType: 'Public',
        partyInviteRestriction: 'AnyMember',
        bOnlyLeaderFriendsCanJoin: false,
      },
    }),
    'Default:SquadInformation_j': JSON.stringify({
      SquadInformation: {
        rawSquadAssignments: [
          {
            memberId: account.accountId,
            absoluteMemberIdx: 0,
          },
        ],
        squadData: [{ jamTempo: 0, jamKey: 0, jamMode: 0 }],
      },
    }),
    'Default:PartyMatchmakingInfo_j': JSON.stringify({
      PartyMatchmakingInfo: {
        buildId: -1,
        hotfixVersion: -1,
        regionId: '',
        playlistName: 'None',
        playlistRevision: 0,
        tournamentId: '',
        eventWindowId: '',
        linkCode: '',
      },
    }),
    'urn:epic:cfg:accepting-members_b': 'true',
    'urn:epic:cfg:invite-perm_s': 'Anyone',
    'urn:epic:cfg:build-id_s': buildId,
    ...partyMetaOverrides,
  }

  const memberMeta: Record<string, string> = {
    SubGame_u: '1',
    CrossplayPreference_i: '1',
    'Default:CrossplayPreference_s': 'OptedIn',
    'Default:JoinMethod_s': 'EpicParties',
    'urn:epic:member:dn_s': account.displayName,
    'Default:CampaignInfo_j': JSON.stringify({
      CampaignInfo: {
        matchmakingLevel: 0,
        zoneInstanceId: '',
        homeBaseVersion: 1,
      },
    }),
    'Default:PackedState_j': JSON.stringify({
      PackedState: {
        subGame: 'Athena',
        location: 'PreLobby',
        gameMode: 'None',
        voiceChatStatus: 'Disabled',
        hasCompletedSTWTutorial: true,
        platformSupportsSTW: true,
        bDownloadOnDemandActive: false,
        bIsPartyLFG: false,
        bRecVoice: false,
        bRecText: false,
        bIsInAllSelectExperiment: false,
        bAllowEmoteBeatSyncing: true,
        bUploadLogs: false,
        eOSProductUserId: '',
        ePV: '1.0',
        competitiveRegion: 'NAC',
      },
    }),
    'Default:LobbyState_j': JSON.stringify({
      LobbyState: {
        inGameReadyCheckStatus: 'None',
        readyInputType: 'Count',
        currentInputType: 'MouseAndKeyboard',
        hiddenMatchmakingDelayMax: 0,
        hasPreloadedAthena: false,
      },
    }),
    'Default:PlatformData_j': JSON.stringify({
      PlatformData: {
        platform: {
          platformDescription: {
            name: 'WIN',
            platformType: 'DESKTOP',
            onlineSubsystem: 'None',
            sessionType: '',
            externalAccountType: '',
            crossplayPool: 'DESKTOP',
          },
        },
        uniqueId: 'INVALID',
        sessionId: '',
      },
    }),
    'Default:MatchmakingInfo_j': JSON.stringify({
      MatchmakingInfo: {
        currentIsland: {
          island: islandJson,
          timestamp: 0,
          bUsingGracefulUpgrade: true,
          matchmakingId: NodeCrypto.randomBytes(16)
            .toString('hex')
            .toUpperCase(),
          bBackfill: false,
          bForceFreshSession: false,
        },
        bIsEligible: true,
        islandSelection: {
          island: islandJson,
          timestamp: 0,
          bUsingGracefulUpgrade: true,
          matchmakingId: NodeCrypto.randomBytes(16)
            .toString('hex')
            .toUpperCase(),
          bBackfill: false,
          bForceFreshSession: false,
        },
        readyStatus: 'NotReady',
        result: 'None',
        bHasOwnerStartedMM: false,
        flags: 0,
        priority: 1,
        stayTogetherHash: 0,
        forkHandle: '',
        forkAccess: '',
      },
    }),
    ...memberMetaOverrides,
  }

  return { partyMeta, memberMeta }
}

export class EpicParty {
  private static _sessions = new Map<string, EpicPartySession>()

  static invalidateSession(accountId: string) {
    EpicParty._sessions.delete(accountId)
  }

  static async getSession(
    account: AccountData,
    legacyAccessToken: string,
    forceRefresh = false,
  ): Promise<EpicPartySession | null> {
    if (!forceRefresh) {
      const cached = EpicParty._sessions.get(account.accountId)

      if (cached && cached.expiresAt - SESSION_REFRESH_BUFFER_MS > Date.now()) {
        return cached
      }
    } else {
      EpicParty._sessions.delete(account.accountId)
    }

    const clientCandidates = [
      { name: 'PC', auth: fortnitePCGameClient.auth },
      { name: 'Android', auth: fortniteAndroidGameClient.auth },
    ]

    for (const client of clientCandidates) {
      try {
        const exchangeRes =
          await getExchangeCodeUsingAccessToken(legacyAccessToken)
        const exchangeCode = exchangeRes.data?.code

        if (!exchangeCode) {
          return null
        }

        const tokenRes = await getEOSEpicToken({
          exchangeCode,
          clientAuth: client.auth,
        })
        const epicAccessToken = tokenRes.data?.access_token

        if (!epicAccessToken) {
          continue
        }

        const expiresInMs = (tokenRes.data.expires_in ?? 3600) * 1_000
        const session: EpicPartySession = {
          epicAccessToken,
          expiresAt: Date.now() + expiresInMs,
        }

        EpicParty._sessions.set(account.accountId, session)
        debugLog(
          `[EpicParty] Session ready for ${account.displayName} via ${client.name}`,
        )

        return session
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (error: any) {
        debugWarn(
          `[EpicParty] Auth via ${client.name} failed for ${account.displayName}:`,
          error?.response?.data ?? error?.message,
        )
      }
    }

    return null
  }

  /**
   * Executes an Epic Party v2 request and automatically refreshes the token
   * once if the backend replies with HTTP 401.
   */
  private static async runWithAuth<T>(
    account: AccountData,
    legacyAccessToken: string,
    operation: (session: EpicPartySession) => Promise<T>,
  ): Promise<{ result: T; session: EpicPartySession } | null> {
    const session = await EpicParty.getSession(account, legacyAccessToken)
    if (!session) {
      return null
    }

    try {
      const result = await operation(session)
      return { result, session }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      if (error?.response?.status !== 401) {
        throw error
      }

      debugWarn(
        `[EpicParty] 401 for ${account.displayName}; refreshing EpicParty token...`,
      )
      EpicParty.invalidateSession(account.accountId)

      const freshLegacyToken =
        (await Authentication.verifyAccessToken(account)) ?? legacyAccessToken
      const freshSession = await EpicParty.getSession(
        account,
        freshLegacyToken,
        true,
      )

      if (!freshSession) {
        return null
      }

      const result = await operation(freshSession)
      return { result, session: freshSession }
    }
  }

  static async fetchCurrentPartyWithAuth(
    account: AccountData,
    legacyAccessToken: string,
  ): Promise<{
    party: EpicPartyObject | null
    session: EpicPartySession
  } | null> {
    try {
      const response = await EpicParty.runWithAuth(
        account,
        legacyAccessToken,
        async (session) => {
          const res = await queryEpicPartyUserInfo({
            epicAccessToken: session.epicAccessToken,
            accountId: account.accountId,
            basePrefix: '/epic/party/internal',
            withDeployment: false,
          })

          return res.data?.current ?? null
        },
      )

      if (!response) {
        return null
      }

      return {
        party: response.result,
        session: response.session,
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      return null
    }
  }

  static async invite({
    account,
    legacyAccessToken,
    party,
    friendAccountId,
  }: {
    account: AccountData
    legacyAccessToken: string
    party?: PartyData
    friendAccountId: string
  }): Promise<boolean> {
    const lookup = await EpicParty.fetchCurrentPartyWithAuth(
      account,
      legacyAccessToken,
    )
    if (!lookup) {
      return false
    }

    const partyId =
      lookup.party?.id ??
      lookup.party?.party_id ??
      party?.id?.split('-')[0] ??
      null

    try {
      await sendEpicPartyInvite({
        epicAccessToken: lookup.session.epicAccessToken,
        inviteeId: friendAccountId,
        inviterId: account.accountId,
        body: partyId ? { partyId } : {},
        basePrefix: '/epic/party/internal',
      })

      return true
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      return false
    }
  }

  static async leaveOrKick({
    account,
    legacyAccessToken,
    party,
    targetAccountId,
  }: {
    account: AccountData
    legacyAccessToken: string
    party: PartyData
    targetAccountId: string
  }): Promise<boolean> {
    const lookup = await EpicParty.fetchCurrentPartyWithAuth(
      account,
      legacyAccessToken,
    )
    if (!lookup) {
      return false
    }

    const partyId =
      lookup.party?.id ??
      lookup.party?.party_id ??
      party.id.split('-')[0] ??
      null

    if (!partyId) {
      return false
    }

    try {
      await removeEpicPartyMember({
        epicAccessToken: lookup.session.epicAccessToken,
        partyId,
        leaverId: targetAccountId,
        basePrefix: '/epic/party/internal',
      })

      return true
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      return false
    }
  }

  /**
   * Reusable helper lobby session (shared base for Solo-Kick BR Invite,
   * Custom Status, and Taxi bots):
   * Connects EOS STOMP, publishes EOS Presence, creates an OPEN Party v2,
   * runs epic_party_connect, opens the linked MCP lobby, and patches lobby metadata.
   */
  static async openHelperLobbySession({
    account,
    accessToken,
    xmppConnectionId,
    legacyParty,
    presenceActivity = 'Battle Royale Lobby',
    presenceProps,
    partyMetaOverrides,
    memberMetaOverrides,
    onCleanup,
    onConnectionLost,
  }: {
    account: AccountData
    accessToken: string
    xmppConnectionId: string
    legacyParty?: PartyData
    presenceActivity?: string
    presenceProps?: Record<string, string>
    partyMetaOverrides?: Record<string, string>
    memberMetaOverrides?: Record<string, string>
    onCleanup?: () => void
    /**
     * Called when the EOS STOMP socket closes without us asking for it.
     * Used by the persistent helper to rebuild its session.
     */
    onConnectionLost?: () => void
  }): Promise<HelperLobbySession | null> {
    const epicSession = await EpicParty.getSession(account, accessToken)
    if (!epicSession) {
      onCleanup?.()
      return null
    }

    const buildId = resolveBuildId(legacyParty)
    const legacyIdParts = legacyParty?.id?.split('-') ?? []
    const lobbySuffix =
      legacyIdParts.length >= 3
        ? legacyIdParts.slice(1).join('-')
        : `${buildId.split(':').pop() ?? '1'}-default`

    let epicConnect: EpicConnectSession | null = null
    let partyId: string | null = null
    let lobbyId: string | null = null
    let cleanedUp = false

    const cleanup = async () => {
      if (cleanedUp) {
        return
      }
      cleanedUp = true

      if (lobbyId) {
        await kickLegacyPartyMember({
          accessToken,
          partyId: lobbyId,
          accountId: account.accountId,
        }).catch(() => {})
      }

      if (partyId) {
        await removeEpicPartyMember({
          epicAccessToken: epicSession.epicAccessToken,
          partyId,
          leaverId: account.accountId,
        }).catch(() => {})
      }

      if (epicConnect) {
        await deleteEpicPresence({
          epicAccessToken: epicSession.epicAccessToken,
          basePrefix: '/epic/presence',
          namespace: fortniteEOSDeploymentId,
          accountId: account.accountId,
          connectionId: epicConnect.sessionId,
        }).catch(() => {})

        epicConnect.close()
      }

      onCleanup?.()
      debugLog(
        `[EpicParty][HelperLobby] Cleaned up session for ${account.displayName}`,
      )
    }

    try {
      // 1) Connect to EpicConnect (EOS STOMP)
      epicConnect = await EpicConnectClient.connect({
        accountId: account.accountId,
        epicAccessToken: epicSession.epicAccessToken,
        onClose: () => {
          if (!cleanedUp) {
            onConnectionLost?.()
          }
        },
      })

      // 2) Publish EOS Presence
      await setEpicPresence({
        epicAccessToken: epicSession.epicAccessToken,
        basePrefix: '/epic/presence',
        namespace: fortniteEOSDeploymentId,
        accountId: account.accountId,
        connectionId: epicConnect.sessionId,
        body: {
          status: 'online',
          activity: {
            value: presenceActivity,
          },
          props: {
            IslandCode: 'sexperience_br',
            FortSubGame: 'i1',
            FortPartySize: 'i1',
            Event_PartySize: 's1',
            Event_PartyMaxSize: 's16',
            InUnjoinableMatch: 'bfalse',
            IsInZone: 'bfalse',
            EOS_ProductName: 'Fortnite',
            EOS_IntegratedPlatform: 'EGS',
            EOS_Platform: 'WIN',
            EOS_OnlinePlatformType: '100',
            EOS_Lobby: '{"version":3}',
            EOS_Session: '{"version":3}',
            ...presenceProps,
          },
          conn: {
            id: epicConnect.deployConnectionId,
            props: {},
          },
        },
      })

      await delay(300)

      // 3) Create OPEN Party v2
      const createRes = await createEpicParty({
        epicAccessToken: epicSession.epicAccessToken,
        body: {
          config: {
            joinability: 'OPEN',
            max_size: 16,
          },
          join_info: {
            connection: {
              id: epicConnect.sessionId,
              deployment_id: fortniteEOSDeploymentId,
              is_first_party: true,
              meta: {
                game: 'fn',
                platform: 'WIN',
              },
            },
            meta: {
              platform_name: 'Windows',
              product_name: 'Fortnite',
            },
          },
          meta: {},
        },
      })

      partyId = createRes.data?.id ?? createRes.data?.party_id ?? null
      if (!partyId) {
        console.error(
          '[EpicParty][HelperLobby] CreateParty returned no party id.',
        )
        await cleanup()
        return null
      }

      // 4) Register connection via epic_party_connect (bare sessionId)
      await connectEpicPartyMember({
        epicAccessToken: epicSession.epicAccessToken,
        deploymentId: fortniteEOSDeploymentId,
        partyId,
        accountId: account.accountId,
        connectionId: epicConnect.sessionId,
      })

      // 5) Open linked MCP lobby and patch main-lobby metadata
      lobbyId = `${partyId}-${lobbySuffix}`
      const joinLobbyRes = await joinEpicPartyLobby({
        accessToken,
        epicPartyId: partyId,
        lobbyId,
        accountId: account.accountId,
        connectionId: xmppConnectionId,
        displayName: account.displayName,
        config: {
          discoverability: 'ALL',
          join_confirmation: false,
          joinability: 'OPEN',
          max_size: 16,
        },
      })

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const lobbyData = joinLobbyRes.data as Record<string, any> | undefined
      const initialPartyRev = Number(lobbyData?.revision ?? 0)
      const helperMember = lobbyData?.members?.find(
        (m: { account_id?: string }) => m.account_id === account.accountId,
      )
      const initialMemberRev = Number(helperMember?.revision ?? 0)

      const { partyMeta, memberMeta } = buildDefaultMainLobbyMeta({
        account,
        buildId,
        partyMetaOverrides,
        memberMetaOverrides,
      })

      await patchWithRevisionRetry(
        'HelperLobby party meta',
        initialPartyRev,
        (revision) =>
          patchPartyMeta({
            accessToken,
            partyId: lobbyId!,
            revision,
            update: partyMeta,
          }),
      )

      await patchWithRevisionRetry(
        'HelperLobby member meta',
        initialMemberRev,
        (revision) =>
          patchPartyMemberMeta({
            accessToken,
            partyId: lobbyId!,
            accountId: account.accountId,
            revision,
            update: memberMeta,
          }),
      )

      debugLog(
        `[EpicParty][HelperLobby] ${account.displayName} ready in lobby ${lobbyId}`,
      )

      await delay(300)

      return {
        account,
        accessToken,
        epicAccessToken: epicSession.epicAccessToken,
        partyId,
        lobbyId,
        buildId,
        epicConnect,
        epicExpiresAt: epicSession.expiresAt,
        cleanup,
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(
        '[EpicParty][HelperLobby] Failed to open lobby session:',
        error?.response?.data ?? error?.message,
      )
      await cleanup()
      return null
    }
  }
}
