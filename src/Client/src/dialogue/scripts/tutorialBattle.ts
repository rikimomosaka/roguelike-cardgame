/**
 * バトルのチュートリアルの台本（docs/proposed-tutorial-script.md §6 の表をデータにしたもの、2026-12-01）。
 * 行ごとに 注目する部品（focus）・表情・台詞・帯（操作待ちの案内）を持つ。言い回しの調整はこのファイルで行う。
 * 注目の部品と待つ操作の結び付けはチュートリアルの戦闘（手順 3）で行う。
 */
import type { TSUKASA_EXPRESSIONS } from '../../presentation/assets'
import type { DialogueActor, DialogueScene } from '../types'

export const TSUKASA: DialogueActor = { id: 'tsukasa', name: '歌言つかさ', expression: 'normal' }

export type TutorialRow = {
  id: string
  /** 注目する画面の部品（台本の表の「注目」）。null は注目なし。 */
  focus: string | null
  expression: keyof typeof TSUKASA_EXPRESSIONS
  text: string
  /** 操作待ちの帯。null はクリックで次へ進む行。 */
  band: string | null
  /** 大きな文字で叫ぶ（元気な登場など）。 */
  shout?: boolean
  /** 連続操作中は帯と光だけで案内し、台詞は見直すときだけ出す。 */
  reviewOnly?: boolean
}

export const TUTORIAL_BATTLE_ROWS: readonly TutorialRow[] = [
  { id: "0-1", focus: null, expression: "sparkle", text: "つかさだよ～！", band: null, shout: true },
  { id: "0-2", focus: null, expression: "wink", text: "The Karmic Summonerの世界へようこそ！\n「かるさも」案内人の歌言つかさです！", band: null },
  { id: "0-3", focus: null, expression: "smile", text: "クリア条件はボスを倒して戻ってくること！\n報酬やイベントでデッキを育てながら進もう！", band: null },
  { id: "0-4", focus: null, expression: "beam", text: "さぁ、いよいよバトルスタート！\n強敵、ホブゴブリンと勝負だよ～！", band: null },
  { id: "1-1", focus: "敵の行動予告", expression: "normal", text: "敵の頭上に注目！このターンの行動予告だよ。\n剣はアタック、盾はブロックの予定値！今回は６アタック＆３ブロックだね！", band: null },
  { id: "1-2a", focus: "敵", expression: "normal", text: "わたしにも敵にも、HP、手札、エナジー、攻撃力、守備力があるよ。\nキャラクターにカーソルを合わせると、能力値や手札の枚数を確認できるの。", band: null },
  { id: "1-2b", focus: "敵の行動ボタン", expression: "talk", text: "敵の頭上の「行動」から「再生」を押してみて。\n今のターンの予定をカードごとに見られるよ。右上の「×」で戻ろう。", band: null },
  { id: "1-3", focus: "自分の HP", expression: "serious", text: "これがわたしのHP。０になったらゲームオーバー！\n戦闘が終わっても、基本的にHPは回復しないよ。", band: null },
  { id: "1-4", focus: "エナジー", expression: "proud", text: "左下のエナジーは、カード左上の使用コストの分だけ減るよ。\nわたしはターンの最初に３まで戻るの。", band: null },
  { id: "1-4a", focus: "レリック", expression: "talk", text: "上にあるのが、持っているだけで効果を発揮するレリック！\n「賢者のレンズ」は、戦闘後のカード報酬の候補を１枚増やしてくれるよ。", band: null },
  { id: "1-5", focus: "手札の小突き", expression: "sparkle", text: "まずはカードを使ってみよう！ 「小突き」はコスト 0 だから、エナジーは減らないよ。", band: "「小突き」を使ってみよう" },
  { id: "1-6", focus: "自分の上の予約表示", expression: "surprise", text: "……あれ、まだ当たってない？\nなーんて！", band: null },
  { id: "1-6b", focus: "自分の上の予約表示", expression: "proud", text: "実はアタックはここに予約されて、ターンの最後にまとめて当たるんだ！", band: null },
  { id: "1-7", focus: "コンボの表示", expression: "talk", text: "元のコストが１ずつ大きくなるようにカードを使うと、コンボがつながるよ。\nコンボつながるカードは枠が光るからチェックだよ！", band: null },
  { id: "1-8", focus: "手札の攻撃の基本", expression: "serious", text: "使った「小突き」はコスト０。次はコスト１の「攻撃の基本」！\nステータスが反映されるカードもあるよ。わたしは攻撃力５だから今回は５アタック！", band: "「攻撃の基本」でコンボをつなげよう" },
  { id: "1-9", focus: "エナジー", expression: "proud", text: "みてみて！エナジーが減ってない！ コンボがつながると、コストが 1 軽くなるんだ～。", band: null },
  { id: "1-10", focus: "手札の重い一撃", expression: "sparkle", text: "0、1 と来たから、次は 2！ 「重い一撃」で 3 コンボだよ。", band: "「重い一撃」で 3 コンボ！" },
  { id: "1-11", focus: "ゲージ", expression: "proud", text: "３コンボ！ 下のゲージを見てみて。\nターン中の最大コンボが伸びるたびに、ゲージがたまるの。使い道はあとでね！", band: null },
  { id: "1-12", focus: "敵の行動予告", expression: "thinking", text: "うーん、このままだと 6 ダメージ受けちゃう……。そんなときは「ブロック」！", band: null },
  { id: "1-13", focus: "手札の防御の基本（1 枚目）", expression: "talk", text: "「防御の基本」は使う人の守備力の分だけブロックを得るよ。\nわたしは守備力４だから４ブロック。受けるダメージを４減らせるね！", band: "「防御の基本」でブロックしよう" },
  { id: "1-14", focus: "手札の防御の基本（2 枚目）", expression: "normal", text: "コンボは途切れちゃうけど、守りも大事だからね。もう 1 枚使えば 8 ブロックで、6 ダメージを全部防げるね。", band: "もう 1 枚「防御の基本」を使おう" },
  { id: "1-15", focus: "READY ボタン", expression: "smile", text: "エナジーを使い切ったね。最後に右下の「READY」でターンを終わらせよう。", band: "「READY」でターンを終えよう" },
  { id: "1-17", focus: "自分の HP", expression: "wink", text: "やった！ 予約したアタックが決まって、こっちはダメージなし！\n余ったブロックは次のターンに持ち越せないよ。", band: null },
  { id: "1-17b", focus: "ゲージ", expression: "sparkle", text: "もし今の６ダメージを、ぴったり６ブロックで防いだら……？\nジャストガードで、ゲージが１増えるよ！", band: null },
  { id: "1-18", focus: "敵のブロック", expression: "serious", text: "敵のブロックは敵が次に行動するまで残るよ。\n先にブロックを削らないと、HPを削れないよ！", band: null },
  { id: "2-1", focus: "ゲージ", expression: "talk", text: "ターン開始！わたしの特性「声援」で、ターンの最初にゲージが 1 増えるんだ。これでゲージは 5！", band: null },
  { id: "2-2", focus: "敵の行動予告", expression: "panic", text: "敵の行動は、アタック14と6で合計20！？\nこれはピンチ！気合いの入れどころだよっ！", band: null },
  { id: "2-3", focus: "戦技ボタン", expression: "wink", text: "まずはゲージを使って、戦技「エール」を発動しよう！\nカードを１枚引けて、バフの攻勢も付くよ！", band: "「戦技」を使ってみよう" },
  { id: "2-4", focus: "自分の攻勢", expression: "proud", text: "攻勢があると、アタック 1 回ごとのダメージが増えるよ。カードも 1 枚増えたね。", band: null },
  { id: "2-5", focus: "手札の牽制", expression: "normal", text: "まずは「牽制」。相手に「萎縮」をつけると、相手のアタックが弱くなるの。", band: "「牽制」で相手を萎縮させよう" },
  { id: "2-6", focus: "敵の行動予告", expression: "sparkle", text: "見て！予告の数字が減った！  20 だったのが 14 になったよ！", band: null },
  { id: "2-7", focus: "手札の突破口", expression: "smile", text: "1 の次は 2、「突破口」！これは相手に「手薄」をつけるよ。", band: "「突破口」でコンボをつなげよう" },
  { id: "2-8", focus: "敵の状態", expression: "talk", text: "手薄がついた相手は、アタックで受けるダメージが 1.5 倍。\n予約したアタックは全部ターンの終わりに当たるから、今まで予約した分も強くなるんだよ。", band: null },
  { id: "2-10a", focus: "手札の即応", expression: "thinking", text: "コンボするなら次はコスト３……でも、手札にないね。", band: null },
  { id: "2-10", focus: "手札の即応", expression: "proud", text: "そんなときは「ワイルド」！\n元のコストに関係なく、前後のカードとコンボをつなげられるよ。\n「即応」はコスト０のワイルドカードで、ブロックも得られるの！", band: "「即応」でコンボをつなげよう" },
  { id: "2-11", focus: "手札の攻撃の基本", expression: "proud", text: "だから次の「攻撃の基本」もコンボがつながって、コストも 1 軽くなるよ。", band: "「攻撃の基本」で 4 コンボ！" },
  { id: "2-13", focus: "手札の防御の基本", expression: "sparkle", text: "すごい、４コンボ！ 残りのエナジーで守りを固めよう。", band: "「防御の基本」でブロックしよう" },
  { id: "2-14", focus: "手札の身構え", expression: "normal", text: "「身構え」はコスト 0 のブロック。「即応」の分も合わせて、これで 9 ブロック。", band: "「身構え」でブロックを重ねよう" },
  { id: "2-16", focus: "READY ボタン", expression: "pout", text: "14ダメージに対して９ブロック。今回は５ダメージ受けちゃうかぁ。\nしょうがない、準備ができたら「READY」！", band: "「READY」でターンを終えよう" },
  { id: "2-18", focus: "自分の HP", expression: "talk", text: "手薄の1.5倍、効いたね！", band: null },
  { id: "2-18b", focus: "自分の HP", expression: "sad", text: "……いたた、こっちもHPが５減ったよ。", band: null },
  { id: "3-0a", focus: "ポーション", expression: "normal", text: "左下、エナジーの上のバックパックを開こう！\n消耗品はその名の通り使い切りだから、ここぞという時にね！", band: null },
  { id: "3-0b", focus: "ポーション", expression: "talk", text: "この「ヘルスポーション」はHPを15回復できるよ。\nバッグにしまったら「使用」を選んで、わたしに使ってみて！", band: "「ヘルスポーション」をつかさに使おう" },
  { id: "3-2", focus: "奥義ボタン", expression: "beam", text: "ふぅ、元気いっぱい！ たまったゲージで奥義「アンコール」を使おう！\nそのあとは、元のコストが０、１、２の順にアタックカードをつないでみて。\n３コンボで「READY」！ 一気に決めよう！", band: "「奥義」を使おう" },
  { id: "3-4", focus: "手札の小突き", expression: "smile", text: "コスト０の「小突き」でコンボを始めよう！", band: "元のコスト０　「小突き」で始めよう", reviewOnly: true },
  { id: "3-5", focus: "手札の攻撃の基本", expression: "talk", text: "コスト０の次は１。「攻撃の基本」でつなごう！", band: "元のコスト１　「攻撃の基本」でつなごう", reviewOnly: true },
  { id: "3-6", focus: "手札の重い一撃", expression: "sparkle", text: "最後はコスト２の「重い一撃」で３コンボ！", band: "元のコスト２　「重い一撃」で３コンボ！", reviewOnly: true },
  { id: "3-7", focus: "READY ボタン", expression: "wink", text: "準備完了！ 「READY」で予約したアタックを決めよう！", band: "３コンボ達成！　「READY」で決めよう", reviewOnly: true },
  { id: "4-1", focus: null, expression: "beam", text: "やったー！ 大勝利！", band: null },
  { id: "4-2a", focus: null, expression: "sparkle", text: "さあ、戦闘後のお楽しみ！報酬を見てみよ～！\nゴールドや消耗品、カード報酬が獲得できるよ！\n運が良ければ倒した敵がサモンカードとしてドロップすることも！", band: null },
  { id: "4-4", focus: null, expression: "smile", text: "これで冒険の準備はばっちり！\nまた練習したくなったら、メインメニューの「チュートリアル」で呼んでね。", band: null },
  { id: "4-5", focus: null, expression: "wink", text: "それじゃあ、いってらっしゃい！", band: null },
]

export const TUTORIAL_SKIP_CONFIRM = 'チュートリアルを終えて、メインメニューに戻る？'

/** 台本の行（id の範囲）を、つかさが中央に立つ会話シーンにする。 */
export function tutorialScene(fromId: string, toId: string = fromId): DialogueScene {
  const from = TUTORIAL_BATTLE_ROWS.findIndex(row => row.id === fromId)
  const to = TUTORIAL_BATTLE_ROWS.findIndex(row => row.id === toId)
  if (from < 0 || to < from) throw new Error(`unknown tutorial rows ${fromId}..${toId}`)
  return {
    id: `tutorial-${fromId}-${toId}`,
    cast: { center: TSUKASA },
    skipConfirm: TUTORIAL_SKIP_CONFIRM,
    lines: TUTORIAL_BATTLE_ROWS.slice(from, to + 1)
      .map(row => ({ side: 'center' as const, expression: row.expression, text: row.text, shout: row.shout })),
  }
}

/** メインメニューで声をかける時のつかさ（まだ名乗っていないので、真っ黒の影で名前は「？？？」）。 */
export const TSUKASA_UNKNOWN: DialogueActor = { ...TSUKASA, name: '？？？', silhouette: true }

/** 初回ログイン時の確認（§6.6）。choice: 'start' = やる！、'later' = 大丈夫。 */
export const TUTORIAL_OFFER_SCENE: DialogueScene = {
  id: 'tutorial-offer',
  cast: { center: TSUKASA_UNKNOWN },
  lines: [
    {
      side: 'center',
      expression: 'normal',
      text: 'はじめましてかな？\nもしよかったらチュートリアル、やっていきませんか？',
      choices: [{ id: 'start', label: 'やる！' }, { id: 'later', label: '大丈夫' }],
    },
  ],
}

export const TUTORIAL_LATER_SCENE: DialogueScene = {
  id: 'tutorial-later',
  cast: { center: TSUKASA_UNKNOWN },
  lines: [{ side: 'center', expression: 'gentle', text: 'わかった！ メインメニューの「チュートリアル」からいつでも呼んでね。' }],
}

/** 帯で待つ操作（台本の帯がある行ごと）。label は反応の台詞の「○○」に入れる名前。 */
export type TutorialWait =
  | { kind: 'play-card'; cardId: string; label: string }
  | { kind: 'ready'; label: string }
  | { kind: 'tactical'; label: string }
  | { kind: 'ultimate'; label: string }
  | { kind: 'potion'; potionId: string; label: string }

const card = (cardId: string, label: string): TutorialWait => ({ kind: 'play-card', cardId, label })
const READY: TutorialWait = { kind: 'ready', label: 'READY' }

export const TUTORIAL_WAITS: Readonly<Record<string, TutorialWait>> = {
  '1-5': card('universal_common_jab', '小突き'),
  '1-8': card('universal_basic_attack', '攻撃の基本'),
  '1-10': card('universal_common_heavy_strike', '重い一撃'),
  '1-13': card('universal_basic_defense', '防御の基本'),
  '1-14': card('universal_basic_defense', '防御の基本'),
  '1-15': READY,
  '2-3': { kind: 'tactical', label: '戦技' },
  '2-5': card('universal_rare_deterrence', '牽制'),
  '2-7': card('universal_epic_breakthrough', '突破口'),
  '2-10': card('universal_common_immediate_response', '即応'),
  '2-11': card('universal_basic_attack', '攻撃の基本'),
  '2-13': card('universal_basic_defense', '防御の基本'),
  '2-14': card('universal_common_brace', '身構え'),
  '2-16': READY,
  '3-0b': { kind: 'potion', potionId: 'health_potion', label: 'ヘルスポーション' },
  '3-2': { kind: 'ultimate', label: '奥義' },
  '3-4': card('universal_common_jab', '小突き'),
  '3-5': card('universal_basic_attack', '攻撃の基本'),
  '3-6': card('universal_common_heavy_strike', '重い一撃'),
  '3-7': READY,
}

/** 同じ所で間違えた 2 回目以降の、怒る台詞（交互に使う）。 */
const ANGRY_REACTIONS: readonly ((label: string) => string)[] = [
  label => `もうっ、「${label}」だってば〜！`,
  label => `ちがうちがう〜！ 「${label}」を使ってってば！`,
]
/** 間違いがこの回数を超えたら（5 回目から）、大きな「こら～！！！」を混ぜる（2 種類の怒る台詞と合わせて 3 種類で回す）。 */
const SHOUT_FROM_TOTAL = 4
export const TUTORIAL_SHOUT = 'こら～！！！'
/** 後で使わせる戦技・奥義を、先に押した時の一言。 */
export const TUTORIAL_LATER_SKILL = 'それはまたあとでねっ！'

export type TutorialAttempt = 'card' | 'ready' | 'tactical' | 'ultimate' | 'potion' | 'discard-potion'

/** ポーションを捨てようとした時の台詞（注意 → 別の言い方の注意 →「こら～！！！」の順で回す）。 */
const DISCARD_POTION_REACTIONS: readonly TutorialReactionText[] = [
  { text: 'わわっ、捨てちゃだめ〜！ ポーションは大事な回復なんだよ。' },
  { text: 'もうっ、捨てないで〜！ 大事なのっ！' },
  { text: TUTORIAL_SHOUT, shout: true },
]
export type TutorialReactionText = { text: string; shout?: boolean }

const SKILL_NAMES: Record<'tactical' | 'ultimate', string> = { tactical: '戦技', ultimate: '奥義' }

/** その操作（戦技・奥義）を、今の行より後で使わせるか。 */
export function usedLaterInScript(currentRowId: string, kind: TutorialWait['kind']): boolean {
  const index = TUTORIAL_BATTLE_ROWS.findIndex(row => row.id === currentRowId)
  return TUTORIAL_BATTLE_ROWS.slice(index + 1).some(row => TUTORIAL_WAITS[row.id]?.kind === kind)
}

/**
 * 指示以外の操作への反応（§6.5）。帯の文を一時的にこの台詞に替える。
 * mistakesHere: この操作待ちでそれまでにカードを間違えた回数。mistakesTotal: チュートリアル全体でそれまでに間違えた回数。
 * skillLater: 押した戦技・奥義を、この後の台本で使わせるか（使わせないのに「後で使う」とは言わない）。
 */
export function tutorialReaction(
  wait: TutorialWait,
  attempted: TutorialAttempt,
  { mistakesHere, mistakesTotal, skillLater, discardAttempts = 0 }: {
    mistakesHere: number; mistakesTotal: number; skillLater: boolean
    /** それまでにポーションを捨てようとした回数（チュートリアル全体）。 */
    discardAttempts?: number
  },
): TutorialReactionText {
  if (attempted === 'discard-potion') return DISCARD_POTION_REACTIONS[discardAttempts % DISCARD_POTION_REACTIONS.length]
  const verb = wait.kind === 'ready' ? '押してね' : '使ってみて'
  if (mistakesTotal >= SHOUT_FROM_TOTAL) {
    const turn = (mistakesTotal - SHOUT_FROM_TOTAL) % 3
    if (turn === 0) return { text: TUTORIAL_SHOUT, shout: true }
    if (attempted === 'card') return { text: ANGRY_REACTIONS[turn - 1](wait.label) }
  }
  if (attempted === 'tactical' || attempted === 'ultimate') {
    return skillLater
      ? { text: TUTORIAL_LATER_SKILL }
      : { text: `今回は${SKILL_NAMES[attempted]}の出番はもう終わり！ 今は「${wait.label}」を${verb}。` }
  }
  if (attempted === 'ready') return { text: `まだ終わらないで〜！ 先に「${wait.label}」を使おう。` }
  if (attempted === 'potion') return { text: `ポーションはまだ取っておこう！ 今は「${wait.label}」を${verb}。` }
  if (wait.kind === 'potion') return { text: `その前に「${wait.label}」！ 左下のバックパックを開いてみて。` }
  if (mistakesHere > 0) return { text: ANGRY_REACTIONS[(mistakesHere - 1) % ANGRY_REACTIONS.length](wait.label) }
  return { text: `そのカードはまた今度！ 今は「${wait.label}」を${verb}。` }
}

/** 台本の流れ: 説明の行をまとめたシーンと、その後に待つ操作（最後の区切りは待たない）。 */
export type TutorialSegment = { rows: TutorialRow[]; wait: TutorialWait | null; band: string | null }

/** fromId〜toId の行を、帯のある行ごとに区切る（帯のある行はシーンの最後の行）。 */
export function tutorialSegments(fromId: string, toId: string): TutorialSegment[] {
  const from = TUTORIAL_BATTLE_ROWS.findIndex(row => row.id === fromId)
  const to = TUTORIAL_BATTLE_ROWS.findIndex(row => row.id === toId)
  if (from < 0 || to < from) throw new Error(`unknown tutorial rows ${fromId}..${toId}`)
  const segments: TutorialSegment[] = []
  let rows: TutorialRow[] = []
  for (const row of TUTORIAL_BATTLE_ROWS.slice(from, to + 1)) {
    rows.push(row)
    if (row.band) {
      const wait = TUTORIAL_WAITS[row.id]
      if (!wait) throw new Error(`tutorial row ${row.id} has a band but no wait`)
      segments.push({ rows, wait, band: row.band })
      rows = []
    }
  }
  if (rows.length > 0) segments.push({ rows, wait: null, band: null })
  return segments
}
