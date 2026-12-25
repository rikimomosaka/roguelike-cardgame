// 戦場のキャラの重なり（styles/battle.css）。jsdom は重なりを計算しないので、決まりを CSS の字で確かめる。
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/v2/styles/battle.css', 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '')
/** その名前だけを選ぶ規則の z-index（無ければ null）。 */
const zOf = (selector: string): number | null => {
  const bodies = [...css.matchAll(/^([^{}@/\s][^{}]*?)\s*\{([^}]*)\}/gm)].filter(([, head]) => head.split(',').map(part => part.trim()).includes(selector)).map(([, , body]) => body)
  const found = bodies.map(body => /(?:^|;)\s*z-index:\s*(-?\d+)/.exec(body)).find(Boolean)
  return found ? Number(found[1]) : null
}

describe('キャラの重なり', () => {
  it('地面に置く物（足元の光・影・魔法陣）は、どのキャラの体よりも奥。倒れた人よりも奥で、光 → 影 → 魔法陣の順に重ねる', () => {
    // キャラの枠は重なりの層を作らない（作ると、足元の物はその人の中でしか奥へ行けず、後に描く人の魔法陣が、隣の人の体の手前に出る）。
    expect(zOf('.kv-actor')).toBeNull()
    const fallen = zOf('.kv-actor[data-dead]')!
    const floor = ['.kv-actor__stand', '.kv-actor__shadow', '.kv-actor__circle'].map(zOf)
    expect(floor.every(z => z !== null && z < fallen), String(floor)).toBe(true)
    expect(floor).toEqual([...floor].sort((a, b) => a! - b!))
  })
})
