// src/Client/src/v2/run/RestLayer.tsx
// 休憩所。野営地の火のそばで、休む（HP の回復）か、鍛える（カードの強化）かを選ぶ。
// 火のまわりには、いっしょに旅をしている主人公たちと、サモンカードで呼べる仲間がいる（run/company.ts）。
// 休むと火が大きく燃えて、光が、休んだ主人公に集まる。
import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { restHeal, restUpgrade } from '../../api/rest'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { usePresentationSettings } from '../../presentation'
import { systemIcon } from '../../presentation/assets'
import { FxCanvas } from '../fx/FxCanvas'
import type { PixelFx } from '../fx/pixelFx'
import { DeckSelectSheet } from '../ui/DeckSelectSheet'
import { useCountUp, useKvSound } from '../ui/kvHooks'
import { PixelNumber } from '../ui/PixelNumber'
import { useStageSize } from '../ui/useStageSize'
import { Ground } from '../world/Ground'
import { LIGHTS, world } from '../world/world'
import { campBand, campLine, companionsOf } from './company'
import { LineUp } from './LineUp'
import type { RunTools } from './runTools'
import { Scene } from './Scene'

const FIRELIGHT = 'rgba(255, 176, 84, 0.95)'

export function RestLayer({ tools, onClose }: { tools: RunTools; onClose: () => void }) {
  const { accountId, busy, perform, run } = tools
  const { catalog } = useCardCatalog()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const fxRef = useRef<PixelFx | null>(null)
  const { sources } = useSummonCardCatalog()
  const stage = useStageSize()
  // 1 人で何人も動かす旅では、見る人が替わっても、みんなは座ったまま。ルームでは、自分の主人公が窓のそばの席に着く。
  const { line, self } = useMemo(() => {
    const { ids, heroes, cards } = campBand(run, tools.room && tools.me)
    const figures = campLine(stage, heroes, companionsOf(cards, sources, `rest:${run.currentAct}:${run.currentNodeId}`))
    return { line: figures, self: figures[Math.max(0, ids.indexOf(tools.me ?? ids[0]))] }
  }, [run, sources, stage, tools.me, tools.room])
  const [forging, setForging] = useState(false)
  /** 休んで戻った HP（休んだ後だけ入る）。 */
  const [healed, setHealed] = useState<number | null>(null)
  const hp = useCountUp(run.currentHp, 900)
  const done = run.activeRestCompleted
  const preview = run.restHealPreview
  const after = !done && preview ? preview.currentHpAfter : run.currentHp
  const choices = run.deck.flatMap((card, deckIndex) => !card.upgraded && catalog?.[card.id]?.upgradable
    ? [{ deckIndex, cardId: card.id, upgraded: false, instance: card }]
    : [])


  async function heal() {
    const before = run.currentHp
    if (!await perform('休めませんでした。もう一度お試しください。', () => restHeal(accountId))) return
    setHealed(Math.max(0, (preview?.currentHpAfter ?? before) - before))
    sound.se('heal')
    if (motion === 'off') return
    const at = { x: self.x, y: self.y }
    world.flash({ x: at.x - 120, y: at.y - 20 }, LIGHTS.fire, { power: 1.6, life: 1500, r: 260 })
    world.flash({ x: at.x, y: at.y - 60 }, LIGHTS.leaf, { power: 1, life: 1300, r: 170 })
    const fx = fxRef.current
    fx?.circle(at, { tone: 'leaf', radius: 96, life: 1500 })
    if (motion !== 'full') return
    fx?.pillar(at, { tone: 'leaf', width: 96, height: 300, life: 900, delay: 160 })
    fx?.marks({ x: at.x, y: at.y - 40 }, { mark: 'plus', tone: 'leaf', count: 12, spreadX: 74, spreadY: 40, travel: -120, life: 1300, delay: 220 })
  }

  async function forge(indices: number[]) {
    const ok = await perform('カードを強化できませんでした。もう一度お試しください。',
      () => restUpgrade(accountId, indices[0]), { change: { kind: 'upgrade', indices } })
    if (ok) setForging(false)
  }

  return (
    <Scene title="休憩所" kind="rest">
      <Ground>
        <LineUp figures={line} light={FIRELIGHT} />
        {healed !== null && healed > 0 && (
          <span className="kv-rest__gain" style={{ left: self.x, top: self.y - 284 }} aria-hidden="true"><PixelNumber value={`+${healed}`} dot={4} tone="leaf" /></span>
        )}
        <FxCanvas engineRef={fxRef} />
      </Ground>
      <div className="kv-rest__menu kv-win">
        <div className="kv-rest__hp" role="group" aria-label={`HP ${run.currentHp}/${run.maxHp}`}>
          <span className="kv-hp" aria-hidden="true" data-low={run.currentHp / run.maxHp <= 0.3 ? 'true' : undefined}
            style={{ '--kv-hp-ratio': run.currentHp / run.maxHp, '--kv-hp-after': after / run.maxHp } as CSSProperties} />
          <span aria-hidden="true"><PixelNumber value={hp} /><small className="kv-num">/{run.maxHp}</small></span>
        </div>
        {done ? (
          <div className="kv-rest__after">
            <p role="status">{healed !== null ? '火のそばで、ぐっすり眠った。' : '火のそばで、ひと息ついた。'}</p>
            <button type="button" className="kv-btn kv-btn--key kv-btn--large" disabled={busy} onClick={onClose}>旅を続ける</button>
          </div>
        ) : (
          <>
            <button type="button" className="kv-command kv-rest__way" disabled={busy} onClick={() => void heal()}>
              <b>休む</b>
              <small>{preview
                ? `最大HPの${preview.basePercent}％を回復する(HP${preview.currentHpBefore}→${preview.currentHpAfter})。`
                : 'HPを回復する。'}</small>
              <img className="kv-icon" src={systemIcon('rest')} alt="" draggable={false} />
            </button>
            <button type="button" className="kv-command kv-rest__way" disabled={busy || choices.length === 0} onClick={() => setForging(true)}>
              <b>鍛える</b>
              <small>{choices.length === 0 ? '強化できるカードがありません。' : 'デッキのカードを1枚選んで強化する。'}</small>
              <img className="kv-icon" src={systemIcon('upgrade')} alt="" draggable={false} />
            </button>
            <button type="button" className="kv-btn kv-btn--ghost kv-btn--small kv-rest__map" disabled={busy} onClick={onClose}>地図を見る</button>
          </>
        )}
      </div>
      {forging && !done && (
        <DeckSelectSheet title="鍛える" hint="強化するカードを1枚選びます。" choices={choices} count={1} confirmLabel="強化する" showUpgrade
          busy={busy} onConfirm={(indices) => void forge(indices)} onClose={() => setForging(false)} />
      )}
    </Scene>
  )
}
