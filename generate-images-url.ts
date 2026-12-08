import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const BASE_DIR = './assets/images'
const IMAGE_EXTENSIONS = new Set(['.png', '.webp', '.gif', '.jpg', '.jpeg'])

// Carpetas que se registran automáticamente por nombre de archivo (sin extensión)
const AUTO_SCAN_DIRS = [
  'launcher-assets',
  'stw-assets/elements',
]

// Mapeo explícito: clave lógica usada en assets('...') -> ruta relativa a assets/images/
const ALIAS_MAP: Record<string, string> = {
  // Rareza mítica (RarityType.Mythic = 'ur', el archivo en rarities/ se llama er.png)
  ur: 'launcher-assets/rarities/er.png',

  // --- Recursos, XP, Evolución, Superchargers, Perk-Up y Monedas ---
  peoplexp: 'stw-assets/materials/T-CrewXP-L.png',
  personnelxp: 'stw-assets/materials/T-CrewXP-L.png',
  heroxp: 'stw-assets/materials/T-HeroXP-L.png',
  schematicxp: 'stw-assets/materials/Icon-SchematicXP-XL.png',
  phoenixxp: 'stw-assets/materials/Icon-SeasonalXP-XL.png',
  phoenixxp_reward: 'stw-assets/materials/Icon-SeasonalXP-XL.png',

  reagent_c_t01: 'stw-assets/materials/T-Items-Reagent-C-T01-L.png',
  reagent_c_t02: 'stw-assets/materials/T-Items-Reagent-C-T02-L.png',
  reagent_c_t03: 'stw-assets/materials/T-Items-Reagent-C-T03-L.png',
  reagent_c_t04: 'stw-assets/materials/T-Items-Reagent-C-T04-L.png',
  reagent_evolverarity_r: 'stw-assets/materials/T-Items-Evolverarity-Rare-L.png',
  reagent_evolverarity_vr: 'stw-assets/materials/T-Items-Evolverarity-Epic-L.png',
  reagent_evolverarity_sr: 'stw-assets/materials/T-Items-Evolverarity-Legend-L.png',
  reagent_people: 'stw-assets/materials/T-Items-Reagent-People-L.png',
  reagent_schematic: 'stw-assets/materials/T-Items-Reagent-Weapons-L.png',
  reagent_traps: 'stw-assets/materials/T-Items-Reagent-Traps-L.png',
  reagent_weapons: 'stw-assets/materials/T-Items-Reagent-Weapons-L.png',

  reagent_promotion_heroes: 'stw-assets/materials/T-Items-Hero-PromotionCurrency-L.png',
  reagent_promotion_survivors: 'stw-assets/materials/T-Items-Survivor-PromotionCurrency-L.png',
  reagent_promotion_traps: 'stw-assets/materials/T-Items-Trap-PromotionCurrency-L.png',
  reagent_promotion_weapons: 'stw-assets/materials/T-Items-Weapon-PromotionCurrency-L.png',

  reagent_alteration_gameplay_generic: 'stw-assets/materials/T-Items-WeaponRePerk-Resource-L.png',
  reagent_alteration_generic: 'stw-assets/materials/T-Items-WeaponPerkUp-Generic-L.png',
  reagent_alteration_ele_nature: 'stw-assets/materials/T-Items-WeaponPerkUp-Nature-L.png',
  reagent_alteration_ele_fire: 'stw-assets/materials/T-Items-WeaponPerkUp-Fire-L.png',
  reagent_alteration_ele_water: 'stw-assets/materials/T-Items-WeaponPerkUp-Water-L.png',
  reagent_alteration_upgrade_uc: 'stw-assets/materials/T-Items-WeaponPerkUp-Uncommon-L.png',
  reagent_alteration_upgrade_r: 'stw-assets/materials/T-Items-WeaponPerkUp-Rare-L.png',
  reagent_alteration_upgrade_vr: 'stw-assets/materials/T-Items-WeaponPerkup-Epic-L.png',
  reagent_alteration_upgrade_sr: 'stw-assets/materials/T-Items-WeaponPerkup-Legendary-L.png',

  eventcurrency_scaling: 'stw-assets/materials/T-Item-GoldBars-L.png',
  eventscaling: 'stw-assets/materials/T-Item-GoldBars-L.png',
  currency_mtxswap: 'stw-assets/materials/T-Items-MTX-L.png',
  currency_xrayllama: 'stw-assets/materials/T-Items-Currency-X-RayLlama-L.png',
  specialcurrency_daily: 'stw-assets/materials/T-Items-DailyCoin-L.png',
  eventcurrency_founders: 'launcher-assets/eventcurrency_founders.png',
  campaign_event_currency: 'stw-assets/materials/T-Items-EventCurrency-Spring2019_L.png',
  eventcurrency_adventure: 'stw-assets/materials/T-Items-EventCurrency-Summer-L.png',
  eventcurrency_blockbuster: 'stw-assets/materials/T-Items-EventCurrency-Blockbuster-L.png',
  eventcurrency_candy: 'stw-assets/materials/T-Items-EventCurrency-Candy-L.png',
  eventcurrency_lunar: 'stw-assets/materials/T-Items-EventCurrency-Spring2019_L.png',
  eventcurrency_roadtrip: 'stw-assets/materials/T-Items-EventCurrency-Season5Horde-L.png',
  eventcurrency_snowballs: 'stw-assets/materials/T-Items-EventCurrency-Snowballs-L.png',
  eventcurrency_spring: 'stw-assets/materials/T-Items-EventCurrency-Spring2019_L.png',
  eventcurrency_summer: 'stw-assets/materials/T-Items-EventCurrency-Summer-L.png',

  voucher_herobuyback: 'stw-assets/materials/T-Items-Currency-HeroRecruitmentVoucher-L.png',
  voucher_item_buyback: 'stw-assets/materials/T-Items-Currency-WeaponVoucher-L.png',
  voucher_basicpack: 'stw-assets/materials/T-Items-VoucherBasic-L.png',
  voucher_cardpack_bronze: 'stw-assets/materials/PinataStandardPack-Upgrade.png',
  voucher_cardpack_jackpot: 'stw-assets/llamas/PinataStandardPack.png',

  smallxpboost: 'stw-assets/materials/Icon-XP-XL.png',
  smallxpboost_gift: 'stw-assets/materials/Icon-GiftXP-XL.png',

  wooditemdata: 'stw-assets/materials/T-Icon-Logs-L.png',
  stoneitemdata: 'stw-assets/materials/T-Icon-S-Loot-Stone-L.png',
  metalitemdata: 'stw-assets/materials/T-Icon-IBeam-L.png',

  // --- Ingredientes de fabricación ---
  bacon: 'stw-assets/materials/T-Icon-Bacon-L.png',
  batteries: 'stw-assets/materials/T-Icon-BatteryPack-L.png',
  blast_powder: 'stw-assets/materials/T-Icon-S-Loot-GunPowder-L.png',
  crystal_quartz: 'stw-assets/materials/T-Icon-S-Loot-Crystal-White-L.png',
  duct_tape: 'stw-assets/materials/T-Icon-SM-Crafting-Tier1-DuctTape-L.png',
  flowers: 'stw-assets/materials/T-Icon-S-FlowerPetals-Loot-L.png',
  herbs: 'stw-assets/materials/T-Icon-S-Herbs-Loot-L.png',
  nuts_bolts: 'stw-assets/materials/T-Icon-SM-Crafting-Tier1-NutBolts-L.png',
  ore_alloy: 'stw-assets/materials/T-Icon-SM-Crafting-Tier2-RareMetal-L.png',
  ore_coal: 'stw-assets/materials/T-Icon-S-Loot-Metal-Coal-L.png',
  improvised: 'stw-assets/materials/T-Icon-Items-RareMechanism-L.png',
  rare_mechanism: 'stw-assets/materials/T-Icon-Items-RareMechanism-L.png',
  rare_powercell: 'stw-assets/materials/T-Icon-SM-Crafting-Tier2-RarePowercell-L.png',
  resin: 'stw-assets/materials/T-Icon-S-Resin-L.png',
  planks: 'stw-assets/materials/T-Icon-S-Planks-Loot-L.png',
  honey: 'stw-assets/materials/T-Icon-Honeycombs-L.png',

  mechanical_parts_t01: 'stw-assets/materials/T-Icon-Items-MechanicalParts-01-L.png',
  mechanical_parts_t02: 'stw-assets/materials/T-Icon-Items-MechanicalParts-02-L.png',
  mechanical_parts_t03: 'stw-assets/materials/T-Icon-Items-MechanicalParts-03-L.png',
  mechanical_parts_t04: 'stw-assets/materials/T-Icon-Items-MechanicalParts-04-L.png',
  mechanical_parts_t05: 'stw-assets/materials/T-Icon-Items-MechanicalParts-05-L.png',
  mechanical_parts_t06: 'stw-assets/materials/T-Icon-Items-MechanicalParts-06-L.png',

  ore_copper: 'stw-assets/materials/T-Icon-S-Loot-Metal-Copper-L.png',
  ore_silver: 'stw-assets/materials/T-Icon-S-Loot-Metal-Silver-L.png',
  malachite: 'stw-assets/materials/T-Icon-S-Loot-Metal-Malachite-L.png',
  obsidian: 'stw-assets/materials/T-Icon-S-Loot-Metal-Obsidian-L.png',
  crystal_shadowshard: 'stw-assets/materials/T-Icon-S-Loot-Crystal-Black-L.png',
  ore_brightcore: 'stw-assets/materials/T-Icon-S-Loot-Metal-Brightcore-L.png',
  crystal_sunbeam: 'stw-assets/materials/T-Icon-S-Loot-Crystal-Red-L.png',
  ore_spectrolite: 'stw-assets/materials/T-Icon-S-Loot-Metal-Spectrolite-L.png',
  crystal_moonglow: 'stw-assets/materials/T-Icon-S-Loot-Crystal-Black-L.png',
  crystal_rainbow: 'stw-assets/materials/T-Icon-S-Loot-Crystal-Rainbow-L.png',

  powder_t01: 'stw-assets/materials/T-Icon-Items-MineralPowder-01-L.png',
  powder_t02: 'stw-assets/materials/T-Icon-Items-MineralPowder-02-L.png',
  powder_t03: 'stw-assets/materials/T-Icon-Items-MineralPowder-03-L.png',
  powder_t04: 'stw-assets/materials/T-Icon-Items-MineralPowder-04-L.png',
  powder_t05: 'stw-assets/materials/T-Icon-Items-MineralPowder-05-L.png',
  powder_t06: 'stw-assets/materials/T-Icon-Items-MineralPowder-06-L.png',

  twine_t01: 'stw-assets/materials/T-Icon-Items-Twine-01-L.png',
  twine_t02: 'stw-assets/materials/T-Icon-Items-Twine-02-L.png',
  twine_t03: 'stw-assets/materials/T-Icon-Items-Twine-03-L.png',
  twine_t04: 'stw-assets/materials/T-Icon-Items-Twine-04-L.png',
  twine_t05: 'stw-assets/materials/T-Icon-Items-Twine-05-L.png',
  twine_t06: 'stw-assets/materials/T-Icon-Items-Twine-06-L.png',

  // --- Trampas ---
  ceiling_electric_aoe: 'stw-assets/traps/T-Icon-Weapons-electric-ceiling-Trap.png',
  ceiling_electric_single: 'stw-assets/traps/T-Icon-Weapons-S-Ceiling-Electric-Weak-Trap-L.png',
  ceiling_falling: 'stw-assets/traps/T-Icon-Weapons-Cieling-Drop-TrapPickup-L.png',
  ceiling_gas: 'stw-assets/traps/T-Icon-Weapons-Ceiling-Gas-Trap-L.png',
  floor_campfire: 'stw-assets/traps/T-Icon-BR-SM-Athena-Campfire-L.png',
  floor_defender: 'stw-assets/traps/T-Icon-Weapons-S-Floor-DefenderSpawn-L.png',
  floor_flamegrill: 'stw-assets/traps/T-Icon-Weapons-SM-Flame-Grill-Trap.png',
  floor_freeze: 'stw-assets/traps/T-Icon-Weapons-S-Floor-Freeze-L.png',
  floor_health: 'stw-assets/traps/T-Icon-Weapons-S-Floor-HealthSquare-L.png',
  floor_hoverboard_speed: 'stw-assets/traps/T-Icon-Weapons-S-Speedboost-Straight-L.png',
  floor_launcher: 'stw-assets/traps/T-Icon-Weapons-Enemy-JumpPad-Floor-L.png',
  floor_player_jump_pad_free_direction: 'stw-assets/traps/T-Icon-Weapons-JumpPadD-floor-L.png',
  floor_player_jump_pad: 'stw-assets/traps/T-Icon-Weapons-JumpPadUP-floor-L.png',
  floor_spikes_wood: 'stw-assets/traps/T-Icon-Weapons-S-Wood-Floor-Spike-L.png',
  floor_spikes: 'stw-assets/traps/T-Icon-Weapons-Spike-Trap-Floor-Base-L.png',
  floor_tar: 'stw-assets/traps/T-Icon-Weapons-TarPitTrap-L.png',
  floor_ward: 'stw-assets/traps/T-Icon-Weapons-PatrolWardTurret-L.png',
  wall_cannons: 'stw-assets/traps/T-Items2-Trap-Cannon-Wall-L.png',
  wall_darts: 'stw-assets/traps/T-Icon-Weapons-S-Solid-Wall-Trap-test-L.png',
  wall_electric: 'stw-assets/traps/T-Icon-Weapons-Electric-Trap-Wall-L.png',
  wall_launcher: 'stw-assets/traps/T-Icon-Weapons-S-Wall-Launcher-Trap-L.png',
  wall_light: 'stw-assets/traps/T-Icon-Weapons-Light-Trap-wall.png',
  wall_mechstructor: 'stw-assets/traps/T-Icon-Weapons-MechstructorTrap-L.png',
  wall_speaker: 'stw-assets/traps/T-Icon-Weapons-Wall-SpeakerTrap-L.png',
  wall_wood_spikes: 'stw-assets/traps/T-Icon-Weapons-S-Wood-Wall-Spike-SM-L.png',

  // --- Supervivientes y Líderes Míticos ---
  worker_joel_ur: 'stw-assets/survivors/T_SR_Joel_L.png',
  worker_karolina_ur: 'stw-assets/survivors/T_SR_Karolina_L.png',
  managerdoctor_sr_kingsly: 'stw-assets/survivors/T-SR-MartyKingsly-L.png',
  managerdoctor_sr_noctor: 'stw-assets/survivors/T-SR-GregoryFry-L.png',
  managerdoctor_sr_treky: 'stw-assets/survivors/T-SR-MayJenson-L.png',
  managerengineer_sr_countess: 'stw-assets/survivors/T-SR-LaceyChaos-L.png',
  managerengineer_sr_maths: 'stw-assets/survivors/T-SR-EmmaNolen-L.png',
  managerengineer_sr_sobs: 'stw-assets/survivors/T-SR-StephenSerif-L.png',
  managerexplorer_sr_birdie: 'stw-assets/survivors/T-SR-LizetteGale-L.png',
  managerexplorer_sr_eagle: 'stw-assets/survivors/T-SR-AmyKimmer-L.png',
  managerexplorer_sr_spacebound: 'stw-assets/survivors/T-SR-NeilKepler-L.png',
  managergadgeteer_sr_fixer: 'stw-assets/survivors/T-SR-HamletMcKinney-L.png',
  managergadgeteer_sr_flak: 'stw-assets/survivors/T-SR-KellySolek-L.png',
  managergadgeteer_sr_zapps: 'stw-assets/survivors/T-SR-EllieClerk-L.png',
  managerinventor_sr_frequency: 'stw-assets/survivors/T-SR-NickGolub-L.png',
  managerinventor_sr_rad: 'stw-assets/survivors/T-SR-CaryMary-L.png',
  managerinventor_sr_square: 'stw-assets/survivors/T-SR-AlfredBohr-L.png',
  managermartialartist_sr_dragon: 'stw-assets/survivors/T-SR-SieLung-L.png',
  managermartialartist_sr_samurai: 'stw-assets/survivors/T-SR-JiroTofune-L.png',
  managermartialartist_sr_tiger: 'stw-assets/survivors/T-SR-TaeBowman-L.png',
  managersoldier_sr_malcolm: 'stw-assets/survivors/T-SR-Malcolm-L.png',
  managersoldier_sr_princess: 'stw-assets/survivors/T-SR-TessaLace-L.png',
  managersoldier_sr_ramsie: 'stw-assets/survivors/T-SR-RamsayBowers-L.png',
  managertrainer_sr_jumpy: 'stw-assets/survivors/T-SR-MaximoDislocar-L.png',
  managertrainer_sr_raider: 'stw-assets/survivors/T-SR-LaraJones-L.png',
  managertrainer_sr_yoglattes: 'stw-assets/survivors/T-SR-MichelleJillard-L.png',

  // --- Misiones y Mundo ---
  ventures: 'stw-assets/missions/T-Icon-SeasonalReward-L.png',
  alert: 'stw-assets/missions/alert.png',
  atlas: 'stw-assets/missions/T-Icon-Single-128.png',
  'atlas-group': 'stw-assets/missions/T-Icon-4Player-FightTheStorm-Lvl1-128.png',
  'atlas-c2': 'stw-assets/missions/T-Icon-Double-128.png',
  'atlas-c2-group': 'stw-assets/missions/T-Icon-4Player-FightTheStorm-Lvl2-128.png',
  'atlas-c3': 'stw-assets/missions/T-Icon-Triple-128.png',
  'atlas-c3-group': 'stw-assets/missions/T-Icon-4Player-FightTheStorm-Lvl3-128.png',
  'atlas-c4': 'stw-assets/missions/T-Icon-Quadruple-128.png',
  'atlas-c4-group': 'stw-assets/missions/T-Icon-4Player-FightTheStorm-Lvl4-128.png',
  'beta-storm': 'stw-assets/missions/T-Icon-LTM-Superscript-128.png',
  dtb: 'stw-assets/missions/T-Icon-Deliver-128.png',
  'dtb-group': 'stw-assets/missions/T-Icon-4Player-DeliverTheBomb-128.png',
  dte: 'stw-assets/missions/Icon-Mission-DestroyEncampments-128.png',
  'dte-alpha': 'stw-assets/missions/dte-alpha.png',
  dungeon: 'stw-assets/missions/T-Icon-DungeonMission_128.png',
  eac: 'stw-assets/missions/T-Icon-EliminateAndCollect-128.png',
  ets: 'stw-assets/missions/T-Icon-Shelter-Rescue-128.png',
  'ets-group': 'stw-assets/missions/T-Icon-4Player-EvacuateTheShelter-128.png',
  frostnite: 'stw-assets/missions/T-Icon-Winterpass-128.png',
  horde: 'stw-assets/missions/T-Icon-Horde-BuildBase-128.png',
  htm: 'stw-assets/missions/T_Icon_4Player_HuntTheTitan_128.png',
  htr: 'stw-assets/missions/T-Icon-MaydayMission-128.png',
  launch: 'stw-assets/missions/T-Icon-Launch-128.png',
  medic: 'stw-assets/missions/T-Icon-Pylon-Health.png',
  'mini-boss': 'stw-assets/missions/T-Icon-Miniboss-128.png',
  ptp: 'stw-assets/missions/T_Icon_ProtectThePresent_128.png',
  quest: 'stw-assets/missions/T-Icon-Story-128.png',
  question: 'stw-assets/missions/T-Icon-Unknown-128.png',
  radar: 'stw-assets/missions/Icon-Mission-RadarTower-128.png',
  refuel: 'stw-assets/missions/T-Icon-BluGloSiphon-128.png',
  rescue: 'stw-assets/missions/Icon-Mission-RescueSurvivors-XL.png',
  resupply: 'stw-assets/missions/T-Icon-Resupply-128.png',
  rocket: 'stw-assets/missions/T-Icon-Rocket-128.png',
  rtd: 'stw-assets/missions/T-Icon-Data-Retrieval-128.png',
  'rtd-group': 'stw-assets/missions/T-Icon-4Player-RetrieveTheData-128.png',
  rtl: 'stw-assets/missions/T-Icon-Ride-128.png',
  'rtl-group': 'stw-assets/missions/T-Icon-4Player-RideTheLightning-128.png',
  rts: 'stw-assets/missions/T-Icon-Shelter-Repair-128.png',
  'rts-group': 'stw-assets/missions/T-Icon-4Player-RepairTheShelter-128.png',
  stn: 'stw-assets/missions/T_Icon_SurviveTheNight_128.png',
  'storm-shield': 'stw-assets/missions/T-Icon-Outpost-256.png',
  tts: 'stw-assets/missions/T-Icon-TrapTheStorm-128.png',

  // --- Modificadores ---
  elementalzonefireenableitem: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Elemental-Fire-128.png',
  elementalzonenatureenableitem: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Elemental-Nature-128.png',
  elementalzonewaterenableitem: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Elemental-Water-128.png',
  gm_basehusk_ondeath_explode: 'stw-assets/modifiers/T-Icon-Modifier-Neg-DeathBomb-128.png',
  gm_basehusk_ondmgdealt_metalcorrosion: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDmgDealt-MetalCorrosion-128.png',
  gm_constructor_buildcost_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Constructor-BuildCost-Buff-128.png',
  gm_constructor_damage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Constructor-Damage-Buff-128.png',
  gm_enemy_hideonminimap: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-HideOnMinimap-128.png',
  gm_enemy_ondeath_applyspeedmods: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDeath-ApplySpeedMods-128.png',
  gm_enemy_ondeath_areaheal: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDeath-AreaHeal-128.png',
  gm_enemy_ondeath_spawndamagepool: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDeath-SpawnDamagePool-128.png',
  gm_enemy_ondeath_spawnenemyrangeresistpool: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDeath-SpawnEnemyRangeResistPool-128.png',
  gm_enemy_ondeath_spawnplayerslowpool: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDeath-SpawnPlayerSlowPool-128.png',
  gm_enemy_ondmgdealt_lifeleech: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDmgDealt-LifeLeech-128.png',
  gm_enemy_ondmgdealt_slowdownfoe: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDmgDealt-SlowDownFoe-128.png',
  gm_enemy_ondmgreceived_speedbuff: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnDmgReceived-SpeedBuff-128.png',
  gm_enemy_onhitweakenbuildings: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnHitWeakenBuildings-128.png',
  gm_hero_tech_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Hero-Tech-Buff-128.png',
  gm_ninja_abilityrate_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Ninja-AbilityRate-Buff-128.png',
  gm_ninja_damage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Ninja-Damage-Buff-128.png',
  gm_ninja_jumpheight_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Ninja-JumpHieght-Buff-128.png',
  gm_ninja_sword_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Ninja-Sword-DamageBuff-128.png',
  gm_outlander_damage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Outlander-Damage-Buff-128.png',
  gm_outlander_tech_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Outlander-Tech-Buff-128.png',
  GM_Phoenix_CloseQuarters: 'stw-assets/modifiers/T-Icon-Modifier-Close-Quarters-128.png',
  GM_Phoenix_SuperConstructor: 'stw-assets/modifiers/T-Icon-Modifier-Super-Heroic-128.png',
  GM_Phoenix_SuperHeroic: 'stw-assets/modifiers/T-Icon-Modifier-Super-Heroic-128.png',
  GM_Phoenix_SuperNinja: 'stw-assets/modifiers/T-Icon-Modifier-Super-Heroic-128.png',
  GM_Phoenix_SuperOutlander: 'stw-assets/modifiers/T-Icon-Modifier-Super-Heroic-128.png',
  gm_player_assaultrifle_damage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-AssaultRifle-DamageBuff-128.png',
  gm_player_axesscythesdamage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-AxesScythesDamage-Buff-128.png',
  gm_player_bluntdamage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-BluntDamage-Buff-128.png',
  gm_player_energy_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Player-Energy-DamageBuff-128.png',
  gm_player_explosive_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Player-Explosive-DamageBuff-128.png',
  gm_player_meleeknockback_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Player-MeleeKnockback-Buff-128.png',
  gm_player_ondmgdealt_lifeleech: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Player-OnDmgDealt-LifeLeech-128.png',
  gm_player_onshielddestroyed_aoe: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Player-OnShieldDestroyed-AOE-128.png',
  gm_player_pistol_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Pistol-DamageBuff-128.png',
  gm_player_shotgun_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-ShotGun-Damage-Buff-128.png',
  gm_player_smg_damage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-SMG-DamageBuff-128.png',
  gm_player_smg_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-SMG-DamageBuff-128.png',
  gm_player_sniperrifle_damagebuff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-SniperRifle-DamageBuff-128.png',
  gm_player_spearsworddamage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-PiercingDamage-Buff-128.png',
  gm_soldier_abilityrate_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Soldier-AbilityRate-Buff-128.png',
  gm_soldier_assaultrifle_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Soldier-Assaultrifle-Damage-Buff-128.png',
  gm_soldier_damage_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-Soldier-Damage-Buff-128.png',
  gm_trap_buff: 'stw-assets/modifiers/T-Icon-Modifier-Pos-TrapBuff-128.png',
  minibossenableprimarymissionitem: 'stw-assets/modifiers/T-Icon-Modifier-Neg-Miniboss-128.png',
  'negative-enemy-ricochet': 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-Ricochet-128.png',
  'negative-ondeath-explode': 'stw-assets/modifiers/T-Icon-Modifier-Neg-OnDeath-Explode-128.png',
  'negative-onlowhealth-enrage': 'stw-assets/modifiers/T-Icon-Modifier-Neg-Enemy-OnLowHealth-Enrage-128.png',
  'positive-hardware-constructors': 'stw-assets/modifiers/T-Icon-Modifier-Pos-Constructor-Blunt-Damage-Buff-128.png',
  'positive-low-grav': 'stw-assets/modifiers/T-Icon-Modifier-Pos-Low-Gravity-128.png',
  'Powerful Axes': 'stw-assets/modifiers/T-Icon-Modifier-Pos-Axe-Buff-128.png',
  'Powerful Swords': 'stw-assets/modifiers/T-Icon-Modifier-Pos-EdgedDamage-Buff-128.png',
  'Powerful Tools': 'stw-assets/modifiers/T-Icon-Modifier-Pos-Tool-Damage-Buff-128.png',
  'ventures-bouncy-husks': 'stw-assets/modifiers/T-Icon-Modifier-SuperHusk-Husk-128.png',
  'ventures-escalation': 'stw-assets/modifiers/T-Icon-Modifier-Escalation-128.png',
  'ventures-rage-meter': 'stw-assets/modifiers/T-Icon-Modifier-Rage-Meter-128.png',
  'ventures-super-treasure': 'stw-assets/modifiers/T-Icon-Modifier-SuperHusk-Treasure-128.png',
}

const images: Record<string, string> = {}

function scanDir(currentPath: string) {
  if (!existsSync(currentPath)) {
    console.warn(`[WARN] Folder not found: ${currentPath}`)
    return
  }

  const entries = readdirSync(currentPath, { withFileTypes: true }).sort(
    (a, b) => a.name.localeCompare(b.name),
  )

  for (const dirent of entries) {
    const fullPath = path.join(currentPath, dirent.name)
    if (dirent.isDirectory()) {
      scanDir(fullPath)
      continue
    }

    const ext = path.extname(dirent.name).toLowerCase()
    if (!IMAGE_EXTENSIONS.has(ext)) continue

    const key = path.basename(dirent.name, ext)
    const relFromBase = path.relative(BASE_DIR, fullPath).replace(/\\/g, '/')

    if (images[key]) {
      console.warn(
        `[WARN] Duplicate key "${key}": keeping "${images[key]}", skipping "${relFromBase}"`,
      )
      continue
    }

    images[key] = relFromBase
  }
}

for (const dir of AUTO_SCAN_DIRS) {
  scanDir(path.join(BASE_DIR, dir))
}

const missingFiles: string[] = []
for (const [key, relPath] of Object.entries(ALIAS_MAP)) {
  const fullPath = path.join(BASE_DIR, relPath)
  if (!existsSync(fullPath)) {
    missingFiles.push(`${key} -> ${relPath}`)
    continue
  }
  images[key] = relPath.replace(/\\/g, '/')
}

if (missingFiles.length > 0) {
  console.error('[ERROR] Missing mapped image files:')
  for (const item of missingFiles) console.error(`  - ${item}`)
  process.exit(1)
}

// Deduplica los imports cuando varias claves apuntan a la misma textura
const varByRelPath = new Map<string, string>()
const usedVars = new Set<string>()
const importLines: string[] = []

function makeSafeVarName(relPath: string): string {
  const base = path.basename(relPath, path.extname(relPath))
  let name = base
    .replace(/[^a-zA-Z0-9]+(.)/g, (_m, c: string) => c.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '')
  if (!name || /^\d/.test(name)) name = `img_${name}`

  let candidate = name
  let counter = 2
  while (usedVars.has(candidate)) {
    candidate = `${name}_${counter++}`
  }
  usedVars.add(candidate)
  return candidate
}

const sortedKeys = Object.keys(images).sort((a, b) => a.localeCompare(b))
const exportLines: string[] = []

for (const key of sortedKeys) {
  const relPath = images[key]
  let varName = varByRelPath.get(relPath)
  if (!varName) {
    varName = makeSafeVarName(relPath)
    varByRelPath.set(relPath, varName)
    importLines.push(`import ${varName} from '../assets/images/${relPath}'`)
  }

  const formattedKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
    ? key
    : `'${key}'`
  exportLines.push(`  ${formattedKey}: ${varName},`)
}

const fileContent = `${importLines.join('\n')}

export const images: Record<string, string> = {
${exportLines.join('\n')}
}
`

writeFileSync('./src/images.ts', fileContent)
console.log(
  `[OK] Generated src/images.ts with ${sortedKeys.length} keys (${importLines.length} unique image imports).`,
)