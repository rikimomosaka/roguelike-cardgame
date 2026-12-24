// src/Client/src/v2/screens/HubScreen.tsx
// メニュー。朝を待つパン焼き小屋に、旅の途中の主人公たちがいる。右に項目の窓、左下に「今の旅」。
// 番号で集まるルームは、使えるサーバーの時だけ入口が出る。
import { useEffect, useRef, useState } from 'react'
import { createRoom, fetchRoomsEnabled, getCurrentRoom, joinRoom } from '../../api/rooms'
import { getCurrentRun, getPlaytestInfo, startPlaytestRun } from '../../api/runs'
import type { RoomDto, RunSnapshotDto } from '../../api/types'
import { useAccount } from '../../context/AccountContext'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { DEFAULT_HERO_ID, relicIcon, systemIcon } from '../../presentation/assets'

import { LessonOffer } from '../lesson/LessonOffer'
import { campBand } from '../run/company'
import { forgetPen } from '../run/penLines'
import { HpBar, Portrait, Sheet } from '../ui/kv'
import { PixelLogo } from '../ui/PixelLogo'
import { SeatFace } from '../ui/SeatFace'
import { SoundSwitch } from '../ui/SoundSwitch'
import { StandingHero } from '../ui/StandingHero'
import { useKitOn } from '../ui/useKit'
import { useStageSize } from '../ui/useStageSize'
import { Ground } from '../world/Ground'
import { usePlace } from '../world/world'
import { RoomDoor } from './RoomDoor'

type Props = {
  notice?: string
  onContinue: (snapshot: RunSnapshotDto) => void
  onNewRun: (force: boolean) => void
  /** ルームを開く（作った・入った・戻る）。待合か、もう始まっているランへ移る。 */
  onRoom: (room: RoomDto) => Promise<void>
  onLesson: () => void
  onSettings: () => void
  onCodex: () => void
  onLogout: () => void
}

/** 「今の旅」に絵で並べるレリックの数。 */
const RELICS_SHOWN = 4
/** 窯の火の光（主人公たちの右にある）。 */
const FIRELIGHT = { from: 1, color: 'rgba(255, 190, 104, 0.95)' } as const
/**
 * 窯の前の床に並ぶ、人数ごとの並び。右の端が先頭の人で、左へ 1 人ずつ続く。
 * right は先頭の人の顔の位置（舞台の真ん中からの px）、gap は顔どうしの間、height は絵の高さ。
 * 絵の調理台・パン・窓と釣り合う背丈にする（この近さの床に立つ人は、台の 2 倍ほど）。顔はどれも、ロゴ・「今の旅」・メニューの間に見える。
 */
const FIRESIDE = [
  { right: 56, gap: 0, height: 560 }, { right: 104, gap: 176, height: 560 }, { right: 128, gap: 166, height: 552 }, { right: 134, gap: 142, height: 520 },
] as const
/** 横に長いスマホの画面では、間をこの倍だけ広げる。 */
const PALM_GAP = 1.3

/** 並んだ 1 人ずつの、顔の横の位置・足元の高さ（舞台の真ん中からの px）・絵の高さ。1 人おきに、少し奥へ下がる（目の高さは同じ）。 */
function fireside(count: number, compact: boolean) {
  const { right, gap, height } = FIRESIDE[count - 1]
  const step = compact ? gap * PALM_GAP : gap
  return Array.from({ length: count }, (_, order) => {
    const tall = order % 2 ? height * 0.95 : height
    return { x: Math.round(right + (step - gap) * (count - 1) / 2 - step * order), y: Math.round(338 - (560 - tall) * 0.65), height: tall }
  })
}

type Lookup = { state: 'loading' } | { state: 'ready'; snapshot: RunSnapshotDto | null } | { state: 'error' }
/** 押した後に、確かめる窓（進行中のランを消す時・ルームの入口）。 */
type Ask = 'overwrite' | 'playtest' | 'room'

export function HubScreen({ notice, onContinue, onNewRun, onRoom, onLesson, onSettings, onCodex, onLogout }: Props) {
  const { accountId } = useAccount()
  const { names } = useCharacterCatalog()
  const [lookup, setLookup] = useState<Lookup>({ state: 'loading' })
  const [ask, setAsk] = useState<Ask | null>(null)
  const [playtest, setPlaytest] = useState<'none' | 'ready' | 'busy' | 'failed'>('none')
  /** ルームが使えるサーバーか。使えるなら、自分の席があるルーム（無ければ null）。 */
  const [rooms, setRooms] = useState<{ current: RoomDto | null } | null>(null)
  const [entering, setEntering] = useState(false)
  const [doorError, setDoorError] = useState<string | null>(null)
  usePlace('hub')

  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    getCurrentRun(accountId)
      .then(snapshot => { if (!cancelled) setLookup({ state: 'ready', snapshot }) })
      .catch(() => { if (!cancelled) setLookup({ state: 'error' }) })
    getPlaytestInfo(accountId)
      .then(info => { if (!cancelled && info.enabled) setPlaytest('ready') })
      .catch(() => undefined)
    void (async () => {
      if (!await fetchRoomsEnabled()) return
      const current = await getCurrentRoom(accountId).catch(() => null)
      if (!cancelled) setRooms({ current })
    })()
    return () => { cancelled = true }
  }, [accountId])

  /** カードのテストプレイ（開発用）。決まったデッキでランを最初から始める（進行中のランは上書き）。 */
  async function startPlaytest() {
    if (!accountId || playtest === 'busy') return
    setAsk(null)
    setPlaytest('busy')
    try {
      const snapshot = await startPlaytestRun(accountId)
      forgetPen()
      onContinue(snapshot)
    } catch {
      setPlaytest('failed')
    }
  }

  async function enterRoom(find: (account: string) => Promise<RoomDto>) {
    if (!accountId || entering) return
    setEntering(true)
    setDoorError(null)
    try {
      await onRoom(await find(accountId))
    } catch (error) {
      setDoorError(error instanceof Error ? error.message : 'ルームに入れませんでした。')
    } finally {
      setEntering(false)
    }
  }
  function openDoor() {
    const current = rooms?.current
    if (current) void enterRoom(async () => current)
    else {
      setDoorError(null)
      setAsk('room')
    }
  }

  const snapshot = lookup.state === 'ready' ? lookup.snapshot : null
  const inProgress = snapshot?.run.progress === 'InProgress' ? snapshot : null
  const run = inProgress?.run
  const heroes = (run ? campBand(run).heroes : [DEFAULT_HERO_ID]).slice(0, FIRESIDE.length)
  const seats = fireside(heroes.length, useStageSize().compact)
  const nameOf = (id: string) => names[id] ?? id
  const cardRef = useRef<HTMLElement>(null)
  useKitOn(cardRef, run?.characterId)
  const actNode = inProgress?.map.nodes.find(node => node.id === inProgress.run.currentNodeId)

  return (
    <main className="kv-screen kv-hub">
      <Ground>
        {/* 髪や武器は、顔の左へ長く伸びている人が多い。左の人ほど手前（後）に描くと、右の人の髪が、左の人の顔に掛からない。 */}
        {lookup.state !== 'loading' && heroes.map((id, order) => (
          <StandingHero key={`${order}:${id}`} id={id} height={seats[order].height} align="face" rim={FIRELIGHT} className="kv-hub__hero"
            style={{ left: `calc(50% + ${seats[order].x}px)`, top: `calc(50% + ${seats[order].y}px)` }} />
        ))}
      </Ground>
      <PixelLogo width={280} className="kv-hub__logo" />

      <nav className="kv-win kv-hub__menu" aria-label="メニュー">
        <ul>
          {inProgress && run && (
            <li>
              <button type="button" className="kv-command" data-key="true" onClick={() => onContinue(inProgress)}>
                <b>続きから</b><small>{names[run.characterId] ?? ''}{heroes.length > 1 ? `たち${heroes.length}人` : ''} ／ 第{run.currentAct}層</small>
              </button>
            </li>
          )}
          <li>
            <button type="button" className="kv-command" data-key={inProgress ? undefined : 'true'} disabled={lookup.state === 'loading'}
              onClick={() => inProgress ? setAsk('overwrite') : onNewRun(false)}>
              <b>新しい旅</b><small>主人公を選んで出立する</small>
            </button>
          </li>
          {rooms && (
            <li>
              <button type="button" className="kv-command" onClick={openDoor} disabled={entering}>
                <b>{rooms.current ? 'ルームに戻る' : 'マルチプレイ'}</b><small>{rooms.current ? `ルーム番号 ${rooms.current.code}` : '番号で集まって、いっしょに旅をする'}</small>
              </button>
            </li>
          )}
          <li>
            <button type="button" className="kv-command" onClick={onLesson}><b>チュートリアル</b><small>地図の歩き方と戦い方を練習する</small></button>
          </li>
          <li>
            <button type="button" className="kv-command" onClick={onCodex}><b>図鑑</b><small>人物・カード・敵・旅の記録</small></button>
          </li>
          <li>
            <button type="button" className="kv-command" onClick={onSettings}><b>設定</b><small>音・画面の動き・文字の大きさ</small></button>
          </li>
          <li>
            <button type="button" className="kv-command" onClick={onLogout}><b>ログアウト</b><small>{accountId}</small></button>
          </li>
        </ul>
      </nav>

      <section className="kv-hub__run" aria-label="今の旅">
        {notice && <p className="kv-thin kv-hub__notice" role="status">{notice}</p>}
        {lookup.state === 'error' && <p className="kv-thin kv-hub__notice kv-alert" role="alert">ランの記録を読み込めませんでした。</p>}
        {inProgress && run && (
          <article ref={cardRef} className="kv-win kv-runcard">
            <Portrait characterId={run.characterId} className="kv-runcard__face" />
            <div className="kv-runcard__body">
              <header className="kv-runcard__head">
                <h2 className="kv-runcard__name">{nameOf(run.characterId)}</h2>
                {heroes.length > 1 && (
                  <span className="kv-runcard__band" role="img" aria-label={`いっしょの主人公: ${heroes.slice(1).map(nameOf).join('、')}`}>
                    {heroes.slice(1).map(id => <SeatFace key={id} characterId={id} />)}
                  </span>
                )}
              </header>
              <p className="kv-runcard__where">第{run.currentAct}層{'　'}{run.visitedNodeIds.length === 0 ? '旅立ちの前' : `${run.visitedNodeIds.length}マス目`}{actNode?.kind === 'Boss' ? '（ボスの前）' : ''}</p>
              <HpBar current={run.currentHp} max={run.maxHp} />
              <dl className="kv-runcard__stats">
                <div><dt><img className="kv-icon" src={systemIcon('gold')} alt="ゴールド" /></dt><dd>{run.gold}</dd></div>
                <div><dt><img className="kv-icon" src={systemIcon('deck')} alt="デッキ" /></dt><dd>{run.deck.length}</dd></div>
                <div>
                  <dt className="kv-hidden">レリック</dt>
                  <dd className="kv-runcard__relics">
                    {run.relics.slice(0, RELICS_SHOWN).map((id, index) => <img key={`${id}:${index}`} src={relicIcon(id)} alt="" width={32} height={32} draggable={false} />)}
                    {run.relics.length > RELICS_SHOWN && <span>+{run.relics.length - RELICS_SHOWN}</span>}
                  </dd>
                </div>
              </dl>
            </div>
          </article>
        )}
      </section>

      <div className="kv-hub__foot">
        <SoundSwitch className="kv-hub__sound" />
        {playtest !== 'none' && (
          <button type="button" className="kv-btn kv-btn--small" disabled={playtest === 'busy' || lookup.state === 'loading'} onClick={() => inProgress ? setAsk('playtest') : void startPlaytest()}>
            {playtest === 'failed' ? 'テストプレイ（失敗しました）' : 'テストプレイ'}
          </button>
        )}
      </div>

      {accountId && <LessonOffer accountId={accountId} onStart={onLesson} />}
      {(ask === 'overwrite' || ask === 'playtest') && (
        <Sheet title={ask === 'overwrite' ? '新しい旅を始める' : 'テストプレイを始める'} onClose={() => setAsk(null)} closeLabel="やめる" style={{ width: 540 }}>
          <p style={{ margin: '0 0 20px', lineHeight: 1.8 }}>
            {ask === 'overwrite' ? '進行中のランは消えます。上書きして、新しく主人公を選びますか？' : '進行中のランは消えます。上書きして、テストプレイ用のデッキで最初から始めますか？'}
          </p>
          <div className="kv-sheet__foot">
            <button type="button" className="kv-btn" onClick={() => setAsk(null)}>やめる</button>
            {ask === 'overwrite'
              ? <button type="button" className="kv-btn kv-btn--ruby" onClick={() => { setAsk(null); onNewRun(true) }}>上書きして選ぶ</button>
              : <button type="button" className="kv-btn kv-btn--ruby" onClick={() => void startPlaytest()}>上書きして始める</button>}
          </div>
        </Sheet>
      )}
      {ask === 'room' && (
        <RoomDoor busy={entering} error={doorError} onClose={() => setAsk(null)} onCreate={() => void enterRoom(createRoom)} onJoin={code => void enterRoom(account => joinRoom(account, code))} />
      )}
    </main>
  )
}
