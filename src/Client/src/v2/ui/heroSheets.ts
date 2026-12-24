// src/Client/src/v2/ui/heroSheets.ts
// 主人公の動きの絵を、「こまの表」として読む。共有の 1 枚（battle.png）を使う人と、動きごとに横へ並べた絵の人がいる。
// どちらも HeroAtlasImage で送れる形にそろえる。1 こまだけの絵は、動きの無い絵とみなす（体ごと動かす）。
import { ACTOR_CANVAS, actorSheet, heroMotions, type ActorKind, type HeroAtlas } from '../../presentation/assets'

type Sheet = { atlas?: HeroAtlas; frames: number }

// 同じ表は、いつも同じ物を返す（作り直すと、動きが初めからになる）。
const strips = new Map<number, HeroAtlas>()

function strip(frames: number): HeroAtlas | undefined {
  if (frames < 2) return undefined
  const known = strips.get(frames)
  if (known) return known
  const made: HeroAtlas = { size: ACTOR_CANVAS.size, columns: frames, indices: Array.from({ length: frames }, (_, index) => index) }
  strips.set(frames, made)
  return made
}

/** まだゲームに出ていない主人公の、仮の立ち絵（紹介の画面だけに出る。作るのは tools/art-pipeline/v2-stand.mjs）。正式なドット絵が入ったら外す。 */
const STAND_IN: Readonly<Record<string, string>> = { enhancer_ceres: '/assets/v2/actors/enhancer_ceres.png' }
/** 立ち絵 1 枚。 */
export const standSheet = (kind: ActorKind, id: string): string => (kind === 'heroes' ? STAND_IN[id] : undefined) ?? actorSheet(kind, id, 'stand')

/** 送れるこまの表。動かない絵なら undefined。 */
export const atlasOf = (sheet: Sheet | undefined): HeroAtlas | undefined => sheet && (sheet.atlas ?? strip(sheet.frames))

/** 戦闘の外で立つ主人公の、動きの絵。送るこまが無い動きは待機で代え、待機も無ければ null（立ち絵 1 枚の人）。 */
export function heroSheet(id: string, motion = 'idle'): { src: string; atlas: HeroAtlas; motion: string; durationMs: number; loop: boolean } | null {
  const motions = heroMotions(id)
  for (const name of motion === 'idle' ? ['idle'] : [motion, 'idle']) {
    const info = motions?.[name]
    const atlas = atlasOf(info)
    if (info && atlas) return { src: actorSheet('heroes', id, info.atlas ? 'battle' : name), atlas, motion: name, durationMs: info.durationMs, loop: info.loop }
  }
  return null
}

const raised = new WeakMap<HeroAtlas, HeroAtlas>()

/** 攻撃の絵のうち、得物を振り上げる所までを行って戻る（アタックのカードを予約した時の構え）。 */
export function brandishOf(attack: HeroAtlas): HeroAtlas {
  const known = raised.get(attack)
  if (known) return known
  const up = attack.indices.slice(0, Math.round(attack.indices.length * 0.36) + 1)
  const top = up[up.length - 1]
  const made: HeroAtlas = { size: attack.size, columns: attack.columns, indices: [...up, top, top, ...up.slice(0, -1).reverse()] }
  raised.set(attack, made)
  return made
}
