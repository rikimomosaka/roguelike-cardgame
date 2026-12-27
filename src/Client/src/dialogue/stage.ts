import type { ArtTheme } from '../presentation/presentationSettings'
import { standingImage } from '../presentation/assets'
import type { DialogueActor, DialogueScene, DialogueSide } from './types'

/**
 * 立ち絵の持ち上げ量（px）。会話では顔の高さがそろって見えるように、キャラごとに上下をずらす
 * （シオンは腰を落とした構えなので、足元でそろえると頭が下がりすぎる）。
 */
// シオンの目は y=297。初版の目の高さ（357 − 84）を会話と旧 UI の奥義で保つ。
const ACTOR_LIFT: Record<string, number> = { striker_shion: 24 }

/** 立ち絵の下端の位置（px）。下半身は画面の外へ出してよい。 */
export function actorBottom(actorId: string): number {
  return -190 + (ACTOR_LIFT[actorId] ?? 0)
}

/** 立ち絵の画像（きれいな絵があればそれ。表情差分がドット絵しか無い表情はドット絵）。 */
export function standingSrc(actorId: string, expression: string | undefined, theme?: ArtTheme) {
  return standingImage(actorId, expression, theme)
}

export type StagedActor = DialogueActor & { side: DialogueSide; expression?: string }

/** index 行目を表示している時の、各位置の立ち絵（人と表情）。前の行の入れ替え・表情を引き継ぐ。 */
export function stageAt(scene: DialogueScene, index: number): Partial<Record<DialogueSide, StagedActor>> {
  const staged: Partial<Record<DialogueSide, StagedActor>> = {}
  for (const side of ['left', 'right', 'center'] as const) {
    const actor = scene.cast[side]
    if (actor) staged[side] = { ...actor, side, expression: actor.expression }
  }
  for (let i = 0; i <= index && i < scene.lines.length; i++) {
    const line = scene.lines[i]
    const current = staged[line.side]
    if (line.actor) staged[line.side] = { ...line.actor, side: line.side, expression: line.actor.expression }
    else if (!current) continue
    if (line.expression) staged[line.side] = { ...staged[line.side]!, expression: line.expression }
  }
  return staged
}

/** 話している人の名前（その位置に人がいなければ空）。 */
export function speakerName(scene: DialogueScene, index: number): string {
  const line = scene.lines[index]
  return line ? stageAt(scene, index)[line.side]?.name ?? '' : ''
}
