import { createRoot, type Root } from 'react-dom/client'
import { getSummonCardCatalog } from '../src/api/catalog'
import { SummonRevealModal } from '../src/screens/SummonRevealModal'

let root: Root | null = null

/** サモンカードのドロップ演出だけを出す（落ちた物を決め打ちにして、演出の段階を確かめる）。 */
export async function mountSummonRevealFixture(cardId: string) {
  root?.unmount()
  document.getElementById('summon-reveal-fixture')?.remove()
  const host = document.createElement('div')
  host.id = 'summon-reveal-fixture'
  document.body.append(host)
  const meta = await getSummonCardCatalog()
  const state = document.documentElement.dataset
  state.summonRevealDone = 'false'
  state.summonRevealChoice = ''

  root = createRoot(host)
  root.render(
    <SummonRevealModal
      cardId={cardId}
      meta={meta}
      revealed={false}
      claimed={false}
      pending={false}
      onRevealed={() => { state.summonRevealDone = 'true' }}
      onTake={() => { state.summonRevealChoice = 'take' }}
      onClose={() => { state.summonRevealChoice = 'pass' }}
    />,
  )
  await new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
  state.summonRevealReady = cardId
}
