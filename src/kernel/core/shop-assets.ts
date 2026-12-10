import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { ItemRarity } from './stw-shop'

export interface StwItemMeta {
  name: string
  type: string
  rarity: ItemRarity
  icon: string | null
  iconFolder?: string | null
}

interface IndexedAsset {
  fullPath: string
  relPath: string
  folder: string
  normalized: string
  isStwAsset: boolean
  isLarge: boolean
  isSmall: boolean
  heroCore: string | null
  rarityToken: string | null
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
}

const RARITY_TO_CODE: Record<ItemRarity, string> = {
  common: 'c',
  uncommon: 'uc',
  rare: 'r',
  epic: 'vr',
  legendary: 'sr',
  mythic: 'er',
}

const TIERED_TYPES = new Set([
  'ranged',
  'melee',
  'trap',
  'hero',
  'defender',
  'survivor',
  'schematic',
])

function normalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function splitTemplateId(templateId: string): {
  prefix: string
  afterColon: string
} {
  const idx = templateId.indexOf(':')
  if (idx === -1) return { prefix: '', afterColon: templateId }
  return {
    prefix: templateId.slice(0, idx).toLowerCase(),
    afterColon: templateId.slice(idx + 1),
  }
}

function stripHeroCore(normName: string): {
  core: string
  rarityToken: string | null
} {
  let s = normName
    .replace(/^t_(constructor|ninja|outlander|soldier|cons|out)_/, '')
    .replace(/^cid_/, 'hid_')
    .replace(/_(xl|l)$/, '')
    .replace(/_t0?\d+$/, '')

  let rarityToken: string | null = null

  const variantMatch = s.match(/_variant([a-z0-9_]*)$/)
  if (variantMatch) {
    const v = variantMatch[1]
    if (v.includes('mythic')) rarityToken = 'er'
    else if (v.includes('legendary')) rarityToken = 'sr'
    else if (v.includes('epic')) rarityToken = 'vr'
    else if (v.includes('rare')) rarityToken = 'r'
    else if (v.includes('uncommon')) rarityToken = 'uc'
    s = s.slice(0, -variantMatch[0].length)
  }

  const endRarity = s.match(/_(c|uc|r|vr|sr|ur|er)$/)
  if (endRarity) {
    rarityToken = endRarity[1]
    s = s.slice(0, -endRarity[0].length)
  } else {
    const midRarity = s.match(/_(c|uc|r|vr|sr|ur|er)_/)
    if (midRarity) {
      rarityToken = midRarity[1]
      s = s.replace(midRarity[0], '_')
    }
  }

  return { core: s, rarityToken }
}

function stripTemplateCore(afterColon: string): {
  full: string
  noRarityTier: string
  noPrefix: string
  rarityToken: string | null
} {
  const full = normalize(afterColon)
  let s = full
    .replace(/_t0?\d+$/, '')
    .replace(/_(ore|crystal)$/, '')
    .replace(/_t0?\d+$/, '')

  let rarityToken: string | null = null
  const endRarity = s.match(/_(c|uc|r|vr|sr|ur|er)$/)
  if (endRarity) {
    rarityToken = endRarity[1]
    s = s.slice(0, -endRarity[0].length)
  } else {
    const midRarity = s.match(/_(c|uc|r|vr|sr|ur|er)_/)
    if (midRarity) {
      rarityToken = midRarity[1]
      s = s.replace(midRarity[0], '_')
    }
  }

  const noPrefix = s
    .replace(/^(hid|sid|tid|wid|did|cid)_/, '')
    .replace(/^trap_/, '')
  return { full, noRarityTier: s, noPrefix, rarityToken }
}

class ShopAssetResolver {
  private indexed = false
  private allAssets: IndexedAsset[] = []
  private byExactName = new Map<string, IndexedAsset[]>()
  private heroAssets: IndexedAsset[] = []
  private llamaAssets: IndexedAsset[] = []
  private workerAssets: IndexedAsset[] = []
  private stwMetaByKey = new Map<string, StwItemMeta>()
  private stwMetaByBase = new Map<string, StwItemMeta>()
  private dataUrlCache = new Map<string, string>()

  private findPath(...segments: string[]): string | null {
    const candidates = [
      path.join(process.cwd(), ...segments),
      path.join(app.getAppPath(), ...segments),
      path.join(process.resourcesPath, ...segments),
    ]
    for (const p of candidates) {
      if (fs.existsSync(p)) return p
    }
    return null
  }

  private loadStwItemsData() {
    const file = this.findPath('assets', 'data', 'stw-items.json')
    if (!file) {
      console.warn('[STW Shop] No se encontró assets/data/stw-items.json')
      return
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<
        string,
        StwItemMeta
      >
      for (const [key, entry] of Object.entries(parsed)) {
        this.stwMetaByKey.set(key, entry)
        if (TIERED_TYPES.has(entry.type)) {
          const base = key.replace(/_(c|uc|r|vr|sr|ur|er)$/, '')
          if (!this.stwMetaByBase.has(base)) {
            this.stwMetaByBase.set(base, entry)
          }
        }
      }
      console.log(
        `[STW Shop] Cargados ${this.stwMetaByKey.size} ítems desde stw-items.json`,
      )
    } catch (err) {
      console.warn('[STW Shop] Error leyendo stw-items.json:', err)
    }
  }

  private ensureIndexed() {
    if (this.indexed) return
    this.indexed = true

    this.loadStwItemsData()

    const root = this.findPath('assets', 'images')
    if (!root) {
      console.warn('[STW Shop] No se encontró la carpeta assets/images')
      return
    }

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(fullPath)
          continue
        }

        const ext = path.extname(entry.name).toLowerCase()
        if (!MIME_BY_EXT[ext]) continue

        const relPath = path.relative(root, fullPath).replace(/\\/g, '/')
        const relLower = relPath.toLowerCase()
        const folder = path.dirname(relLower)
        const baseName = path.basename(entry.name, ext)
        const norm = normalize(baseName)
        const isStwAsset = relLower.startsWith('stw-assets/')
        const isLarge = /(-|_)(xl|l|512)$/i.test(baseName)
        const isSmall = /(-|_)(128|64x|s)$/i.test(baseName)

        const isHeroPortrait =
          (relLower.startsWith('heroes/') && folder.endsWith('/portrait')) ||
          relLower.startsWith('stw-assets/heroes/')
        const isHeroStyle = relLower.startsWith('heroes/styles/')

        let heroCore: string | null = null
        let rarityToken: string | null = null

        if (isHeroPortrait || isHeroStyle) {
          const parsed = stripHeroCore(norm)
          heroCore = parsed.core
          rarityToken = parsed.rarityToken
        }

        const asset: IndexedAsset = {
          fullPath,
          relPath,
          folder,
          normalized: norm,
          isStwAsset,
          isLarge,
          isSmall,
          heroCore,
          rarityToken,
        }

        this.allAssets.push(asset)

        const list = this.byExactName.get(norm) ?? []
        list.push(asset)
        this.byExactName.set(norm, list)

        const normStem = norm.replace(/_(xl|l|512|128|64x|s)$/, '')
        if (normStem && normStem !== norm) {
          const stemList = this.byExactName.get(normStem) ?? []
          stemList.push(asset)
          this.byExactName.set(normStem, stemList)
        }

        if (isHeroPortrait || isHeroStyle) this.heroAssets.push(asset)
        if (
          relLower.startsWith('llamas/') ||
          relLower.startsWith('stw-assets/llamas/')
        ) {
          this.llamaAssets.push(asset)
        }
        if (
          relLower.startsWith('workers/') ||
          relLower.startsWith('survivors/') ||
          relLower.startsWith('stw-assets/survivors/')
        ) {
          this.workerAssets.push(asset)
        }
      }
    }

    walk(root)
    console.log(
      `[STW Shop] Indexadas ${this.allAssets.length} imágenes en assets/images`,
    )
  }

  private toDataUrl(asset: IndexedAsset | null): string | null {
    if (!asset) return null
    const cached = this.dataUrlCache.get(asset.fullPath)
    if (cached) return cached

    try {
      const ext = path.extname(asset.fullPath).toLowerCase()
      const mime = MIME_BY_EXT[ext] || 'image/png'
      const dataUrl = `data:${mime};base64,${fs.readFileSync(asset.fullPath).toString('base64')}`
      this.dataUrlCache.set(asset.fullPath, dataUrl)
      return dataUrl
    } catch {
      return null
    }
  }

  private pickBestExact(key: string): IndexedAsset | null {
    const candidates = this.byExactName.get(key)
    if (!candidates || candidates.length === 0) return null
    return [...candidates].sort((a, b) => {
      if (a.isStwAsset !== b.isStwAsset) return a.isStwAsset ? -1 : 1
      if (a.isLarge !== b.isLarge) return a.isLarge ? -1 : 1
      if (a.isSmall !== b.isSmall) return a.isSmall ? 1 : -1
      return 0
    })[0]
  }

  public getItemMeta(
    templateId: string,
  ): { meta: StwItemMeta; exact: boolean } | null {
    this.ensureIndexed()
    if (!templateId) return null

    const { afterColon } = splitTemplateId(templateId)
    const rawNorm = normalize(afterColon)

    // 1. Coincidencia exacta directa (recursos, llamas, ingredientes, evolución)
    const exactRaw = this.stwMetaByKey.get(rawNorm)
    if (exactRaw) return { meta: exactRaw, exact: true }

    // 2. Clave sin prefijo WID_/SID_/TID_/HID_/DID_, tier ni Ore/Crystal (conserva rareza)
    const keyWithRarity = rawNorm
      .replace(/^(wid|sid|tid|hid|did)_/, '')
      .replace(/_t0?\d+$/, '')
      .replace(/_(ore|crystal)$/, '')
      .replace(/_t0?\d+$/, '')

    const direct = this.stwMetaByKey.get(keyWithRarity)
    if (direct) return { meta: direct, exact: true }

    // 3. Respaldo sin rareza (solo para ítems con tier como héroes/armas/trampas)
    const baseKey = keyWithRarity.replace(/_(c|uc|r|vr|sr|ur|er)$/, '')
    const fallback = this.stwMetaByBase.get(baseKey)
    if (fallback) return { meta: fallback, exact: false }

    return null
  }

  private resolveHeroFallback(
    afterColon: string,
    rarity?: ItemRarity,
  ): IndexedAsset | null {
    const parsed = stripTemplateCore(afterColon)
    const targetCore = parsed.noRarityTier.startsWith('hid_')
      ? parsed.noRarityTier
      : `hid_${parsed.noPrefix}`
    const targetRarity =
      parsed.rarityToken || (rarity ? RARITY_TO_CODE[rarity] : null)

    let best: IndexedAsset | null = null
    let bestScore = -1

    for (const asset of this.heroAssets) {
      if (!asset.heroCore) continue

      const exactCore = asset.heroCore === targetCore
      const looseCore =
        !exactCore && asset.heroCore.replace(/^hid_/, '') === parsed.noPrefix
      if (!exactCore && !looseCore) continue

      let score = exactCore ? 500 : 400
      if (asset.isStwAsset) score += 100
      if (asset.normalized.includes('_hid_')) score += 60
      if (asset.isLarge) score += 50
      if (asset.isSmall) score -= 20

      if (targetRarity && asset.rarityToken === targetRarity) score += 30
      else if (asset.rarityToken === 'sr') score += 15
      else if (asset.rarityToken === 'vr') score += 10

      if (score > bestScore) {
        bestScore = score
        best = asset
      }
    }

    return best
  }

  private resolveLlamaFallback(
    templateId: string,
    title?: string,
  ): IndexedAsset | null {
    const haystack = `${templateId} ${title || ''}`.toLowerCase()

    const rules: Array<[RegExp, string]> = [
      [/halloween|fortnitemares|candy/, 'pinatahalloweenpack'],
      [/winter|holiday|snowflake|snowball/, 'pinatawintereventpack2019'],
      [/anniversary|birthday/, 'pinataanniversarypack'],
      [/artdeco|art_deco/, 'pinataartdecopack2020'],
      [/blockbuster|military/, 'pinatablockbusterpack'],
      [/eighties|rad|boombox|hit_the_road/, 'pinataeightiespack'],
      [/fleming|spy/, 'pinataflemingpack'],
      [/founder/, 'pinatafounderspack'],
      [/neon|cyberpunk/, 'pinataneoncyberpunkpack'],
      [/retro|scifi/, 'pinataretroscifieventpack'],
      [/roadtrip|horde|wildwest/, 'pinataroadtriphordepack'],
      [/scavenger|hydraulic/, 'pinatascavengerpack'],
      [/spring|lunar|dragon/, 'pinataspringeventpack'],
      [/stormzone|storm_zone/, 'pinatastormzonepack'],
      [/vindertech/, 'pinatavindertechpack'],
      [/yarr|pirate/, 'pinatayarreventpack'],
      [/mini/, 'pinataminirewardpack'],
      [/upgrade/, 'pinatastandardpack_upgrade'],
      [/xray.*gold|gold.*xray/, 'pinataxraygold'],
      [/xray.*silver|silver.*xray/, 'pinataxraysilver'],
      [/xray/, 'pinataxray'],
    ]

    for (const [pattern, stem] of rules) {
      if (pattern.test(haystack)) {
        const hit = this.pickBestExact(stem)
        if (hit) return hit
      }
    }

    return (
      this.pickBestExact('pinatastandardpack_upgrade') ||
      this.pickBestExact('pinatastandardpack') ||
      this.llamaAssets.find((a) => !a.isSmall) ||
      null
    )
  }

  private resolveWorkerFallback(
    afterColon: string,
    rarity?: ItemRarity,
  ): IndexedAsset | null {
    const parsed = stripTemplateCore(afterColon)

    const exact =
      this.pickBestExact(parsed.full) || this.pickBestExact(parsed.noRarityTier)
    if (exact) return exact

    const roles = [
      'doctor',
      'engineer',
      'explorer',
      'gadgeteer',
      'inventor',
      'martialartist',
      'soldier',
      'trainer',
    ]
    for (const role of roles) {
      if (parsed.full.includes(role)) {
        const leader = this.workerAssets.find(
          (a) =>
            a.normalized.includes(`leader_${role}`) ||
            (a.normalized.includes(`leaders_portrait_${role}`) && a.isLarge),
        )
        if (leader) return leader
      }
    }

    const code = rarity ? RARITY_TO_CODE[rarity] : 'vr'
    return (
      this.pickBestExact('genericworker') ||
      this.pickBestExact(`voucher_generic_worker_${code}`)
    )
  }

  public resolveItemImage(
    templateId: string,
    options?: { isLlama?: boolean; title?: string; rarity?: ItemRarity },
  ): string | null {
    this.ensureIndexed()
    if (!templateId && !options?.isLlama) return null

    // 1. Prioridad absoluta: icono exacto desde stw-items.json
    const lookup = this.getItemMeta(templateId)
    if (lookup?.meta.icon) {
      const normIcon = normalize(lookup.meta.icon)
      const exactHit =
        this.pickBestExact(normIcon) ||
        this.pickBestExact(normIcon.replace(/_(xl|l)$/, ''))
      if (exactHit) return this.toDataUrl(exactHit)
    }

    const { prefix, afterColon } = splitTemplateId(templateId)
    const parsed = stripTemplateCore(afterColon)
    const rarityCode = options?.rarity ? RARITY_TO_CODE[options.rarity] : 'vr'

    // 2. Respaldo para Llamas / CardPacks
    if (options?.isLlama || prefix === 'cardpack') {
      return this.toDataUrl(
        this.resolveLlamaFallback(templateId, options?.title),
      )
    }

    // 3. Respaldo para Héroes
    if (prefix === 'hero' || parsed.full.startsWith('hid_')) {
      const hero =
        this.resolveHeroFallback(afterColon, options?.rarity) ||
        this.pickBestExact(`voucher_generic_hero_${rarityCode}`) ||
        this.pickBestExact('voucher_generic_hero')
      return this.toDataUrl(hero)
    }

    // 4. Respaldo para Sobrevivientes / Líderes
    if (prefix === 'worker') {
      return this.toDataUrl(
        this.resolveWorkerFallback(afterColon, options?.rarity),
      )
    }

    // 5. Coincidencia directa por nombre normalizado (recursos, armory slot, etc.)
    const directAliases: Record<string, string> = {
      armoryslot: 'armory_slot',
      armory_slot: 'armory_slot',
    }
    const aliasKey = directAliases[parsed.full] || directAliases[parsed.noPrefix]
    if (aliasKey) {
      const aliasHit = this.pickBestExact(aliasKey)
      if (aliasHit) return this.toDataUrl(aliasHit)
    }

    const directHit =
      this.pickBestExact(parsed.full) ||
      this.pickBestExact(parsed.noRarityTier) ||
      this.pickBestExact(parsed.noPrefix)
    if (directHit) return this.toDataUrl(directHit)

    // 6. Respaldo para Defensores
    if (prefix === 'defender') {
      return this.toDataUrl(
        this.pickBestExact(`voucher_generic_defender_${rarityCode}`) ||
          this.pickBestExact('voucher_generic_defender'),
      )
    }

    // 7. Respaldo genérico para esquemas sin textura
    if (prefix === 'schematic') {
      const isMelee = /sword|axe|scythe|spear|club|hardware|edged|blunt/.test(
        parsed.full,
      )
      const fallback = isMelee
        ? this.pickBestExact(`voucher_generic_melee_${rarityCode}`) ||
          this.pickBestExact('voucher_generic_melee')
        : this.pickBestExact(`voucher_generic_ranged_${rarityCode}`) ||
          this.pickBestExact(`voucher_generic_schematic_${rarityCode}`) ||
          this.pickBestExact('voucher_generic_ranged')
      return this.toDataUrl(fallback)
    }

    return null
  }

  public resolveCurrencyImage(
    currencySubType?: string,
    isLlama?: boolean,
  ): string | null {
    this.ensureIndexed()

    const fallbackId = isLlama
      ? 'AccountResource:currency_xrayllama'
      : 'AccountResource:eventcurrency_scaling'
    const targetId = currencySubType || fallbackId

    // Busca primero en stw-items.json (para usar T-Item-GoldBars-L, etc. de stw-assets)
    const lookup = this.getItemMeta(targetId)
    if (lookup?.meta.icon) {
      const normIcon = normalize(lookup.meta.icon)
      const exactHit =
        this.pickBestExact(normIcon) ||
        this.pickBestExact(normIcon.replace(/_(xl|l)$/, ''))
      if (exactHit) return this.toDataUrl(exactHit)
    }

    const { afterColon } = splitTemplateId(targetId)
    const direct = this.pickBestExact(normalize(afterColon))
    if (direct) return this.toDataUrl(direct)

    return this.toDataUrl(
      this.pickBestExact(
        isLlama ? 't_items_currency_x_rayllama_l' : 't_item_goldbars_l',
      ),
    )
  }
}

export const shopAssets = new ShopAssetResolver()