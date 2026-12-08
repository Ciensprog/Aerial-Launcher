import { fortniteEOSDeploymentId } from '../../config/fortnite/app'
import { epicPartyService } from '../config/epic-party'

export type EOSEpicTokenResponse = {
  access_token: string
  expires_in: number
  expires_at: string
  token_type: string
  account_id: string
  client_id: string
  application_id: string
  deployment_id?: string
  scope?: string
}

export type EpicPartyConnection = {
  id: string
  deployment_id?: string
  is_first_party?: boolean
  meta?: Record<string, unknown>
}

export type EpicPartyObject = {
  id?: string
  party_id?: string
  party_lead?: string
  config?: {
    joinability?: string
    max_size?: number
  }
  members?: Array<{
    account_id?: string
    meta?: Record<string, unknown>
    connections?: Array<EpicPartyConnection>
  }>
}

export type EpicPartyUserInfoResponse = {
  current?: EpicPartyObject | null
  invites?: Array<unknown>
  join_requests?: Array<unknown>
}

export function getEOSEpicToken({
  exchangeCode,
  clientAuth,
}: {
  exchangeCode: string
  clientAuth: string
}) {
  const body = new URLSearchParams({
    grant_type: 'exchange_code',
    exchange_code: exchangeCode,
    deployment_id: fortniteEOSDeploymentId,
    scope: 'basic_profile friends_list presence',
  })

  return epicPartyService.post<EOSEpicTokenResponse>(
    '/epic/oauth/v2/token',
    body.toString(),
    {
      headers: {
        Authorization: `Basic ${clientAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
  )
}

export function queryEpicPartyUserInfo({
  epicAccessToken,
  accountId,
  basePrefix = '/epic/party/internal',
  withDeployment = false,
}: {
  epicAccessToken: string
  accountId: string
  basePrefix?: '/epic/party/internal' | '/epic/party'
  withDeployment?: boolean
}) {
  const path = withDeployment
    ? `${basePrefix}/v2/${fortniteEOSDeploymentId}/users/${accountId}`
    : `${basePrefix}/v2/users/${accountId}`

  return epicPartyService.get<EpicPartyUserInfoResponse>(path, {
    headers: {
      Authorization: `Bearer ${epicAccessToken}`,
    },
  })
}

export function createEpicParty({
  epicAccessToken,
  body = {
    config: {
      joinability: 'OPEN',
      max_size: 16,
    },
    meta: {},
  },
  basePrefix = '/epic/party/internal',
}: {
  epicAccessToken: string
  body?: Record<string, unknown>
  basePrefix?: '/epic/party/internal' | '/epic/party'
}) {
  return epicPartyService.post<EpicPartyObject>(
    `${basePrefix}/v2/parties`,
    body,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function joinEpicParty({
  epicAccessToken,
  partyId,
  accountId,
  body = {},
  basePrefix = '/epic/party/internal',
}: {
  epicAccessToken: string
  partyId: string
  accountId: string
  body?: Record<string, unknown>
  basePrefix?: '/epic/party/internal' | '/epic/party'
}) {
  return epicPartyService.post(
    `${basePrefix}/v2/parties/${partyId}/members/${accountId}/join`,
    body,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function sendEpicPartyInvite({
  epicAccessToken,
  inviteeId,
  inviterId,
  body = {},
  auto,
  basePrefix = '/epic/party/internal',
}: {
  epicAccessToken: string
  inviteeId: string
  inviterId: string
  body?: Record<string, unknown>
  /**
   * `?auto=` query (documented in PartyService/V2/Party/Invite.md). Omitted
   * unless set, so existing callers keep their current behaviour.
   */
  auto?: boolean
  basePrefix?: '/epic/party/internal' | '/epic/party'
}) {
  return epicPartyService.post(
    `${basePrefix}/v2/users/${inviteeId}/invites/${inviterId}`,
    body,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
      ...(auto !== undefined ? { params: { auto } } : {}),
    },
  )
}

export function removeEpicPartyMember({
  epicAccessToken,
  partyId,
  leaverId,
  basePrefix = '/epic/party/internal',
}: {
  epicAccessToken: string
  partyId: string
  leaverId: string
  basePrefix?: '/epic/party/internal' | '/epic/party'
}) {
  return epicPartyService.delete(
    `${basePrefix}/v2/parties/${partyId}/members/${leaverId}`,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function queryEpicPresence({
  epicAccessToken,
  namespace,
  accountId,
  basePrefix = '/epic/presence',
}: {
  epicAccessToken: string
  namespace: string
  accountId: string
  basePrefix?: '/epic/presence' | '/epic/presence/internal'
}) {
  return epicPartyService.get(
    `${basePrefix}/v1/${encodeURIComponent(namespace)}/${accountId}/presence`,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function setEpicPresence({
  epicAccessToken,
  namespace,
  accountId,
  connectionId,
  connId,
  basePrefix = '/epic/presence',
  body,
}: {
  epicAccessToken: string
  namespace: string
  accountId: string
  connectionId: string
  connId?: string
  basePrefix?: '/epic/presence' | '/epic/presence/internal'
  body?: Record<string, unknown>
}) {
  const payload = body ?? {
    status: 'online',
    activity: {
      value: '',
    },
    props: {},
    conn: {
      id: connId ?? connectionId,
      props: {},
    },
  }

  return epicPartyService.patch(
    `${basePrefix}/v1/${encodeURIComponent(namespace)}/${accountId}/presence/${encodeURIComponent(connectionId)}`,
    payload,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function deleteEpicPresence({
  epicAccessToken,
  namespace,
  accountId,
  connectionId,
  basePrefix = '/epic/presence',
}: {
  epicAccessToken: string
  namespace: string
  accountId: string
  connectionId: string
  basePrefix?: '/epic/presence' | '/epic/presence/internal'
}) {
  return epicPartyService.delete(
    `${basePrefix}/v1/${encodeURIComponent(namespace)}/${accountId}/presence/${encodeURIComponent(connectionId)}`,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function inviteEpicPartyMember({
  epicAccessToken,
  partyId,
  accountId,
  body = { meta: {} },
}: {
  epicAccessToken: string
  partyId: string
  accountId: string
  body?: Record<string, unknown>
}) {
  return epicPartyService.post(
    `/epic/party/internal/v2/parties/${partyId}/invites/${accountId}`,
    body,
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function promoteEpicPartyMember({
  epicAccessToken,
  partyId,
  accountId,
}: {
  epicAccessToken: string
  partyId: string
  accountId: string
}) {
  return epicPartyService.post(
    `/epic/party/internal/v2/parties/${partyId}/members/${accountId}/promote`,
    {},
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}

export function connectEpicPartyMember({
  epicAccessToken,
  deploymentId,
  partyId,
  accountId,
  connectionId,
  yieldLeadership = false,
}: {
  epicAccessToken: string
  deploymentId: string
  partyId: string
  accountId: string
  connectionId: string
  yieldLeadership?: boolean
}) {
  return epicPartyService.post(
    `/epic/party/v2/${deploymentId}/parties/${partyId}/members/${accountId}/connect`,
    {
      connection_id: connectionId,
      yield_leadership: yieldLeadership,
    },
    {
      headers: {
        Authorization: `Bearer ${epicAccessToken}`,
      },
    },
  )
}
