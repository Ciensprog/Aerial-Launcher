import type { AccountData } from '../../../types/accounts'
import type {
  ServiceEventInteractionNotification,
  ServiceEventMemberConnected,
  ServiceEventMemberDisconnected,
  ServiceEventMemberExpired,
  ServiceEventMemberJoined,
  ServiceEventMemberKicked,
  ServiceEventMemberLeft,
  ServiceEventMemberStateUpdated,
  ServiceEventPartyInvite,
  ServiceEventPartyUpdated,
} from '../../../types/events'

import NodeCrypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import * as XMPP from 'stanza'

import {
  EventNotification,
  ServiceEvent,
} from '../../../config/fortnite/events'

const DEBUG_XMPP_LOGS = false

export class AccountService {
  private _accountId: string
  private account: AccountData
  private _loadRosterOnBind: boolean

  private _activeEvents: Array<string> = []
  private _event: EventEmitter

  private connection: XMPP.Agent

  constructor(config: {
    accessToken: string
    account: AccountData
    platform?: string
    autoConnect?: boolean
    loadRosterOnBind?: boolean
  }) {
    this._accountId = config.account.accountId
    this.account = config.account
    this._loadRosterOnBind = Boolean(config.loadRosterOnBind)
    this._event = new EventEmitter()

    const resourceHash = NodeCrypto.randomBytes(16)
      .toString('hex')
      .toUpperCase()
    const platform = config.platform ?? 'WIN'
    const serverUrl = 'prod.ol.epicgames.com'

    this.connection = XMPP.createClient({
      jid: `${this.account.accountId}@${serverUrl}`,
      server: serverUrl,
      transports: {
        websocket: `wss://xmpp-service-${serverUrl}`,
        bosh: false,
      },
      credentials: {
        host: serverUrl,
        username: this.account.accountId,
        password: config.accessToken,
      },
      resource: `V2:Fortnite:${platform}::${resourceHash}`,
    })

    this.connection.enableKeepAlive({
      interval: 30,
    })

    this.initEvents()

    if (config.autoConnect !== false) {
      this.connect()
    }
  }

  connect() {
    this.connection.connect()
  }

  get accountId() {
    return this._accountId
  }

  get JID() {
    return this.connection.jid
  }

  sendPresence(status: string, joininfodata: Record<string, unknown>) {
    return this.connection.sendPresence({
      status: JSON.stringify({
        Status: status || 'Playing Battle Royale',
        bIsPlaying: false,
        bIsJoinable: true,
        bHasVoiceSupport: false,
        SessionId: '',
        ProductName: 'Fortnite',
        Properties: {
          'party.joininfodata.286331153_j': joininfodata,
          FortBasicInfo_j: {
            homeBaseRating: 0,
          },
          FortLFG_I: '0',
          FortPartySize_i: 1,
          FortSubGame_i: 1,
          InUnjoinableMatch_b: false,
          FortGameplayStats_j: {
            state: '',
            playlist: 'None',
            numKills: 0,
            bFellToDeath: false,
          },
        },
      }),
      to: undefined,
      show: 'away',
    })
  }

  sendCustomPresence(
    status: string,
    onlineType: 'online' | 'away' | 'dnd' = 'online',
  ) {
    const show =
      onlineType === 'away'
        ? 'away'
        : onlineType === 'dnd'
          ? 'dnd'
          : undefined

    return this.connection.sendPresence({
      status: JSON.stringify({
        Status: status || 'Battle Royale Lobby',
        bIsPlaying: true,
        bIsJoinable: false,
        bHasVoiceSupport: false,
        SessionId: '',
        ProductName: 'Fortnite',
        Properties: {
          FortBasicInfo_j: {
            homeBaseRating: 0,
          },
          FortLFG_I: '0',
          FortPartySize_i: 1,
          FortSubGame_i: 1,
          InUnjoinableMatch_b: false,
          FortGameplayStats_j: {
            state: '',
            playlist: 'None',
            numKills: 0,
            bFellToDeath: false,
          },
        },
      }),
      to: undefined,
      ...(show ? { show } : {}),
    })
  }

  sendMinimalPresence(
    status: string,
    onlineType: 'online' | 'away' = 'online',
    useFutureTimestamp = false,
  ) {
    if (!this.connection?.sessionStarted) {
      throw new Error('xmpp_connection_not_started')
    }

    return this.connection.sendPresence({
      status: JSON.stringify({
        Status: status,
        bIsPlaying: false,
        bIsJoinable: false,
      }),
      show: onlineType === 'away' ? 'away' : undefined,
      ...(useFutureTimestamp
        ? { delay: { timestamp: new Date('9999-12-31T23:59:59.999Z') } }
        : {}),
    })
  }

  resetMinimalPresence() {
    if (!this.connection?.sessionStarted) {
      throw new Error('xmpp_connection_not_started')
    }

    return this.connection.sendPresence({
      status: JSON.stringify({
        Status: '',
        bIsPlaying: false,
        bIsJoinable: false,
      }),
    })
  }

  destroy() {
    this.emit(ServiceEvent.DESTROY)

    this.connection.removeAllListeners()
    /**
     * If the socket is still connecting, ws reports "WebSocket was closed
     * before the connection was established". Nothing to handle: we are
     * closing it on purpose.
     */
    const emitter = this.connection as unknown as NodeJS.EventEmitter

    emitter.on('error', () => {})

    try {
      this.connection.disconnect()
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (error) {
      //
    }

    this._activeEvents = []
    this._event.removeAllListeners()
  }

  emit<Value>(eventName: EventNotification | ServiceEvent, value?: Value) {
    if (!this._activeEvents.includes(eventName)) {
      return
    }

    this._event.emit(eventName, value)
  }

  /**
   * Base Events
   */

  onConnected(callback: () => void) {
    this.checkOrRegisterEvent(ServiceEvent.CONNECTED, callback)
  }

  onDisconnected(callback: () => void) {
    this.checkOrRegisterEvent(ServiceEvent.DISCONNECTED, callback)
  }

  onDestroy(callback: () => void) {
    this.checkOrRegisterEvent(ServiceEvent.DESTROY, callback)
  }

  onceSessionStarted(callback: () => void) {
    if (this.connection.sessionStarted) {
      callback()
      return
    }

    if (!this._activeEvents.includes(ServiceEvent.SESSION_STARTED)) {
      this._activeEvents.push(ServiceEvent.SESSION_STARTED)
    }

    this._event.once(ServiceEvent.SESSION_STARTED, callback)
  }

  /**
   * Available Events
   */

  onMemberConnected(
    callback: (value: ServiceEventMemberConnected) => void,
  ) {
    this.checkOrRegisterEvent(EventNotification.MEMBER_CONNECTED, callback)
  }

  onMemberDisconnected(
    callback: (value: ServiceEventMemberDisconnected) => void,
  ) {
    this.checkOrRegisterEvent(
      EventNotification.MEMBER_DISCONNECTED,
      callback,
    )
  }

  onMemberExpired(callback: (value: ServiceEventMemberExpired) => void) {
    this.checkOrRegisterEvent(EventNotification.MEMBER_EXPIRED, callback)
  }

  onMemberJoined(callback: (value: ServiceEventMemberJoined) => void) {
    this.checkOrRegisterEvent(EventNotification.MEMBER_JOINED, callback)
  }

  onMemberKicked(callback: (value: ServiceEventMemberKicked) => void) {
    this.checkOrRegisterEvent(EventNotification.MEMBER_KICKED, callback)
  }

  onMemberLeft(callback: (value: ServiceEventMemberLeft) => void) {
    this.checkOrRegisterEvent(EventNotification.MEMBER_LEFT, callback)
  }

  onMemberStateUpdated(
    callback: (value: ServiceEventMemberStateUpdated) => void,
  ) {
    this.checkOrRegisterEvent(
      EventNotification.MEMBER_STATE_UPDATED,
      callback,
    )
  }

  onPartyUpdated(callback: (value: ServiceEventPartyUpdated) => void) {
    this.checkOrRegisterEvent(EventNotification.PARTY_UPDATED, callback)
  }

  onPartyInvite(callback: (value: ServiceEventPartyInvite) => void) {
    this.checkOrRegisterEvent(EventNotification.PING, callback)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onGenericMessage(callback: (value: any) => void) {
    this.checkOrRegisterEvent(EventNotification.GENERIC_MESSAGE, callback)
  }

  /**
   * Private
   */

  private checkOrRegisterEvent<
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    CallbackFunction extends (...args: Array<any>) => void,
  >(
    eventName: EventNotification | ServiceEvent,
    callback: CallbackFunction,
  ) {
    if (this._activeEvents.includes(eventName)) {
      return
    }

    this._activeEvents.push(eventName)
    this._event.on(
      eventName,
      typeof callback === 'function' ? callback : () => {},
    )
  }

  private initEvents() {
    const boundStartedAt = Date.now()
    const shortAcc = `${this._accountId.slice(0, 8)}...`

    this.connection.on('session:bound', async () => {
    
    if (DEBUG_XMPP_LOGS) {
      console.log(
        `[XMPP] acc=${shortAcc} event=session:bound t=+${Date.now() - boundStartedAt}ms`,
      )}

      if (!this._loadRosterOnBind) {
        return
      }

      try {
        const roster = await this.connection.getRoster()
    if (DEBUG_XMPP_LOGS) {
        console.log(
          `[XMPP] acc=${shortAcc} event=roster_loaded items=${roster.items?.length ?? 0} t=+${Date.now() - boundStartedAt}ms`,
        )}
    
      } catch (error) {
    if (DEBUG_XMPP_LOGS) {
        console.warn(
          `[XMPP] acc=${shortAcc} event=roster_error message=${error instanceof Error ? error.message : 'unknown'}`,
        )}
      }
    })

    this.connection.on('presence', (pres) => {
      const fromAccountId = pres.from?.split('@')[0]
      if (fromAccountId !== this._accountId) {
        return
      }

      let parsedStatus: string | undefined
      try {
        parsedStatus = JSON.parse(pres.status || '').Status
      } catch {
        // Ignore non-JSON status payloads
      }

      const delayStamp =
        pres.delay?.timestamp instanceof Date
          ? pres.delay.timestamp.toISOString()
          : String(pres.delay?.timestamp ?? 'none')
      
    if (DEBUG_XMPP_LOGS) {
      console.log(
        `[XMPP] acc=${shortAcc} event=own_presence_echo type=${pres.type ?? 'available'} show=${pres.show ?? 'online'} statusLen=${parsedStatus?.length ?? 0} delay=${delayStamp}`,
      )}
    })

    this.connection.once('session:started', () => {
    if (DEBUG_XMPP_LOGS) {
      console.log(
        `[XMPP] acc=${shortAcc} event=session:started t=+${Date.now() - boundStartedAt}ms`,
      )}
    
      this.emit(ServiceEvent.SESSION_STARTED)
    })

    this.connection.on('disconnected', () => {
      this.emit(ServiceEvent.DISCONNECTED)
    })

    this.connection.on('auth:failed', () => {
      this.emit(ServiceEvent.DISCONNECTED)
    })

    this.connection.on('stream:error', () => {
      this.emit(ServiceEvent.DISCONNECTED)
    })

    this.connection.on('connected', () => {
      this.emit(ServiceEvent.CONNECTED)
    })

    this.connection.on('message', (message) => {
      if (
        (message.type && message.type !== 'normal') ||
        !message.body ||
        message.from !== 'xmpp-admin@prod.ol.epicgames.com'
      ) {
        return
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let body: any = {}

      try {
        body = JSON.parse(message.body)

        // eslint-disable-next-line @typescript-eslint/no-unused-vars
      } catch (error) {
        //
      }

      if (Object.keys(body).length <= 0) {
        return
      }

      try {
        switch (body?.type) {
          case EventNotification.MEMBER_CONNECTED:
            this.emit<ServiceEventMemberConnected>(
              EventNotification.MEMBER_CONNECTED,
              body,
            )
            break
          case EventNotification.MEMBER_DISCONNECTED:
            this.emit<ServiceEventMemberDisconnected>(
              EventNotification.MEMBER_DISCONNECTED,
              body,
            )
            break
          case EventNotification.MEMBER_EXPIRED:
            this.emit<ServiceEventMemberExpired>(
              EventNotification.MEMBER_EXPIRED,
              body,
            )
            break
          case EventNotification.MEMBER_JOINED:
            this.emit<ServiceEventMemberJoined>(
              EventNotification.MEMBER_JOINED,
              body,
            )
            break
          case EventNotification.MEMBER_KICKED:
            this.emit<ServiceEventMemberKicked>(
              EventNotification.MEMBER_KICKED,
              body,
            )
            break
          case EventNotification.MEMBER_LEFT:
            this.emit<ServiceEventMemberLeft>(
              EventNotification.MEMBER_LEFT,
              body,
            )
            break
          case EventNotification.MEMBER_STATE_UPDATED:
            this.emit<ServiceEventMemberStateUpdated>(
              EventNotification.MEMBER_STATE_UPDATED,
              body,
            )
            break
          case EventNotification.PARTY_UPDATED:
            this.emit<ServiceEventPartyUpdated>(
              EventNotification.PARTY_UPDATED,
              body,
            )
            break
          case EventNotification.PING:
            this.emit<ServiceEventPartyInvite>(
              EventNotification.PING,
              body,
            )
            break
          case EventNotification.INTERACTION_NOTIFICATION:
            this.emit<ServiceEventInteractionNotification>(
              EventNotification.INTERACTION_NOTIFICATION,
              body,
            )
            break
        }

        // eslint-disable-next-line @typescript-eslint/no-unused-vars
      } catch (error) {
        //
      }

      this.emit(EventNotification.GENERIC_MESSAGE, body)
    })
  }
}