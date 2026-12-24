// 戦いで働いたレリックが、上の帯で跳ねる。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wakeRelic } from './relicWake'

/** jsdom には動き（Web Animations）が無いので、呼ばれた物を覚えておくだけにする。 */
let moves: { target: Element; frames: Keyframe[]; cancel: ReturnType<typeof vi.fn> }[] = []

beforeEach(() => {
  moves = []
  Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[]) {
    const cancel = vi.fn()
    moves.push({ target: this, frames, cancel })
    return { cancel } as unknown as Animation
  }) as unknown as Element['animate']
  document.body.innerHTML = `<div class="kv-stage">
    <div class="kv-reward"><span class="kv-relic" data-relic-id="lantern"></span></div>
    <div class="kv-head__relics"><span class="kv-relic" data-relic-id="iron_feather"></span><span class="kv-relic" data-relic-id="lantern"></span></div>
  </div>`
})
afterEach(() => {
  document.body.innerHTML = ''
  Reflect.deleteProperty(Element.prototype, 'animate')
})

const inHeader = (id: string) => document.querySelector(`.kv-head__relics [data-relic-id="${id}"]`)

describe('働いたレリックを起こす', () => {
  it('上の帯の、そのレリックだけが跳ねる（ほかの場所にある同じ絵は動かない）', () => {
    expect(wakeRelic('lantern', 'full')).toEqual({ x: 0, y: 0 })
    expect(moves.map(({ target }) => target)).toEqual([inHeader('lantern')])
    expect(moves[0].frames.some(frame => frame.translate === '0 -8px')).toBe(true)
  })

  it('続けて働いた時は、前の動きを止めて跳ね直す', () => {
    wakeRelic('lantern', 'full')
    wakeRelic('iron_feather', 'full')
    wakeRelic('lantern', 'full')
    expect(moves.map(({ cancel }) => cancel.mock.calls.length)).toEqual([1, 0, 0])
  })

  it('並び切らずに隠れている物は「＋N」が代わりに跳ねる。どちらも無ければ何もしない', () => {
    expect(wakeRelic('claw_earring', 'full')).toBeNull()
    document.querySelector('.kv-head__relics')!.insertAdjacentHTML('beforeend', '<button class="kv-head__more">+3</button>')
    expect(wakeRelic('claw_earring', 'full')).not.toBeNull()
    expect(moves.map(({ target }) => target.className)).toEqual(['kv-head__more'])
  })

  it('動きを控えめにしている時は、その場で光るだけ。「なし」なら何もしない', () => {
    wakeRelic('lantern', 'reduced')
    expect(moves[0].frames.every(frame => frame.translate === undefined && frame.scale === undefined)).toBe(true)
    expect(wakeRelic('lantern', 'off')).toBeNull()
    expect(moves).toHaveLength(1)
  })

  it('閃光を止めている時は、明るくせず、枠の色だけで知らせる', () => {
    wakeRelic('lantern', 'full', false)
    wakeRelic('lantern', 'reduced', false)
    expect(moves).toHaveLength(2)
    for (const { frames } of moves) {
      expect(frames.every(frame => frame.filter === undefined)).toBe(true)
      expect(frames.some(frame => frame.outline)).toBe(true)
    }
  })
})
