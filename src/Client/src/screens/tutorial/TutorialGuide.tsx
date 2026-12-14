import { useEffect, useState } from 'react'
import type { MapNodeDto, RunSnapshotDto, TileKind } from '../../api/types'
import { useAudio } from '../../audio'
import { selectSe } from '../../audio/audioManifest'
import { Button } from '../../components/Button'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { CardStatProvider } from '../../components/CardStatRefs'
import { Popup } from '../../components/Popup'
import { TopBar } from '../../components/TopBar'
import { SummonCardIcon } from '../../components/SummonCardIcon'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { ActStartRelicScreen } from '../ActStartRelicScreen'
import { CharacterPickScreen } from '../CharacterPickScreen'
import { MapBoard, nodeLabelFor, useMapViewport } from '../MapScreen'
import { SummonRevealModal } from '../SummonRevealModal'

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
      {rewards ? (
        <section className="lesson" data-step="5" aria-label="冒険の手引き">
          <div className="lesson__frame">
            <header>
              {['目的', 'キャラクター選択', 'マップ', '戦闘', '報酬'].map((label, i) =>
                <span key={label} aria-current={i === 4 ? 'step' : undefined}>{label}</span>)}
            </header>
            <h1>戦闘後の報酬</h1>
            <RewardLesson />
            <footer>
              <button type="button" onClick={askExit}>終了</button>
              <button type="button" className="lesson__next" onClick={onContinue}>練習を終える</button>
            </footer>
          </div>
        </section>
      ) : map ? (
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

// 開始地点とレリックは表示用の写しだけで進める。戦闘には受け取ったままの snapshot を使う。
function MapLesson({ snapshot, accountId, onBack, onExit, onContinue }: Props & { onBack: () => void }) {
  const { map, run } = snapshot
  const { catalog, names } = useRelicCatalog()
  const { playSe } = useAudio()
  const [selected, explain] = useState<TileKind>('Start')
  const [choosing, setChoosing] = useState(false)
  const [entered, setEntered] = useState(false)
  const [potionNotice, setPotionNotice] = useState(false)
  const [travel, setTravel] = useState<{ fromId: number; toId: number } | null>(null)
  const start = map.nodes.find(node => node.id === map.startNodeId)!
  const snap = { map, run: { ...run, currentNodeId: start.id, visitedNodeIds: entered ? [start.id] : [] } }
  const viewport = useMapViewport(snap)
  const lens = 'scholar_lens'
  const relic = catalog?.[lens]
  const isEntry = (node: MapNodeDto) => !entered && node.id === start.id
  const canMove = (node: MapNodeDto) => entered && start.outgoingNodeIds.includes(node.id)

  function visit(node: MapNodeDto) {
    if (travel || choosing) return
    if (isEntry(node)) setChoosing(true)
    else if (canMove(node)) {
      void playSe(selectSe('move', node.id))
      setTravel({ fromId: start.id, toId: node.id })
    }
  }

  useEffect(() => {
    if (!travel) return
    const timer = window.setTimeout(onContinue, 500)
    return () => window.clearTimeout(timer)
  }, [travel, onContinue])

  return (
    <CardArtHeroProvider heroId={run.characterId}>
      <CardStatProvider stats={run.heroStats}>
        <main className="map-screen lesson-map" inert={!!travel}>
          <TopBar currentHp={run.currentHp} maxHp={run.maxHp} gold={run.gold} potions={run.potions}
            deck={run.deck} relics={entered ? run.relics : []} playSeconds={run.playSeconds}
            hero={{ characterId: run.characterId, controllerLabel: accountId, maxHp: run.maxHp, stats: run.heroStats ?? null }}
            onOpenMenu={onExit} onDiscardPotion={() => setPotionNotice(true)} peekDisabled />
          <div className="map-screen__body" data-act={run.currentAct}>
            <MapBoard snap={snap} viewport={viewport} isSelectable={canMove} isActStartEntry={isEntry}
              handleClick={visit} travel={travel} legend={{ selected, explain }} />
            <aside className="lesson-map__hint">
              <strong role="status">{entered
                ? '黄色い道の先にある「敵」を選ぼう。練習ではどの道でも強敵のホブゴブリンと戦うよ。'
                : '現在地の「開始」を押して、レリック「賢者のレンズ」を選ぼう。'}</strong>
              <p>右の凡例を押すと、マスの説明を読めるよ。ルームでは同じ行き先に投票しよう。</p>
              <p aria-live="polite"><b>{nodeLabelFor(selected, null)}</b>{tiles[selected]}</p>
              <Button variant="secondary" onClick={onBack}>選び直す</Button>
              <Button variant="secondary" onClick={onExit}>終了</Button>
            </aside>
          </div>
          {choosing && <ActStartRelicScreen choices={[lens]} relicNames={{ [lens]: names[lens] ?? '賢者のレンズ' }}
            relicDescriptions={{ [lens]: relic?.effectText || relic?.description || '戦闘後のカード報酬の候補が１枚増える。' }}
            onChoose={() => { setEntered(true); explain('Enemy') }} onClose={() => setChoosing(false)} />}
          {potionNotice && <Popup open title="ポーション" onClose={() => setPotionNotice(false)}
            footer={<Button onClick={() => setPotionNotice(false)}>閉じる</Button>}>
            ポーションは戦闘で使うから、今は取っておこう。
          </Popup>}
        </main>
      </CardStatProvider>
    </CardArtHeroProvider>
  )
}

// 練習用の固定例。通常の報酬確定・デッキ追加・履歴保存には接続しない。
function RewardLesson() {
  const { playSe } = useAudio()
  const meta = useSummonCardCatalog()
  const [open, setOpen] = useState(false)
  const [known, setKnown] = useState(false)
  const [taken, setTaken] = useState(false)
  return (
    <>
      <p>報酬は移動前に受け取ろう。ここでは一例を体験できるよ。練習の結果は保存されないよ。</p>
      <div className="lesson__rewards">
        <p><b>カード報酬</b>「賢者のレンズ」で通常の候補が３枚から４枚に。選べるのは１枚だよ。</p>
        <p><b>サモンカード</b>倒した敵ごとに抽選し、当選した中から最大１枚が落ちるよ。</p>
        <p>「表示」で敵、レアリティ、コスト、追加効果の順に判明。入手して使うと味方として召喚できるよ。</p>
        <button type="button" onClick={() => setOpen(true)}>
          <SummonCardIcon /> {known ? 'サモンカード：ホブゴブリン' : 'サモンカード'}　表示
        </button>
      </div>
      <p className="lesson__note" data-summon-taken={taken || undefined} role="status">{taken ? '入手の練習ができたね！ 本番ではデッキに加わるよ。'
        : known ? '見送っても、移動前なら「表示」で同じ結果を見直せるよ。'
          : '「表示」を押してみよう。抽選結果を見てから入手するか選べるよ。'}</p>
      {open && !meta.sources.hobgoblin && (
        <p role="status">カードの情報を読み込めない場合も、このまま練習を終えられるよ。今回の例はホブゴブリン、レア、コスト３、追加効果なし。</p>
      )}
      {open && meta.sources.hobgoblin && <SummonRevealModal
        cardId="summon.hobgoblin.r2.c3.hf" meta={meta} revealed={known} claimed={taken} pending={false}
        onRevealed={() => setKnown(true)}
        onTake={() => {
          setTaken(true)
          setOpen(false)
          void playSe(selectSe('reward', 'tutorial-summon-claim'))
        }}
        onClose={() => setOpen(false)}
      />}
    </>
  )
}
