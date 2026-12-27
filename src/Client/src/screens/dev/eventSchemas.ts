// イベントの効果・条件の入力項目（データ管理画面のフォーム用）。
// サーバーの EventJsonLoader が読む形に合わせる。新しい効果・条件を Core に足したらここにも足す。
import type { DevContentEnums } from '../../api/devContent'
import type { DevContentSummary } from '../../api/devContent'

type References = Record<string, DevContentSummary[]>
type Value = unknown | ((refs: References) => unknown)

export type EventFieldSchema = {
  /** 種類を選んだ時に必ず入れる項目と既定値。 */
  required: Record<string, Value>
  /** 「項目を追加」から足せる項目と既定値。 */
  optional?: Record<string, Value>
}

const firstId = (kind: string) => (refs: References) => refs[kind]?.[0]?.id ?? ''

const CARD_FILTER = { cardType: 'Attack' }
const DECK_OPERATION: EventFieldSchema = {
  required: { mode: 'choose', count: 1 },
  optional: { filter: CARD_FILTER },
}

export const EVENT_EFFECT_SCHEMAS: Record<string, EventFieldSchema> = {
  gainGold: { required: { amount: 300 } },
  payGold: { required: { amount: 300 } },
  payGoldPercent: { required: { percent: 50 } },
  heal: { required: { amount: 10 } },
  healPercent: { required: { percent: 30 } },
  fullHeal: { required: {} },
  takeDamage: { required: { amount: 5 } },
  takeDamagePercent: { required: { percent: 10 } },
  gainMaxHp: { required: { amount: 5 } },
  loseMaxHp: { required: { amount: 5 } },
  modifyStat: { required: { stat: 'attack', amount: 1 } },
  gainRelic: {
    required: { mode: 'random' },
    optional: { rarity: 1, count: 3, relicId: firstId('relics'), relicIds: [] },
  },
  loseRelic: { required: { mode: 'random' }, optional: { relicId: firstId('relics') } },
  gainRelicRandom: { required: { rarity: 1 } },
  grantCardReward: { required: {}, optional: { pool: 'universal', rarity: 1, cardType: 'Attack', keyword: '' } },
  gainCard: { required: { cardId: firstId('cards') }, optional: { count: 1, upgraded: false } },
  gainLegendaryConsumable: { required: {} },
  removeCard: DECK_OPERATION,
  upgradeCard: DECK_OPERATION,
  duplicateCard: DECK_OPERATION,
  transformCard: DECK_OPERATION,
  // 刻印（2026-11-30〜）: keyword か effect のどちらか（effect を使うなら keyword を消す）。
  engraveCard: {
    required: { mode: 'choose', count: 1, keyword: 'bipolar' },
    optional: { effect: { action: 'draw', scope: 'self', amount: 1 }, filter: CARD_FILTER },
  },
  gainPotion: { required: { mode: 'random' }, optional: { count: 1, potionId: firstId('potions') } },
  losePotion: { required: { mode: 'random' } },
  upgradePotion: { required: { mode: 'random', count: 1 } },
  expandBackpack: { required: { amount: 1 } },
  nextBattle: {
    required: { battles: 1 },
    optional: {
      attack: 1, defense: 1, energy: 1, draw: 1,
      selfStatuses: { strength: 1 }, enemyStatuses: { weak: 1 }, enemyHpPercent: 90,
    },
  },
  chance: {
    required: {
      outcomes: [
        { weight: 1, effects: [{ type: 'gainGold', amount: 500 }], resultMessage: '' },
        { weight: 1, effects: [{ type: 'takeDamage', amount: 5 }], resultMessage: '' },
      ],
    },
  },
  continue: {
    required: {
      message: '',
      choices: [{ label: '先へ進む', effects: [], resultMessage: '' }],
    },
  },
  startBattle: { required: { encounterId: firstId('encounters') } },
  revealMap: { required: {} },
  setUnknownRooms: { required: { kind: 'Treasure' } },
}

export const EVENT_CONDITION_SCHEMAS: Record<string, EventFieldSchema> = {
  minGold: { required: { amount: 500 } },
  minHp: { required: { amount: 10 } },
  minMaxHp: { required: { amount: 60 } },
  hpPercentAtLeast: { required: { percent: 50 } },
  hpPercentAtMost: { required: { percent: 50 } },
  hasRelic: { required: { relicId: firstId('relics') } },
  lacksRelic: { required: { relicId: firstId('relics') } },
  minRelicCount: { required: { amount: 3 } },
  deckCount: { required: { min: 1 }, optional: { max: 5, filter: CARD_FILTER } },
  minDeckSize: { required: { amount: 15 } },
  character: { required: { characterIds: (refs: References) => [refs.characters?.[0]?.id ?? 'default'] } },
  characterClass: { required: { characterClass: 'Striker' } },
  act: { required: { min: 1, max: 3 } },
  hasPotion: { required: {}, optional: { potionId: firstId('potions') } },
  canExpandBackpack: { required: {} },
  all: { required: { conditions: [{ type: 'minGold', amount: 500 }] } },
  any: { required: { conditions: [{ type: 'minGold', amount: 500 }] } },
  not: { required: { condition: { type: 'minGold', amount: 500 } } },
}

/** カードの絞り込み（filter）に足せる項目。 */
export const EVENT_CARD_FILTER_FIELDS: Record<string, unknown> = {
  cardType: 'Attack', keyword: '', basic: true, cardId: '', rarity: 1, upgraded: false,
}

/** 効果ごとの「選び方」の候補。 */
export const EVENT_MODES_BY_TYPE: Record<string, string[]> = {
  gainRelic: ['random', 'choose', 'specific'],
  loseRelic: ['random', 'choose', 'specific', 'all'],
  removeCard: ['choose', 'random', 'all'],
  upgradeCard: ['choose', 'random', 'all'],
  duplicateCard: ['choose', 'random', 'all'],
  transformCard: ['choose', 'random', 'all'],
  engraveCard: ['choose', 'random', 'all'],
  gainPotion: ['random', 'specific'],
  losePotion: ['random', 'all'],
  upgradePotion: ['random', 'all'],
}

export const EVENT_STATS = ['attack', 'defense', 'energy', 'draw']
export const EVENT_CARD_POOLS = ['universal', 'class', 'any']
/** 「？」マスの中身にできる種類。 */
export const EVENT_ASSIGNABLE_ROOM_KINDS = ['Enemy', 'Elite', 'Merchant', 'Rest', 'Treasure', 'Event']

function resolve(value: Value, refs: References): unknown {
  const raw = typeof value === 'function' ? (value as (r: References) => unknown)(refs) : value
  return raw !== null && typeof raw === 'object' ? JSON.parse(JSON.stringify(raw)) : raw
}

/**
 * 種類を変えた時の新しい中身。新しい種類に必要な項目は今の値を引き継ぎ（型が合えば）、無ければ既定値。
 * 新しい種類で使わない項目は消す（古い項目が残って読み込みエラーになるのを防ぐ）。
 */
export function buildEventEntryForType(
  schemas: Record<string, EventFieldSchema>,
  current: Record<string, unknown>,
  type: string,
  refs: References,
): Record<string, unknown> {
  const schema = schemas[type]
  if (!schema) return { ...current, type }
  const next: Record<string, unknown> = { type }
  const allowed = new Set([...Object.keys(schema.required), ...Object.keys(schema.optional ?? {})])
  for (const [key, value] of Object.entries(schema.required)) {
    const fallback = resolve(value, refs)
    const existing = current[key]
    next[key] = existing !== undefined && typeof existing === typeof fallback
      && Array.isArray(existing) === Array.isArray(fallback)
      ? existing
      : fallback
  }
  for (const [key, value] of Object.entries(current)) {
    if (key === 'type' || key in next || !allowed.has(key)) continue
    next[key] = value
  }
  // 選び方は種類ごとに選べるものが違う。
  const modes = EVENT_MODES_BY_TYPE[type]
  if (modes && !modes.includes(String(next.mode))) next.mode = modes[0]
  return next
}

/** 「項目を追加」に出す、まだ無い任意項目。 */
export function optionalEventFields(
  schemas: Record<string, EventFieldSchema>,
  current: Record<string, unknown>,
  refs: References,
): Array<{ key: string; value: unknown }> {
  const schema = schemas[String(current.type)]
  if (!schema) return []
  return Object.entries({ ...schema.required, ...(schema.optional ?? {}) })
    .filter(([key]) => !(key in current))
    .map(([key, value]) => ({ key, value: resolve(value, refs) }))
}

export function labeledChoices(
  meta: DevContentEnums,
  category: string,
  values: string[],
): Array<{ value: string; label: string }> {
  return values.map(value => ({ value, label: meta.optionLabels[`${category}:${value}`] ?? value }))
}
