import type { AccountData } from '../../types/accounts'

import { ElectronAPIEventKeys } from '../../config/constants/main-process'

import { AccountsManager } from '../startup/accounts'
import { MainWindow } from '../startup/windows/main'

import { getAccessTokenUsingDeviceAuth } from '../../services/endpoints/oauth'

export type DeviceAuthCheckStatus = 'ok' | 'invalid' | 'error'

export type DeviceAuthCheckResult = {
  accountId: string
  status: DeviceAuthCheckStatus
  message: string | null
}

const CONCURRENCY = 3

/**
 * Asks Epic for a fresh token with each account's saved device auth.
 * "invalid" = Epic refused the device auth (deleted, password changed,
 * account banned...): the account has to be added again.
 * "error" = could not tell (network, rate limit, Epic down).
 * Only runs when the user presses the button.
 */
export class DeviceAuthCheck {
  static async checkAll(): Promise<Array<DeviceAuthCheckResult>> {
    const accounts = [...AccountsManager.getAccounts().values()]
    const results: Array<DeviceAuthCheckResult> = []
    let index = 0

    const worker = async () => {
      while (index < accounts.length) {
        const account = accounts[index++]

        if (account) {
          results.push(await DeviceAuthCheck.checkOne(account))
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, accounts.length) }, worker),
    )

    return results
  }

  static async checkOne(account: AccountData): Promise<DeviceAuthCheckResult> {
    try {
      const response = await getAccessTokenUsingDeviceAuth(account)
      const accessToken = response.data.access_token ?? null

      if (!accessToken) {
        return {
          accountId: account.accountId,
          status: 'error',
          message: 'Epic did not return a token.',
        }
      }

      // Keep the fresh token instead of throwing it away
      const data = {
        accessToken,
        displayName: response.data.displayName ?? account.displayName,
      }

      AccountsManager.syncAccount(account.accountId, data)
      MainWindow.instance.webContents.send(
        ElectronAPIEventKeys.SyncAccessToken,
        { data, accountId: account.accountId },
      )

      return { accountId: account.accountId, status: 'ok', message: null }
    } catch (error) {
      const response = (
        error as {
          response?: {
            status?: number
            data?: { errorCode?: string; errorMessage?: string }
          }
        }
      ).response
      const status = response?.status
      const errorCode = response?.data?.errorCode ?? ''

      // 400 invalid_account_credentials / 401 / 403 / 404 = the saved
      // device auth is no longer accepted
      const isInvalid =
        status === 400 ||
        status === 401 ||
        status === 403 ||
        status === 404 ||
        errorCode.includes('invalid_account_credentials')

      return {
        accountId: account.accountId,
        status: isInvalid ? 'invalid' : 'error',
        message: [
          response?.data?.errorMessage ??
            (error as Error)?.message ??
            'Unknown error',
          errorCode ? `(${errorCode})` : null,
        ]
          .filter(Boolean)
          .join(' '),
      }
    }
  }
}
