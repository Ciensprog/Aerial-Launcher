/* eslint-disable @typescript-eslint/no-explicit-any -- untyped MCP/catalog JSON */
import { AccountsManager } from '../startup/accounts'
import { DataDirectory } from '../startup/data-directory'
import { Authentication } from './authentication'
import { shopAssets } from './shop-assets'
import { getCatalog } from '../../services/endpoints/storefront'
import {
  getQueryProfile,
  getQueryProfileCollectionBookPeople,
  getQueryProfileCollectionBookSchematics,
  getQueryProfileMainProfile,
  openCardPack,
  populatePrerolledOffers,
  purchaseCatalogEntry,
  recycleItemBatch,
  setItemFavoriteStatusBatch,
} from '../../services/endpoints/mcp'

export type ItemRarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic'

export type RecycleRarityOption =
  | 'None'
  | 'Common'
  | 'Uncommon'
  | 'Rare'
  | 'Epic'
  | 'Legendary'
  | 'All'

export type RecycleCategory =
  | 'heroes'
  | 'weapons'
  | 'traps'
  | 'defenders'
  | 'survivors'

export interface LlamaOpenSettings {
  recycle: boolean
  recycleRarities: Record<RecycleCategory, RecycleRarityOption>
  checkSixthPerks: boolean
  checkCollectionBook: boolean
  keepOneCopy: boolean
}

export interface XrayContentItem {
  templateId: string
  name: string
  rarity: ItemRarity
  quantity: number
  imageUrl: string | null
}

export interface ShopBalanceItem {
  id: string
  name: string
  quantity: number
  imageUrl: string | null
}

export interface ShopOfferItem {
  offerId: string
  title: string
  category: string
  rarity: ItemRarity
  grantQuantity: number
  price: number
  currency: string
  currencyType: string
  currencySubType: string
  currencyImageUrl: string | null
  limit: number
  remaining: number | null
  templateId: string
  imageUrl: string | null
  isLlama: boolean
  xrayContents: XrayContentItem[]
}

export interface UnopenedLlamaItem {
  groupKey: string
  itemIds: string[]
  name: string
  rarity: ItemRarity
  isChoice: boolean
  quantity: number
  imageUrl: string | null
}

export interface BulkAccountLlamaSummary {
  accountId: string
  displayName: string
  totalLlamas: number
  groupCounts: Record<string, number>
}

export interface BulkShopOverview {
  balances: ShopBalanceItem[]
  accountCount: number
  llamas: UnopenedLlamaItem[]
  accountLlamas: BulkAccountLlamaSummary[]
  logs: string[]
}

export interface StwShopData {
  accounts: Array<{ accountId: string; displayName: string }>
  selectedAccountId: string | null
  balances: ShopBalanceItem[]
  allCurrencies: Record<string, number>
  activeEventTicketId: string | null
  exchange: {
    eventItems: ShopOfferItem[]
    weeklyItems: ShopOfferItem[]
    xrayLlamas: ShopOfferItem[]
    eventLlamas: ShopOfferItem[]
  }
  llamas: UnopenedLlamaItem[]
  error: string | null
  logs: string[]
}

export interface BuyOfferPayload {
  offerId: string
  currencyType: string
  currencySubType: string
  expectedTotalPrice: number
  purchaseQuantity?: number
  /**
   * Price of ONE unit. Used for the 1-by-1 purchase loop; dividing the total
   * could round to a price the server rejects.
   */
  unitPrice?: number
}

export interface BulkBuyResult {
  totalAccounts: number
  successPurchases: number
  skippedAccountsOutOfFunds: number
  failedPurchases: number
  error: string | null
  logs: string[]
}

export interface OpenLlamasResult {
  openedCount: number
  autoChoicesResolved: number
  recycledCount: number
  favoritedCount: number
  failedCount: number
  error: string | null
  logs: string[]
}

export interface BulkOpenLlamasResult {
  totalAccounts: number
  accountsProcessed: number
  openedCount: number
  autoChoicesResolved: number
  recycledCount: number
  favoritedCount: number
  failedCount: number
  error: string | null
  logs: string[]
}

const RARITY_RANK: Record<ItemRarity, number> = {
  mythic: 6,
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
}

const DEFAULT_LLAMA_OPEN_SETTINGS: LlamaOpenSettings = {
  recycle: false,
  recycleRarities: {
    heroes: 'None',
    weapons: 'None',
    traps: 'None',
    defenders: 'None',
    survivors: 'None',
  },
  checkSixthPerks: true,
  checkCollectionBook: true,
  keepOneCopy: false,
}

const RECYCLE_RARITY_MAX_RANK: Record<RecycleRarityOption, number> = {
  None: 0,
  Common: 1,
  Uncommon: 2,
  Rare: 3,
  Epic: 4,
  Legendary: 5,
  All: 6,
}

const LLAMA_NAME_REGEX =
  /llama|piñata|pinata|loot truck|troll truck|smorgasbord/i

const CARD_REWARD_PACK_REGEX =
  /\b(schematic|hero|survivor|defender|trap|weapon|shotgun|assault|pistol|sniper|melee|sword|axe|hardware|spear|scythe|club|bow|launcher|smg|lead|choice|cache|voucher)\b/i

function createLogger() {
  const logs: string[] = []
  const push = (message: string) => {
    const now = new Date()
    const ts = now.toTimeString().slice(0, 8)
    logs.push(`[${ts}] ${message}`)
  }
  return { logs, push }
}

function normalizeCurrencyKey(raw: string): string {
  const lower = (raw || '').toLowerCase()
  return lower.includes(':') ? lower.split(':').pop() || lower : lower
}

function requiresSinglePurchaseLoop(offer: BuyOfferPayload): boolean {
  const currencyKey = normalizeCurrencyKey(
    offer.currencySubType || offer.currencyType,
  )
  return (
    currencyKey.includes('xrayllama') ||
    currencyKey.includes('voucher_cardpack_bronze')
  )
}

function getUnitPrice(offer: BuyOfferPayload, totalQty: number): number {
  if (typeof offer.unitPrice === 'number' && Number.isFinite(offer.unitPrice)) {
    return offer.unitPrice
  }

  return totalQty > 0
    ? Math.round(offer.expectedTotalPrice / totalQty)
    : offer.expectedTotalPrice
}

/**
 * Runs `task` over `items` with at most `limit` running at the same time.
 * Scanning many accounts at once can hit Epic's rate limits (HTTP 429).
 */
async function mapWithConcurrency<T, R>(
  items: Array<T>,
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<Array<R>> {
  const results: Array<R> = new Array(items.length)
  let next = 0

  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await task(items[index])
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  )

  return results
}

const BULK_SCAN_CONCURRENCY = 4

function isUnsupportedMultiLlamaError(errMsg: string): boolean {
  const lower = errMsg.toLowerCase()
  return (
    lower.includes('preroll llama') ||
    lower.includes('quantity other than 1')
  )
}

function detectRarity(text: string): ItemRarity {
  const lower = text.toLowerCase()
  if (/(^|[_:\s-])(ur|er)([_:\s-]|$)|mythic|myth0/.test(lower)) return 'mythic'
  if (/(^|[_:\s-])sr([_:\s-]|$)|legendary/.test(lower)) return 'legendary'
  if (/(^|[_:\s-])vr([_:\s-]|$)|epic/.test(lower)) return 'epic'
  if (/(^|[_:\s-])r([_:\s-]|$)|rare/.test(lower)) return 'rare'
  if (/(^|[_:\s-])uc([_:\s-]|$)|uncommon/.test(lower)) return 'uncommon'
  return 'common'
}

function detectCategory(templateId: string, isLlama: boolean): string {
  if (isLlama) return 'CARD PACK'
  const prefix = templateId.split(':')[0]?.toLowerCase() || ''
  if (prefix === 'schematic') return 'SCHEMATIC'
  if (prefix === 'hero') return 'HERO'
  if (prefix === 'worker') return 'SURVIVOR'
  if (prefix === 'defender') return 'DEFENDER'
  if (prefix === 'cardpack') return 'CARD PACK'
  return 'ITEM'
}

function formatCurrency(
  currencyType?: string,
  subType?: string,
  itemTitle?: string,
  isLlama = false,
): string {
  const raw = (subType || currencyType || '').toLowerCase()
  if (raw.includes('eventcurrency_scaling')) return 'Gold'
  if (raw.includes('xrayllama')) return 'X-Ray Tickets'
  if (raw.includes('mtx')) return 'V-Bucks'
  if (raw.includes('eventcurrency')) return 'Event Tickets'

  if (isLlama && itemTitle) {
    const cleanTitle = itemTitle.replace(/\s+token$/i, '').trim()
    return `${cleanTitle} Token`
  }

  return subType?.split(':').pop() || currencyType || 'Free'
}

function formatTemplateName(templateId: string): string {
  const raw = templateId.includes(':') ? templateId.split(':')[1] : templateId
  return raw
    .replace(/^cardpack_/i, '')
    .replace(/^sid_|^hid_|^did_|^wid_|^tid_|^reagent_/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function getMetaValue(entry: any, targetKey: string): string | null {
  const lowerKey = targetKey.toLowerCase()

  if (entry?.meta && typeof entry.meta === 'object') {
    for (const [k, v] of Object.entries(entry.meta)) {
      if (k.toLowerCase() === lowerKey && v !== undefined && v !== null) {
        return String(v)
      }
    }
  }

  if (Array.isArray(entry?.metaInfo)) {
    for (const pair of entry.metaInfo) {
      if (
        typeof pair?.key === 'string' &&
        pair.key.toLowerCase() === lowerKey &&
        pair.value !== undefined &&
        pair.value !== null
      ) {
        return String(pair.value)
      }
    }
  }

  return null
}

function extractOfferLimit(entry: any): number {
  const directLimits = [
    entry?.dailyLimit,
    entry?.weeklyLimit,
    entry?.monthlyLimit,
  ]
  for (const val of directLimits) {
    const num = Number(val)
    if (Number.isFinite(num) && num > 0) return num
  }

  const metaKeys = [
    'EventLimit',
    'DailyLimit',
    'WeeklyLimit',
    'MonthlyLimit',
    'PurchaseLimit',
  ]
  for (const key of metaKeys) {
    const raw = getMetaValue(entry, key)
    if (raw !== null) {
      const num = Number(raw)
      if (Number.isFinite(num) && num > 0) return num
    }
  }

  return -1
}

function extractPurchasedMap(
  campaignProfile: any,
  commonCoreProfile: any,
): Map<string, number> {
  const map = new Map<string, number>()

  const addCount = (offerId: string, count: unknown) => {
    const num = Number(count)
    if (!offerId || !Number.isFinite(num) || num <= 0) return
    map.set(offerId, Math.max(map.get(offerId) ?? 0, num))
  }

  for (const profile of [campaignProfile, commonCoreProfile]) {
    const stats = profile?.stats?.attributes
    const buckets = [
      stats?.daily_purchases?.purchaseList,
      stats?.weekly_purchases?.purchaseList,
      stats?.monthly_purchases?.purchaseList,
    ]
    for (const list of buckets) {
      if (!list || typeof list !== 'object') continue
      for (const [offerId, count] of Object.entries(list)) {
        addCount(offerId, count)
      }
    }

    const items = profile?.items
    if (!items || typeof items !== 'object') continue
    for (const item of Object.values(items) as any[]) {
      const tid = String(item?.templateId || '').toLowerCase()
      if (!tid.startsWith('eventpurchasetracker:')) continue

      const eventPurchases = item?.attributes?.event_purchases
      if (!eventPurchases || typeof eventPurchases !== 'object') continue

      for (const [key, val] of Object.entries(eventPurchases)) {
        if (typeof val === 'number') {
          addCount(key, val)
        } else if (val && typeof val === 'object') {
          for (const [offerId, count] of Object.entries(val)) {
            addCount(offerId, count)
          }
        }
      }
    }
  }

  return map
}

function extractFulfillmentCounts(
  commonCoreProfile: any,
  campaignProfile: any,
): Map<string, number> {
  const map = new Map<string, number>()

  for (const profile of [commonCoreProfile, campaignProfile]) {
    const counts = profile?.stats?.attributes?.in_app_purchases?.fulfillmentCounts
    if (!counts || typeof counts !== 'object') continue

    for (const [id, count] of Object.entries(counts)) {
      const num = Number(count)
      if (!id || !Number.isFinite(num) || num <= 0) continue
      const key = id.toLowerCase()
      map.set(key, Math.max(map.get(key) ?? 0, num))
    }
  }

  return map
}

function isLlamaOfferFulfillmentBlocked(
  entry: any,
  fulfillmentCounts: Map<string, number>,
  price: number,
): boolean {
  if (Array.isArray(entry?.requirements)) {
    for (const req of entry.requirements) {
      const reqType = String(req?.requirementType || '').toLowerCase()
      const reqId = String(req?.requiredId || '').toLowerCase()
      if (!reqId) continue

      const owned = fulfillmentCounts.get(reqId) ?? 0
      const minQty = Math.max(1, Number(req?.minQuantity ?? 1))

      if (reqType === 'denyonfulfillment' && owned >= minQty) {
        return true
      }
      if (reqType === 'requirefulfillment' && owned < minQty) {
        return true
      }
    }
  }

  if (price === 0 && Array.isArray(entry?.fulfillmentIds)) {
    for (const id of entry.fulfillmentIds) {
      const owned = fulfillmentCounts.get(String(id || '').toLowerCase()) ?? 0
      if (owned > 0) return true
    }
  }

  return false
}

function extractAllCurrencies(
  campaignItems: Record<string, any>,
  commonCoreItems: Record<string, any> = {},
): Record<string, number> {
  const map: Record<string, number> = {}

  const addItem = (item: any) => {
    const tid = String(item?.templateId || '').toLowerCase()
    if (!tid) return
    const qty = Number(item?.quantity ?? 0)
    if (!Number.isFinite(qty) || qty <= 0) return

    if (
      tid.startsWith('accountresource:') ||
      tid.startsWith('currency:') ||
      tid.startsWith('token:')
    ) {
      const shortKey = normalizeCurrencyKey(tid)
      map[shortKey] = (map[shortKey] ?? 0) + qty
      if (tid.startsWith('currency:mtx')) {
        map['mtxcurrency'] = (map['mtxcurrency'] ?? 0) + qty
      }
    }
  }

  for (const item of Object.values(campaignItems)) addItem(item)
  for (const item of Object.values(commonCoreItems)) addItem(item)

  return map
}

function buildBalancesFromTotals(
  totals: Map<string, number>,
  preferredEventTicketId?: string | null,
): { balances: ShopBalanceItem[]; activeEventTicketId: string | null } {
  const buildBalance = (
    templateId: string,
    fallbackName: string,
    isLlamaCurrency = false,
  ): ShopBalanceItem => {
    const lower = templateId.toLowerCase()
    const meta = shopAssets.getItemMeta(templateId)?.meta
    return {
      id: lower,
      name: meta?.name || fallbackName,
      quantity: totals.get(lower) ?? 0,
      imageUrl:
        shopAssets.resolveItemImage(templateId) ||
        shopAssets.resolveCurrencyImage(templateId, isLlamaCurrency),
    }
  }

  const balances: ShopBalanceItem[] = [
    buildBalance('AccountResource:eventcurrency_scaling', 'Gold', false),
    buildBalance('AccountResource:currency_xrayllama', 'X-Ray Tickets', true),
  ]

  const activeEventTicketId =
    preferredEventTicketId?.toLowerCase() ||
    [...totals.entries()].find(
      ([tid, qty]) =>
        tid.includes('eventcurrency_') &&
        !tid.includes('eventcurrency_scaling') &&
        qty > 0,
    )?.[0] ||
    null

  if (activeEventTicketId) {
    balances.push(buildBalance(activeEventTicketId, 'Event Tickets', true))
  }

  balances.push(
    buildBalance('AccountResource:voucher_cardpack_bronze', 'Llama Token', true),
  )

  return { balances, activeEventTicketId }
}

function extractBalances(
  campaignItems: Record<string, any>,
  eventLlamas: ShopOfferItem[],
): { balances: ShopBalanceItem[]; activeEventTicketId: string | null } {
  const totals = new Map<string, number>()

  for (const item of Object.values(campaignItems)) {
    const tid = String(item?.templateId || '').toLowerCase()
    if (!tid.startsWith('accountresource:')) continue
    const qty = Number(item?.quantity ?? 0)
    if (!Number.isFinite(qty)) continue
    totals.set(tid, (totals.get(tid) ?? 0) + qty)
  }

  const shopEventTicketId =
    eventLlamas.find((l) => {
      const sub = l.currencySubType.toLowerCase()
      return (
        sub.includes('eventcurrency') && !sub.includes('eventcurrency_scaling')
      )
    })?.currencySubType || null

  return buildBalancesFromTotals(totals, shopEventTicketId)
}

function extractPrerollMap(
  campaignItems: Record<string, any>,
): Map<string, XrayContentItem[]> {
  const map = new Map<string, XrayContentItem[]>()
  for (const item of Object.values(campaignItems)) {
    const templateId = String(item?.templateId || '')
    if (!templateId.startsWith('PrerollData:')) continue
    const offerId = item?.attributes?.offerId
    const rawItems: any[] = item?.attributes?.items || []
    if (!offerId || !Array.isArray(rawItems)) continue

    map.set(
      offerId,
      rawItems.map((entry) => {
        const tid = String(entry?.itemType || '')
        const itemLookup = shopAssets.getItemMeta(tid)
        const rarity = itemLookup?.exact
          ? itemLookup.meta.rarity
          : detectRarity(tid)

        return {
          templateId: tid,
          name: itemLookup?.meta.name || formatTemplateName(tid),
          rarity,
          quantity: Number(entry?.quantity ?? 1),
          imageUrl: shopAssets.resolveItemImage(tid, { rarity }),
        }
      }),
    )
  }
  return map
}

function parseStorefrontEntries(
  storefront: any,
  isLlama: boolean,
  purchasedMap: Map<string, number>,
  prerollMap: Map<string, XrayContentItem[]>,
  fulfillmentCounts: Map<string, number>,
): ShopOfferItem[] {
  if (!storefront || !Array.isArray(storefront.catalogEntries)) return []

  const results: ShopOfferItem[] = []

  for (const entry of storefront.catalogEntries) {
    const firstPrice = Array.isArray(entry.prices) ? entry.prices[0] : null
    const price = firstPrice?.finalPrice ?? firstPrice?.regularPrice ?? 0

    if (
      isLlama &&
      isLlamaOfferFulfillmentBlocked(entry, fulfillmentCounts, price)
    ) {
      continue
    }

    const firstGrant = Array.isArray(entry.itemGrants)
      ? entry.itemGrants[0]
      : null
    const templateId = firstGrant?.templateId || entry.devName || ''
    const offerId = entry.offerId || ''

    const itemLookup = shopAssets.getItemMeta(templateId)
    const title =
      entry.title ||
      itemLookup?.meta.name ||
      formatTemplateName(templateId) ||
      'Unknown Item'
    const rarity = itemLookup?.exact
      ? itemLookup.meta.rarity
      : detectRarity(`${templateId} ${entry.title || ''}`)

    const limit = extractOfferLimit(entry)
    const purchased = purchasedMap.get(offerId) ?? 0
    const remaining = limit > 0 ? Math.max(0, limit - purchased) : null

    const currencyType = firstPrice?.currencyType || 'GameItem'
    const currencySubType =
      firstPrice?.currencySubType ||
      (currencyType.toLowerCase() === 'mtxcurrency'
        ? 'Currency:MtxCurrency'
        : isLlama
          ? 'AccountResource:currency_xrayllama'
          : 'AccountResource:eventcurrency_scaling')

    results.push({
      offerId,
      title,
      category: detectCategory(templateId, isLlama),
      rarity,
      grantQuantity: Number(firstGrant?.quantity ?? 1),
      price,
      currency: formatCurrency(currencyType, currencySubType, title, isLlama),
      currencyType,
      currencySubType,
      currencyImageUrl: shopAssets.resolveCurrencyImage(
        currencySubType,
        isLlama,
      ),
      limit,
      remaining,
      templateId,
      imageUrl: shopAssets.resolveItemImage(templateId, {
        isLlama,
        title,
        rarity,
      }),
      isLlama,
      xrayContents: isLlama ? (prerollMap.get(offerId) ?? []) : [],
    })
  }

  return results
}

function canonicalOwnedKey(templateId: string): string {
  const lower = String(templateId || '').toLowerCase()
  const colonIdx = lower.indexOf(':')
  const prefix = colonIdx !== -1 ? lower.slice(0, colonIdx) : ''
  let rest = colonIdx !== -1 ? lower.slice(colonIdx + 1) : lower

  rest = rest
    .replace(/_t0?\d+$/, '')
    .replace(/_(ore|crystal)$/, '')
    .replace(/_t0?\d+$/, '')

  return prefix ? `${prefix}:${rest}` : rest
}

function canonicalBaseKey(templateId: string): string {
  const exact = canonicalOwnedKey(templateId)
  const colonIdx = exact.indexOf(':')
  const prefix = colonIdx !== -1 ? exact.slice(0, colonIdx) : ''
  let rest = colonIdx !== -1 ? exact.slice(colonIdx + 1) : exact

  rest = rest
    .replace(/_(ur|er|sr|vr|r|uc|c)$/, '')
    .replace(/_(mythic|legendary|epic|rare|uncommon|common)$/, '')

  return prefix ? `${prefix}:${rest}` : rest
}

function isTrackableCardItem(templateId: string): boolean {
  const lower = String(templateId || '').toLowerCase()
  return (
    lower.startsWith('schematic:') ||
    lower.startsWith('hero:') ||
    lower.startsWith('worker:') ||
    lower.startsWith('defender:')
  )
}

function getRecycleCategory(templateId: string): RecycleCategory | null {
  const lower = String(templateId || '').toLowerCase()
  if (lower.startsWith('hero:')) return 'heroes'
  if (lower.startsWith('defender:')) return 'defenders'
  if (lower.startsWith('worker:')) return 'survivors'
  if (lower.startsWith('schematic:')) {
    if (
      /^schematic:(tid_|sid_(floor|wall|ceiling|trap)_)/i.test(lower) ||
      lower.includes('_trap_')
    ) {
      return 'traps'
    }
    return 'weapons'
  }
  return null
}

function extractSixthPerk(attributes: any, templateId?: string): string | null {
  if (templateId && getRecycleCategory(templateId) !== 'weapons') {
    return null
  }

  const alts = attributes?.alterations
  if (!Array.isArray(alts) || alts.length === 0) return null

  const corePerk = alts.find((a) =>
    /(^|:)aid_g_|coreperk/i.test(String(a || '')),
  )
  return corePerk ? String(corePerk).toLowerCase() : null
}

function getLlamaCardMeta(templateId: string, item: any) {
  const itemLookup = shopAssets.getItemMeta(templateId)
  const name = itemLookup?.meta.name || formatTemplateName(templateId)
  const detectedRarity = detectRarity(`${templateId} ${name}`)
  const rarity: ItemRarity =
    itemLookup?.exact && itemLookup.meta.rarity !== 'common'
      ? itemLookup.meta.rarity
      : detectedRarity

  const isChoice =
    (Array.isArray(item?.attributes?.options) &&
      item.attributes.options.length > 0) ||
    templateId.toLowerCase().includes('choice')

  const groupKey = `${name.toLowerCase()}::${rarity}::${isChoice ? 'choice' : 'pack'}`

  return { name, rarity, isChoice, groupKey }
}

function addCampaignLlamasToGroups(
  campaignItems: Record<string, any>,
  llamaGroups: Map<string, UnopenedLlamaItem>,
): { totalForAccount: number; groupCounts: Record<string, number> } {
  let totalForAccount = 0
  const groupCounts: Record<string, number> = {}

  for (const [itemId, item] of Object.entries(campaignItems)) {
    const templateId = String(item?.templateId || '')
    if (!templateId.toLowerCase().startsWith('cardpack:')) continue

    const qty = Number(item?.quantity ?? 1)
    if (!Number.isFinite(qty) || qty <= 0) continue

    totalForAccount += qty

    const { name, rarity, isChoice, groupKey } = getLlamaCardMeta(
      templateId,
      item,
    )
    groupCounts[groupKey] = (groupCounts[groupKey] ?? 0) + qty

    const existing = llamaGroups.get(groupKey)
    if (existing) {
      existing.quantity += qty
      existing.itemIds.push(itemId)
    } else {
      llamaGroups.set(groupKey, {
        groupKey,
        itemIds: [itemId],
        name,
        rarity,
        isChoice,
        quantity: qty,
        imageUrl: shopAssets.resolveItemImage(templateId, {
          isLlama: true,
          title: name,
          rarity,
        }),
      })
    }
  }

  return { totalForAccount, groupCounts }
}

function getUnopenedLlamaSortPriority(item: UnopenedLlamaItem): number {
  if (LLAMA_NAME_REGEX.test(item.name)) return 3
  if (!item.isChoice && !CARD_REWARD_PACK_REGEX.test(item.name)) return 2
  if (!item.isChoice) return 1
  return 0
}

function sortUnopenedLlamas(
  llamaGroups: Map<string, UnopenedLlamaItem>,
): UnopenedLlamaItem[] {
  return [...llamaGroups.values()].sort((a, b) => {
    const priorityDiff =
      getUnopenedLlamaSortPriority(b) - getUnopenedLlamaSortPriority(a)
    if (priorityDiff !== 0) return priorityDiff

    const rarityDiff = RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity]
    if (rarityDiff !== 0) return rarityDiff

    return a.name.localeCompare(b.name)
  })
}

export class StwShop {
  private static async getAccountsList() {
    const loaded = [...AccountsManager.getAccounts().values()]
    if (loaded.length > 0) return loaded

    try {
      const { accounts } = await DataDirectory.getAccountsFile()
      return accounts.map((acc) => ({ ...acc, accessToken: undefined }))
    } catch {
      return []
    }
  }

  public static async getData(
    requestedAccountId?: string,
  ): Promise<StwShopData> {
    const logger = createLogger()
    const emptyExchange = {
      eventItems: [],
      weeklyItems: [],
      xrayLlamas: [],
      eventLlamas: [],
    }

    const accounts = await this.getAccountsList()
    const accountList = accounts.map((a) => ({
      accountId: a.accountId,
      displayName: a.displayName || a.accountId,
    }))

    if (accounts.length === 0) {
      logger.push('[SHOP] No accounts found.')
      return {
        accounts: [],
        selectedAccountId: null,
        balances: [],
        allCurrencies: {},
        activeEventTicketId: null,
        exchange: emptyExchange,
        llamas: [],
        error: 'No accounts found. Please add an account first.',
        logs: logger.logs,
      }
    }

    const targetAccount =
      accounts.find((a) => a.accountId === requestedAccountId) || accounts[0]
    const accountLabel = targetAccount.displayName || targetAccount.accountId
    logger.push(`[SHOP] Loading shop & profile for ${accountLabel}...`)

    try {
      const accessToken = await Authentication.verifyAccessToken(targetAccount)
      if (!accessToken) {
        throw new Error(
          `Could not authenticate account ${targetAccount.displayName}.`,
        )
      }

      const [catalogRes, campaignRes, commonCoreRes] = await Promise.all([
        getCatalog({ accessToken }),
        populatePrerolledOffers({
          accessToken,
          accountId: targetAccount.accountId,
        }).catch(() =>
          getQueryProfile({ accessToken, accountId: targetAccount.accountId }),
        ),
        getQueryProfileMainProfile({
          accessToken,
          accountId: targetAccount.accountId,
        }).catch(() => null),
      ])

      const campaignProfile =
        (campaignRes.data as any)?.profileChanges?.[0]?.profile || {}
      const commonCoreProfile =
        (commonCoreRes?.data as any)?.profileChanges?.[0]?.profile || {}

      const campaignItems: Record<string, any> = campaignProfile.items || {}
      const commonCoreItems: Record<string, any> = commonCoreProfile.items || {}
      const purchasedMap = extractPurchasedMap(
        campaignProfile,
        commonCoreProfile,
      )
      const fulfillmentCounts = extractFulfillmentCounts(
        commonCoreProfile,
        campaignProfile,
      )

      const prerollMap = extractPrerollMap(campaignItems)
      const storefronts: any[] = (catalogRes.data as any)?.storefronts || []
      const findSf = (name: string) =>
        storefronts.find((sf) => sf.name === name)

      const exchange = {
        eventItems: parseStorefrontEntries(
          findSf('STWSpecialEventStorefront'),
          false,
          purchasedMap,
          prerollMap,
          fulfillmentCounts,
        ),
        weeklyItems: parseStorefrontEntries(
          findSf('STWRotationalEventStorefront'),
          false,
          purchasedMap,
          prerollMap,
          fulfillmentCounts,
        ),
        xrayLlamas: parseStorefrontEntries(
          findSf('CardPackStorePreroll'),
          true,
          purchasedMap,
          prerollMap,
          fulfillmentCounts,
        ),
        eventLlamas: parseStorefrontEntries(
          findSf('CardPackStoreGameplay'),
          true,
          purchasedMap,
          prerollMap,
          fulfillmentCounts,
        ),
      }

      const { balances, activeEventTicketId } = extractBalances(
        campaignItems,
        exchange.eventLlamas,
      )
      const allCurrencies = extractAllCurrencies(campaignItems, commonCoreItems)

      const llamaGroups = new Map<string, UnopenedLlamaItem>()
      const { totalForAccount: totalLlamas } = addCampaignLlamasToGroups(
        campaignItems,
        llamaGroups,
      )
      const llamas = sortUnopenedLlamas(llamaGroups)

      const balanceText = balances
        .map((b) => `${b.name}=${b.quantity}`)
        .join(', ')
      logger.push(
        `[SHOP] Loaded ${accountLabel} | ${balanceText} | Unopened Llamas=${totalLlamas} (${llamas.length} groups)`,
      )

      return {
        accounts: accountList,
        selectedAccountId: targetAccount.accountId,
        balances,
        allCurrencies,
        activeEventTicketId,
        exchange,
        llamas,
        error: null,
        logs: logger.logs,
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load STW Shop data.'
      logger.push(`[SHOP ERROR] ${accountLabel}: ${msg}`)
      return {
        accounts: accountList,
        selectedAccountId: targetAccount.accountId,
        balances: [],
        allCurrencies: {},
        activeEventTicketId: null,
        exchange: emptyExchange,
        llamas: [],
        error: msg,
        logs: logger.logs,
      }
    }
  }

  public static async getBulkBalances(
    accountIds: string[],
    activeEventTicketId?: string | null,
  ): Promise<BulkShopOverview> {
    const logger = createLogger()
    const uniqueIds = [...new Set(accountIds)]
    const totals = new Map<string, number>()
    const llamaGroups = new Map<string, UnopenedLlamaItem>()

    if (uniqueIds.length === 0) {
      const { balances } = buildBalancesFromTotals(totals, activeEventTicketId)
      return {
        balances,
        accountCount: 0,
        llamas: [],
        accountLlamas: [],
        logs: logger.logs,
      }
    }

    const accounts = await this.getAccountsList()
    const targetAccounts = uniqueIds
      .map((id) => accounts.find((a) => a.accountId === id))
      .filter((a): a is (typeof accounts)[number] => Boolean(a))

    logger.push(
      `[BULK SCAN] Scanning ${targetAccounts.length} account(s) for balances & unopened llamas...`,
    )

    const fetched = await mapWithConcurrency(
      targetAccounts,
      BULK_SCAN_CONCURRENCY,
      async (account) => {
        try {
          const accessToken = await Authentication.verifyAccessToken(account)
          if (!accessToken) {
            logger.push(
              `[BULK SCAN WARN] Could not authenticate ${account.displayName || account.accountId}`,
            )
            return { account, items: null as Record<string, any> | null }
          }

          const campaignRes = await getQueryProfile({
            accessToken,
            accountId: account.accountId,
          })
          const items: Record<string, any> =
            (campaignRes.data as any)?.profileChanges?.[0]?.profile?.items || {}
          return { account, items }
        } catch (err: any) {
          logger.push(
            `[BULK SCAN ERROR] ${account.displayName || account.accountId}: ${err?.message || 'QueryProfile failed'}`,
          )
          return { account, items: null as Record<string, any> | null }
        }
      },
    )

    const accountLlamas: BulkAccountLlamaSummary[] = []
    let grandTotalLlamas = 0

    for (const { account, items } of fetched) {
      let totalForAccount = 0
      let groupCounts: Record<string, number> = {}

      if (items) {
        for (const item of Object.values(items)) {
          const tid = String(item?.templateId || '').toLowerCase()
          if (!tid.startsWith('accountresource:')) continue
          const qty = Number(item?.quantity ?? 0)
          if (!Number.isFinite(qty) || qty <= 0) continue
          totals.set(tid, (totals.get(tid) ?? 0) + qty)
        }

        const result = addCampaignLlamasToGroups(items, llamaGroups)
        totalForAccount = result.totalForAccount
        groupCounts = result.groupCounts
        grandTotalLlamas += totalForAccount
      }

      accountLlamas.push({
        accountId: account.accountId,
        displayName: account.displayName || account.accountId,
        totalLlamas: totalForAccount,
        groupCounts,
      })
    }

    const llamas = sortUnopenedLlamas(llamaGroups)
    const { balances } = buildBalancesFromTotals(totals, activeEventTicketId)

    logger.push(
      `[BULK SCAN] Completed ${targetAccounts.length} account(s) | Total Unopened Llamas=${grandTotalLlamas}`,
    )

    return {
      balances,
      accountCount: targetAccounts.length,
      llamas,
      accountLlamas,
      logs: logger.logs,
    }
  }

  public static async buyOffers(
    accountId: string,
    offers: BuyOfferPayload[],
  ): Promise<{
    successCount: number
    failedCount: number
    error: string | null
    logs: string[]
  }> {
    const logger = createLogger()
    const accounts = await this.getAccountsList()
    const targetAccount = accounts.find((a) => a.accountId === accountId)
    if (!targetAccount) {
      logger.push(`[BUY ERROR] Account not found: ${accountId}`)
      return {
        successCount: 0,
        failedCount: offers.length,
        error: 'Account not found.',
        logs: logger.logs,
      }
    }

    const accountLabel = targetAccount.displayName || targetAccount.accountId
    const accessToken = await Authentication.verifyAccessToken(targetAccount)
    if (!accessToken) {
      logger.push(`[BUY ERROR] Could not authenticate ${accountLabel}`)
      return {
        successCount: 0,
        failedCount: offers.length,
        error: 'Could not authenticate account.',
        logs: logger.logs,
      }
    }

    logger.push(
      `[BUY] Starting ${offers.length} offer(s) purchase on ${accountLabel}`,
    )

    let successCount = 0
    let failedCount = 0
    let lastError: string | null = null

    for (const offer of offers) {
      const totalQty = Math.max(1, Math.floor(offer.purchaseQuantity ?? 1))
      const unitPrice = getUnitPrice(offer, totalQty)

      const runSingleBySingle = async () => {
        for (let step = 1; step <= totalQty; step++) {
          try {
            await purchaseCatalogEntry({
              accessToken,
              accountId: targetAccount.accountId,
              offerId: offer.offerId,
              currency: offer.currencyType,
              currencySubType: offer.currencySubType,
              expectedTotalPrice: unitPrice,
              purchaseQuantity: 1,
            })
            successCount++
            logger.push(
              `[BUY OK] ${accountLabel} | offer=${offer.offerId} | qty=1 (${step}/${totalQty}) | price=${unitPrice} (${offer.currencySubType})`,
            )
          } catch (stepErr: any) {
            failedCount++
            lastError =
              stepErr?.response?.data?.errorMessage ||
              stepErr?.message ||
              'Purchase failed.'
            logger.push(
              `[BUY FAIL] ${accountLabel} | offer=${offer.offerId} | step=${step}/${totalQty} | error=${lastError}`,
            )
            break
          }
        }
      }

      if (requiresSinglePurchaseLoop(offer) && totalQty > 1) {
        await runSingleBySingle()
        continue
      }

      try {
        await purchaseCatalogEntry({
          accessToken,
          accountId: targetAccount.accountId,
          offerId: offer.offerId,
          currency: offer.currencyType,
          currencySubType: offer.currencySubType,
          expectedTotalPrice: offer.expectedTotalPrice,
          purchaseQuantity: totalQty,
        })
        // Count units, like the 1-by-1 loop does
        successCount += totalQty
        logger.push(
          `[BUY OK] ${accountLabel} | offer=${offer.offerId} | qty=${totalQty} | price=${offer.expectedTotalPrice} (${offer.currencySubType})`,
        )
      } catch (err: any) {
        const errMsg =
          err?.response?.data?.errorMessage ||
          err?.message ||
          'Purchase failed.'

        if (totalQty > 1 && isUnsupportedMultiLlamaError(errMsg)) {
          logger.push(
            `[BUY RETRY] ${accountLabel} | offer=${offer.offerId} | multi-quantity unsupported, switching to 1-by-1 loop (${totalQty}x)`,
          )
          await runSingleBySingle()
          continue
        }

        failedCount++
        lastError = errMsg
        logger.push(
          `[BUY FAIL] ${accountLabel} | offer=${offer.offerId} | qty=${totalQty} | error=${lastError}`,
        )
      }
    }

    return { successCount, failedCount, error: lastError, logs: logger.logs }
  }

  public static async buyOffersBulk(
    accountIds: string[],
    offers: BuyOfferPayload[],
  ): Promise<BulkBuyResult> {
    const logger = createLogger()
    const uniqueIds = [...new Set(accountIds)]
    const accounts = await this.getAccountsList()
    const targetAccounts = uniqueIds
      .map((id) => accounts.find((a) => a.accountId === id))
      .filter((a): a is (typeof accounts)[number] => Boolean(a))

    const hasPrerollOffer = offers.some((o) => requiresSinglePurchaseLoop(o))

    logger.push(
      `[BULK BUY] Starting ${offers.length} offer(s) across ${targetAccounts.length} account(s)`,
    )

    let successPurchases = 0
    let skippedAccountsOutOfFunds = 0
    let failedPurchases = 0
    let lastError: string | null = null

    for (const account of targetAccounts) {
      const accountLabel = account.displayName || account.accountId
      try {
        const accessToken = await Authentication.verifyAccessToken(account)
        if (!accessToken) {
          failedPurchases += offers.length
          lastError = `Could not authenticate ${accountLabel}.`
          logger.push(`[BULK BUY FAIL] ${lastError}`)
          continue
        }

        let currencies: Record<string, number> = {}
        let hasProfileCurrencies = false
        try {
          const campaignRes = hasPrerollOffer
            ? await populatePrerolledOffers({
                accessToken,
                accountId: account.accountId,
              }).catch(() =>
                getQueryProfile({
                  accessToken,
                  accountId: account.accountId,
                }),
              )
            : await getQueryProfile({
                accessToken,
                accountId: account.accountId,
              })
          const items: Record<string, any> =
            (campaignRes.data as any)?.profileChanges?.[0]?.profile?.items || {}
          currencies = extractAllCurrencies(items)
          hasProfileCurrencies = true
        } catch {
          logger.push(
            `[BULK BUY WARN] ${accountLabel}: pre-check QueryProfile failed, proceeding directly`,
          )
        }

        for (const offer of offers) {
          const totalQty = Math.max(1, Math.floor(offer.purchaseQuantity ?? 1))
          const unitPrice = getUnitPrice(offer, totalQty)
          const currencyKey = normalizeCurrencyKey(
            offer.currencySubType || offer.currencyType,
          )
          const isGoldOrXray =
            currencyKey.includes('eventcurrency_scaling') ||
            currencyKey.includes('xrayllama')

          let skipAccount = false

          const runSingleBySingleBulk = async () => {
            for (let step = 1; step <= totalQty; step++) {
              if (
                isGoldOrXray &&
                unitPrice > 0 &&
                hasProfileCurrencies &&
                (currencies[currencyKey] ?? 0) < unitPrice
              ) {
                skippedAccountsOutOfFunds++
                skipAccount = true
                logger.push(
                  `[BULK BUY SKIP] ${accountLabel}: insufficient ${currencyKey} at step ${step}/${totalQty} (have=${currencies[currencyKey] ?? 0}, need=${unitPrice}) -> skipping remaining offers for this account`,
                )
                break
              }

              try {
                await purchaseCatalogEntry({
                  accessToken,
                  accountId: account.accountId,
                  offerId: offer.offerId,
                  currency: offer.currencyType,
                  currencySubType: offer.currencySubType,
                  expectedTotalPrice: unitPrice,
                  purchaseQuantity: 1,
                })
                successPurchases++
                if (unitPrice > 0) {
                  currencies[currencyKey] = Math.max(
                    0,
                    (currencies[currencyKey] ?? 0) - unitPrice,
                  )
                }
                logger.push(
                  `[BULK BUY OK] ${accountLabel} | offer=${offer.offerId} | qty=1 (${step}/${totalQty}) | price=${unitPrice}`,
                )
              } catch (stepErr: any) {
                const errCode = String(
                  stepErr?.response?.data?.errorCode || '',
                ).toLowerCase()
                const errMsg = String(
                  stepErr?.response?.data?.errorMessage ||
                    stepErr?.message ||
                    '',
                )
                const lowerMsg = errMsg.toLowerCase()

                const isOutOfCurrency =
                  errCode.includes('not_enough') ||
                  errCode.includes('insufficient') ||
                  lowerMsg.includes('not enough') ||
                  lowerMsg.includes('insufficient') ||
                  lowerMsg.includes('cannot afford')

                if (isGoldOrXray && isOutOfCurrency) {
                  skippedAccountsOutOfFunds++
                  skipAccount = true
                  logger.push(
                    `[BULK BUY SKIP] ${accountLabel}: out of ${currencyKey} at step ${step}/${totalQty} (${errMsg}) -> skipping remaining offers`,
                  )
                  break
                }

                failedPurchases++
                lastError = errMsg || 'Purchase failed.'
                logger.push(
                  `[BULK BUY FAIL] ${accountLabel} | offer=${offer.offerId} | step=${step}/${totalQty} | error=${lastError}`,
                )
                break
              }
            }
          }

          if (requiresSinglePurchaseLoop(offer) && totalQty > 1) {
            await runSingleBySingleBulk()
            if (skipAccount) break
            continue
          }

          if (
            isGoldOrXray &&
            offer.expectedTotalPrice > 0 &&
            hasProfileCurrencies &&
            (currencies[currencyKey] ?? 0) < offer.expectedTotalPrice
          ) {
            skippedAccountsOutOfFunds++
            logger.push(
              `[BULK BUY SKIP] ${accountLabel}: insufficient ${currencyKey} (have=${currencies[currencyKey] ?? 0}, need=${offer.expectedTotalPrice}) -> skipping remaining offers for this account`,
            )
            break
          }

          try {
            await purchaseCatalogEntry({
              accessToken,
              accountId: account.accountId,
              offerId: offer.offerId,
              currency: offer.currencyType,
              currencySubType: offer.currencySubType,
              expectedTotalPrice: offer.expectedTotalPrice,
              purchaseQuantity: totalQty,
            })
            // Count units, like the 1-by-1 loop does
            successPurchases += totalQty
            if (offer.expectedTotalPrice > 0) {
              currencies[currencyKey] = Math.max(
                0,
                (currencies[currencyKey] ?? 0) - offer.expectedTotalPrice,
              )
            }
            logger.push(
              `[BULK BUY OK] ${accountLabel} | offer=${offer.offerId} | qty=${totalQty} | price=${offer.expectedTotalPrice}`,
            )
          } catch (err: any) {
            const errCode = String(
              err?.response?.data?.errorCode || '',
            ).toLowerCase()
            const errMsg = String(
              err?.response?.data?.errorMessage || err?.message || '',
            )
            const lowerMsg = errMsg.toLowerCase()

            if (totalQty > 1 && isUnsupportedMultiLlamaError(errMsg)) {
              logger.push(
                `[BULK BUY RETRY] ${accountLabel} | offer=${offer.offerId} | multi-quantity unsupported, switching to 1-by-1 loop (${totalQty}x)`,
              )
              await runSingleBySingleBulk()
              if (skipAccount) break
              continue
            }

            const isOutOfCurrency =
              errCode.includes('not_enough') ||
              errCode.includes('insufficient') ||
              lowerMsg.includes('not enough') ||
              lowerMsg.includes('insufficient') ||
              lowerMsg.includes('cannot afford')

            if (isGoldOrXray && isOutOfCurrency) {
              skippedAccountsOutOfFunds++
              logger.push(
                `[BULK BUY SKIP] ${accountLabel}: out of ${currencyKey} (${errMsg}) -> skipping remaining offers`,
              )
              break
            }

            failedPurchases++
            lastError = errMsg || 'Purchase failed.'
            logger.push(
              `[BULK BUY FAIL] ${accountLabel} | offer=${offer.offerId} | error=${lastError}`,
            )
          }
        }
      } catch (err: any) {
        failedPurchases += offers.length
        lastError = err?.message || 'Bulk purchase failed.'
        logger.push(`[BULK BUY ERROR] ${accountLabel}: ${lastError}`)
      }
    }

    logger.push(
      `[BULK BUY DONE] Accounts=${targetAccounts.length} | Success=${successPurchases} | SkippedOutOfFunds=${skippedAccountsOutOfFunds} | Failed=${failedPurchases}`,
    )

    return {
      totalAccounts: targetAccounts.length,
      successPurchases,
      skippedAccountsOutOfFunds,
      failedPurchases,
      error: lastError,
      logs: logger.logs,
    }
  }

  public static async openLlamas(
    accountId: string,
    itemIds: string[] | null,
    count: number | null,
    settings?: Partial<LlamaOpenSettings>,
    allowedGroupKeys?: string[] | null,
  ): Promise<OpenLlamasResult> {
    const logger = createLogger()
    const effectiveSettings: LlamaOpenSettings = {
      ...DEFAULT_LLAMA_OPEN_SETTINGS,
      ...settings,
      recycleRarities: {
        ...DEFAULT_LLAMA_OPEN_SETTINGS.recycleRarities,
        ...(settings?.recycleRarities ?? {}),
      },
    }

    const accounts = await this.getAccountsList()
    const targetAccount = accounts.find((a) => a.accountId === accountId)

    if (!targetAccount) {
      logger.push(`[OPEN ERROR] Account not found: ${accountId}`)
      return {
        openedCount: 0,
        autoChoicesResolved: 0,
        recycledCount: 0,
        favoritedCount: 0,
        failedCount: count ? Math.max(1, Math.floor(count)) : 1,
        error: 'Account not found.',
        logs: logger.logs,
      }
    }

    const accountLabel = targetAccount.displayName || targetAccount.accountId
    const accessToken = await Authentication.verifyAccessToken(targetAccount)
    if (!accessToken) {
      logger.push(`[OPEN ERROR] Could not authenticate ${accountLabel}`)
      return {
        openedCount: 0,
        autoChoicesResolved: 0,
        recycledCount: 0,
        favoritedCount: 0,
        failedCount: count ? Math.max(1, Math.floor(count)) : 1,
        error: 'Could not authenticate account.',
        logs: logger.logs,
      }
    }

    logger.push(
      `[OPEN START] Account=${accountLabel} | RequestedCount=${count ?? 'ALL'} | FilterGroups=${allowedGroupKeys ? allowedGroupKeys.length : 'ALL'} | Settings=${JSON.stringify(effectiveSettings)}`,
    )

    const campaignRes = await getQueryProfile({
      accessToken,
      accountId: targetAccount.accountId,
    })
    let liveCampaignItems: Record<string, any> =
      (campaignRes.data as any)?.profileChanges?.[0]?.profile?.items || {}

    const allowedGroupSet =
      allowedGroupKeys && allowedGroupKeys.length > 0
        ? new Set(allowedGroupKeys)
        : null

    const effectiveItemIds =
      itemIds ??
      Object.entries(liveCampaignItems)
        .filter(([, item]) => {
          const tid = String(item?.templateId || '')
          if (!tid.toLowerCase().startsWith('cardpack:')) return false
          if (!allowedGroupSet) return true
          return allowedGroupSet.has(getLlamaCardMeta(tid, item).groupKey)
        })
        .map(([id]) => id)

    const totalAvailable = effectiveItemIds.reduce((sum, id) => {
      const q = Number(liveCampaignItems[id]?.quantity ?? 0)
      return sum + (Number.isFinite(q) && q > 0 ? q : 0)
    }, 0)

    const targetCount =
      count !== null && count > 0
        ? Math.min(Math.floor(count), totalAvailable)
        : totalAvailable

    if (effectiveItemIds.length === 0 || targetCount <= 0) {
      logger.push(`[OPEN] ${accountLabel}: no matching unopened llamas to open.`)
      return {
        openedCount: 0,
        autoChoicesResolved: 0,
        recycledCount: 0,
        favoritedCount: 0,
        failedCount: 0,
        error: null,
        logs: logger.logs,
      }
    }

    const [cbSchematicsRes, cbPeopleRes] = effectiveSettings.checkCollectionBook
      ? await Promise.all([
          getQueryProfileCollectionBookSchematics({
            accessToken,
            accountId: targetAccount.accountId,
          }).catch(() => null),
          getQueryProfileCollectionBookPeople({
            accessToken,
            accountId: targetAccount.accountId,
          }).catch(() => null),
        ])
      : [null, null]

    const cbSchematicsItems: Record<string, any> =
      (cbSchematicsRes?.data as any)?.profileChanges?.[0]?.profile?.items || {}
    const cbPeopleItems: Record<string, any> =
      (cbPeopleRes?.data as any)?.profileChanges?.[0]?.profile?.items || {}

    logger.push(
      `[PROFILE] CampaignItems=${Object.keys(liveCampaignItems).length} | CBSchematics=${Object.keys(cbSchematicsItems).length} | CBPeople=${Object.keys(cbPeopleItems).length} | TargetLlamas=${targetCount}`,
    )

    // Snapshot de todos los GUIDs que ya existían antes de abrir llamas
    const knownItemIds = new Set<string>(Object.keys(liveCampaignItems))

    // Mayor rareza poseída en inventario por ítem base (Héroes, Armas, Trampas)
    const inventoryMaxRarity = new Map<string, number>()
    // Slots exactos (con rareza) presentes en el Libro de Colección (solo para elecciones)
    const cbOwned = new Set<string>()
    // 6.ª ventajas ya poseídas por arma base en inventario
    const ownedSixthPerks = new Map<string, Set<string>>()
    // Copias nivel 1 no-favoritas en inventario (de esta tanda o anteriores) reemplazables si cae mayor rareza
    const removableInventoryByBase = new Map<
      string,
      Array<{
        itemId: string
        templateId: string
        rarityRank: number
      }>
    >()

    const getRarityInfoForTemplate = (
      templateId: string,
    ): { rarity: ItemRarity; rank: number } => {
      const itemLookup = shopAssets.getItemMeta(templateId)
      const rarity = itemLookup?.exact
        ? itemLookup.meta.rarity
        : detectRarity(templateId)
      return { rarity, rank: RARITY_RANK[rarity] ?? 1 }
    }

    const registerInventoryItem = (templateId: string) => {
      const baseKey = canonicalBaseKey(templateId)
      const { rank } = getRarityInfoForTemplate(templateId)
      const prev = inventoryMaxRarity.get(baseKey) ?? 0
      if (rank > prev) {
        inventoryMaxRarity.set(baseKey, rank)
      }
    }

    const registerSixthPerk = (templateId: string, attributes: any) => {
      const perk = extractSixthPerk(attributes, templateId)
      if (!perk) return
      const baseKey = canonicalBaseKey(templateId)
      if (!ownedSixthPerks.has(baseKey)) {
        ownedSixthPerks.set(baseKey, new Set())
      }
      ownedSixthPerks.get(baseKey)!.add(perk)
    }

    for (const [id, item] of Object.entries(liveCampaignItems)) {
      const tid = String(item?.templateId || '')
      if (!isTrackableCardItem(tid)) continue
      registerInventoryItem(tid)
      registerSixthPerk(tid, item?.attributes)

      const category = getRecycleCategory(tid)
      if (
        category &&
        category !== 'defenders' &&
        category !== 'survivors' &&
        item?.attributes?.favorite !== true &&
        Number(item?.attributes?.level ?? 1) <= 1
      ) {
        const baseKey = canonicalBaseKey(tid)
        const { rank } = getRarityInfoForTemplate(tid)
        if (!removableInventoryByBase.has(baseKey)) {
          removableInventoryByBase.set(baseKey, [])
        }
        removableInventoryByBase.get(baseKey)!.push({
          itemId: id,
          templateId: tid,
          rarityRank: rank,
        })
      }
    }

    for (const item of [
      ...Object.values(cbSchematicsItems),
      ...Object.values(cbPeopleItems),
    ]) {
      const tid = String(item?.templateId || '')
      if (!isTrackableCardItem(tid)) continue
      cbOwned.add(canonicalOwnedKey(tid))
    }

    // Prioridad en elecciones: 1) 6th Perk (+10000) -> 2) Collection Book (+2000) -> 3) 1 copy in Inv (+500) -> 4) Rareza (+10..60)
    const pickBestOptionIndex = (options: any[], contextLabel: string): number => {
      let bestIdx = 0
      let bestScore = -1
      const optionSummaries: string[] = []

      for (let i = 0; i < options.length; i++) {
        const opt = options[i]
        const tid = String(opt?.itemType || opt?.templateId || '')
        const category = getRecycleCategory(tid)
        const { rarity, rank: rarityRank } = getRarityInfoForTemplate(tid)
        const exactKey = canonicalOwnedKey(tid)
        const baseKey = canonicalBaseKey(tid)
        const inCb = cbOwned.has(exactKey)
        const reasons: string[] = []

        let score = 0

        if (effectiveSettings.checkSixthPerks && category === 'weapons') {
          const sixthPerk = extractSixthPerk(opt?.attributes, tid)
          const hasSixthPerk =
            sixthPerk !== null &&
            (ownedSixthPerks.get(baseKey)?.has(sixthPerk) ?? false)
          if (sixthPerk && !hasSixthPerk) {
            score += 10000
            reasons.push(`new6th=${sixthPerk}(+10000)`)
          }
        }

        if (effectiveSettings.checkCollectionBook && !inCb) {
          score += 2000
          reasons.push('missingCB(+2000)')
        }

        if (
          effectiveSettings.keepOneCopy &&
          category !== null &&
          category !== 'defenders' &&
          category !== 'survivors'
        ) {
          const ownedMaxRank = inventoryMaxRarity.get(baseKey) ?? 0
          if (ownedMaxRank < rarityRank) {
            score += 500
            reasons.push('missingOrHigherInv(+500)')
          }
        }

        score += rarityRank * 10
        reasons.push(`rarity=${rarity}(+${rarityRank * 10})`)

        optionSummaries.push(
          `[${i}] ${tid} -> score=${score} (${reasons.join(', ')})`,
        )

        if (score > bestScore) {
          bestScore = score
          bestIdx = i
        }
      }

      logger.push(
        `[CHOICE EVAL] ${contextLabel} | ${optionSummaries.join(' | ')} => PICKED [${bestIdx}]`,
      )
      return bestIdx
    }

    const itemIdsToRecycle = new Set<string>()
    const itemIdsToFavorite = new Set<string>()

    let recycledCount = 0
    let favoritedCount = 0
    let lastError: string | null = null

    const flushPendingOperations = async (reason: string) => {
      const BATCH_SIZE = 50

      const favoriteQueue = [...itemIdsToFavorite]
      itemIdsToFavorite.clear()

      for (const favId of favoriteQueue) {
        itemIdsToRecycle.delete(favId)
      }

      const recycleQueue = [...itemIdsToRecycle]
      itemIdsToRecycle.clear()

      if (favoriteQueue.length === 0 && recycleQueue.length === 0) {
        logger.push(`[FLUSH ${reason}] Nothing queued to favorite or recycle.`)
        return
      }

      logger.push(
        `[FLUSH ${reason}] Executing favorites=${favoriteQueue.length}, recycles=${recycleQueue.length}`,
      )

      for (let i = 0; i < favoriteQueue.length; i += BATCH_SIZE) {
        const batch = favoriteQueue.slice(i, i + BATCH_SIZE)
        try {
          await setItemFavoriteStatusBatch({
            accessToken,
            accountId: targetAccount.accountId,
            itemIds: batch,
            itemFavStatus: batch.map(() => true),
          })
          favoritedCount += batch.length
          logger.push(
            `[FAVORITE OK] Marked ${batch.length} item(s) as favorite: ${batch.join(', ')}`,
          )
        } catch (favErr: any) {
          const msg =
            favErr?.response?.data?.errorMessage ||
            favErr?.message ||
            'SetItemFavoriteStatusBatch failed'
          lastError = msg
          logger.push(
            `[FAVORITE FAIL] Batch (${batch.length}): ${msg} | ids=${batch.join(', ')}`,
          )
        }
      }

      for (let i = 0; i < recycleQueue.length; i += BATCH_SIZE) {
        const batch = recycleQueue.slice(i, i + BATCH_SIZE)
        try {
          await recycleItemBatch({
            accessToken,
            accountId: targetAccount.accountId,
            targetItemIds: batch,
          })
          recycledCount += batch.length
          logger.push(
            `[RECYCLE OK] Recycled ${batch.length} item(s): ${batch.join(', ')}`,
          )
        } catch (recycleErr: any) {
          const msg =
            recycleErr?.response?.data?.errorMessage ||
            recycleErr?.message ||
            'RecycleItemBatch failed'
          lastError = msg
          logger.push(
            `[RECYCLE FAIL] Batch (${batch.length}): ${msg} | ids=${batch.join(', ')}`,
          )
        }
      }
    }

    const recycleSupersededLowerRarity = (
      baseKey: string,
      newRarityRank: number,
      category: RecycleCategory | null,
      newTemplateId: string,
    ) => {
      if (
        !effectiveSettings.recycle ||
        !effectiveSettings.keepOneCopy ||
        !category ||
        category === 'defenders' ||
        category === 'survivors'
      ) {
        return
      }

      const maxRank =
        RECYCLE_RARITY_MAX_RANK[effectiveSettings.recycleRarities[category]] ??
        0
      if (maxRank <= 0) return

      const existing = removableInventoryByBase.get(baseKey)
      if (!existing || existing.length === 0) return

      const remaining: typeof existing = []
      for (const entry of existing) {
        if (
          entry.rarityRank < newRarityRank &&
          entry.rarityRank <= maxRank &&
          !itemIdsToFavorite.has(entry.itemId)
        ) {
          itemIdsToRecycle.add(entry.itemId)
          logger.push(
            `[UPGRADE -> QUEUE RECYCLE] Superseded lower-rarity item ${entry.templateId} (guid=${entry.itemId}, rank=${entry.rarityRank}) because ${newTemplateId} (rank=${newRarityRank}) dropped`,
          )
        } else {
          remaining.push(entry)
        }
      }
      removableInventoryByBase.set(baseKey, remaining)
    }

    const processDroppedTrackableItem = (
      droppedItemId: string,
      templateId: string,
      attributes: any,
    ) => {
      const category = getRecycleCategory(templateId)
      const { rarity, rank: rarityRank } = getRarityInfoForTemplate(templateId)
      const exactKey = canonicalOwnedKey(templateId)
      const baseKey = canonicalBaseKey(templateId)
      const ownedMaxRank = inventoryMaxRarity.get(baseKey) ?? 0
      const recycleSetting = category
        ? effectiveSettings.recycleRarities[category]
        : 'None'
      const maxRank =
        effectiveSettings.recycle && category
          ? (RECYCLE_RARITY_MAX_RANK[recycleSetting] ?? 0)
          : 0

      const alts: string[] = Array.isArray(attributes?.alterations)
        ? attributes.alterations
        : []
      const sixthPerk =
        category === 'weapons' ? extractSixthPerk(attributes, templateId) : null
      const hasSixthPerk =
        sixthPerk !== null &&
        (ownedSixthPerks.get(baseKey)?.has(sixthPerk) ?? false)

      const perkLog =
        category === 'weapons'
          ? ` | alts(${alts.length})=[${alts.join(', ')}] | 6th=${sixthPerk ?? 'none'} (owned=${hasSixthPerk})`
          : ''

      const eligibleForRecycle =
        effectiveSettings.recycle &&
        Boolean(droppedItemId) &&
        attributes?.favorite !== true &&
        category !== null &&
        maxRank > 0 &&
        rarityRank <= maxRank

      if (!eligibleForRecycle) {
        registerInventoryItem(templateId)
        registerSixthPerk(templateId, attributes)
        logger.push(
          `[DROP KEEP] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) | recycleLimit=${recycleSetting}(${maxRank}) | reason=outside recycle rules${perkLog}`,
        )

        if (
          effectiveSettings.keepOneCopy &&
          rarityRank > ownedMaxRank &&
          category &&
          category !== 'defenders' &&
          category !== 'survivors'
        ) {
          recycleSupersededLowerRarity(baseKey, rarityRank, category, templateId)
        }
        return
      }

      // Defensores y Sobrevivientes: reciclar directo según rareza configurada
      if (category === 'defenders' || category === 'survivors') {
        itemIdsToRecycle.add(droppedItemId)
        cbOwned.add(exactKey)
        logger.push(
          `[DROP -> QUEUE RECYCLE] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) <= ${recycleSetting}(${maxRank}) | reason=defender/survivor direct recycle`,
        )
        return
      }

      // 6.ª ventaja en armas: si falta, guardar y marcar como favorito
      if (
        effectiveSettings.checkSixthPerks &&
        category === 'weapons' &&
        sixthPerk &&
        !hasSixthPerk
      ) {
        registerSixthPerk(templateId, attributes)
        registerInventoryItem(templateId)

        const shouldFavorite =
          rarityRank < RARITY_RANK.legendary ||
          !effectiveSettings.keepOneCopy ||
          ownedMaxRank >= rarityRank

        if (shouldFavorite) {
          itemIdsToFavorite.add(droppedItemId)
          logger.push(
            `[DROP -> KEEP + QUEUE FAVORITE] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) | ownedMaxRank=${ownedMaxRank} | reason=missing 6th perk${perkLog}`,
          )
        } else {
          logger.push(
            `[DROP KEEP] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) | ownedMaxRank=${ownedMaxRank} | reason=new weapon + new 6th perk${perkLog}`,
          )
        }

        if (effectiveSettings.keepOneCopy && rarityRank > ownedMaxRank) {
          recycleSupersededLowerRarity(baseKey, rarityRank, category, templateId)
        }
        return
      }

      // Si "Check for 1 copy of each card" está OFF -> reciclar directamente
      if (!effectiveSettings.keepOneCopy) {
        itemIdsToRecycle.add(droppedItemId)
        cbOwned.add(exactKey)
        logger.push(
          `[DROP -> QUEUE RECYCLE] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) <= ${recycleSetting}(${maxRank}) | reason=keepOneCopy OFF${perkLog}`,
        )
        return
      }

      // "Check for 1 copy of each card" está ON: si ya tienes igual o superior rareza -> reciclar
      if (ownedMaxRank >= rarityRank) {
        itemIdsToRecycle.add(droppedItemId)
        cbOwned.add(exactKey)
        logger.push(
          `[DROP -> QUEUE RECYCLE] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) <= ownedMaxRank(${ownedMaxRank}) | base=${baseKey}${perkLog}`,
        )
        return
      }

      // Nueva carta o mayor rareza que la existente -> conservar y reciclar versiones inferiores
      inventoryMaxRarity.set(baseKey, rarityRank)
      registerSixthPerk(templateId, attributes)
      logger.push(
        `[DROP KEEP] ${templateId} (guid=${droppedItemId}) | cat=${category} | rarity=${rarity}(${rarityRank}) > ownedMaxRank(${ownedMaxRank}) | base=${baseKey}${perkLog}`,
      )

      recycleSupersededLowerRarity(baseKey, rarityRank, category, templateId)

      if (!removableInventoryByBase.has(baseKey)) {
        removableInventoryByBase.set(baseKey, [])
      }
      removableInventoryByBase.get(baseKey)!.push({
        itemId: droppedItemId,
        templateId,
        rarityRank,
      })
    }

    const collectRewardsAndChoices = (
      responseData: any,
      pendingChoices: Array<{ itemId: string; templateId: string; options: any[] }>,
    ) => {
      const changes: any[] = responseData?.profileChanges || []
      const changeTypes = changes.map((c) => c?.changeType || 'unknown')
      const newlyAdded: Array<{ itemId: string; item: any }> = []

      for (const change of changes) {
        if (change?.changeType === 'itemAdded' && change?.item && change?.itemId) {
          const addedId = String(change.itemId)
          if (!knownItemIds.has(addedId)) {
            knownItemIds.add(addedId)
            liveCampaignItems[addedId] = change.item
            newlyAdded.push({ itemId: addedId, item: change.item })
          }
        }

        if (
          change?.changeType === 'fullProfileUpdate' &&
          change?.profile?.items &&
          typeof change.profile.items === 'object'
        ) {
          const updatedItems: Record<string, any> = change.profile.items
          for (const [id, item] of Object.entries(updatedItems)) {
            if (!knownItemIds.has(id)) {
              knownItemIds.add(id)
              newlyAdded.push({ itemId: id, item })
            }
          }
          liveCampaignItems = updatedItems
        }
      }

      logger.push(
        `[MCP RESPONSE] changeTypes=[${changeTypes.join(', ')}] | newItemsDetected=${newlyAdded.length}`,
      )

      for (const { itemId: addedId, item } of newlyAdded) {
        const addedTid = String(item?.templateId || '')
        const options = Array.isArray(item?.attributes?.options)
          ? item.attributes.options
          : []

        if (addedTid.toLowerCase().startsWith('cardpack:') && options.length > 0) {
          logger.push(
            `[CHOICE SPAWNED] ${addedTid} (guid=${addedId}) with ${options.length} options`,
          )
          pendingChoices.push({
            itemId: addedId,
            templateId: addedTid,
            options,
          })
        } else if (isTrackableCardItem(addedTid)) {
          processDroppedTrackableItem(addedId, addedTid, item?.attributes)
        } else {
          logger.push(
            `[DROP OTHER] ${addedTid} (guid=${addedId}, qty=${item?.quantity ?? 1})`,
          )
        }
      }
    }

    const FLUSH_EVERY_LLAMAS = 50
    let openedCount = 0
    let openedSinceLastFlush = 0
    let autoChoicesResolved = 0
    let failedCount = 0
    let remainingToOpen = targetCount

    for (const itemId of effectiveItemIds) {
      if (remainingToOpen <= 0) break

      const liveItem = liveCampaignItems[itemId]
      if (!liveItem) {
        logger.push(`[OPEN SKIP] CardPack guid=${itemId} no longer in profile.`)
        continue
      }

      const packTemplateId = String(liveItem?.templateId || '')
      let availableInStack = Math.max(0, Number(liveItem?.quantity ?? 1))
      const options: any[] = Array.isArray(liveItem?.attributes?.options)
        ? liveItem.attributes.options
        : []
      const isDirectChoice = options.length > 0

      while (remainingToOpen > 0 && availableInStack > 0) {
        const selectionIdx = isDirectChoice
          ? pickBestOptionIndex(options, `DirectChoice ${packTemplateId}`)
          : 0

        logger.push(
          `[OPEN #${openedCount + 1}/${targetCount}] ${packTemplateId} (guid=${itemId}) | selectionIdx=${selectionIdx}`,
        )

        try {
          const res = await openCardPack({
            accessToken,
            accountId: targetAccount.accountId,
            cardPackItemId: itemId,
            selectionIdx,
          })

          openedCount++
          openedSinceLastFlush++
          remainingToOpen--
          availableInStack--

          const pendingChoices: Array<{
            itemId: string
            templateId: string
            options: any[]
          }> = []
          collectRewardsAndChoices(res.data, pendingChoices)

          let safetyGuard = 0
          while (pendingChoices.length > 0 && safetyGuard < 20) {
            safetyGuard++
            const choice = pendingChoices.shift()!
            const bestChoiceIdx = pickBestOptionIndex(
              choice.options,
              `NestedChoice ${choice.templateId}`,
            )

            try {
              const choiceRes = await openCardPack({
                accessToken,
                accountId: targetAccount.accountId,
                cardPackItemId: choice.itemId,
                selectionIdx: bestChoiceIdx,
              })
              autoChoicesResolved++
              collectRewardsAndChoices(choiceRes.data, pendingChoices)
            } catch (choiceErr: any) {
              const msg =
                choiceErr?.response?.data?.errorMessage ||
                choiceErr?.message ||
                'Failed to resolve choice pack'
              lastError = msg
              logger.push(
                `[CHOICE FAIL] ${choice.templateId} (guid=${choice.itemId}): ${msg}`,
              )
            }
          }

          // Reciclar y marcar favoritos cada 50 llamas abiertas
          if (openedSinceLastFlush >= FLUSH_EVERY_LLAMAS) {
            await flushPendingOperations(`CHECKPOINT @${openedCount}`)
            openedSinceLastFlush = 0
          }
        } catch (err: any) {
          failedCount++
          lastError =
            err?.response?.data?.errorMessage ||
            err?.message ||
            'Failed to open llama.'
          logger.push(
            `[OPEN FAIL] ${packTemplateId} (guid=${itemId}): ${lastError}`,
          )
          break
        }
      }
    }

    await flushPendingOperations('FINAL')

    logger.push(
      `[OPEN DONE] Account=${accountLabel} | Opened=${openedCount} | AutoChoices=${autoChoicesResolved} | Recycled=${recycledCount} | Favorited=${favoritedCount} | Failed=${failedCount}`,
    )

    return {
      openedCount,
      autoChoicesResolved,
      recycledCount,
      favoritedCount,
      failedCount,
      error: lastError,
      logs: logger.logs,
    }
  }

  public static async openLlamasBulk(
    accountIds: string[],
    settings?: Partial<LlamaOpenSettings>,
    allowedGroupKeys?: string[] | null,
  ): Promise<BulkOpenLlamasResult> {
    const logger = createLogger()
    const uniqueIds = [...new Set(accountIds)]
    let accountsProcessed = 0
    let openedCount = 0
    let autoChoicesResolved = 0
    let recycledCount = 0
    let favoritedCount = 0
    let failedCount = 0
    let lastError: string | null = null

    logger.push(
      `[BULK OPEN START] Opening ${
        allowedGroupKeys && allowedGroupKeys.length > 0
          ? `${allowedGroupKeys.length} selected llama group(s)`
          : 'all unopened llamas'
      } across ${uniqueIds.length} account(s)`,
    )

    for (const accountId of uniqueIds) {
      const res = await this.openLlamas(
        accountId,
        null,
        null,
        settings,
        allowedGroupKeys,
      )
      accountsProcessed++
      openedCount += res.openedCount
      autoChoicesResolved += res.autoChoicesResolved
      recycledCount += res.recycledCount
      favoritedCount += res.favoritedCount
      failedCount += res.failedCount
      if (res.error) lastError = res.error
      if (Array.isArray(res.logs)) {
        logger.logs.push(...res.logs)
      }
    }

    logger.push(
      `[BULK OPEN DONE] Accounts=${uniqueIds.length} | Opened=${openedCount} | AutoChoices=${autoChoicesResolved} | Recycled=${recycledCount} | Favorited=${favoritedCount} | Failed=${failedCount}`,
    )

    return {
      totalAccounts: uniqueIds.length,
      accountsProcessed,
      openedCount,
      autoChoicesResolved,
      recycledCount,
      favoritedCount,
      failedCount,
      error: lastError,
      logs: logger.logs,
    }
  }
}