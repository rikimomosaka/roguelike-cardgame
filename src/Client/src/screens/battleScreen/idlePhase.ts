/**
 * 待機中の上下の動き（敵・召喚の静止画の揺れ、主人公の待機シート）を枠ごとにずらす割合（0〜1）。
 * 並んだ敵・味方が揃って上下すると不自然なので、隣同士で周期が大きく離れるよう黄金比で散らす。
 * 敵側と味方側でも始点を変える。CSS の --idle-phase に入れ、周期 × この割合だけ先から再生する。
 */
export function idlePhaseFor(side: 'player' | 'enemy', slotIndex: number): number {
  const base = side === 'enemy' ? 0.31 : 0
  const phase = (base + slotIndex * 0.618) % 1
  return Math.round(phase * 1000) / 1000
}
