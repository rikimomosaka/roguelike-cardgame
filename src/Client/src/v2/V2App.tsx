// src/Client/src/v2/V2App.tsx
// v2（ドットファンタジー）の画面の切り替え。ログイン・ランの読み込み・ルームの決まりは v1 の App.tsx と同じ。
// 開発用の画面（?dev=）は v2 では作らない。
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { getAccount } from '../api/accounts'
import { ApiError, UNAUTHORIZED_EVENT, readAccountToken, setRunSlot } from '../api/client'
import { getLastResult } from '../api/history'
import { getCurrentRun } from '../api/runs'
import type { RoomDto, RunResultDto, RunSnapshotDto } from '../api/types'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { useAccount } from '../context/AccountContext'
import { setCrashScreen } from '../crashReport'
import { usePresentationSettings } from '../presentation'
import { RoomProvider } from '../room/RoomContext'
import { useKvSound } from './ui/kvHooks'
import { TitleScreen } from './screens/TitleScreen'
import { HubScreen } from './screens/HubScreen'
import { SelectScreen } from './screens/SelectScreen'
import { LobbyScreen } from './screens/LobbyScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { ResultScreen } from './screens/ResultScreen'
import { CodexScreen } from './screens/CodexScreen'
import { Showcase } from './screens/Showcase'
import { LessonScreen } from './lesson/LessonScreen'
import { campBand } from './run/company'
import { viewerOf } from './run/party'
import { forgetPen } from './run/penLines'
import { RunScreen } from './run/RunScreen'
import './styles/front.css'

type Screen =
  | { kind: 'boot' }
  | { kind: 'boot-error'; message: string }
  | { kind: 'title' }
  | { kind: 'hub'; notice?: string }
  | { kind: 'select'; force: boolean }
  | { kind: 'lobby' }
  | { kind: 'settings' }
  | { kind: 'codex' }
  | { kind: 'lesson' }
  /** room = ルームのラン（保存先が別）。ended = ほかの人の操作で終わっていた時の、自分の記録に残った結果。 */
  | { kind: 'run'; snapshot: RunSnapshotDto; room?: boolean; ended?: RunResultDto }
  /** heroes = いっしょに旅をした主人公たち（先頭が、見ている人）。 */
  | { kind: 'result'; result: RunResultDto; heroes: readonly string[] }

const SOUND_BACK = /戻る|閉じる|キャンセル|やめる|^出る$|ルームから抜ける/
const SOUND_CONFIRM = /決定|確定|開始|続きから|進む|受け取る|購入/

/** ルームが閉じた訳（メニューに出す）。 */
const CLOSED: Readonly<Record<string, string>> = { hostLeft: 'ホストが戻らなかったため、ランを終了しました。', finished: 'ルームのランが終わりました。' }

export function V2App() {
  const { accountId, logout } = useAccount()
  const { effectiveMotionLevel } = usePresentationSettings()
  const sound = useKvSound()
  const [screen, setScreenState] = useState<Screen>({ kind: 'boot' })
  const setScreen = useCallback((next: Screen) => {
    // ルームのランだけは、ホストの別枠に保存してある。画面を替える時に、API の保存先も一緒に替える。
    setRunSlot(next.kind === 'run' && next.room ? 'room' : null)
    setScreenState(next)
  }, [])
  const screenRef = useRef(screen)
  useEffect(() => { screenRef.current = screen }, [screen])
  // 落ちた知らせに添える「今の画面」（crashReport.ts）。旅の中は、RunScreen が地図・戦闘などを教える。
  useEffect(() => { if (screen.kind !== 'run') setCrashScreen(screen.kind === 'hub' ? 'menu' : screen.kind) }, [screen.kind])

  // 起動: v1 と同じく、トークンの無い古いログインはログインし直してもらう。
  useEffect(() => {
    let cancelled = false
    async function boot() {
      if (!accountId) {
        if (!cancelled) setScreen({ kind: 'title' })
        return
      }
      if (!readAccountToken()) {
        if (cancelled) return
        logout()
        setScreen({ kind: 'title' })
        return
      }
      try {
        await getAccount(accountId)
        if (!cancelled) setScreen({ kind: 'hub' })
      } catch (error) {
        if (cancelled) return
        if (error instanceof ApiError && (error.status === 404 || error.status === 401)) {
          logout()
          setScreen({ kind: 'title' })
        } else {
          setScreen({ kind: 'boot-error', message: 'サーバーに接続できませんでした。' })
        }
      }
    }
    if (screen.kind === 'boot') void boot()
    return () => { cancelled = true }
  }, [accountId, logout, screen.kind, setScreen])

  useEffect(() => {
    const onUnauthorized = () => {
      logout()
      setScreen({ kind: 'title' })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [logout, setScreen])

  const leaveLesson = useCallback(() => setScreen({ kind: 'hub' }), [setScreen])

  // ---------------------------------------------------------------- ルーム（番号で集まって、いっしょに旅をする）

  /** もう始まっているルームのランへ入る。読んでいる間に、ほかの画面へ移っていたら入らない。 */
  const enterRoomRun = useCallback(async () => {
    if (!accountId) return
    const from = screenRef.current
    setRunSlot('room')
    const snapshot = await getCurrentRun(accountId).catch(() => undefined)
    if (screenRef.current !== from) return
    if (snapshot) setScreen({ kind: 'run', snapshot, room: true })
    else setScreen({ kind: 'hub', notice: snapshot === null ? 'ルームのランが見つかりませんでした。' : 'ルームのランを読み込めませんでした。' })
  }, [accountId, setScreen])
  const startRoomRun = useCallback(() => void enterRoomRun(), [enterRoomRun])
  const openRoom = useCallback(async (room: RoomDto) => {
    if (room.phase === 'InRun') await enterRoomRun()
    else setScreen({ kind: 'lobby' })
  }, [enterRoomRun, setScreen])

  /** ルームが閉じた。ランが終わったなら（全員に記録が付いている）結果へ、それ以外は訳を添えてメニューへ。 */
  const onRoomClosed = useCallback((reason: string) => {
    const now = screenRef.current
    if (now.kind !== 'lobby' && now.kind !== 'run') return
    const home = () => { if (screenRef.current === now) setScreen({ kind: 'hub', notice: CLOSED[reason] ?? 'ルームが閉じられました。' }) }
    if (now.kind !== 'run' || reason !== 'finished' || !accountId) {
      home()
      return
    }
    // 終わらせた本人は、自分の命令の返事で結果へ移る。ほかの人は、見ている物が済んでから、記録に残った結果へ（RunScreen）。
    getLastResult(accountId).then(ended => {
      if (ended) setScreenState(current => current === now ? { ...now, ended } : current)
      else home()
    }, home)
  }, [accountId, setScreen])
  const together = screen.kind === 'lobby' || (screen.kind === 'run' && !!screen.room)

  /** 旅の終わり。いっしょに旅をした人たちも、結果の画面に並ぶ。 */
  function finish(result: RunResultDto, { run }: RunSnapshotDto) {
    forgetPen()
    setScreen({ kind: 'result', result, heroes: campBand(run, viewerOf(run, null)).heroes })
  }

  // 曲: ラン（とチュートリアル）の中と、旅の結果は、その画面が決める。
  useEffect(() => {
    if (screen.kind === 'run' || screen.kind === 'lesson' || screen.kind === 'result') return
    if (screen.kind === 'boot' || screen.kind === 'boot-error') {
      sound.stop(250)
      return
    }
    sound.bgm('title', 900)
  }, [screen, sound])

  // 場所が替わる時は、景色が組み替わる音。
  const seenScreen = useRef(screen.kind)
  useEffect(() => {
    if (seenScreen.current === screen.kind) return
    const booting = seenScreen.current === 'boot'
    seenScreen.current = screen.kind
    if (!booting) sound.se('wipe', { volume: 0.6 })
  }, [screen.kind, sound])

  // ボタンを押した時の小さな音（カードや、音を自分で鳴らす部品は data-kv-sound="off"）。
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const control = target.closest('button, a[href], [role="button"], [role="tab"]') as HTMLElement | null
      if (!control || control.matches(':disabled, [aria-disabled="true"]') || control.closest<HTMLElement>('[data-kv-sound]')?.dataset.kvSound === 'off') return
      const label = (control.getAttribute('aria-label') || control.textContent || '').trim()
      sound.se(SOUND_BACK.test(label) ? 'back' : SOUND_CONFIRM.test(label) ? 'confirm' : 'tap')
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [sound])

  let content: ReactNode
  if (screen.kind === 'boot') {
    content = (
      <main className="kv-screen kv-boot" aria-busy="true">
        <p className="kv-boot__text">読み込んでいます…</p>
      </main>
    )
  } else if (screen.kind === 'boot-error') {
    content = (
      <main className="kv-screen kv-boot">
        <p className="kv-alert" role="alert">{screen.message}</p>
        <button type="button" className="kv-btn" onClick={() => setScreen({ kind: 'boot' })}>もう一度つなぐ</button>
      </main>
    )
  } else if (screen.kind === 'title') {
    content = <TitleScreen onLoggedIn={() => setScreen({ kind: 'hub' })} />
  } else if (screen.kind === 'hub') {
    content = (
      <HubScreen
        notice={screen.notice}
        onContinue={(snapshot) => setScreen({ kind: 'run', snapshot })}
        onNewRun={(force) => setScreen({ kind: 'select', force })}
        onRoom={openRoom}
        onLesson={() => setScreen({ kind: 'lesson' })}
        onSettings={() => setScreen({ kind: 'settings' })}
        onCodex={() => setScreen({ kind: 'codex' })}
        onLogout={() => { logout(); setScreen({ kind: 'title' }) }}
      />
    )
  } else if (screen.kind === 'select') {
    content = (
      <SelectScreen
        force={screen.force}
        onStarted={(snapshot) => { forgetPen(); setScreen({ kind: 'run', snapshot }) }}
        onBack={() => setScreen({ kind: 'hub' })}
      />
    )
  } else if (screen.kind === 'lobby') {
    content = <LobbyScreen onStarted={startRoomRun} onLeft={() => setScreen({ kind: 'hub' })} />
  } else if (screen.kind === 'settings') {
    content = <SettingsScreen menuAccount={accountId} onBack={() => setScreen({ kind: 'hub' })} />
  } else if (screen.kind === 'codex') {
    content = <CodexScreen onBack={() => setScreen({ kind: 'hub' })} />
  } else if (screen.kind === 'lesson') {
    content = <LessonScreen onExit={leaveLesson} />
  } else if (screen.kind === 'run') {
    content = (
      <RunScreen
        key={screen.snapshot.run.savedAtUtc + screen.snapshot.run.characterId}
        snapshot={screen.snapshot}
        ended={screen.ended}
        onExitToHub={() => setScreen({ kind: 'hub' })}
        onFinished={finish}
        onAbandoned={(result, snapshot) => {
          if (result) finish(result, snapshot)
          else {
            forgetPen()
            setScreen({ kind: 'hub' })
          }
        }}
      />
    )
  } else {
    content = (
      <CardArtHeroProvider heroId={screen.result.characterId}>
        <ResultScreen result={screen.result} heroes={screen.heroes} onBack={() => setScreen({ kind: 'hub' })} />
      </CardArtHeroProvider>
    )
  }

  const showcase = effectiveMotionLevel === 'full' && (screen.kind === 'title' || screen.kind === 'hub')
  return (
    <RoomProvider accountId={accountId} active={together} onClosed={onRoomClosed}>
      <div className="kv-app" data-kv-screen={screen.kind}>
        {showcase && <Showcase key={`showcase:${screen.kind}`} />}
        <div key={screen.kind} className="kv-app__screen">{content}</div>
      </div>
    </RoomProvider>
  )
}
