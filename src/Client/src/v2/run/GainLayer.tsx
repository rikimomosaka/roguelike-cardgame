// src/Client/src/v2/run/GainLayer.tsx
// イベントで手に入れたレリック・ポーションを、画面の中央で見せてから、上の帯へ飛ばす。失った時は、ドットに崩れて消える。
// 押せばすぐ閉じる。いくつもある時は、RunScreen が 1 つずつ順に出す。
import { useCallback, useEffect, useRef, useState } from 'react'
import { CardDesc } from '../../components/CardDesc'
import { PackShape } from '../../components/Tooltip'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { usePresentationSettings } from '../../presentation'
import { potionIcon, relicIcon } from '../../presentation/assets'
import { Cry } from '../fx/Cry'
import { FxCanvas } from '../fx/FxCanvas'
import { cardLuck, cheer, LUCK_CUE, LUCK_TONE, relicLuck } from '../fx/luck'
import { MagicCircle } from '../fx/MagicCircle'
import type { PixelFx } from '../fx/pixelFx'
import { Rays } from '../fx/Rays'
import { SwarmCanvas } from '../fx/SwarmCanvas'
import { prepareFlight } from '../ui/flight'
import { useKvSound } from '../ui/kvHooks'
import { PixelItem } from '../ui/PixelItem'
import { stageRect } from '../ui/stageRect'
import { useTimers } from '../ui/useTimers'
import type { Gain } from './gains'

/** 絵の 1 ドットを、舞台の何 px で出すか（32 ドットの絵）。 */
const DOT = 5
/** ドットが集まって形になるまでと、形になってから勝手に閉じるまで。 */
const GATHER_MS = 640
const STAY_MS = 3600
const LOST_MS = 2000

export function GainLayer({ gain, onDone }: { gain: Gain; onDone: () => void }) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const timers = useTimers()
  const { catalog: relics } = useRelicCatalog()
  const { catalog: potions } = usePotionCatalog()
  const { names: cardNames } = useCardCatalog()
  const fxRef = useRef<PixelFx | null>(null)
  const itemRef = useRef<HTMLSpanElement>(null)
  const { kind, id, lost } = gain
  const relic = kind === 'relic' ? relics?.[id] : undefined
  const potion = kind === 'potion' ? potions?.[id] : undefined
  const luck = kind === 'relic' ? relicLuck(relic?.rarity) : cardLuck(potion?.rarity)
  const src = kind === 'relic' ? relicIcon(id) : potionIcon(id)
  const name = relic?.name ?? potion?.name ?? id
  const text = relic?.effectText || relic?.description || potion?.description || ''
  const word = `${kind === 'relic' ? 'レリック' : 'ポーション'}を${lost ? '失った' : '手に入れた'}`
  const [here, setHere] = useState(motion !== 'full' || lost)

  // 手に入れた物は、閉じる時に上の帯へ飛んで入る。
  const close = useCallback(() => {
    if (!lost) prepareFlight(itemRef.current?.querySelector('img'), motion)(kind === 'relic' ? 'relics' : 'pack')
    onDone()
  }, [kind, lost, motion, onDone])

  useEffect(() => {
    if (lost) {
      sound.se('remove')
      timers.after(LOST_MS, close)
      return timers.clear
    }
    const wait = motion === 'full' ? GATHER_MS : 0
    if (wait) sound.se('gather', { volume: 0.8 })
    timers.after(wait, () => {
      setHere(true)
      sound.se('relic')
      if (luck > 0) sound.se(LUCK_CUE[luck], { volume: 0.8 })
      if (luck === 3) sound.se('jackpot')
      if (!itemRef.current) return
      const { left, top } = stageRect(itemRef.current)
      cheer(fxRef.current, { x: left, y: top }, luck, { motion, size: 130 })
    })
    timers.after(wait + STAY_MS, close)
    return timers.clear
  }, [close, lost, luck, motion, sound, timers])

  return (
    <button type="button" className="kv-change kv-boon" data-kind={kind} data-lost={lost ? 'true' : undefined} data-kv-sound="off" onClick={close} aria-label={`${word}：${name}。閉じる`}>
      <MagicCircle tone={lost ? 'wine' : LUCK_TONE[luck]} radius={190} spin={lost ? -0.6 : 0.6} className="kv-boon__circle" />
      <span ref={itemRef} className="kv-boon__item">
        {here && !lost && <Rays luck={luck} radius={250 + luck * 30} />}
        {lost && motion === 'full'
          ? <SwarmCanvas src={src} size={32} mode="scatter" ms={900} dot={DOT} delay={420} light={[214, 62, 116]} style={{ left: -16 * DOT, top: -16 * DOT }} />
          : <PixelItem src={src} scale={DOT} summon />}
        {here && !lost && <Cry luck={luck} className="kv-boon__cry" />}
      </span>
      <FxCanvas engineRef={fxRef} />
      {here && (
        <span className="kv-boon__page kv-win">
          <b>{name}</b>
          {potion?.shape && <span className="kv-boon__spec"><PackShape shape={potion.shape} /></span>}
          <span className="kv-boon__desc"><CardDesc text={text} cardNames={cardNames} compress={false} /></span>
        </span>
      )}
      <span className="kv-boon__word kv-ribbon" data-tone={lost ? undefined : 'gold'} role="status">{word}</span>
    </button>
  )
}
