import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { parseSummonCardId, type SummonCardCatalog } from '../api/summonCards'
import { useAudio } from '../audio'
import { selectSe, type SeCueName } from '../audio/audioManifest'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { OwnerCardArt } from '../components/CardArtOwner'
import { cardDescPlainText } from '../components/CardDesc'
import { Popup } from '../components/Popup'
import { rarityCodeFromNumber } from '../components/rarity'
import { usePresentationSettings } from '../presentation'
import {
  applyDelayMs, buildSummonReveal, flyTokenOf, holdAfterApplyMs, REVEAL_CARD_PARTS, REVEAL_RARITY_LABELS, revealHeat, rollDurationMs,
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
const INTRO_MS = 600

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
 * 落ちたサモンカードを、くじを引くように 1 項目ずつ見せる窓（画面いっぱい）。
 * 誰が落としたか → レアリティ → コスト → 追加効果（上から）の順に決まる。
 * 1 項目は「回る → 行が決まる → 結果がカードのその部分へ飛んで入る → その部分が光の中から現れる」で、運がよい結果ほど派手に出す。
 * カードは最初、枠と空のコストの台だけ。落とした敵で絵・白い名前・文の 1 行目、レアリティで名前の色と絵の背景、コストで数字、
 * 追加効果で文の続きの行が入る（決まった所を線で囲むことはしない）。
 * 全部が出そろってから、入手するか見送るかを選ぶ（当たりかどうかの判定は出さない。決めるのはプレイヤー）。
 */
export function SummonRevealModal(p: Props) {
  const { effectiveMotionLevel, flashesEnabled, screenShakeEnabled } = usePresentationSettings()
  const { playSe } = useAudio()
  const steps = useMemo(() => buildSummonReveal(p.cardId, p.meta) ?? [], [p.cardId, p.meta])
  /** 行が決まった数。 */
  const [shown, setShown] = useState(p.revealed ? steps.length : 0)
  /** カードに入った数（行が決まった少し後に追い付く）。 */
  const [applied, setApplied] = useState(p.revealed ? steps.length : 0)
  const done = applied >= steps.length
  const flying = applied < shown
  const { onRevealed } = p
  const stageRef = useRef<HTMLDivElement | null>(null)

  const settleNext = () => {
    if (shown >= steps.length) return
    setShown(shown + 1)
    void playSe(selectSe(LUCK_CUES[steps[shown].luck], `summon-reveal:${shown}`))
  }
  const applyShown = () => {
    if (applied >= shown) return
    setApplied(shown)
    void playSe(selectSe('cardAdd', `summon-reveal:apply:${shown}`))
    if (shown >= steps.length) {
      void playSe(selectSe('reward', 'summon-reveal:done'))
      onRevealed()
    }
  }

  useEffect(() => {
    if (shown >= steps.length && applied >= shown) return
    const wait = flying
      ? applyDelayMs(effectiveMotionLevel)
      : rollDurationMs(steps[shown].luck, effectiveMotionLevel)
        + (shown === 0
          ? (effectiveMotionLevel === 'full' ? INTRO_MS : 0)
          : holdAfterApplyMs(effectiveMotionLevel))
    const timer = window.setTimeout(flying ? applyShown : settleNext, wait)
    return () => window.clearTimeout(timer)
    // settleNext・applyShown は shown・applied・steps から決まる。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, applied, steps, effectiveMotionLevel])

  // 決まった結果が、行からカードのその部分へ飛んで行く（どこが決まったかを目で追える）。
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage || !flying || effectiveMotionLevel !== 'full') return
    const step = steps[shown - 1]
    const from = stage.querySelector<HTMLElement>('[data-reveal-row-last] .summon-reveal__main')
    const to = stage.querySelector<HTMLElement>(`[data-reveal-anchor="${REVEAL_CARD_PARTS[step.kind][0]}"]`)
    if (!from || !to || typeof from.animate !== 'function' || stage.offsetWidth === 0) return
    const stageBox = stage.getBoundingClientRect()
    const scale = stageBox.width / stage.offsetWidth || 1
    const a = from.getBoundingClientRect()
    const b = to.getBoundingClientRect()
    const token = document.createElement('span')
    const kind = flyTokenOf(step)
    token.className = 'summon-reveal__fly'
    token.dataset.luck = String(step.luck)
    if (kind.kind === 'orb') {
      // レアリティ: 字は行に残し、色だけが玉になって名前へ飛ぶ。
      token.classList.add('summon-reveal__fly--orb')
      token.dataset.rarity = rarityCodeFromNumber(kind.rarity)
    } else {
      token.textContent = from.textContent
    }
    token.style.left = `${(a.left - stageBox.left) / scale}px`
    token.style.top = `${(a.top - stageBox.top) / scale}px`
    stage.append(token)
    const t = token.getBoundingClientRect()
    const dx = ((b.left + b.width / 2) - (t.left + t.width / 2)) / scale
    const dy = ((b.top + b.height / 2) - (t.top + t.height / 2)) / scale
    const animation = token.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.15}px, ${dy * 0.15 - 26}px) scale(1.35)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.7)`, opacity: 1, offset: 0.92 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0, offset: 1 },
    ], { duration: applyDelayMs('full'), easing: 'cubic-bezier(0.5, 0, 0.3, 1)', fill: 'forwards' })
    animation.onfinish = () => token.remove()
    return () => {
      animation.cancel()
      token.remove()
    }
  }, [shown, flying, steps, effectiveMotionLevel])

  const spec = parseSummonCardId(p.cardId)
  const source = spec ? p.meta.sources[spec.sourceId] : undefined
  const unknown = steps.length === 0
  const sourceShown = applied >= 1 || unknown
  const rarityShown = applied >= 2 || unknown
  const costShown = applied >= 3 || unknown
  const shownBonusTexts = steps.slice(0, applied)
    .flatMap(step => (step.kind === 'bonus' ? [step.text] : []))
  const hp = source ? Math.min(Math.max(spec?.currentHp ?? source.hp, 1), Math.max(1, source.hp)) : 0
  const description = source
    ? [source.descriptionTemplate.replace('{hp}', String(hp)), ...shownBonusTexts].join('\n')
    : ''

  const heatLevel = Math.min(3, Math.ceil(revealHeat(steps, shown) / 2))
  const lastStep = shown > 0 && !unknown ? steps[Math.min(shown, steps.length) - 1] : null
  const lastLuck: RevealLuck = lastStep?.luck ?? 0
  const appliedStep = applied > 0 && !unknown ? steps[Math.min(applied, steps.length) - 1] : null
  const rollingStep = shown < steps.length && !flying ? steps[shown] : null
  const rarityCode = rarityShown && spec ? rarityCodeFromNumber(spec.rarity) : 'c'
  const live = !p.revealed
  // 絵の欄: 何も無い → 落とした敵の絵（背景なし）→ レアリティの背景、の順に入る。
  const art = (
    <>
      <div className="summon-reveal-art-empty" />
      {rarityShown && source && (
        <div className={`summon-reveal-art-bg${live ? ' is-entering' : ''}`} data-rarity={rarityCode} />
      )}
      {sourceShown && source && (
        <OwnerCardArt
          owner={{ kind: source.isEnemy ? 'enemies' : 'units', imageId: source.imageId }}
          tone="summon-bare"
          mirrored={source.isEnemy}
          entering={live}
        />
      )}
    </>
  )

  return (
    <Popup
      open
      variant="modal"
      title="サモンカード"
      width={1180}
      popupClassName="summon-reveal-popup"
      panelClassName="summon-reveal-panel"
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
        ref={stageRef}
        className={`summon-reveal${done ? ' is-done' : ''}${live ? '' : ' is-replay'}`}
        data-heat={heatLevel}
        data-last-luck={lastLuck}
        data-tick={shown % 2}
        data-shake={screenShakeEnabled ? 'on' : 'off'}
      >
        <div className="summon-reveal__aura" aria-hidden="true" />
        {shown > 0 && live && (
          <div key={shown} className="summon-reveal__burst" data-luck={lastLuck} aria-hidden="true">
            <span className="summon-reveal__rays" />
            {flashesEnabled && lastLuck >= 2 && <span className="summon-reveal__flash" />}
          </div>
        )}

        <div className="summon-reveal__card">
          <div
            className="summon-reveal__card-box"
            data-testid="summon-reveal-card"
            data-applied={applied}
            data-flash={live && appliedStep ? (appliedStep.kind === 'noBonus' ? 'bonus' : appliedStep.kind) : undefined}
            data-rarity={rarityCode}
          >
            <div className="summon-reveal__card-face">
              <Card
                cardId={p.cardId}
                name={sourceShown && source ? source.name : ''}
                cost={costShown && spec ? Math.max(0, spec.cost) : ''}
                type="unit"
                rarity={rarityCode}
                poolClass="Universal"
                description={sourceShown ? description : ''}
                detailsDisabled={!done}
                art={art}
              />
            </div>
            {/* カードの各部分の場所（結果が飛んで行く先）。 */}
            {(['art', 'name', 'cost', 'desc'] as const).map(part => (
              <span key={part} className="summon-reveal__anchor" data-part={part} data-reveal-anchor={part} aria-hidden="true" />
            ))}
            {/* 今入った部分が、光の中から現れる（線では囲まない）。 */}
            {live && appliedStep && REVEAL_CARD_PARTS[appliedStep.kind].map(part => (
              <span
                key={`${applied}-${part}`}
                className="summon-reveal__glint"
                data-part={part}
                data-luck={appliedStep.luck}
                data-rarity={appliedStep.kind === 'rarity' ? rarityCode : undefined}
                aria-hidden="true"
              />
            ))}
          </div>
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
              data-reveal-row-last={index === shown - 1 ? '' : undefined}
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

        {shown > 0 && live && !done && LUCK_CALLS[lastLuck] && (
          <span key={`call-${shown}`} className="summon-reveal__call" data-luck={lastLuck} aria-hidden="true">
            {LUCK_CALLS[lastLuck]}
          </span>
        )}

        {!done && (
          <button
            type="button"
            className="summon-reveal__skip"
            aria-label="演出を進める"
            onClick={flying ? applyShown : settleNext}
          />
        )}
      </div>
    </Popup>
  )
}
