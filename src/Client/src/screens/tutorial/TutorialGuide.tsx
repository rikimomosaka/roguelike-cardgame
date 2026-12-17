import { BackpackButton, BackpackWindow } from '../../components/Backpack'
import { needsSorting } from '../../components/packLayout'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MapNodeDto, RewardStateDto, RunSnapshotDto } from '../../api/types'
import { useAudio } from '../../audio'
import { selectSe } from '../../audio/audioManifest'
import { useDialogue } from '../../dialogue'
import { TSUKASA, TUTORIAL_SKIP_CONFIRM } from '../../dialogue/scripts/tutorialBattle'
import { Button } from '../../components/Button'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { CardStatProvider } from '../../components/CardStatRefs'
import { TopBar } from '../../components/TopBar'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { ActStartRelicScreen } from '../ActStartRelicScreen'
import { CharacterPickScreen } from '../CharacterPickScreen'
import { MapBoard } from '../MapScreen'
import { useMapViewport } from '../useMapViewport'
import { RewardPopup } from '../RewardPopup'

type Props = {
  snapshot: RunSnapshotDto
  accountId: string
  rewards: boolean
  onContinue: () => void
  onExit: () => void
}

type Speech = string | string[]
type Explain = (text: Speech, expression?: string, side?: 'left' | 'right') => void
const pick = '今回はクラス「ストライカー」のわたし「歌言つかさ」を選んでね！\n選んだら、「このキャラクターで開始」を選んでしゅっぱーつ！'
const closeHint = '「閉じる」でマップに戻ろう！'

export function TutorialGuide(props: Props) {
  const { snapshot, rewards, onContinue, onExit } = props
  const { playSe } = useAudio()
  const [map, setMap] = useState(false)
  const { play, playing } = useDialogue()
  const started = useRef(false)
  const explain = useCallback((speech: Speech, expression = 'smile', side: 'left' | 'right' = 'left', confirm = false) => {
    void play({
      id: 'tutorial-guide', cast: { [side]: TSUKASA }, skipConfirm: TUTORIAL_SKIP_CONFIRM,
      lines: (typeof speech === 'string' ? [speech] : speech).map(text => ({
        side, text, expression, choices: confirm
          ? [{ id: 'stay', label: '続ける' }, { id: 'exit', label: '終了する' }] : undefined,
      })),
    }).then(result => { if (result.status === 'skipped' || result.choice === 'exit') onExit() })
  }, [play, onExit])
  // 初回描画前に会話を開く。StrictMode での二重再生を防ぐ。
  useLayoutEffect(() => {
    if (started.current) return
    started.current = true
    if (rewards) explain([
      '運がいいことに、今回は報酬にサモンカードもあるね～！',
      '上から順に受け取ってみよう。まずはゴールドを押してね。\n練習で入手したものは保存されないよ。',
    ])
    else explain([
      'まずは冒険を始める前にキャラピックだよ！',
      '４種類のクラスに色んなキャラクターがいるよ！\nステータスや得意なこともそれぞれぜんぜん違うんだ～！\nこの画面から初期デッキのリストを見ることもできるよ！',
      pick,
    ], 'wink', 'right')
  }, [rewards, explain])

  const askExit = () => explain(TUTORIAL_SKIP_CONFIRM + '\n練習の結果は保存されないよ。', 'gentle', 'left', true)
  const heroId = snapshot.run.characterId

  return (
    <div className="lesson-guide" inert={playing}>
      {rewards || map ? (
        <MapLesson {...props} explain={explain} onExit={askExit}
          onBack={() => { setMap(false); explain(pick, 'wink', 'right') }} />
      ) : (
        <CharacterPickScreen onBack={askExit} tutorial={{
          heroId,
          onSelect: () => void playSe(selectSe('uiConfirm', heroId)),
          onOther: () => explain(pick, 'wink', 'right'),
          onSkip: onContinue,
          onStart: () => {
            void playSe(selectSe('move', 'tutorial-map'))
            setMap(true)
            explain([
              'これが地図、マップだよ！\nどういうルートでクリアを目指すか計画しようね！\nマップはゲーム中いつでも確認できるよ～！',
              '右の凡例にカーソルを合わせると、説明が見られるよ！\n指で操作するなら長押ししてね。\n見終わったら、最初のマスを選んで、最初のレリックをゲットだよ～！',
            ])
          },
        }} />
      )}
    </div>
  )
}

// 通常の強敵報酬に沿った練習用の固定例。賢者のレンズの分を含めて候補は４枚。
const lens = 'scholar_lens'
const relics = ['act1_start_01', lens, 'act1_start_02']
const relicHint = '今回は真ん中の「賢者のレンズ」を選んで「決定」を押してね。\n戦闘後のカード報酬の候補が１枚増えるよ。'
const example = {
  gold: 30, goldClaimed: false,
  potionId: 'health_potion', potionClaimed: false,
  cardChoices: ['universal_rare_triple_thrust', 'universal_rare_iron_wall',
    'universal_rare_equipment_check', 'universal_epic_whirlwind'],
  cardStatus: 'Pending', summonCardId: 'summon.hobgoblin.r2.c3.hf', summonCardClaimed: false,
  relicId: null, relicClaimed: true, isBossReward: false, rerollAvailable: false, rerollUsed: false,
} satisfies RewardStateDto

function MapLesson({ snapshot, accountId, rewards, explain, onBack, onExit, onContinue }: Props & { explain: Explain; onBack: () => void }) {
  const { run } = snapshot
  const { catalog, names } = useRelicCatalog()
  const { playSe } = useAudio()
  const [choosing, setChoosing] = useState(false)
  const [relicId, setRelicId] = useState(rewards ? lens : '')
  const [travel, setTravel] = useState<{ fromId: number; toId: number } | null>(null)
  const [open, setOpen] = useState(rewards)
  const [reward, setReward] = useState<RewardStateDto>(example)
  const [known, setKnown] = useState(false)
  const [deck, setDeck] = useState(run.deck)
  const [bag, setBag] = useState(run.backpack)
  const [packOpen, setPackOpen] = useState(false)
  const [hp, setHp] = useState(run.currentHp)
  const meta = useSummonCardCatalog()
  const available = !!meta.sources.hobgoblin
  const gold = run.gold + (reward.goldClaimed ? reward.gold : 0)
  const next = !reward.goldClaimed ? 'gold' : !reward.potionClaimed ? 'potion'
    : reward.cardStatus !== 'Claimed' ? 'card' : !reward.summonCardClaimed ? 'summon' : null
  const canFinish = !next || (next === 'summon' && (known || !available))

  // 行き先は列順。中央寄りの１本だけを強敵にして、戦闘までスキップした場合の現在地にも使う。
  const start = snapshot.map.nodes.find(node => node.id === snapshot.map.startNodeId)!
  const elite = start.outgoingNodeIds[Math.floor(start.outgoingNodeIds.length / 2)]
  const map = useMemo(() => ({
    ...snapshot.map,
    nodes: snapshot.map.nodes.map(node => node.id === elite ? { ...node, kind: 'Elite' as const } : node),
  }), [snapshot.map, elite])
  const current = rewards ? elite : start.id
  const visitedNodeIds = rewards ? [start.id, current] : relicId ? [start.id] : []
  const snap = { map, run: { ...run, currentNodeId: current, visitedNodeIds } }
  const viewport = useMapViewport(snap)
  const isEntry = (node: MapNodeDto) => !relicId && node.id === start.id
  const canMove = (node: MapNodeDto) => !rewards && !!relicId && node.id === elite
  const canReopen = (node: MapNodeDto) => rewards && !!next && !open && node.id === current

  function visit(node: MapNodeDto) {
    if (travel || choosing || open) return
    if (canReopen(node)) setOpen(true)
    else if (isEntry(node)) {
      setChoosing(true)
      explain(relicHint)
    } else if (canMove(node)) {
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
  async function claim(change: Partial<RewardStateDto>, id: string, message?: string) {
    setReward(previous => ({ ...previous, ...change }))
    void playSe(selectSe('reward', id))
    if (message) explain(message)
  }
  function takeCard(id: string) {
    setDeck(previous => [...previous, { id, upgraded: false }])
    return claim(id === example.summonCardId ? { summonCardClaimed: true } : { cardStatus: 'Claimed' }, id)
  }
  function receive(id: string, card = false) {
    setBag(previous => ({ ...previous, items: [...previous.items, {
      id: Math.max(0, ...previous.items.map(i => i.id)) + 1, definitionId: id,
      position: null, shape: card ? '##/##/##' : '#/#', origin: card ? 'RewardCard' : 'Reward',
      card: card ? { id, upgraded: false } : null, consumable: false,
    }] }))
  }
  async function editPracticeBag(edit: import('../../api/types').PackEdit) {
    if (!rewards) throw new Error('ポーションは戦闘で使うから、今は取っておこう。')
    if (edit.action === 'move') {
      setBag({ ...bag, items: bag.items.map(i => i.id !== edit.itemId ? i :
        { ...i, position: edit.position, consumable: i.consumable || !!(edit.position && i.card) }) })
    } else if (edit.action === 'close') {
      setBag({ ...bag, items: bag.items.filter(i => !!i.position).map(i => ({ ...i, origin: 'Stored' })) })
      if (bag.items.some(i => i.position && i.origin === 'Reward')) await finishPotion()
      if (bag.items.some(i => i.position && i.origin === 'RewardCard'))
        await claim({ cardStatus: 'Claimed' }, 'tutorial-card', '次はサモンカードの「表示」を押そう！')
    } else if (edit.action === 'reselect' || edit.action === 'use') {
      if (edit.action === 'use') setHp(Math.min(run.maxHp, hp + 15))
      setBag({ ...bag, items: bag.items.filter(i => i.id !== edit.itemId) })
      if (edit.action === 'use' && bag.items.some(i => i.id === edit.itemId && i.origin === 'Reward'))
        await finishPotion()
    }
  }

  function finishPotion() {
    return claim({ potionClaimed: true }, example.potionId, '次は「カード報酬」を押そう。')
  }

  function closeReward() {
    setOpen(false)
    if (!canFinish) explain('現在地の「報酬を開く」で続きを受け取ろう。')
    else explain('上のデッキでカードを確認して「練習を終える」を押そう！\n本番でも移動前に受け取ってね。', 'wink')
  }

  return (
    <CardArtHeroProvider heroId={run.characterId}>
      <CardStatProvider stats={run.heroStats}>
        <main className="map-screen lesson-map" inert={!!travel}>
          {(packOpen || needsSorting(bag)) && <BackpackWindow bag={bag}
            onClose={() => setPackOpen(false)} onEdit={editPracticeBag} />}
          <TopBar currentHp={hp} maxHp={run.maxHp} gold={gold}
            backpack={<BackpackButton bag={bag} onClick={() => setPackOpen(true)} />}
            deck={deck} relics={relicId ? [relicId] : []} playSeconds={run.playSeconds}
            hero={{ characterId: run.characterId, controllerLabel: accountId, maxHp: run.maxHp, stats: run.heroStats ?? null }}
            onOpenMenu={onExit} peekDisabled />
          <div className="map-screen__body" data-act={run.currentAct}>
            <MapBoard snap={snap} viewport={viewport} isSelectable={canMove} isActStartEntry={isEntry}
              isCurrentReopenable={canReopen} reopenReward={rewards && !open}
              handleClick={visit} travel={travel} />
            {!open && !choosing && (
              <div className="lesson-map__actions">
                {rewards && canFinish ? (
                  <Button data-lesson-next onClick={onContinue}>練習を終える</Button>
                ) : (
                  <>
                    {!rewards && <Button variant="secondary" onClick={onBack}>選び直す</Button>}
                    <Button variant="secondary" onClick={onExit}>終了</Button>
                  </>
                )}
              </div>
            )}
          </div>
          {choosing && <ActStartRelicScreen choices={relics}
            tutorial={{ target: lens, onOther: () => explain(relicHint, 'trouble') }}
            relicNames={{ act1_start_01: 'アンカー', [lens]: '賢者のレンズ', act1_start_02: '古びたコイン', ...names }}
            relicDescriptions={Object.fromEntries(relics.map(id => [id, catalog?.[id]?.effectText ?? '']))}
            onChoose={id => {
              setRelicId(id)
              explain('黄色い道の先の「強敵」を押そう！\nルームでは、みんなで同じ行き先に投票するよ。', 'wink')
              void playSe(selectSe('reward', id))
            }} onClose={() => setChoosing(false)} />}
          {open && <RewardPopup reward={reward} onPackCard={async id => receive(id, true)}
            tutorial={{ next, revealed: known, canFinish,
              onDeckArrival: summon => explain(summon ? closeHint : available
                ? '最後はサモンカード！「表示」を押すと、敵、レアリティ、コスト、\n追加効果の順に抽選結果が分かるよ。'
                : '表示できないときは「閉じる」で戻ろう。'),
              onPass: () => explain(`「見送る」を押しても、移動前なら同じ結果を見られるよ。\n${closeHint}`),
              onPicker: () => explain('「賢者のレンズ」で候補が４枚に増えたよ。\n好きな１枚の行き先を選ぼう。'),
              onReveal: () => {
                setKnown(true)
                explain([
                  '「入手する」「見送る」のどちらかを選ぼう！\n入手したらデッキに入って、バトル中に味方として召喚できるようになるんだ～！',
                  '注意点として、召喚したキャラクターの体力が０になるとカードは消えちゃうから気を付けてねっ。\nそれとゲームクリア時にデッキに入っていたサモンカードはコレクションとして持ち帰れるんだよ～！',
                ], 'wink', 'right')
              },
            }}
            onClaimGold={() => claim({ goldClaimed: true }, 'tutorial-gold',
              '次はヘルスポーションを押そう。「廃棄」にある薬を選んで、空きマスを押すと収納できるよ。')}
            onClaimPotion={async () => receive(example.potionId)}
            onClaimRelic={async () => {}}
            onPickCard={takeCard}
            onSkipCard={async () => setReward(previous => ({ ...previous, cardStatus: 'Skipped' }))}
            onClaimSummonCard={available
              ? () => takeCard(example.summonCardId)
              : undefined}
            onProceed={closeReward} />}
        </main>
      </CardStatProvider>
    </CardArtHeroProvider>
  )
}
