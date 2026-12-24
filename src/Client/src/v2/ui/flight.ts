// src/Client/src/v2/ui/flight.ts
// 受け取った物が、上の帯の置き場（デッキ・ゴールド・レリック・バックパック）へ飛ぶ動き。
// 写しを 1 つ作って飛ばすだけなので、元の部品は先に消えてよい。返事を待つ処理・操作の邪魔はしない。
import type { MotionLevel } from '../../presentation'
import { stageRect } from './stageRect'

export type Dock = 'deck' | 'gold' | 'relics' | 'pack'
/** onLand は、1 個着くたびに呼ばれる（何個目か・全部で何個か）。 */
export type Launch = (dock: Dock, onLand?: (index: number, many: number) => void) => void

const FLIGHT_MS = 460
const nothing: Launch = () => undefined

/** 置き場ごとの、いま飛んでいる数。着いてから数を増やす部品（useDocked.ts）が見る。 */
const flying: Record<Dock, number> = { deck: 0, gold: 0, relics: 0, pack: 0 }
const watchers = new Set<() => void>()
function count(dock: Dock, by: number) {
  flying[dock] += by
  for (const run of [...watchers]) run()
}
export const flyingTo = (dock: Dock) => flying[dock]
/** 飛び立った・着いた時に呼ぶ。返した関数でやめる。 */
export function watchFlights(run: () => void): () => void {
  watchers.add(run)
  return () => { watchers.delete(run) }
}

/** まだ飛んでいる物があるか。 */
export const anyFlying = () => document.querySelector('.kv-flyer') !== null

/**
 * 命令を送る前に、飛ばす物の姿と位置を覚えておく。受け取れたら、返した関数で行き先へ飛ばす。
 * pieces を増やすと、少しずつ遅れて何個も飛ぶ（ゴールド）。
 */
export function prepareFlight(source: Element | null | undefined, motion: MotionLevel, pieces = 1): Launch {
  const stage = source?.closest('.kv-stage')
  if (!source || !stage || motion === 'off') return nothing
  const from = stageRect(source)
  const copy = source.cloneNode(true) as HTMLElement
  // 元の部品の中での置き場所・動きは、飛ぶ箱の中では要らない。
  copy.style.left = '0'
  copy.style.top = '0'
  copy.style.animation = 'none'
  return (dock, onLand) => {
    const goal = stage.querySelector(`[data-kv-dock="${dock}"]`)
    if (!goal) return
    const to = stageRect(goal)
    const many = motion === 'full' ? pieces : 1
    count(dock, many)
    for (let index = 0; index < many; index++) {
      const box = document.createElement('div')
      box.className = 'kv-flyer'
      box.setAttribute('aria-hidden', 'true')
      box.style.left = `${from.left}px`
      box.style.top = `${from.top}px`
      box.style.width = `${from.width}px`
      box.style.height = `${from.height}px`
      box.append(copy.cloneNode(true))
      stage.append(box)
      const dx = to.left + to.width / 2 - (from.left + from.width / 2)
      const dy = to.top + to.height / 2 - (from.top + from.height / 2)
      const size = Math.min(1, 26 / Math.max(1, from.height))
      // 何個も飛ぶ時は、扇のように広がってから集まる。
      const fan = many === 1 ? 0 : (index / (many - 1) - 0.5) * 2
      const flight = box.animate([
        { transform: 'none', opacity: 1, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
        { offset: 0.28, transform: `translate(${dx * 0.06 + fan * 46}px, ${dy * 0.04 - 18 - (1 - Math.abs(fan)) * 16}px) scale(1.04)`, opacity: 1, easing: 'cubic-bezier(0.6, 0, 0.8, 0.5)' },
        { transform: `translate(${dx}px, ${dy}px) scale(${size})`, opacity: 0.35 },
      ], { duration: FLIGHT_MS, delay: index * 38, fill: 'both' })
      const land = () => {
        box.remove()
        goal.animate([{ scale: 1 }, { scale: 1.22 }, { scale: 1 }], { duration: many === 1 ? 260 : 90, easing: 'ease-out' })
        count(dock, -1)
        onLand?.(index, many)
      }
      flight.addEventListener('finish', land)
      flight.addEventListener('cancel', () => {
        box.remove()
        count(dock, -1)
      })
    }
  }
}
