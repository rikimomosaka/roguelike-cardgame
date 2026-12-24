// src/Client/src/v2/fx/auraPaint.ts
// 位相のあるキャラの、足元の気配を 1 こま分だけ打つ計算。
// 静 = 水面の輪がゆっくり広がり、光の粒が昇る。動 = 足元を囲む炎が揺れ、火の粉が舞い上がる。
// 形は時刻（ms）だけで決まる。体の後ろ（back）と足元の手前（front）を別々に打っても、いつもそろう。座標はドット。
import { hoop, put, sift, speck, TONE, type Field } from './plot'

export type AuraPhase = 'calm' | 'motion'
export type AuraLayer = 'back' | 'front'

/** 足元より上と下に取る高さ（ドット）。 */
export const AURA_UP = 74
export const AURA_DOWN = 20
/** 輪の、縦のつぶれ。 */
const FLAT = 0.27

const wild = (n: number) => {
  const value = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return value - Math.floor(value)
}

const RIPPLE_MS = 3000
const RIPPLES = 3
const MOTES = 11

function calm(field: Field, layer: AuraLayer, cx: number, ground: number, half: number, ms: number) {
  const [shine, light, body, deep] = TONE.azure
  // 輪の奥の半分は体の後ろ、手前の半分は体の前。
  const arc = layer === 'back' ? { from: Math.PI, to: Math.PI * 2 } : { from: 0, to: Math.PI }
  for (let i = 0; i < RIPPLES; i++) {
    const t = (ms / RIPPLE_MS + i / RIPPLES) % 1
    const r = half * (0.42 + t * 0.8)
    const keep = Math.min(1, t * 5) * (1 - t) * 1.5
    hoop(field, cx, ground, r, r * FLAT, t < 0.34 ? light : body, { keep, ...arc })
    hoop(field, cx, ground + 1, r - 2, (r - 2) * FLAT, deep, { keep: keep * 0.8, ...arc })
  }
  if (layer === 'front') return
  for (let i = 0; i < MOTES; i++) {
    const span = 2600 + wild(i) * 1900
    const p = (ms / span + wild(i * 3 + 1)) % 1
    const x = cx + (wild(i * 5 + 2) * 2 - 1) * half * 1.05 + Math.sin(p * 5 + i) * 3
    const y = ground - 4 - p * (AURA_UP - 12)
    const fade = Math.min(1, p * 6, (1 - p) * 3)
    if (fade < 0.2) continue
    // 瞬く粒は、十字に開く。
    if (Math.floor(ms / 140 + i * 2) % 5 === 0) {
      put(field, x - 1, y, light)
      put(field, x + 1, y, light)
      put(field, x, y - 1, light)
      put(field, x, y + 1, light)
      put(field, x, y, shine)
    } else speck(field, x, y, fade > 0.7 && i % 3 === 0 ? 2 : 1, i % 2 ? light : body)
  }
}

const TONGUES = 26
const EMBERS = 13

function motion(field: Field, layer: AuraLayer, cx: number, ground: number, half: number, ms: number) {
  const [shine, light, body, deep] = TONE.scarlet
  for (let i = 0; i < TONGUES; i++) {
    const angle = (i / TONGUES) * Math.PI * 2 + wild(i) * 0.16
    const depth = Math.sin(angle)
    if (depth < 0 !== (layer === 'back')) continue
    const x0 = cx + Math.cos(angle) * half
    const y0 = ground + depth * half * FLAT
    const beat = 0.5 + 0.5 * Math.sin(ms / (120 + wild(i * 7) * 90) + i * 2.1)
    // 奥の炎ほど高く、手前は足元だけ（体を隠さない）。
    const tall = (layer === 'back' ? 15 + wild(i * 3) * 17 : 5 + wild(i * 3) * 6) * (0.62 + beat * 0.5)
    const wide = layer === 'back' ? 3.4 : 2.4
    for (let k = 0; k < tall; k++) {
      const u = k / tall
      const reach = wide * (1 - u) ** 0.8
      const sway = Math.sin(ms / 170 + k * 0.42 + i * 1.7) * u * 3
      for (let dx = -reach; dx <= reach; dx++) {
        const near = 1 - Math.abs(dx) / (reach + 0.6)
        const heat = near * (1 - u * 0.86)
        const color = heat > 0.74 ? shine : heat > 0.5 ? light : heat > 0.24 ? body : deep
        sift(field, x0 + sway + dx, y0 - k, color, 1.16 - u * 0.74)
      }
    }
  }
  if (layer === 'front') return
  for (let i = 0; i < EMBERS; i++) {
    const span = 900 + wild(i * 11) * 900
    const p = (ms / span + wild(i * 13 + 4)) % 1
    const x = cx + (wild(i * 17 + Math.floor(ms / span + wild(i * 13 + 4)) * 3) * 2 - 1) * half * 1.05 + Math.sin(p * 7 + i) * 5
    const y = ground - 6 - p * (AURA_UP - 10)
    if (p < 0.88) speck(field, x, y, p < 0.4 && i % 3 === 0 ? 2 : 1, p < 0.3 ? light : p < 0.65 ? body : deep)
  }
}

export function paintAura(field: Field, { phase, layer, half, ms }: { phase: AuraPhase; layer: AuraLayer; half: number; ms: number }) {
  const paint = phase === 'calm' ? calm : motion
  paint(field, layer, field.width / 2, AURA_UP, half, ms)
}
