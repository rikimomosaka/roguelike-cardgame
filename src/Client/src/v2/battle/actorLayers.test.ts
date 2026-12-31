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
  it('状態の絵は32px枠の中央で30px。予告に使う共通アイコンは32pxを保つ', () => {
    const pixels = readFileSync('src/v2/styles/pixel.css', 'utf8').replaceAll('\r\n', '\n')
    expect(css).toMatch(/^\.kv-status \{[^}]*width: 32px; height: 32px;/m)
    expect(css).toMatch(/^\.kv-status > \.kv-icon \{[^}]*inset: 1px; width: 30px; height: 30px;/m)
    expect(pixels).toMatch(/^\.kv-icon \{[^}]*width: 32px; height: 32px; image-rendering: pixelated;/m)
  })

  it('地面に置く物（足元の光・影・魔法陣）は、どのキャラの体よりも奥。倒れた人よりも奥で、光 → 影 → 魔法陣の順に重ねる', () => {
    // キャラの枠は重なりの層を作らない（作ると、足元の物はその人の中でしか奥へ行けず、後に描く人の魔法陣が、隣の人の体の手前に出る）。
    expect(zOf('.kv-actor')).toBeNull()
    const fallen = zOf('.kv-actor[data-dead]')!
    const floor = ['.kv-actor__stand', '.kv-actor__shadow', '.kv-actor__circle'].map(zOf)
    expect(floor.every(z => z !== null && z < fallen), String(floor)).toBe(true)
    expect(floor).toEqual([...floor].sort((a, b) => a! - b!))
  })

  it('「行動確認」が付いた人の頭上の物は、ほかの人の頭上の物より手前（隣の人の予告や体力に覆われると、押せない）', () => {
    const check = readFileSync('src/v2/styles/check.css', 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '')
    const usual = /^\.kv-actor :is\(\.kv-actor__over, \.kv-actor__under[^)]*\) \{[^}]*z-index:\s*(\d+)/m.exec(css)
    const lifted = /^\.kv-actor :is\(\.kv-actor__over, \.kv-actor__under\)\[data-check\] \{[^}]*z-index:\s*(\d+)/m.exec(check)
    expect(usual && lifted).toBeTruthy()
    expect(Number(lifted![1])).toBeGreaterThan(Number(usual![1]))
    // 小さい画面でも、指で押せる高さ（--kv-tag 倍の前で 34px 以上）。
    expect(check).toMatch(/^html\[data-ui='v2'\]\[data-compact\] \.kv-btn\.kv-actor__check \{[^}]*min-height:\s*(3[4-9]|[4-9]\d)px/m)
  })

  it('奥の列（呼んだ仲間）の体力と予告は、足元からではなく、頭上の決めた高さから上へ積む', () => {
    // top を消しておかないと、足元の下に出て、前に立つ主人公の頭に重なる。小さい画面で大きくする時は、下の端を動かさない。
    expect(css).toMatch(/^\.kv-actor__under\[data-above\] \{[^}]*top:\s*auto/m)
    expect(css).toMatch(/^html\[data-compact\] \.kv-actor__under\[data-above\] \{[^}]*transform-origin:\s*50% 100%/m)
  })
})
