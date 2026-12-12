import type { ReactNode } from 'react'
import type { WorldInfoMission } from '../../../types/data/advanced-mode/world-info'
import type { HomeCustomRewardConfig } from './-hooks'

import { Collection } from '@discordjs/collection'
import { Settings } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '../../../components/ui/button'
import { ScrollArea } from '../../../components/ui/scroll-area'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
} from '../../../components/ui/sheet'

import { EmptySection } from '../-components/-empty'
import { LoadingMissions } from '../-components/-loading'
import {
  MissionItem,
  MissionsContainer,
  Modifiers,
  SchematicRarity,
} from '../-components/-missions'
import { TitleSection } from '../-components/-title'
import { EndgameTwinePeaksSection } from './endgame-twine-peaks'
import { EndgameVenturesSection } from './endgame-ventures'
import { SurvivorsSection } from './survivors'
import { UncommonPerkUpSection } from './uncommon-perk-up'
import { UpgradeLlamaTokensSection } from './upgrade-llama-tokens'
import { VBucksSection } from './vbucks'

import { useAlertItemCounter } from '../-hooks'
import {
  HOME_DEFAULT_SECTION_IDS,
  HOME_EXTRA_REWARD_OPTIONS,
  useHomeData,
} from './-hooks'

import { numberWithCommaSeparator } from '../../../lib/parsers/numbers'
import { isLegendaryOrMythicSurvivor } from '../../../lib/validations/resources'
import { assets } from '../../../lib/repository'
import { cn } from '../../../lib/utils'

const HOME_SECTIONS_STORAGE_KEY = 'stw-home:selected-sections'

const ALL_HOME_CUSTOMIZE_ITEMS = [
  { id: 'vbucks', label: 'V-Bucks', iconKey: 'currency_mtxswap' },
  {
    id: 'survivors',
    label: 'Legendary/Mythic Survivors',
    iconKey: 'voucher_generic_worker_sr',
  },
  { id: 'twine-160', label: 'Twine Peaks 160s', iconKey: 'twine' },
  { id: 'ventures-140', label: 'Ventures 140s', iconKey: 'ventures' },
  {
    id: 'upgrade-llamas',
    label: 'Upgrade Llama Token',
    iconKey: 'voucher_cardpack_bronze',
  },
  {
    id: 'uncommon-perk-up',
    label: 'Uncommon PERK-UP!',
    iconKey: 'reagent_alteration_upgrade_uc',
  },
  ...HOME_EXTRA_REWARD_OPTIONS.map((opt) => ({
    id: opt.id,
    label: opt.label,
    iconKey: opt.iconKey,
  })),
]

const VALID_SECTION_IDS = new Set(ALL_HOME_CUSTOMIZE_ITEMS.map((item) => item.id))
const EXTRA_REWARD_BY_ID = new Map(
  HOME_EXTRA_REWARD_OPTIONS.map((opt) => [opt.id, opt]),
)

function loadSavedHomeSections(): string[] {
  try {
    const raw = localStorage.getItem(HOME_SECTIONS_STORAGE_KEY)
    if (!raw) return [...HOME_DEFAULT_SECTION_IDS]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...HOME_DEFAULT_SECTION_IDS]
    return parsed.filter(
      (id): id is string => typeof id === 'string' && VALID_SECTION_IDS.has(id),
    )
  } catch {
    return [...HOME_DEFAULT_SECTION_IDS]
  }
}

function useResponsiveColumns() {
  const getCols = () => {
    if (typeof window === 'undefined') return 1
    if (window.innerWidth >= 1440) return 3
    if (window.innerWidth >= 1024) return 2
    return 1
  }

  const [cols, setCols] = useState(getCols)

  useEffect(() => {
    const onResize = () => setCols(getCols())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return cols
}

export function HomeAlerts() {
  const { t } = useTranslation(['alerts'])
  const {
    endgame,
    loading,
    survivors,
    uncommonPerks,
    upgradeLlamas,
    vbucks,
    customRewards,
  } = useHomeData()

  const responsiveCols = useResponsiveColumns()
  const [selectedSections, setSelectedSections] = useState<string[]>(
    loadSavedHomeSections,
  )

  useEffect(() => {
    try {
      localStorage.setItem(
        HOME_SECTIONS_STORAGE_KEY,
        JSON.stringify(selectedSections),
      )
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [selectedSections])

  const selectedIndexMap = useMemo(() => {
    const map = new Map<string, number>()
    selectedSections.forEach((id, index) => map.set(id, index))
    return map
  }, [selectedSections])

  const toggleSection = (id: string) => {
    setSelectedSections((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const resetSections = () => {
    setSelectedSections([...HOME_DEFAULT_SECTION_IDS])
  }

  const clearSections = () => {
    setSelectedSections([])
  }

  const vbucksTotal = useAlertItemCounter({
    data: vbucks,
    key: 'currency_mtxswap',
  })
  const survivorsTotal = useAlertItemCounter({
    data: survivors,
    validationFn: isLegendaryOrMythicSurvivor,
  })
  const upgradeLlamasTotal = useAlertItemCounter({
    data: upgradeLlamas,
    key: 'voucher_cardpack_bronze',
  })
  const uncommonPerksTotal = useAlertItemCounter({
    data: uncommonPerks,
    key: 'alteration_upgrade_uc',
  })

  const renderSectionById = (id: string): ReactNode => {
    switch (id) {
      case 'vbucks':
        return <VBucksSection key={id} data={vbucks} />
      case 'survivors':
        return <SurvivorsSection key={id} data={survivors} />
      case 'twine-160':
        return <EndgameTwinePeaksSection key={id} data={endgame.twinePeaks} />
      case 'ventures-140':
        return <EndgameVenturesSection key={id} data={endgame.ventures} />
      case 'upgrade-llamas':
        return <UpgradeLlamaTokensSection key={id} data={upgradeLlamas} />
      case 'uncommon-perk-up':
        return <UncommonPerkUpSection key={id} data={uncommonPerks} />
      default: {
        const extra = EXTRA_REWARD_BY_ID.get(id)
        if (!extra) return null
        return (
          <CustomRewardSection
            key={id}
            option={extra}
            data={customRewards[id]}
          />
        )
      }
    }
  }

  const activeColumnCount = Math.max(
    1,
    Math.min(responsiveCols, selectedSections.length || 1),
  )

  const columns = useMemo(() => {
    const cols: ReactNode[][] = Array.from(
      { length: activeColumnCount },
      () => [],
    )
    selectedSections.forEach((id, index) => {
      const node = renderSectionById(id)
      if (node) {
        cols[index % activeColumnCount].push(node)
      }
    })
    return cols
  }, [
    activeColumnCount,
    selectedSections,
    vbucks,
    survivors,
    endgame.twinePeaks,
    endgame.ventures,
    upgradeLlamas,
    uncommonPerks,
    customRewards,
  ])

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="gap-2 grid grid-cols-2 sm:grid-cols-4 flex-1 max-w-2xl">
          <PreviewItem
            imageUrl={assets('currency_mtxswap')}
            quantity={vbucksTotal}
            title="Total V-Bucks"
          />
          <PreviewItem
            imageUrl={assets('voucher_generic_worker_sr')}
            quantity={survivorsTotal}
            title="Survivors"
          />
          <PreviewItem
            imageUrl={assets('voucher_cardpack_bronze')}
            quantity={upgradeLlamasTotal}
            title="Upgrade Llamas"
          />
          <PreviewItem
            imageUrl={assets('reagent_alteration_upgrade_uc')}
            quantity={uncommonPerksTotal}
            title="Uncommon PERK-UP!"
          />
        </ul>

        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="secondary"
              size="icon"
              className="flex-shrink-0 size-9"
              title="Customize Home"
              aria-label="Customize Home"
            >
              <Settings className="size-4" />
            </Button>
          </SheetTrigger>
          <SheetContent
            className="p-0 pt-4 w-[27rem] sm:max-w-full"
            hideCloseButton
          >
            <ScrollArea className="h-[calc(100vh-1rem)]">
              <div className="px-4 pb-2 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Customize Home
                    </h2>
                    <p className="text-xs text-muted-foreground mt-1">
                      Sections appear in the order you select them.
                    </p>
                  </div>
                  {selectedSections.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSections}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer pt-1"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {ALL_HOME_CUSTOMIZE_ITEMS.map((item) => {
                    const orderIdx = selectedIndexMap.get(item.id)
                    const isActive = orderIdx !== undefined
                    const iconUrl = assets(item.iconKey)

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleSection(item.id)}
                        className={cn(
                          'relative flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                          isActive
                            ? 'border-primary bg-primary/20 text-white'
                            : 'border-input bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                        )}
                      >
                        {iconUrl && (
                          <img
                            src={iconUrl}
                            alt={item.label}
                            className="size-6 object-contain flex-shrink-0"
                          />
                        )}
                        <span className="truncate flex-1">{item.label}</span>
                        {isActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/50 text-white flex-shrink-0">
                            #{orderIdx + 1}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="bg-background bottom-0 gap-2 grid grid-cols-2 mt-4 py-3 px-4 border-t sticky">
                <SheetClose className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-md text-sm font-medium w-full cursor-pointer">
                  {t('filters.actions.back')}
                </SheetClose>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-9 w-full"
                  onClick={resetSections}
                >
                  Reset
                </Button>
              </div>
            </ScrollArea>
          </SheetContent>
        </Sheet>
      </div>

      {loading.isFetching ? (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 min-[1440px]:grid-cols-3 gap-6">
          <LoadingMissions
            total={3}
            section
            showTitle
          />
          <LoadingMissions
            total={3}
            section
            showTitle
          />
          <LoadingMissions
            total={3}
            section
            showTitle
          />
        </div>
      ) : selectedSections.length === 0 ? (
        <div className="mt-10 text-center text-sm text-muted-foreground">
          No sections selected. Click the gear button to choose which
          rewards appear here.
        </div>
      ) : (
        <div
          className={cn(
            'mt-2 grid gap-6 items-start',
            activeColumnCount === 1
              ? 'grid-cols-1 max-w-xl'
              : activeColumnCount === 2
                ? 'grid-cols-2'
                : 'grid-cols-3',
          )}
        >
          {columns.map((colNodes, colIndex) => (
            <div
              key={colIndex}
              className="flex flex-col gap-2 min-w-0"
            >
              {colNodes}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function CustomRewardSection({
  option,
  data,
}: {
  option: HomeCustomRewardConfig
  data: Collection<string, WorldInfoMission>
}) {
  const { t } = useTranslation(['alerts'])

  return (
    <section aria-labelledby={`title-custom-${option.id}`}>
      <TitleSection
        deps={data}
        id={`title-custom-${option.id}`}
      >
        {option.label}
        <span className="text-muted-foreground text-sm">
          (
          {t('information.missions', {
            total: data.size,
          })}
          )
        </span>
      </TitleSection>
      <EmptySection total={data.size}>
        <MissionsContainer>
          {data.map((mission) => {
            const alertReward = mission.ui.alert.rewards.find((reward) =>
              option.match(reward),
            )
            const baseMissionReward = !option.alertOnly
              ? mission.ui.mission.rewards.find((reward) =>
                  option.match(reward),
                )
              : undefined
            const matchedReward = alertReward ?? baseMissionReward

            if (!matchedReward) {
              return null
            }

            const quantity =
              matchedReward.quantity > 1
                ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (matchedReward as any).isBad !== undefined
                  ? `${numberWithCommaSeparator(matchedReward.quantity)}x`
                  : numberWithCommaSeparator(matchedReward.quantity)
                : null

            return (
              <MissionItem
                data={mission}
                key={mission.raw.mission.missionGuid}
              >
                <>
                  <img
                    src={matchedReward.imageUrl}
                    className="img-type"
                  />
                  {quantity}
                  {alertReward && (
                    <SchematicRarity
                      reward={alertReward}
                      preview
                    />
                  )}
                  <Modifiers data={mission.ui.mission.modifiers} />
                </>
              </MissionItem>
            )
          })}
        </MissionsContainer>
      </EmptySection>
    </section>
  )
}

function PreviewItem({
  imageUrl,
  quantity,
  title,
}: {
  imageUrl?: string
  title: string
  quantity: number
}) {
  return (
    <li
      title={title}
      className="border flex items-center rounded"
    >
      <div className="bg-muted-foreground/10 flex flex-shrink-0 h-10 items-center justify-center w-11">
        {imageUrl && (
          <img
            src={imageUrl}
            alt={title}
            className="size-7 object-contain"
          />
        )}
      </div>
      <div className="flex-grow font-medium px-2 text-center truncate">
        {numberWithCommaSeparator(quantity)}
      </div>
    </li>
  )
}