import { useEffect, useMemo, useState } from 'react'
import type { MapNodeDto, RewardStateDto, RunSnapshotDto, TileKind } from '../../api/types'
import { useAudio } from '../../audio'
import { selectSe } from '../../audio/audioManifest'
import { Button } from '../../components/Button'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { CardStatProvider } from '../../components/CardStatRefs'
import { Popup } from '../../components/Popup'
import { TopBar } from '../../components/TopBar'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { ActStartRelicScreen } from '../ActStartRelicScreen'
import { CharacterPickScreen } from '../CharacterPickScreen'
import { MapBoard, nodeLabelFor, useMapViewport } from '../MapScreen'
import { RewardPopup } from '../RewardPopup'
import { hasUnclaimedReward } from '../rewardPresentation'

const tiles: Record<TileKind, string> = {
  Start: '層の出発点。最初にレリックを選ぼう。',
  Enemy: '戦闘に勝つと、ゴールドやカードなどの報酬を受け取れるよ。',
  Elite: '手ごわい敵との戦闘。残りHPと手札に加えたいカードを考えて挑もう。',
  Rest: 'HPを回復するか、カードを強化するかを選ぼう。',
  Merchant: 'ゴールドでカードやレリックなどを購入できるよ。',
  Treasure: 'レリックを手に入れるチャンス！',
  Event: '選択肢によって結果が変わるよ。代わりに失うものにも注目してね。',
  Unknown: '入るまで何が起こるか分からないマス。',
  Boss: '層の最後の戦い。最終層のボスを倒せばクリア！',
}

type Props = {
  snapshot: RunSnapshotDto
  accountId: string
  rewards: boolean
  destination?: number
  onVisit: (nodeId: number) => void
  onContinue: () => void
  onExit: () => void
}

export function TutorialGuide(props: Props) {
  const { snapshot, rewards, onContinue, onExit } = props
  const { playSe } = useAudio()
  const [map, setMap] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const askExit = () => setConfirm(true)
  const cancel = () => setConfirm(false)
  const heroId = snapshot.run.characterId

  return (
    <>
      {rewards || map ? (
        <MapLesson {...props} onBack={() => setMap(false)} onExit={askExit} />
      ) : (
        <CharacterPickScreen onBack={askExit} tutorial={{
          heroId,
          onSelect: () => void playSe(selectSe('uiConfirm', heroId)),
          onSkip: onContinue,
          onStart: () => {
            void playSe(selectSe('move', 'tutorial-map'))
            setMap(true)
          },
        }} />
      )}
      {confirm && (
        <Popup open title="練習を終了してメインメニューに戻る？" onClose={cancel}
          footer={<><Button variant="secondary" onClick={cancel}>続ける</Button><Button onClick={onExit}>終了する</Button></>}>
          練習の結果は保存されないよ。
        </Popup>
      )}
    </>
  )
}

// 通常の強敵報酬に沿った練習用の固定例。賢者のレンズの分を含めて候補は４枚。
const lens = 'scholar_lens'
const example = {
  gold: 30, goldClaimed: false,
  potionId: 'health_potion', potionClaimed: false,
  cardChoices: ['universal_rare_triple_thrust', 'universal_rare_iron_wall',
    'universal_rare_equipment_check', 'universal_epic_whirlwind'],
  cardStatus: 'Pending', summonCardId: 'summon.hobgoblin.r2.c3.hf', summonCardClaimed: false,
  relicId: null, relicClaimed: true, isBossReward: false, rerollAvailable: false, rerollUsed: false,
} satisfies RewardStateDto

function MapLesson({ snapshot, accountId, rewards, destination, onVisit, onBack, onExit, onContinue }: Props & { onBack: () => void }) {
  const { run } = snapshot
  const { catalog, names } = useRelicCatalog()
  const { playSe } = useAudio()
  const [selected, explain] = useState<TileKind>(rewards ? 'Elite' : 'Start')
  const [choosing, setChoosing] = useState(false)
  const [relicId, setRelicId] = useState(rewards ? lens : '')
  const [potionNotice, setPotionNotice] = useState(false)
  const [travel, setTravel] = useState<{ fromId: number; toId: number } | null>(null)
  const [open, setOpen] = useState(rewards)
  const [reward, setReward] = useState<RewardStateDto>(example)
  const [known, setKnown] = useState(false)
  const [deck, setDeck] = useState(run.deck)
  const [potions, setPotions] = useState(run.potions)
  const meta = useSummonCardCatalog()
  const available = !!meta.sources.hobgoblin
  const gold = run.gold + (reward.goldClaimed ? reward.gold : 0)
  const remaining = hasUnclaimedReward(reward)

  // 練習の地図だけ、開始地点から進めるマスをホブゴブリンの強敵マスにする。
  const start = snapshot.map.nodes.find(node => node.id === snapshot.map.startNodeId)!
  const map = useMemo(() => ({
    ...snapshot.map,
    nodes: snapshot.map.nodes.map(node => start.outgoingNodeIds.includes(node.id)
      ? { ...node, kind: 'Elite' as const } : node),
  }), [snapshot.map, start])
  const current = rewards ? destination ?? start.outgoingNodeIds[0] : start.id
  const visitedNodeIds = rewards ? [start.id, current] : relicId ? [start.id] : []
  const snap = { map, run: { ...run, currentNodeId: current, visitedNodeIds } }
  const viewport = useMapViewport(snap)
  const isEntry = (node: MapNodeDto) => !relicId && node.id === start.id
  const canMove = (node: MapNodeDto) => !rewards && !!relicId && start.outgoingNodeIds.includes(node.id)
  const canReopen = (node: MapNodeDto) => rewards && !open && node.id === current

  function visit(node: MapNodeDto) {
    if (travel || choosing || open) return
    if (canReopen(node)) setOpen(true)
    else if (isEntry(node)) setChoosing(true)
    else if (canMove(node)) {
      onVisit(node.id)
      void playSe(selectSe('move', node.id))
      setTravel({ fromId: start.id, toId: node.id })
    }
  }

  useEffect(() => {
    if (!travel) return
    const timer = window.setTimeout(onContinue, 500)
    return () => window.clearTimeout(timer)
  }, [travel, onContinue])

  // 練習の所持品は画面を閉じるまで保持する。通常ランの報酬・履歴には送らない。
  async function claim(change: Partial<RewardStateDto>, id: string) {
    setReward(previous => ({ ...previous, ...change }))
    void playSe(selectSe('reward', id))
  }
  function takeCard(id: string, summon = false) {
    setDeck(previous => [...previous, { id, upgraded: false }])
    return claim(summon ? { summonCardClaimed: true } : { cardStatus: 'Claimed' }, id)
  }
  async function discard(index: number) {
    if (!rewards) return setPotionNotice(true)
    setPotions(previous => previous.map((id, i) => i === index ? '' : id))
  }

  const guidance = !available
    ? 'サモンカードの情報を読み込んでいるよ。表示できない場合も「閉じる」から練習を終えられるよ。'
    : !remaining ? '全部受け取れたね！ 閉じて所持金とデッキを確認しよう。'
    : known && !reward.summonCardClaimed ? '見送っても移動前なら「表示」で同じ結果を確認できるよ。「入手する」でデッキに加えよう。'
    : !reward.goldClaimed ? 'ゴールドを押して受け取ろう。練習の結果は保存されないよ。'
    : reward.cardStatus !== 'Claimed' ? '「カード報酬」を押して、４枚の中から１枚選ぼう。'
    : !reward.summonCardClaimed ? '「表示」で敵、レアリティ、コスト、追加効果の順に判明するよ。入手して使うと味方として召喚できるよ。'
    : 'ポーションを押して受け取ろう。'

  return (
    <CardArtHeroProvider heroId={run.characterId}>
      <CardStatProvider stats={run.heroStats}>
        <main className="map-screen lesson-map" inert={!!travel}>
          <TopBar currentHp={run.currentHp} maxHp={run.maxHp} gold={gold} potions={potions}
            deck={deck} relics={relicId ? [relicId] : []} playSeconds={run.playSeconds}
            hero={{ characterId: run.characterId, controllerLabel: accountId, maxHp: run.maxHp, stats: run.heroStats ?? null }}
            onOpenMenu={onExit} onDiscardPotion={discard} peekDisabled />
          <div className="map-screen__body" data-act={run.currentAct}>
            <MapBoard snap={snap} viewport={viewport} isSelectable={canMove} isActStartEntry={isEntry}
              isCurrentReopenable={canReopen} reopenReward={rewards && !open}
              handleClick={visit} travel={travel} legend={{ selected, explain }} />
            {!open && !choosing && <aside className="lesson-map__hint">
              <strong role="status">{rewards
                ? remaining ? '現在地の「報酬を開く」で、残りの報酬を受け取れるよ。' : '報酬を入手したよ！ 上のデッキを開いて確認してみよう。'
                : relicId ? '「賢者のレンズ」を入手したよ！ 黄色い道の先の「強敵」を選ぼう。'
                  : '現在地の「開始」を押して、レリック「賢者のレンズ」を選ぼう。'}</strong>
              <p>{rewards ? '本番では移動前に受け取ろう。練習で入手したものは保存されないよ。'
                : '右の凡例を押すと、マスの説明を読めるよ。ルームでは同じ行き先に投票しよう。'}</p>
              <p aria-live="polite"><b>{nodeLabelFor(selected, null)}</b>{tiles[selected]}</p>
              {rewards ? <Button onClick={onContinue}>練習を終える</Button>
                : <Button variant="secondary" onClick={onBack}>選び直す</Button>}
              <Button variant="secondary" onClick={onExit}>終了</Button>
            </aside>}
          </div>
          {choosing && <ActStartRelicScreen choices={[lens]} relicNames={{ [lens]: names[lens] ?? '賢者のレンズ' }}
            guidance="今回は「賢者のレンズ」を選んで「決定」を押そう。戦闘後のカード報酬の候補が１枚増えるよ。"
            relicDescriptions={{ [lens]: catalog?.[lens]?.effectText || '戦闘後のカード報酬の候補が１枚増える。' }}
            onChoose={id => {
              setRelicId(id)
              explain('Elite')
              void playSe(selectSe('reward', id))
            }} onClose={() => setChoosing(false)} />}
          {open && <RewardPopup reward={reward} potions={potions} potionSlotCount={run.potionSlotCount}
            tutorial={{ guidance, revealed: known, onReveal: () => setKnown(true) }}
            onClaimGold={() => claim({ goldClaimed: true }, 'tutorial-gold')}
            onClaimPotion={async () => {
              const slot = potions.indexOf('')
              if (slot < 0) throw new Error('空きがありません')
              setPotions(potions.map((id, i) => i === slot ? example.potionId : id))
              await claim({ potionClaimed: true }, example.potionId)
            }}
            onDiscardPotion={discard} onClaimRelic={async () => {}}
            onPickCard={id => takeCard(id)}
            onSkipCard={async () => setReward(previous => ({ ...previous, cardStatus: 'Skipped' }))}
            onClaimSummonCard={available ? () => takeCard(example.summonCardId, true) : undefined}
            onProceed={() => setOpen(false)} />}
          {potionNotice && <Popup open title="ポーション" onClose={() => setPotionNotice(false)}
            footer={<Button onClick={() => setPotionNotice(false)}>閉じる</Button>}>
            ポーションは戦闘で使うから、今は取っておこう。
          </Popup>}
        </main>
      </CardStatProvider>
    </CardArtHeroProvider>
  )
}
