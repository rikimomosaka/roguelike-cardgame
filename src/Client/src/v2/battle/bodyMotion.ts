// src/Client/src/v2/battle/bodyMotion.ts
// 戦場のキャラの動き: どの動きの絵を出すか（pickMotion）と、体ごとの動き（踏み込み・のけぞり・残光の突き抜け）。
import { useLayoutEffect, useRef } from 'react'
import { usePresentationSettings } from '../../presentation'
import type { HeroAtlas } from '../../presentation/assets'
import type { CharacterDemo, CharacterMotion, SpriteSheetDemo } from '../../screens/BattleScreen'
import { atlasOf } from '../ui/heroSheets'
import type { ActorCue } from './director'
import { SPRITE, SPRITE_FOOT } from './heads'

export type Side = 'Ally' | 'Enemy'
/** 絵の 1 ドットは、舞台の 2 px。 */
export const DOT = 2
/** 絵の左上（足元の中心から）。 */
export const CANVAS = { left: -SPRITE / 2, top: -SPRITE_FOOT } as const

type Sheets = CharacterDemo['animations']
export const framesOf = (sheet: SpriteSheetDemo | undefined): HeroAtlas | undefined => atlasOf(sheet && { atlas: sheet.atlas, frames: sheet.frameCount })
export const ATTACKS = ['attack', 'attackAlt', 'attackThird'] as const

/** 主人公の動きの絵を選ぶ（優先: 倒れた → 被弾 → 技 → カード・攻撃 → 目を閉じる / 待機）。動かない絵は選ばない。 */
export function pickMotion(sheets: Sheets, state: {
  dead: boolean; still: boolean; act: ActorCue | null; hurt: boolean; phase: CharacterDemo['phase']
}): CharacterMotion | null {
  if (!sheets) return null
  const wanted: CharacterMotion[] = []
  const { act } = state
  if (state.dead) wanted.push('down')
  if (state.hurt && !state.still) wanted.push('hurt')
  if (act?.kind === 'ultimate') wanted.push('skill')
  if (act?.kind === 'tactical') wanted.push(...(state.phase === 'motion' ? ['tacticalReturn', 'tactical', 'skill'] as const : ['tactical', 'skill'] as const))
  if (act?.kind === 'attack' || act?.kind === 'brandish') {
    const cycle = ATTACKS.filter(motion => framesOf(sheets[motion]))
    // 構えは、使うたびに違う攻撃の振り上げを見せる。
    if (cycle.length > 0) wanted.push(cycle[(act.kind === 'attack' ? act.strike ?? 0 : act.key) % cycle.length])
  }
  if (act?.kind === 'cast' || act?.kind === 'guard') wanted.push(act.kind)
  if (state.still) return wanted.find(motion => framesOf(sheets[motion])) ?? (sheets.still ? 'still' : null)
  return [...wanted, 'idle' as const].find(motion => framesOf(sheets[motion])) ?? null
}

// ---------------------------------------------------------------- 体ごとの動き

export type Plan = { frames: Keyframe[]; ms: number }
const contactOf = (cue: ActorCue) => cue.contactMs ? Math.min(0.8, Math.max(0.1, cue.contactMs / cue.ms)) : 0.4

/**
 * 残光の攻撃: 相手を突き抜けて、向こう側で消え、元の場所へ戻る。2 撃目は、向こう側から戻りながら斬る。
 * dash = 相手までの横の距離（右が正）、alpha = 濃さ（残像は薄い）。
 */
export function dashFrames(cue: ActorCue, dash: number, alpha = 1, image?: string): Plan {
  const at = contactOf(cue)
  const beyond = dash + Math.sign(dash) * 132
  // 盾や利き手が入れ替わらないよう、新しい3クラスは残像も毎回正面から入る。
  const faceForward = /\/actors\/heroes\/(?:guardian|tactician|enhancer)_/.test(image ?? '')
  const back = !faceForward && (cue.strike ?? 0) % 2 === 1
  const move = (x: number, turned: boolean) => `translate(${Math.round(x / DOT) * DOT}px, 0) scaleX(${turned ? -1 : 1})`
  const end = Math.min(0.94, at + 0.24)
  return {
    ms: cue.ms,
    frames: back
      ? [
        { transform: move(beyond, true), opacity: 0, offset: 0 },
        { transform: move(beyond, true), opacity: alpha, offset: 0.06, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
        { transform: move(dash, true), opacity: alpha, offset: at, easing: 'cubic-bezier(0.1, 0.6, 0.3, 1)' },
        { transform: move(0, true), opacity: alpha, offset: end },
        { transform: move(0, false), opacity: alpha, offset: Math.min(0.96, end + 0.01) },
        { transform: move(0, false), opacity: alpha === 1 ? 1 : 0, offset: 1 },
      ]
      : [
        { transform: move(0, false), opacity: alpha, offset: 0, easing: 'cubic-bezier(0.7, 0, 0.9, 0.4)' },
        { transform: move(dash, false), opacity: alpha, offset: at, easing: 'cubic-bezier(0.1, 0.6, 0.3, 1)' },
        { transform: move(beyond, false), opacity: alpha, offset: end },
        { transform: move(beyond, false), opacity: 0, offset: Math.min(0.96, end + 0.05) },
        { transform: move(0, false), opacity: 0, offset: Math.min(0.97, end + 0.06) },
        { transform: move(0, false), opacity: alpha === 1 ? 1 : 0, offset: 1 },
      ],
  }
}

/** 体ごとの動き（踏み込み・のけぞり）。動きを止めている時は何もしない。ドットがにじむので、回転はさせない。 */
export function bodyFrames(cue: ActorCue, side: Side, hasSheets: boolean, swarms: boolean, dash: number | null, image?: string): Plan | null {
  const braced = image?.includes('/actors/heroes/guardian_baldo/')
  const forward = side === 'Enemy' ? -1 : 1
  const at = contactOf(cue)
  const move = (x: number, y = 0, rest = '') => `translate(${Math.round(x * forward / DOT) * DOT}px, ${y}px) ${rest}`
  switch (cue.kind) {
    case 'attack': {
      if (dash !== null) return dashFrames(cue, dash, 1, image)
      const reach = hasSheets ? 44 : cue.heavy ? 110 : 82
      return {
        ms: cue.ms,
        frames: [
          { transform: move(0), offset: 0, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' },
          { transform: move(cue.strike ? reach * 0.3 : -16, 0, hasSheets ? '' : 'scale(1.05, 0.95)'), offset: at * 0.55, easing: 'cubic-bezier(0.7, 0, 0.9, 0.5)' },
          { transform: move(reach, 0, hasSheets ? '' : 'scale(1.08, 0.94)'), offset: at, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
          { transform: move(reach * 0.86), offset: Math.min(0.92, at + 0.14), easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
          { transform: move(0), offset: 1 },
        ],
      }
    }
    // 得物を構える: 半歩踏み出して、戻る。
    case 'brandish':
      return {
        ms: cue.ms,
        frames: hasSheets
          ? [{ transform: move(0), easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }, { transform: move(18), offset: 0.3 }, { transform: move(18), offset: 0.66, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' }, { transform: move(0) }]
          : [
            { transform: move(0), easing: 'cubic-bezier(0.4, 0, 0.6, 1)' }, { transform: move(-10, 0, 'scale(1.06, 0.93)'), offset: 0.22, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
            { transform: move(26, -10, 'scale(0.98, 1.05)'), offset: 0.5 }, { transform: move(22), offset: 0.7, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' }, { transform: move(0) },
          ],
      }
    case 'act':
    case 'tactical':
    case 'ultimate':
    case 'cast':
    case 'guard':
      if (hasSheets) return null
      if (cue.kind === 'guard') {
        return {
          ms: Math.max(260, cue.ms * 0.8),
          frames: [{ transform: move(0) }, { transform: move(-8, 0, 'scale(1.09, 0.9)'), offset: 0.22 }, { transform: move(-8, 0, 'scale(1.09, 0.9)'), offset: 0.6 }, { transform: move(0) }],
        }
      }
      return {
        ms: Math.max(260, cue.ms * 0.8),
        frames: [{ transform: move(0) }, { transform: move(0, 0, 'scale(1.05, 0.93)'), offset: 0.18 }, { transform: move(6, cue.kind === 'ultimate' ? -40 : -18, 'scale(0.98, 1.04)'), offset: 0.45 }, { transform: move(0) }],
      }
    case 'hurt': {
      const push = braced ? 0 : cue.heavy ? -26 : -14
      return {
        ms: cue.heavy ? 460 : 320,
        frames: [
          { transform: move(0), filter: 'brightness(3) saturate(0.1)', easing: 'steps(2)' },
          { transform: move(push), filter: 'brightness(2.4) saturate(0.3)', offset: 0.16, easing: 'steps(2)' },
          { transform: move(push * -0.35), filter: 'none', offset: 0.44, easing: 'steps(2)' },
          { transform: move(push * 0.24), offset: 0.7, easing: 'steps(2)' },
          { transform: move(0), filter: 'none' },
        ],
      }
    }
    case 'block':
      if (braced) return null
      return { ms: 220, frames: [{ transform: move(0) }, { transform: move(-8), offset: 0.3 }, { transform: move(0) }] }
    case 'arrive':
      return swarms ? null : { ms: Math.min(420, cue.ms), frames: [{ opacity: 0 }, { opacity: 1 }] }
  }
}

export function useBodyMotion(cue: ActorCue | null, side: Side, hasSheets: boolean, dash: number | null = null, image?: string) {
  const ref = useRef<HTMLDivElement>(null)
  const { effectiveMotionLevel: level, flashesEnabled } = usePresentationSettings()
  useLayoutEffect(() => {
    const body = ref.current
    if (!cue || !body?.animate || level === 'off') return
    const plan = bodyFrames(cue, side, hasSheets, level === 'full', level === 'full' ? dash : null, image)
    if (!plan) return
    // 動きを控えめにしている時は、飛び込みやのけぞりの幅を出さず、光だけを残す。閃光を止めている時は、体を白く光らせない。
    const frames = plan.frames.map(({ transform, filter, ...rest }) => ({
      ...rest, ...(transform && { transform: level === 'reduced' ? 'none' : transform }), ...(filter && flashesEnabled && { filter }),
    }))
    const animation = body.animate(frames, { duration: plan.ms, easing: 'linear' })
    return () => animation.cancel()
    // cue は key ごとに 1 度だけ動かす（中身が同じ拍で作り直されても、動き直さない）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.key, cue?.kind, level, image])
  return ref
}
