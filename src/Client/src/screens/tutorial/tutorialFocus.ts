/**
 * チュートリアルの注目表示: 台本の「注目」の名前から、戦闘画面の要素のセレクタを引く。
 */
/** 注目する部品（台本の「注目」）→ 戦闘画面の要素。 */
const CARD_IDS: Record<string, string> = {
  小突き: 'universal_common_jab',
  攻撃の基本: 'universal_basic_attack',
  重い一撃: 'universal_common_heavy_strike',
  防御の基本: 'universal_basic_defense',
  牽制: 'universal_rare_deterrence',
  突破口: 'universal_epic_breakthrough',
  即応: 'universal_common_immediate_response',
  身構え: 'universal_common_brace',
}
const FOCUS_SELECTORS: Record<string, string> = {
  // 敵の体と、頭の上の行動予告をまとめて囲む。
  敵: '.battle__side--enemy .battle__slot[data-occupied="1"], .battle__side--enemy .intents',
  レリック: '.topbar__relics .topbar__relic',
  敵の行動ボタン: '.battle__side--enemy .status-replay-button',
  敵の行動予告: '.battle__side--enemy .intents',
  '自分の HP': '.battle__side--player .status-hp',
  エナジー: '.energy',
  自分の上の予約表示: '.battle__side--player .intents',
  コンボの表示: '.battle__combo-current',
  ゲージ: '.combo-gauge',
  'READY ボタン': '.end-turn',
  '敵の HP': '.battle__side--enemy .status-hp',
  敵のブロック: '.battle__side--enemy .status-block',
  戦技ボタン: '.combo-skill-control--tactical',
  奥義ボタン: '.combo-skill-control--ultimate',
  自分の攻勢: '.battle__side--player .status-buffs',
  敵の状態: '.battle__side--enemy .status-buffs',
  // 持っているポーション（空の枠は囲まない）。
  ポーション: '.topbar__potions .potion-slot:not(.potion-slot--empty)',
}

export function focusSelector(focus: string | null): string | null {
  if (!focus) return null
  const name = focus.replace(/（.*?）/g, '').trim()
  if (name.startsWith('手札の')) {
    const cardId = CARD_IDS[name.slice('手札の'.length)]
    return cardId ? `.hand [data-card-def="${cardId}"]` : null
  }
  return FOCUS_SELECTORS[name] ?? null
}
