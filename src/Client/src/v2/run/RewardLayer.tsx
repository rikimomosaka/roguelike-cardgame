// src/Client/src/v2/run/RewardLayer.tsx
// 報酬。戦い終えた場所で、左に受け取る物、右にカードの候補を並べて見せる（窓を何枚も開かない）。
// カードはパックを開けて 1 枚ずつめくり（CardDeal）、宝箱のマスでは、先に箱を開ける（Chest）。
// 受け取る物が 1 つも無い報酬（イベントのカード報酬）では、左の窓を出さず、カードを真ん中に置く。
import { mapConcept } from '../../presentation/actScenery'
// 「まとめて受け取る」は、カードパックがある間は「パック開封」のすぐ下（開けた後は、札の下の段の右）、無い時は左の窓の下に出す。
import { publicPlay } from '../../publicPlay'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { returnHome } from '../../api/runs'
import { claimGold, claimPotion, claimPotionIfFits, claimRelic, claimSummonCard, editBackpack, pickCard, proceedReward, rerollCardChoices } from '../../api/rewards'
import type { RewardStateDto } from '../../api/types'
import { parseSummonCardId } from '../../api/summonCards'
import { CardDesc } from '../../components/CardDesc'
import { PackShape } from '../../components/Tooltip'
import { needsSorting } from '../../components/packLayout'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { cardBack, potionIcon, relicIcon, systemIcon } from '../../presentation/assets'
import { usePresentationSettings } from '../../presentation'
import { hasUnclaimedReward } from '../../screens/rewardPresentation'
import { coinLift } from '../audio/cues'
import { FxCanvas } from '../fx/FxCanvas'
import { relicLuck, type Luck } from '../fx/luck'
import type { PixelFx } from '../fx/pixelFx'
import { Rays } from '../fx/Rays'
import { prepareFlight } from '../ui/flight'
import { Sheet } from '../ui/kv'
import { useKvSound } from '../ui/kvHooks'
import { CardDeal } from './CardDeal'
import { Chest } from './Chest'
import { packDesignOf } from './packDesign'
import { Scene } from './Scene'
import type { RunCommand, RunTools } from './runTools'
import { markShow, seenShow } from './seen'
import { SummonReveal } from './SummonReveal'
import type { RunClock } from './useRunClock'

const CLAIM_ERROR = '報酬を受け取れませんでした。もう一度お試しください。'
/** まとめて受け取った時に、バックパックに入らなかった消耗品に添える知らせ（品は未受取のまま残る）。 */
const LEFT_FULL = 'バックパックに入りませんでした。「受け取る」で整理できます。'
/** 最後の 1 つを受け取ってから、地図へ戻るまで。 */
const LEAVE_MS = 760
/** 金貨は、多いほどたくさん飛ぶ。 */
const coinCount = (gold: number) => Math.max(5, Math.min(18, Math.round(gold / 50)))

function Loot({ id, luck, icon, name, whose, desc, left, claimed, busy, action, onClaim }: {
  id: 'gold' | 'relic' | 'potion' | 'summon'
  /** よい物は、絵の後ろで光の筋が回る。 */
  luck?: Luck
  icon: ReactNode
  name: string
  /** 名前の 2 行目（めくったサモンカードの、呼べる相手）。 */
  whose?: string
  desc?: ReactNode
  /** まとめて受け取った時に、受け取れずに残った理由（バックパックに入らなかった）。 */
  left?: string
  claimed: boolean
  busy: boolean
  action: string
  onClaim: () => void
}) {
  return (
    <li className="kv-loot" data-loot={id} data-luck={luck} data-claimed={claimed ? 'true' : undefined} data-left={left && !claimed ? 'true' : undefined}>
      <span className="kv-loot__icon" aria-hidden="true">{luck !== undefined && !claimed && <Rays luck={luck} radius={48} dot={2} />}{icon}</span>
      <span className="kv-loot__text">
        <b>{name}</b>
        {whose && <b>{whose}</b>}
        {desc && <span className="kv-loot__desc">{desc}</span>}
      </span>
      {claimed
        ? <span className="kv-loot__done">受取済</span>
        : <button type="button" className="kv-btn kv-btn--small" disabled={busy} onClick={onClaim} aria-label={`${name}${whose ? `「${whose}」` : ''}を${action}`}>{action}</button>}
      {left && !claimed && <span className="kv-loot__left" role="status">{left}</span>}
    </li>
  )
}

/** 受け取る時に送る命令。練習（チュートリアル）では、サーバーに送らない物に差し替える。 */
export type RewardDesk = {
  /** 何度目の練習か（練習のたびに、カードパックを閉じた所から見せる）。 */
  visit?: string
  gold: RunCommand
  relic: RunCommand
  potion: RunCommand
  potionIfFits?: () => Promise<boolean>
  summon: RunCommand
  card: (cardId: string, where: 'deck' | 'pack') => ReturnType<RunCommand>
}

const serverDesk = (accountId: string): RewardDesk => ({
  gold: () => claimGold(accountId),
  relic: () => claimRelic(accountId),
  potion: () => claimPotion(accountId),
  potionIfFits: () => claimPotionIfFits(accountId),
  summon: () => claimSummonCard(accountId),
  card: (cardId, where) => where === 'deck' ? pickCard(accountId, cardId) : editBackpack(accountId, { action: 'chooseCard', cardId }),
})

type Props = {
  tools: RunTools
  reward: RewardStateDto
  clock: RunClock
  /** 宝箱のマス（先に箱を開ける）。 */
  chest?: boolean
  desk?: RewardDesk
  /** 地図へ戻る（受け取っていない物は、次のマスへ進むまで残る）。 */
  onClose: () => void
  /** カードが全部表になった・サモンカードをめくり終えた・見送った（練習の案内役が見ている）。 */
  onDealt?: () => void
  onRevealed?: () => void
  onPassed?: () => void
}

export function RewardLayer({ tools, reward, clock, chest = false, desk, onClose, onDealt, onRevealed, onPassed }: Props) {
  const { accountId, busy, perform, run } = tools
  const send = desk ?? serverDesk(accountId)
  const sound = useKvSound()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const layerRef = useRef<HTMLDivElement>(null)
  const fxRef = useRef<PixelFx | null>(null)
  const { catalog: relics } = useRelicCatalog()
  const { catalog: potions } = usePotionCatalog()
  const { names: cardNames } = useCardCatalog()
  const summonMeta = useSummonCardCatalog()
  const [picked, setPicked] = useState<string | null>(null)
  const [confirmReturn, setConfirmReturn] = useState(false)
  const [revealing, setRevealing] = useState(false)
  const [revealedId, setRevealedId] = useState<string | null>(null)
  /** この画面で 1 つでも受け取ったか（受け取り済みの報酬を開き直した時は、勝手に閉じない）。 */
  const [took, setTook] = useState(false)
  /** まとめて受け取った時に、バックパックに入らなかった消耗品（ID）。未受取のまま残り、行に知らせを出す。 */
  const [full, setFull] = useState<string | null>(null)

  const relic = reward.relicId ? relics?.[reward.relicId] : undefined
  const potion = reward.potionId ? potions?.[reward.potionId] : undefined
  const summonId = reward.summonCardId ?? null
  const summonClaimed = reward.summonCardClaimed ?? true
  const summonKnown = !!summonId && (summonClaimed || revealedId === summonId)
  const summonSource = summonId ? parseSummonCardId(summonId)?.sourceId : undefined
  const summonName = summonId ? summonMeta.sources[summonSource ?? '']?.name ?? cardNames[summonId] ?? '' : ''
  const cardsOpen = reward.cardChoices.length > 0 && reward.cardStatus !== 'Claimed'
  const canReroll = reward.cardStatus === 'Pending' && !reward.rerollUsed && reward.rerollAvailable
  const unclaimed = hasUnclaimedReward(reward)
  /** めくった・開けたかを覚えておく名前（同じ人の、同じマスの、同じ中身）。 */
  const spot = `${desk?.visit ?? ''}${tools.me ?? ''}${run.currentAct}:${run.currentNodeId}`
  const hand = reward.cardChoices.join('|')
  /** 引き直したら、同じ候補がまた出ても、新しいパック。 */
  const deal = `${reward.rerollUsed ? 'again:' : ''}${hand}`
  const chestKey = `chest:${spot}:${reward.relicId}`
  const [wasOpened] = useState(() => seenShow(chestKey) || !unclaimed)
  const [opened, setOpened] = useState(wasOpened)
  const sealed = chest && !opened

  const goldOpen = reward.gold > 0 && !reward.goldClaimed
  const relicOpen = !!reward.relicId && !reward.relicClaimed
  const potionOpen = !!reward.potionId && !reward.potionClaimed
  const openCount = [goldOpen, relicOpen, potionOpen].filter(Boolean).length
  /** まとめて受け取れる物（ゴールド・レリック・消耗品）が、この報酬にあるか（受け取り済みでも）。サモンカードとカードは、まとめて受け取らない。 */
  const hasAuto = reward.gold > 0 || !!reward.relicId || !!reward.potionId
  /** 左の窓に並ぶ物があるか（受け取り済みの物も、並んだまま残る）。 */
  const hasLoot = reward.gold > 0 || !!reward.relicId || !!reward.potionId || !!summonId

  const leaving = took && !unclaimed && !reward.isBossReward && !busy && !revealing && !needsSorting(tools.run.backpack)
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(onClose, LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, onClose])

  const markRevealed = useCallback(() => {
    setRevealedId(summonId)
    onRevealed?.()
  }, [onRevealed, summonId])

  const openChest = useCallback(() => {
    markShow(chestKey)
    setOpened(true)
  }, [chestKey])

  /** 飛ばす絵。宝箱から出たレリックは、宙に浮いている方。 */
  const iconOf = (id: string) => (id === 'relic' ? document.querySelector('.kv-chest__prize > img') : null)
    ?? layerRef.current?.querySelector(`[data-loot="${id}"] .kv-loot__icon > img`)
  /** 金貨は、着くたびに 1 つずつ高く鳴り、最後の 1 枚で締める。 */
  const landCoin = (index: number, many: number) => {
    if (index < many - 1) sound.se('coin', { volume: 0.7, lift: coinLift(index) })
    else sound.se('gold')
  }

  async function claim(command: RunCommand, cue: 'relic' | 'reward' | null, id: 'gold' | 'relic' | 'potion') {
    const launch = prepareFlight(iconOf(id), motion, id === 'gold' ? coinCount(reward.gold) : 1)
    if (!await perform(CLAIM_ERROR, command)) return
    if (cue) sound.se(cue)
    else if (motion === 'off') sound.se('gold')
    if (id === 'gold') launch('gold', landCoin)
    else launch(id === 'relic' ? 'relics' : 'pack')
    setTook(true)
  }

  async function takeSummon() {
    const launch = prepareFlight(document.querySelector('.kv-summon__card .kv-cardslot'), motion)
    if (await perform(CLAIM_ERROR, send.summon)) {
      sound.se('relic')
      launch('deck')
      setTook(true)
    }
    setRevealing(false)
  }

  async function claimAll() {
    const gold = goldOpen ? prepareFlight(iconOf('gold'), motion, coinCount(reward.gold)) : null
    const relicFlight = relicOpen ? prepareFlight(iconOf('relic'), motion) : null
    const potionFlight = potionOpen ? prepareFlight(iconOf('potion'), motion) : null
    // 拡張レリックの反映後に判定。入らない品は未受取に残し、個別に選んだ時だけ整理する。
    let stored = false
    const ok = await perform(CLAIM_ERROR, async () => {
      if (goldOpen) await send.gold()
      if (relicOpen) await send.relic()
      if (potionOpen) {
        if (send.potionIfFits) stored = await send.potionIfFits()
        else {
          await send.potion()
          stored = true
        }
      }
    })
    if (!ok) return
    if (goldOpen && motion === 'off') sound.se('gold')
    if (relicOpen) sound.se('relic')
    gold?.('gold', landCoin)
    relicFlight?.('relics')
    if (stored) potionFlight?.('pack')
    setFull(potionOpen && !stored ? reward.potionId : null)
    setTook(true)
  }

  async function takeCard(where: 'deck' | 'pack') {
    if (!picked) return
    const cardId = picked
    const launch = prepareFlight(layerRef.current?.querySelector('.kv-pick[aria-pressed="true"] .kv-cardslot'), motion)
    if (!await perform(CLAIM_ERROR, () => send.card(cardId, where))) return
    sound.se('reward')
    launch(where)
    setPicked(null)
    setTook(true)
  }

  function rewardNote() {
    if (!reward.isBossReward)
      return unclaimed ? `現在地で再び開けます。${tools.room ? '投票すると、自分の' : '移動すると'}未受取の報酬は失われます。` : ''
    if (publicPlay()) {
      if (tools.room === 'guest') return 'ホストの帰還を待っています。'
      return unclaimed ? '帰還すると、未受取の報酬は失われます。' : ''
    }
    if (unclaimed) return '次の層へ進むと、未受取の報酬は失われます。'
    return tools.me !== undefined ? '全員が受け取りを終えると、次の層へ進みます。' : ''
  }

  /** 受け取れる物が 1 つでも残っていれば押せる（カードパックの所では、全部受け取った後も、押せない姿で同じ場所に残る）。 */
  const allButton = (
    <button type="button" className="kv-btn kv-btn--gold kv-reward__all" disabled={busy || openCount === 0} onClick={() => void claimAll()}>まとめて受け取る</button>
  )
  /** カードパックの所に出すか（パックがあり、受け取れる物がある報酬）。 */
  const allByPack = cardsOpen && hasAuto && !sealed

  const foot = (
    <>
      <p className="kv-scene__note" data-warn={unclaimed ? 'true' : undefined}>{rewardNote()}</p>
      {reward.isBossReward ? (
        <>
          {tools.room !== 'guest' && <button type="button" className="kv-btn kv-btn--ghost" disabled={busy} onClick={() => setConfirmReturn(true)}>帰還する</button>}
          {!publicPlay() && <button type="button" className={`kv-btn${unclaimed ? '' : ' kv-btn--key'}`} disabled={busy}
            onClick={() => void perform('次の層へ進めませんでした。もう一度お試しください。', () => proceedReward(accountId, clock.take()))}>
            次の層へ
          </button>}
        </>
      ) : (
        <button type="button" className={`kv-btn${unclaimed ? '' : ' kv-btn--key'}`} disabled={busy} onClick={onClose}>地図に戻る</button>
      )}
    </>
  )

  return (
    <Scene title={chest ? '宝箱' : '報酬'} kind="reward" foot={foot}>
      {chest && <Chest design={mapConcept(run, tools.map).chest} luck={relicLuck(relic?.rarity)} gold={reward.gold} relicId={relicOpen ? reward.relicId : null} opened={wasOpened} fxRef={fxRef} onOpened={openChest} />}
      <div ref={layerRef} className="kv-reward" data-cards={reward.cardChoices.length > 0 ? 'true' : undefined} data-chest={chest ? 'true' : undefined} data-loot={hasLoot ? undefined : 'none'}>
        {!sealed && hasLoot && <section className="kv-reward__loot kv-win" aria-label="受け取る物">
          <ul>
            {reward.gold > 0 && (
              <Loot id="gold" icon={<img src={systemIcon('gold')} alt="" draggable={false} width={48} height={48} />} name={`ゴールド ${reward.gold}`} claimed={reward.goldClaimed}
                busy={busy} action="受け取る" onClaim={() => void claim(send.gold, null, 'gold')} />
            )}
            {reward.relicId && (
              <Loot id="relic" luck={chest ? undefined : relicLuck(relic?.rarity)} icon={<img src={relicIcon(reward.relicId)} alt="" draggable={false} width={64} height={64} />} name={relic?.name ?? reward.relicId}
                desc={relic ? <CardDesc text={relic.effectText || relic.description} compress={false} /> : undefined}
                claimed={reward.relicClaimed} busy={busy} action="受け取る" onClaim={() => void claim(send.relic, 'relic', 'relic')} />
            )}
            {reward.potionId && (
              <Loot id="potion" icon={<img src={potionIcon(reward.potionId)} alt="" draggable={false} width={64} height={64} />} name={potion?.name ?? reward.potionId}
                desc={potion ? <>{potion.shape && <span className="kv-loot__spec"><PackShape shape={potion.shape} /></span>}<CardDesc text={potion.description} compress={false} /></> : undefined}
                left={full === reward.potionId ? LEFT_FULL : undefined} claimed={reward.potionClaimed} busy={busy} action="受け取る" onClaim={() => void claim(send.potion, 'reward', 'potion')} />
            )}
            {summonId && (
              // めくった後も、絵は伏せたカードのまま。呼べる相手は、2 行目の名前で分かる。
              <Loot id="summon" icon={<img src={cardBack()} className="kv-loot__back" alt="" draggable={false} />} name="サモンカード" whose={summonKnown ? summonName : undefined}
                desc={summonKnown ? undefined : '倒した敵が落としたカード。中身は、めくるまで分かりません。'}
                claimed={summonClaimed} busy={busy} action="めくる" onClaim={() => setRevealing(true)} />
            )}
          </ul>
          {!allByPack && openCount >= 2 && allButton}
        </section>}
        {reward.cardChoices.length > 0 && (
          <section className="kv-reward__cards" aria-label="カードの報酬" data-claimed={cardsOpen ? undefined : 'true'}>
            <h3 className="kv-ribbon">{cardsOpen ? 'カードを1枚選ぶ' : 'カードは受け取りました'}</h3>
            {cardsOpen && (
              <CardDeal key={deal} hand={hand} showKey={`cards:${spot}:${deal}`} characterId={run.characterId} design={packDesignOf(reward)} picked={picked} busy={busy} fxRef={fxRef}
                onPick={cardId => setPicked(current => current === cardId ? null : cardId)} onOpen={onDealt} side={allByPack ? allButton : undefined}>
                <button type="button" className="kv-btn" disabled={busy || !picked} onClick={() => void takeCard('pack')}>バックパックへ</button>
                <button type="button" className="kv-btn kv-btn--key" disabled={busy || !picked} onClick={() => void takeCard('deck')}>デッキに加える</button>
                {/* 2 つのボタンの下に出す（あっても無くても、2 つのボタンの場所は変わらない。styles/run.css の .kv-reward__again）。 */}
                {canReroll && (
                  <button type="button" className="kv-btn kv-reward__again" disabled={busy} aria-label="カードをリロールする（あと1回）"
                    onClick={() => { setPicked(null); void perform('リロールできませんでした。もう一度お試しください。', () => rerollCardChoices(accountId)) }}>
                    リロール<small>あと1回</small>
                  </button>
                )}
              </CardDeal>
            )}
          </section>
        )}
      </div>
      <FxCanvas engineRef={fxRef} />
      {confirmReturn && (
        <Sheet title="帰還する" onClose={() => setConfirmReturn(false)} closeLabel="やめる" className="kv-confirm">
          <p>ここで帰ると、{tools.room ? '全員のランが' : 'ランは'}終わります（途中帰還）。手に入れたサモンカードは持ち帰れます。</p>
          <div className="kv-sheet__foot">
            <button type="button" className="kv-btn kv-btn--ruby" disabled={busy}
              onClick={() => { setConfirmReturn(false); void perform('帰還できませんでした。もう一度お試しください。', () => returnHome(accountId, clock.take())) }}>
              帰還する
            </button>
          </div>
        </Sheet>
      )}
      {revealing && summonId && !summonClaimed && (
        <SummonReveal cardId={summonId} meta={summonMeta} revealed={revealedId === summonId} busy={busy}
          onRevealed={markRevealed}
          onTake={() => void takeSummon()}
          onClose={() => { setRevealing(false); onPassed?.() }} />
      )}
    </Scene>
  )
}
