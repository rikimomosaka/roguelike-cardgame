import { publicPlay } from '../publicPlay'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RewardStateDto } from '../api/types'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { cardDisplay } from '../components/cardDisplay'
import { prepareDeckFlight } from '../components/storageMotion'
import { Popup } from '../components/Popup'
import { getRelicTooltipContent } from '../components/relicTooltip'
import { useTooltipTarget } from '../components/Tooltip'
import { rarityCodeFromNumber } from '../components/rarity'
import type { TooltipContent } from '../components/Tooltip'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { useRelicCatalog } from '../hooks/useRelicCatalog'
import { useSummonCardCatalog } from '../hooks/useSummonCardCatalog'
import { parseSummonCardId } from '../api/summonCards'
import { SummonRevealModal } from './SummonRevealModal'
import { SummonCardIcon } from '../components/SummonCardIcon'
import { potionIcon, relicIcon, systemIcon } from '../presentation/assets'
import { hasUnclaimedReward } from './rewardPresentation'
import './RewardPopup.css'

type Props = {
  reward: RewardStateDto
  /** 練習の現在地で開き直した時は、判明済みの抽選結果を引き継ぐ。 */
  tutorial?: {
    next: 'gold' | 'potion' | 'card' | 'summon' | null
    revealed: boolean
    onPicker: () => void
    onReveal: () => void
    onDeckArrival?: (summon: boolean) => void
    onPass: () => void
    canFinish: boolean
  }
  roomRun?: boolean
  onPackCard?: (cardId: string) => Promise<void>
  onClaimGold: () => Promise<void>
  onClaimPotion: () => Promise<void>
  onPickCard: (cardId: string) => Promise<void>
  onSkipCard: () => Promise<void>
  onProceed: () => void
  onClaimRelic: () => Promise<void>
  onRerollCard?: () => Promise<void>  // Phase 10.6.B T7: relic 所持時のみ提供される
  /** サモンカード（倒した敵が落とした物）を受け取る。中身の演出を見終えてから、プレイヤーが選んだ時に呼ぶ。 */
  onClaimSummonCard?: () => Promise<void>
  /** サモンカードの演出で、嘘の結果を先に見せるかどうかの乱数（テスト用。ふつうは Math.random）。 */
  summonRevealRng?: () => number
  /** ボスの報酬で、次の層へ行かずに帰る（途中帰還）。渡した時だけ「帰還する」を出す。 */
  onReturnHome?: () => Promise<void>
}

export function RewardPopup(p: Props) {
  const [selectedCard, setSelectedCard] = useState<string | null>(null)
  const [cardView, setCardView] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [justClaimed, setJustClaimed] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmReturn, setConfirmReturn] = useState(false)
  const r = p.reward
  const canReturnHome = r.isBossReward && p.onReturnHome !== undefined
  const locked = (kind: NonNullable<Props['tutorial']>['next']) => !!p.tutorial && p.tutorial.next !== kind
  const cardResolved = r.cardStatus === 'Claimed'
  const { names: cardNames, catalog: cardCatalog } = useCardCatalog()
  const { names: potionNames, catalog: potionCatalog } = usePotionCatalog()
  const { names: relicNames, catalog: relicCatalog } = useRelicCatalog()
  const cardLabel = (id: string) => cardNames[id] ?? id
  const potionLabel = (id: string) => potionNames[id] ?? id
  const relicTooltipContent = useMemo(
    () => r.relicId
      ? getRelicTooltipContent(r.relicId, relicCatalog, relicNames)
      : null,
    [r.relicId, relicCatalog, relicNames],
  )
  const relicTip = useTooltipTarget(relicTooltipContent)
  const potionTooltipContent = useMemo<TooltipContent | null>(
    () => {
      if (!r.potionId) return null
      const entry = potionCatalog?.[r.potionId]
      return {
        name: entry?.name ?? r.potionId,
        shape: entry?.shape,
        rarity: entry !== undefined ? rarityCodeFromNumber(entry.rarity) : undefined,
        desc: entry?.description ?? '消耗品の効果情報はありません。',
      }
    },
    [r.potionId, potionCatalog],
  )
  const potionTip = useTooltipTarget(potionTooltipContent)
  // サモンカード: カーソルを合わせると、カードそのものを出す。
  const summonCardId = r.summonCardId ?? null
  const summonClaimed = r.summonCardClaimed ?? true
  const summonMeta = useSummonCardCatalog()
  // サモンカードは、中身を見せる演出が終わるまで名前も説明も出さない（何が落ちたかは演出で知る）。
  const [summonRevealOpen, setSummonRevealOpen] = useState(false)
  const [summonRevealedId, setSummonRevealedId] = useState<string | null>(p.tutorial?.revealed ? summonCardId : null)
  const summonKnown = summonCardId !== null && (summonClaimed || summonRevealedId === summonCardId)
  const summonName = summonCardId
    ? summonMeta.sources[parseSummonCardId(summonCardId)?.sourceId ?? '']?.name ?? cardLabel(summonCardId)
    : ''
  // 演出から戻った直後は、カーソルの下にたまたま行があっても説明（カードの絵）を出さない。
  // カーソルが行の外で動いてから、改めて合わせた時に出す。
  const [summonTipArmed, setSummonTipArmed] = useState(true)
  const summonRowRef = useRef<HTMLLIElement | null>(null)
  useEffect(() => {
    if (summonTipArmed || summonRevealOpen) return
    const onMove = (e: MouseEvent) => {
      const row = summonRowRef.current
      if (row && e.target instanceof Node && row.contains(e.target)) return
      setSummonTipArmed(true)
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [summonTipArmed, summonRevealOpen])
  const summonTooltipContent = useMemo<TooltipContent | null>(
    () => {
      if (!summonCardId || !summonKnown || !summonTipArmed) return null
      const entry = cardCatalog?.[summonCardId]
      return {
        name: entry?.name ?? summonCardId,
        rarity: entry !== undefined ? rarityCodeFromNumber(entry.rarity) : undefined,
        desc: entry?.description ?? '',
        card: summonCardId,
      }
    },
    [summonCardId, summonKnown, summonTipArmed, cardCatalog],
  )
  const summonTip = useTooltipTarget(summonTooltipContent)
  function openSummonReveal() {
    // 行が消えると mouseleave / blur が届かない。開く前に消し、戻って行を離れるまで再表示しない。
    summonTip.onMouseLeave()
    setSummonTipArmed(false)
    setSummonRevealOpen(true)
  }

  async function runAction(key: string, action: () => void | Promise<void>, fly?: () => Promise<void>): Promise<boolean> {
    if (pending !== null) return false
    setActionError(null)
    setJustClaimed(null)
    setPending(key)
    try {
      await action()
      setJustClaimed(key)
      if (fly) await fly().catch(() => { /* 受取済み。演出が中断されても次の案内へ進む。 */ })
      return true
    } catch {
      setActionError('報酬を受け取れませんでした。もう一度お試しください。')
      return false
    } finally {
      setPending(null)
    }
  }

  // Reroll は Pending 限定 (server も同条件で 400)。cardResolved (Claimed) のチェックでは
  // soft-skip 後の Skipped 状態を捉えられないため、cardStatus を直接見る。
  const canReroll = r.cardStatus === 'Pending' && !r.rerollUsed && r.rerollAvailable && p.onRerollCard !== undefined

  // サモンカードの演出は、報酬の窓の代わりに画面いっぱいで出す（入れ子にすると報酬の窓の大きさに押し込められる）。
  if (summonCardId && summonRevealOpen && !summonClaimed) {
    return (
      <SummonRevealModal
        key={summonCardId}
        cardId={summonCardId}
        meta={summonMeta}
        revealed={summonRevealedId === summonCardId}
        claimed={summonClaimed}
        pending={pending !== null}
        onRevealed={() => {
          setSummonRevealedId(summonCardId)
          p.tutorial?.onReveal()
        }}
        onTake={() => {
          if (!p.onClaimSummonCard) return
          const fly = prepareDeckFlight('.summon-reveal__card-face .card')
          void runAction('summon', p.onClaimSummonCard, fly).then(succeeded => {
            if (!succeeded) return
            setSummonRevealOpen(false)
            p.tutorial?.onDeckArrival?.(true)
          })
        }}
        onClose={() => {
          setSummonRevealOpen(false)
          p.tutorial?.onPass()
        }}
        rng={p.summonRevealRng}
      />
    )
  }

  if (cardView && !cardResolved) {
    function selectCard(id: string | null) {
      setActionError(null)
      setSelectedCard(selectedCard === id ? null : id)
    }

    async function choose(destination: 'deck' | 'pack') {
      const receive = destination === 'deck' ? p.onPickCard : p.onPackCard
      if (!selectedCard || !receive) return
      const fly = destination === 'deck' ? prepareDeckFlight('.rw-picker__card[aria-pressed=true] .card') : undefined
      if (await runAction('card:' + selectedCard, () => receive(selectedCard), fly)) {
        setSelectedCard(null)
        if (destination === 'deck') {
          setCardView(false)
          p.tutorial?.onDeckArrival?.(false)
        }
      }
    }

    return (
      <Popup
        open
        variant="picker"
        title="カードを選ぶ"
        width={680}
        footerAlign="center"
        footer={
          <div className="rw-picker__footer-actions">
            {selectedCard ? <>
              {p.onPackCard && (
                <Button disabled={!!pending} onClick={() => void choose('pack')}>
                  <img src={relicIcon('wide_backpack')} alt="" draggable={false} />
                  バックパックへ
                </Button>
              )}
              <Button data-center variant="secondary" disabled={!!pending} onClick={() => selectCard(null)}>戻る</Button>
              <Button disabled={!!pending} onClick={() => void choose('deck')}>
                <img src={systemIcon('deck')} alt="" draggable={false} />
                デッキへ
              </Button>
            </> : <>
              {canReroll && (
                <Button
                  variant="secondary"
                  onClick={() => void runAction('reroll', p.onRerollCard!)}
                  aria-label="リロール"
                  disabled={pending !== null}
                >
                  {pending === 'reroll' ? '再抽選中…' : 'リロール'}
                </Button>
              )}
              <Button
                data-center
                variant="secondary"
                onClick={async () => {
                  const succeeded = r.cardStatus !== 'Pending'
                    || await runAction('skip-card', p.onSkipCard)
                  if (succeeded) setCardView(false)
                }}
                aria-label="閉じる"
                disabled={pending !== null}
              >
                閉じる
              </Button>
            </>}
          </div>
        }
      >
        <div className="rw-picker">
          {r.cardChoices.map(cid => {
            const disp = cardDisplay(cid, cardCatalog, cardLabel(cid))
            return (
              <button
                key={cid}
                type="button"
                className="rw-picker__card"
                onClick={() => selectCard(cid)}
                aria-pressed={selectedCard === cid}
                aria-label={cardLabel(cid)}
                disabled={pending !== null}
              >
                <Card
                  cardId={cid}
                  selected={selectedCard === cid}
                  name={disp.name}
                  cost={disp.cost}
                  type={disp.type}
                  rarity={disp.rarity}
                  poolClass={disp.poolClass}
                  description={disp.description}
                  upgradedDescription={disp.upgradedDescription}
                />
              </button>
            )
          })}
          {actionError && <p className="rw-error" role="alert">{actionError}</p>}
        </div>
      </Popup>
    )
  }

  return (
    <Popup
      open
      variant="modal"
      title="報酬"
      subtitle={hasUnclaimedReward(r) && (
        <span className="rw-warning">
          {r.isBossReward
            ? (publicPlay() ? '帰還すると、未受取の報酬は失われます。' : '次の層へ進むと、未受取の報酬は失われます。')
            : p.roomRun
              ? '現在地で再び開けます。投票すると自分の未受取の報酬は失われます。'
              : '現在地で再び開けます。移動すると未受取の報酬は失われます。'}
        </span>
      )}
      width={620}
      footerAlign="center"
      footer={confirmReturn && canReturnHome ? (
        <div className="rw-return" role="alertdialog" aria-label="帰還の確認">
          <p className="rw-return__text">
            ここで帰ると、ランは終わります（途中帰還）。手に入れたサモンカードは持ち帰れます。
          </p>
          <div className="rw-return__buttons">
            <Button
              onClick={() => void runAction('return-home', () => p.onReturnHome!())}
              disabled={pending !== null}
            >
              帰還する
            </Button>
            <Button variant="secondary" onClick={() => setConfirmReturn(false)} disabled={pending !== null}>
              やめる
            </Button>
          </div>
        </div>
      ) : (
        <>
          {(!publicPlay() || !r.isBossReward) && <Button
            data-lesson-next={p.tutorial?.canFinish || undefined}
            onClick={() => void runAction('proceed', p.onProceed)}
            disabled={pending !== null}
          >
            {r.isBossReward ? '次の層へ' : '閉じる'}
          </Button>}
          {canReturnHome && (
            <Button variant="secondary" onClick={() => setConfirmReturn(true)} disabled={pending !== null}>
              帰還する
            </Button>
          )}
        </>
      )}
    >
      <div className="rw-feedback" aria-live="polite" aria-atomic="true">
        {pending && <span role="status">報酬を受け取っています…</span>}
      </div>
      {actionError && <p className="rw-error" role="alert">{actionError}</p>}
      <ul className="rw-list" aria-busy={pending !== null}>
        {r.gold > 0 && (
          <li className={`rw-row rw-row--gold${r.goldClaimed ? ' is-claimed' : ''}${justClaimed === 'gold' ? ' is-claimed-now' : ''}`}>
            <button
              type="button"
              className="rw-tile"
              disabled={r.goldClaimed || locked('gold') || pending !== null}
              onClick={() => void runAction('gold', p.onClaimGold)}
            >
              <span className="rw-tile__icon" aria-hidden="true">
                {r.goldClaimed ? '✓' : <img src={systemIcon('gold')} alt="" draggable={false} />}
              </span>
              <span className="rw-num">{r.gold}</span> ゴールド
            </button>
          </li>
        )}
        {r.potionId && (
          <li className={`rw-row rw-row--potion${r.potionClaimed ? ' is-claimed' : ''}${justClaimed === 'potion' ? ' is-claimed-now' : ''}`} {...potionTip}>
            <button
              type="button"
              className="rw-tile"
              disabled={r.potionClaimed || locked('potion') || pending !== null}
              onClick={() => void runAction('potion', p.onClaimPotion)}
            >
              <span className="rw-tile__icon" aria-hidden="true">
                {r.potionClaimed ? '✓' : <img src={potionIcon(r.potionId)} alt="" draggable={false} />}
              </span>
              {potionLabel(r.potionId)}
            </button>
          </li>
        )}
        {r.cardChoices.length > 0 && (
          <li className={`rw-row rw-row--card${cardResolved ? ' is-claimed' : ''}`}>
            <button
              type="button"
              className="rw-tile"
              disabled={cardResolved || locked('card') || pending !== null}
              onClick={() => {
                setCardView(true)
                p.tutorial?.onPicker()
              }}
            >
              <span className="rw-tile__icon" aria-hidden="true">
                {cardResolved ? '✓' : <img src={systemIcon('reward')} alt="" draggable={false} />}
              </span>
              カード報酬
            </button>
          </li>
        )}
        {r.relicId && (
          <li className={`rw-row rw-row--relic${r.relicClaimed ? ' is-claimed' : ''}${justClaimed === 'relic' ? ' is-claimed-now' : ''}`}>
            <button
              type="button"
              className="rw-tile"
              disabled={r.relicClaimed || pending !== null}
              onClick={() => void runAction('relic', p.onClaimRelic)}
              {...relicTip}
            >
              <span className="rw-tile__icon" aria-hidden="true">
                {r.relicClaimed ? '✓' : <img src={relicIcon(r.relicId)} alt="" draggable={false} />}
              </span>
              レリック: {relicNames[r.relicId] ?? r.relicId}
            </button>
          </li>
        )}
        {summonCardId && (
          <li
            ref={summonRowRef}
            className={`rw-row rw-row--summon${summonClaimed ? ' is-claimed' : ''}${summonKnown ? ' is-known' : ''}${justClaimed === 'summon' ? ' is-claimed-now' : ''}`}
            data-rarity={summonKnown ? rarityCodeFromNumber(parseSummonCardId(summonCardId)?.rarity ?? 1) : undefined}
          >
            <button
              type="button"
              className="rw-tile"
              aria-label={summonClaimed ? undefined : 'サモンカードを表示'}
              disabled={summonClaimed || locked('summon') || pending !== null || p.onClaimSummonCard === undefined}
              onClick={openSummonReveal}
              {...summonTip}
            >
              <span className="rw-tile__icon" aria-hidden="true">
                {summonClaimed ? '✓' : <SummonCardIcon />}
              </span>
              {summonKnown ? `サモンカード: ${summonName}` : 'サモンカード'}
            </button>
          </li>
        )}
      </ul>
    </Popup>
  )
}
