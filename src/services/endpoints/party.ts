import type {
  FetchPartyResponse,
  PartyInviteResponse,
  PartyKickResponse,
} from '../../types/services/party'

import { partyService } from '../config/party'

export function fetchParty({
  accessToken,
  accountId,
}: {
  accessToken: string
  accountId: string
}) {
  return partyService.get<FetchPartyResponse>(`/user/${accountId}`, {
    headers: {
      Authorization: `bearer ${accessToken}`,
    },
  })
}

export function kick({
  accessToken,
  accountId,
  partyId,
}: {
  accessToken: string
  accountId: string
  partyId: string
}) {
  return partyService.delete<PartyKickResponse>(
    `/parties/${partyId}/members/${accountId}`,
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function invite({
  accessToken,
  friendAccountId,
  partyId,
  buildId,
  displayName,
}: {
  accessToken: string
  friendAccountId: string
  partyId: string
  buildId?: string
  displayName?: string
}) {
  return partyService.post<PartyInviteResponse>(
    `/parties/${partyId}/invites/${friendAccountId}?sendPing=true`,
    {
      'urn:epic:cfg:build-id_s': buildId ?? '1:3:',
      'urn:epic:conn:platform_s': 'WIN',
      'urn:epic:conn:type_s': 'game',
      'urn:epic:invite:platformdata_s': '',
      'urn:epic:member:dn_s': displayName ?? '',
    },
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function removeInvite({
  accessToken,
  friendAccountId,
  partyId,
}: {
  accessToken: string
  friendAccountId: string
  partyId: string
}) {
  return partyService.delete<PartyInviteResponse>(
    `/parties/${partyId}/invites/${friendAccountId}`,
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function sendPing({
  accessToken,
  accountId,
  friendAccountId,
  buildId,
  displayName,
}: {
  accessToken: string
  accountId: string
  friendAccountId: string
  buildId?: string
  displayName?: string
}) {
  return partyService.post(
    `/user/${friendAccountId}/pings/${accountId}`,
    {
      'urn:epic:cfg:build-id_s': buildId ?? '1:3:',
      'urn:epic:conn:platform_s': 'WIN',
      'urn:epic:conn:type_s': 'game',
      'urn:epic:invite:platformdata_s': '',
      'urn:epic:member:dn_s': displayName ?? '',
    },
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function removePing({
  accessToken,
  accountId,
  friendAccountId,
}: {
  accessToken: string
  accountId: string
  friendAccountId: string
}) {
  return partyService.delete(`/user/${friendAccountId}/pings/${accountId}`, {
    headers: {
      Authorization: `bearer ${accessToken}`,
    },
  })
}

export function promoteMember({
  accessToken,
  partyId,
  accountId,
}: {
  accessToken: string
  partyId: string
  accountId: string
}) {
  return partyService.post(
    `/parties/${partyId}/members/${accountId}/promote`,
    {},
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function joinEpicPartyLobby({
  accessToken,
  epicPartyId,
  lobbyId,
  accountId,
  connectionId,
  displayName,
  config,
}: {
  accessToken: string
  epicPartyId: string
  lobbyId: string
  accountId: string
  connectionId: string
  displayName: string
  config?: {
    discoverability?: string
    join_confirmation?: boolean
    joinability?: string
    max_size?: number
  }
}) {
  return partyService.post(
    `/epic-parties/${epicPartyId}/lobbies/${lobbyId}/members/${accountId}/join`,
    {
      config: {
        discoverability: config?.discoverability ?? 'ALL',
        join_confirmation: config?.join_confirmation ?? false,
        joinability: config?.joinability ?? 'OPEN',
        max_size: config?.max_size ?? 16,
      },
      join_info: {
        connection: {
          id: connectionId,
          meta: {
            'urn:epic:conn:platform_s': 'WIN',
          },
        },
        meta: {
          CrossplayPreference_i: '1',
          SubGame_u: '1',
          'urn:epic:member:dn_s': displayName,
        },
      },
    },
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function patchPartyMeta({
  accessToken,
  partyId,
  revision,
  update,
  deleteKeys = [],
}: {
  accessToken: string
  partyId: string
  revision: number
  update: Record<string, string>
  deleteKeys?: string[]
}) {
  return partyService.patch(
    `/parties/${partyId}`,
    {
      meta: {
        delete: deleteKeys,
        update,
      },
      revision,
    },
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}

export function patchPartyMemberMeta({
  accessToken,
  partyId,
  accountId,
  revision,
  update,
  deleteKeys = [],
}: {
  accessToken: string
  partyId: string
  accountId: string
  revision: number
  update: Record<string, string>
  deleteKeys?: string[]
}) {
  return partyService.patch(
    `/parties/${partyId}/members/${accountId}/meta`,
    {
      delete: deleteKeys,
      revision,
      update,
    },
    {
      headers: {
        Authorization: `bearer ${accessToken}`,
      },
    },
  )
}
