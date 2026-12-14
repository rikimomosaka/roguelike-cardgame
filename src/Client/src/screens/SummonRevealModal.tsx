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
  applyDelayMs, buildRevealBeats, flyTokenOf, revealStage, revealWaitMs,
  REVEAL_CARD_PARTS, REVEAL_RARITY_LABELS, REVEAL_STAGES, revealHeat, revealRowsAfter,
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
const LUCK_CUES: Record<RevealLuck, SeCueName> = { 0: 'luck0', 1: 'luck1', 2: 'luck2', 3: 'luck3' }
/** 左右の水晶はカードに反映されたレアリティの数だけ灯す。 */
function CrystalDial({ rank }: { rank: number }) {
  return (
    <svg className="summon-reveal__dial" viewBox="-230 -230 460 460" aria-hidden="true">
      <g fill="none" stroke="currentColor">
        <circle r="218" opacity=".5" />
        <circle r="210" strokeWidth="5" strokeDasharray="1 7" />
        <circle r="201" strokeWidth="2" opacity=".75" />
        <circle r="189" strokeDasharray="40 6 2 6" />
        {[0, 45, 90].map(turn => (
          <path key={turn} transform={`rotate(${turn})`} d="M0 -201 174 100H-174Z" opacity=".45" />
        ))}
      </g>
      {[0, 180].map(turn => (
        <g key={turn} transform={`rotate(${turn})`}>
          {[-24, -8, 8, 24].map((angle, i) => (
            <g key={angle} transform={`rotate(${angle}) translate(202 0)`}>
              <path d="M-26 0 0 -14 26 0 0 14Z" fill="#301909" stroke="#c69555" />
              <g className={i < rank ? 'is-lit' : undefined} fill="#70482b">
                <path d="M-19 0 0 -10 19 0 0 10Z" />
                <path d="M-19 0 0 -10V0L0 10Z" fill="#fff" opacity=".38" />
                <path d="M0 0H19L0 10Z" fill="#160804" opacity=".5" />
              </g>
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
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
  const [settledCount, setShown] = useState(0)
  /** カードに入った拍の数（行が決まった少し後に追い付く）。 */
  const [appliedCount, setApplied] = useState(0)
  // 初回完了時も親の revealed は true に変わる。開いた時の状態で再表示と区別する。
  const [omitted, setOmitted] = useState(p.revealed)
  const completed = useRef(p.revealed)
  const instant = omitted || effectiveMotionLevel === 'off'
  const shown = instant || p.revealed ? beats.length : settledCount
  const applied = instant || p.revealed ? beats.length : appliedCount
  /** 昇格の合図を出したか。 */
  const [promoted, setPromoted] = useState(false)
  const done = applied >= beats.length
  const flying = applied < shown
  const firstPromotion = beats.findIndex(beat => beat.promotion)
  /** いったん全部が出そろったように見せている間（この後に昇格の合図）。 */
  const awaitingPromotion = !flying && shown === firstPromotion && !promoted
  const { onRevealed } = p
  const stageRef = useRef<HTMLDivElement | null>(null)

  // 飛行中や昇格前でも、残りの拍を一度に反映する。入手処理はボタンに限る。
  const finishReveal = (skip: boolean) => {
    if (completed.current || !beats.length) return
    completed.current = true
    if (skip) setOmitted(true)
    void playSe(selectSe('reward', 'summon-reveal:done'))
    onRevealed()
  }
  const settleNext = () => {
    if (completed.current || shown >= beats.length) return
    setShown(shown + 1)
    void playSe(selectSe(LUCK_CUES[beats[shown].step.luck], `summon-reveal:${shown}`))
  }
  const applyShown = () => {
    if (completed.current || applied >= shown) return
    setApplied(shown)
    void playSe(selectSe('cardAdd', `summon-reveal:apply:${shown}`))
    if (shown >= beats.length) finishReveal(false)
  }
  const startPromotion = () => {
    if (completed.current) return
    setPromoted(true)
    void playSe(selectSe('promote', 'summon-reveal:promotion'))
  }
  const advance = flying ? applyShown : awaitingPromotion ? startPromotion : settleNext

  const rollingBeat = shown < beats.length && !flying && !awaitingPromotion ? beats[shown] : null
  const wait = revealWaitMs(effectiveMotionLevel, rollingBeat, shown === 0, shown === firstPromotion, flying)

  useEffect(() => {
    if (effectiveMotionLevel === 'off') {
      finishReveal(true)
      return
    }
    if (done) return
    const timer = window.setTimeout(advance, wait)
    return () => window.clearTimeout(timer)
    // 親の再描画では時計を戻さず、拍やモーション設定が変わった時だけ更新する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, applied, promoted, beats, effectiveMotionLevel, wait, done])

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
      { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 0, easing: 'ease-out' },
      { transform: `translate(${dx * 0.15}px, ${dy * 0.15 - 26}px) scale(1.25)`, opacity: 1, offset: 0.3, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${dy}px) scale(0.7)`, opacity: 1, offset: 0.98 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0, offset: 1 },
    ], { duration: applyDelayMs('full'), fill: 'forwards' })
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
  const rarityCode = rarityShown && spec ? rarityCodeFromNumber(cardRarity) : 'c'
  const live = !instant
  const animate = live && effectiveMotionLevel === 'full'
  const sparkle = animate && flashesEnabled
  const stageIndex = done ? REVEAL_STAGES.length : revealStage(rollingBeat?.step.kind ?? lastBeat?.step.kind ?? 'source')
  const rank = cardRarityRow?.kind === 'rarity' ? cardRarityRow.rarity : 0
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
        <div key={rarityCode} className={`summon-reveal-art-bg${sparkle ? ' is-entering' : ''}`} data-rarity={rarityCode} />
      )}
      {sourceShown && source && (
        <OwnerCardArt
          owner={{ kind: source.isEnemy ? 'enemies' : 'units', imageId: source.imageId }}
          tone="summon-bare"
          mirrored={source.isEnemy}
          entering={sparkle}
        />
      )}
    </>
  )

  return (
    <Popup
      open
      variant="modal"
      title="サモンカード"
      headRight={
        <div className="summon-reveal__track" role="group" aria-label="抽選の進み具合">
          {promoting && <b>昇格</b>}
          {REVEAL_STAGES.map((kind, i) => (
            <span key={kind} aria-current={i === stageIndex ? 'step' : undefined}
              className={i < stageIndex ? 'is-set' : undefined}>{ROW_LABELS[kind]}</span>
          ))}
        </div>
      }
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
        <div className="summon-reveal__controls">
          <p className="summon-reveal__hint">カードや項目を押すと１段階ずつ早送り</p>
          <Button variant="secondary" data-audio-ui="off" onClick={() => finishReveal(true)}>演出をスキップ</Button>
        </div>
      )}
    >
      <div
        ref={stageRef}
        className={`summon-reveal${done ? ' is-done' : ''}${live ? '' : ' is-replay'}`}
        data-heat={heatLevel}
        data-rank={rank}
        data-motion={effectiveMotionLevel}
        data-sparkle={sparkle ? 'on' : 'off'}
        data-last-luck={lastLuck}
        data-tick={shown % 2}
        data-shake={animate && screenShakeEnabled ? 'on' : 'off'}
        data-promotion={promoting ? 'on' : undefined}
      >
        <div className="summon-reveal__aura" aria-hidden="true" />
        {shown > 0 && sparkle && (
          <div key={shown} className="summon-reveal__burst" data-luck={lastLuck} aria-hidden="true">
            <span className="summon-reveal__rays" />
            {lastLuck >= 2 && <span className="summon-reveal__flash" />}
          </div>
        )}

        <div className="summon-reveal__card">
          <CrystalDial rank={rank} />
          {sparkle && appliedStep && (done || appliedStep.kind === 'rarity') && (
            <span key={applied} className="summon-reveal__facets" aria-hidden="true">
              {Array.from({ length: 4 + rank * 4 }, (_, i) => (
                <i key={i} style={{ rotate: `${i * 90 / (rank + 1)}deg`, animationDelay: `${(done ? 44 : 30) + (i % 3) * 30}ms` }} />
              ))}
            </span>
          )}
          <div
            className="summon-reveal__card-box"
            data-testid="summon-reveal-card"
            data-shown={shown}
            data-applied={applied}
            data-flash={sparkle && appliedStep ? (appliedStep.kind === 'noBonus' ? 'bonus' : appliedStep.kind) : undefined}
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
            {sparkle && appliedStep && REVEAL_CARD_PARTS[appliedStep.kind].map(part => (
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
            {sparkle && promoting && shown === firstPromotion && !flying && (
              <span className="summon-reveal__promo" aria-hidden="true">
                <span className="summon-reveal__promo-sweep" />
                <span className="summon-reveal__promo-flash" />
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
                  style={{ '--draw-ms': `${wait}ms` } as React.CSSProperties}
                  data-promotion={rollingBeat.promotion ? 'on' : undefined}
                >
                  <span className="summon-reveal__label">{ROW_LABELS[rollingStep.kind]}</span>
                  <span className="summon-reveal__value">
                    <span className="summon-reveal__rolling-text">{rollingBeat.promotion ? '昇格中…' : '抽選中…'}</span>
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
                {step.kind === 'rarity' && (
                  <span className="summon-reveal__gems" aria-hidden="true">
                    {Array.from({ length: step.rarity }, (_, i) => (
                      <i key={i} style={{ animationDelay: `${150 + i * 21}ms` }} />
                    ))}
                  </span>
                )}
              </li>
            )
          })}
        </ol>

        {animate && promoting && shown === firstPromotion && !flying && (
          <span className="summon-reveal__call summon-reveal__call--promo" aria-hidden="true">RANK UP!!</span>
        )}

        {shown > 0 && animate && !done && !(promoting && shown === firstPromotion) && LUCK_CALLS[lastLuck] && (
          <span key={`call-${shown}`} className="summon-reveal__call" data-luck={lastLuck} aria-hidden="true">
            {LUCK_CALLS[lastLuck]}
          </span>
        )}

        {!done && (
          <button
            type="button"
            className="summon-reveal__skip"
            aria-label="演出を進める"
            data-audio-ui="off"
            onClick={advance}
          />
        )}
      </div>
    </Popup>
  )
}
