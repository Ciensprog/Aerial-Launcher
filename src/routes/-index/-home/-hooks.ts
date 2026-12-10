import type { WorldInfoMission } from '../../../types/data/advanced-mode/world-info'

import { Collection } from '@discordjs/collection'
import { useMemo } from 'react'

import {
  World,
  worldPowerLevel,
} from '../../../config/constants/fortnite/world-info'

import { useWorldInfo } from '../../../hooks/advanced-mode/world-info'

import { isLegendaryOrMythicSurvivor } from '../../../lib/validations/resources'

export interface HomeCustomRewardConfig {
  id: string
  label: string
  iconKey: string
  alertOnly?: boolean
  match: (reward: { itemId: string; type?: string | null }) => boolean
}

export const HOME_DEFAULT_SECTION_IDS = [
  'vbucks',
  'survivors',
  'twine-160',
  'upgrade-llamas',
  'uncommon-perk-up',
  'ventures-140',
] as const

export type HomeDefaultSectionId = (typeof HOME_DEFAULT_SECTION_IDS)[number]

export const HOME_EXTRA_REWARD_OPTIONS: HomeCustomRewardConfig[] = [
  {
    id: 'legendary-perk-up',
    label: 'Legendary PERK-UP!',
    iconKey: 'reagent_alteration_upgrade_sr',
    match: (r) => r.itemId.includes('alteration_upgrade_sr'),
  },
  {
    id: 'epic-perk-up',
    label: 'Epic PERK-UP!',
    iconKey: 'reagent_alteration_upgrade_vr',
    match: (r) => r.itemId.includes('alteration_upgrade_vr'),
  },
  {
    id: 'rare-perk-up',
    label: 'Rare PERK-UP!',
    iconKey: 'reagent_alteration_upgrade_r',
    match: (r) => r.itemId.includes('alteration_upgrade_r'),
  },
  {
    id: 're-perk',
    label: 'RE-PERK!',
    iconKey: 'reagent_alteration_generic',
    match: (r) => r.itemId.includes('alteration_generic'),
  },
  {
    id: 'fire-up',
    label: 'FIRE-UP!',
    iconKey: 'reagent_alteration_ele_fire',
    match: (r) => r.itemId.includes('alteration_ele_fire'),
  },
  {
    id: 'amp-up',
    label: 'AMP-UP!',
    iconKey: 'reagent_alteration_ele_nature',
    match: (r) => r.itemId.includes('alteration_ele_nature'),
  },
  {
    id: 'frost-up',
    label: 'FROST-UP!',
    iconKey: 'reagent_alteration_ele_water',
    match: (r) => r.itemId.includes('alteration_ele_water'),
  },
  {
    id: 'pure-drop-of-rain',
    label: 'Pure Drop of Rain',
    iconKey: 'reagent_c_t01',
    match: (r) => r.itemId.includes('reagent_c_t01'),
  },
  {
    id: 'lightning-in-a-bottle',
    label: 'Lightning in a Bottle',
    iconKey: 'reagent_c_t02',
    match: (r) => r.itemId.includes('reagent_c_t02'),
  },
  {
    id: 'eye-of-the-storm',
    label: 'Eye of the Storm',
    iconKey: 'reagent_c_t03',
    match: (r) => r.itemId.includes('reagent_c_t03'),
  },
  {
    id: 'storm-shard',
    label: 'Storm Shard',
    iconKey: 'reagent_c_t04',
    match: (r) => r.itemId.includes('reagent_c_t04'),
  },
  {
    id: 'mini-llama',
    label: 'Mini Llama',
    iconKey: 'voucher_basicpack',
    alertOnly: true,
    match: (r) => r.itemId.includes('voucher_basicpack'),
  },
  {
    id: 'heroes',
    label: 'Heroes',
    iconKey: 'voucher_generic_hero',
    alertOnly: true,
    match: (r) => r.type === 'hero' || r.itemId.startsWith('Hero:'),
  },
  {
    id: 'defenders',
    label: 'Defenders',
    iconKey: 'voucher_generic_defender',
    alertOnly: true,
    match: (r) => r.type === 'defender' || r.itemId.startsWith('Defender:'),
  },
  {
    id: 'traps',
    label: 'Traps',
    iconKey: 'voucher_generic_trap',
    alertOnly: true,
    match: (r) => r.type === 'trap',
  },
  {
    id: 'weapons',
    label: 'Weapons',
    iconKey: 'voucher_generic_ranged',
    alertOnly: true,
    match: (r) => r.itemId.startsWith('Schematic:') && r.type !== 'trap',
  },
  {
    id: 'hero-xp',
    label: 'Hero XP',
    iconKey: 'heroxp',
    match: (r) => r.itemId.includes('heroxp'),
  },
  {
    id: 'schematic-xp',
    label: 'Schematic XP',
    iconKey: 'schematicxp',
    match: (r) => r.itemId.includes('schematicxp'),
  },
  {
    id: 'survivor-xp',
    label: 'Survivor XP',
    iconKey: 'personnelxp',
    match: (r) => r.itemId.includes('personnelxp'),
  },
]

export function useHomeData() {
  const { data, isFetching, isReloading } = useWorldInfo()

  const {
    survivors,
    twinePeaks,
    uncommonPerks,
    upgradeLlamas,
    vbucks,
    ventures,
    customRewards,
  } = useMemo(() => {
    const vbucks = new Collection<string, WorldInfoMission>()
    const survivors = new Collection<string, WorldInfoMission>()
    const upgradeLlamas = new Collection<string, WorldInfoMission>()
    const uncommonPerks = new Collection<string, WorldInfoMission>()
    const customRewards: Record<
      string,
      Collection<string, WorldInfoMission>
    > = {}

    for (const option of HOME_EXTRA_REWARD_OPTIONS) {
      customRewards[option.id] = new Collection<string, WorldInfoMission>()
    }

    data.entries().forEach(([, missions]) => {
      missions.forEach((mission) => {
        const guid = mission.raw.mission.missionGuid

        if (
          mission.ui.alert.rewards.some((reward) =>
            reward.itemId.includes('currency_mtxswap'),
          )
        ) {
          vbucks.set(guid, mission)
        }

        if (
          mission.ui.alert.rewards.some((reward) =>
            isLegendaryOrMythicSurvivor(reward.itemId),
          )
        ) {
          survivors.set(guid, mission)
        }

        if (
          mission.ui.alert.rewards.some((reward) =>
            reward.itemId.includes('voucher_cardpack_bronze'),
          )
        ) {
          upgradeLlamas.set(guid, mission)
        }

        if (
          mission.ui.alert.rewards.some((reward) =>
            reward.itemId.includes('alteration_upgrade_uc'),
          ) ||
          mission.ui.mission.rewards.some((reward) =>
            reward.itemId.includes('alteration_upgrade_uc'),
          )
        ) {
          uncommonPerks.set(guid, mission)
        }

        for (const option of HOME_EXTRA_REWARD_OPTIONS) {
          const matchesAlert = mission.ui.alert.rewards.some((reward) =>
            option.match(reward),
          )
          const matchesBase =
            !option.alertOnly &&
            mission.ui.mission.rewards.some((reward) => option.match(reward))

          if (matchesAlert || matchesBase) {
            customRewards[option.id].set(guid, mission)
          }
        }
      })
    })

    for (const option of HOME_EXTRA_REWARD_OPTIONS) {
      customRewards[option.id].sort((a, b) => b.ui.powerLevel - a.ui.powerLevel)
    }

    const twinePeaks =
      data
        .get(World.TwinePeaks)
        ?.filter(
          (mission) =>
            mission.ui.powerLevel ===
            worldPowerLevel[World.TwinePeaks].Endgame_Zone6,
        ) ?? new Collection<string, WorldInfoMission>()

    const ventures =
      data
        .entries()
        .filter(
          ([theaterId]) =>
            World.Stonewood !== theaterId &&
            World.Plankerton !== theaterId &&
            World.CannyValley !== theaterId &&
            World.TwinePeaks !== theaterId,
        )
        .toArray()?.[0]?.[1]
        ?.filter(
          (mission) =>
            mission.ui.powerLevel ===
            worldPowerLevel.ventures.Phoenix_Zone25,
        ) ?? new Collection<string, WorldInfoMission>()

    return {
      survivors,
      twinePeaks,
      uncommonPerks,
      upgradeLlamas,
      vbucks,
      ventures,
      customRewards,
    }
  }, [data])

  return {
    survivors,
    uncommonPerks,
    upgradeLlamas,
    vbucks,
    customRewards,
    endgame: {
      twinePeaks,
      ventures,
    },
    loading: {
      isFetching,
      isReloading,
    },
  }
}