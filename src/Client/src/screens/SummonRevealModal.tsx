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
  applyDelayMs, buildRevealBeats, flyTokenOf, holdAfterApplyMs, promotionCueMs, promotionPauseMs,
  REVEAL_CARD_PARTS, REVEAL_RARITY_LABELS, revealHeat, revealRowsAfter, rollDurationMs,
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
  /** 嘘の演出を出すかどうかの乱数（テスト用。ふつうは Math.random）。 */
  rng?: () => number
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
 * 昇格の演出: 1 枚につき 30% で、まず本当より低いレアリティ（と、それに合うコスト・追加効果）を見せる。全部が出た後に昇格の合図が入り、嘘をついた行が回り直して、
 * 本当の結果がカードを書き換える（拍の並びは summonReveal.ts の buildRevealBeats）。
 */
export function SummonRevealModal(p: Props) {
  const { effectiveMotionLevel, flashesEnabled, screenShakeEnabled } = usePresentationSettings()
  const { playSe } = useAudio()
  const rngRef = useRef(p.rng)
  /** 演出の拍（嘘の結果 → 昇格で本当の結果、を含む）。 */
  const beats = useMemo(() => buildRevealBeats(p.cardId, p.meta, rngRef.current) ?? [], [p.cardId, p.meta])
  /** 行が決まった拍の数。 */
  const [shown, setShown] = useState(p.revealed ? beats.length : 0)
  /** カードに入った拍の数（行が決まった少し後に追い付く）。 */
  const [applied, setApplied] = useState(p.revealed ? beats.length : 0)
  /** 昇格の合図を出したか。 */
  const [promoted, setPromoted] = useState(false)
  const done = applied >= beats.length
  const flying = applied < shown
  const firstPromotion = beats.findIndex(beat => beat.promotion)
  /** いったん全部が出そろったように見せている間（この後に昇格の合図）。 */
  const awaitingPromotion = !flying && shown === firstPromotion && !promoted
  const { onRevealed } = p
  const stageRef = useRef<HTMLDivElement | null>(null)

  const settleNext = () => {
    if (shown >= beats.length) return
    setShown(shown + 1)
    void playSe(selectSe(LUCK_CUES[beats[shown].step.luck], `summon-reveal:${shown}`))
  }
  const applyShown = () => {
    if (applied >= shown) return
    setApplied(shown)
    void playSe(selectSe('cardAdd', `summon-reveal:apply:${shown}`))
    if (shown >= beats.length) {
      void playSe(selectSe('reward', 'summon-reveal:done'))
      onRevealed()
    }
  }
  const startPromotion = () => {
    setPromoted(true)
    void playSe(selectSe('ultimate', 'summon-reveal:promotion'))
  }
  const advance = flying ? applyShown : awaitingPromotion ? startPromotion : settleNext

  useEffect(() => {
    if (shown >= beats.length && applied >= shown) return
    let wait: number
    if (flying) wait = applyDelayMs(effectiveMotionLevel)
    else if (awaitingPromotion) wait = holdAfterApplyMs(effectiveMotionLevel) + promotionPauseMs(effectiveMotionLevel)
    else {
      wait = rollDurationMs(beats[shown].step.luck, effectiveMotionLevel)
        + (shown === 0
          ? (effectiveMotionLevel === 'full' ? INTRO_MS : 0)
          : shown === firstPromotion
            ? promotionCueMs(effectiveMotionLevel)
            : holdAfterApplyMs(effectiveMotionLevel))
    }
    const timer = window.setTimeout(advance, wait)
    return () => window.clearTimeout(timer)
    // advance は shown・applied・promoted・beats から決まる。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, applied, promoted, beats, effectiveMotionLevel])

  // 決まった結果が、行からカードのその部分へ飛んで行く（どこが決まったかを目で追える）。
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage || !flying || effectiveMotionLevel !== 'full') return
    const step = beats[shown - 1].step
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
  }, [shown, flying, beats, effectiveMotionLevel])

  const spec = parseSummonCardId(p.cardId)
  const source = spec ? p.meta.sources[spec.sourceId] : undefined
  const unknown = beats.length === 0
  /** 今並んでいる行と、カードに入っている行（昇格で書き換わった行は新しい方）。 */
  const rows = revealRowsAfter(beats, shown)
  const cardRows = revealRowsAfter(beats, applied)
  const cardRarityRow = cardRows.find(step => step?.kind === 'rarity')
  const cardCostRow = cardRows.find(step => step?.kind === 'cost')
  const sourceShown = cardRows.some(step => step?.kind === 'source') || unknown
  const rarityShown = cardRarityRow !== undefined || unknown
  const costShown = cardCostRow !== undefined || unknown
  const cardRarity = cardRarityRow?.kind === 'rarity' ? cardRarityRow.rarity : spec?.rarity ?? 1
  const cardCost = cardCostRow?.kind === 'cost' ? cardCostRow.cost : Math.max(0, spec?.cost ?? 0)
  const shownBonusTexts = cardRows.flatMap(step => (step?.kind === 'bonus' ? [step.text] : []))
  const hp = source ? Math.min(Math.max(spec?.currentHp ?? source.hp, 1), Math.max(1, source.hp)) : 0
  const description = source
    ? [source.descriptionTemplate.replace('{hp}', String(hp)), ...shownBonusTexts].join('\n')
    : ''

  const heatLevel = Math.min(3, Math.ceil(revealHeat(rows.filter(Boolean), rows.length) / 2))
  const lastBeat = shown > 0 && !unknown ? beats[Math.min(shown, beats.length) - 1] : null
  const lastLuck: RevealLuck = lastBeat?.step.luck ?? 0
  const appliedBeat = applied > 0 && !unknown ? beats[Math.min(applied, beats.length) - 1] : null
  const appliedStep = appliedBeat?.step ?? null
  const rollingBeat = shown < beats.length && !flying && !awaitingPromotion ? beats[shown] : null
  const rarityCode = rarityShown && spec ? rarityCodeFromNumber(cardRarity) : 'c'
  const live = !p.revealed
  /** 昇格の間（合図が入ってから、全部が本当の結果になるまで）。 */
  const promoting = live && promoted && !done
  /** 行ごとの、その行を最後に決めた拍の番号（決め直した行の動きを掛け直すための鍵）。 */
  const rowBeat: number[] = []
  for (let i = 0; i < shown; i++) rowBeat[beats[i].row] = i
  /** 並べる行: 決まった行。回っている拍の行は「回っている」に差し替え、新しい行なら下に足す。 */
  const rowCount = Math.max(rows.length, rollingBeat ? rollingBeat.row + 1 : 0)
  // 絵の欄: 何も無い → 落とした敵の絵（背景なし）→ レアリティの背景、の順に入る。
  const art = (
    <>
      <div className="summon-reveal-art-empty" />
      {rarityShown && source && (
        <div key={rarityCode} className={`summon-reveal-art-bg${live ? ' is-entering' : ''}`} data-rarity={rarityCode} />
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
        data-promotion={promoting ? 'on' : undefined}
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
            data-shown={shown}
            data-applied={applied}
            data-flash={live && appliedStep ? (appliedStep.kind === 'noBonus' ? 'bonus' : appliedStep.kind) : undefined}
            data-rarity={rarityCode}
          >
            <div className="summon-reveal__card-face">
              <Card
                cardId={p.cardId}
                name={sourceShown && source ? source.name : ''}
                cost={costShown && spec ? cardCost : ''}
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
                data-promotion={appliedBeat?.promotion ? 'on' : undefined}
                data-rarity={appliedStep.kind === 'rarity' ? rarityCode : undefined}
                aria-hidden="true"
              />
            ))}
            {/* 昇格の合図: カードを光が走り抜け、まだ終わっていないと分かる。 */}
            {promoting && shown === firstPromotion && !flying && (
              <span className="summon-reveal__promo" aria-hidden="true">
                <span className="summon-reveal__promo-sweep" />
                {flashesEnabled && <span className="summon-reveal__promo-flash" />}
              </span>
            )}
          </div>
        </div>

        <ol className="summon-reveal__rows">
          {Array.from({ length: rowCount }, (_, index) => {
            if (rollingBeat && rollingBeat.row === index) {
              const rollingStep = rollingBeat.step
              return (
                <li
                  key={`rolling-${shown}`}
                  className="summon-reveal__row"
                  data-testid="summon-reveal-row"
                  data-kind={rollingStep.kind === 'noBonus' ? 'bonus' : rollingStep.kind}
                  data-state="rolling"
                  data-promotion={rollingBeat.promotion ? 'on' : undefined}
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
              )
            }
            const step = rows[index]
            if (!step) return null
            const promotedRow = beats[rowBeat[index]]?.promotion === true
            return (
              <li
                key={`${index}-${rowBeat[index]}`}
                className="summon-reveal__row"
                data-testid="summon-reveal-row"
                data-kind={step.kind === 'noBonus' ? 'bonus-none' : step.kind}
                data-state="settled"
                data-luck={step.luck}
                data-rarity={step.kind === 'rarity' ? rarityCodeFromNumber(step.rarity) : undefined}
                data-promotion={live && promotedRow ? 'on' : undefined}
                data-reveal-row-last={lastBeat && index === lastBeat.row ? '' : undefined}
              >
                <span className="summon-reveal__label">{ROW_LABELS[step.kind]}</span>
                <span className="summon-reveal__value"><RowValue step={step} /></span>
              </li>
            )
          })}
        </ol>

        {promoting && shown === firstPromotion && !flying && (
          <span className="summon-reveal__call summon-reveal__call--promo" aria-hidden="true">RANK UP!!</span>
        )}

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
            onClick={advance}
          />
        )}
      </div>
    </Popup>
  )
}
