import { createRoot } from 'react-dom/client'
import type { BattleParticipantDto, BattleStateDto, CombatActorDto, IntentDto } from '../src/api/types'
import { TooltipHost } from '../src/components/Tooltip'
import { PresentationProvider } from '../src/presentation'
import { BattleScreen } from '../src/screens/BattleScreen'
import { before, primary, snapshot } from './participant-replay.fixture'

// 味方 8 体（主人公 4 人 + それぞれが呼んだユニット 4 体）と敵 4 体が並んだ戦闘。
// 表示（HP・名前・状態）が互いに重ならないことを確かめるための場面。カタログは本物（E2E のサーバー）を使う。
const HEROES = ['default', 'striker_shion', 'striker_cain', 'tutorial_tsukasa']
// 小さい敵・大きい敵（ボス）・召喚キャラを混ぜる。
const UNITS = ['jaw_worm', 'slime_king', 'wisp', 'jaw_worm']
// 状態を多めに付ける（ユニットの状態が 2 行目にこぼれないことを見る）。
const STATUSES = { strength: 2, dexterity: 1, vulnerable: 2, weak: 1, poison: 3 }

const template = before.allies[0]

// ユニットの行動予告（「行動」のボタンが予告の窓にかぶらないことを見る）。2 体目は 2 行（アタックとブロック）。
function unitIntent(slot: number): IntentDto {
  return {
    attackSingle: 10, attackRandom: null, attackAll: null, attackHits: 1,
    attackSingleHits: 1, attackRandomHits: null, attackAllHits: null,
    block: slot === 1 ? 6 : null, hasBuff: false, hasDebuff: false, hasHeal: false,
  }
}

function actor(over: Partial<CombatActorDto>): CombatActorDto {
  return { ...template, statuses: STATUSES, ...over }
}

function participant(over: Partial<BattleParticipantDto>): BattleParticipantDto {
  return { ...primary, isReady: false, ...over }
}

const heroes = HEROES.map((_, slot) => actor({
  instanceId: `hero-${slot}`, definitionId: 'hero', side: 'Ally', slotIndex: slot, currentHp: 60, maxHp: 80,
}))
// ユニットの枠は 4 + 持ち主のスロット。
const units = UNITS.map((definitionId, slot) => actor({
  instanceId: `unit-${slot}`, definitionId, side: 'Ally', slotIndex: 4 + slot, currentHp: 20, maxHp: 46,
  blockDisplay: slot === 1 ? 7 : 0,
  intent: unitIntent(slot),
}))
const enemies = UNITS.map((definitionId, slot) => actor({
  instanceId: `enemy-${slot}`, definitionId, side: 'Enemy', slotIndex: slot, currentHp: 30, maxHp: 46,
}))

export const state: BattleStateDto = {
  ...before,
  allies: [...heroes, ...units],
  enemies,
  encounterId: 'ally-formation-e2e',
  participants: [
    ...HEROES.map((characterId, slot) => participant({
      participantId: `player:${slot}`, actorInstanceId: `hero-${slot}`,
      controllerKind: slot === 0 ? 'Human' : 'Cpu', ownerPlayerSlot: slot, characterId,
    })),
    ...UNITS.map((characterId, slot) => participant({
      participantId: `cpu:unit-${slot}`, actorInstanceId: `unit-${slot}`,
      controllerKind: 'Cpu', ownerPlayerSlot: slot, characterId,
    })),
  ],
}

export async function mountAllyFormationFixture() {
  document.getElementById('ally-formation-fixture')?.remove()
  const host = document.createElement('div')
  host.id = 'ally-formation-fixture'
  // アプリ本体（ログイン画面）を隠して、戦闘画面だけを画面いっぱいに出す。
  document.getElementById('root')?.style.setProperty('display', 'none')
  Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '1' })
  document.body.append(host)
  createRoot(host).render(
    <PresentationProvider>
      <TooltipHost>
        <BattleScreen
          accountId="formation-e2e"
          snapshot={snapshot}
          onBattleResolved={() => {}}
          onTogglePeek={() => {}}
        />
      </TooltipHost>
    </PresentationProvider>,
  )
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  document.documentElement.dataset.allyFormationReady = 'true'
}
