// 通信中に選択窓が消えても、成功した時だけ元の位置から実際のカードを飛ばす。
export function prepareDeckFlight(selector: string) {
  const card = document.querySelector<HTMLElement>(selector)
  const stage = card?.closest<HTMLElement>('.app-stage')
  const deck = stage?.querySelector<HTMLElement>('.map-screen .topbar__btn--deck')
  if (!stage || !card || !deck || !card.animate || !card.offsetWidth || !stage.offsetWidth) return
  const from = card.getBoundingClientRect()
  const copy = card.cloneNode(true) as HTMLElement
  // サモンの抽選直後でも、収納時に登場の白いフラッシュを再生し直さない。
  copy.querySelector('.card-owner-art--entering')?.classList.remove('card-owner-art--entering')
  copy.querySelector('.summon-reveal-art-bg')?.classList.remove('is-entering')
  const width = card.offsetWidth
  const height = card.offsetHeight
  return async () => {
    if (!deck.isConnected || document.documentElement.dataset.motion !== 'full') return
    const to = deck.getBoundingClientRect()
    const bounds = stage.getBoundingClientRect()
    const scale = bounds.width / stage.offsetWidth
    if (!scale) return
    const x = from.left + from.width / 2
    const y = from.top + from.height / 2
    const dx = (to.left + to.width / 2 - x) / scale
    const dy = (to.top + to.height / 2 - y) / scale
    const zoom = from.width / width / scale
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    copy.dataset.storageFlight = 'deck'
    Object.assign(copy.style, {
      position: 'absolute', pointerEvents: 'none', zIndex: '2000', transformOrigin: 'center',
      left: (x - bounds.left) / scale - width / 2 + 'px', top: (y - bounds.top) / scale - height / 2 + 'px',
      animation: 'none', filter: 'drop-shadow(0 0 9px #ffe090)',
    })
    stage.append(copy)
    const flight = copy.animate([
      { transform: 'scale(' + zoom + ')', easing: 'ease-out' },
      { transform: `translate(${dx * .18}px,${dy * .33}px) rotate(-8deg) scale(${zoom * .94})`, offset: .32, easing: 'ease-in' },
      { transform: `translate(${dx}px,${dy}px) rotate(8deg) scale(.16)` },
    ], { duration: 560 })
    try {
      await flight.finished
      deck.animate([{ filter: 'brightness(2) drop-shadow(0 0 8px #ffda85)' }, { filter: 'none' }], 260)
    } catch {
      // 画面の切り替えによる中断は受取結果に影響させない。
    } finally {
      copy.remove()
    }
  }
}

// 盤面の絵そのものを移動するので、到着前に同じ品が二つ見えない。
export function flyIntoPack(piece: HTMLElement, from: DOMRect) {
  if (!piece.animate || !piece.offsetWidth || document.documentElement.dataset.motion !== 'full') return
  const to = piece.getBoundingClientRect()
  const scale = to.width / piece.offsetWidth
  if (!scale) return
  const dx = (from.left + from.width / 2 - to.left - to.width / 2) / scale
  const dy = (from.top + from.height / 2 - to.top - to.height / 2) / scale
  piece.animate([
    { transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width})` },
    { transform: 'translate(0,-5px) scale(1.12)', filter: 'drop-shadow(0 0 8px #ffdf89)', offset: .8 },
    { transform: 'none', filter: 'none' },
  ], { duration: 360, easing: 'ease-out' })
}
