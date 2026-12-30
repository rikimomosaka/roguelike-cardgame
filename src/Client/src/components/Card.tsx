import { UpgradeBadge } from './UpgradeBadge'
import { useEffect, useMemo, useState } from 'react'
import type { KeyboardEventHandler, MouseEventHandler, ReactNode } from 'react'
import { useTooltipTarget } from './Tooltip'
import type { TooltipContent } from './Tooltip'
import type { TooltipCostChange } from './Tooltip'
import { CardDesc } from './CardDesc'
import { useCardCatalog } from '../hooks/useCardCatalog'
import { useUnitCatalog } from '../hooks/useUnitCatalog'
import type { CardPoolClass } from '../api/catalog'
import { usePresentationSettings } from '../presentation/PresentationContext'
import { cardArt, cardArtFull, cardFrame } from '../presentation/assets'
import { AmbientScene } from './ambient/AmbientScene'
import { legendaryCardScene } from './ambient/legendaryCardScenes'
import {
  isEnemyCardId, isSharedBasicCardId, OwnerCardArt, ownerArtTone, useBasicCardFrameClass, useCardArtHero, useCardArtOwner,
  type SummonArtTone,
} from './CardArtOwner'
import './Card.css'

export type CardType = 'attack' | 'skill' | 'power' | 'curse' | 'status' | 'unit'
export type CardRarity = 'c' | 'r' | 'e' | 'l' | 't'

/** enemy = 敵専用のカード（所属が Enemy、または ID が enemy_ で始まる）。クラス・ユニバーサルとは別の禍々しい枠。 */
type CardFrameAffiliation = 'striker' | 'guardian' | 'tactician' | 'enhancer' | 'universal' | 'curse' | 'enemy'

const KNOWN_POOL_CLASSES: Readonly<Record<string, Exclude<CardFrameAffiliation, 'curse' | 'enemy'>>> = {
  striker: 'striker',
  guardian: 'guardian',
  tactician: 'tactician',
  enhancer: 'enhancer',
  universal: 'universal',
}
const FRAME_AFFILIATION_LABELS: Readonly<Record<CardFrameAffiliation, string>> = {
  striker: 'Striker',
  guardian: 'Guardian',
  tactician: 'Tactician',
  enhancer: 'Enhancer',
  universal: 'Universal',
  curse: 'Curse',
  enemy: 'Enemy',
}

const SUMMON_ART_TONES: Readonly<Partial<Record<CardRarity, SummonArtTone>>> = {
  c: 'summon-c', r: 'summon-r', e: 'summon-e', l: 'summon-l',
}

function resolveFrameAffiliation(
  type: CardType,
  poolClass: CardPoolClass | null | undefined,
  cardId?: string | null,
): CardFrameAffiliation {
  if (type === 'curse') return 'curse'
  if (isEnemyCardId(cardId)) return 'enemy'

  const normalizedPool = typeof poolClass === 'string' ? poolClass.toLowerCase() : ''
  if (normalizedPool === 'enemy') return 'enemy'
  return KNOWN_POOL_CLASSES[normalizedPool] ?? 'universal'
}

// CSS only needs three fitting bands: one glyph, two glyphs, and three or more.
// Capping the value keeps unusually long dev/debug costs inside the same safe band.
function costDigitBand(value: number | string): 1 | 2 | 3 {
  return Math.min(3, Math.max(1, Array.from(String(value)).length)) as 1 | 2 | 3
}

type Props = {
  name: string
  cost: number | string
  /** コンボ参照用の元コスト。現在値と異なるとき下段に表示する。 */
  costOrig?: number | string | null
  /** Authoritative original cost even when the lower visual is not needed. */
  costOriginal?: number | null
  comboReductionEligible?: boolean
  comboContinues?: boolean
  comboRingHighlighted?: boolean
  wildDisabled?: boolean
  /** Show an X over the cost when a status or per-turn limit blocks play. */
  costUnavailable?: boolean
  /** Authoritative ordered cost influences supplied by Core through the DTO. */
  costChanges?: readonly TooltipCostChange[] | null
  type: CardType
  rarity: CardRarity
  /** Acquisition pool used to select the complete affiliation-frame PNG. */
  poolClass?: CardPoolClass | null
  /** カード定義 ID。イラストがあれば art の代わりに表示する。 */
  cardId?: string | null
  art?: ReactNode
  upgraded?: boolean
  selected?: boolean
  locked?: boolean
  className?: string
  description?: string
  upgradedDescription?: string | null
  /** Keep the complete card face visible while suppressing hover details. */
  detailsDisabled?: boolean
  detailsOnFocus?: boolean
  /** The card is an armed 伏策 waiting in the normal Exhaust pile. */
  contingencyArmed?: boolean
  /** Authoritative trigger label without the `伏策待機中：` prefix. */
  contingencyTriggerText?: string | null
  ariaHidden?: boolean
  onClick?: MouseEventHandler<HTMLDivElement>
  onMouseEnter?: MouseEventHandler<HTMLDivElement>
  onMouseLeave?: MouseEventHandler<HTMLDivElement>
}

export function Card({
  name,
  cost,
  costOrig,
  costOriginal,
  comboReductionEligible = false,
  comboContinues,
  comboRingHighlighted,
  wildDisabled = false,
  costUnavailable = false,
  costChanges,
  type,
  rarity,
  poolClass,
  cardId,
  art,
  upgraded,
  selected,
  locked,
  className,
  description,
  upgradedDescription,
  detailsDisabled = false,
  detailsOnFocus = false,
  contingencyArmed = false,
  contingencyTriggerText,
  ariaHidden,
  onClick,
  onMouseEnter,
  onMouseLeave,
}: Props) {
  // 全クラス共通の基本カードは、遊んでいるキャラのクラスの枠で出す（初期デッキの一覧でも、ラン中でも）。
  const basicFrameClass = useBasicCardFrameClass()
  const frameAffiliation = resolveFrameAffiliation(
    type, isSharedBasicCardId(cardId) && basicFrameClass ? basicFrameClass : poolClass, cardId)
  const frameAffiliationLabel = FRAME_AFFILIATION_LABELS[frameAffiliation]
  // サモンなど、全面絵を使わないレジェンダリーにも四隅のない外枠を使う。
  const legendaryFrame = rarity === 'l' && frameAffiliation !== 'curse' && frameAffiliation !== 'enemy'
  const frameSrc = cardFrame(legendaryFrame ? 'legend' : 'affiliations', frameAffiliation)
  const typeFrameSrc = cardFrame('types', type)
  const costFrameSrc = cardFrame('costs', frameAffiliation)
  // レジェンダリーで全面の絵があるカードは、所属の枠・窓の絵の代わりに、全面の絵と外の縁だけの枠で出す。
  const { settings: { artTheme } } = usePresentationSettings()
  const fullArtSrc = legendaryFrame && !art
    ? cardArtFull(cardId, artTheme)
    : null
  // 敵カードで専用のイラストが無い時は、持ち主の敵のドット絵を色付きの背景で出す。
  const artOwner = useCardArtOwner()
  // サモンカードは、呼ぶ相手のドット絵を、レアリティごとの背景の上に出す（敵は味方の向きに反転）。
  const summonInfo = useCardCatalog().catalog?.[cardId ?? '']?.summon
  const artSrc = cardArt(cardId, useCardArtHero(), artTheme, summonInfo?.imageId ?? artOwner?.imageId)
  const summonTone = SUMMON_ART_TONES[rarity] ?? 'summon-c'
  const ownerArt = art || artSrc
    ? null
    : summonInfo
      ? (
          <OwnerCardArt
            owner={{ kind: summonInfo.isEnemy ? 'enemies' : 'units', imageId: summonInfo.imageId }}
            tone={summonTone}
            mirrored={summonInfo.isEnemy}
          />
        )
      : artOwner && isEnemyCardId(cardId)
        ? <OwnerCardArt owner={artOwner} tone={ownerArtTone(type, description)} />
        : null
  const comboAuraActive = comboRingHighlighted ?? comboContinues ?? comboReductionEligible
  const classes = [
    'card',
    `card--type-${type}`,
    `card--rarity-${rarity}`,
    `card--pool-${frameAffiliation}`,
    comboAuraActive && 'is-combo-continuing',
    selected && 'is-selected',
    fullArtSrc && 'card--legendary',
    locked && 'is-locked',
    contingencyArmed && 'is-contingency-armed',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  // The visible word is baked into the type frame; this label is for assistive technology.
  const typeLabel = type === 'unit' ? 'SUMMON' : type.toUpperCase()

  // Phase 10.5.M6.7: card / unit catalog を読んで marker → JP 名解決に使う。
  //  catalog 未ロード時は names = {} で CardDesc が ID フォールバック。
  const { names: cardCatalogNames } = useCardCatalog()
  const { names: unitCatalogNames } = useUnitCatalog()

  // Why: 右クリック長押し中は upgraded ⇄ unupgraded を反転表示する
  //  (ユーザ要望: 全領域・全リスト共通で +/非+ を比較可能にする)。
  //  upgradedDescription が無いカードでは反転しても意味が無いので無効化。
  const [previewToggle, setPreviewToggle] = useState(false)
  const canPreviewToggle = !detailsDisabled && !!upgradedDescription
  const effectiveUpgraded = canPreviewToggle && previewToggle ? !upgraded : upgraded
  // window 全体で mouseup を拾って、カード外で離した場合もトグル解除。
  useEffect(() => {
    if (!previewToggle) return
    const onUp = (e: globalThis.MouseEvent) => {
      if (e.button === 2) setPreviewToggle(false)
    }
    const onBlur = () => setPreviewToggle(false)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [previewToggle])

  const activeDesc = effectiveUpgraded && upgradedDescription ? upgradedDescription : description
  const numericCost = typeof cost === 'number' ? cost : null
  // `costOriginal` is the authoritative DTO field. Explicit null means that
  // no original-cost comparison should be shown; only undefined falls back to
  // the legacy `costOrig` alias used by older callers.
  const displayedOriginalCost = costOriginal !== undefined ? costOriginal : costOrig
  const hasCostDelta = displayedOriginalCost !== null
    && displayedOriginalCost !== undefined
    && String(displayedOriginalCost) !== String(cost)
  const numericOriginalCost = typeof displayedOriginalCost === 'number'
    ? displayedOriginalCost
    : null
  const numericBreakdownOriginal = numericOriginalCost
  const costNumberClass = numericOriginalCost === null || numericCost === null
    ? 'card__cost-n--same'
    : numericCost < numericOriginalCost
      ? 'card__cost-n--reduced'
      : numericCost > numericOriginalCost
        ? 'card__cost-n--increased'
        : 'card__cost-n--same'
  const costChangeAccessibilityLabel = !hasCostDelta
    ? null
    : numericOriginalCost !== null && numericCost !== null
      ? numericCost < numericOriginalCost
        ? '軽減'
        : numericCost > numericOriginalCost
          ? '増加'
          : '変更'
      : '変更'
  const cardStateAccessibilityLabel = [
    costUnavailable ? '使用不可' : null,
    `現在コスト${cost}`,
    hasCostDelta ? `元コスト${displayedOriginalCost}` : null,
    costChangeAccessibilityLabel,
    comboAuraActive ? 'コンボ継続可能' : null,
  ].filter(Boolean).join('、') + '。'
  const tooltipContent = useMemo<TooltipContent | null>(() => {
    if (detailsDisabled || !activeDesc) return null
    return {
      name: effectiveUpgraded ? <>{name}<UpgradeBadge /></> : name,
      rarity,
      desc: activeDesc,
      disabledKeywords: wildDisabled ? ['wild'] : undefined,
      costBreakdown: numericCost !== null
        && numericBreakdownOriginal !== null
        && costChanges
        && costChanges.length > 0
        ? {
            originalCost: numericBreakdownOriginal,
            currentCost: numericCost,
            changes: costChanges,
          }
        : undefined,
    }
  }, [
    activeDesc,
    costChanges,
    detailsDisabled,
    effectiveUpgraded,
    name,
    numericCost,
    numericBreakdownOriginal,
    rarity,
    wildDisabled,
  ])
  const tip = useTooltipTarget(tooltipContent)
  const contingencyLabel = contingencyArmed
    ? `伏策待機中：${contingencyTriggerText ?? '発動タイミング待ち'}`
    : null

  const combinedEnter: MouseEventHandler<HTMLDivElement> = (e) => {
    tip.onMouseEnter(e)
    onMouseEnter?.(e)
  }
  const combinedLeave: MouseEventHandler<HTMLDivElement> = (e) => {
    tip.onMouseLeave()
    onMouseLeave?.(e)
  }
  const handleContextMenu: MouseEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault()
  }
  const handleMouseDown: MouseEventHandler<HTMLDivElement> = (e) => {
    if (e.button === 2 && canPreviewToggle) setPreviewToggle(true)
  }
  const handleKeyDown: KeyboardEventHandler<HTMLDivElement> = (e) => {
    if (!onClick || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    // Dispatch the same click path as pointer activation so every caller keeps
    // its existing event contract and analytics/game-command handling.
    e.currentTarget.click()
  }

  // Why: onClick 不在時に role/tabIndex 属性を JSX から外して
  // axe/aria の誤検出 (条件式の静的解析不可) を回避する目的。
  const interactiveProps = onClick
    ? { onClick, onKeyDown: handleKeyDown, role: 'button' as const, tabIndex: 0 }
    : {}
  return (
    <div
      className={classes}
      data-card-pool-class={frameAffiliationLabel}
      data-card-affiliation={frameAffiliation}
      aria-hidden={ariaHidden}
      onFocus={detailsOnFocus ? event => {
        if (event.currentTarget.matches(':focus-visible')) tip.onFocus(event)
      } : undefined}
      onBlur={detailsOnFocus ? tip.onBlur : undefined}
      aria-describedby={detailsOnFocus ? tip['aria-describedby'] : undefined}
      onMouseEnter={combinedEnter}
      onMouseMove={tip.onMouseMove}
      onMouseLeave={combinedLeave}
      onTouchStart={tip.onTouchStart}
      onTouchMove={tip.onTouchMove}
      onTouchEnd={tip.onTouchEnd}
      onTouchCancel={tip.onTouchCancel}
      onMouseDown={handleMouseDown}
      onContextMenu={handleContextMenu}
      {...interactiveProps}
    >
      {fullArtSrc ? (
        // レジェンダリー: カード全面が絵。その上に光・粒の演出を重ね、名前と説明文の下だけ少し暗くする。
        <div className="card__full-art" aria-hidden="true">
          <img src={fullArtSrc} alt="" draggable={false} />
          <AmbientScene scene={`card:${cardId}`} definition={legendaryCardScene(cardId, frameAffiliation, fullArtSrc)} />
          <span className="card__full-art-shade" />
        </div>
      ) : (
        <>
          <img
            className="card__affiliation-frame"
            src={frameSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
          />
          <div className="card__illust" aria-hidden="true">
            <div className="card__art-content">{art ?? ownerArt ?? (artSrc ? <img src={artSrc} alt="" draggable={false} /> : <span className="card__seal">ILLUST</span>)}</div>
          </div>
        </>
      )}
      <img
        className="card__type-frame"
        src={typeFrameSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      {fullArtSrc ? (
        <>
          <img
            className="card__legend-frame"
            src={frameSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
          />
          <span className="card__legend-sheen" aria-hidden="true"><i /></span>
        </>
      ) : null}
      {rarity === 't' && (frameAffiliation === 'curse' || frameAffiliation === 'enemy') && (
        <span className="card__token-inlay" aria-hidden="true" />
      )}
      {!locked && <span className="card__jewel" aria-hidden="true" />}
      {comboAuraActive ? (
        <span className="card__combo-aura" aria-hidden="true">
          <span className="card__combo-pulse" />
        </span>
      ) : null}
      {contingencyLabel ? (
        <>
          <div className="card__contingency-ring" aria-hidden="true" />
          <div className="card__contingency-badge" title={contingencyLabel}>
            {contingencyLabel}
          </div>
        </>
      ) : null}
      <div className="card__top">
        {costUnavailable ? (
          <span className="card__cost-unavailable" aria-hidden="true">×</span>
        ) : null}
        {hasCostDelta ? (
          // Why: 現在値と元値をそれぞれ独立した所属別台座へ載せる。元値は
          // 現在値の直下で小さく表示し、実際に支払う値を優先して読ませる。
          <div className="card__cost-stack" aria-hidden="true">
            <div className="card__cost card__cost--current">
              <img
                className="card__cost-base"
                src={costFrameSrc}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <span className={`card__cost-n ${costNumberClass}`} data-digits={costDigitBand(cost)}>{cost}</span>
            </div>
            <div className="card__cost card__cost--orig">
              <img
                className="card__cost-base"
                src={costFrameSrc}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              <span className="card__cost-n" data-digits={costDigitBand(displayedOriginalCost)}>{displayedOriginalCost}</span>
            </div>
          </div>
        ) : (
          <div className="card__cost card__cost--current" aria-hidden="true">
            <img
              className="card__cost-base"
              src={costFrameSrc}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
            <span className={`card__cost-n ${costNumberClass}`} data-digits={costDigitBand(cost)}>{cost}</span>
          </div>
        )}
        <div className="card__name" data-len={name.length}>{name}</div>
        <div className="card__badges">
          {effectiveUpgraded && <UpgradeBadge />}
          <span className="card__engraving" role="img" aria-label="刻印済み" />
        </div>
      </div>
      {/* Why: カード下半分に description (formatter の auto-text) を表示。
          [N:..] / [K:..] / [S:..] 等の marker を CardDesc が span 化、CSS で
          黒フチ + 小さめ font に整形して in-card に収める。 */}
      {activeDesc ? (
        <div className="card__desc">
          {/* Phase 10.5.M6.7: catalog を引いて [C:..] / [U:..] marker を JP 名に解決。
              hook はデフォルト空 names を返すため fetch 失敗環境でも safe (ID 表示)。 */}
          <CardDesc
            text={activeDesc}
            cardNames={cardCatalogNames}
            unitNames={unitCatalogNames}
            disabledKeywords={wildDisabled ? ['wild'] : undefined}
          />
        </div>
      ) : null}
      <span className="card__type">{`TYPE: ${typeLabel}`}</span>
      <span className="card__affiliation-label">{`AFFILIATION: ${frameAffiliationLabel.toUpperCase()}`}</span>
      <span className="card__state-label">{cardStateAccessibilityLabel}</span>
    </div>
  )
}
