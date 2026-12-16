import { createRoot } from 'react-dom/client'
import { TooltipHost } from '../src/components/Tooltip'
import { BattleComboControls } from '../src/screens/BattleScreen'
import { RecordButtons } from '../src/screens/battleScreen/FinisherRecordModal'

type ComboControlsFixtureOptions = {
  /** 現在コンボ（既定 4。最大コンボは 6 か、それより多ければ同じ数）。 */
  count?: number
  comboGauge?: number
  tacticalDisabled?: boolean
  ultimateDisabled?: boolean
  withFinisherRecord?: boolean
}

/** Mounts the controls in the same 1200x675 logical stage used at 1280x720. */
export async function mountComboControlsFixture(options: ComboControlsFixtureOptions = {}) {
  document.getElementById('combo-controls-fixture')?.remove()

  const host = document.createElement('div')
  host.id = 'combo-controls-fixture'
  Object.assign(host.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483000',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    background: '#17100b',
  })
  document.body.append(host)

  createRoot(host).render(
    <TooltipHost>
      <div
        className="battle__stage"
        data-battle-layout="fan"
        data-combo-layout-stage="true"
        style={{ flex: 'none', width: 1200, height: 675 }}
      >
        <BattleComboControls
          count={options.count ?? 4}
          maxComboThisTurn={Math.max(6, options.count ?? 4)}
          lastPlayedOrigCost={2}
          nextCardComboFreePass={false}
          comboGauge={options.comboGauge ?? 0}
          tacticalDisabled={options.tacticalDisabled ?? true}
          ultimateDisabled={options.ultimateDisabled ?? true}
          onUseTactical={() => {}}
          onUseUltimate={() => {}}
        />
        <RecordButtons
          record={options.withFinisherRecord ? {
            afterimageStacks: 1,
            cards: [{
              playSequence: 1,
              card: {
                cardInstanceId: 'saved-card-1',
                definitionId: 'universal_basic_attack',
                displayName: '攻撃の基本',
                cardType: 'Attack',
                rarity: 'Basic',
                isUpgraded: false,
                originalCost: 1,
                currentCost: 1,
                paidCost: 1,
                description: '敵単体に6アタック。',
                costChanges: [],
              },
            }],
            plannedAfterimageIntent: null,
            isPlannedAfterimageIntentAvailable: false,
            // 終撃が保存した記録の枚数が LOG に付く。
            savedByFinisher: true,
          } : null}
          afterimage={options.withFinisherRecord ? 1 : 0}
          onOpen={() => {}}
        />
        <div className="hand-wrap" data-layout-obstacle="hand" />
        <button type="button" className="end-turn" data-layout-obstacle="end-turn">
          TURN END
        </button>
      </div>
    </TooltipHost>,
  )

  await new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
  await document.fonts.ready
  document.documentElement.dataset.comboControlsReady = 'true'
}
