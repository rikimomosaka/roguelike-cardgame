import { createRoot } from 'react-dom/client'
import type { BattleStateDto, CombatActorDto, IntentDto } from '../src/api/types'
import { TooltipHost } from '../src/components/Tooltip'
import { BattleScreen } from '../src/screens/BattleScreen'
import { before, primary, snapshot } from './participant-replay.fixture'

// 位相（静・動）で変わっている数字の色を確かめる場面。
// 主人公は静（アタック 0.5 倍・ブロック 1.5 倍）、敵 1 は動（ブロック 0.5 倍）、敵 2 は位相なし。
const template = before.allies[0]

function attackIntent(amount: number): IntentDto {
  return {
    attackSingle: amount, attackRandom: null, attackAll: null, attackHits: 1,
    attackSingleHits: 1, attackRandomHits: null, attackAllHits: null,
    block: null, hasBuff: false, hasDebuff: false, hasHeal: false,
  }
}

function actor(over: Partial<CombatActorDto>): CombatActorDto {
  return { ...template, statuses: {}, ...over }
}

export const state: BattleStateDto = {
  ...before,
  allies: [actor({
    instanceId: 'hero-0', definitionId: 'hero', side: 'Ally', slotIndex: 0, currentHp: 60, maxHp: 80,
    phase: 'calm', blockDisplay: 18, blockBase: 12, blockRawSum: 12, blockAddCount: 1, blockFixed: 0,
    intent: attackIntent(3),
  })],
  enemies: [
    actor({
      instanceId: 'enemy-0', definitionId: 'jaw_worm', side: 'Enemy', slotIndex: 0, currentHp: 30, maxHp: 46,
      phase: 'motion', blockDisplay: 6, blockBase: 13, blockRawSum: 13, blockAddCount: 1, blockFixed: 0,
      intent: attackIntent(15),
    }),
    actor({
      instanceId: 'enemy-1', definitionId: 'jaw_worm', side: 'Enemy', slotIndex: 1, currentHp: 30, maxHp: 46,
      phase: 'none', blockDisplay: 5, blockBase: 5, blockRawSum: 5, blockAddCount: 1, blockFixed: 0,
      intent: attackIntent(10),
    }),
  ],
  encounterId: 'phase-numbers-e2e',
  participants: [{ ...primary, isReady: false, participantId: 'player:0', actorInstanceId: 'hero-0' }],
}

export async function mountPhaseNumbersFixture() {
  document.getElementById('phase-numbers-fixture')?.remove()
  const host = document.createElement('div')
  host.id = 'phase-numbers-fixture'
  document.getElementById('root')?.style.setProperty('display', 'none')
  Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '1' })
  document.body.append(host)
  createRoot(host).render(
    <TooltipHost>
      <BattleScreen accountId="phase-numbers-e2e" snapshot={snapshot} onBattleResolved={() => {}} onTogglePeek={() => {}} />
    </TooltipHost>,
  )
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  document.documentElement.dataset.phaseNumbersReady = 'true'
}
