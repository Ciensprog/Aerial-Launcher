import { ipcRenderer } from 'electron'
import type {
  BuyOfferPayload,
  LlamaOpenSettings,
} from '../core/stw-shop'

export function stwShopGetData(accountId?: string) {
  return ipcRenderer.invoke('stw-shop:get-data', accountId)
}

export function stwShopGetBulkBalances(
  accountIds: string[],
  activeEventTicketId?: string | null,
) {
  return ipcRenderer.invoke(
    'stw-shop:get-bulk-balances',
    accountIds,
    activeEventTicketId,
  )
}

export function stwShopBuyOffers(accountId: string, offers: BuyOfferPayload[]) {
  return ipcRenderer.invoke('stw-shop:buy-offers', accountId, offers)
}

export function stwShopBuyOffersBulk(
  accountIds: string[],
  offers: BuyOfferPayload[],
) {
  return ipcRenderer.invoke('stw-shop:buy-offers-bulk', accountIds, offers)
}

export function stwShopOpenLlamas(
  accountId: string,
  itemIds: string[] | null,
  count: number | null,
  settings?: LlamaOpenSettings,
) {
  return ipcRenderer.invoke(
    'stw-shop:open-llamas',
    accountId,
    itemIds,
    count,
    settings,
  )
}

export function stwShopOpenLlamasBulk(
  accountIds: string[],
  settings?: LlamaOpenSettings,
  allowedGroupKeys?: string[] | null,
) {
  return ipcRenderer.invoke(
    'stw-shop:open-llamas-bulk',
    accountIds,
    settings,
    allowedGroupKeys,
  )
}