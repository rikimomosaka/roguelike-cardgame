import { useEffect, useMemo, useState } from 'react'
import { parseSummonCardId, type SummonCardCatalog } from '../api/summonCards'
import { useAudio } from '../audio'
import { selectSe, type SeCueName } from '../audio/audioManifest'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { cardDescPlainText } from '../components/CardDesc'
import { Popup } from '../components/Popup'
import { rarityCodeFromNumber } from '../components/rarity'
import { usePresentationSettings } from '../presentation'
import {
  buildSummonReveal, REVEAL_RARITY_LABELS, revealHeat, rollDurationMs,
  type RevealLuck, type SummonRevealStep,
} from './summonReveal'
import './SummonRevealModal.css'

type Props = {
  cardId: string
  meta: SummonCardCatalog
  /** もう一度開いた時。演出をやり直さず、結果をすぐ出す。 */
  revealed: boolean
  claimed: boolean
  pending: boolean
  /** 全部が判明した時に 1 回。 */
  onRevealed: () => void
  onTake: () => void
  onClose: () => void
}

const ROW_LABELS: Record<SummonRevealStep['kind'], string> = {
  source: 'ドロップ',
  rarity: 'レアリティ',
  cost: 'コスト',
  bonus: '追加効果',
  noBonus: '追加効果',
}
const LUCK_CALLS: Record<RevealLuck, string> = { 0: '', 1: 'NICE', 2: 'GREAT!', 3: 'JACKPOT!!' }
const LUCK_CUES: Record<RevealLuck, SeCueName> = { 0: 'cardDraw', 1: 'buff', 2: 'cardUpgrade', 3: 'ultimate' }
/** 最初の 1 項目の前に、伏せたカードを見せておく長さ。 */
const INTRO_MS = 500

function verdictOf(heat: number): { label: string; level: 0 | 1 | 2 | 3 } {
  if (heat >= 6) return { label: '超大当たり', level: 3 }
  if (heat >= 3) return { label: '大当たり', level: 2 }
  if (heat >= 1) return { label: '当たり', level: 1 }
  return { label: '', level: 0 }
}

/** 決まる前に回して見せる候補（本物が混ざっていても、どれが当たりかは分からない）。 */
function reelCandidates(step: SummonRevealStep, meta: SummonCardCatalog): string[] {
  switch (step.kind) {
    case 'source': return ['？？？', '？？', '？？？？', '？']
    case 'rarity': return [1, 2, 3, 4].map(rarity => REVEAL_RARITY_LABELS[rarity])
    case 'cost': return ['0', '1', '2', '3']
    default: {
      const texts = Object.values(meta.bonuses).slice(0, 7).map(text => cardDescPlainText(text))
      return texts.length > 0 ? [...texts, '―'] : ['―']
    }
  }
}

function RowValue({ step }: { step: SummonRevealStep }) {
  switch (step.kind) {
    case 'source':
      return (
        <>
          <span className="summon-reveal__main">{step.name}</span>
          {step.tierLabel && <span className="summon-reveal__sub">{step.tierLabel}</span>}
        </>
      )
    case 'rarity':
      return <span className="summon-reveal__main">{step.label}</span>
    case 'cost':
      return (
        <>
          <span className="summon-reveal__main summon-reveal__main--num">{step.cost}</span>
          {step.cost < step.baseCost && (
            <span className="summon-reveal__sub">基本 {step.baseCost} → {step.cost}</span>
          )}
        </>
      )
    case 'bonus':
      return <span className="summon-reveal__main summon-reveal__main--text">{cardDescPlainText(step.text)}</span>
    default:
      return <span className="summon-reveal__main summon-reveal__main--none">なし</span>
  }
}

/**
 * 落ちたサモンカードを、くじを引くように 1 項目ずつ見せる窓。
 * 誰が落としたか → レアリティ → コスト → 追加効果（上から）の順に決まり、運がよい結果ほど派手に出す。
 * 全部が出そろってから、入手するか見送るかを選ぶ。
 */
export function SummonRevealModal(p: Props) {
  const { effectiveMotionLevel, flashesEnabled, screenShakeEnabled } = usePresentationSettings()
  const { playSe } = useAudio()
  const steps = useMemo(() => buildSummonReveal(p.cardId, p.meta) ?? [], [p.cardId, p.meta])
  const [shown, setShown] = useState(p.revealed ? steps.length : 0)
  const done = shown >= steps.length
  const { onRevealed } = p

  const settleNext = () => {
    if (shown >= steps.length) return
    const next = shown + 1
    setShown(next)
    void playSe(selectSe(LUCK_CUES[steps[shown].luck], `summon-reveal:${shown}`))
    if (next >= steps.length) {
      void playSe(selectSe('reward', 'summon-reveal:done'))
      onRevealed()
    }
  }

  useEffect(() => {
    if (shown >= steps.length) return
    const wait = rollDurationMs(steps[shown].luck, effectiveMotionLevel)
      + (shown === 0 && effectiveMotionLevel === 'full' ? INTRO_MS : 0)
    const timer = window.setTimeout(settleNext, wait)
    return () => window.clearTimeout(timer)
    // settleNext は shown と steps から決まる。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, steps, effectiveMotionLevel])

  const spec = parseSummonCardId(p.cardId)
  const source = spec ? p.meta.sources[spec.sourceId] : undefined
  const sourceShown = shown >= 1 || steps.length === 0
  const rarityShown = shown >= 2 || steps.length === 0
  const costShown = shown >= 3 || steps.length === 0
  const shownBonusTexts = steps.slice(0, shown)
    .flatMap(step => (step.kind === 'bonus' ? [step.text] : []))
  const hp = source ? Math.min(Math.max(spec?.currentHp ?? source.hp, 1), Math.max(1, source.hp)) : 0
  const description = source
    ? [source.descriptionTemplate.replace('{hp}', String(hp)), ...shownBonusTexts].join('\n')
    : ''

  const heat = revealHeat(steps, shown)
  const heatLevel = Math.min(3, Math.ceil(heat / 2))
  const lastLuck: RevealLuck = shown > 0 && steps.length > 0 ? steps[Math.min(shown, steps.length) - 1].luck : 0
  const verdict = verdictOf(heat)
  const rollingStep = done ? null : steps[shown]

  return (
    <Popup
      open
      variant="modal"
      title="サモンカード"
      width={760}
      popupClassName="summon-reveal-popup"
      closeOnEsc={done}
      closeOnBackdrop={false}
      onClose={done && !p.pending ? p.onClose : undefined}
      footerAlign="center"
      footer={done ? (
        <div className="summon-reveal__actions">
          {p.claimed ? (
            <Button onClick={p.onClose}>閉じる</Button>
          ) : (
            <>
              <Button onClick={p.onTake} disabled={p.pending}>入手する</Button>
              <Button variant="secondary" onClick={p.onClose} disabled={p.pending}>見送る</Button>
            </>
          )}
        </div>
      ) : (
        <p className="summon-reveal__hint">クリックで早送り</p>
      )}
    >
      <div
        className={`summon-reveal${done ? ' is-done' : ''}${p.revealed ? ' is-replay' : ''}`}
        data-heat={heatLevel}
        data-last-luck={lastLuck}
        data-tick={shown % 2}
        data-shake={screenShakeEnabled ? 'on' : 'off'}
      >
        <div className="summon-reveal__aura" aria-hidden="true" />
        {shown > 0 && !p.revealed && (
          <div key={shown} className="summon-reveal__burst" data-luck={lastLuck} aria-hidden="true">
            <span className="summon-reveal__rays" />
            <span className="summon-reveal__ring" />
            {flashesEnabled && lastLuck >= 2 && <span className="summon-reveal__flash" />}
          </div>
        )}

        <div className="summon-reveal__card" data-rarity={rarityShown && spec ? rarityCodeFromNumber(spec.rarity) : 'c'}>
          {sourceShown && source ? (
            <div key="open" className="summon-reveal__card-face">
              <Card
                cardId={p.cardId}
                name={source.name}
                cost={costShown && spec ? Math.max(0, spec.cost) : '?'}
                type="unit"
                rarity={rarityShown && spec ? rarityCodeFromNumber(spec.rarity) : 'c'}
                poolClass="Universal"
                description={description}
                detailsDisabled={!done}
              />
            </div>
          ) : (
            <div key="sealed" className="summon-reveal__sealed" aria-hidden="true">
              <span>？</span>
            </div>
          )}
        </div>

        <ol className="summon-reveal__rows">
          {steps.slice(0, shown).map((step, index) => (
            <li
              key={index}
              className="summon-reveal__row"
              data-testid="summon-reveal-row"
              data-kind={step.kind === 'noBonus' ? 'bonus-none' : step.kind}
              data-state="settled"
              data-luck={step.luck}
              data-rarity={step.kind === 'rarity' ? rarityCodeFromNumber(step.rarity) : undefined}
            >
              <span className="summon-reveal__label">{ROW_LABELS[step.kind]}</span>
              <span className="summon-reveal__value"><RowValue step={step} /></span>
            </li>
          ))}
          {rollingStep && (
            <li
              key={`rolling-${shown}`}
              className="summon-reveal__row"
              data-testid="summon-reveal-row"
              data-kind={rollingStep.kind === 'noBonus' ? 'bonus' : rollingStep.kind}
              data-state="rolling"
            >
              <span className="summon-reveal__label">{ROW_LABELS[rollingStep.kind]}</span>
              <span className="summon-reveal__value">
                <span className="summon-reveal__reel" aria-hidden="true">
                  <span className="summon-reveal__reel-strip">
                    {[...reelCandidates(rollingStep, p.meta), ...reelCandidates(rollingStep, p.meta).slice(0, 1)]
                      .map((text, i) => <span key={i}>{text}</span>)}
                  </span>
                </span>
              </span>
            </li>
          )}
        </ol>

        {shown > 0 && !p.revealed && !done && LUCK_CALLS[lastLuck] && (
          <span key={`call-${shown}`} className="summon-reveal__call" data-luck={lastLuck} aria-hidden="true">
            {LUCK_CALLS[lastLuck]}
          </span>
        )}

        {done && verdict.label && (
          <p className="summon-reveal__verdict" data-level={verdict.level}>{verdict.label}</p>
        )}

        {!done && (
          <button
            type="button"
            className="summon-reveal__skip"
            aria-label="演出を進める"
            onClick={settleNext}
          />
        )}
      </div>
    </Popup>
  )
}
