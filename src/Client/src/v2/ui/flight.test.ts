// 受け取った物が、上の帯の置き場へ飛ぶ動き。着いたことを、1 個ずつ知らせる（金貨の音と、数の増え方が合う）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareFlight } from './flight'

/** jsdom には動き（Web Animations）が無いので、終わる時を試験の側で決める。 */
let flights: { box: Element; end: EventTarget }[] = []

const page = (inside = true) => {
  document.body.innerHTML = `<div class="${inside ? 'kv-stage' : ''}"><div class="kv-loot"><img src="gold.png" style="left: 40px; animation: kv-sway 2s infinite"></div><button data-kv-dock="gold">99</button></div>`
  return document.querySelector('img')!
}
const flyers = () => document.querySelectorAll<HTMLElement>('.kv-flyer')

beforeEach(() => {
  flights = []
  Element.prototype.animate = vi.fn(function (this: Element) {
    const end = new EventTarget()
    if (this.classList.contains('kv-flyer')) flights.push({ box: this, end })
    return end as Animation
  })
})
afterEach(() => {
  document.body.innerHTML = ''
  Reflect.deleteProperty(Element.prototype, 'animate')
})

describe('飛んで行く', () => {
  it('写しが飛ぶので、元の部品は先に消えてよい。着いたら片付けて、知らせる', () => {
    const source = page()
    const launch = prepareFlight(source, 'full')
    source.parentElement!.remove()
    const onLand = vi.fn()
    launch('gold', onLand)

    expect(flyers()).toHaveLength(1)
    const copy = flyers()[0].querySelector('img')!
    expect(copy.getAttribute('src')).toBe('gold.png')
    // 元の部品の中での置き場所と動きは、持って行かない。
    expect(copy.style.left).toBe('0px')
    expect(copy.style.animation).toBe('none')
    expect(onLand).not.toHaveBeenCalled()

    flights[0].end.dispatchEvent(new Event('finish'))
    expect(flyers()).toHaveLength(0)
    expect(onLand).toHaveBeenCalledExactlyOnceWith(0, 1)
  })

  it('何個も飛ばした時は、1 個着くたびに、何個目かを知らせる', () => {
    const onLand = vi.fn()
    prepareFlight(page(), 'full', 3)('gold', onLand)
    expect(flyers()).toHaveLength(3)
    flights.forEach(({ end }) => end.dispatchEvent(new Event('finish')))
    expect(onLand.mock.calls).toEqual([[0, 3], [1, 3], [2, 3]])
    expect(flyers()).toHaveLength(0)
  })

  it('途中で取り消された分は、片付けるだけで、着いたことにしない', () => {
    const onLand = vi.fn()
    prepareFlight(page(), 'full')('gold', onLand)
    flights[0].end.dispatchEvent(new Event('cancel'))
    expect(flyers()).toHaveLength(0)
    expect(onLand).not.toHaveBeenCalled()
  })

  it('動きを控えめにしている時は 1 個だけ、止めている時は飛ばさない', () => {
    prepareFlight(page(), 'reduced', 8)('gold')
    expect(flyers()).toHaveLength(1)
    prepareFlight(page(), 'off', 8)('gold')
    expect(flyers()).toHaveLength(0)
  })

  it('飛ばす物・舞台・行き先のどれかが無ければ、何も起きない', () => {
    page()
    prepareFlight(null, 'full')('gold')
    prepareFlight(document.querySelector('img'), 'full')('relics')
    expect(flyers()).toHaveLength(0)
    prepareFlight(page(false), 'full')('gold')
    expect(flyers()).toHaveLength(0)
  })
})
