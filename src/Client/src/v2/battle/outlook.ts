// src/Client/src/v2/battle/outlook.ts
// 戦闘の判断支援（案 7）: 操作している主人公がこのターンに受けるアタックの見立てと、敵ごとの印（予約したアタックで減る HP・予告の増減）。純粋関数だけ。
// ゲームの計算はしない。サーバーの見立て（BattleStateDto.outlook。Core が、本番の解決と同じ計算で求めた値）を、読んで並べるだけ。
//
//   ・solved  … サーバーの見立てがある時。単体の相手・かばう・護衛の肩代わりを解決した後の合計、ランダムの分（分けて出す）、
//                防いだ後の HP の減り、ジャストガードまでの不足、確定ではない印。
//                敵には、自分が予約しているアタックで減る HP（「HP-N」。HP を 0 にできそうなら色を変える）と、予告の増減（▲／▼）。
//   ・intents … 見立てが無い時（古いサーバー）と、見立てが見せている状態と食い違う時（ターンの解決を 1 拍ずつ流している間）。
//                敵の頭上の予告（Core が、見ている人に合わせて解決した値 = CombatActorDto.intent）を、そのまま足すだけ。
//                だれに当たるか・防いだ後の減りは分からないので、出さない（説明のポップに、そう書く）。
import type { BattleOutlookDto, BattleStateDto, CombatActorDto } from '../../api/types'
import { heroOf } from './battleModel'

export type Outlook = {
  /** 予告を受ける人（操作している主人公）。 */
  heroId: string
  source: 'solved' | 'intents'
  /** 札の数。solved = この人に当たると決まっている分（ランダムは含まない）。intents = 単体・ランダム・全体の予告の合計。 */
  total: number
  /** solved = だれに当たるか決まっていないランダムの分（total とは別に「+?N」で出す）。intents = ランダムの予告（total に入っている）。 */
  random: number
  /** アタックの回数の合計。 */
  hits: number
  /** intents の内訳と、アタックを予告している敵の数（solved では 0）。 */
  single: number
  all: number
  foes: number
  /** 今のブロック・バリアで防いだ後の、HP の減りの見込み（solved だけ。分からない時は null）。 */
  hpLoss: number | null
  /** ジャストガードまでに足りないブロック（0 = 今のブロックでジャストガード。solved だけ。出さない時は null）。 */
  guardShort: number | null
  /** 見立てに入っていない物がある（確定ではない）。 */
  uncertain: boolean
}

/**
 * 敵 1 体の印。
 * loss = 見ている人が今予約しているアタックで減る、この敵の HP の見込み（0 = 出さない）。lethal = それで HP を 0 にできそう（loss ≥ 今の HP）。
 * trend = 予告が、補正を入れる前より増えている（up）・減っている（down）。
 */
export type FoeOutlook = { loss: number; lethal: boolean; trend: 'up' | 'down' | null; total: number; base: number }

const NO_FOES: ReadonlyMap<string, FoeOutlook> = new Map()

const plansAttack = (actor: CombatActorDto | undefined): boolean =>
  !!actor && actor.currentHp > 0 && !!actor.intent && [actor.intent.attackSingle, actor.intent.attackRandom, actor.intent.attackAll].some(value => typeof value === 'number')

/**
 * サーバーの見立て。見せている状態の物でなければ、使わない（null）。
 * ターンの解決を流している間は、解決する前の状態を 1 拍ずつ動かして見せるので、敵が動いた後は見立てと食い違う。
 * 見立てがアタックを数えた敵が、もう予告を出していない（動いた後・倒れた後）なら、古い見立てとして扱う。
 */
function solvedOf(state: BattleStateDto): BattleOutlookDto | null {
  const outlook = state.outlook
  if (!outlook || state.outcome !== 'Pending') return null
  const stale = outlook.enemies.some(foe => foe.attackTotal > 0 && !plansAttack(state.enemies.find(actor => actor.instanceId === foe.instanceId)))
  return stale ? null : outlook
}

/** 敵の頭上の予告を足しただけの値。だれもアタックを予告していなければ null。 */
function fromIntents(state: BattleStateDto, heroId: string): Outlook | null {
  let [single, random, all, hits, foes] = [0, 0, 0, 0, 0]
  for (const actor of state.enemies) {
    if (!plansAttack(actor)) continue
    const intent = actor.intent!
    foes += 1
    single += intent.attackSingle ?? 0
    random += intent.attackRandom ?? 0
    all += intent.attackAll ?? 0
    hits += intent.attackHits ?? 0
  }
  return foes === 0 ? null : { heroId, source: 'intents', total: single + random + all, random, hits, single, all, foes, hpLoss: null, guardShort: null, uncertain: false }
}

/** 操作している主人公が受けるアタックの見立て。戦いが終わった後・主人公が倒れている時・受けるアタックが無い時は null（何も出さない）。 */
export function outlookOf(state: BattleStateDto): Outlook | null {
  const hero = heroOf(state)
  if (!hero || hero.currentHp <= 0 || state.outcome !== 'Pending') return null
  const mine = solvedOf(state)?.allies.find(ally => ally.instanceId === hero.instanceId)
  if (!mine) return fromIntents(state, hero.instanceId)
  if (mine.incomingTotal <= 0 && mine.incomingRandomTotal <= 0 && mine.hits <= 0) return null
  const short = mine.justGuardShortfall
  return {
    heroId: hero.instanceId, source: 'solved', total: mine.incomingTotal, random: Math.max(0, mine.incomingRandomTotal), hits: mine.hits, single: 0, all: 0, foes: 0,
    hpLoss: Math.max(0, mine.hpLossAfterBlock), guardShort: typeof short === 'number' && short >= 0 ? short : null, uncertain: mine.hasUncertain,
  }
}

/**
 * 敵ごとの印（予約したアタックで減る HP・予告の増減）。サーバーの見立てがある時だけ（無い時・古い時は、何も出さない）。印の無い敵は入れない。
 * 減る HP は、サーバーの reservedHpLoss をそのまま読む（killableByReserved は見ない）。無い（古いサーバー）・0・数でない時は、出さない。
 * どの敵を狙っているかは見ない: 予約が当たる敵の全部に出る。倒れている敵には出さない。
 * reserving = false は、予約がもう解決に入っている間（ターンの解決を流している間・前の行動の記録を見ている間）: 減る HP は出さない（もう減り始めている）。
 */
export function foeOutlooksOf(state: BattleStateDto, reserving = true): ReadonlyMap<string, FoeOutlook> {
  const solved = solvedOf(state)
  if (!solved) return NO_FOES
  const marks = new Map<string, FoeOutlook>()
  for (const { instanceId, reservedHpLoss, attackTotal, attackBaseTotal } of solved.enemies) {
    const trend = attackTotal > attackBaseTotal ? 'up' : attackTotal < attackBaseTotal ? 'down' : null
    const hp = state.enemies.find(actor => actor.instanceId === instanceId)?.currentHp ?? 0
    const loss = reserving && hp > 0 && typeof reservedHpLoss === 'number' && reservedHpLoss > 0 ? Math.floor(reservedHpLoss) : 0
    if (loss > 0 || trend) marks.set(instanceId, { loss, lethal: loss > 0 && loss >= hp, trend, total: attackTotal, base: attackBaseTotal })
  }
  return marks.size > 0 ? marks : NO_FOES
}

/** 中身が同じか（状態が届くたびに作り直すので、Actor を描き直さないように中身で比べる）。 */
function sameFields<T extends object>(a: T | null | undefined, b: T | null | undefined): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const keys = Object.keys(a) as (keyof T)[]
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key])
}
export const sameOutlook: (a: Outlook | null | undefined, b: Outlook | null | undefined) => boolean = sameFields
export const sameFoeOutlook: (a: FoeOutlook | null | undefined, b: FoeOutlook | null | undefined) => boolean = sameFields

/**
 * 札に出す物。色 = 防いだ後に HP が減らないと分かっている時だけ青（それ以外は赤）。extra = 分けて出すランダムの分（「+?N」）。
 * note = 札の上の小さな字: HP の減り（「HP-N」）か、今のブロックでジャストガードになる印（「JG」）。
 */
export type OutlookMarks = { tone: 'ruby' | 'crystal'; extra: number; note: { kind: 'loss'; value: number } | { kind: 'just' } | null }

export function outlookMarks(outlook: Outlook): OutlookMarks {
  const loss = outlook.hpLoss ?? 0
  return {
    tone: outlook.hpLoss === 0 ? 'crystal' : 'ruby',
    extra: outlook.source === 'solved' ? outlook.random : 0,
    note: loss > 0 ? { kind: 'loss', value: loss } : outlook.guardShort === 0 ? { kind: 'just' } : null,
  }
}

/** 読み上げの文（札に出ている物を、そのまま言う）。 */
export function outlookLabel(outlook: Outlook): string {
  const { extra, note } = outlookMarks(outlook)
  return [
    `受けるアタックの予告 合計${outlook.total}`,
    extra > 0 && `ランダム${extra}`,
    note?.kind === 'loss' && `HPが${note.value}減る見込み`,
    note?.kind === 'just' && 'ジャストガード可能',
  ].filter(Boolean).join('、')
}

/** 説明のポップ。何を足した数で、何が入っていないかを言い切る。 */
export function outlookTip(outlook: Outlook, block: number): { name: string; desc: string } {
  const name = '受けるアタックの予告'
  if (outlook.source === 'intents') {
    const parts = [
      outlook.single > 0 && `単体 ${outlook.single}`,
      outlook.random > 0 && `ランダム ${outlook.random}`,
      outlook.all > 0 && `全体 ${outlook.all}`,
    ].filter(Boolean)
    return {
      name,
      desc: [
        `敵の頭上の予告を足した数（${parts.length > 0 ? parts.join('・') : '0'}${outlook.hits > 1 ? `、合わせて${outlook.hits}回` : ''}）。今のブロックは ${block}。`,
        'ブロックやバリアで防ぐ前の値。単体とランダムのアタックは、全部この人に向かうものとして数えている。',
        '敵がこれから引くカード、ランダムな効果、かばう・護衛による肩代わりは含まない。',
      ].join('\n'),
    }
  }
  const short = outlook.guardShort
  return {
    name,
    desc: [
      `このターンに、この人が受けるアタックの合計は ${outlook.total}${outlook.hits > 1 ? `（${outlook.hits}回）` : ''}。単体の相手と、かばう・護衛による肩代わりを入れた後の値で、ブロックやバリアで防ぐ前。`,
      outlook.random > 0 && `ランダムなアタックの分（+?${outlook.random}）は、だれに当たるか決まっていないので、合計に入れずに分けて出している。`,
      outlook.hpLoss !== null && (outlook.hpLoss > 0
        ? `今のブロック（${block}）とバリアで防いだ後、HPは ${outlook.hpLoss} 減る見込み。`
        : `今のブロック（${block}）とバリアで防げて、HPは減らない見込み。`),
      short === 0 ? 'ジャストガード可能（今のブロックで、ちょうど防げる）。' : short !== null && `あと${short}でジャストガード（ブロックをあと ${short} 足すと、ちょうど防げる）。`,
      outlook.uncertain && 'この値は確定ではない。敵がこれから引くカードや、ランダムな効果などは含まない。',
    ].filter(Boolean).join('\n'),
  }
}

/** 敵の「HP-N」（予約したアタックで減る HP）の読み上げの文。 */
export const reservedLossLabel = (foe: Pick<FoeOutlook, 'loss' | 'lethal'>): string =>
  `予約したアタックでHPが${foe.loss}減る見込み${foe.lethal ? '、HPを0にできる見込み' : ''}`

/** 敵の「HP-N」の説明のポップ。何が入っていて、何が入っていないかを言い切る。 */
export function reservedLossTip(foe: Pick<FoeOutlook, 'loss' | 'lethal'>): { name: string; desc: string } {
  return {
    name: '予約したアタックで減るHP',
    desc: [
      `自分が今予約しているアタックを解決すると、この敵のHPは ${foe.loss} 減る見込み。`,
      foe.lethal && 'この敵のHPを0にできる見込み（数字が金色）。',
      'ほかの人が予約しているアタックと、だれに当たるか決まっていないランダムなアタックは含まない。',
    ].filter(Boolean).join('\n'),
  }
}

/** 敵の予告の ▲／▼ の説明（予告の説明のポップに、1 行足す）。 */
export function trendLine(foe: FoeOutlook): string | null {
  if (!foe.trend) return null
  return `${foe.trend === 'up' ? '▲' : '▼'} 攻勢・萎縮・手薄・位相などの補正で、もとの ${foe.base} から ${foe.total} に${foe.trend === 'up' ? '増えている' : '減っている'}。`
}
