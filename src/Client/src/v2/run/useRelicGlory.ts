// src/Client/src/v2/run/useRelicGlory.ts
// 層の始まりのレリックを決めた時の光。足元に魔法陣が開いて光が立ち、見せ終えたら、上の帯へ飛ばす用意をして返す。
// 本物のランと、チュートリアルの両方で使う（選ばなかった物が崩れるのは RelicChoice）。
import { useCallback, useRef, useState } from 'react'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { usePresentationSettings } from '../../presentation'
import { cheer, LUCK_CUE, relicLuck, type Luck } from '../fx/luck'
import type { PixelFx } from '../fx/pixelFx'
import { prepareFlight, type Launch } from '../ui/flight'
import { useKvSound } from '../ui/kvHooks'
import { stageRect } from '../ui/stageRect'
import { GLORY_MS } from './gloryBeats'

export function useRelicGlory() {
  const sound = useKvSound()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { catalog } = useRelicCatalog()
  const fxRef = useRef<PixelFx | null>(null)
  const [taken, setTaken] = useState<string | null>(null)

  const glorify = useCallback(async (relicId: string): Promise<Launch> => {
    const stand = document.querySelector('.kv-stand[aria-pressed="true"]')
    const icon = () => stand?.querySelector('.kv-item > img')
    // 旅の最初の 1 つは、ふつうの物でも、よい物の光で迎える。
    const luck = Math.max(1, relicLuck(catalog?.[relicId]?.rarity)) as Luck
    setTaken(relicId)
    sound.se(LUCK_CUE[luck], { volume: 0.7 })
    const item = icon()
    const air = stand?.querySelector('.kv-stand__air')
    if (item && air) {
      const { left, top, width, height } = stageRect(item)
      const ground = stageRect(air)
      const feet = { x: left + width / 2, y: ground.top + ground.height - 18 }
      if (motion === 'full') {
        fxRef.current?.circle(feet, { tone: 'gold', radius: 128, life: GLORY_MS.full + 40 })
        fxRef.current?.pillar(feet, { tone: 'gold', width: 150, height: 420, life: GLORY_MS.full + 40 })
      }
      cheer(fxRef.current, { x: feet.x, y: top + height / 2 }, luck, { motion, tone: 'gold', size: 96 })
    }
    await new Promise(resolve => { window.setTimeout(resolve, GLORY_MS[motion]) })
    return prepareFlight(icon(), motion)
  }, [catalog, motion, sound])

  /** 決められなかった時は、元の並びに戻す。 */
  const release = useCallback(() => setTaken(null), [])

  return { fxRef, taken, glorify, release }
}
