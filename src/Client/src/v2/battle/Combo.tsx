// src/Client/src/v2/battle/Combo.tsx
// コンボの数。戦場の真ん中の下に「3COMBO」と出て、つながるほど大きくなる（見せ方の段と、入る大きさ・置く所は comboLook.ts）。
// 下の段に、このターンの最大（MAX）と、次につながるコスト（NEXT。問わない時は ANY）を出す。どれも、数字と同じドットの字。
// 5 つからは、虹色の字とオーラ（comboGlow.ts）になる。動きが標準でない時や、閃光を止めている時は、色を付けたまま止める。
import { useMemo } from 'react'
import type { BattleStateDto } from '../../api/types'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { usePresentationSettings } from '../../presentation'
import { formatComboDescription, formatMaxComboThisTurn } from '../../screens/battleScreen/comboPresentation'
import { PaintLoop, type Painter } from '../fx/PaintLoop'
import { PixelNumber } from '../ui/PixelNumber'
import type { ComboView } from './battleModel'
import { GLOW_DOT, GLOW_MARGIN, glowShape, paintGlow, paintRainbow, type Spot } from './comboGlow'
import { COMBO_WORD, comboSpot, type ComboLine } from './comboLook'
import { fieldLayout, type Size } from './layout'
import type { Span } from './places'

/** つながった瞬間に、オーラがふくらんで戻る速さ。 */
const POP_MS = 170

/** 虹の流れる字。 */
function RainbowText({ text, spot, still }: { text: string; spot: Spot; still: boolean }) {
  const paint = useMemo<Painter>(() => (field, _t, ms) => paintRainbow(field, spot, ms), [spot])
  return (
    <span className="kv-digits" role="img" aria-label={text}>
      <PaintLoop width={spot.dots.width} height={spot.dots.height} dot={spot.dot} ms={Infinity} paint={paint} still={still} />
    </span>
  )
}

/** 字の後ろのオーラ。 */
function Glow({ line, power, still }: { line: ComboLine; power: number; still: boolean }) {
  const shape = useMemo(() => glowShape([line.number, line.word], line.width, line.height), [line])
  const paint = useMemo<Painter>(() => (field, _t, ms) => paintGlow(field, shape, { power, ms, pop: still ? 0 : Math.exp(-ms / POP_MS) }), [power, shape, still])
  const offset = -GLOW_MARGIN * GLOW_DOT
  return <PaintLoop className="kv-combo__glow" width={shape.width} height={shape.height} dot={GLOW_DOT} ms={Infinity} paint={paint} still={still} style={{ left: offset, top: offset }} />
}

/** room = 字に空いている幅（places.ts の comboRoom）。 */
export function ComboBadge({ state, combo, room: { left, right }, stage }: { state: BattleStateDto; combo: ComboView; room: Span; stage: Size }) {
  const { effectiveMotionLevel: motion, flashesEnabled } = usePresentationSettings()
  const { comboCount, lastPlayedOrigCost, nextCardComboFreePass, maxComboThisTurn } = state
  const carryover = state.comboCarryoverPending ?? false
  const tip = useTooltipTarget(useMemo<TooltipContent>(() => ({
    name: 'コンボ', statusLine: formatMaxComboThisTurn(maxComboThisTurn),
    desc: formatComboDescription({ count: comboCount, lastPlayedOrigCost, nextCardComboFreePass, comboCarryoverPending: carryover }),
  }), [carryover, comboCount, lastPlayedOrigCost, maxComboThisTurn, nextCardComboFreePass]))
  const { count } = combo
  const on = count > 0
  const { look, line, x } = useMemo(() => comboSpot(count, { left, right }, stage), [count, left, right, stage])
  const still = motion !== 'full' || !flashesEnabled
  const at = { left: x, top: fieldLayout(stage).combo.y }
  const size = { width: line.width, height: line.height }
  const letters = (part: string, spot: Spot) => look.digits === 'rainbow'
    ? <RainbowText text={part} spot={spot} still={still} />
    : <PixelNumber value={part} dot={spot.dot} tone={look.digits} />
  return (
    <>
      {/* オーラは、人と体力を隠さないように、キャラの後ろの層に敷く。 */}
      {look.glow > 0 && (
        <div className="kv-combolight" aria-hidden="true" style={at}>
          <span className="kv-combo__main" style={size}><Glow line={line} power={look.glow} still={still} /></span>
        </div>
      )}
      <div className="kv-combo" {...tip} role="group" aria-label={`コンボ ${count}`} data-on={on ? 'true' : undefined} data-tier={on ? look.tier : undefined}
        data-idle={!on && combo.max === 0 ? 'true' : undefined} style={at}>
        <span className="kv-combo__main" aria-hidden="true" style={size}>
          <span key={count} className="kv-combo__num" style={{ left: line.number.left, top: line.number.top }}>{letters(String(count), line.number)}</span>
          <span className="kv-combo__word" style={{ left: line.word.left, top: line.word.top }}>{letters(COMBO_WORD, line.word)}</span>
        </span>
        <span className="kv-combo__sub" aria-hidden="true">
          <PixelNumber value={`MAX ${combo.max}`} />
          {combo.next !== null && <PixelNumber value={`NEXT ${combo.next === '任意' ? 'ANY' : combo.next}`} tone="gold" />}
        </span>
      </div>
    </>
  )
}
