/**
 * バトルのチュートリアルの台本（docs/proposed-tutorial-script.md §6 の表をデータにしたもの、2026-12-01）。
 * 行ごとに 注目する部品（focus）・表情・台詞・帯（操作待ちの案内）を持つ。言い回しの調整はこのファイルで行う。
 * 注目の部品と待つ操作の結び付けはチュートリアルの戦闘（手順 3）で行う。
 */
import type { DialogueActor, DialogueScene } from '../types'

export const TSUKASA: DialogueActor = { id: 'tsukasa', name: '歌言つかさ', expression: 'normal' }

export type TutorialRow = {
  id: string
  /** 注目する画面の部品（台本の表の「注目」）。null は注目なし。 */
  focus: string | null
  expression: string
  text: string
  /** 操作待ちの帯。null はクリックで次へ進む行。 */
  band: string | null
  /** 大きな文字で叫ぶ（元気な登場など）。 */
  shout?: boolean
}

export const TUTORIAL_BATTLE_ROWS: readonly TutorialRow[] = [
  { id: "0-1", focus: null, expression: "normal", text: "つかさだよ～！", band: null, shout: true },
  { id: "0-2", focus: null, expression: "normal", text: "はじめまして！案内人の歌言つかさです！", band: null },
  { id: "0-3", focus: null, expression: "smile", text: "目指すのは、最終層のボスを倒すこと！\nマップを進んで、戦闘の報酬でデッキを育てよう。\nまずは一緒に、冒険に出る準備をしようね！", band: null },
  { id: "0-4", focus: null, expression: "wink", text: "今回はわたしが戦ってみるから、あなたが操作してみてね～！\nじゃあ、始まるよ～！！", band: null },
  { id: "1-1", focus: "敵", expression: "gentle", text: "相手はホブゴブリンだね～！\n頭の上に出ているのが、このターンにしてくる行動だよ。", band: null },
  { id: "1-2", focus: "敵の行動予告", expression: "gentle", text: "剣のマークはアタック予定値で、盾のマークはブロック予定値だよ！\nつまり、このターン敵は６アタックと、３ブロックをしてくるみたいだね～。", band: null },
  { id: "1-2a", focus: "敵", expression: "normal", text: "わたしにも敵にも、HP、手札、エナジー、攻撃力、守備力があるよ。\nキャラクターにカーソルを合わせてみてね。手札の枚数も確認できるよ！", band: null },
  { id: "1-2b", focus: "敵の行動ボタン", expression: "gentle", text: "敵の「行動」を押して「再生」を選ぶと、今のターンの予定をカードごとに見られるよ。\n右上の「×」で閉じられるよ。操作の番に試してみてね！", band: null },
  { id: "1-3", focus: "自分の HP", expression: "normal", text: "こっちがわたし(プレイヤー)のHP。\n0になったらゲームオーバーだから気を付けてね。\n原則、戦闘が終わっても回復しないんだよ～。", band: null },
  { id: "1-4", focus: "エナジー", expression: "normal", text: "左下の数字がエナジー。\nカードを使うとカード左上の使用コストの分だけ減って、ターンの最初に 3 まで戻るよ。", band: null },
  { id: "1-4a", focus: "レリック", expression: "wink", text: "上にあるのが、持っているだけで効果を発揮するレリック！\n「賢者のレンズ」は、戦闘後のカード報酬の候補を１枚増やしてくれるよ。", band: null },
  { id: "1-5", focus: "手札の小突き", expression: "smile", text: "まずはカードを使ってみよう！ 「小突き」はコスト 0 だから、エナジーは減らないよ。", band: "「小突き」を使ってみよう" },
  { id: "1-6", focus: "自分の上の予約表示", expression: "surprise", text: "いけー！「小突き」！ ……あれ、まだ当たってない？\nなーんて、実はアタックは\n「予約されて、最後にまとめて実行される」の。", band: null },
  { id: "1-7", focus: "コンボの表示", expression: "gentle", text: "次はコンボ！ 前に使ったカードより元のコストが 1 大きいカードを使うと、コンボがつながるよ。", band: null },
  { id: "1-7a", focus: "手札の攻撃の基本", expression: "normal", text: "「攻撃の基本」のアタックは、使う人の攻撃力で決まるよ。\n今のわたしの攻撃力は５。だから、このカードで５アタックを予約できるの！", band: null },
  { id: "1-8", focus: "手札の攻撃の基本", expression: "normal", text: "さっき使った「小突き」はコスト 0、だから次はコスト 1 の「攻撃の基本」。光っているカードがコンボをつなげられるカードだよ。", band: "「攻撃の基本」でコンボをつなげよう" },
  { id: "1-9", focus: "エナジー", expression: "smile", text: "みてみて！エナジーが減ってない！ コンボがつながると、コストが 1 軽くなるんだ～。", band: null },
  { id: "1-10", focus: "手札の重い一撃", expression: "normal", text: "0、1 と来たから、次は 2！ 「重い一撃」で 3 コンボだよ。", band: "「重い一撃」で 3 コンボ！" },
  { id: "1-11", focus: "ゲージ", expression: "surprise", text: "3コンボ！下のゲージを見てみて！ターン中の最大コンボが伸びるたびに、ゲージがたまっていくの。\nできるだけコンボを続けた方がお得ってことだね！ゲージは後で使うから覚えておいてね。", band: null },
  { id: "1-12", focus: "敵の行動予告", expression: "trouble", text: "うーん、このままだと 6 ダメージ受けちゃう……。そんなときは「ブロック」！", band: null },
  { id: "1-12a", focus: "手札の防御の基本", expression: "gentle", text: "「防御の基本」で得るブロックは、使う人の守備力がもとになるよ。\nわたしは守備力４だから、今は１枚で４ブロックだね！", band: null },
  { id: "1-13", focus: "手札の防御の基本（1 枚目）", expression: "normal", text: "「防御の基本」でブロックを張ろう。ブロックの分だけ、受けるダメージを減らせるよ。", band: "「防御の基本」でブロックしよう" },
  { id: "1-14", focus: "手札の防御の基本（2 枚目）", expression: "gentle", text: "コンボは途切れちゃうけど、守りも大事だからね。もう 1 枚使えば 8 ブロックで、6 ダメージを全部防げるね。", band: "もう 1 枚「防御の基本」を使おう" },
  { id: "1-15", focus: "READY ボタン", expression: "normal", text: "エナジーを使い切ったね。最後に右下の「READY」でターンを終わらせよう。", band: "「READY」でターンを終えよう" },
  { id: "1-16", focus: "敵の HP", expression: "smile", text: "やった！予約したアタックがまとめて当たったね！", band: null },
  { id: "1-17", focus: "自分の HP", expression: "wink", text: "ふふん！相手の攻撃をブロックで防ぎ切ったね～！\n余ったブロックは次のターンに持ち越されないから、必要に応じて張りなおしてね！", band: null },
  { id: "1-18", focus: "敵のブロック", expression: "trouble", text: "相手もブロックを張ったね。相手のブロックは次に行動するまで残るから、こっちのアタックが先に削られちゃうよ。", band: null },
  { id: "2-1", focus: "ゲージ", expression: "normal", text: "ターン開始！わたしの特性「声援」で、ターンの最初にゲージが 1 増えるんだ。これでゲージは 5！", band: null },
  { id: "2-2", focus: "敵の行動予告", expression: "trouble", text: "でもむむむ…敵の行動予定を見て！\nアタックが14と6で、合計20ダメージも！ここが気合いの入れどころだよっ！", band: null },
  { id: "2-3", focus: "戦技ボタン", expression: "smile", text: "貯めたゲージの使い方を教えるよ！まずは「戦技」を発動してみよう！\nわたしの戦技「エール」は、カードを引いて、さらに攻勢がアップする効果だよ！\n早速つかってみよ～！！", band: "「戦技」を使ってみよう" },
  { id: "2-4", focus: "自分の攻勢", expression: "gentle", text: "攻勢があると、アタック 1 回ごとのダメージが増えるよ。カードも 1 枚増えたね。", band: null },
  { id: "2-5", focus: "手札の牽制", expression: "normal", text: "まずは「牽制」。相手に「萎縮」をつけると、相手のアタックが弱くなるの。", band: "「牽制」で相手を萎縮させよう" },
  { id: "2-6", focus: "敵の行動予告", expression: "smile", text: "見て！予告の数字が減った！ 合わせて 20 が 14 になったよ。", band: null },
  { id: "2-7", focus: "手札の突破口", expression: "normal", text: "次は 1 の次の 2、「突破口」。これは相手に「手薄」をつけるよ。", band: "「突破口」でコンボをつなげよう" },
  { id: "2-8", focus: "敵の状態", expression: "wink", text: "手薄がついた相手は、アタックで受けるダメージが 1.5 倍。\n予約したアタックは全部ターンの終わりに当たるから、今まで予約した分も強くなるんだよ。", band: null },
  { id: "2-9", focus: "手札の即応", expression: "trouble", text: "次はコスト 3 のカードがほしいけど……ないね……。", band: null },
  { id: "2-10", focus: "手札の即応", expression: "smile", text: "そんな時は「ワイルド」！\nワイルドのカードは、コストに関係なくコンボをつないで、ワイルドの次の 1 枚もつないでくれるの。\n「即応」はコスト 0 で、ちょっとだけブロックも張れるよ。", band: "「即応」でコンボをつなげよう" },
  { id: "2-11", focus: "手札の攻撃の基本", expression: "normal", text: "だから次の「攻撃の基本」もコンボがつながって、コストも 1 軽くなるよ。", band: "「攻撃の基本」で 4 コンボ！" },
  { id: "2-12", focus: "コンボの表示", expression: "surprise", text: "すごい！ 4 コンボ！ ゲージもたくさんたまったね！", band: null },
  { id: "2-13", focus: "手札の防御の基本", expression: "gentle", text: "残りのエナジーで守りを固めよう。", band: "「防御の基本」でブロックしよう" },
  { id: "2-14", focus: "手札の身構え", expression: "normal", text: "「身構え」はコスト 0 のブロック。「即応」の分も合わせて、これで 9 ブロック。", band: "「身構え」でブロックを重ねよう" },
  { id: "2-15", focus: "自分の HP", expression: "trouble", text: "14 ダメージに 9 ブロックだから、5 ダメージは受けちゃう。全部防げない時は、どこまで受けるかを考えるのも大事だよ。", band: null },
  { id: "2-16", focus: "READY ボタン", expression: "gentle", text: "準備ができたら READY！", band: "「READY」でターンを終えよう" },
  { id: "2-17", focus: "敵の HP", expression: "surprise", text: "すごいダメージ！ 手薄の 1.5 倍、効いてるね。", band: null },
  { id: "2-18", focus: "自分の HP", expression: "trouble", text: "いたた……でもこのくらいなら平気！", band: null },
  { id: "3-0a", focus: "ポーション", expression: "surprise", text: "あっ、そうだ！ ポーションを持ってたんだった。\n画面の上に並んでいるのがポーションだよ。エナジーを使わないで、自分のターンならいつでも使えるの。", band: null },
  { id: "3-0b", focus: "ポーション", expression: "smile", text: "「ヘルスポーション」は HP を 15 回復するよ。\nポーションを押して「使う」を選んだら、使う相手を押してね。さっきのダメージを治しちゃおう！", band: "「ヘルスポーション」をつかさに使おう" },
  { id: "3-0c", focus: "自分の HP", expression: "wink", text: "ふぅ、元気いっぱい！\nポーションは使うとなくなっちゃうから、ここぞという時に使ってね。", band: null },
  { id: "3-1", focus: "ゲージ", expression: "smile", text: "ゲージが 5 を超えたよ！ 「奥義」が使える！", band: null },
  { id: "3-2", focus: "奥義ボタン", expression: "wink", text: "わたしの奥義「アンコール」、いっくよー！", band: "「奥義」を使おう" },
  { id: "3-3", focus: "敵の HP", expression: "surprise", text: "あとちょっと！ 最初のターンと同じ、0→1→2 のコンボで決めよう。", band: null },
  { id: "3-4", focus: "手札の小突き", expression: "normal", text: "まずは小突き。", band: "「小突き」を使おう" },
  { id: "3-5", focus: "手札の攻撃の基本", expression: "normal", text: "次は攻撃の基本。", band: "「攻撃の基本」でつなげよう" },
  { id: "3-6", focus: "手札の重い一撃", expression: "smile", text: "最後に重い一撃！", band: "「重い一撃」で 3 コンボ！" },
  { id: "3-7", focus: "READY ボタン", expression: "wink", text: "READY でフィニッシュ！", band: "「READY」でフィニッシュ！" },
  { id: "4-1", focus: null, expression: "smile", text: "やったー！ 大勝利だよ！", band: null },
  { id: "4-2", focus: null, expression: "gentle", text: "敵の予告を見て、コンボを繋げて、攻めと守りを両立。これが戦いの基本だよ。", band: null },
  { id: "4-2a", focus: null, expression: "smile", text: "さあ、戦闘後のお楽しみ！ 報酬を見てみよう。\n倒した敵が味方になってくれる、サモンカードが落ちることもあるんだよ！", band: null },
  { id: "4-3", focus: null, expression: "wink", text: "本番ではキャラクターごとに得意なことが違うから、いろいろ試してみてね。", band: null },
  { id: "4-4", focus: null, expression: "gentle", text: "このチュートリアルは、メインメニューの「チュートリアル」からいつでも見返せるよ。\n忘れちゃったら、また呼んでね！", band: null },
  { id: "4-5", focus: null, expression: "normal", text: "それじゃあ、いってらっしゃい！", band: null },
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

export type TutorialAttempt = 'card' | 'ready' | 'tactical' | 'ultimate' | 'potion' | 'discard-potion'

/** ポーションを捨てようとした時の台詞（注意 → 別の言い方の注意 →「こら～！！！」の順で回す）。 */
const DISCARD_POTION_REACTIONS: readonly TutorialReactionText[] = [
  { text: 'わわっ、捨てちゃだめ〜！ ポーションは大事な回復なんだよ。' },
  { text: 'もうっ、捨てないでってば〜！ もったいないでしょ！' },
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
      ? { text: 'それはもうちょっと後で使うよ。' }
      : { text: `今回は${SKILL_NAMES[attempted]}の出番はもう終わり！ 今は「${wait.label}」を${verb}。` }
  }
  if (attempted === 'ready') return { text: `まだ終わらないで〜！ 先に「${wait.label}」を使おう。` }
  if (attempted === 'potion') return { text: `ポーションはまだ取っておこう！ 今は「${wait.label}」を${verb}。` }
  if (wait.kind === 'potion') return { text: `その前に「${wait.label}」！ 画面の上のポーションを押してみて。` }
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
