import { useEffect, useMemo, useState } from 'react'
import { createRoute } from '@tanstack/react-router'
import { GearIcon, UpdateIcon } from '@radix-ui/react-icons'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Route as RootRoute } from '../../__root'
import { HomeBreadcrumb } from '../../../components/navigations/breadcrumb/home'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../../components/ui/breadcrumb'
import { Button } from '../../../components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../components/ui/card'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../../components/ui/popover'
import { ScrollArea } from '../../../components/ui/scroll-area'
import { defaultColor } from '../../../config/constants/colors'
import { BulkTags, getBulkTags } from '../../../config/constants/tags'
import { useGetAccounts } from '../../../hooks/accounts'
import { useGetGroups } from '../../../hooks/groups'
import { useGetTags } from '../../../hooks/tags'
import { InfoTip } from '../../../components/ui/extended/info-tip'
import { cn, parseCustomDisplayName } from '../../../lib/utils'
import type {
  BulkAccountLlamaSummary,
  ItemRarity,
  LlamaOpenSettings,
  RecycleCategory,
  RecycleRarityOption,
  ShopBalanceItem,
  ShopOfferItem,
  StwShopData,
  UnopenedLlamaItem,
} from '../../../kernel/core/stw-shop'

const RARITY_ORDER: Record<ItemRarity, number> = {
  mythic: 6,
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
}

const RARITY_STYLES: Record<
  ItemRarity,
  { border: string; text: string; label: string }
> = {
  common: {
    border: 'border-zinc-500/70',
    text: 'text-zinc-400',
    label: 'Common',
  },
  uncommon: {
    border: 'border-green-500/80',
    text: 'text-green-400',
    label: 'Uncommon',
  },
  rare: {
    border: 'border-blue-500/80',
    text: 'text-blue-400',
    label: 'Rare',
  },
  epic: {
    border: 'border-purple-500/80',
    text: 'text-purple-400',
    label: 'Epic',
  },
  legendary: {
    border: 'border-orange-500/80',
    text: 'text-orange-400',
    label: 'Legendary',
  },
  mythic: {
    border: 'border-yellow-400/90',
    text: 'text-yellow-300',
    label: 'Mythic',
  },
}

const RARITY_GLOW: Record<ItemRarity, { halo: string; dropShadow: string }> = {
  common: {
    halo: 'bg-zinc-400/20',
    dropShadow: 'drop-shadow-[0_0_10px_rgba(161,161,170,0.4)]',
  },
  uncommon: {
    halo: 'bg-green-500/35',
    dropShadow: 'drop-shadow-[0_0_14px_rgba(34,197,94,0.75)]',
  },
  rare: {
    halo: 'bg-blue-500/35',
    dropShadow: 'drop-shadow-[0_0_14px_rgba(59,130,246,0.75)]',
  },
  epic: {
    halo: 'bg-purple-500/40',
    dropShadow: 'drop-shadow-[0_0_16px_rgba(168,85,247,0.8)]',
  },
  legendary: {
    halo: 'bg-orange-500/40',
    dropShadow: 'drop-shadow-[0_0_16px_rgba(249,115,22,0.8)]',
  },
  mythic: {
    halo: 'bg-yellow-400/45',
    dropShadow: 'drop-shadow-[0_0_18px_rgba(250,204,21,0.85)]',
  },
}

const ALL_ACCOUNTS_TAG = '__ALL_ACCOUNTS__'
const LLAMA_SETTINGS_STORAGE_KEY = 'stw-shop:llama-open-settings'
const MAX_HISTORY_LINES = 2000

const RECYCLE_RARITY_OPTIONS: RecycleRarityOption[] = [
  'None',
  'Common',
  'Uncommon',
  'Rare',
  'Epic',
  'Legendary',
  'All',
]

const RECYCLE_CATEGORIES: Array<{ key: RecycleCategory; label: string }> = [
  { key: 'heroes', label: 'Heroes' },
  { key: 'weapons', label: 'Weapons' },
  { key: 'traps', label: 'Traps' },
  { key: 'defenders', label: 'Defenders' },
  { key: 'survivors', label: 'Survivors' },
]

const DEFAULT_LLAMA_SETTINGS: LlamaOpenSettings = {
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

function loadSavedLlamaSettings(): LlamaOpenSettings {
  try {
    const raw = localStorage.getItem(LLAMA_SETTINGS_STORAGE_KEY)
    if (!raw) return DEFAULT_LLAMA_SETTINGS
    const parsed = JSON.parse(raw)
    return {
      ...DEFAULT_LLAMA_SETTINGS,
      ...parsed,
      recycleRarities: {
        ...DEFAULT_LLAMA_SETTINGS.recycleRarities,
        ...(parsed?.recycleRarities ?? {}),
      },
    }
  } catch {
    return DEFAULT_LLAMA_SETTINGS
  }
}

interface CartItemEntry {
  offerId: string
  quantity: number
}

interface SelectedLlamaEntry {
  groupKey: string
  quantity: number
}

function formatClientLogLine(message: string): string {
  const ts = new Date().toTimeString().slice(0, 8)
  return `[${ts}] ${message}`
}

const HIDDEN_SIMPLE_LOG_TAGS = [
  '[DROP -> QUEUE RECYCLE]',
  '[CHOICE EVAL]',
  '[MCP RESPONSE]',
]

function formatHistoryLineForSimpleMode(line: string): string | null {
  if (HIDDEN_SIMPLE_LOG_TAGS.some((tag) => line.includes(tag))) {
    return null
  }

  if (line.includes('[RECYCLE OK]')) {
    return line.replace(/(\[RECYCLE OK\] Recycled \d+ item\(s\)):.*$/, '$1')
  }

  return line
}

function getOfferMaxQty(item: ShopOfferItem, isBulkMode = false): number {
  if (isBulkMode) {
    return item.limit > 0 ? item.limit : 99
  }
  if (item.remaining !== null && item.remaining > 0) return item.remaining
  if (item.limit > 0) return item.limit
  return 99
}

const GOLD_CURRENCY_KEY = 'eventcurrency_scaling'

function normalizeCurrencyKey(raw: string): string {
  const lower = (raw || '').toLowerCase()
  return lower.includes(':') ? lower.split(':').pop() || lower : lower
}

function formatShortCurrencyName(
  idOrSubType: string,
  fallbackName: string,
): string {
  const lowerId = (idOrSubType || '').toLowerCase()
  const lowerName = (fallbackName || '').toLowerCase()

  if (lowerId.includes('eventcurrency_scaling') || lowerName === 'gold') {
    return 'Gold'
  }
  if (
    lowerId.includes('currency_xrayllama') ||
    lowerName.includes('x-ray')
  ) {
    return 'X-Ray Tickets'
  }
  if (
    lowerId.includes('voucher_cardpack_bronze') ||
    lowerName === 'upgrade llama token'
  ) {
    return 'Llama Token'
  }
  if (
    lowerId.includes('candy') ||
    lowerId.includes('halloween') ||
    lowerName.includes('cand')
  ) {
    return 'Candies'
  }
  if (lowerId.includes('eventcurrency') || lowerName.includes('ticket')) {
    return 'Tickets'
  }

  return fallbackName
}

function ShoppingCartIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="8" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
      <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
    </svg>
  )
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

function SettingInfoTooltip({
  title,
  lines,
}: {
  title: string
  lines: string[]
}) {
  return (
    <InfoTip label={`${title} info`} className="space-y-2">
      <p className="text-xs font-bold tracking-wide text-white uppercase">
        {title}
      </p>
      {lines.map((line, idx) => (
        <p key={idx} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </InfoTip>
  )
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  )
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export const Route = createRoute({
  getParentRoute: () => RootRoute,
  path: '/stw-operations/stw-shop',
  component: () => {
    const { t } = useTranslation(['sidebar'])

    return (
      <>
        <Breadcrumb>
          <BreadcrumbList>
            <HomeBreadcrumb />
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t('stw-operations.title')}</BreadcrumbPage>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>STW Shop</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <StwShopContent />
      </>
    )
  },
})

function StwShopContent() {
  const { accountList, accountsArray, idsList } = useGetAccounts()
  const { groupsArray } = useGetGroups()
  const { tagsArray } = useGetTags()

  const [activeTab, setActiveTab] = useState<'exchange' | 'llamas' | 'history'>(
    'exchange',
  )
  const [selectedAccountId, setSelectedAccountId] = useState<string>('')
  const [bulkMode, setBulkMode] = useState(false)
  const [selectedBulkTags, setSelectedBulkTags] = useState<string[]>([])

  const [bulkBalances, setBulkBalances] = useState<ShopBalanceItem[]>([])
  const [bulkLlamas, setBulkLlamas] = useState<UnopenedLlamaItem[]>([])
  const [bulkAccountLlamas, setBulkAccountLlamas] = useState<
    BulkAccountLlamaSummary[]
  >([])
  const [loadingBulkOverview, setLoadingBulkOverview] = useState(false)

  const [llamaSettings, setLlamaSettings] = useState<LlamaOpenSettings>(
    loadSavedLlamaSettings,
  )
  const [historyLogs, setHistoryLogs] = useState<string[]>([])
  const [showFullLog, setShowFullLog] = useState(false)

  const [loading, setLoading] = useState(false)
  const [buying, setBuying] = useState(false)
  const [openingLlamaKey, setOpeningLlamaKey] = useState<string | null>(null)
  const [openingSelectedLlamas, setOpeningSelectedLlamas] = useState(false)
  const [bulkOpeningLlamas, setBulkOpeningLlamas] = useState(false)
  const [ipcError, setIpcError] = useState<string | null>(null)
  const [data, setData] = useState<StwShopData | null>(null)
  const [cart, setCart] = useState<CartItemEntry[]>([])
  const [selectedLlamas, setSelectedLlamas] = useState<SelectedLlamaEntry[]>([])
  const [selectedBulkLlamaKeys, setSelectedBulkLlamaKeys] = useState<string[]>(
    [],
  )
  const [quantityModalOffer, setQuantityModalOffer] =
    useState<ShopOfferItem | null>(null)
  const [openLlamaModalState, setOpenLlamaModalState] = useState<{
    llama: UnopenedLlamaItem
    mode: 'open' | 'select'
    initialQty?: number
  } | null>(null)


  const appendHistory = (lines: string | string[] | undefined) => {
    if (!lines) return
    const list = Array.isArray(lines) ? lines : [formatClientLogLine(lines)]
    if (list.length === 0) return
    setHistoryLogs((prev) => {
      const next = [...prev, ...list]
      return next.length > MAX_HISTORY_LINES
        ? next.slice(next.length - MAX_HISTORY_LINES)
        : next
    })
  }

  useEffect(() => {
    try {
      localStorage.setItem(
        LLAMA_SETTINGS_STORAGE_KEY,
        JSON.stringify(llamaSettings),
      )
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [llamaSettings])

  const updateRecycleRarity = (
    category: RecycleCategory,
    value: RecycleRarityOption,
  ) => {
    setLlamaSettings((prev) => ({
      ...prev,
      recycleRarities: {
        ...prev.recycleRarities,
        [category]: value,
      },
    }))
    appendHistory(`[SETTINGS] Recycle ${category} -> ${value}`)
  }

  const loadShop = async (accountId?: string) => {
    setLoading(true)
    setIpcError(null)
    try {
      const res = await window.electronAPI.stwShopGetData(accountId)
      setData(res)
      setCart([])
      setSelectedLlamas([])
      setQuantityModalOffer(null)
      setOpenLlamaModalState(null)
      if (res.selectedAccountId) {
        setSelectedAccountId(res.selectedAccountId)
      }
      appendHistory(res.logs)
    } catch (err) {
      const msg = (err as Error).message || 'Failed to load STW Shop'
      setIpcError(msg)
      appendHistory(`[UI ERROR] loadShop: ${msg}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadShop()
  }, [])

  const bulkAccountIds = useMemo(() => {
    if (selectedBulkTags.length === 0) return []

    const bulkTags = getBulkTags()
    const includesAll =
      selectedBulkTags.includes(ALL_ACCOUNTS_TAG) ||
      selectedBulkTags.some((tag) =>
        bulkTags.includes(tag.trim().toLowerCase() as BulkTags),
      )

    if (includesAll) {
      return accountsArray.map((acc) => acc.accountId)
    }

    const matchedIds = new Set<string>()
    for (const [accountId, itemTags] of groupsArray) {
      if (selectedBulkTags.some((tag) => itemTags.includes(tag))) {
        matchedIds.add(accountId)
      }
    }

    return idsList.filter((id) => matchedIds.has(id))
  }, [selectedBulkTags, accountsArray, groupsArray, idsList])

  const bulkIdsKey = useMemo(() => bulkAccountIds.join(','), [bulkAccountIds])

  const refreshBulkOverview = async (ids: string[]) => {
    setLoadingBulkOverview(true)
    try {
      const res = await window.electronAPI.stwShopGetBulkBalances(
        ids,
        data?.activeEventTicketId ?? null,
      )
      setBulkBalances(res.balances ?? [])
      setBulkLlamas(res.llamas ?? [])
      setBulkAccountLlamas(res.accountLlamas ?? [])
      appendHistory(res.logs)
    } catch (err) {
      setBulkBalances([])
      setBulkLlamas([])
      setBulkAccountLlamas([])
      appendHistory(
        `[UI ERROR] refreshBulkOverview: ${(err as Error).message || 'failed'}`,
      )
    } finally {
      setLoadingBulkOverview(false)
    }
  }

  useEffect(() => {
    if (!bulkMode) return
    refreshBulkOverview(bulkAccountIds)
  }, [bulkMode, bulkIdsKey, data?.activeEventTicketId])

  const toggleBulkMode = () => {
    setBulkMode((prev) => {
      const next = !prev
      appendHistory(`[UI] Bulk Mode ${next ? 'ENABLED' : 'DISABLED'}`)
      return next
    })
    setCart([])
    setSelectedLlamas([])
    setSelectedBulkLlamaKeys([])
    setQuantityModalOffer(null)
    setOpenLlamaModalState(null)
  }

  const toggleBulkTag = (tagValue: string) => {
    setSelectedBulkTags((prev) => {
      if (tagValue === ALL_ACCOUNTS_TAG) {
        return prev.includes(ALL_ACCOUNTS_TAG) ? [] : [ALL_ACCOUNTS_TAG]
      }
      const withoutAll = prev.filter((t) => t !== ALL_ACCOUNTS_TAG)
      if (withoutAll.includes(tagValue)) {
        return withoutAll.filter((t) => t !== tagValue)
      }
      return [...withoutAll, tagValue]
    })
  }

  const getTagAccountCount = (tagName: string): number => {
    const bulkTags = getBulkTags()
    if (bulkTags.includes(tagName.trim().toLowerCase() as BulkTags)) {
      return accountsArray.length
    }
    return groupsArray.filter(([, itemTags]) => itemTags.includes(tagName))
      .length
  }

  const allOffersMap = useMemo(() => {
    const map = new Map<string, ShopOfferItem>()
    if (!data) return map
    const groups = [
      ...data.exchange.eventItems,
      ...data.exchange.weeklyItems,
      ...data.exchange.xrayLlamas,
      ...data.exchange.eventLlamas,
    ]
    for (const item of groups) {
      map.set(item.offerId, item)
    }
    return map
  }, [data])

  const activeRawBalances = bulkMode ? bulkBalances : (data?.balances ?? [])

  const displayBalances = useMemo(() => {
    return activeRawBalances.map((balance) => ({
      ...balance,
      shortName: formatShortCurrencyName(balance.id, balance.name),
    }))
  }, [activeRawBalances])

  const balanceByKey = useMemo(() => {
    const map = new Map<string, ShopBalanceItem & { shortName: string }>()
    for (const balance of displayBalances) {
      map.set(normalizeCurrencyKey(balance.id), balance)
    }
    return map
  }, [displayBalances])

  const cartQtyMap = useMemo(() => {
    const map: Record<string, number> = {}
    for (const entry of cart) {
      map[entry.offerId] = entry.quantity
    }
    return map
  }, [cart])

  const cartEntries = useMemo(() => {
    return cart
      .map(({ offerId, quantity }) => {
        const item = allOffersMap.get(offerId)
        return item ? { item, quantity } : null
      })
      .filter(
        (entry): entry is { item: ShopOfferItem; quantity: number } =>
          entry !== null,
      )
  }, [cart, allOffersMap])

  const spentByKey = useMemo(() => {
    const map = new Map<string, number>()
    for (const { item, quantity } of cartEntries) {
      const subtotal = item.price * quantity
      if (subtotal <= 0) continue
      const key = normalizeCurrencyKey(item.currencySubType || item.currency)
      map.set(key, (map.get(key) ?? 0) + subtotal)
    }
    return map
  }, [cartEntries])

  const getSingleAccountRemainingForKey = (currencyKey: string): number => {
    const rawAvailable =
      data?.allCurrencies?.[currencyKey] ??
      balanceByKey.get(currencyKey)?.quantity ??
      0
    return rawAvailable - (spentByKey.get(currencyKey) ?? 0)
  }

  const bulkMultiplier = bulkMode ? bulkAccountIds.length : 1

  const cartCurrencySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string
        name: string
        spent: number
        icon: string | null
        remaining: number | null
      }
    >()

    for (const { item, quantity } of cartEntries) {
      if (item.price <= 0) continue
      const subtotal = item.price * quantity * bulkMultiplier

      const key = normalizeCurrencyKey(item.currencySubType || item.currency)
      const matchedBalance = balanceByKey.get(key)
      const prev = map.get(key)
      const nextSpent = (prev?.spent ?? 0) + subtotal
      const singleAvailable =
        !bulkMode && data
          ? (data.allCurrencies?.[key] ?? matchedBalance?.quantity ?? 0)
          : null

      map.set(key, {
        key,
        name:
          matchedBalance?.shortName ||
          formatShortCurrencyName(item.currencySubType, item.currency),
        spent: nextSpent,
        icon: prev?.icon ?? matchedBalance?.imageUrl ?? item.currencyImageUrl,
        remaining:
          singleAvailable !== null ? singleAvailable - nextSpent : null,
      })
    }

    return [...map.values()]
  }, [cartEntries, balanceByKey, bulkMultiplier, bulkMode, data])

  const remainingBalancesSummary = useMemo(() => {
    if (bulkMode) return []
    return cartCurrencySummary.filter((entry) => entry.remaining !== null)
  }, [cartCurrencySummary, bulkMode])

  const hasInsufficientFunds = useMemo(() => {
    if (bulkMode) return false
    return remainingBalancesSummary.some((entry) => (entry.remaining ?? 0) < 0)
  }, [remainingBalancesSummary, bulkMode])

  const getMaxAffordableForItem = (item: ShopOfferItem): number => {
    const stockMax = getOfferMaxQty(item, bulkMode)
    if (bulkMode || item.price <= 0) return stockMax

    const key = normalizeCurrencyKey(item.currencySubType || item.currency)
    const remaining = getSingleAccountRemainingForKey(key)
    return Math.min(stockMax, Math.max(0, Math.floor(remaining / item.price)))
  }

  /**
   * "Buy everything": every Gold offer (event + weekly) that still has stock.
   * Unlimited offers (limit -1, e.g. Rare/Epic Schematic) are left out, there
   * is no "everything" for them. Bulk Mode buys each offer's full limit on
   * every selected account (accounts that already own it just fail that one).
   */
  const buyAllEntries = useMemo(() => {
    if (!data) return []
    return [...data.exchange.eventItems, ...data.exchange.weeklyItems]
      .filter(
        (item) =>
          item.price > 0 &&
          item.limit > 0 &&
          normalizeCurrencyKey(item.currencySubType || item.currency) ===
            GOLD_CURRENCY_KEY,
      )
      .map((item) => ({
        item,
        quantity: bulkMode ? item.limit : (item.remaining ?? item.limit),
      }))
      .filter(({ quantity }) => quantity > 0)
  }, [data, bulkMode])

  const buyAllGoldPerAccount = buyAllEntries.reduce(
    (total, { item, quantity }) => total + item.price * quantity,
    0,
  )
  const buyAllGoldTotal = buyAllGoldPerAccount * bulkMultiplier
  const buyAllGoldIcon =
    balanceByKey.get(GOLD_CURRENCY_KEY)?.imageUrl ??
    buyAllEntries[0]?.item.currencyImageUrl ??
    null
  const buyAllGoldAvailable =
    !bulkMode && data
      ? (data.allCurrencies?.[GOLD_CURRENCY_KEY] ??
        balanceByKey.get(GOLD_CURRENCY_KEY)?.quantity ??
        0)
      : null
  const buyAllNotEnoughGold =
    buyAllGoldAvailable !== null && buyAllGoldAvailable < buyAllGoldTotal
  const [buyAllArmed, setBuyAllArmed] = useState(false)

  useEffect(() => {
    if (!buyAllArmed) return
    const timeout = setTimeout(() => setBuyAllArmed(false), 5_000)
    return () => clearTimeout(timeout)
  }, [buyAllArmed])

  useEffect(() => {
    setBuyAllArmed(false)
  }, [buyAllGoldTotal, bulkMode, selectedAccountId])

  const handleBuyAll = async () => {
    if (!buyAllArmed) {
      setBuyAllArmed(true)
      return
    }
    setBuyAllArmed(false)
    await executeBuy(buyAllEntries)
  }

  const handleCartIconClick = (item: ShopOfferItem) => {
    if (cartQtyMap[item.offerId]) {
      setCart((prev) => prev.filter((e) => e.offerId !== item.offerId))
      return
    }

    const maxAffordable = getMaxAffordableForItem(item)
    if (maxAffordable <= 0) return

    if (maxAffordable > 1) {
      setQuantityModalOffer(item)
      return
    }

    setCart((prev) => [...prev, { offerId: item.offerId, quantity: 1 }])
  }

  const confirmAddWithQuantity = (offerId: string, quantity: number) => {
    setCart((prev) => {
      const exists = prev.some((e) => e.offerId === offerId)
      if (exists) {
        return prev.map((e) =>
          e.offerId === offerId ? { ...e, quantity } : e,
        )
      }
      return [...prev, { offerId, quantity }]
    })
    setQuantityModalOffer(null)
  }

  const updateCartQuantity = (offerId: string, delta: number) => {
    const offer = allOffersMap.get(offerId)
    if (!offer) return
    const stockMax = getOfferMaxQty(offer, bulkMode)

    if (!bulkMode && delta > 0 && offer.price > 0) {
      const key = normalizeCurrencyKey(offer.currencySubType || offer.currency)
      const remaining = getSingleAccountRemainingForKey(key)
      if (remaining < offer.price) return
    }

    setCart((prev) => {
      const current = prev.find((e) => e.offerId === offerId)?.quantity ?? 1
      const nextQty = current + delta
      if (nextQty <= 0) {
        return prev.filter((e) => e.offerId !== offerId)
      }
      return prev.map((e) =>
        e.offerId === offerId
          ? { ...e, quantity: Math.min(stockMax, nextQty) }
          : e,
      )
    })
  }

  const removeFromCart = (offerId: string) => {
    setCart((prev) => prev.filter((e) => e.offerId !== offerId))
  }

  const clearCart = () => setCart([])

  // Selección de llamas en modo normal
  const selectedLlamaQtyMap = useMemo(() => {
    const map: Record<string, number> = {}
    for (const entry of selectedLlamas) {
      map[entry.groupKey] = entry.quantity
    }
    return map
  }, [selectedLlamas])

  const selectedLlamaEntries = useMemo(() => {
    const llamas = data?.llamas ?? []
    const byKey = new Map(llamas.map((l) => [l.groupKey, l]))
    return selectedLlamas
      .map(({ groupKey, quantity }) => {
        const llama = byKey.get(groupKey)
        return llama
          ? { llama, quantity: Math.min(quantity, llama.quantity) }
          : null
      })
      .filter(
        (entry): entry is { llama: UnopenedLlamaItem; quantity: number } =>
          entry !== null && entry.quantity > 0,
      )
  }, [selectedLlamas, data?.llamas])

  const totalSelectedLlamas = useMemo(() => {
    return selectedLlamaEntries.reduce((sum, entry) => sum + entry.quantity, 0)
  }, [selectedLlamaEntries])

  const allLlamasSelected = useMemo(() => {
    const llamas = data?.llamas ?? []
    if (llamas.length === 0) return false
    return llamas.every(
      (llama) => (selectedLlamaQtyMap[llama.groupKey] ?? 0) >= llama.quantity,
    )
  }, [data?.llamas, selectedLlamaQtyMap])

  // Selección de llamas en Bulk Mode
  const validSelectedBulkLlamaKeys = useMemo(() => {
    const available = new Set(bulkLlamas.map((l) => l.groupKey))
    return selectedBulkLlamaKeys.filter((key) => available.has(key))
  }, [selectedBulkLlamaKeys, bulkLlamas])

  const selectedBulkLlamaKeySet = useMemo(
    () => new Set(validSelectedBulkLlamaKeys),
    [validSelectedBulkLlamaKeys],
  )

  const allBulkLlamasSelected = useMemo(() => {
    if (bulkLlamas.length === 0) return false
    return bulkLlamas.every((l) => selectedBulkLlamaKeySet.has(l.groupKey))
  }, [bulkLlamas, selectedBulkLlamaKeySet])

  const bulkSelectedCountByAccount = useMemo(() => {
    const map: Record<string, number> = {}
    for (const acc of bulkAccountLlamas) {
      let sum = 0
      for (const key of validSelectedBulkLlamaKeys) {
        sum += acc.groupCounts?.[key] ?? 0
      }
      map[acc.accountId] = sum
    }
    return map
  }, [bulkAccountLlamas, validSelectedBulkLlamaKeys])

  const totalSelectedBulkLlamas = useMemo(() => {
    return Object.values(bulkSelectedCountByAccount).reduce(
      (sum, count) => sum + count,
      0,
    )
  }, [bulkSelectedCountByAccount])

  const handleToggleSelectAllLlamas = () => {
    const llamas = data?.llamas ?? []
    if (llamas.length === 0) return
    if (allLlamasSelected) {
      setSelectedLlamas([])
      return
    }
    setSelectedLlamas(
      llamas.map((llama) => ({
        groupKey: llama.groupKey,
        quantity: llama.quantity,
      })),
    )
  }

  const handleToggleSelectAllBulkLlamas = () => {
    if (bulkLlamas.length === 0) return
    if (allBulkLlamasSelected) {
      setSelectedBulkLlamaKeys([])
      return
    }
    setSelectedBulkLlamaKeys(bulkLlamas.map((l) => l.groupKey))
  }

  const handleLlamaPlusClick = (llama: UnopenedLlamaItem) => {
    if (selectedLlamaQtyMap[llama.groupKey]) {
      setSelectedLlamas((prev) =>
        prev.filter((e) => e.groupKey !== llama.groupKey),
      )
      return
    }

    if (llama.quantity > 1) {
      setOpenLlamaModalState({ llama, mode: 'select', initialQty: 1 })
      return
    }

    setSelectedLlamas((prev) => [
      ...prev,
      { groupKey: llama.groupKey, quantity: 1 },
    ])
  }

  const handleBulkLlamaPlusClick = (llama: UnopenedLlamaItem) => {
    setSelectedBulkLlamaKeys((prev) =>
      prev.includes(llama.groupKey)
        ? prev.filter((k) => k !== llama.groupKey)
        : [...prev, llama.groupKey],
    )
  }

  const confirmSelectLlamaWithQuantity = (
    groupKey: string,
    quantity: number,
  ) => {
    setSelectedLlamas((prev) => {
      const exists = prev.some((e) => e.groupKey === groupKey)
      if (exists) {
        return prev.map((e) =>
          e.groupKey === groupKey ? { ...e, quantity } : e,
        )
      }
      return [...prev, { groupKey, quantity }]
    })
    setOpenLlamaModalState(null)
  }

  const removeSelectedLlama = (groupKey: string) => {
    setSelectedLlamas((prev) => prev.filter((e) => e.groupKey !== groupKey))
  }

  const executeBuy = async (
    entries: Array<{ item: ShopOfferItem; quantity: number }>,
  ) => {
    if (entries.length === 0) return

    const payloads = entries.map(({ item, quantity }) => ({
      offerId: item.offerId,
      currencyType: item.currencyType,
      currencySubType: item.currencySubType,
      expectedTotalPrice: item.price * quantity,
      purchaseQuantity: quantity,
      unitPrice: item.price,
    }))

    if (bulkMode) {
      if (bulkAccountIds.length === 0) {
        toast.error('Select at least one tag for Bulk Mode.')
        return
      }
      setBuying(true)
      appendHistory(
        `[UI] Bulk Buy triggered: ${entries.map((e) => `${e.item.title} x${e.quantity}`).join(', ')} (${bulkAccountIds.length} accounts)`,
      )
      try {
        const res = await window.electronAPI.stwShopBuyOffersBulk(
          bulkAccountIds,
          payloads,
        )
        appendHistory(res.logs)

        if (res.successPurchases > 0) {
          toast.success(
            `Bulk complete: ${res.successPurchases} purchase(s) across ${res.totalAccounts} account(s)` +
              (res.skippedAccountsOutOfFunds > 0
                ? ` (${res.skippedAccountsOutOfFunds} skipped: out of gold or X-Ray tickets)`
                : ''),
          )
          if (res.failedPurchases > 0) {
            toast.warning(
              `${res.failedPurchases} purchase(s) failed: ${res.error || 'unknown error'}`,
            )
          }
          setCart([])
          await Promise.all([
            loadShop(selectedAccountId || undefined),
            refreshBulkOverview(bulkAccountIds),
          ])
        } else if (res.skippedAccountsOutOfFunds > 0) {
          toast.warning(
            `${res.skippedAccountsOutOfFunds} account(s) skipped due to insufficient gold or X-Ray tickets.`,
          )
        } else if (res.failedPurchases > 0) {
          toast.error(res.error || 'Bulk purchase failed.')
        }
      } catch (err) {
        const msg = (err as Error).message || 'Bulk purchase failed'
        toast.error(msg)
        appendHistory(`[UI ERROR] executeBuyBulk: ${msg}`)
      } finally {
        setBuying(false)
      }
      return
    }

    if (!selectedAccountId) return
    setBuying(true)
    appendHistory(
      `[UI] Buy triggered: ${entries.map((e) => `${e.item.title} x${e.quantity}`).join(', ')}`,
    )
    try {
      const res = await window.electronAPI.stwShopBuyOffers(
        selectedAccountId,
        payloads,
      )
      appendHistory(res.logs)

      if (res.successCount > 0) {
        toast.success(
          res.successCount === 1
            ? 'Item purchased successfully'
            : `${res.successCount} items purchased successfully`,
        )
        await loadShop(selectedAccountId)
      }
      if (res.failedCount > 0) {
        toast.error(res.error || `${res.failedCount} purchase(s) failed`)
      }
    } catch (err) {
      const msg = (err as Error).message || 'Purchase failed'
      toast.error(msg)
      appendHistory(`[UI ERROR] executeBuy: ${msg}`)
    } finally {
      setBuying(false)
    }
  }

  const formatOpenSummarySuffix = (
    recycledCount: number,
    favoritedCount: number,
  ) => {
    const parts: string[] = []
    if (recycledCount > 0) parts.push(`${recycledCount} recycled`)
    if (favoritedCount > 0) parts.push(`${favoritedCount} favorited`)
    return parts.length > 0 ? ` (${parts.join(', ')})` : ''
  }

  const executeOpenLlamas = async (
    llama: UnopenedLlamaItem,
    count: number,
  ) => {
    if (!selectedAccountId || count <= 0) return
    setOpeningLlamaKey(llama.groupKey)
    setOpenLlamaModalState(null)
    appendHistory(`[UI] Opening ${count}x ${llama.name}...`)
    try {
      const res = await window.electronAPI.stwShopOpenLlamas(
        selectedAccountId,
        llama.itemIds,
        count,
        llamaSettings,
      )
      appendHistory(res.logs)

      if (res.openedCount > 0) {
        const suffix = formatOpenSummarySuffix(
          res.recycledCount,
          res.favoritedCount,
        )
        toast.success(
          (res.openedCount === 1
            ? `Opened 1 ${llama.name}`
            : `Opened ${res.openedCount} ${llama.name}`) + suffix,
        )
        await loadShop(selectedAccountId)
      }
      if (res.failedCount > 0) {
        toast.error(res.error || `Failed to open ${res.failedCount} llama(s)`)
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to open llamas'
      toast.error(msg)
      appendHistory(`[UI ERROR] executeOpenLlamas: ${msg}`)
    } finally {
      setOpeningLlamaKey(null)
    }
  }

  const executeOpenSelectedLlamas = async () => {
    if (!selectedAccountId || selectedLlamaEntries.length === 0) return

    setOpeningSelectedLlamas(true)
    appendHistory(
      `[UI] Opening ${totalSelectedLlamas} selected llama(s) across ${selectedLlamaEntries.length} group(s)...`,
    )

    let totalOpened = 0
    let totalRecycled = 0
    let totalFavorited = 0
    let totalFailed = 0
    let lastError: string | null = null

    try {
      if (allLlamasSelected) {
        const res = await window.electronAPI.stwShopOpenLlamas(
          selectedAccountId,
          null,
          null,
          llamaSettings,
        )
        appendHistory(res.logs)
        totalOpened += res.openedCount
        totalRecycled += res.recycledCount
        totalFavorited += res.favoritedCount
        totalFailed += res.failedCount
        if (res.error) lastError = res.error
      } else {
        for (const { llama, quantity } of selectedLlamaEntries) {
          const res = await window.electronAPI.stwShopOpenLlamas(
            selectedAccountId,
            llama.itemIds,
            quantity,
            llamaSettings,
          )
          appendHistory(res.logs)
          totalOpened += res.openedCount
          totalRecycled += res.recycledCount
          totalFavorited += res.favoritedCount
          totalFailed += res.failedCount
          if (res.error) lastError = res.error
        }
      }

      if (totalOpened > 0) {
        const suffix = formatOpenSummarySuffix(totalRecycled, totalFavorited)
        toast.success(
          (totalOpened === 1
            ? 'Opened 1 llama'
            : `Opened ${totalOpened} llamas`) + suffix,
        )
        setSelectedLlamas([])
        await loadShop(selectedAccountId)
      }
      if (totalFailed > 0) {
        toast.error(lastError || `Failed to open ${totalFailed} llama(s)`)
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to open selected llamas'
      toast.error(msg)
      appendHistory(`[UI ERROR] executeOpenSelectedLlamas: ${msg}`)
    } finally {
      setOpeningSelectedLlamas(false)
    }
  }

  const executeOpenLlamasBulk = async () => {
    if (bulkAccountIds.length === 0) {
      toast.error('Select at least one tag for Bulk Mode.')
      return
    }
    if (validSelectedBulkLlamaKeys.length === 0) {
      toast.error('Select at least one llama type to open.')
      return
    }
    setBulkOpeningLlamas(true)
    const keysToSend = allBulkLlamasSelected ? null : validSelectedBulkLlamaKeys
    appendHistory(
      `[UI] Bulk Open Llamas started: ${totalSelectedBulkLlamas} llama(s) (${
        keysToSend ? `${keysToSend.length} selected type(s)` : 'all types'
      }) across ${bulkAccountIds.length} account(s)...`,
    )
    try {
      const res = await window.electronAPI.stwShopOpenLlamasBulk(
        bulkAccountIds,
        llamaSettings,
        keysToSend,
      )
      appendHistory(res.logs)

      if (res.openedCount > 0) {
        const suffix = formatOpenSummarySuffix(
          res.recycledCount,
          res.favoritedCount,
        )
        toast.success(
          `Opened ${res.openedCount} llama(s) across ${res.totalAccounts} account(s)${suffix}`,
        )
        setSelectedBulkLlamaKeys([])
      } else if (res.failedCount === 0) {
        toast.info('No matching unopened llamas found in the selected accounts.')
      }

      if (res.failedCount > 0) {
        toast.error(res.error || `Failed to open ${res.failedCount} llama(s)`)
      }

      await Promise.all([
        loadShop(selectedAccountId || undefined),
        refreshBulkOverview(bulkAccountIds),
      ])
    } catch (err) {
      const msg = (err as Error).message || 'Bulk llama opening failed'
      toast.error(msg)
      appendHistory(`[UI ERROR] executeOpenLlamasBulk: ${msg}`)
    } finally {
      setBulkOpeningLlamas(false)
    }
  }

  const displayedHistoryLogs = useMemo(() => {
    if (showFullLog) return historyLogs
    return historyLogs
      .map(formatHistoryLineForSimpleMode)
      .filter((line): line is string => line !== null)
  }, [historyLogs, showFullLog])

  const handleCopyHistory = async () => {
    if (displayedHistoryLogs.length === 0) return
    try {
      await navigator.clipboard.writeText(displayedHistoryLogs.join('\n'))
      toast.success('History copied to clipboard')
    } catch {
      toast.error('Could not copy history')
    }
  }

  const singleUnopenedCount =
    data?.llamas.reduce((sum, item) => sum + item.quantity, 0) ?? 0
  const bulkUnopenedCount = bulkAccountLlamas.reduce(
    (sum, acc) => sum + acc.totalLlamas,
    0,
  )
  const displayedUnopenedCount = bulkMode
    ? bulkUnopenedCount
    : singleUnopenedCount

  const visibleLlamas = bulkMode ? bulkLlamas : (data?.llamas ?? [])
  const isAnyActionBusy =
    loading ||
    buying ||
    loadingBulkOverview ||
    openingLlamaKey !== null ||
    openingSelectedLlamas ||
    bulkOpeningLlamas

  return (
    <div className="p-6 max-w-[1440px] mx-auto">
      <div>
        {/* Panel principal */}
        <Card className="w-full">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>STW Shop</CardTitle>
                <CardDescription>
                  View and purchase current Save the World store items and X-Ray
                  Llamas.
                </CardDescription>
              </div>

              <div className="flex flex-col items-end gap-2.5">
                <div className="flex items-center gap-3">
                  {/* Switch grande de Bulk Mode + icono de guía ? */}
                  <div className="relative flex items-center gap-2.5">
                    <span className="text-sm font-semibold text-foreground select-none">
                      Bulk Mode
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={bulkMode}
                      disabled={isAnyActionBusy}
                      onClick={toggleBulkMode}
                      className={cn(
                        'peer inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                        bulkMode ? 'bg-primary' : 'bg-input',
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none block size-6 rounded-full bg-background shadow-lg ring-0 transition-transform',
                          bulkMode ? 'translate-x-5' : 'translate-x-0',
                        )}
                      />
                    </button>

                    <InfoTip
                      label="Bulk Mode guide"
                      triggerClassName="size-6 text-xs"
                      className="w-80 p-4 space-y-2.5"
                    >
                      <p className="text-sm font-bold tracking-wide text-white">
                        BULK MODE
                      </p>
                      <p className="text-muted-foreground">
                        Allows you to buy items in multiple accounts.
                      </p>
                      <p className="text-muted-foreground">
                        The order of the purchases would be the order you
                        added items in your cart.
                      </p>
                      <p className="text-muted-foreground">
                        If an account runs out of gold or X-Ray tickets, the
                        launcher would skip it and would not try to buy more
                        items from the list.
                      </p>
                      <p className="font-semibold text-white">
                        Be sure you select your Items in the correct order.
                      </p>
                    </InfoTip>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      loadShop(selectedAccountId || undefined)
                      if (bulkMode) refreshBulkOverview(bulkAccountIds)
                    }}
                    disabled={isAnyActionBusy}
                  >
                    {loading || loadingBulkOverview ? (
                      <UpdateIcon className="animate-spin h-4 w-4" />
                    ) : (
                      'Refresh'
                    )}
                  </Button>
                </div>
              </div>
            </div>

            {/* Barra superior: cuenta + saldos + carrito / ajustes */}
            {activeTab !== 'history' && (
              <div className="flex flex-wrap items-center gap-2 mt-3">
                {!bulkMode && data && data.accounts.length > 0 && (
                                    <select
                                      value={selectedAccountId}
                                      onChange={(e) => {
                                        setSelectedAccountId(e.target.value)
                                        loadShop(e.target.value)
                                      }}
                                      disabled={isAnyActionBusy}
                                      className="h-8 max-w-48 rounded-md border border-input bg-background px-2 text-sm truncate"
                                    >
                                      {data.accounts.map((acc) => {
                                        const fullAcc = accountList[acc.accountId]
                                        const label = fullAcc
                                          ? parseCustomDisplayName(fullAcc)
                                          : acc.displayName
                                        return (
                                          <option key={acc.accountId} value={acc.accountId}>
                                            {label}
                                          </option>
                                        )
                                      })}
                                    </select>
                                  )}
                {bulkMode && (
                  <span className="text-xs text-muted-foreground">
                    Total in {bulkAccountIds.length} accounts:
                  </span>
                )}
                {displayBalances.map((balance) => (
                  <div
                    key={balance.id}
                    title={`${balance.name}: ${balance.quantity.toLocaleString()}`}
                    className="flex items-center gap-1.5 h-8 px-2 rounded-md border bg-muted/25 text-xs"
                  >
                    {balance.imageUrl && (
                      <img
                        src={balance.imageUrl}
                        alt={balance.shortName}
                        className="size-4 object-contain shrink-0"
                      />
                    )}
                    <span className="font-bold text-white">
                      {balance.quantity.toLocaleString()}
                    </span>
                  </div>
                ))}
                {(loading || loadingBulkOverview) && (
                  <UpdateIcon className="animate-spin size-3.5 text-muted-foreground shrink-0" />
                )}

                <div className="flex items-center gap-2 mx-auto">
                  {activeTab === 'exchange' && buyAllEntries.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant={buyAllArmed ? 'destructive' : 'outline'}
                      className="gap-1.5 h-8"
                      disabled={
                        buying ||
                        buyAllNotEnoughGold ||
                        (bulkMode && bulkAccountIds.length === 0)
                      }
                      title={
                        buyAllNotEnoughGold
                          ? 'Not enough Gold'
                          : `Every Event + Weekly Gold offer with stock left (${buyAllEntries.length} offers${bulkMode ? `, ${buyAllGoldPerAccount.toLocaleString()} Gold per account` : ''}). Unlimited offers are not included.`
                      }
                      onClick={handleBuyAll}
                    >
                      {buyAllGoldIcon && (
                        <img
                          src={buyAllGoldIcon}
                          alt=""
                          className="size-4 object-contain"
                        />
                      )}
                      <span>
                        {buyAllArmed
                          ? `Confirm: spend ${buyAllGoldTotal.toLocaleString()}`
                          : `Buy all · ${buyAllGoldTotal.toLocaleString()}`}
                      </span>
                    </Button>
                  )}

                  {activeTab === 'exchange' && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            cartEntries.length > 0 ? 'default' : 'secondary'
                          }
                          className="gap-1.5 h-8"
                          title="Cart"
                        >
                          <ShoppingCartIcon className="size-4" />
                          <span>{cartEntries.length}</span>
                          {cartCurrencySummary.map((entry) => (
                            <span
                              key={entry.key}
                              className="flex items-center gap-1 pl-1.5 border-l border-current/30"
                            >
                              {entry.icon && (
                                <img
                                  src={entry.icon}
                                  alt={entry.name}
                                  className="size-3.5 object-contain"
                                />
                              )}
                              {entry.spent.toLocaleString()}
                            </span>
                          ))}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        className="w-[380px] max-w-[calc(100vw-2rem)] p-0"
                      >
                        <Card className="border-0 shadow-none">
                          <CardHeader className="pb-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <ShoppingCartIcon className="size-4 text-foreground" />
                                <CardTitle className="text-base">
                                  Cart ({cartEntries.length})
                                </CardTitle>
                              </div>
                              {cartEntries.length > 0 && (
                                <button
                                  type="button"
                                  onClick={clearCart}
                                  disabled={buying}
                                  className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </CardHeader>

                          <CardContent className="space-y-4">
                            {cartEntries.length === 0 ? (
                              <div className="py-7 text-center space-y-2">
                                <ShoppingCartIcon className="size-8 mx-auto text-muted-foreground/40" />
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                  Hover over an item&apos;s icon and click the cart to add
                                  it here.
                                </p>
                              </div>
                            ) : (
                              <>
                                <ScrollArea viewportClassName="max-h-[300px]">
                                  <div className="space-y-2 pr-3">
                                    {cartEntries.map(({ item, quantity }, index) => {
                                      const rarityStyle = RARITY_STYLES[item.rarity]
                                      const maxQty = getOfferMaxQty(item, bulkMode)
                                      const currencyKey = normalizeCurrencyKey(
                                        item.currencySubType || item.currency,
                                      )
                                      const canAffordOneMore =
                                        bulkMode ||
                                        item.price <= 0 ||
                                        getSingleAccountRemainingForKey(currencyKey) >=
                                          item.price
                                      const displayedPrice =
                                        item.price * quantity * bulkMultiplier

                                      return (
                                        <div
                                          key={item.offerId}
                                          className="flex items-center gap-2.5 p-2 rounded-md border bg-muted/20"
                                        >
                                          <div
                                            className={cn(
                                              'relative size-10 rounded border bg-muted/40 flex items-center justify-center shrink-0 overflow-hidden',
                                              rarityStyle.border,
                                            )}
                                          >
                                            {item.imageUrl && (
                                              <img
                                                src={item.imageUrl}
                                                alt={item.title}
                                                className="size-8 object-contain"
                                              />
                                            )}
                                            {bulkMode && (
                                              <span className="absolute top-0 left-0 px-1 text-[9px] font-bold bg-black/75 text-white rounded-br">
                                                #{index + 1}
                                              </span>
                                            )}
                                          </div>

                                          <div className="flex-1 min-w-0">
                                            <p className="text-xs font-semibold text-white truncate">
                                              {item.grantQuantity > 1
                                                ? `(x${item.grantQuantity}) `
                                                : ''}
                                              {item.title}
                                            </p>

                                            <div className="flex items-center justify-between gap-2 mt-1">
                                              <div className="flex items-center gap-1">
                                                {item.currencyImageUrl && (
                                                  <img
                                                    src={item.currencyImageUrl}
                                                    alt={item.currency}
                                                    className="size-3.5 object-contain"
                                                  />
                                                )}
                                                <span className="text-xs font-bold text-white">
                                                  {item.price > 0
                                                    ? displayedPrice.toLocaleString()
                                                    : 'Free'}
                                                </span>
                                              </div>

                                              <div className="flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  disabled={buying}
                                                  title={
                                                    quantity <= 1
                                                      ? 'Remove from cart'
                                                      : 'Decrease quantity'
                                                  }
                                                  onClick={() =>
                                                    updateCartQuantity(item.offerId, -1)
                                                  }
                                                  className={cn(
                                                    'size-5 rounded bg-black/40 text-xs text-white disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer',
                                                    quantity <= 1
                                                      ? 'hover:bg-destructive/80'
                                                      : 'hover:bg-black/60',
                                                  )}
                                                >
                                                  -
                                                </button>
                                                <span className="text-xs font-medium text-white w-5 text-center">
                                                  {quantity}
                                                </span>
                                                <button
                                                  type="button"
                                                  disabled={
                                                    buying ||
                                                    quantity >= maxQty ||
                                                    !canAffordOneMore
                                                  }
                                                  title={
                                                    !canAffordOneMore
                                                      ? 'Not enough currency'
                                                      : 'Increase quantity'
                                                  }
                                                  onClick={() =>
                                                    updateCartQuantity(item.offerId, 1)
                                                  }
                                                  className="size-5 rounded bg-black/40 hover:bg-black/60 text-xs text-white disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                                                >
                                                  +
                                                </button>
                                              </div>
                                            </div>
                                          </div>

                                          <button
                                            type="button"
                                            onClick={() => removeFromCart(item.offerId)}
                                            disabled={buying}
                                            title="Remove"
                                            className="text-muted-foreground hover:text-destructive transition-colors p-1 shrink-0 cursor-pointer"
                                          >
                                            <CloseIcon className="size-3.5" />
                                          </button>
                                        </div>
                                      )
                                    })}
                                  </div>
                                </ScrollArea>

                                <div className="border-t pt-3 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                                      Total Cost
                                    </p>
                                    {bulkMode && (
                                      <span className="text-[11px] text-muted-foreground">
                                        × {bulkAccountIds.length}{' '}
                                        {bulkAccountIds.length === 1
                                          ? 'account'
                                          : 'accounts'}
                                      </span>
                                    )}
                                  </div>

                                  {cartCurrencySummary.length === 0 ? (
                                    <div className="flex items-center justify-between text-sm">
                                      <span className="text-muted-foreground">Price</span>
                                      <span className="font-bold text-white">Free</span>
                                    </div>
                                  ) : (
                                    cartCurrencySummary.map((entry) => {
                                      const isInsufficient =
                                        !bulkMode &&
                                        entry.remaining !== null &&
                                        entry.remaining < 0
                                      return (
                                        <div
                                          key={entry.key}
                                          className="flex items-center justify-between text-sm gap-2"
                                        >
                                          <span className="text-muted-foreground font-medium truncate">
                                            {entry.name}
                                          </span>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {entry.icon && (
                                              <img
                                                src={entry.icon}
                                                alt={entry.name}
                                                className="size-4 object-contain"
                                              />
                                            )}
                                            <span
                                              className={cn(
                                                'font-bold',
                                                isInsufficient
                                                  ? 'text-destructive'
                                                  : 'text-white',
                                              )}
                                            >
                                              {entry.spent.toLocaleString()}
                                            </span>
                                          </div>
                                        </div>
                                      )
                                    })
                                  )}
                                </div>

                                {!bulkMode && remainingBalancesSummary.length > 0 && (
                                  <div className="border-t pt-3 space-y-2">
                                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                                      Remaining After Purchase
                                    </p>

                                    {remainingBalancesSummary.map((entry) => {
                                      const remaining = entry.remaining ?? 0
                                      const isInsufficient = remaining < 0

                                      return (
                                        <div
                                          key={`rem-${entry.key}`}
                                          className="flex items-center justify-between text-sm gap-2"
                                        >
                                          <span className="text-muted-foreground font-medium truncate">
                                            {entry.name}
                                          </span>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {entry.icon && (
                                              <img
                                                src={entry.icon}
                                                alt={entry.name}
                                                className="size-4 object-contain"
                                              />
                                            )}
                                            <span
                                              className={cn(
                                                'font-bold',
                                                isInsufficient
                                                  ? 'text-destructive'
                                                  : 'text-emerald-400',
                                              )}
                                            >
                                              {remaining.toLocaleString()}
                                            </span>
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}

                                <Button
                                  className="w-full font-semibold"
                                  onClick={() => executeBuy(cartEntries)}
                                  disabled={
                                    buying ||
                                    loading ||
                                    cartEntries.length === 0 ||
                                    hasInsufficientFunds ||
                                    (bulkMode && bulkAccountIds.length === 0)
                                  }
                                >
                                  {buying ? (
                                    <UpdateIcon className="animate-spin h-4 w-4 mr-2" />
                                  ) : null}
                                  {bulkMode
                                    ? bulkAccountIds.length === 0
                                      ? 'Select Tags First'
                                      : `Buy (${cartEntries.length}) on ${bulkAccountIds.length} Accounts`
                                    : hasInsufficientFunds
                                      ? 'Not Enough Funds'
                                      : `Buy (${cartEntries.length})`}
                                </Button>
                              </>
                            )}
                          </CardContent>
                        </Card>
                      </PopoverContent>
                    </Popover>
                  )}

                  {activeTab === 'llamas' && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="gap-1.5 h-8"
                        >
                          <GearIcon className="size-4" />
                          <span>Settings</span>
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        className="w-[340px] max-w-[calc(100vw-2rem)] p-0"
                      >
                        <Card className="border-0 shadow-none">
                          <CardHeader className="pb-3 space-y-2">
                            <CardTitle className="text-base">Settings</CardTitle>
                          </CardHeader>

                          <CardContent className="space-y-4">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-white select-none">
                                  Recycle
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={llamaSettings.recycle}
                                  disabled={isAnyActionBusy}
                                  onClick={() =>
                                    setLlamaSettings((prev) => {
                                      const next = !prev.recycle
                                      appendHistory(
                                        `[SETTINGS] Recycle -> ${next ? 'ON' : 'OFF'}`,
                                      )
                                      return { ...prev, recycle: next }
                                    })
                                  }
                                  className={cn(
                                    'peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                                    llamaSettings.recycle ? 'bg-primary' : 'bg-input',
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'pointer-events-none block size-4 rounded-full bg-background shadow-lg ring-0 transition-transform',
                                      llamaSettings.recycle
                                        ? 'translate-x-4'
                                        : 'translate-x-0',
                                    )}
                                  />
                                </button>
                              </div>

                              {llamaSettings.recycle && (
                                <div className="space-y-2 rounded-md border bg-muted/20 p-2.5">
                                  {RECYCLE_CATEGORIES.map(({ key, label }) => (
                                    <div
                                      key={key}
                                      className="flex items-center justify-between gap-2"
                                    >
                                      <span className="text-xs font-medium text-muted-foreground">
                                        {label}
                                      </span>
                                      <select
                                        value={llamaSettings.recycleRarities[key]}
                                        disabled={isAnyActionBusy}
                                        onChange={(e) =>
                                          updateRecycleRarity(
                                            key,
                                            e.target.value as RecycleRarityOption,
                                          )
                                        }
                                        className="h-7 w-32 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                                      >
                                        {RECYCLE_RARITY_OPTIONS.map((option) => (
                                          <option key={option} value={option}>
                                            {option}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="border-t pt-3 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-white select-none">
                                  Check for 6th Perks
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={llamaSettings.checkSixthPerks}
                                    disabled={isAnyActionBusy}
                                    onClick={() =>
                                      setLlamaSettings((prev) => {
                                        const next = !prev.checkSixthPerks
                                        appendHistory(
                                          `[SETTINGS] Check for 6th Perks -> ${next ? 'ON' : 'OFF'}`,
                                        )
                                        return { ...prev, checkSixthPerks: next }
                                      })
                                    }
                                    className={cn(
                                      'peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                                      llamaSettings.checkSixthPerks
                                        ? 'bg-primary'
                                        : 'bg-input',
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        'pointer-events-none block size-4 rounded-full bg-background shadow-lg ring-0 transition-transform',
                                        llamaSettings.checkSixthPerks
                                          ? 'translate-x-4'
                                          : 'translate-x-0',
                                      )}
                                    />
                                  </button>
                                  <SettingInfoTooltip
                                    title="Check for 6th Perks"
                                    lines={[
                                      'Highest priority when opening choice packs: automatically picks weapon schematics with a 6th perk you do not own yet.',
                                      'When Recycle is enabled, protects weapons with a missing 6th perk from being recycled and automatically marks them as Favorite (for non-legendary or duplicate weapons) so you can easily find them.',
                                    ]}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-white select-none">
                                  Check for Collection Book
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={llamaSettings.checkCollectionBook}
                                    disabled={isAnyActionBusy}
                                    onClick={() =>
                                      setLlamaSettings((prev) => {
                                        const next = !prev.checkCollectionBook
                                        appendHistory(
                                          `[SETTINGS] Check for Collection Book -> ${next ? 'ON' : 'OFF'}`,
                                        )
                                        return { ...prev, checkCollectionBook: next }
                                      })
                                    }
                                    className={cn(
                                      'peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                                      llamaSettings.checkCollectionBook
                                        ? 'bg-primary'
                                        : 'bg-input',
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        'pointer-events-none block size-4 rounded-full bg-background shadow-lg ring-0 transition-transform',
                                        llamaSettings.checkCollectionBook
                                          ? 'translate-x-4'
                                          : 'translate-x-0',
                                      )}
                                    />
                                  </button>
                                  <SettingInfoTooltip
                                    title="Check for Collection Book"
                                    lines={[
                                      'Only used when choosing between multiple options in choice packs.',
                                      'Prioritizes cards that are missing from your Collection Book (second in priority after missing 6th Perks).',
                                      'Does not block recycling, since recycled items are automatically sent to the Collection Book if their slot is empty.',
                                    ]}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-white select-none">
                                  Check for 1 copy of each card
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={llamaSettings.keepOneCopy}
                                    disabled={isAnyActionBusy}
                                    onClick={() =>
                                      setLlamaSettings((prev) => {
                                        const next = !prev.keepOneCopy
                                        appendHistory(
                                          `[SETTINGS] Check for 1 copy of each card -> ${next ? 'ON' : 'OFF'}`,
                                        )
                                        return { ...prev, keepOneCopy: next }
                                      })
                                    }
                                    className={cn(
                                      'peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                                      llamaSettings.keepOneCopy
                                        ? 'bg-primary'
                                        : 'bg-input',
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        'pointer-events-none block size-4 rounded-full bg-background shadow-lg ring-0 transition-transform',
                                        llamaSettings.keepOneCopy
                                          ? 'translate-x-4'
                                          : 'translate-x-0',
                                      )}
                                    />
                                  </button>
                                  <SettingInfoTooltip
                                    title="Check for 1 copy of each card"
                                    lines={[
                                      'Applies to Heroes, Weapons, and Traps when Recycle is enabled. Keeps at least 1 copy in your inventory and recycles duplicates or lower rarities.',
                                      'If a higher-rarity version of the same card drops, keeps the higher rarity and recycles the lower-rarity copy (favorited and leveled-up cards are never touched).',
                                      'Defenders and Survivors skip this check and always follow your Recycle rarity filter.',
                                    ]}
                                  />
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </PopoverContent>
                    </Popover>
                  )}

                  {activeTab === 'llamas' && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            (bulkMode
                              ? validSelectedBulkLlamaKeys.length
                              : selectedLlamaEntries.length) > 0
                              ? 'default'
                              : 'secondary'
                          }
                          className="gap-1.5 h-8"
                        >
                          {bulkMode ? 'Bulk open' : 'Selected'} (
                          {bulkMode
                            ? validSelectedBulkLlamaKeys.length
                            : selectedLlamaEntries.length}
                          )
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        className="w-[380px] max-w-[calc(100vw-2rem)] p-0"
                      >
                        {bulkMode ? (
                          <Card className="border-0 shadow-none">
                            <CardHeader className="pb-3">
                              <div className="flex items-center justify-between gap-2">
                                <CardTitle className="text-base">
                                  Unopened Llamas ({bulkAccountLlamas.length})
                                </CardTitle>
                                <div className="flex items-center gap-2">
                                  {validSelectedBulkLlamaKeys.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedBulkLlamaKeys([])}
                                      disabled={isAnyActionBusy}
                                      className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-40"
                                    >
                                      Clear
                                    </button>
                                  )}
                                  {loadingBulkOverview && (
                                    <UpdateIcon className="animate-spin size-3.5 text-muted-foreground shrink-0" />
                                  )}
                                </div>
                              </div>
                            </CardHeader>

                            <CardContent className="space-y-4">
                              {bulkAccountIds.length === 0 ? (
                                <p className="text-xs text-muted-foreground text-center py-6 leading-relaxed">
                                  Select one or more tags to list the unopened llamas per
                                  account.
                                </p>
                              ) : loadingBulkOverview ? (
                                <div className="flex items-center justify-center py-6 text-xs text-muted-foreground gap-2">
                                  <UpdateIcon className="animate-spin size-3.5" />
                                  <span>Scanning accounts...</span>
                                </div>
                              ) : (
                                <>
                                  <ScrollArea viewportClassName="max-h-[300px]">
                                    <div className="space-y-1.5 pr-3">
                                      {bulkAccountLlamas.map((acc) => {
                                        const fullAcc = accountList[acc.accountId]
                                        const label = fullAcc
                                          ? parseCustomDisplayName(fullAcc)
                                          : acc.displayName
                                        const selectedCount =
                                          bulkSelectedCountByAccount[acc.accountId] ?? 0
                                        const showSplit =
                                          !allBulkLlamasSelected && acc.totalLlamas > 0

                                        return (
                                          <div
                                            key={acc.accountId}
                                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border bg-muted/20"
                                          >
                                            <span
                                              title={label}
                                              className="text-xs font-medium text-white truncate"
                                            >
                                              {label}
                                            </span>
                                            <span
                                              className={cn(
                                                'text-xs font-bold px-2 py-0.5 rounded shrink-0',
                                                selectedCount > 0
                                                  ? 'bg-primary/20 text-white'
                                                  : 'bg-black/40 text-muted-foreground',
                                              )}
                                            >
                                              {showSplit
                                                ? `${selectedCount.toLocaleString()} / ${acc.totalLlamas.toLocaleString()}`
                                                : selectedCount.toLocaleString()}
                                            </span>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  </ScrollArea>

                                  {validSelectedBulkLlamaKeys.length === 0 &&
                                    bulkUnopenedCount > 0 && (
                                      <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                                        Hover over a llama&apos;s icon and click
                                        &quot;+&quot; or use &quot;Select All&quot;.
                                      </p>
                                    )}

                                  <div className="border-t pt-3 flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground font-medium">
                                      Total Llamas
                                    </span>
                                    <span className="text-base font-bold text-white">
                                      {totalSelectedBulkLlamas.toLocaleString()}
                                    </span>
                                  </div>

                                  <Button
                                    className="w-full font-semibold"
                                    onClick={executeOpenLlamasBulk}
                                    disabled={
                                      isAnyActionBusy ||
                                      bulkAccountIds.length === 0 ||
                                      totalSelectedBulkLlamas === 0
                                    }
                                  >
                                    {bulkOpeningLlamas ? (
                                      <UpdateIcon className="animate-spin h-4 w-4 mr-2" />
                                    ) : null}
                                    Start
                                  </Button>
                                </>
                              )}
                            </CardContent>
                          </Card>
                        ) : (
                          <Card className="border-0 shadow-none">
                            <CardHeader className="pb-3">
                              <div className="flex items-center justify-between gap-2">
                                <CardTitle className="text-base">
                                  Selected Llamas ({selectedLlamaEntries.length})
                                </CardTitle>
                                {selectedLlamaEntries.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedLlamas([])}
                                    disabled={isAnyActionBusy}
                                    className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-40"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </CardHeader>

                            <CardContent className="space-y-4">
                              {selectedLlamaEntries.length === 0 ? (
                                <div className="py-6 text-center space-y-2">
                                  <PlusIcon className="size-7 mx-auto text-muted-foreground/40" />
                                  <p className="text-xs text-muted-foreground leading-relaxed">
                                    Hover over a llama&apos;s icon and click &quot;+&quot;
                                    to select it here.
                                  </p>
                                </div>
                              ) : (
                                <>
                                  <ScrollArea viewportClassName="max-h-[300px]">
                                    <div className="space-y-2 pr-3">
                                      {selectedLlamaEntries.map(({ llama, quantity }) => {
                                        const rarityStyle = RARITY_STYLES[llama.rarity]
                                        const rarityGlow = RARITY_GLOW[llama.rarity]

                                        return (
                                          <div
                                            key={llama.groupKey}
                                            onClick={() => {
                                              if (!isAnyActionBusy && llama.quantity > 1) {
                                                setOpenLlamaModalState({
                                                  llama,
                                                  mode: 'select',
                                                  initialQty: quantity,
                                                })
                                              }
                                            }}
                                            title={
                                              llama.quantity > 1
                                                ? `${llama.name} (x${quantity}) — Click to adjust quantity`
                                                : llama.name
                                            }
                                            className={cn(
                                              'flex items-center gap-2.5 p-2 rounded-md border bg-muted/20',
                                              llama.quantity > 1 &&
                                                !isAnyActionBusy &&
                                                'cursor-pointer hover:bg-muted/35 transition-colors',
                                            )}
                                          >
                                            <div
                                              className={cn(
                                                'relative size-10 rounded border bg-muted/40 flex items-center justify-center shrink-0 overflow-hidden',
                                                rarityStyle.border,
                                              )}
                                            >
                                              <div
                                                className={cn(
                                                  'absolute inset-0.5 rounded-full blur-md pointer-events-none',
                                                  rarityGlow.halo,
                                                )}
                                              />
                                              {llama.imageUrl && (
                                                <img
                                                  src={llama.imageUrl}
                                                  alt={llama.name}
                                                  className={cn(
                                                    'relative z-10 size-8 object-contain',
                                                    rarityGlow.dropShadow,
                                                  )}
                                                />
                                              )}
                                            </div>

                                            <p className="flex-1 min-w-0 text-xs font-semibold text-white truncate">
                                              {llama.name}
                                            </p>

                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation()
                                                removeSelectedLlama(llama.groupKey)
                                              }}
                                              disabled={isAnyActionBusy}
                                              title="Remove"
                                              className="text-muted-foreground hover:text-destructive transition-colors p-1 shrink-0 cursor-pointer disabled:opacity-40"
                                            >
                                              <CloseIcon className="size-3.5" />
                                            </button>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  </ScrollArea>

                                  <div className="border-t pt-3 flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground font-medium">
                                      Total Llamas
                                    </span>
                                    <span className="text-base font-bold text-white">
                                      {totalSelectedLlamas.toLocaleString()}
                                    </span>
                                  </div>

                                  <Button
                                    className="w-full font-semibold"
                                    onClick={executeOpenSelectedLlamas}
                                    disabled={
                                      isAnyActionBusy || selectedLlamaEntries.length === 0
                                    }
                                  >
                                    {openingSelectedLlamas ? (
                                      <UpdateIcon className="animate-spin h-4 w-4 mr-2" />
                                    ) : null}
                                    Open ({totalSelectedLlamas.toLocaleString()})
                                  </Button>
                                </>
                              )}
                            </CardContent>
                          </Card>
                        )}
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
              </div>
            )}

            {/* Ventana de selección de Tags cuando Bulk Mode está activo */}
            {bulkMode && activeTab !== 'history' && (
              <div className="mt-3 rounded-lg border bg-muted/25 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Select Account Tags
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-white">
                      {bulkAccountIds.length}{' '}
                      {bulkAccountIds.length === 1 ? 'account' : 'accounts'}{' '}
                      matched
                    </span>
                    {selectedBulkTags.length > 0 && (
                      <button
                        type="button"
                        disabled={bulkOpeningLlamas || buying}
                        onClick={() => setSelectedBulkTags([])}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-40"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={bulkOpeningLlamas || buying}
                    onClick={() => toggleBulkTag(ALL_ACCOUNTS_TAG)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50',
                      selectedBulkTags.includes(ALL_ACCOUNTS_TAG)
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input bg-background/70 text-foreground hover:bg-muted',
                    )}
                  >
                    <span>All Accounts</span>
                    <span className="opacity-75">({accountsArray.length})</span>
                  </button>

                  {tagsArray.map(([tagName, color]) => {
                    const isSelected = selectedBulkTags.includes(tagName)
                    const tagColor = color ?? defaultColor
                    const count = getTagAccountCount(tagName)

                    return (
                      <button
                        key={tagName}
                        type="button"
                        disabled={bulkOpeningLlamas || buying}
                        onClick={() => toggleBulkTag(tagName)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50',
                          isSelected
                            ? 'border-primary bg-primary/20 text-white'
                            : 'border-input bg-background/70 text-muted-foreground hover:text-foreground hover:bg-muted',
                        )}
                      >
                        <span
                          className="size-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: tagColor }}
                        />
                        <span>{tagName}</span>
                        <span className="opacity-70">({count})</span>
                      </button>
                    )
                  })}
                </div>

                {tagsArray.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    No custom tags found. You can select &quot;All
                    Accounts&quot; or create tags in Account Management.
                  </p>
                )}
              </div>
            )}

            {/* Pestañas: Exchange | Unopened Llamas | History */}
            <div className="flex gap-2 pt-3 border-b">
              <button
                type="button"
                onClick={() => setActiveTab('exchange')}
                className={cn(
                  'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer',
                  activeTab === 'exchange'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Exchange
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('llamas')}
                className={cn(
                  'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer',
                  activeTab === 'llamas'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Unopened Llamas{' '}
                {data || bulkMode ? `(${displayedUnopenedCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={cn(
                  'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer',
                  activeTab === 'history'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                History {historyLogs.length > 0 ? `(${historyLogs.length})` : ''}
              </button>
            </div>
          </CardHeader>

          <CardContent>
            {(ipcError || data?.error) && (
              <p className="text-sm text-destructive mb-4">
                {ipcError || data?.error}
              </p>
            )}

            {loading && !data && activeTab !== 'history' ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
                <UpdateIcon className="animate-spin h-4 w-4" />
                <span>Loading STW Shop...</span>
              </div>
            ) : activeTab === 'exchange' ? (
              <div className="space-y-7">
                <ShopSection
                  title="Event Items"
                  items={data?.exchange.eventItems ?? []}
                  cartQtyMap={cartQtyMap}
                  bulkMode={bulkMode}
                  getSingleRemaining={getSingleAccountRemainingForKey}
                  onCartClick={handleCartIconClick}
                  onBuySingle={(item) => executeBuy([{ item, quantity: 1 }])}
                  buying={buying}
                />
                <ShopSection
                  title="Weekly Items"
                  items={data?.exchange.weeklyItems ?? []}
                  cartQtyMap={cartQtyMap}
                  bulkMode={bulkMode}
                  getSingleRemaining={getSingleAccountRemainingForKey}
                  onCartClick={handleCartIconClick}
                  onBuySingle={(item) => executeBuy([{ item, quantity: 1 }])}
                  buying={buying}
                />
                <ShopSection
                  title="X-Ray Llamas"
                  items={data?.exchange.xrayLlamas ?? []}
                  cartQtyMap={cartQtyMap}
                  bulkMode={bulkMode}
                  getSingleRemaining={getSingleAccountRemainingForKey}
                  onCartClick={handleCartIconClick}
                  onBuySingle={(item) => executeBuy([{ item, quantity: 1 }])}
                  buying={buying}
                  isLlamaGrid
                />
                <ShopSection
                  title="Event Llamas"
                  items={data?.exchange.eventLlamas ?? []}
                  cartQtyMap={cartQtyMap}
                  bulkMode={bulkMode}
                  disabledInBulk={bulkMode}
                  getSingleRemaining={getSingleAccountRemainingForKey}
                  onCartClick={handleCartIconClick}
                  onBuySingle={(item) => executeBuy([{ item, quantity: 1 }])}
                  buying={buying}
                  isLlamaGrid
                />
              </div>
            ) : activeTab === 'llamas' ? (
              <div className="space-y-5">
                <div className="space-y-2 border-b pb-4">
                  <h3 className="text-base font-semibold text-white">
                    Unopened Llamas
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Allows you to open your owned but unopened llamas.
                  </p>
                  <p className="text-xs text-amber-400/95 font-medium leading-relaxed">
                    NOTE: Overloading your inventory may cause large server
                    responses or even make the game inaccessible. Use with
                    caution.
                  </p>
                </div>

                {bulkMode && bulkAccountIds.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">
                    Select at least one tag above to view unopened llamas across
                    your accounts.
                  </p>
                ) : bulkMode && loadingBulkOverview ? (
                  <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
                    <UpdateIcon className="animate-spin h-4 w-4" />
                    <span>Loading unopened llamas across accounts...</span>
                  </div>
                ) : visibleLlamas.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">
                    {bulkMode
                      ? 'The selected accounts have no unopened llamas.'
                      : 'This account has no unopened llamas.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        variant={
                          (bulkMode ? allBulkLlamasSelected : allLlamasSelected)
                            ? 'default'
                            : 'secondary'
                        }
                        disabled={isAnyActionBusy}
                        onClick={
                          bulkMode
                            ? handleToggleSelectAllBulkLlamas
                            : handleToggleSelectAllLlamas
                        }
                        className="h-8 text-xs font-semibold"
                      >
                        {(bulkMode ? allBulkLlamasSelected : allLlamasSelected)
                          ? 'Deselect All'
                          : 'Select All'}
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        {visibleLlamas.length}{' '}
                        {visibleLlamas.length === 1 ? 'type' : 'types'}
                      </span>
                    </div>

                    <div
                      className={cn(
                        'grid gap-2',
                        bulkMode
                          ? 'grid-cols-[repeat(auto-fill,minmax(105px,1fr))]'
                          : 'grid-cols-[repeat(auto-fill,minmax(120px,1fr))]',
                      )}
                    >
                      {visibleLlamas.map((llama) => {
                        const rarityStyle = RARITY_STYLES[llama.rarity]
                        const rarityGlow = RARITY_GLOW[llama.rarity]
                        const isOpeningThis = openingLlamaKey === llama.groupKey
                        const selectedQty = bulkMode
                          ? selectedBulkLlamaKeySet.has(llama.groupKey)
                            ? llama.quantity
                            : 0
                          : (selectedLlamaQtyMap[llama.groupKey] ?? 0)
                        const isSelected = selectedQty > 0

                        return (
                          <div
                            key={llama.groupKey}
                            className={cn(
                              'rounded-lg border bg-card p-2 flex flex-col justify-between gap-1.5 transition-all overflow-hidden',
                              bulkMode ? 'aspect-square' : 'aspect-[2/3]',
                              rarityStyle.border,
                            )}
                          >
                            {/* Icono con glow de rareza + botón "+" al hacer hover */}
                            <div className="group/icon relative flex-1 min-h-0 w-full flex items-center justify-center p-0.5 rounded-md overflow-hidden">
                              <div
                                className={cn(
                                  'absolute inset-2 rounded-full blur-xl pointer-events-none',
                                  rarityGlow.halo,
                                )}
                              />
                              {llama.imageUrl && (
                                <img
                                  src={llama.imageUrl}
                                  alt={llama.name}
                                  className={cn(
                                    'relative z-10 w-full h-full max-w-[92%] max-h-[92%] object-contain transition-all duration-150',
                                    rarityGlow.dropShadow,
                                    isSelected && 'blur-[2px] opacity-60',
                                    !isSelected &&
                                      'group-hover/icon:blur-[1.5px] group-hover/icon:opacity-50',
                                  )}
                                />
                              )}

                              <button
                                type="button"
                                disabled={isAnyActionBusy}
                                onClick={() =>
                                  bulkMode
                                    ? handleBulkLlamaPlusClick(llama)
                                    : handleLlamaPlusClick(llama)
                                }
                                title={
                                  isSelected
                                    ? 'Remove from selection'
                                    : 'Add to selection'
                                }
                                className={cn(
                                  'absolute inset-0 z-20 flex flex-col items-center justify-center rounded-md transition-all duration-150 cursor-pointer disabled:cursor-not-allowed',
                                  isSelected
                                    ? 'opacity-100 bg-black/40 text-white'
                                    : 'opacity-0 group-hover/icon:opacity-100 bg-black/45 text-white hover:bg-black/60',
                                )}
                              >
                                {isSelected ? (
                                  <CheckIcon className="size-6 drop-shadow" />
                                ) : (
                                  <PlusIcon className="size-7 drop-shadow" />
                                )}
                                {isSelected && selectedQty > 1 && (
                                  <span className="text-[11px] font-bold leading-none mt-0.5">
                                    x{selectedQty.toLocaleString()}
                                  </span>
                                )}
                              </button>
                            </div>

                            {/* Nombre, contador y botones */}
                            <div
                              className={cn(
                                'flex flex-col items-center text-center gap-1 shrink-0 transition-all duration-150',
                                isSelected &&
                                  'blur-[2px] pointer-events-none select-none',
                              )}
                            >
                              <p
                                title={llama.name}
                                className="text-[11px] font-semibold text-white leading-tight line-clamp-2 w-full"
                              >
                                {llama.name}
                              </p>

                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-black/55 text-white leading-none">
                                {llama.quantity.toLocaleString()} left
                              </span>

                              {!bulkMode && (
                                <div className="flex flex-col gap-1 w-full pt-0.5">
                                  <Button
                                    size="sm"
                                    className="w-full h-6 px-2 text-[10px] font-semibold"
                                    disabled={isAnyActionBusy}
                                    onClick={() => {
                                      if (llama.quantity > 1) {
                                        setOpenLlamaModalState({
                                          llama,
                                          mode: 'open',
                                        })
                                      } else {
                                        executeOpenLlamas(llama, 1)
                                      }
                                    }}
                                  >
                                    {isOpeningThis ? (
                                      <UpdateIcon className="animate-spin h-2.5 w-2.5 mr-1" />
                                    ) : null}
                                    Open
                                  </Button>

                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    className="w-full h-6 px-2 text-[10px] font-semibold"
                                    disabled={isAnyActionBusy}
                                    onClick={() =>
                                      executeOpenLlamas(llama, llama.quantity)
                                    }
                                  >
                                    Claim all
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Pestaña History */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      History
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {showFullLog ? 'Full activity log' : 'Activity log'} (
                      {displayedHistoryLogs.length} lines).
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-white select-none">
                        Full Log
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showFullLog}
                        onClick={() => setShowFullLog((prev) => !prev)}
                        className={cn(
                          'peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                          showFullLog ? 'bg-primary' : 'bg-input',
                        )}
                      >
                        <span
                          className={cn(
                            'pointer-events-none block size-4 rounded-full bg-background shadow-lg ring-0 transition-transform',
                            showFullLog ? 'translate-x-4' : 'translate-x-0',
                          )}
                        />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleCopyHistory}
                        disabled={displayedHistoryLogs.length === 0}
                      >
                        Copy
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setHistoryLogs([])}
                        disabled={historyLogs.length === 0}
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                </div>

                <ScrollArea className="h-[560px] rounded-md border bg-black/50">
                  <pre className="p-3.5 text-xs font-mono text-zinc-200 whitespace-pre-wrap break-all leading-relaxed select-text">
                    {displayedHistoryLogs.length === 0
                      ? 'No activity recorded yet.'
                      : displayedHistoryLogs.join('\n')}
                  </pre>
                </ScrollArea>
              </div>
            )}
          </CardContent>
        </Card>

      </div>

      {/* Modal selector de cantidad con slider para ítems de la tienda */}
      {quantityModalOffer && (
        <QuantityPickerModal
          item={quantityModalOffer}
          bulkMode={bulkMode}
          accountMultiplier={bulkMultiplier}
          maxAllowed={getMaxAffordableForItem(quantityModalOffer)}
          onClose={() => setQuantityModalOffer(null)}
          onConfirm={(qty) =>
            confirmAddWithQuantity(quantityModalOffer.offerId, qty)
          }
        />
      )}

      {/* Modal selector de cantidad con slider para abrir o seleccionar llamas */}
      {openLlamaModalState && (
        <OpenLlamaModal
          llama={openLlamaModalState.llama}
          mode={openLlamaModalState.mode}
          initialQty={openLlamaModalState.initialQty}
          onClose={() => setOpenLlamaModalState(null)}
          onConfirm={(qty) => {
            if (openLlamaModalState.mode === 'select') {
              confirmSelectLlamaWithQuantity(
                openLlamaModalState.llama.groupKey,
                qty,
              )
            } else {
              executeOpenLlamas(openLlamaModalState.llama, qty)
            }
          }}
        />
      )}
    </div>
  )
}

function QuantityPickerModal({
  item,
  bulkMode,
  accountMultiplier,
  maxAllowed,
  onClose,
  onConfirm,
}: {
  item: ShopOfferItem
  bulkMode: boolean
  accountMultiplier: number
  maxAllowed: number
  onClose: () => void
  onConfirm: (quantity: number) => void
}) {
  const stockMax = getOfferMaxQty(item, bulkMode)
  const effectiveMax = Math.max(1, Math.min(stockMax, maxAllowed))
  const cappedByBalance = !bulkMode && effectiveMax < stockMax
  const [qty, setQty] = useState(1)
  const rarityStyle = RARITY_STYLES[item.rarity]

  useEffect(() => {
    setQty(1)
  }, [item.offerId])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const totalPrice = item.price * qty * accountMultiplier
  const totalGrantUnits = item.grantQuantity * qty

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className={cn(
          'w-full max-w-md rounded-xl bg-card border-2 shadow-2xl p-5 space-y-5',
          rarityStyle.border,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={cn(
              'size-16 rounded-lg border bg-muted/40 flex items-center justify-center shrink-0 overflow-hidden',
              rarityStyle.border,
            )}
          >
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt={item.title}
                className="size-14 object-contain"
              />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
              {item.category}
            </p>
            <h3 className="text-base font-bold text-white truncate">
              {item.grantQuantity > 1 ? `(x${item.grantQuantity}) ` : ''}
              {item.title}
            </h3>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={cn('text-xs font-medium', rarityStyle.text)}>
                {rarityStyle.label}
              </span>
              {!bulkMode && item.remaining !== null && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-black/50 text-white">
                  {item.remaining} left
                </span>
              )}
              {bulkMode && item.limit > 0 && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-black/50 text-white">
                  max {item.limit} / acc
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1 self-start cursor-pointer"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>

        <div className="space-y-3 bg-muted/20 border rounded-lg p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground font-medium">
              {bulkMode ? 'Quantity per account' : 'Quantity'}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-white">
                {qty} / {effectiveMax}
              </span>
              {item.grantQuantity > 1 && (
                <span className="text-xs text-muted-foreground">
                  ({totalGrantUnits.toLocaleString()} total)
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setQty((prev) => Math.max(1, prev - 1))}
              disabled={qty <= 1}
              className="size-7 rounded bg-black/40 hover:bg-black/60 text-sm font-bold text-white disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
            >
              -
            </button>

            <input
              type="range"
              min={1}
              max={effectiveMax}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="flex-1 h-2 rounded-lg accent-white cursor-pointer"
            />

            <button
              type="button"
              onClick={() =>
                setQty((prev) => Math.min(effectiveMax, prev + 1))
              }
              disabled={qty >= effectiveMax}
              className="size-7 rounded bg-black/40 hover:bg-black/60 text-sm font-bold text-white disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
            >
              +
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <button
              type="button"
              onClick={() => setQty(1)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Min (1)
            </button>
            <button
              type="button"
              onClick={() => setQty(effectiveMax)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              {cappedByBalance
                ? `Max affordable (${effectiveMax})`
                : `Max (${effectiveMax})`}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-black/35">
          <span className="text-sm text-muted-foreground font-medium">
            {bulkMode
              ? `Total Price (×${accountMultiplier})`
              : 'Total Price'}
          </span>
          <div className="flex items-center gap-1.5">
            {item.currencyImageUrl && (
              <img
                src={item.currencyImageUrl}
                alt={item.currency}
                className="size-4 object-contain"
              />
            )}
            <span className="text-base font-bold text-white">
              {item.price > 0 ? totalPrice.toLocaleString() : 'Free'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onConfirm(qty)} className="px-5 font-semibold">
            Add to Cart
          </Button>
        </div>
      </div>
    </div>
  )
}

function OpenLlamaModal({
  llama,
  mode = 'open',
  initialQty = 1,
  onClose,
  onConfirm,
}: {
  llama: UnopenedLlamaItem
  mode?: 'open' | 'select'
  initialQty?: number
  onClose: () => void
  onConfirm: (quantity: number) => void
}) {
  const maxQty = Math.max(1, llama.quantity)
  const clampedInitial = Math.min(maxQty, Math.max(1, initialQty))
  const [qty, setQty] = useState(clampedInitial)
  const rarityStyle = RARITY_STYLES[llama.rarity]
  const rarityGlow = RARITY_GLOW[llama.rarity]

  useEffect(() => {
    setQty(Math.min(maxQty, Math.max(1, initialQty)))
  }, [llama.groupKey, initialQty, maxQty])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className={cn(
          'w-full max-w-md rounded-xl bg-card border-2 shadow-2xl p-5 space-y-5',
          rarityStyle.border,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={cn(
              'relative size-16 rounded-lg border bg-muted/40 flex items-center justify-center shrink-0 overflow-hidden',
              rarityStyle.border,
            )}
          >
            <div
              className={cn(
                'absolute inset-1 rounded-full blur-md pointer-events-none',
                rarityGlow.halo,
              )}
            />
            {llama.imageUrl && (
              <img
                src={llama.imageUrl}
                alt={llama.name}
                className={cn(
                  'relative z-10 size-14 object-contain',
                  rarityGlow.dropShadow,
                )}
              />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
              UNOPENED LLAMAS
            </p>
            <h3 className="text-base font-bold text-white truncate">
              {llama.name}
            </h3>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={cn('text-xs font-medium', rarityStyle.text)}>
                {rarityStyle.label}
              </span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-black/50 text-white">
                {llama.quantity} left
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1 self-start cursor-pointer"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>

        <div className="space-y-3 bg-muted/20 border rounded-lg p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground font-medium">
              Llamas to open
            </span>
            <span className="text-base font-bold text-white">
              {qty} / {maxQty}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setQty((prev) => Math.max(1, prev - 1))}
              disabled={qty <= 1}
              className="size-7 rounded bg-black/40 hover:bg-black/60 text-sm font-bold text-white disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
            >
              -
            </button>

            <input
              type="range"
              min={1}
              max={maxQty}
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="flex-1 h-2 rounded-lg accent-white cursor-pointer"
            />

            <button
              type="button"
              onClick={() => setQty((prev) => Math.min(maxQty, prev + 1))}
              disabled={qty >= maxQty}
              className="size-7 rounded bg-black/40 hover:bg-black/60 text-sm font-bold text-white disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
            >
              +
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <button
              type="button"
              onClick={() => setQty(1)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Min (1)
            </button>
            <button
              type="button"
              onClick={() => setQty(maxQty)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Max ({maxQty})
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onConfirm(qty)} className="px-5 font-semibold">
            {mode === 'select' ? `Add (${qty})` : `Open (${qty})`}
          </Button>
        </div>
      </div>
    </div>
  )
}

function ShopSection({
  title,
  items,
  cartQtyMap,
  bulkMode,
  disabledInBulk = false,
  getSingleRemaining,
  onCartClick,
  onBuySingle,
  buying,
  isLlamaGrid = false,
}: {
  title: string
  items: ShopOfferItem[]
  cartQtyMap: Record<string, number>
  bulkMode: boolean
  disabledInBulk?: boolean
  getSingleRemaining: (currencyKey: string) => number
  onCartClick: (item: ShopOfferItem) => void
  onBuySingle: (item: ShopOfferItem) => void
  buying: boolean
  isLlamaGrid?: boolean
}) {
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const rarityDiff = RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity]
      if (rarityDiff !== 0) return rarityDiff
      return a.title.localeCompare(b.title)
    })
  }, [items])

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold">{title}</h3>
        <span className="text-xs text-muted-foreground">
          {sortedItems.length} items
        </span>
      </div>

      {sortedItems.length === 0 ? (
        <p className="text-xs text-muted-foreground border rounded-md p-3">
          No items available in this section right now.
        </p>
      ) : (
        <div
          className={cn(
            'grid gap-3',
            isLlamaGrid
              ? 'grid-cols-1 2xl:grid-cols-2'
              : 'grid-cols-1 md:grid-cols-2 2xl:grid-cols-3',
          )}
        >
          {sortedItems.map((item) => {
            const inCart = Boolean(cartQtyMap[item.offerId])
            const currencyKey = normalizeCurrencyKey(
              item.currencySubType || item.currency,
            )
            const isUpgradeLlamaToken =
              item.isLlama &&
              (currencyKey.includes('voucher_cardpack_bronze') ||
                item.currency.toLowerCase() === 'upgrade llama token' ||
                item.currency.toLowerCase() === 'llama token')
            const isItemDisabledInBulk =
              disabledInBulk || (bulkMode && isUpgradeLlamaToken)

            const notEnough =
              !bulkMode &&
              !inCart &&
              item.remaining !== 0 &&
              item.price > 0 &&
              getSingleRemaining(currencyKey) < item.price

            return (
              <ShopItemCard
                key={item.offerId || `${title}-${item.title}`}
                item={item}
                inCart={inCart}
                cartQuantity={cartQtyMap[item.offerId] ?? 0}
                bulkMode={bulkMode}
                disabledInBulk={isItemDisabledInBulk}
                notEnough={notEnough}
                onCartClick={() => onCartClick(item)}
                onBuy={() => onBuySingle(item)}
                buying={buying}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}

function ShopItemCard({
  item,
  inCart,
  cartQuantity,
  bulkMode,
  disabledInBulk,
  notEnough,
  onCartClick,
  onBuy,
  buying,
}: {
  item: ShopOfferItem
  inCart: boolean
  cartQuantity: number
  bulkMode: boolean
  disabledInBulk: boolean
  notEnough: boolean
  onCartClick: () => void
  onBuy: () => void
  buying: boolean
}) {
  const rarityStyle = RARITY_STYLES[item.rarity]
  const soldOut = !bulkMode && item.remaining === 0
  const locked = disabledInBulk || soldOut || notEnough

  return (
    <div
      className={cn(
        'group/card relative rounded-lg bg-card p-3.5 transition-all overflow-hidden border',
        rarityStyle.border,
        (notEnough || disabledInBulk) && 'cursor-not-allowed',
      )}
    >
      {disabledInBulk && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 pointer-events-none select-none">
          <span className="px-3 py-1 rounded-md border border-white/20 bg-black/85 text-[11px] font-bold tracking-wider text-zinc-300 uppercase shadow">
            Unavailable in Bulk Mode
          </span>
        </div>
      )}

      {!disabledInBulk && soldOut && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 pointer-events-none select-none">
          <span className="px-3 py-1 rounded-md border border-white/20 bg-black/80 text-xs font-extrabold tracking-[0.2em] text-zinc-200 uppercase shadow">
            SOLD OUT
          </span>
        </div>
      )}

      {!disabledInBulk && notEnough && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 opacity-0 group-hover/card:opacity-100 transition-opacity duration-150 select-none">
          <span className="px-3 py-1 rounded-md border border-destructive/60 bg-black/85 text-xs font-bold tracking-wide text-destructive uppercase shadow">
            Not enough
          </span>
        </div>
      )}

      <div
        className={cn(
          'flex items-center justify-between gap-3 transition-all duration-150',
          (soldOut || disabledInBulk) &&
            'opacity-40 grayscale-[40%] pointer-events-none select-none',
          notEnough &&
            !disabledInBulk &&
            'opacity-70 group-hover/card:blur-[1.5px] group-hover/card:opacity-45 pointer-events-none select-none',
        )}
      >
        <div className="flex flex-col items-center shrink-0 gap-1.5">
          <div className="group/icon relative size-14 rounded-md bg-muted/40 flex items-center justify-center overflow-hidden">
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt={item.title}
                className={cn(
                  'size-12 object-contain transition-all duration-150',
                  inCart && 'blur-[2px] opacity-60',
                  !locked &&
                    !inCart &&
                    'group-hover/icon:blur-[1.5px] group-hover/icon:opacity-50',
                )}
              />
            )}

            {!locked && (
              <button
                type="button"
                onClick={onCartClick}
                disabled={buying}
                title={inCart ? 'Remove from cart' : 'Add to cart'}
                className={cn(
                  'absolute inset-0 z-20 flex flex-col items-center justify-center transition-all duration-150 cursor-pointer',
                  inCart
                    ? 'opacity-100 bg-black/40 text-white'
                    : 'opacity-0 group-hover/icon:opacity-100 bg-black/45 text-white hover:bg-black/60',
                )}
              >
                <ShoppingCartIcon className="size-5 drop-shadow" />
                {inCart && cartQuantity > 1 && (
                  <span className="text-[10px] font-bold leading-none mt-0.5">
                    x{cartQuantity}
                  </span>
                )}
              </button>
            )}
          </div>

          {!bulkMode && item.remaining !== null && (
            <span
              className={cn(
                'text-[11px] font-medium px-2 py-0.5 rounded bg-black/50 text-white transition-all duration-150',
                inCart && 'blur-[2px]',
              )}
            >
              {item.remaining} left
            </span>
          )}

          {bulkMode && item.limit > 0 && (
            <span
              className={cn(
                'text-[11px] font-medium px-2 py-0.5 rounded bg-black/50 text-white transition-all duration-150',
                inCart && 'blur-[2px]',
              )}
            >
              max {item.limit}
            </span>
          )}
        </div>

        <div
          className={cn(
            'flex flex-1 min-w-0 items-center justify-between gap-3 transition-all duration-150',
            inCart && 'blur-[2px] pointer-events-none select-none',
          )}
        >
          <div className="flex-1 min-w-0 text-center space-y-0.5">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
              {item.category}
            </p>
            <p className="font-semibold text-sm text-white leading-tight truncate">
              {item.grantQuantity > 1 ? `(x${item.grantQuantity}) ` : ''}
              {item.title}
            </p>
            <p className={cn('text-xs font-medium', rarityStyle.text)}>
              {rarityStyle.label}
            </p>
          </div>

          {item.isLlama && item.xrayContents.length > 0 && (
            <div className="border border-sky-500/30 bg-sky-950/20 rounded-md p-2 shrink-0 max-w-[210px]">
              <p className="text-[10px] font-bold text-sky-400 text-center mb-1.5 tracking-wide">
                CONTENTS (X-RAY)
              </p>
              <div className="flex flex-wrap gap-1 justify-center">
                {item.xrayContents.slice(0, 6).map((c, idx) => (
                  <div
                    key={`${c.templateId}-${idx}`}
                    title={`${c.name}${c.quantity > 1 ? ` (x${c.quantity})` : ''}`}
                    className={cn(
                      'relative size-9 rounded border bg-muted/40 flex items-center justify-center overflow-hidden',
                      RARITY_STYLES[c.rarity].border,
                    )}
                  >
                    {c.imageUrl && (
                      <img
                        src={c.imageUrl}
                        alt={c.name}
                        className="size-7 object-contain"
                      />
                    )}
                    {c.quantity > 1 && (
                      <span className="absolute bottom-0 right-0.5 text-[9px] font-bold text-white drop-shadow">
                        x{c.quantity}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={locked || buying}
            onClick={onBuy}
            title={
              item.price > 0
                ? `${item.price.toLocaleString()} ${item.currency}`
                : 'Free'
            }
            className={cn(
              'group/price relative flex items-center justify-center min-w-[78px] h-9 px-2.5 rounded-md bg-black/40 shrink-0 transition-colors',
              !locked && 'cursor-pointer hover:bg-primary',
            )}
          >
            <span
              className={cn(
                'flex items-center gap-1.5 transition-opacity duration-150',
                !locked && 'group-hover/price:opacity-0',
              )}
            >
              {item.currencyImageUrl && (
                <img
                  src={item.currencyImageUrl}
                  alt={item.currency}
                  className="size-4 object-contain"
                />
              )}
              <span className="text-sm font-bold text-white">
                {item.price > 0 ? item.price.toLocaleString() : 'Free'}
              </span>
            </span>

            {!locked && (
              <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-primary-foreground opacity-0 group-hover/price:opacity-100 transition-opacity duration-150">
                {buying ? (
                  <UpdateIcon className="animate-spin h-4 w-4" />
                ) : (
                  'Buy'
                )}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}