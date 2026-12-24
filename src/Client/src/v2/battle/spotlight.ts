// src/Client/src/v2/battle/spotlight.ts
// 記録の窓で選んだ物を、戦場の中で光らせる（見た目は styles/battle.css の [data-kv-lit]）。
// どれも個体の番号で探す。倒れた敵や、もう手札に無い札は、同じ名前の別の物を代わりに光らせない。
import { stageRect } from '../ui/stageRect'

export type Light = { actorId: string | null; cardId: string | null; relicId: string | null }

/** 手札の札が、窓の上の端から頭を出す高さ（舞台の px）。 */
const PEEK = 104

const byData = (selector: string, key: string, value: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(({ dataset }) => dataset[key] === value) ?? null

/** 光らせる。戻り値を呼ぶと、元に戻る。top = 窓の上の端（札は、窓に隠れない高さまで持ち上げる）。 */
export function shine({ actorId, cardId, relicId }: Light, top: number): () => void {
  const actor = actorId === null ? null : byData('.kv-actor:not([data-dead])', 'actorId', actorId)
  const card = cardId === null ? null : byData('.kv-hand__slot', 'instanceId', cardId)
  const relic = relicId === null ? null : byData('.kv-head__relics .kv-relic', 'relicId', relicId) ?? document.querySelector<HTMLElement>('.kv-head__more')
  const lit = [actor, card, relic].flatMap(element => element ?? [])
  lit.forEach(element => { element.dataset.kvLit = 'true' })
  const face = card?.querySelector('.kv-hand__card')
  if (card && face) card.style.translate = `0 ${Math.round(Math.min(0, top - PEEK - stageRect(face).top))}px`
  const field = actor?.closest<HTMLElement>('.kv-battle')
  if (field) field.dataset.kvShine = 'true'
  return () => {
    lit.forEach(element => { delete element.dataset.kvLit })
    if (card) card.style.translate = ''
    if (field) delete field.dataset.kvShine
  }
}
