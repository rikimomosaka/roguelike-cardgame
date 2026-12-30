// src/Client/src/v2/battle/Actor.tsx
// 戦場に立つ 1 人（主人公・呼んだ仲間・敵）。足元を基準に、影・位相の気配・的の魔法陣・姿・頭上の予告・足元の体力を重ねる。
// キャラの絵は v1 と同じ物をそのまま使う（動きの付いた絵を持つ主人公はその絵で、1 枚絵の人は体ごと動かす）。
// 現れる時は光のドットが集まって形になり、倒れた姿の絵を持たないキャラは、倒れるとドットに崩れて散る。
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { FitText } from '../../components/FitText'
import { useTooltipTarget } from '../../components/Tooltip'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { usePresentationSettings } from '../../presentation'
import { intentIcon, type IntentIconId } from '../../presentation/assets'
import { preloadImages } from '../../presentation/imagePreload'
import type { BuffDemo, CharacterDemo, IntentDemo } from '../../screens/BattleScreen'
import { toAttackIntentSummarySegments, type AttackIntentScope } from '../../screens/battleScreen/intentSummary'
import { slotTooltipContent } from '../../screens/battleScreen/PhaseMarks'
import { Aura } from '../fx/Aura'
import { MagicCircle } from '../fx/MagicCircle'
import { useCountUp, usePressQuietTip } from '../ui/kvHooks'
import { PixelNumber } from '../ui/PixelNumber'
import { statusRef } from './battleModel'
import { chargeLabel, chargeTip, sameCharge, strikeSpan, type ChargeTag } from './charge'
import { CANVAS, dashFrames, framesOf, useBodyMotion, type Side } from './bodyMotion'
import { sameBadge, type CoverBadge } from './cover'
import { CoverMark } from './CoverMarks'
import type { ActorCue, LiveFloat } from './director'
import { FloatMark } from './FloatMark'
import { rowsUsed } from './floats'
import { anchorsOf, SPRITE, SPRITE_FOOT } from './heads'
import { PhaseMark } from './PhaseMark'
import { outlookLabel, outlookMarks, outlookTip, reservedLossLabel, reservedLossTip, sameFoeOutlook, sameOutlook, trendLine, type FoeOutlook, type Outlook } from './outlook'
import { chargeSpot, checkDrop, checkLine, HEAD_BAR, INTENT_LINE, lifeLook, LIFE_LINE, planFit, statusFit, type ChargeSpot, type Place } from './places'
import { Ghost, Sprite, Swarmed } from './Sprite'

type Props = {
  id: string
  demo: CharacterDemo
  side: Side
  slot: number
  place: Place
  dead: boolean
  /** 演出を省略した。 */
  skipped: boolean
  /** 今の攻撃の対象。 */
  targeted: boolean
  /** 足元に魔法陣を出す（敵は赤、味方は緑）。 */
  circled: boolean
  /** 狙っている間: 選べる相手か、今指している相手か。 */
  aim: 'valid' | 'hot' | null
  act: ActorCue | null
  hit: ActorCue | null
  /** 残光の攻撃で突き抜ける相手の、体の真ん中の x。 */
  dashTo: number | null
  /** 残光を分身に任せている間（目を閉じて動かない。位相・能力・押せる所は、そのまま）。 */
  resting: boolean
  /** 足元に出す名前と、その色（敵の名前・ルームの席の名前）。 */
  plate: string | null
  tint?: string
  /** 主人公が何人もいる時に、今動かしている人（足元が光る）。 */
  led: boolean
  /** 使っているカードの名前（頭上の小さな窓）。 */
  action: string | null
  /** 頭上の予告の上に積まれる字（起きた効果の名前）。 */
  words: readonly LiveFloat[]
  /** ガーディアンにかばわれている時の印（頭の真上に出す。決まりは cover.ts）。 */
  cover?: CoverBadge | null
  /** 相手を選んでいる間（札・瓶）: かばう印は、説明を出さず、押す邪魔もしない。 */
  coverQuiet?: boolean
  /** このターンに受けるアタックの見立て（操作している主人公だけ。体力の棒の右上に出す。決まりは outlook.ts）。 */
  outlook?: Outlook | null
  /** 帯電の札と、落雷の見込み（帯電が無く、雷雨でもない時は null。決まりは charge.ts）。状態の印とは別。 */
  charge?: ChargeTag | null
  /** 敵の印（予約したアタックで倒せる・予告が補正で増えている／減っている。サーバーの見立てがある時だけ。決まりは outlook.ts）。 */
  foe?: FoeOutlook | null
  /** 押すと選べる時だけ渡す（毎回同じ関数にして、描き直しを減らす）。 */
  onPick: ((id: string) => void) | null
  /** 体力の棒を押すと、前のターンの記録が開く（見られる時だけ渡す。毎回同じ関数）。 */
  onTrace: ((id: string) => void) | null
  /** 選んでいる人の頭上に「行動確認」を出す（押せる時だけ渡す。毎回同じ関数）。操作しているキャラには渡さない（自分の画面で全部見える）。 */
  onCheck?: ((id: string) => void) | null
  /** 「行動確認」が入ってはいけない所の下端（舞台の px。上の帯・右上のターンの帯。決まりは places.ts の checkCeiling）。入りきらない時は、頭上の物ごと、体の上へ下げる。 */
  ceiling?: number
  /** 今、この人の画面を見ている（行動確認の間）。ボタンは「解除」になり、足元が光る。 */
  watched?: boolean
  /** 状態の印が入りきらない時の「etc…」を押すと、全部の一覧が開く（毎回同じ関数）。 */
  onStatuses?: ((id: string) => void) | null
}

const KO_MS = 940
/** 位相の印の真ん中と、影の端との間（舞台の px）。 */
const PHASE_MARK_GAP = 4

// ---------------------------------------------------------------- 頭上の予告

const SCOPE_ICON: Readonly<Record<AttackIntentScope, IntentIconId>> = { single: 'attack', random: 'attack_random', all: 'attack_all' }

/** 攻撃の予告の色。位相の倍率が入っている時は、静 = 青、動 = 赤。 */
const PLAN_TONE = {
  Ally: { none: 'white', calm: 'crystal', motion: 'ruby' },
  Enemy: { none: 'ruby', calm: 'crystal', motion: 'fire' },
} as const

/** trend = アタックの予告が、補正を入れる前より増えている・減っている時の印（敵だけ。数字の右に ▲／▼ を添えて、説明に訳を足す）。 */
function IntentTag({ intent, side, phase, trend = null }: { intent: IntentDemo; side: Side; phase: CharacterDemo['phase']; trend?: FoeOutlook | null }) {
  const desc = [intent.desc, intent.attack && trend && trendLine(trend)].filter(Boolean).join('\n')
  const tip = useTooltipTarget(useMemo(() => ({ name: intent.name, desc }), [desc, intent.name]))
  if (intent.attack) {
    return (
      <span className="kv-intent" data-kind="attack" {...tip} role="img" aria-label={`${intent.name}: ${desc}`}>
        {toAttackIntentSummarySegments(intent.attack).map((segment, index) => (
          <span key={segment.scope} className="kv-intent__line" data-scope={segment.scope}>
            <img className="kv-icon" src={intentIcon(SCOPE_ICON[segment.scope])} alt="" draggable={false} />
            <PixelNumber key={segment.total} value={segment.total} tone={PLAN_TONE[side][phase ?? 'none']} />
            {segment.hits > 1 && <small>{segment.hits}回</small>}
            {index === 0 && (intent.attack?.discharge ?? 0) > 0 && <i className="kv-bolt kv-intent__bolt" aria-hidden="true" />}
            {index === 0 && trend?.trend && <i className="kv-intent__trend" data-trend={trend.trend} aria-hidden="true">{trend.trend === 'up' ? '▲' : '▼'}</i>}
          </span>
        ))}
      </span>
    )
  }
  // 蓄電の刻印は、「札＋稲妻」の印に「×N」を添える（札の枚数）。
  const cards = intent.icon === intentIcon('engrave_charge')
  return (
    <span className="kv-intent" data-kind={intent.kind} {...tip} role="img" aria-label={`${intent.name}${intent.num ? ` ${intent.num}` : ''}`}>
      <span className="kv-intent__line">
        <img className="kv-icon" src={intent.icon} alt="" draggable={false} />
        {cards && <small>×</small>}
        {intent.num !== undefined && <PixelNumber value={intent.num} tone={cards ? 'charge' : undefined} />}
      </span>
    </span>
  )
}

// ---------------------------------------------------------------- 状態・ブロック

function StatusChip({ buff, order }: { buff: BuffDemo; order: number }) {
  const tip = useTooltipTarget(useMemo(() => ({ name: buff.name, desc: buff.desc, selfReference: statusRef(buff.name) }), [buff.desc, buff.name]))
  return (
    <span className="kv-status" data-kind={buff.kind} {...tip} role="img" aria-label={`${buff.name} ${buff.num}`} style={{ zIndex: order }}>
      <img className="kv-icon" src={buff.icon} alt="" draggable={false} />
      <b key={buff.num}>{buff.num}</b>
    </span>
  )
}

/**
 * 状態は、いつも 1 段に並べる（2 段目は手札の下に隠れる）。多い時は重ねて詰め、左の物ほど手前にして、数を隠さない。least = 隣が近くても使う幅。
 * 詰めても、そのキャラの幅に入らない時は、入る数だけ出して、右の端を「etc…」にする（押すと、全部の一覧が開く。決まりは places.ts の statusFit）。
 * lead = 先頭に並べるブロックの盾と、帯電の札（奥の列のサモンが棒の上へ上げた物。leads = その数）。印と一緒に詰めて、段を増やさない（奥の列の 2 段目は、上の札に隠れる）。
 */
function StatusRow({ buffs, room, least = 118, lead = null, leads = lead ? 1 : 0, name, onMore }: { buffs: readonly BuffDemo[]; room: number; least?: number; lead?: ReactNode; leads?: number; name: string; onMore?: () => void }) {
  const width = Math.min(244, Math.max(least, room - 4))
  const fit = statusFit(buffs.length, width, leads)
  const shown = fit.more > 0 ? buffs.slice(0, fit.shown) : buffs
  return (
    <div className="kv-actor__buffs" style={{ '--kv-step': `${fit.step}px` } as CSSProperties}>
      {lead}
      {shown.map((buff, index) => <StatusChip key={buff.name} buff={buff} order={buffs.length - index} />)}
      {fit.more > 0 && (
        <button type="button" className="kv-status kv-status--more" data-kv-sound="on" aria-haspopup="dialog" aria-label={`${name}の状態をすべて見る（ほか${fit.more}個）`}
          onClick={(event) => { event.stopPropagation(); onMore?.() }}>etc…</button>
      )}
    </div>
  )
}

/** raised = 体力の棒の左の端ではなく、棒の上（足元）に出す（places.ts の lifeLook）。order = 状態の印の先頭に並べる時の重なりの順（印より手前）。 */
function BlockBadge({ value, base, phase, raised, order }: { value: number; base: number; phase: CharacterDemo['phase']; raised: boolean; order?: number }) {
  const tip = useTooltipTarget(useMemo(() => ({
    name: 'ブロック', desc: '受けるダメージを、この数だけ防ぐ。次の自分のターンに無くなる。', statusLine: base !== value ? `(位相の倍率を入れる前: ${base})` : undefined,
  }), [base, value]))
  return (
    <span className="kv-block" data-raised={raised ? 'true' : undefined} data-phase={base !== value ? phase : undefined} {...tip} role="img" aria-label={`ブロック ${value}`}
      style={order === undefined ? undefined : { zIndex: order }}>
      <PixelNumber key={value} value={value} />
    </span>
  )
}

/**
 * 帯電の札（稲妻と数。青緑）。体力の棒の右の端 = 左の端のブロックの盾と対。奥の列の人は、棒の上の段で、盾の隣（spot = null）。
 * 状態の印ではないので、印の列・状態の一覧には入れない。雷雨の間は、0 でも薄く出し、上に「落雷N」を添える（N は今の帯電）。
 */
function ChargeBadge({ tag, spot, cut = false }: { tag: ChargeTag; spot: ChargeSpot | null; cut?: boolean }) {
  const tip = useTooltipTarget(useMemo(() => ({ ...chargeTip(tag), selfReference: { kind: 'keyword' as const, id: 'electricity' } }), [tag]))
  return (
    <span className="kv-charge" data-empty={tag.value === 0 ? 'true' : undefined} data-inline={spot ? undefined : 'true'} data-cut={cut ? 'true' : undefined} data-raised={spot?.raised ? 'true' : undefined} data-lethal={tag.lethal ? 'true' : undefined}
      {...tip} role="img" aria-label={chargeLabel(tag)} style={spot ? { right: spot.raised ? -4 : -spot.out } : undefined}>
      {tag.storm && <small className="kv-charge__strike">落雷{tag.value}</small>}
      <span className="kv-charge__box"><i className="kv-bolt" /><PixelNumber key={tag.value} value={tag.value} tone="charge" /></span>
    </span>
  )
}

const TRACE_TIP = { name: '前のターンの記録', desc: '押すと、HPやブロックが何を受けて変わったかを、順にたどれる。' }

function TraceButton({ name, onPress }: { name: string; onPress: () => void }) {
  const tip = usePressQuietTip(TRACE_TIP)
  return <button type="button" className="kv-actor__trace" data-kv-sound="on" {...tip} aria-label={`${name}の前のターンの記録`} onClick={onPress} />
}

/**
 * 受けるアタックの見立て（体力の棒の右上）。下の段に ⚔ と合計（だれに当たるか決まっていないランダムの分は「+?N」で分ける）、
 * 上の段に小さく、防いだ後の HP の減り（「HP-N」）か、今のブロックでジャストガードになる印（「JG」）。
 * 合計の色は、HP が減らないと分かっている時だけ青。サーバーの見立てが無い時は、敵の頭上の数を足しただけの赤い数（outlook.ts）。
 * 何が入っていて、何が入っていないかは、説明のポップに書く。狙っている間は、説明を出さず、押す邪魔もしない（battle.css）。
 */
function IncomingTag({ outlook, block }: { outlook: Outlook; block: number }) {
  const tip = useTooltipTarget(useMemo(() => outlookTip(outlook, block), [block, outlook]))
  const { tone, extra, note } = outlookMarks(outlook)
  return (
    <span className="kv-incoming" {...tip} role="img" aria-label={outlookLabel(outlook)}>
      {note?.kind === 'loss' && <span className="kv-incoming__note" data-kind="loss"><small>HP</small><PixelNumber key={note.value} value={`-${note.value}`} tone="ruby" /></span>}
      {note?.kind === 'just' && <span className="kv-incoming__note" data-kind="just"><PixelNumber value="JG" tone="gold" /></span>}
      <span className="kv-incoming__sum">
        <img className="kv-icon" src={intentIcon('attack')} alt="" draggable={false} />
        <PixelNumber key={outlook.total} value={outlook.total} tone={tone} />
        {extra > 0 && <PixelNumber key={`r${extra}`} className="kv-incoming__random" value={`+?${extra}`} tone="gold" />}
      </span>
    </span>
  )
}

/**
 * 自分が予約しているアタックで減る、敵の HP（「HP-5」。体力の棒の右上 = 主人公の札の「HP-N」と同じ場所・同じ書き方）。
 * 狙っている敵だけでなく、予約が当たる敵の全部に出る。HP を 0 にできそうな時（減り ≥ 今の HP）は、赤から金色に変える。
 * 狙っている間は、説明を出さず、押す邪魔もしない（battle.css）。
 */
function ReservedLoss({ loss, lethal }: { loss: number; lethal: boolean }) {
  const tip = useTooltipTarget(useMemo(() => reservedLossTip({ loss, lethal }), [lethal, loss]))
  return (
    <span className="kv-reserved" data-lethal={lethal ? 'true' : undefined} {...tip} role="img" aria-label={reservedLossLabel({ loss, lethal })}>
      <small>HP</small><PixelNumber key={loss} value={`-${loss}`} tone={lethal ? 'gold' : 'ruby'} />
    </span>
  )
}

/** 体力の棒。数はいつも棒の真ん中（full = 「/最大値」まで。ブロックがある間は青）。shield = 棒に添えるブロックの盾（奥の列の人が上げた盾は、上の段に並ぶので来ない）。incoming = 受けるアタックの予告の合計。 */
function Life({ demo, side, full, shield, charge = null, spot = null, incoming, onTrace }: { demo: CharacterDemo; side: Side; full: boolean; shield: ReactNode; charge?: ChargeTag | null; spot?: ChargeSpot | null; incoming?: ReactNode; onTrace: (() => void) | null }) {
  // incoming には、敵の「HP-N」（予約したアタックで減る HP）も来る（どちらも、棒の右の端の上）。
  const shown = useCountUp(demo.hpCur, 300)
  const ratio = Math.max(0, Math.min(1, demo.hpCur / Math.max(1, demo.hpMax)))
  const low = ratio <= 0.3
  // ブロックがある間は、今の HP を青で出す（残りわずかの赤より先に、守られている事を伝える）。
  const tone = demo.blockValue > 0 ? 'crystal' : low ? 'ruby' : 'white'
  const strike = charge && strikeSpan(charge, demo.hpCur, demo.hpMax)
  return (
    // 帯電の札が棒の上まで届く時（「落雷N」・上げた札）は、右の端の上の見立て（⚔・HP-N）を、札の幅だけ左へよける。
    <div className="kv-actor__life" style={charge && spot && (charge.storm || spot.raised) ? { '--kv-tag-room': `${Math.max(spot.width, charge.storm ? 48 : 0) - (spot.raised ? 0 : spot.out - 4)}px` } as CSSProperties : undefined}>
      <div className="kv-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={demo.hpMax} aria-valuenow={demo.hpCur}
        data-low={low ? 'true' : undefined} data-foe={side === 'Enemy' ? 'true' : undefined} style={{ '--kv-hp-ratio': ratio } as CSSProperties}>
        {/* 落雷で減る見込みの所（青緑の縞）。 */}
        {strike && <i className="kv-hp__strike" data-lethal={charge?.lethal ? 'true' : undefined} style={{ left: `${strike.from * 100}%`, width: `${strike.width * 100}%` }} />}
      </div>
      <span className="kv-actor__hp" data-tone={tone} aria-hidden="true">
        <PixelNumber value={shown} tone={tone} />
        {full && <small>/{demo.hpMax}</small>}
      </span>
      {onTrace && <TraceButton name={demo.charName ?? demo.name} onPress={onTrace} />}
      {shield}
      {charge && spot && <ChargeBadge tag={charge} spot={spot} />}
      {incoming}
    </div>
  )
}

// ---------------------------------------------------------------- 頭の上の字

/** 字の 1 行の高さ（拡大する前）。 */
const WORD_LINE = 26

/** 頭上の予告の行数。いくつあっても 1 行に並べる（2026-12-29〜。前は、アタックの種類ごとに行を分け、入りきらない予告を上へ折り返していた）。 */
const intentLines = (intents: readonly IntentDemo[]): number => intents.length > 0 ? 1 : 0

/** 予告の中身が変わったか（変わった時だけ、幅を測り直す）。 */
const planSign = (intents: readonly IntentDemo[], trend: FoeOutlook | null | undefined): string => intents.map(intent => intent.attack
  ? toAttackIntentSummarySegments(intent.attack).map(segment => `${segment.scope}${segment.total}x${segment.hits}`).join('+') + (intent.attack.discharge ? '!' : '')
  : `${intent.kind}${intent.num ?? ''}`).join('|') + (trend?.trend ?? '')

/**
 * 頭上の予告の 1 行。そのキャラの幅（room。拡大する前の px）を超える時は、字と字の間を詰めて収める（--kv-squeeze）。
 * それでも入らない時だけ、下限つきで字幅を縮める（--kv-plan-scale。決まりは places.ts の planFit）。幅は、並べた後に測る。
 */
function PlanRow({ room, sign, children }: { room: number; sign: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const row = ref.current
    if (!row) return
    row.style.removeProperty('--kv-squeeze')
    row.style.removeProperty('--kv-plan-scale')
    const natural = row.offsetWidth
    if (natural <= room) return
    row.style.setProperty('--kv-squeeze', '1px')
    const fit = planFit(natural, natural - row.offsetWidth, room)
    row.style.setProperty('--kv-squeeze', `${fit.squeeze}px`)
    if (fit.scale < 1) row.style.setProperty('--kv-plan-scale', String(fit.scale))
  }, [room, sign])
  return <div ref={ref} className="kv-actor__plans" data-room={Math.round(room)}>{children}</div>
}

/** 上に入りきらない時に、予告の上へ重ねて下げる分（顔・体力の棒までは下げない）。奥の列の人は、体力の棒の上の 1 段（予告と状態）から上へ積む。 */
function sinkOf(place: Place, intents: readonly IntentDemo[], words: readonly LiveFloat[], top: number): number {
  const lines = (place.above === undefined ? intentLines(intents) : 1) * INTENT_LINE
  const foot = place.above === undefined ? place.headY : place.ground - place.above - LIFE_LINE * place.tag
  const room = (foot - (place.roof ?? HEAD_BAR)) / place.tag - 6 - lines - top
  const need = Math.max(1, rowsUsed(words)) * WORD_LINE
  return Math.round(Math.min(lines, Math.max(0, need - room)))
}

/** top = 予告の上に積んだ「行動確認」の高さ（字は、その上から積む）。 */
function Words({ place, intents, words, top }: { place: Place; intents: readonly IntentDemo[]; words: readonly LiveFloat[]; top: number }) {
  if (words.length === 0) return null
  return (
    <span className="kv-actor__words" aria-hidden="true" style={{ '--kv-sink': `${sinkOf(place, intents, words, top)}px` } as CSSProperties}>
      {words.map(item => <FloatMark key={item.key} item={item} hurt={false} />)}
    </span>
  )
}

// ---------------------------------------------------------------- 頭上の予告の上: 「行動確認」

// 敵の戦技・奥義（あと何ターンで何をするか）は、頭上には出さない（2026-12-29〜。札が積み上がって、「行動確認」が上の帯の下へ隠れて押せなかった）。
// その敵を選んで「行動確認」を押した先の画面（FoeSkillBoard.tsx）と、図鑑で読む。

const CHECK_TIP = { name: '行動確認', desc: '押すと、このキャラを操作している時の画面に切り替わる（手札・エナジー・ゲージまで）。このターンの行動を再生できる。見るだけで、操作はできない。' }
const UNCHECK_TIP = { name: '解除', desc: '行動確認をやめて、自分の画面へ戻る。' }

/** watched = 今、この人の画面を見ている（押すと解除する）。 */
function CheckButton({ name, watched, onPress }: { name: string; watched: boolean; onPress: () => void }) {
  const tip = usePressQuietTip(watched ? UNCHECK_TIP : CHECK_TIP)
  return (
    <button type="button" className="kv-btn kv-btn--small kv-actor__check" data-kv-sound="on" {...tip} aria-pressed={watched ? true : undefined}
      aria-label={watched ? `${name}の行動確認を解除` : `${name}の行動確認`} onClick={onPress}>{watched ? '解除' : '行動確認'}</button>
  )
}

// ---------------------------------------------------------------- 1 人

/** 倒れて消えるキャラ。動きを控えめ・なしにしている時は、薄れて消えるだけにする。 */
function Ko({ demo }: { demo: CharacterDemo }) {
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const [gone, setGone] = useState(false)
  if (gone) return null
  if (level !== 'full') {
    return demo.image ? <img className="kv-actor__fade" src={demo.image} alt="" draggable={false} data-mirrored={demo.mirrored ? 'true' : undefined} onAnimationEnd={() => setGone(true)} /> : null
  }
  return <Swarmed demo={demo} mode="scatter" ms={KO_MS} delay={90} light={[255, 214, 120]} onDone={() => setGone(true)} />
}

/** 残光の攻撃の後ろに続く残像の数（後ろの物から描く）。 */
const GHOSTS = [2, 1, 0] as const

function Frame({ children, place, ...data }: { children: ReactNode; place: Place } & Record<`data-${string}`, string | undefined>) {
  return <div className="kv-actor" {...data} style={{ left: place.x, top: place.ground, '--kv-body': `${Math.round(place.bodyWidth / place.tag)}px`, '--kv-room': `${Math.round(place.room)}px` } as CSSProperties}>{children}</div>
}

/** 字の並びは毎回作り直されるので、中身で比べる（ほかの人の字が出るたびに、全員を描き直さない）。 */
const sameWords = (a: readonly LiveFloat[], b: readonly LiveFloat[]) => a.length === b.length && a.every((item, index) => item === b[index])
const same = (before: Props, after: Props) => sameWords(before.words, after.words) && sameBadge(before.cover, after.cover) && sameOutlook(before.outlook, after.outlook) && sameFoeOutlook(before.foe, after.foe) && sameCharge(before.charge, after.charge)
  && (Object.keys(after) as (keyof Props)[]).every(key => key === 'words' || key === 'cover' || key === 'outlook' || key === 'foe' || key === 'charge' || Object.is(before[key], after[key]))

export const Actor = memo(function Actor({ id, demo, side, slot, place, dead, skipped, targeted, circled, aim, act, hit, dashTo, resting, plate, tint, led, action, words, cover, coverQuiet, outlook, charge = null, foe, onPick, onTrace, onCheck, ceiling, watched = false, onStatuses }: Props) {
  const { catalog: cards } = useCardCatalog()
  const { effectiveMotionLevel: level } = usePresentationSettings()
  // 出てきた時から倒れている（途中から続けた）キャラと、演出を省略した間に倒れたキャラは、崩れる動きを見せない（後からも）。
  const [laid, setLaid] = useState(dead)
  if (dead ? skipped && !laid : laid) setLaid(dead)
  const hasSheets = framesOf(demo.animations?.attack) !== undefined
  const lies = framesOf(demo.animations?.down) !== undefined
  const hurt = hit?.kind === 'hurt' ? hit : null
  /** 光のドットが集まりきった登場（cue の key）。 */
  const [gathered, setGathered] = useState<number | null>(null)
  const arrival = level === 'full' && hit?.kind === 'arrive' && gathered !== hit.key ? hit : null
  const dash = act?.kind === 'attack' && act.echo && dashTo !== null ? dashTo - place.x : null
  const attackRef = useBodyMotion(act, side, hasSheets, dash, demo.image)
  const hitRef = useBodyMotion(hit, side, hasSheets, null, demo.image)
  const sources = useMemo(() => [demo.image, ...Object.values(demo.animations ?? {}).map(sheet => sheet?.src)].join('|'), [demo.animations, demo.image])
  useEffect(() => { preloadImages(sources.split('|')) }, [sources])
  // 狙っている間は、説明を出さない（狙いの線と相手が隠れる）。
  const tip = useTooltipTarget(useMemo(() => aim ? null : slotTooltipContent({
    ...demo,
    openingActions: demo.openingActions?.map(id => ({ name: cards?.[id]?.displayName ?? cards?.[id]?.name ?? id, description: cards?.[id]?.description ?? '' })),
  }), [aim, cards, demo]))

  const top = place.topY - place.ground
  // 頭上に出す物は、頭の真上へ（杖や翼で横に広い絵、体が片側へ寄った絵でも、頭からずらさない）。
  const headTop = place.headY - place.ground
  const headX = Math.round(place.headX - place.x)
  const { mouth } = anchorsOf(demo)
  const hitWidth = Math.max(64, Math.min(place.bodyWidth + 14, place.reach ?? Infinity))
  const { above } = place
  const intents = demo.intents ?? []
  // 予告は、いくつあっても 1 行。そのキャラの幅（頭上で使える幅）に収める。
  const planRoom = above === undefined ? Math.max(112, Math.round(place.overRoom) - 6) : Math.max(64, Math.round(place.room) - 4)
  const plans = intents.length > 0 && (
    <PlanRow room={planRoom} sign={planSign(intents, foe)}>
      {intents.map((intent, index) => <IntentTag key={`${intent.kind}:${index}`} intent={intent} side={side} phase={demo.phase} trend={foe} />)}
    </PlanRow>
  )
  const actorName = demo.charName ?? demo.name
  const moreStatuses = onStatuses ? () => onStatuses(id) : undefined
  const look = lifeLook(place, demo.hpMax, demo.blockValue > 0)
  // 奥の列の人（体力を頭の上に出す）が上げた盾は、棒のすぐ上の段で、状態の印の先頭に並べる（印と一緒に詰めて 1 段に収める）。
  const lined = above !== undefined && look.raised
  const shield = demo.blockValue > 0 && <BlockBadge value={demo.blockValue} base={demo.blockBase ?? demo.blockValue} phase={demo.phase} raised={look.raised} order={lined ? demo.buffs.length + 1 : undefined} />
  // 帯電の札も同じ: 手前の人は棒の右の端、奥の列の人は棒の上の段で、盾の隣（状態の印との間は、縦の線で区切る）。
  const spot = useMemo(() => charge && above === undefined ? chargeSpot(place, demo.hpMax, charge.value) : null, [above, charge, demo.hpMax, place])
  const tagged = charge !== null && above !== undefined
  const head = (lined || tagged) && <>{lined && shield}{tagged && <ChargeBadge tag={charge} spot={null} cut={demo.buffs.length > 0} />}</>
  const life = <Life demo={demo} side={side} full={look.full} shield={lined ? null : shield} charge={charge} spot={spot} incoming={outlook ? <IncomingTag outlook={outlook} block={demo.blockValue} /> : foe && foe.loss > 0 ? <ReservedLoss loss={foe.loss} lethal={foe.lethal} /> : null} onTrace={onTrace && (() => onTrace(id))} />
  const gone = dead && !lies
  const phaseName = demo.phase === 'calm' ? '静' : demo.phase === 'motion' ? '動' : null
  const label = `${demo.charName ?? demo.name} HP ${demo.hpCur}/${demo.hpMax}${phaseName ? ` 位相: ${phaseName}` : ''}`
  const aura = !dead && !arrival ? demo.phase : undefined
  const auraHalf = Math.min(104, Math.max(52, place.bodyWidth * 0.52))
  const shadowWidth = Math.round((demo.stage?.shadowWidth ?? 90) / 4) * 4
  const sprite = <Sprite demo={demo} side={side} slot={slot} dead={dead} resting={resting} act={act} hurt={hurt} />
  // かばわれている印は、頭上の物（予告・体力）のいちばん上に、頭の真上へ出す。
  const mark = cover ? <CoverMark badge={cover} quiet={coverQuiet === true} /> : null
  // 予告の上に積む物: 選んでいる人の「行動確認」だけ（敵の戦技・奥義は、頭上に出さない）。字とかばう印は、その上へ上げる（--kv-top）。
  const topHeight = onCheck ? checkLine(place.tag) : 0
  const stack = onCheck && (
    <div className="kv-actor__top" data-flow={above === undefined ? undefined : 'true'}>
      <CheckButton name={demo.charName ?? demo.name} watched={watched} onPress={() => onCheck(id)} />
    </div>
  )
  // 「行動確認」が上の帯（や、右上のターンの帯・上に並ぶ隊の札）の下へ入る時は、頭上の物をまとめて、体の上へ下げる（押せる所に出す）。
  const row = intents.length > 0 || demo.buffs.length > 0 || lined || tagged
  const drop = onCheck ? checkDrop(place, ceiling ?? (place.roof ?? HEAD_BAR), intentLines(demo.intents ?? []), row) : 0
  const lowered = drop > 0 ? { ...place, headY: place.headY + drop, above: above === undefined ? undefined : above - drop } : place

  return (
    <Frame place={place} data-side={side} data-phase={demo.phase} data-target={targeted && !dead ? 'true' : undefined} data-aim={aim ?? undefined}
      data-dead={dead ? 'true' : undefined} data-arriving={arrival ? 'true' : undefined} data-acting={action ? 'true' : undefined} data-resting={resting ? 'true' : undefined} data-watched={watched ? 'true' : undefined} data-actor-id={id}>
      {led && !dead && !arrival && <span className="kv-actor__stand" aria-hidden="true" />}
      {!gone && !arrival && <span className="kv-actor__shadow" style={{ width: shadowWidth }} aria-hidden="true" />}
      {/* 位相は色のほかに、足元の印の形でも出す（静 = 丸い波、動 = とがった炎）。体の後ろ側（味方は左、敵は右）の、影の端。 */}
      {aura && <PhaseMark phase={aura} left={(side === 'Enemy' ? 1 : -1) * (shadowWidth / 2 + PHASE_MARK_GAP)} />}
      {circled && !dead && !arrival && (
        <MagicCircle className="kv-actor__circle" tone={side === 'Enemy' ? 'ruby' : 'leaf'} flat={0.28} spin={aim === 'hot' ? 2.6 : 0.8}
          radius={Math.max(56, Math.round(place.bodyWidth / 2) + 22)} />
      )}
      {aura && <Aura phase={aura} layer="back" half={auraHalf} />}
      {dash !== null && act && level === 'full' && GHOSTS.map(order => <Ghost key={`${act.key}:${order}`} plan={dashFrames(act, dash, 0.66 - order * 0.17, demo.image)} order={order}>{sprite}</Ghost>)}
      <div ref={attackRef} className="kv-actor__body" style={CANVAS}>
        <div ref={hitRef} className="kv-actor__shake">
          {gone
            ? !laid && !skipped && <Ko demo={demo} />
            : arrival
              ? <Swarmed key={arrival.key} demo={demo} mode="gather" delay={arrival.contactMs ?? 0} ms={Math.max(200, arrival.ms - (arrival.contactMs ?? 0) - 40)} onDone={() => setGathered(arrival.key)} />
              : <div className="kv-actor__sprite">{sprite}</div>}
        </div>
      </div>
      {aura && <Aura phase={aura} layer="front" half={auraHalf} />}
      {!dead && (
        <>
          <button type="button" className="kv-actor__hit" {...tip} onClick={onPick ? () => onPick(id) : undefined} aria-label={label}
            aria-disabled={onPick ? undefined : true} aria-pressed={targeted} tabIndex={onPick ? 0 : -1} style={{ left: -hitWidth / 2, top: top - 8, width: hitWidth, height: -top + 14 }} />
          {aim === 'hot' && <i className="kv-spear kv-actor__spear" style={{ left: -hitWidth / 2 - 26, top: Math.round(top / 2) - 12 }} aria-hidden="true" />}
          {(demo.sleep ?? 0) > 0 && <span className="kv-actor__sleep" style={{ left: mouth.x - SPRITE / 2 + 18, top: mouth.y - SPRITE_FOOT + 2 }} aria-hidden="true"><i>z</i><i>z</i><i>Z</i></span>}
          {(demo.disruption ?? 0) > 0 && <span className="kv-actor__dizzy" style={{ left: headX, top: headTop - 2 }} aria-hidden="true"><i /><i /><i /></span>}
          {above === undefined ? (
            <>
              <div className="kv-actor__over" data-covered={mark ? 'true' : undefined} data-check={onCheck ? 'true' : undefined} style={{ left: headX, bottom: -headTop + 6 - drop, maxWidth: Math.max(112, Math.round(place.overRoom) - 6), '--kv-top': topHeight > 0 ? `${topHeight}px` : undefined } as CSSProperties}>
                {plans}
                {stack}
                <Words place={lowered} intents={demo.intents ?? []} words={words} top={topHeight} />
                {mark}
              </div>
              <div className="kv-actor__under">
                {life}
                {plate !== null && <span className="kv-actor__name" style={{ width: place.plate, color: tint }}><FitText>{plate}</FitText></span>}
                {demo.buffs.length > 0 && <StatusRow buffs={demo.buffs} room={place.room} name={actorName} onMore={moreStatuses} />}
              </div>
            </>
          ) : (
            <div className="kv-actor__under" data-above="true" data-covered={mark ? 'true' : undefined} data-check={onCheck ? 'true' : undefined} style={{ left: headX, bottom: above - drop }}>
              <Words place={lowered} intents={demo.intents ?? []} words={words} top={topHeight} />
              {mark}
              {stack}
              {row && (
                <div className="kv-actor__line">
                  {/* 盾がある時は、盾と印を先に置いて 1 段目に残す（入りきらない予告のほうを上の段へ）。 */}
                  {head && <StatusRow buffs={demo.buffs} room={place.room} least={64} lead={head} leads={Number(lined) + Number(tagged)} name={actorName} onMore={moreStatuses} />}
                  {plans}
                  {!head && demo.buffs.length > 0 && <StatusRow buffs={demo.buffs} room={place.room} least={64} name={actorName} onMore={moreStatuses} />}
                </div>
              )}
              {life}
            </div>
          )}
          {action && <span key={action} className="kv-actor__action kv-thin" style={{ left: headX, bottom: above === undefined ? -headTop + 12 : Math.round(above + LIFE_LINE * place.tag + 4) }}>{action}</span>}
        </>
      )}
    </Frame>
  )
}, same)
