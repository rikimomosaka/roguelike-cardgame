import type { BattleTheme, MotionLevel } from '../../presentation/presentationSettings'

// 舞台座標。移動中の札と手札の双方で同じ中心・角度を使う。
export function handLayout(count: number, theme: BattleTheme) {
  const center = (count - 1) / 2
  const step = Math.min(124, 520 / Math.max(1, count - 1))
  return Array.from({ length: count }, (_, i) => {
    const offset = i - center
    if (theme === 'classic') return { x: offset * 60, y: Math.abs(offset) * 6, r: offset * 7 }
    const x = offset * step
    const t = x / 260
    return { x, y: 5 * t * t, r: 3 * t }
  })
}

const flightMs = {
  classic: { center: 360, discard: 420, exhaust: 460 },
  fast: { center: 180, discard: 180, exhaust: 220 },
}

// 1回の使用開始時に固定しておき、CSS と待機処理の両方に渡す。
export function cardFlightMs(theme: BattleTheme, motion: MotionLevel, destination: 'discard' | 'exhaust') {
  const scale = motion === 'off' ? 0 : motion === 'reduced' ? 0.48 : 1
  const timing = theme === 'classic' ? flightMs.classic : flightMs.fast
  return {
    center: Math.round(timing.center * scale),
    leave: Math.round(timing[destination] * scale),
  }
}

export const PLAY_LIFT_PX = 82
