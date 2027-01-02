// src/Client/src/v2/battle/Controls.tsx
// 戦闘の操作まわり。左: エナジーの器・戦技と奥義・ゲージ・山札。右: READY・AUTO・除外と捨札。
// コンボの数は Combo.tsx、バックパックと収納済みの品は PackShelf.tsx。
import { useMemo, useState, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent, type TouchEvent } from 'react'
import type { BattleStateDto, CombatActorDto } from '../../api/types'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { battleIcon } from '../../presentation/assets'
import { COMBO_GAUGE_DESCRIPTION, COMBO_GAUGE_MAX } from '../../screens/battleScreen/comboSkillPresentation'
import { ENERGY_CARRYOVER_DESCRIPTION, formatEnergyTooltipStatusLine } from '../../screens/battleScreen/energyPresentation'
import type { HeroTheme } from '../ui/heroThemes'
import { usePressQuietTip } from '../ui/kvHooks'
import { PixelNumber } from '../ui/PixelNumber'
import type { CardConditionView } from '../../components/cardLines'
import { gaugeSlots, gaugeSpend, gaugeTicks, heroOf, type SkillView } from './battleModel'
import { Chains } from './Chains'
import { fieldLayout, type PileId, type Size } from './layout'

const at = (point: { x: number; y: number }): CSSProperties => ({ left: point.x, top: point.y })

// ---------------------------------------------------------------- 左: エナジー・戦技と奥義・ゲージ

/** キーで移ってきたフォーカスか（押した・触った時のフォーカスでは、カーソルや指が離れた後も予告が残ってしまう）。 */
const byKey = (element: Element) => {
  try { return element.matches(':focus-visible') } catch { return true }
}

type SkillProps = {
  skill: SkillView
  /** 使う人の、今の帯電（説明の「放電」の行の色）。 */
  charge: number | null
  onUse: (id: SkillView['id']) => void
  /** カーソルを合わせた・フォーカスした・指で押さえている間、その技（離れたら null）。ゲージに、使うと減る分を出す。 */
  onAim: (id: SkillView['id'] | null) => void
  hotkey?: string
}

function SkillButton({ skill, charge, onUse, onAim, hotkey }: SkillProps) {
  const { reason } = skill
  const conditions = useMemo<CardConditionView>(() => ({ charge, unmet: skill.unmet === true }), [charge, skill.unmet])
  const tip = usePressQuietTip(useMemo<TooltipContent>(() => ({
    name: `${skill.kind}「${skill.name}」`,
    statusLine: [`ゲージ ${skill.gaugeCost}`, skill.energyCost > 0 ? `エナジー ${skill.energyCost}` : '', reason ? `(${reason})` : ''].filter(Boolean).join(' '),
    desc: skill.description, conditions,
  }), [conditions, reason, skill.description, skill.energyCost, skill.gaugeCost, skill.kind, skill.name]))
  // 説明のポップと同じ時に、ゲージの予告も出す。指では、押さえている間だけ。
  const aim = {
    onMouseEnter: (event: MouseEvent) => { tip.onMouseEnter(event); onAim(skill.id) },
    onMouseLeave: () => { tip.onMouseLeave(); onAim(null) },
    onFocus: (event: FocusEvent<HTMLElement>) => { tip.onFocus(event); if (byKey(event.currentTarget)) onAim(skill.id) },
    onBlur: (event: FocusEvent<HTMLElement>) => { tip.onBlur(event); onAim(null) },
    onTouchStart: (event: TouchEvent) => { tip.onTouchStart(event); onAim(skill.id) },
    onTouchEnd: () => { tip.onTouchEnd(); onAim(null) },
    onTouchCancel: () => { tip.onTouchCancel(); onAim(null) },
    // 指を離した後に届く、にせのマウスの動きでは出さない。
    onPointerLeave: (event: PointerEvent) => { if (event.pointerType !== 'mouse') onAim(null) },
  }
  return (
    <button type="button" className="kv-skill" {...tip} {...aim} data-skill={skill.id} data-usable={hotkey && reason === null ? 'true' : undefined} data-due={skill.note && reason === null ? 'true' : undefined} data-sealed={skill.sealed ? 'true' : undefined}
      aria-disabled={!hotkey || reason !== null ? true : undefined} aria-label={`${skill.kind}「${skill.name}」 ゲージ${skill.gaugeCost}${reason ? ` ${reason}` : skill.note ? ` ${skill.note}` : ''}`}
      aria-keyshortcuts={hotkey} onClick={() => onUse(skill.id)}>
      {/* 封印されている間は、板に鎖が絡む（字と数は、鎖より手前）。 */}
      {skill.sealed && <Chains shape="skill" />}
      {/* 左の座に、要るゲージの数。 */}
      <span className="kv-skill__cost" aria-hidden="true"><PixelNumber value={skill.gaugeCost} /></span>
      <span className="kv-skill__text">
        <small>{skill.kind}{skill.note && <em>{skill.note}</em>}</small>
        <span className="kv-skill__name" data-long={skill.name.length > 6 ? 'very' : skill.name.length > 5 ? 'true' : undefined}>{skill.name}</span>
      </span>
    </button>
  )
}

type PowerProps = {
  state: BattleStateDto
  skills: readonly SkillView[]
  stage: Size
  theme: HeroTheme
  onSkill: (id: SkillView['id']) => void
  /** ゲージを押すと、前のターンの増減が開く（見られる時だけ渡す）。 */
  onTrace: (() => void) | null
  /** この道具の持ち主（省くと、操作している主人公）。行動確認で、ほかの人の画面を見ている時に渡す。 */
  owner?: CombatActorDto
  /** ゲージを出さない（行動確認で、ゲージを使う戦技・奥義を持たない敵や、呼んだ仲間の画面を見ている時）。 */
  noGauge?: boolean
  /** LOG（行動の記録）のボタン。エナジーと山札の間に置く。null = 出すが、今は開けない。省く = 出さない（チュートリアル・行動確認の間）。 */
  onLog?: (() => void) | null
}

const LOG_TIP: TooltipContent = { name: 'LOG（行動の記録）', desc: '味方と敵が使ったカード・ポーション・戦技・奥義を、ターンごとに見られる。選ぶと、戦場でもう一度見せる。「前のターン」の記録も、ここから開ける。' }

/** エナジーと山札の間の「LOG」。開けない間（ターンの解決を流している間など）は、暗くして、押しても何も起きない。 */
function LogButton({ onLog }: { onLog: (() => void) | null }) {
  const tip = usePressQuietTip(onLog ? LOG_TIP : null)
  return (
    <button type="button" className="kv-logbtn" data-kv-sound={onLog ? 'on' : 'off'} {...tip} aria-label="LOG（行動の記録）" aria-disabled={onLog ? undefined : true}
      onClick={onLog ?? undefined}>LOG</button>
  )
}

export function PowerConsole({ state, skills, stage, theme, onSkill, onTrace, owner, noGauge = false, onLog }: PowerProps) {
  const { energy, energyPerTurn, comboGauge } = state
  // 二色の玉の器（シオン）は、位相がある間、その色のオーラをまとう（静 = 青、動 = 赤。battle.css の .kv-energy__aura）。器の絵そのものは、位相で変えない。
  // 行動確認でほかの人の画面を見ている間は、見ている人（owner）の位相と、その人の器で決まる。
  const actor = owner ?? heroOf(state)
  const phase = theme.kit.vessel === 'orb' ? actor?.phase : undefined
  const guards = actor?.justGuardCount ?? 0
  const keigyo = [state.hand, state.drawPile, state.discardPile, state.exhaustPile, state.summonHeld, state.powerCards]
    .some(pile => pile?.some(card => card.keigyo))
    || Object.values(state.backpack.cards ?? {}).some(card => card.keigyo)
  const aura = phase === 'calm' || phase === 'motion' ? phase : undefined
  const energyTip = useTooltipTarget(useMemo<TooltipContent>(() => ({
    name: 'エナジー', statusLine: formatEnergyTooltipStatusLine(energy, energyPerTurn), desc: ENERGY_CARRYOVER_DESCRIPTION,
  }), [energy, energyPerTurn]))
  const traced = onTrace !== null
  // 見ている技を使うと減る分。使えない技では、何も出さない。
  const [aimed, setAimed] = useState<SkillView['id'] | null>(null)
  const aim = skills.find(skill => skill.id === aimed) ?? null
  const spend = gaugeSpend(comboGauge, aim)
  // 停滞の間は増えないので、枠を今のゲージと同じ数に縮める（解けると 10 に戻る）。
  const slots = gaugeSlots(comboGauge, actor)
  const stopped = (actor?.statuses.stagnation ?? 0) > 0
  const gaugeTip = useTooltipTarget(useMemo<TooltipContent>(() => ({
    name: 'ゲージ', statusLine: `(現在${comboGauge}/${COMBO_GAUGE_MAX}${stopped ? '・停滞中' : ''})`,
    desc: `${keigyo ? `[K:keigyo]：この戦闘中のジャストガードは[N:${guards}]回。\n` : ''}戦技と奥義に使う。${COMBO_GAUGE_DESCRIPTION}${stopped ? '\n[S:stagnation]の間は増えないので、枠は今のゲージの数だけになる。' : ''}${traced ? '\n押すと、前のターンに何で増えたか・減ったかをたどれる。' : ''}`,
  }), [comboGauge, traced, keigyo, guards, stopped]))
  const gaugeText = [stopped ? '停滞中' : '', spend > 0 ? `使うと${comboGauge - spend}` : ''].filter(Boolean).join('・')
  return (
    <div className="kv-power" style={at(fieldLayout(stage).left)}>
      {/* 揺れは、器の絵ではなく、数字も入ったこの親に付ける。 */}
      <div className="kv-energy" data-empty={energy <= 0 ? 'true' : undefined} data-phase={aura} data-kv-motion="decor">
        {/* オーラは器の絵の下に敷く。転相のたびに作り直して、切り替わりの光を 1 回出す。 */}
        {aura && <i key={aura} className="kv-energy__aura" data-kv-motion="decor" aria-hidden="true" />}
        <i className="kv-energy__gem" aria-hidden="true" />
        <div className="kv-energy__num" {...energyTip} role="img" aria-label={`エナジー ${energy}/${energyPerTurn}`}>
          <PixelNumber key={energy} value={energy} dot={3} />
          <small>/{energyPerTurn}</small>
        </div>
      </div>
      {onLog !== undefined && <LogButton onLog={onLog} />}
      <div className="kv-skills" role="group" aria-label="戦技と奥義" data-kv-sound="off">
        {skills.map(skill => <SkillButton key={skill.id} skill={skill} charge={actor?.charge ?? null} onUse={onSkill} onAim={setAimed} hotkey={owner ? undefined : skill.id === 'tactical' ? 'q' : 'w'} />)}
      </div>
      {!noGauge && <div className="kv-gauge" {...gaugeTip} role="meter" aria-label="ゲージ" aria-valuemin={0} aria-valuemax={COMBO_GAUGE_MAX} aria-valuenow={comboGauge}
        data-spend={spend > 0 ? spend : undefined} data-stopped={stopped ? 'true' : undefined} aria-valuetext={gaugeText ? `${comboGauge}（${gaugeText}）` : undefined}>
        <span className="kv-gauge__head" aria-hidden="true">
          ゲージ
          {stopped && <em className="kv-gauge__stop">停滞</em>}
          {spend > 0 && <b className="kv-gauge__spend">-{spend}</b>}
          <PixelNumber key={comboGauge} value={comboGauge} tone="gold" />
        </span>
        <span className="kv-gauge__bar" aria-hidden="true" style={stopped ? { '--kv-slots': slots } as CSSProperties : undefined}>
          {gaugeTicks(comboGauge, skills, aim, slots).map((tick, index) => (
            <i key={index} data-on={tick.filled ? 'true' : undefined} data-mark={tick.mark ?? undefined} data-spend={tick.spend ? 'true' : undefined} style={{ transitionDelay: `${index * 24}ms` }} />
          ))}
        </span>
        {onTrace && <button type="button" className="kv-gauge__trace" aria-label="ゲージの前のターンの記録" onClick={onTrace} />}
      </div>}
    </div>
  )
}

// ---------------------------------------------------------------- 右: READY と AUTO

type ReadyProps = {
  stage: Size
  ready: boolean
  /** ターンの解決や AUTO を流している間。 */
  playing: boolean
  /** カードを選んでいる間など、押せない時。 */
  disabled: boolean
  /** 使えるカードが残っていない: 押すよう促す。 */
  calling: boolean
  autoReserved: boolean
  autoRunning: boolean
  /** 残った主人公が全員 CPU: READY の代わりに、ターンを進める（押せない間は false）。 */
  advance: { now: boolean } | null
  /** READY の上に出す警告（落雷でダウンする見込みの時だけ）。 */
  warning?: string | null
  onReady: () => void
  onAuto?: () => void
  /** 「演出を省略」。渡した時だけ、流している間にボタンを出す（今は渡さない。screens/battleScreen/skipButton.ts）。 */
  onSkip?: () => void
}

const ADVANCE_TIP: TooltipContent = { name: '進める', desc: '主人公は全員 CPU が操作している。このターンを進める。' }

export function TurnControls({ stage, ready, playing, disabled, calling, autoReserved, autoRunning, advance, warning = null, onReady, onAuto, onSkip }: ReadyProps) {
  const readyTip = usePressQuietTip(useMemo<TooltipContent>(() => ready
    ? { name: '解除', desc: 'READY を取り消して、カードを使える状態に戻す。' }
    : { name: 'READY', desc: 'このターンの行動を決めて、ターンを終える。予約した攻撃が順に始まる。' }, [ready]))
  const autoTip = usePressQuietTip(useMemo<TooltipContent>(() => ({
    name: 'AUTO', statusLine: autoReserved ? '(予約中)' : undefined, desc: 'このターンの残りを自動で進める。次のターンからは、また自分で操作できる。',
  }), [autoReserved]))
  const advanceTip = usePressQuietTip(ADVANCE_TIP)
  return (
    <div className="kv-turnbox" style={at(fieldLayout(stage).right)} data-kv-sound="off">
      {playing && onSkip && <button type="button" className="kv-btn kv-btn--small kv-turnbox__skip" onClick={onSkip}>演出を省略</button>}
      {calling && <i className="kv-spear kv-turnbox__call" aria-hidden="true" />}
      {warning && !playing && <p className="kv-turnbox__warn kv-thin" role="alert"><i className="kv-bolt" aria-hidden="true" />{warning}</p>}

      {/* 上の段が AUTO、下の段が READY。AUTO を出さないアカウントでも、READY は下の段のまま（上の段を空ける。場所は battle.css）。 */}
      {onAuto && <button type="button" className="kv-auto" {...autoTip} onClick={onAuto} aria-keyshortcuts="a" aria-pressed={autoReserved || autoRunning}
        aria-disabled={(disabled || ready) && !playing ? true : undefined}>
        {autoReserved ? 'AUTO 予約' : autoRunning ? 'AUTO 中' : 'AUTO'}
      </button>}
      {advance ? (
        <button type="button" className="kv-ready" {...advanceTip} onClick={onReady} aria-keyshortcuts="e" aria-disabled={advance.now ? undefined : true}>進める</button>
      ) : (
        <button type="button" className="kv-ready" {...readyTip} onClick={onReady} aria-label={ready ? '解除' : 'READY'} aria-keyshortcuts="e"
          aria-disabled={disabled ? true : undefined} data-ready={ready ? 'true' : undefined} data-calling={calling ? 'true' : undefined}>
          {ready ? '解除' : <PixelNumber value="READY" />}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- 山札・捨札・除外

const PILE_NAME: Readonly<Record<PileId, string>> = { draw: '山札', discard: '捨札', exhaust: '除外' }
const PILE_DESC: Readonly<Record<PileId, string>> = {
  draw: 'ここからカードを引く。無くなると、捨札を切り直して山札にする。',
  discard: '使ったカードと、ターンの終わりに残ったカードが置かれる。',
  exhaust: 'この戦闘ではもう使わないカードが置かれる。',
}

export function Pile({ id, count, stage, onOpen }: { id: PileId; count: number; stage: Size; onOpen?: (id: PileId) => void }) {
  const tip = usePressQuietTip(useMemo<TooltipContent>(() => ({ name: PILE_NAME[id], statusLine: `(${count}枚)`, desc: PILE_DESC[id] }), [count, id]))
  return (
    <button type="button" className="kv-pile" {...tip} data-pile={id} data-empty={count === 0 ? 'true' : undefined} style={at(fieldLayout(stage).piles[id])}
      onClick={() => onOpen?.(id)} aria-disabled={onOpen ? undefined : true} aria-label={`${PILE_NAME[id]} ${count}枚`}>
      {id === 'exhaust' ? <img src={battleIcon('pile_exhaust')} alt="" draggable={false} width={32} height={32} /> : <i className="kv-backs" data-pile={id} aria-hidden="true" />}
      <PixelNumber key={count} value={count} />
    </button>
  )
}
