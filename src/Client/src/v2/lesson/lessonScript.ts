// src/Client/src/v2/lesson/lessonScript.ts
// チュートリアルの台詞。戦闘は v1 の台本（dialogue/scripts/tutorialBattle.ts）をそのまま読み、
// この画面と合わない所（ポーションの場所・コンボの印など）だけを言いかえる。地図と報酬の練習は、この画面用に書いた。
import {
  TUTORIAL_BATTLE_ROWS, tutorialSegments, type TutorialRow, type TutorialWait,
} from '../../dialogue/scripts/tutorialBattle'
import type { Line } from './tutor'

/** この画面には無い物の説明（行動の再生）は、省く。 */
const SKIPPED: ReadonlySet<string> = new Set(['1-2b'])

const REWORDED: Readonly<Record<string, string>> = {
  '1-7': '元のコストが１ずつ大きくなるようにカードを使うと、コンボがつながるよ。\nコンボがつながるカードは、上に金の宝石が付くからチェックだよ！',
  '1-11': '３コンボ！ 左下のゲージを見てみて。\nターン中の最大コンボが伸びるたびに、ゲージがたまるの。使い道はあとでね！',
  '3-0a': '左下のバックパックの隣に、持ち物のポーションが並んでいるよ。\n消耗品はその名の通り使い切りだから、ここぞという時にね！',
  '3-0b': 'この「ヘルスポーション」はHPを15回復できるよ。\n瓶を引っぱって、わたしの上で離してみて！ 押して選ぶのでも大丈夫。',
  '4-4': 'これで冒険の準備はばっちり！\nまた練習したくなったら、メニューの「チュートリアル」で呼んでね。',
}

/** カードの名前 → ID（「手札の小突き」のように、台本では名前で書いてある）。 */
const CARDS: Readonly<Record<string, string>> = {
  小突き: 'universal_common_jab', 攻撃の基本: 'universal_basic_attack', 重い一撃: 'universal_common_heavy_strike', 防御の基本: 'universal_basic_defense',
  牽制: 'universal_rare_deterrence', 突破口: 'universal_epic_breakthrough', 即応: 'universal_common_immediate_response', 身構え: 'universal_common_brace',
}

const ALLY = '.kv-actor[data-side="Ally"]'
const FOE = '.kv-actor[data-side="Enemy"]'

/** 台本の「注目」→ この画面の部品。high = 画面の下の方にある物（話す窓は、上に出す）。 */
const SPOTS: Readonly<Record<string, { at: string; high?: boolean }>> = {
  敵: { at: `${FOE} .kv-actor__hit, ${FOE} .kv-actor__over` },
  敵の行動予告: { at: `${FOE} .kv-actor__over` },
  敵のブロック: { at: `${FOE} .kv-actor__life, ${FOE} .kv-block`, high: true },
  敵の状態: { at: `${FOE} .kv-actor__buffs`, high: true },
  '自分の HP': { at: `${ALLY} .kv-actor__life`, high: true },
  自分の上の予約表示: { at: `${ALLY} .kv-actor__over` },
  自分の攻勢: { at: `${ALLY} .kv-actor__buffs`, high: true },
  エナジー: { at: '.kv-energy', high: true },
  ゲージ: { at: '.kv-gauge', high: true },
  コンボの表示: { at: '.kv-combo', high: true },
  レリック: { at: '.kv-head__relics .kv-relic' },
  戦技ボタン: { at: '.kv-skill[data-skill="tactical"]', high: true },
  奥義ボタン: { at: '.kv-skill[data-skill="ultimate"]', high: true },
  'READY ボタン': { at: '.kv-ready', high: true },
  // 相手を選んでいる間は、選ぶ相手の方。
  ポーション: { at: `${ALLY}[data-aim] .kv-actor__hit, .kv-vial[data-potion-id="health_potion"]`, high: true },
}

/** 台本の「注目」の名前から、囲む部品を引く。知らない名前は投げる（台本が変わった時に、テストで気づく）。 */
export function spotOf(focus: string | null): { at: string; high?: boolean } | null {
  if (!focus) return null
  const name = focus.replace(/（.*?）/g, '').trim()
  if (name.startsWith('手札の')) {
    const card = CARDS[name.slice('手札の'.length)]
    if (card) return { at: `.kv-hand__slot[data-card-id="${card}"] .kv-hand__card`, high: true }
  }
  const spot = SPOTS[name]
  if (!spot) throw new Error(`unknown tutorial focus: ${focus}`)
  return spot
}

/** 声のステップ ID は、台本の行の id（番号との対応は voiceLines.ts）。 */
const lineOf = (row: TutorialRow): Line => ({ face: row.expression, text: REWORDED[row.id] ?? row.text, shout: row.shout, voice: row.id, ...spotOf(row.focus) })

/** 台本の行（id の範囲）を、話す行にする。 */
export function linesOf(fromId: string, toId: string = fromId): Line[] {
  const at = (id: string) => TUTORIAL_BATTLE_ROWS.findIndex(row => row.id === id)
  if (at(fromId) < 0 || at(toId) < at(fromId)) throw new Error(`unknown tutorial rows ${fromId}..${toId}`)
  return TUTORIAL_BATTLE_ROWS.slice(at(fromId), at(toId) + 1).filter(row => !SKIPPED.has(row.id)).map(lineOf)
}

/** 戦闘の 1 区切り: 話してから、1 つの操作を待つ。 */
export type BattleStep = {
  /** 操作を待つ行の id。 */
  id: string
  /** 待つ前に話す行。畳みかける所（奥義の後）では、黙って案内だけを出す。 */
  lines: Line[]
  /** 「聞き直す」で話す行（黙っている所にも、説明はある）。 */
  told: Line[]
  wait: TutorialWait | null
  band: string
  at: string | null
}

export function battleSteps(): BattleStep[] {
  return tutorialSegments('1-1', '3-7').map(({ rows, wait, band }) => {
    const heard = rows.filter(row => !SKIPPED.has(row.id))
    const last = rows[rows.length - 1]
    return {
      id: last.id, lines: heard.filter(row => !row.reviewOnly).map(lineOf), told: heard.map(lineOf),
      wait, band: band ?? '', at: spotOf(last.focus)?.at ?? null,
    }
  })
}

// ---------------------------------------------------------------- 地図と報酬の練習

/** 話す行と、その後に待つ操作の案内。 */
export type Task = { lines: readonly Line[]; band: string; at: string }

export const HELLO = linesOf('0-1', '0-3')
/** 主人公選びは、この練習ではとばす（つかさが主人公になる）。 */
export const TODAY: Line = { face: 'talk', voice: 'today', text: '冒険の前には、まずキャラクターを選ぶよ。得意なことも戦い方も、みんなぜんぜん違うんだ～！\n今日はわたし、「歌言つかさ」が主人公！' }

const START = '.kv-node[data-state="here"]'
const LENS = '.kv-offering__row > li:nth-child(2) .kv-stand'
/** 話す間に囲む所: 絵と名前と効き目（下の小話は、話す窓の後ろになる）。 */
const LENS_SHOWN = ['air', 'name', 'desc'].map(part => `${LENS} .kv-stand__${part}`).join(', ')

export const MAP_TASKS = {
  depart: {
    lines: [
      { face: 'normal', voice: 'map-depart-1', text: 'これが地図、マップだよ！\n左から右へ進んで、いちばん右のボスを目指すの。どの道で行くか、計画しようね！' },
      { face: 'smile', voice: 'map-depart-2', text: 'マスには、いろんな種類があるよ。\n印にカーソルを合わせると、何が起こるか分かるの。指なら長押ししてね。', at: '.kv-map__legend', high: true },
      { face: 'talk', voice: 'map-depart-3', text: 'まずは出発点！ 光っているマスを押してみて。', at: START },
    ],
    band: '光っている出発点を押してみよう', at: START,
  },
  relic: {
    lines: [
      { face: 'gentle', voice: 'map-relic', text: '旅の始まりには、力を貸してくれる「レリック」を１つ選べるよ。\n今回は、真ん中の「賢者のレンズ」にしよう！', at: LENS_SHOWN },
    ],
    band: '「賢者のレンズ」を選んで「これを持っていく」を押そう',
    at: `.kv-offering:has(li:nth-child(2) .kv-stand[aria-pressed="true"]) .kv-offering__take, ${LENS}`,
  },
  move: {
    lines: [
      { face: 'talk', voice: 'map-move', text: '次は、好きな道を選んで先に進めるよ～！\nでも今回は、「強敵」のマスを押そう！' },
    ],
    band: '「強敵」のマスを押してみよう', at: '.kv-node[data-state="next"][data-kind="Elite"]',
  },
} as const satisfies Record<string, Task>

/** 違う所を押した時の一言。 */
export const NOT_NOW = {
  relic: '今回は、真ん中の「賢者のレンズ」がおすすめ！',
  road: 'その道も楽しそう！ でも今回は「強敵」のマスにしよう。',
  pack: '荷物の整理は、冒険が始まったら、ゆっくりやってみてね！',
  toPack: '持ち歩いて、好きな時に使うこともできるよ。\n今回は「デッキに加える」を押してみて！',
  leave: 'まだ受け取っていない物があるよ～！',
} as const
/** その一言の声（voiceLines.ts のステップ ID）。 */
export const NOT_NOW_VOICE: Readonly<Record<keyof typeof NOT_NOW, string>> = {
  relic: 'notnow-relic', road: 'notnow-road', pack: 'notnow-pack', toPack: 'notnow-topack', leave: 'notnow-leave',
}

export const SET_OUT = linesOf('0-4')
export const VICTORY = linesOf('4-1', '4-2a')
export const FAREWELL = linesOf('4-4', '4-5')

/** 報酬で受け取る物。どれから受け取ってもよいので、残っている物の説明から話す。 */
export type RewardTask = 'loot' | 'pack' | 'card' | 'summon' | 'answer'

export const REWARD_TASKS: Readonly<Record<RewardTask, Task>> = {
  loot: {
    lines: [
      { face: 'smile', voice: 'reward-loot-1', text: '運がいいことに、今回はサモンカードも落ちたね～！', high: true },
      { face: 'talk', voice: 'reward-loot-2', text: '左にあるのが、受け取る物。まずは「まとめて受け取る」を押してみて！\n練習で手に入れた物は、保存されないよ。', at: '.kv-reward__all', high: true },
    ],
    band: '「まとめて受け取る」を押してみよう', at: '.kv-reward__all, .kv-loot:not([data-claimed]):not([data-loot="summon"]) .kv-btn',
  },
  pack: {
    lines: [
      { face: 'smile', voice: 'reward-pack-1', text: '右はカードの報酬！ カードパックを押すと、開けられるよ。\n端から横になぞって、自分の手で破るのも楽しいんだ～！', at: '.kv-pack' },
      { face: 'talk', voice: 'reward-pack-2', text: '中のカードは、裏向きで出てくるの。押すか、なぞって、表にしてね。\n待ちきれない時は「まとめてめくる」！', at: '.kv-reward__take .kv-btn', high: true },
    ],
    band: 'カードパックを開けて、カードを全部表にしよう', at: '.kv-pack, .kv-reward__fan',
  },
  card: {
    lines: [
      { face: 'proud', voice: 'reward-card', text: '「賢者のレンズ」のおかげで、候補が４枚もあるよ！\n好きな１枚を選んで、「デッキに加える」を押そう。', at: '.kv-deal' },
    ],
    band: '好きなカードを選んで、デッキに加えよう', at: '.kv-reward__take .kv-btn--key:enabled, .kv-reward__fan',
  },
  summon: {
    lines: [
      { face: 'wink', voice: 'reward-summon', text: '最後はサモンカード！ 「めくる」を押すと、\n敵、レアリティ、コスト、追加効果の順に、中身が分かるよ。', at: '.kv-loot[data-loot="summon"]', high: true },
    ],
    band: 'サモンカードをめくってみよう', at: '.kv-loot[data-loot="summon"] .kv-btn',
  },
  // めくり終えた時。
  answer: {
    lines: [
      { face: 'smile', voice: 'reward-answer-1', text: '「手に入れる」か「見送る」のどちらかを選ぼう！\n手に入れたらデッキに入って、バトル中に味方として召喚できるようになるんだ～！', at: '.kv-summon__foot .kv-btn', high: true },
      { face: 'proud', voice: 'reward-answer-2', text: '注意点として、召喚したキャラクターの体力が０になると、カードは消えちゃうから気を付けてねっ。\nそれと、ゲームクリア時にデッキに入っていたサモンカードは、コレクションとして持ち帰れるんだよ～！' },
    ],
    band: '「手に入れる」か「見送る」を選ぼう', at: '.kv-summon__foot .kv-btn',
  },
}

export const PASSED: Line = { face: 'talk', voice: 'reward-passed', text: '見送っても、次のマスへ進むまでは、同じ中身をもう一度見られるよ。' }
export const REWARD_END: Line = { face: 'normal', voice: 'reward-end', text: '本番では、次のマスへ進む前に、忘れずに受け取ってね。' }
