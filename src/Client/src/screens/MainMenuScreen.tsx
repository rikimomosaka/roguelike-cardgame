import { useEffect, useState } from 'react'
import { getCurrentRun, getPlaytestInfo, startPlaytestRun } from '../api/runs'
import { createRoom, fetchRoomsEnabled, getCurrentRoom, joinRoom } from '../api/rooms'
import { declineTutorial, getTutorialStatus } from '../api/tutorial'
import type { RoomDto, RunSnapshotDto } from '../api/types'
import { Button } from '../components/Button'
import { useAccount } from '../context/AccountContext'
import { useDialogue } from '../dialogue'
import { useCharacterCatalog } from '../hooks/useCharacterCatalog'
import { TUTORIAL_LATER_SCENE, TUTORIAL_OFFER_SCENE } from '../dialogue/scripts/tutorialBattle'
import { TITLE_LOGO } from '../presentation/assets'
import { SoundSwitch } from '../components/SoundSwitch'
import { TitlePortraits } from '../components/TitlePortraits'
import './MainMenuScreen.css'

type Props = {
  onOpenSettings: () => void
  onLogout: () => void
  onStartRun?: (snapshot: RunSnapshotDto) => void | Promise<void>
  onPickCharacter?: (force: boolean) => void
  hasCurrentRun?: boolean
  onAchievements: () => void
  /** メインメニューの端の「チュートリアル」。 */
  onTutorial?: () => void
  /** ルームを開く（作った・入った・戻る）。Lobby ならロビー、InRun ならランの画面へ。 */
  onOpenRoom?: (room: RoomDto) => void
  /** お知らせ（ルームが閉じた理由など）。 */
  notice?: string | null
}

const ROOM_CODE_PATTERN = /^\d{6}$/

type ComingSoonKind = 'multi' | null

/** このアプリの起動中に、初回の「戦い方を教えようか？」を確かめたアカウント（メインメニューに戻るたびに聞かない）。 */
const tutorialOfferChecked = new Set<string>()

export function MainMenuScreen({
  onOpenSettings,
  onLogout,
  onStartRun,
  onPickCharacter,
  hasCurrentRun,
  onAchievements,
  onTutorial,
  onOpenRoom,
  notice,
}: Props) {
  const { accountId } = useAccount()
  const [snapshot, setSnapshot] = useState<RunSnapshotDto | null>(null)
  const [dialog, setDialog] = useState<ComingSoonKind>(null)
  const [singleDialog, setSingleDialog] = useState(false)
  const [runLookup, setRunLookup] = useState<'loading' | 'ready' | 'error'>('loading')
  const [transitioning, setTransitioning] = useState(false)
  const dialogue = useDialogue()
  // ルーム（番号で集まって一緒に遊ぶ）。使えるサーバーの時だけ「マルチ」から入れる。
  const [roomsEnabled, setRoomsEnabled] = useState(false)
  const [currentRoom, setCurrentRoom] = useState<RoomDto | null>(null)
  const [roomDialog, setRoomDialog] = useState(false)
  const [roomCode, setRoomCode] = useState('')
  const [roomError, setRoomError] = useState<string | null>(null)
  const [roomBusy, setRoomBusy] = useState(false)
  const [noticeText, setNoticeText] = useState<string | null>(notice ?? null)

  async function openRoom(action: () => Promise<RoomDto>) {
    if (!accountId || roomBusy) return
    setRoomBusy(true)
    setRoomError(null)
    try {
      const room = await action()
      setRoomDialog(false)
      onOpenRoom?.(room)
    } catch (error) {
      setRoomError(error instanceof Error ? error.message : 'ルームに入れませんでした。')
    } finally {
      setRoomBusy(false)
    }
  }

  function handleMulti() {
    if (!roomsEnabled) {
      setDialog('multi')
      return
    }
    if (currentRoom) {
      onOpenRoom?.(currentRoom)
      return
    }
    setRoomError(null)
    setRoomCode('')
    setRoomDialog(true)
  }
  // カードのテストプレイ（開発サーバーだけ）。使えるサーバーの時だけ、端に入口を出す。
  const [playtestAvailable, setPlaytestAvailable] = useState(false)
  async function handlePlaytest() {
    if (!accountId || transitioning) return
    if (snapshot && !window.confirm('進行中のランを捨てて、テストプレイ用のデッキで最初から始めます。よろしいですか？')) return
    setTransitioning(true)
    try {
      await onStartRun?.(await startPlaytestRun(accountId))
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'テストプレイを始められませんでした。')
    } finally {
      setTransitioning(false)
    }
  }
  const { names: characterNames } = useCharacterCatalog()

  // 初回ログイン: まだ答えていないアカウントには「戦い方を教えようか？」と聞く（docs/proposed-tutorial-script.md §6.6）。
  // 「やる！」→ チュートリアルへ、「大丈夫」→ もう聞かない（メインメニューの「チュートリアル」からいつでも始められる）。
  useEffect(() => {
    if (!accountId || !onTutorial || tutorialOfferChecked.has(accountId)) return
    tutorialOfferChecked.add(accountId)
    void (async () => {
      try {
        const status = await getTutorialStatus(accountId)
        if (status.offered || status.completed) return
        const result = await dialogue.play(TUTORIAL_OFFER_SCENE)
        if (result.choice === 'start') {
          onTutorial()
          return
        }
        await declineTutorial(accountId).catch(() => undefined)
        await dialogue.play(TUTORIAL_LATER_SCENE)
      } catch {
        // 確かめられなかった時は聞かない（次に起動した時にまた確かめる）。
        tutorialOfferChecked.delete(accountId)
      }
    })()
  }, [accountId, onTutorial, dialogue])

  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    getCurrentRun(accountId)
      .then((snap) => {
        if (cancelled) return
        setSnapshot(snap)
        setRunLookup('ready')
      })
      .catch(() => { if (!cancelled) setRunLookup('error') })
      // 進行中のランを確かめた後で、テストプレイが使えるサーバーかを確かめる。
      .then(() => getPlaytestInfo(accountId))
      .then(info => { if (!cancelled) setPlaytestAvailable(info.enabled) })
      .catch(() => { /* 古いサーバー・共有用のサーバーでは入口を出さない */ })
      // その後で、ルームが使えるサーバーか・自分が席にいるルームがあるかを確かめる。
      .then(() => fetchRoomsEnabled())
      .then(enabled => {
        if (cancelled || !enabled) return null
        setRoomsEnabled(true)
        return getCurrentRoom(accountId)
      })
      .then(room => { if (!cancelled && room) setCurrentRoom(room) })
      .catch(() => { /* 確かめられない時は、入口だけ出す（入り直せば席へ戻る） */ })
    return () => { cancelled = true }
  }, [accountId])

  const effectiveHasRun =
    hasCurrentRun ?? (snapshot !== null && snapshot.run.progress === 'InProgress')

  function openCharacterPick(force: boolean) {
    setSingleDialog(false)
    onPickCharacter?.(force)
  }

  function handleSingle() {
    if (effectiveHasRun && snapshot) {
      setSingleDialog(true)
    } else {
      openCharacterPick(false)
    }
  }

  async function continueRun() {
    if (!snapshot || transitioning) return
    setTransitioning(true)
    setSingleDialog(false)
    try {
      await onStartRun?.(snapshot)
    } finally {
      setTransitioning(false)
    }
  }

  const currentNode = snapshot?.map.nodes.find(node => node.id === snapshot.run.currentNodeId)
  const hpPercent = snapshot?.run.maxHp
    ? Math.max(0, Math.min(100, snapshot.run.currentHp / snapshot.run.maxHp * 100))
    : 0

  return (
    <main className="main-menu">
      <div className="main-menu__pattern" aria-hidden="true" />

      <header className="main-menu__header">
        <span>
          <span className="main-menu__account-mark" aria-hidden="true">▸</span>
          <span className="main-menu__account">{accountId}</span>
        </span>
        <div className="main-menu__save-state" aria-live="polite">
          {runLookup === 'loading' && <span>RUN DATA 確認中…</span>}
          {runLookup === 'error' && <span>RUN DATAを確認できません</span>}
          {effectiveHasRun && <p className="main-menu__badge">保存済みラン有り</p>}
          <SoundSwitch />
        </div>
      </header>

      <div className="main-menu__center">
        <div className="main-menu__title-block">
          <h1 className="main-menu__title">
            <img className="main-menu__logo" src={TITLE_LOGO} alt="The Karmic Summoner" draggable={false} />
          </h1>
          <TitlePortraits />
        </div>

        <div className="main-menu__divider" aria-hidden="true" />

        {effectiveHasRun && snapshot && (
          <section className="main-menu__run-card" aria-label="進行中のラン">
            <div className="main-menu__run-head">
              <strong>ACT {snapshot.run.currentAct ?? 1}</strong>
              <span>FLOOR {currentNode?.row ?? snapshot.run.currentNodeId ?? 0}</span>
              {/* 内部の ID（default など）ではなくキャラ名を出す。一覧を読み込むまでは空欄。 */}
              <span>{snapshot.run.characterId ? (characterNames[snapshot.run.characterId] ?? '') : 'PARTY'}</span>
            </div>
            <div className="main-menu__run-stats">
              <span>HP {snapshot.run.currentHp ?? 0}/{snapshot.run.maxHp ?? 0}</span>
              <span>GOLD {snapshot.run.gold ?? 0}</span>
              <span>DECK {snapshot.run.deck?.length ?? 0}</span>
              <span>TIME {formatPlayTime(snapshot.run.playSeconds ?? 0)}</span>
            </div>
            <span className="main-menu__run-hp" aria-hidden="true">
              <span style={{ width: `${hpPercent}%` }} />
            </span>
          </section>
        )}

        <nav className="main-menu__buttons">
          <button
            type="button"
            className="main-menu__btn main-menu__btn--primary"
            onClick={effectiveHasRun ? () => void continueRun() : () => openCharacterPick(false)}
            disabled={transitioning}
          >
            <span className="main-menu__btn-mark" aria-hidden="true">▸</span>
            {transitioning ? '読み込み中…' : effectiveHasRun ? 'つづきから' : 'はじめから'}
          </button>
          <button
            type="button"
            className="main-menu__btn"
            onClick={handleSingle}
          >
            <span className="main-menu__btn-mark" aria-hidden="true">▸</span>
            ソロ
          </button>
          <button
            type="button"
            className="main-menu__btn"
            onClick={handleMulti}
          >
            <span className="main-menu__btn-mark" aria-hidden="true">▸</span>
            {roomsEnabled && currentRoom ? 'ルームに戻る' : 'マルチ'}
          </button>
          <button
            type="button"
            className="main-menu__btn"
            onClick={onAchievements}
          >
            <span className="main-menu__btn-mark" aria-hidden="true">▸</span>
            図鑑
          </button>
          <button
            type="button"
            className="main-menu__btn"
            onClick={onOpenSettings}
          >
            <span className="main-menu__btn-mark" aria-hidden="true">▸</span>
            設定
          </button>
        </nav>
      </div>

      <div className="main-menu__footer">
        <span className="main-menu__footer-version">v0.8.0 · PHASE 08</span>
        <span className="main-menu__footer-actions">
          {playtestAvailable && (
            <button type="button" className="main-menu__logout" onClick={() => void handlePlaytest()}>
              テストプレイ<span aria-hidden="true"> ▸</span>
            </button>
          )}
          {onTutorial && (
            <button type="button" className="main-menu__logout" onClick={onTutorial}>
              チュートリアル<span aria-hidden="true"> ▸</span>
            </button>
          )}
          <button type="button" className="main-menu__logout" onClick={onLogout}>
            ログアウト<span aria-hidden="true"> ▸</span>
          </button>
        </span>
      </div>

      {dialog && (
        <div role="dialog" aria-label="準備中" className="main-menu__dialog">
          <p>準備中です。</p>
          <Button variant="secondary" onClick={() => setDialog(null)}>閉じる</Button>
        </div>
      )}

      {roomDialog && accountId && (
        <div role="dialog" aria-label="マルチプレイ" className="main-menu__dialog main-menu__dialog--room">
          <p>みんなで遊ぶ（最大 4 人）</p>
          <Button onClick={() => void openRoom(() => createRoom(accountId))} disabled={roomBusy}>ルームを作る</Button>
          <form
            className="main-menu__room-join"
            onSubmit={(event) => {
              event.preventDefault()
              if (ROOM_CODE_PATTERN.test(roomCode)) void openRoom(() => joinRoom(accountId, roomCode))
            }}
          >
            <input
              aria-label="ルーム番号"
              className="main-menu__room-code"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              placeholder="番号 6 桁"
              value={roomCode}
              onChange={event => setRoomCode(event.target.value.trim())}
            />
            <Button type="submit" variant="secondary" disabled={roomBusy || !ROOM_CODE_PATTERN.test(roomCode)}>入る</Button>
          </form>
          {roomError && <p className="main-menu__room-error" role="alert">{roomError}</p>}
          <Button variant="secondary" onClick={() => setRoomDialog(false)} disabled={roomBusy}>キャンセル</Button>
        </div>
      )}

      {noticeText && (
        <div role="dialog" aria-label="お知らせ" className="main-menu__dialog">
          <p>{noticeText}</p>
          <Button variant="secondary" onClick={() => setNoticeText(null)}>閉じる</Button>
        </div>
      )}

      {singleDialog && (
        <div role="dialog" aria-label="ソロプレイ" className="main-menu__dialog">
          <p>進行中のランがあります。どうしますか？</p>
          <Button onClick={() => void continueRun()} disabled={transitioning}>つづきから</Button>
          <Button variant="danger" onClick={() => openCharacterPick(true)}>新規で上書き</Button>
          <Button variant="secondary" onClick={() => setSingleDialog(false)}>キャンセル</Button>
        </div>
      )}
    </main>
  )
}

function formatPlayTime(totalSeconds: number): string {
  const minutes = Math.floor(Math.max(0, totalSeconds) / 60)
  const seconds = Math.max(0, totalSeconds) % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
