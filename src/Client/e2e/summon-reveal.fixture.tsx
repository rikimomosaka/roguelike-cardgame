import { createRoot, type Root } from 'react-dom/client'
import { getSummonCardCatalog } from '../src/api/catalog'
import { SummonRevealModal } from '../src/screens/SummonRevealModal'

let root: Root | null = null

/** サモンカードのドロップ演出だけを出す（落ちた物を決め打ちにして、演出の段階を確かめる）。 */
export async function mountSummonRevealFixture(cardId: string, fakeOut: 'none' | 'all' = 'none') {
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
      rng={() => (fakeOut === 'all' ? 0 : 0.99)}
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

/** 報酬の窓ごと出す（サモンカードの行の見た目と、演出の前後の色を確かめる）。 */
export async function mountSummonRewardFixture(cardId: string) {
  const { RewardPopup } = await import('../src/screens/RewardPopup')
  root?.unmount()
  document.getElementById('summon-reveal-fixture')?.remove()
  const host = document.createElement('div')
  host.id = 'summon-reveal-fixture'
  document.body.append(host)
  await getSummonCardCatalog()
  const done = async () => undefined
  root = createRoot(host)
  root.render(
    <RewardPopup
      reward={{
        gold: 24,
        goldClaimed: false,
        potionId: null,
        potionClaimed: false,
        cardChoices: ['universal_basic_attack', 'universal_basic_defense'],
        cardStatus: 'Pending',
        relicId: null,
        relicClaimed: false,
        isBossReward: false,
        rerollUsed: false,
        rerollAvailable: false,
        summonCardId: cardId,
        summonCardClaimed: false,
      }}
      potions={['', '', '']}
      potionSlotCount={3}
      onClaimGold={done}
      onClaimPotion={done}
      onPickCard={done}
      onSkipCard={done}
      onProceed={() => undefined}
      onDiscardPotion={done}
      onClaimRelic={done}
      onClaimSummonCard={done}
      summonRevealRng={() => 0.99}
    />,
  )
  await new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
  document.documentElement.dataset.summonRewardReady = cardId
}
