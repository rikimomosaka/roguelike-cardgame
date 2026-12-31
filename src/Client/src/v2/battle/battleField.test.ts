// 戦いの場（雷雨・サーチライト）の名前と文、標的が付いていて照らされる人と、その光の形。
import { describe, expect, it } from 'vitest'
import type { CombatActorDto } from '../../api/types'
import { cardDescPlainText } from '../../components/CardDesc'
import { fieldView, markedIds, stormy } from './battleField'
import { LIGHT_DOT, lightBase, lightOf } from './searchlightPaint'
import { actor, state } from './testBattle'

describe('場の札', () => {
  it('場の無い戦い・まだ届かない時は、何も出さない', () => {
    expect(fieldView(undefined)).toBeNull()
    expect(fieldView(null)).toBeNull()
    expect(stormy(state())).toBe(false)
  })

  it('雷雨・サーチライトの本文は図鑑と共通', () => {
    const view = fieldView('thunderstorm')
    expect(view).toMatchObject({ known: 'thunderstorm', name: '雷雨' })
    expect(cardDescPlainText(view!.desc)).toBe('ターン開始時、全体に帯電+1。ターン終了時、全体にXダメージ(Xはそれぞれの帯電の数)。')
    expect(cardDescPlainText(fieldView('searchlight')!.desc)).toBe('奇数ターンの開始時、HPが最も多い敵全てに標的+1。偶数ターンの開始時、HPが最も多い味方全てに標的+1。')
    expect(stormy(state({ fieldId: 'thunderstorm' }))).toBe(true)
  })

  it('知らない場は、サーバーの文をそのまま出す。文も無ければ出さない', () => {
    expect(fieldView('fog', '見えない。')).toEqual({ id: 'fog', known: null, name: '場', desc: '見えない。' })
    expect(fieldView('fog')).toBeNull()
    // もともと JavaScript にある名前を、知っている場と間違えない。
    expect(fieldView('constructor')).toBeNull()
  })
})

describe('照らされる人', () => {
  const marked = (over: Partial<CombatActorDto> = {}) => ({ statuses: { marked: 1 }, ...over })
  const fight = {
    allies: [actor('hero', marked()), actor('friend', { statuses: { strength: 2 } })],
    enemies: [actor('e1', marked({ statuses: { marked: 3 } })), actor('e2'), actor('e3', marked({ currentHp: 0 }))],
  }

  it('標的が付いている全員（味方も敵も）。付いていない人と、倒れている人は照らさない', () => {
    expect(markedIds(state(fight))).toEqual(['hero', 'e1'])
    expect(markedIds(state())).toEqual([])
    expect(markedIds(state({ enemies: [actor('e1', { statuses: { marked: 0 } })] }))).toEqual([])
  })

  it('場・ターンには関わらない', () => {
    for (const fieldId of [null, 'thunderstorm', 'searchlight'] as const) for (const turn of [1, 2, 7]) expect(markedIds(state({ ...fight, fieldId, turn }))).toEqual(['hero', 'e1'])
  })
})

describe('サーチライトの光の形', () => {
  const light = lightOf({ x: 300, ground: 430, bodyWidth: 110 }, 1280)

  it('足元の真ん中が、人の足元に合う。灯りは舞台の真ん中の側へ寄り、上の端より上から始まる', () => {
    expect(light.left + light.foot.x * LIGHT_DOT).toBe(300)
    expect(light.top + light.foot.y * LIGHT_DOT).toBe(430)
    expect(light.top).toBeLessThan(0)
    expect(light.lamp.x).toBeGreaterThan(light.foot.x)
    const right = lightOf({ x: 980, ground: 430, bodyWidth: 110 }, 1280)
    expect(right.lamp.x).toBeLessThan(right.foot.x)
  })

  it('どこも透けていて（塗りつぶさない）、足元がいちばん明るく、柱の外には出ない', () => {
    const base = lightBase(light)
    const alpha = (x: number, y: number) => base[y * light.width + x] >>> 24
    expect(Math.max(...[...base].map(ink => ink >>> 24))).toBeLessThan(190)
    expect(alpha(light.foot.x, light.foot.y)).toBeGreaterThan(alpha(light.foot.x, Math.round(light.foot.y * 0.7)))
    expect(alpha(0, 0)).toBe(0)
    expect(alpha(light.width - 1, Math.round(light.foot.y / 2))).toBe(0)
  })
})
