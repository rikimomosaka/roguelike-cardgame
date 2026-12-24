// src/Client/src/v2/fx/glow.ts
// 技の光の色（Tone）ごとの、世界の景色を照らす光の色。
import { LIGHTS } from '../world/world'
import type { Rgb } from '../world/worldEngine'
import type { Tone } from './plot'

export const GLOW: Readonly<Record<Tone, Rgb>> = {
  crystal: LIGHTS.crystal, gold: LIGHTS.gold, leaf: LIGHTS.leaf, violet: LIGHTS.violet, fire: LIGHTS.fire, ruby: LIGHTS.blood, silver: LIGHTS.white,
  poison: [0.7, 1, 0.3], scarlet: [1, 0.36, 0.2], rose: [1, 0.42, 0.74], teal: [0.2, 0.95, 0.86], amber: [1, 0.6, 0.2],
  azure: [0.3, 0.55, 1], blood: [1, 0.2, 0.26], wine: [0.95, 0.25, 0.55],
}
