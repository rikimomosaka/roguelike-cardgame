// src/Client/src/v2/dev/ruinsScript.ts
// 開発専用（?dev=ruins）: 「虚飾の廃都」の画面を、エンジンが届く前に見るための、作り物の戦闘。本番ビルドには入らない（入口は main.tsx の DEV の枝だけ）。
// ここに書いた数・カード・敵の技は、見え方を確かめるための仮の値。ゲームの仕様ではない（仕様はエンジンとカードのデータが持つ）。
import type { CardCatalog, CardCatalogEntry } from '../../api/catalog'
import type {
  BattleActionResponseDto, BattleCardInstanceDto, BattleEventDto, BattleEventStepDto, BattleParticipantDto, BattleReplayDto, BattleStateDto, CombatActorDto, CombatSourceDto,
  EnemyCatalogEntryDto, EnemySkillDto, EnemyTier, IntentDto, MapNodeDto, RunSnapshotDto, TileKind,
} from '../../api/types'
import { KYOSHOKU_PATTERN, withKyoshokuFoes } from '../../presentation/kyoshokuFoes'

export const RUINS_SCENES = {
  storm: '通常・雷雨（小さい広告・味方にした敵）',
  danger: '通常・雷雨（落雷でダウンする見込み）',
  crowd: '通常・雷雨（人数が多い時）',
  searchlight: '強敵・サーチライト（大きい広告・標的が同率）',
  plain: '通常・場なし（今までの敵と同じ見え方）',
  rouge: 'ボス・ルージュ（広告なし・標的と亀裂）',
  ordox: 'ボス・オルドクス・サーチライト（広告なし）',
  dynamo: 'ボス・ダイナモ・雷雨（帯電が多い時）',
  marked: '通常・場なし（標的が味方・敵・味方にした敵に付いている）',
  map: '地図',
} as const
export type RuinsScene = keyof typeof RUINS_SCENES
export const isRuinsScene = (id: string | null): id is RuinsScene => id !== null && Object.hasOwn(RUINS_SCENES, id)

const HERO = 'striker_shion'

// ------------------------------------------------------------ カード（絵のある、今のカードの ID を借りて、名前と文だけ替える）

type DemoCard = Partial<CardCatalogEntry> & { name: string; cost: number; description: string; cardType: string }
const DEMO: Readonly<Record<string, DemoCard>> = {
  universal_common_jab: { name: '通電斬り', cost: 1, cardType: 'Attack', description: '[K:storeCharge]\n敵に[N:7]アタック。' },
  universal_common_polish: { name: '充電', cost: 0, cardType: 'Skill', description: '[K:storeCharge]/[K:storeCharge]\n[N:3]ブロック。' },
  universal_common_heavy_strike: { name: '過電流', cost: 1, cardType: 'Attack', description: '敵に[N:5]アタック。\n放電2：敵に[N:8]アタック。\n放電6：全ての敵に[N:12]アタック。' },
  universal_common_full_force: { name: '一気呵成', cost: 2, cardType: 'Attack', description: '条件：自身のエナジーが[N:4]以上。\n敵に[N:20]アタック。' },
  universal_rare_readiness: { name: '充電完了', cost: 1, cardType: 'Skill', description: '3ターンに1度だけ使用可能。初回は3ターン目。\nエナジー+[N:2]。\n[N:2]枚引く。' },
  universal_common_brace: { name: '絶縁体', cost: 1, cardType: 'Skill', description: '[N:8]ブロック。' },
}

const FOE_CARDS: Readonly<Record<string, DemoCard>> = {
  ruins_arc_fang: { name: '放電の牙', cost: 1, cardType: 'Attack', description: '放電4：相手に[N:18]アタック。' },
  ruins_engrave: { name: '通電の刻印', cost: 1, cardType: 'Skill', description: '3ターンに1度だけ使用可能。初回は3ターン目。\n自身の山札のカード[N:3]枚に[K:storeCharge]を刻印する。' },
  ruins_howl: { name: '孤高の一撃', cost: 1, cardType: 'Attack', description: '条件：ほかの敵がいない。\n相手に[N:24]アタック。' },
}

const entry = (id: string, base: CardCatalogEntry | undefined, over: DemoCard, poolClass: CardCatalogEntry['poolClass']): CardCatalogEntry => ({
  id, displayName: null, rarity: 1, upgradedCost: null, upgradable: false, upgradedDescription: null, poolClass, ...base, ...over, usesPerTurn: 0,
})

export function demoCards(catalog: CardCatalog): CardCatalog {
  const added = [
    ...Object.entries(DEMO).map(([id, over]) => entry(id, catalog[id], over, 'Universal')),
    ...Object.entries(FOE_CARDS).map(([id, over]) => entry(id, catalog[id], over, 'Enemy')),
  ]
  return { ...catalog, ...Object.fromEntries(added.map(card => [card.id, card])) }
}

// ------------------------------------------------------------ 敵の技

const skill = (over: Partial<EnemySkillDto> & Pick<EnemySkillDto, 'name' | 'description'>): EnemySkillDto => ({
  triggerKind: 'gauge', triggerText: '', gaugeCost: null, periodTurns: null, firstTurn: null, effects: [], planned: null, ready: null, nextTurn: null, turnsRemaining: null, ...over,
})
const byGauge = (name: string, gaugeCost: number, description: string, over: Partial<EnemySkillDto> = {}) =>
  skill({ name, description, gaugeCost, triggerText: `ゲージ${gaugeCost}で使用`, planned: false, ready: false, ...over })
const byTurn = (name: string, periodTurns: number, description: string, over: Partial<EnemySkillDto> = {}) =>
  skill({ name, description, triggerKind: 'turnCycle', periodTurns, firstTurn: periodTurns, triggerText: `${periodTurns}ターンに1度だけ使用可能。初回は${periodTurns}ターン目。`, planned: false, ...over })

const VIPER = byGauge('感電の檻', 4, '放電3：全ての相手に[N:9]アタック。')
const KISS = byTurn('女王の口づけ', 3, '相手に[S:marked]を[N:2]付与する。')
const SHOW = byGauge('街頭ジャック', 6, '全ての相手に[N:14]アタック。', { triggerText: 'ゲージ6で使用\n条件：[S:marked]の付いた相手がいる。' })

/** 敵のカタログに、まだ無い 22 体と、確認用の技・デッキを足す（カタログにもう載っている敵のデッキ・技は、そのまま使う）。 */
export function demoFoes(catalog: Readonly<Record<string, EnemyCatalogEntryDto>>): Record<string, EnemyCatalogEntryDto> {
  const kits: Record<string, Partial<EnemyCatalogEntryDto>> = {
    kyoshoku_c05: { deck: [{ cardId: 'ruins_arc_fang' }, { cardId: 'ruins_engrave' }, { cardId: 'ruins_howl' }] as EnemyCatalogEntryDto['deck'], tacticalSkill: VIPER },
    kyoshoku_c20: { deck: [{ cardId: 'ruins_howl' }] as EnemyCatalogEntryDto['deck'], tacticalSkill: KISS, ultimateSkill: SHOW },
  }
  const dress = (foe: EnemyCatalogEntryDto): EnemyCatalogEntryDto => kits[foe.id] && !foe.deck ? { ...foe, ...kits[foe.id] } : foe
  return Object.fromEntries(Object.entries(withKyoshokuFoes(catalog, true) ?? {}).map(([id, foe]) => [id, dress(foe)]))
}

// ------------------------------------------------------------ 戦闘の状態

const intent = (over: Partial<IntentDto> = {}): IntentDto => ({
  attackSingle: null, attackRandom: null, attackAll: null, attackHits: null, attackSingleHits: null, attackRandomHits: null, attackAllHits: null,
  block: null, hasBuff: false, hasDebuff: false, hasHeal: false, ...over,
})
const blow = (attackSingle: number, over: Partial<IntentDto> = {}) => intent({ attackSingle, attackHits: 1, attackSingleHits: 1, ...over })

function body(side: CombatActorDto['side'], instanceId: string, definitionId: string, currentHp: number, over: Partial<CombatActorDto> = {}): CombatActorDto {
  return {
    instanceId, definitionId, side, slotIndex: 0, currentHp, maxHp: Math.max(currentHp, 60), blockDisplay: 0, attackSingleDisplay: 0, attackRandomDisplay: 0, attackAllDisplay: 0,
    statuses: {}, currentMoveId: null, remainingLifetimeTurns: null, associatedSummonHeldInstanceId: null, intent: null, phase: 'none', ...over,
  }
}
const foe = (instanceId: string, definitionId: string, hp: number, over: Partial<CombatActorDto> = {}) => body('Enemy', instanceId, definitionId, hp, over)
const ally = (instanceId: string, definitionId: string, hp: number, over: Partial<CombatActorDto> = {}) => body('Ally', instanceId, definitionId, hp, over)

const held = (instanceId: string, cardDefinitionId: string, over: Partial<BattleCardInstanceDto> = {}): BattleCardInstanceDto => ({
  instanceId, cardDefinitionId, isUpgraded: false, poolClass: 'Universal', originalCost: DEMO[cardDefinitionId].cost, currentCost: DEMO[cardDefinitionId].cost, costOverride: null,
  adjustedDescription: null, adjustedUpgradedDescription: null, ...over,
})
/** 蓄電を刻んだ札（元の蓄電と、刻印の「+1」を、別々に書く）。 */
const ENGRAVED = '[K:storeCharge]/[K:storeCharge|+]\n敵に[N:7]アタック。'
const NOT_YET = '3ターンに1度だけ使用可能(あと2ターン)。\nエナジー+[N:2]。\n[N:2]枚引く。'
const hand = () => [
  held('h1', 'universal_common_jab'), held('h2', 'universal_common_jab', { adjustedDescription: ENGRAVED }), held('h3', 'universal_common_heavy_strike'),
  held('h4', 'universal_common_full_force', { cardPlayRestrictionReason: 'エナジーがあと1足りない', cardPlayRestricted: true }),
  held('h5', 'universal_rare_readiness', { adjustedDescription: NOT_YET, turnsRemaining: 2, cardPlayRestricted: true }), held('h6', 'universal_common_brace'),
]
const pile = () => [
  held('d1', 'universal_common_polish'), held('d2', 'universal_common_jab', { adjustedDescription: ENGRAVED }), held('d3', 'universal_common_brace'),
  held('d4', 'universal_common_heavy_strike'), held('d5', 'universal_common_polish'), held('d6', 'universal_common_jab'),
]

type Setup = { kind: TileKind; tier: EnemyTier; field?: 'thunderstorm' | 'searchlight'; turn?: number; allies: CombatActorDto[]; enemies: CombatActorDto[] }
const hero = (hp: number, over: Partial<CombatActorDto> = {}) => ally('hero', 'hero', hp, { maxHp: 80, attackPower: 5, defensePower: 4, phase: 'calm', charge: 0, ...over })
const viper = (slotIndex: number, over: Partial<CombatActorDto> = {}) => foe('e1', 'kyoshoku_c05', 46, {
  slotIndex, charge: 4, intent: blow(18, { dischargeAmount: 4 }), gauge: 3, gaugeMax: 10, tacticalSkill: VIPER, inscribedThisTurn: 3, ...over,
})

const SETUPS: Readonly<Record<Exclude<RuinsScene, 'map'>, () => Setup>> = {
  storm: () => ({
    kind: 'Enemy', tier: 'Normal', field: 'thunderstorm',
    allies: [hero(58, { charge: 3, statuses: { strength: 2 }, inscribedThisTurn: 1 }), ally('a1', 'kyoshoku_c04', 30, { slotIndex: 1, maxHp: 38, charge: 1, tacticalSkill: byGauge('追跡走', 3, '自身に[N:2]ブロック。', { ready: true }), gauge: 3, gaugeMax: 10 })],
    enemies: [viper(0), foe('e2', 'kyoshoku_c06', 40, { slotIndex: 1, charge: 1, intent: intent({ hasBuff: true, hasDebuff: true }) }), foe('e3', 'kyoshoku_c12', 33, { slotIndex: 2, charge: 2, blockDisplay: 6, blockRawSum: 6, intent: intent({ attackAll: 5, attackHits: 1, attackAllHits: 1, engravedCards: 3 }) })],
  }),
  danger: () => ({
    kind: 'Enemy', tier: 'Normal', field: 'thunderstorm',
    allies: [hero(6, { charge: 7, statuses: { weak: 1 } })],
    enemies: [viper(0, { intent: intent({ block: 8 }) }), foe('e2', 'kyoshoku_c10', 5, { slotIndex: 1, charge: 6, intent: blow(4) })],
  }),
  crowd: () => ({
    kind: 'Enemy', tier: 'Normal', field: 'thunderstorm',
    allies: [hero(58, { charge: 12, statuses: { strength: 2, dexterity: 1, marked: 1 } }), ally('a1', 'kyoshoku_c11', 31, { slotIndex: 1, charge: 2, blockDisplay: 12, blockRawSum: 12, statuses: { strength: 1 } })],
    enemies: [
      viper(0, { statuses: { strength: 3, weak: 1, vulnerable: 2, marked: 1 } }), foe('e2', 'kyoshoku_c07', 40, { slotIndex: 1, charge: 1, intent: intent({ hasHeal: true }) }),
      foe('e3', 'kyoshoku_c08', 60, { slotIndex: 2, charge: 0, intent: intent({ block: 12 }) }), foe('e4', 'kyoshoku_c13', 33, { slotIndex: 3, charge: 11, intent: blow(6) }), foe('e5', 'kyoshoku_c02', 33, { slotIndex: 4, charge: 2, intent: blow(9) }),
    ],
  }),
  searchlight: () => ({
    kind: 'Elite', tier: 'Elite', field: 'searchlight',
    allies: [hero(58), ally('a1', 'kyoshoku_c08', 58, { slotIndex: 1 })],
    enemies: [
      foe('e1', 'kyoshoku_c16', 120, { maxHp: 120, statuses: { marked: 1 }, intent: blow(22), gauge: 2, gaugeMax: 10, tacticalSkill: byGauge('お迎え', 5, '[S:marked]の付いた相手に[N:16]アタック。') }),
      foe('e2', 'kyoshoku_c01', 28, { slotIndex: 1, intent: intent({ hasDebuff: true }) }), foe('e3', 'kyoshoku_c01', 28, { slotIndex: 2, intent: blow(5) }),
    ],
  }),
  plain: () => ({
    kind: 'Enemy', tier: 'Normal',
    allies: [ally('hero', 'hero', 58, { maxHp: 80, attackPower: 5, defensePower: 4, phase: 'calm' })],
    enemies: [
      foe('e1', 'kyoshoku_c09', 18, { intent: blow(3) }), foe('e2', 'kyoshoku_c09', 18, { slotIndex: 1, intent: blow(3) }), foe('e3', 'kyoshoku_c14', 52, { slotIndex: 2, intent: intent({ attackRandom: 7, attackHits: 3, attackRandomHits: 3 }) }),
      foe('e4', 'kyoshoku_c03', 40, { slotIndex: 3, intent: intent({ hasBuff: true }) }),
    ],
  }),
  marked: () => ({
    kind: 'Enemy', tier: 'Normal',
    allies: [hero(58, { charge: undefined, phase: 'motion', statuses: { marked: 2 } }), ally('a1', 'kyoshoku_c08', 58, { slotIndex: 1, statuses: { marked: 1 } })],
    enemies: [
      foe('e1', 'kyoshoku_c03', 9, { statuses: { marked: 3 }, intent: blow(6) }), foe('e2', 'kyoshoku_c14', 52, { slotIndex: 1, intent: intent({ block: 8 }) }),
      foe('e3', 'kyoshoku_c09', 18, { slotIndex: 2, statuses: { marked: 1, weak: 1 }, intent: blow(3) }),
    ],
  }),
  rouge: () => ({
    kind: 'Boss', tier: 'Boss', turn: 2,
    allies: [hero(58, { statuses: { marked: 2, crack: 3 } })],
    enemies: [
      foe('e1', 'kyoshoku_c20', 210, { maxHp: 260, intent: intent({ attackAll: 14, attackHits: 1, attackAllHits: 1 }), gauge: 4, gaugeMax: 10, statuses: { strength: 1 }, tacticalSkill: { ...KISS, turnsRemaining: 1, nextTurn: 3 }, ultimateSkill: { ...SHOW, unavailableReason: null, planned: false } }),
      foe('e2', 'kyoshoku_c06', 40, { slotIndex: 1, intent: intent({ hasBuff: true }) }),
    ],
  }),
  ordox: () => ({
    kind: 'Boss', tier: 'Boss', field: 'searchlight', turn: 2,
    allies: [hero(58, { statuses: { marked: 1 } })],
    enemies: [foe('e1', 'kyoshoku_c21', 240, { maxHp: 240, intent: intent({ block: 20, hasDebuff: true }) })],
  }),
  dynamo: () => ({
    kind: 'Boss', tier: 'Boss', field: 'thunderstorm',
    allies: [hero(58, { charge: 9, blockDisplay: 4, blockRawSum: 4 })],
    enemies: [foe('e1', 'kyoshoku_c22', 268, { maxHp: 280, charge: 24, intent: blow(48, { dischargeAmount: 12 }), inscribedThisTurn: 6, tacticalSkill: byGauge('総放電', 6, '放電12：全ての相手に[N:30]アタック。', { planned: true, ready: true }), gauge: 6, gaugeMax: 10 })],
  }),
}

const participantOf = (state: BattleStateDto): BattleParticipantDto => ({
  participantId: 'p1', actorInstanceId: 'hero', controllerKind: 'Human', ownerPlayerSlot: 0, characterId: HERO, targetAllyIndex: state.targetAllyIndex, targetEnemyIndex: state.targetEnemyIndex,
  energy: state.energy, energyPerTurn: state.energyPerTurn, drawPerTurn: 5, drawPile: state.drawPile, hand: state.hand, discardPile: state.discardPile, exhaustPile: state.exhaustPile,
  summonHeld: [], powerCards: [], comboCount: state.comboCount, maxComboThisTurn: state.maxComboThisTurn, comboGauge: state.comboGauge, lastPlayedOrigCost: null, nextCardComboFreePass: false,
  wildUsedInCurrentCombo: false, usedCharacterSkillIdsThisTurn: [], characterSkillUsesThisTurn: {}, cardUsesThisTurn: {}, cardUseLockedThisTurn: false, ownedRelicIds: [], backpack: state.backpack,
  potionUsesThisTurn: {}, pendingCardPlay: null, cpuCardPlaysThisTurn: 0, isReady: false, skillRestrictions: state.skillRestrictions,
})
/** 味方にした敵の席（手札は CPU が使う）。 */
const helperOf = (state: BattleStateDto, actor: CombatActorDto): BattleParticipantDto => ({
  ...participantOf(state), participantId: `cpu:${actor.instanceId}`, actorInstanceId: actor.instanceId, controllerKind: 'Cpu', ownerPlayerSlot: null, characterId: '', energy: 1, energyPerTurn: 1, drawPerTurn: 1,
  hand: [held(`${actor.instanceId}-1`, 'universal_common_jab')], drawPile: [], discardPile: [], comboCount: 0, maxComboThisTurn: 0, comboGauge: 0, skillRestrictions: null,
})
/** 直下の手札などを、席にも写す。敵の席は、枚数だけ。 */
const seated = (state: BattleStateDto): BattleStateDto => ({
  ...state, participants: [participantOf(state), ...state.allies.slice(1).map(actor => helperOf(state, actor))],
  enemyParticipants: state.enemies.map(enemy => ({
    participantId: `enemy:${enemy.instanceId}`, actorInstanceId: enemy.instanceId, energy: 1, handCount: 1, drawPileCount: 4, discardPileCount: 1, exhaustPileCount: 0, energyPerTurn: 1, drawPerTurn: 1,
  })),
})
const NO_RECORD: BattleReplayDto = {
  fromSequenceExclusive: 0, latestSequence: 0, returnedThroughSequence: 0, turn: null, participantId: null, actorInstanceId: null, feedState: 'live', isReady: false, isComplete: false, participantFeeds: [], entries: [],
}

export function openingState(scene: Exclude<RuinsScene, 'map'>): BattleStateDto {
  const { allies, enemies, field, turn = 1 } = SETUPS[scene]()
  return seated({
    turn, phase: 'PlayerInput', outcome: 'Pending', allies, enemies, targetAllyIndex: 0, targetEnemyIndex: 0, energy: 3, energyPerTurn: 3, drawPile: pile(), hand: hand(), discardPile: [],
    exhaustPile: [], summonHeld: [], powerCards: [], comboCount: 0, maxComboThisTurn: 0, comboGauge: 1, usedCharacterSkillIdsThisTurn: [], skillRestrictions: { ultimate: '位相が無い', tactical: 'あと1ターン' }, lastPlayedOrigCost: null, nextCardComboFreePass: false, ownedRelicIds: [], backpack: { width: 3, height: 3, items: [] },
    encounterId: `enc_city_${scene}`, pendingCardPlay: null, actionRevision: 1, fieldId: field ?? null,
    fieldDescription: field === 'thunderstorm' ? 'ターン開始時、全員に帯電1。ターン終了時、帯電の数だけ落雷を受ける（帯電は減らない）。'
      : field === 'searchlight' ? 'ターン開始時、現在HPが最も多い側の全員に標的1。' : null,
    backgroundId: enemies.some(enemy => enemy.definitionId >= 'kyoshoku_c20') ? 'kyoshoku-boss' : 'kyoshoku-street',
    chargeEvents: [],
  })
}

// ------------------------------------------------------------ 旅（地図と、今のマス）

/** 地図 1 枚（本物の層と同じ 15 段 + ボス。背景の上で、印と道が読めるかを確かめる）。1 行 = 1 段、字の位置 = 列。 */
const CITY_ROWS = ['e.e.e', '.eu.v', 'e.e.r', 'u.*.e', '.lm.e', 'eu.l.', '.r.eu', 't.t.t', 'e.ul.', '.e.ve', 'l.r.u', '.ue.l', 'e.m.e', '.le.u', 'r.r.r']
const CITY_KIND: Readonly<Record<string, TileKind>> = { e: 'Enemy', l: 'Elite', r: 'Rest', m: 'Merchant', t: 'Treasure', v: 'Event', u: 'Unknown' }
/** 今いるマス（* の所）と、そこまで真ん中の列を歩いて来た道。 */
function cityMap(here: TileKind) {
  const spots = [{ row: 0, column: 2, kind: 'Start' as TileKind }]
  CITY_ROWS.forEach((line, index) => [...line].forEach((mark, column) => { if (mark !== '.') spots.push({ row: index + 1, column, kind: mark === '*' ? here : CITY_KIND[mark] }) }))
  spots.push({ row: CITY_ROWS.length + 1, column: 2, kind: 'Boss' })
  const ends = (row: number) => row === 0 || row > CITY_ROWS.length
  const nodes = spots.map((spot, index): MapNodeDto => {
    return {
      ...spot, id: index + 1,
      outgoingNodeIds: spots.flatMap((next, at) => next.row === spot.row + 1 && (ends(spot.row) || ends(next.row) || Math.abs(next.column - spot.column) <= 1) ? [at + 1] : []),
    }
  })
  const walked = nodes.filter(node => node.column === 2 && node.row <= CITY_ROWS.findIndex(line => line.includes('*')) + 1).map(node => node.id)
  return { nodes, walked, bossNodeId: nodes.length }
}

export function ruinsSnapshot(scene: RuinsScene): RunSnapshotDto {
  const setup = scene === 'map' ? null : SETUPS[scene]()
  const { nodes, walked, bossNodeId } = cityMap(setup?.kind ?? 'Rest')
  return {
    run: {
      schemaVersion: 10, currentAct: 2, firstAct: { id: 'legacy', name: '森' }, currentNodeId: walked.at(-1), visitedNodeIds: walked, unknownResolutions: {},
      characterId: HERO, currentHp: 58, maxHp: 80, gold: 240, deck: [...hand(), ...pile()].map(card => ({ id: card.cardDefinitionId, upgraded: false })), backpack: { width: 3, height: 3, items: [] },
      activeBattle: setup && {
        encounterId: `enc_city_${scene}`, outcome: 'Pending',
        enemies: setup.enemies.map(enemy => ({ enemyDefinitionId: enemy.definitionId, name: enemy.definitionId, imageId: enemy.definitionId, currentHp: enemy.currentHp, maxHp: enemy.maxHp, currentMoveId: '' })),
      },
      activeReward: null, activeMerchant: null, activeEvent: null, activeRestPending: false, activeRestCompleted: true, relics: [], playSeconds: 0, progress: 'InProgress',
      savedAtUtc: '2026-12-31T00:00:00Z', activeActStartRelicChoice: null,
    },
    map: { patternId: KYOSHOKU_PATTERN, layerName: '虚飾の廃都', startNodeId: 1, bossNodeId, nodes },
  } as unknown as RunSnapshotDto
}

// ------------------------------------------------------------ 作り物のサーバー

type Answer = { status: number; body?: unknown }
const copy = (state: BattleStateDto): BattleStateDto => structuredClone(state)
const sourceOf = (kind: string, definitionId: string, actorInstanceId: string | null, instanceId: string | null = null): CombatSourceDto => ({
  kind, definitionId, actorInstanceId, instanceId, ownerSlot: null, ownerInstanceId: actorInstanceId, moveId: null, effectIndex: 0, scope: null,
})

/**
 * 札を使う・READY を押す・相手を選ぶ、だけができる。ほかは 404。決まりは、見え方を確かめるのに足りる分だけ。
 * fresh = 戦闘の始まり（「敵が現れた」→ 場の札）から見せる。ふだんは、続きの戦闘として開く。
 */
export class RuinsServer {
  private state: BattleStateDto | null
  private steps: BattleEventStepDto[] = []
  private fresh: boolean

  constructor(scene: RuinsScene, fresh = false) {
    this.state = scene === 'map' ? null : openingState(scene)
    this.fresh = fresh
  }

  /** path は /api/v1 の後ろ（? より前）。null は「この作り物では答えない」= 本物のサーバーへ。 */
  answer(method: string, path: string, body: Record<string, unknown> = {}): Answer | null {
    if (path.startsWith('/catalog/')) return null
    if (!path.startsWith('/runs/current/battle') || !this.state) return { status: 404 }
    const command = path.slice('/runs/current/battle'.length)
    if (this.fresh) {
      if (command !== '/start') return { status: 404 }
      this.fresh = false
      return { status: 200, body: this.start(this.state) }
    }
    if (method === 'GET') return command === '' ? { status: 200, body: this.state } : command === '/replay' ? { status: 200, body: NO_RECORD } : { status: 404 }
    if (command === '/set-target') return { status: 200, body: this.aim(body) }
    if (command === '/play-card') return { status: 200, body: this.act(state => this.play(state, String(body.cardInstanceId))) }
    if (command === '/set-ready') return { status: 200, body: this.act(state => this.resolve(state)) }
    return { status: 404 }
  }

  /** 戦闘の始まり: 場の効果（帯電・標的）は、本物と同じく、始まりの状態にもう入っていて、出来事にも載る。 */
  private start(state: BattleStateDto): BattleActionResponseDto {
    this.steps = []
    const all = [...state.enemies, ...state.allies]
    if (state.fieldId === 'thunderstorm') {
      for (const target of all) this.say(state, 'ChargeGained', { targetInstanceId: target.instanceId, amount: 1, source: sourceOf('Field', 'thunderstorm', null) })
    }
    for (const target of all.filter(actor => state.fieldId === 'searchlight' && actor.statuses.marked)) {
      this.say(state, 'ApplyStatus', { targetInstanceId: target.instanceId, amount: 1, note: 'marked', source: sourceOf('Field', 'searchlight', null) })
    }
    return { state, steps: this.steps, initialState: state }
  }

  private aim(body: Record<string, unknown>): BattleStateDto {
    const state = copy(this.state!)
    if (body.side === 'Enemy') state.targetEnemyIndex = Number(body.slotIndex)
    if (body.side === 'Ally') state.targetAllyIndex = Number(body.slotIndex)
    return this.state = seated({ ...state, actionRevision: (state.actionRevision ?? 0) + 1 })
  }

  private act(run: (state: BattleStateDto) => void): BattleActionResponseDto {
    const state = copy(this.state!)
    this.steps = []
    run(state)
    this.state = seated({ ...state, actionRevision: (state.actionRevision ?? 0) + 1 })
    return { state: this.state, steps: this.steps }
  }

  private say(state: BattleStateDto, kind: BattleEventDto['kind'], over: Partial<BattleEventDto> = {}) {
    this.steps.push({
      event: { kind, order: this.steps.length, casterInstanceId: null, targetInstanceId: null, amount: null, cardId: null, note: null, blockedAmount: null, hitIndex: null, ...over },
      snapshotAfter: copy(state),
    })
  }

  private charge(state: BattleStateDto, target: CombatActorDto, source: CombatSourceDto, note: string | null = null) {
    target.charge = (target.charge ?? 0) + 1
    this.say(state, 'ChargeGained', { casterInstanceId: source.actorInstanceId, targetInstanceId: target.instanceId, amount: 1, cardId: source.kind === 'CardEffect' ? source.definitionId : null, note, source })
  }

  /** 払えたら true。 */
  private spend(state: BattleStateDto, owner: CombatActorDto, need: number, source: CombatSourceDto): boolean {
    const paid = (owner.charge ?? 0) >= need
    if (paid) owner.charge = (owner.charge ?? 0) - need
    this.say(state, 'ChargeSpent', { casterInstanceId: owner.instanceId, targetInstanceId: owner.instanceId, amount: paid ? need : 0, note: paid ? null : `short:${need - (owner.charge ?? 0)}`, source })
    return paid
  }

  private hurt(state: BattleStateDto, target: CombatActorDto, amount: number, over: Partial<BattleEventDto>) {
    const blocked = Math.min(target.blockDisplay, amount)
    const loss = Math.min(target.currentHp, amount - blocked)
    target.blockDisplay -= blocked
    target.blockRawSum = target.blockDisplay
    target.currentHp -= loss
    this.say(state, 'DealDamage', { targetInstanceId: target.instanceId, amount: loss, actualHpLoss: loss, blockedAmount: blocked, ...over })
    if (target.currentHp <= 0) this.say(state, 'ActorDeath', { targetInstanceId: target.instanceId })
  }

  private strike(state: BattleStateDto, caster: CombatActorDto, target: CombatActorDto, amount: number) {
    const shared = { casterInstanceId: caster.instanceId, targetInstanceId: target.instanceId, hitIndex: 0 }
    this.say(state, 'AttackFire', { ...shared, amount })
    this.hurt(state, target, amount, { ...shared, damageType: 'Attack' })
    // 標的は、アタックを受けると無くなる（本物では、受けた後にまとめて外れる）。
    const { marked, ...rest } = target.statuses
    if (marked) target.statuses = rest
  }

  /** アタックは、本物と同じく予約だけして、ターンの終わりに当てる。 */
  private play(state: BattleStateDto, id: string) {
    const at = state.hand.findIndex(card => card.instanceId === id)
    const card = state.hand[at]
    if (!card) return
    const me = state.allies[0]
    const def = card.cardDefinitionId
    const source = sourceOf('CardEffect', def, me.instanceId, id)
    state.hand.splice(at, 1)
    state.discardPile.push(card)
    state.energy -= card.currentCost ?? 0
    state.comboCount += 1
    state.maxComboThisTurn = Math.max(state.maxComboThisTurn, state.comboCount)
    this.say(state, 'PlayCard', { casterInstanceId: me.instanceId, cardId: def, comboCountAfter: state.comboCount, source })
    const add = (amount: number) => { me.attackSingleDisplay += amount; me.intent = blow(me.attackSingleDisplay) }
    if (def === 'universal_common_jab') add(7)
    if (def === 'universal_common_heavy_strike') {
      add(5)
      if (this.spend(state, me, 2, source)) add(8)
      if (this.spend(state, me, 6, source)) add(12)
    }
    if (def === 'universal_common_brace' || def === 'universal_common_polish') {
      const amount = def === 'universal_common_brace' ? 8 : 3
      me.blockDisplay += amount
      me.blockRawSum = me.blockDisplay
      this.say(state, 'GainBlock', { casterInstanceId: me.instanceId, targetInstanceId: me.instanceId, amount, source })
    }
  }

  /** 札を引く。蓄電のある札は、引いた時に、書いてある数だけ 1 つずつ帯電を増やす。 */
  private draw(state: BattleStateDto, count: number) {
    const me = state.allies[0]
    const drawn: BattleCardInstanceDto[] = []
    for (let i = 0; i < count; i += 1) {
      if (state.drawPile.length === 0) state.drawPile = state.discardPile.splice(0)
      const card = state.drawPile.shift()
      if (!card) break
      state.hand.push(card)
      drawn.push(card)
    }
    this.say(state, 'Draw', { casterInstanceId: me.instanceId, targetInstanceId: me.instanceId, amount: drawn.length })
    if (typeof me.charge !== 'number') return
    for (const card of drawn) {
      const source = sourceOf('CardEffect', card.cardDefinitionId, me.instanceId, card.instanceId)
      if (card.cardDefinitionId === 'universal_common_jab') this.charge(state, me, source)
      if (card.cardDefinitionId === 'universal_common_polish') for (let n = 0; n < 2; n += 1) this.charge(state, me, source)
      if (card.adjustedDescription === ENGRAVED) this.charge(state, me, source, 'engraved')
    }
  }

  private mark(state: BattleStateDto) {
    const side = state.turn % 2 === 1 ? state.enemies : state.allies
    const alive = side.filter(actor => actor.currentHp > 0)
    const most = Math.max(...alive.map(actor => actor.currentHp))
    for (const target of alive.filter(actor => actor.currentHp === most)) {
      target.statuses = { ...target.statuses, marked: (target.statuses.marked ?? 0) + 1 }
      this.say(state, 'ApplyStatus', { targetInstanceId: target.instanceId, amount: 1, note: 'marked', source: sourceOf('Field', 'searchlight', null) })
    }
  }

  private resolve(state: BattleStateDto) {
    const me = state.allies[0]
    const alive = (actors: CombatActorDto[]) => actors.filter(actor => actor.currentHp > 0)
    this.say(state, 'ResolutionStarted', { note: `turn=${state.turn}` })
    const aimed = state.enemies.find(actor => actor.slotIndex === state.targetEnemyIndex && actor.currentHp > 0) ?? alive(state.enemies)[0]
    if (aimed && me.attackSingleDisplay > 0) this.strike(state, me, aimed, me.attackSingleDisplay)
    me.attackSingleDisplay = 0
    me.intent = null
    for (const enemy of alive(state.enemies)) {
      const plan = enemy.intent
      if (!plan) continue
      if (plan.dischargeAmount) this.spend(state, enemy, plan.dischargeAmount, sourceOf('CardEffect', 'ruins_arc_fang', enemy.instanceId))
      if (plan.engravedCards) this.say(state, 'ChargeEngraved', { casterInstanceId: enemy.instanceId, targetInstanceId: enemy.instanceId, amount: plan.engravedCards, note: 'drawPile' })
      const power = (plan.attackSingle ?? 0) + (plan.attackAll ?? 0) + (plan.attackRandom ?? 0)
      if (power > 0 && me.currentHp > 0) this.strike(state, enemy, me, power)
    }
    if (state.fieldId === 'thunderstorm') {
      // 敵 → 味方。敵が全滅したら、味方には落ちない。
      for (const side of [state.enemies, state.allies]) {
        if (side === state.allies && alive(state.enemies).length === 0) break
        for (const target of alive(side)) if ((target.charge ?? 0) > 0) this.hurt(state, target, target.charge ?? 0, { damageType: 'Environment', note: 'lightning', source: sourceOf('Status', 'lightning', null) })
      }
    }
    this.say(state, 'EndTurn')
    if (me.currentHp <= 0) me.currentHp = 1
    state.turn += 1
    state.energy = state.energyPerTurn
    state.comboCount = 0
    state.maxComboThisTurn = 0
    state.discardPile.push(...state.hand.splice(0))
    for (const actor of [...state.allies, ...state.enemies]) { actor.blockDisplay = 0; actor.blockRawSum = 0 }
    this.say(state, 'TurnStart')
    if (state.fieldId === 'thunderstorm') for (const actor of [...alive(state.enemies), ...alive(state.allies)]) this.charge(state, actor, sourceOf('Field', 'thunderstorm', null))
    if (state.fieldId === 'searchlight') this.mark(state)
    this.draw(state, 5)
  }
}
