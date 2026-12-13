// src/Client/src/App.tsx
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { getAccount } from './api/accounts'
import { ApiError, UNAUTHORIZED_EVENT, readAccountToken, setRunSlot } from './api/client'
import { getLastResult } from './api/history'
import { getCurrentRun } from './api/runs'
import type { RoomDto, RunResultDto, RunSnapshotDto } from './api/types'
import { RoomProvider } from './room/RoomContext'
import { RoomLobbyScreen } from './screens/RoomLobbyScreen'
import { useAudio } from './audio'
import { BGM_TRACKS, selectSe } from './audio/audioManifest'
import { Button } from './components/Button'
import { useAccount } from './context/AccountContext'
import { ScreenTransition } from './presentation'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { AudioLabScreen } from './screens/AudioLabScreen'
import { SceneLabScreen } from './screens/SceneLabScreen'
import { DialogueLabScreen } from './screens/DialogueLabScreen'
import { DevCardsScreen } from './screens/DevCardsScreen'
import { DevHomeScreen } from './screens/DevHomeScreen'
import { DevRelicsScreen } from './screens/DevRelicsScreen'
import { ContentWorkbenchScreen } from './screens/ContentWorkbenchScreen'
import { CharacterPickScreen } from './screens/CharacterPickScreen'
import { LoginScreen } from './screens/LoginScreen'
import { MainMenuScreen } from './screens/MainMenuScreen'
import { MapScreen } from './screens/MapScreen'
import { RunResultScreen } from './screens/RunResultScreen'
import { CardArtHeroProvider } from './components/CardArtOwner'
import { SettingsScreen } from './screens/SettingsScreen'
import { TutorialBattleScreen } from './screens/TutorialBattleScreen'

type Screen =
  | { kind: 'bootstrapping' }
  | { kind: 'login' }
  | { kind: 'main-menu'; hasCurrentRun?: boolean; notice?: string }
  | { kind: 'room-lobby' }
  | { kind: 'character-pick'; force: boolean }
  | { kind: 'settings' }
  | { kind: 'achievements' }
  | { kind: 'tutorial' }
  // room: ルームのラン（席の全員が同じランを遊ぶ。API は保存先 room へ向ける）。
  | { kind: 'map'; snapshot: RunSnapshotDto; room?: boolean }
  | { kind: 'run-result'; result: RunResultDto; snapshot?: RunSnapshotDto }
  | { kind: 'bootstrap-error'; message: string }
  | { kind: 'dev-home' }
  | { kind: 'dev-cards' }
  | { kind: 'dev-relics' }
  | { kind: 'dev-content'; initialKind?: string }
  | { kind: 'dev-audio' }
  | { kind: 'dev-scenes' }
  | { kind: 'dev-dialogue' }

// Why: 3 段ゲートのうち UI ゲート。`import.meta.env.DEV` は本番ビルド時に false で
//   DCE 対象になるため、本番 bundle から DevHome/DevCards のコードが消える。
//   実際の route 判定は ?dev=1 / ?dev=cards の query param で行う。
function readDevParamOnce(): string | null {
  if (!import.meta.env.DEV) return null
  if (typeof window === 'undefined') return null
  try {
    const sp = new URLSearchParams(window.location.search)
    return sp.get('dev')
  } catch {
    return null
  }
}

/** ルームが閉じた理由を、メニューで出す文にする。 */
function roomClosedNotice(reason: string): string {
  if (reason === 'hostLeft') return 'ホストが戻らなかったため、ランを終了しました。'
  if (reason === 'finished') return 'ルームのランが終わりました。'
  return 'ルームが閉じられました。'
}

export default function App() {
  const { accountId, logout } = useAccount()
  const { playBgm, playSe, stopBgm } = useAudio()
  const [screen, setScreenState] = useState<Screen>({ kind: 'bootstrapping' })
  // 画面を替える時に、API の保存先も一緒に替える（ルームのランの画面だけ room）。
  // 画面の中の読み込みより先に効かせたいので、描画の後ではなくここで替える。
  const setScreen = useCallback((next: Screen) => {
    setRunSlot(next.kind === 'map' && next.room ? 'room' : null)
    setScreenState(next)
  }, [])
  const inRoom = screen.kind === 'room-lobby' || (screen.kind === 'map' && screen.room === true)

  /** ルームのランの画面へ入る（今の状態を保存先 room から取る）。 */
  const enterRoomRun = useCallback(async () => {
    if (!accountId) return
    setRunSlot('room')
    try {
      const snapshot = await getCurrentRun(accountId)
      if (snapshot) setScreen({ kind: 'map', snapshot, room: true })
      else setScreen({ kind: 'main-menu', notice: 'ルームのランが見つかりませんでした。' })
    } catch {
      setScreen({ kind: 'main-menu', notice: 'ルームのランを読み込めませんでした。' })
    }
  }, [accountId, setScreen])

  const openRoom = useCallback((room: RoomDto) => {
    if (room.phase === 'InRun') void enterRoomRun()
    else setScreen({ kind: 'room-lobby' })
  }, [enterRoomRun, setScreen])

  const screenRef = useRef(screen)
  useEffect(() => { screenRef.current = screen }, [screen])

  /** ルームが閉じた。ランが終わった時は結果を出し、それ以外（ホストが戻らない等）は理由を添えてメニューへ。 */
  const handleRoomClosed = useCallback((reason: string) => {
    const current = screenRef.current
    if (current.kind === 'run-result') return
    const toMenu = () => setScreen({ kind: 'main-menu', notice: roomClosedNotice(reason) })
    if (current.kind !== 'map' || !current.room || reason !== 'finished' || !accountId) {
      toMenu()
      return
    }
    // ランを終わらせた本人は、自分の操作の応答で結果画面へ移る（敗北の演出の後）。それを少し待ってから、
    // まだマップにいる人（ほかの人の操作で終わった人）へ、記録に残った結果を出す。
    window.setTimeout(() => {
      if (screenRef.current.kind !== 'map') return
      getLastResult(accountId).then(
        result => {
          if (screenRef.current.kind !== 'map') return
          if (result) setScreen({ kind: 'run-result', result, snapshot: current.snapshot })
          else toMenu()
        },
        toMenu,
      )
    }, 2500)
  }, [accountId, setScreen])
  const playedRunResultSoundRef = useRef<string | null>(null)

  // App owns top-level music. MapScreen takes over while a run is active,
  // because battle/shop/event visibility lives below this screen state.
  useEffect(() => {
    if (screen.kind === 'bootstrapping' || screen.kind === 'bootstrap-error') {
      stopBgm({ fadeMs: 250 })
      return
    }
    if (screen.kind === 'map') return

    playBgm(BGM_TRACKS.menu, { fadeMs: 750 })
    // 戦闘・イベント・帰還など、どこで終わっても結果音はランごとに一度。
    if (screen.kind === 'run-result') {
      const resultKey = `${screen.result.runId}:${screen.result.endedAtUtc}`
      if (playedRunResultSoundRef.current !== resultKey) {
        playedRunResultSoundRef.current = resultKey
        const outcome = screen.result.outcome
        const cue = outcome === 'GameOver' ? 'gameOver'
          : outcome === 'Cleared' ? 'clear'
          : outcome === 'Returned' ? 'return'
          : outcome === 'Abandoned' ? 'retreat' : null
        if (cue) void playSe(selectSe(cue, resultKey))
      }
    }
  }, [playBgm, playSe, screen, stopBgm])

  // A quiet physical click gives every conventional control immediate
  // feedback. Cards opt out because their play/zone/combo cues are richer.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const control = target.closest(
        'button, a[href], input[type="button"], input[type="submit"], [role="button"]',
      ) as HTMLElement | null
      if (!control
          || control.matches(':disabled, [aria-disabled="true"]')
          || control.closest('.hand-card, [data-audio-ui="off"]')) return
      const label = (control.getAttribute('aria-label') || control.textContent || '').trim()
      const cue = /戻る|閉じる|キャンセル|取り消す/.test(label) ? 'back'
        : control.matches('[type="submit"]') || /決定|確定|開始|つづきから|ルームを作る/.test(label)
          ? 'uiConfirm' : 'uiClick'
      void playSe(selectSe(cue, label))
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [playSe])

  useEffect(() => {
    let cancelled = false
    async function bootstrap() {
      // DEV 専用 ?dev=... ショートカットは認証 / ラン状態に関係なく即座に dev 画面へ遷移する。
      const devParam = readDevParamOnce()
      if (devParam !== null) {
        if (cancelled) return
        if (devParam === 'audio') {
          setScreen({ kind: 'dev-audio' })
          return
        }
        // 背景と演出の確認（?dev=scenes）。
        // 会話ウインドウの配置イメージ（?dev=dialogue）。
        if (devParam === 'dialogue') {
          setScreen({ kind: 'dev-dialogue' })
          return
        }
        if (devParam === 'scenes') {
          setScreen({ kind: 'dev-scenes' })
          return
        }
        const aliases: Record<string, string> = {
          cards: 'cards', relics: 'relics', potions: 'potions', characters: 'characters',
          enemies: 'enemies', units: 'units', encounters: 'encounters', events: 'events',
        }
        setScreen({ kind: 'dev-content', initialKind: aliases[devParam] ?? 'cards' })
        return
      }
      if (!accountId) {
        if (!cancelled) setScreen({ kind: 'login' })
        return
      }
      // パスワード照合を入れる前からログインしたままの端末はトークンを持っていない。
      // 一度ログインし直してもらい、そこでパスワードを決めてもらう（ID は入力欄に残す）。
      if (!readAccountToken()) {
        if (cancelled) return
        logout()
        setScreen({ kind: 'login' })
        return
      }
      try {
        await getAccount(accountId)
        if (!cancelled) setScreen({ kind: 'main-menu' })
      } catch (e) {
        if (cancelled) return
        if (e instanceof ApiError && (e.status === 404 || e.status === 401)) {
          logout()
          setScreen({ kind: 'login' })
        } else {
          setScreen({ kind: 'bootstrap-error', message: 'サーバに接続できませんでした。' })
        }
      }
    }
    void bootstrap()
    return () => { cancelled = true }
  }, [accountId, logout, setScreen])

  // 遊んでいる途中でトークンが無効になったら（パスワードの再設定など）、ログイン画面へ戻す。
  useEffect(() => {
    const onUnauthorized = () => {
      logout()
      setScreen({ kind: 'login' })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [logout, setScreen])

  let content: ReactNode

  if (screen.kind === 'bootstrapping') {
    content = <main className="bootstrap"><p>起動中…</p></main>
  } else if (screen.kind === 'bootstrap-error') {
    content = (
      <main className="bootstrap-error">
        <p>{screen.message}</p>
        <Button onClick={() => setScreen({ kind: 'bootstrapping' })}>再試行</Button>
      </main>
    )
  } else if (screen.kind === 'login') {
    content = <LoginScreen onLoggedIn={() => setScreen({ kind: 'main-menu' })} />
  } else if (screen.kind === 'main-menu') {
    content = (
      <MainMenuScreen
        hasCurrentRun={screen.hasCurrentRun}
        notice={screen.notice}
        onOpenRoom={openRoom}
        onOpenSettings={() => setScreen({ kind: 'settings' })}
        onLogout={() => { logout(); setScreen({ kind: 'login' }) }}
        onStartRun={(snap) => setScreen({ kind: 'map', snapshot: snap })}
        onPickCharacter={(force) => setScreen({ kind: 'character-pick', force })}
        onAchievements={() => setScreen({ kind: 'achievements' })}
        onTutorial={() => setScreen({ kind: 'tutorial' })}
      />
    )
  } else if (screen.kind === 'room-lobby') {
    content = (
      <RoomLobbyScreen
        accountId={accountId!}
        onStarted={() => void enterRoomRun()}
        onLeft={() => setScreen({ kind: 'main-menu' })}
      />
    )
  } else if (screen.kind === 'tutorial') {
    content = (
      <TutorialBattleScreen
        accountId={accountId!}
        onExit={() => setScreen({ kind: 'main-menu' })}
      />
    )
  } else if (screen.kind === 'character-pick') {
    content = (
      <CharacterPickScreen
        accountId={accountId!}
        force={screen.force}
        onStarted={(snapshot) => setScreen({ kind: 'map', snapshot })}
        onBack={() => setScreen({ kind: 'main-menu' })}
      />
    )
  } else if (screen.kind === 'achievements') {
    content = (
      <AchievementsScreen
        accountId={accountId!}
        onBack={() => setScreen({ kind: 'main-menu' })}
      />
    )
  } else if (screen.kind === 'map') {
    content = (
      <CardArtHeroProvider heroId={screen.snapshot?.run?.characterId}>
      <MapScreen
        snapshot={screen.snapshot}
        onExitToMenu={() => setScreen({ kind: 'main-menu' })}
        onAbandon={(r, snapshot) => setScreen(r ? { kind: 'run-result', result: r, snapshot } : { kind: 'main-menu', hasCurrentRun: false })}
        onRunFinished={(r, snapshot) => setScreen({ kind: 'run-result', result: r, snapshot })}
      />
      </CardArtHeroProvider>
    )
  } else if (screen.kind === 'run-result') {
    content = (
      <CardArtHeroProvider heroId={screen.snapshot?.run?.characterId}>
      <RunResultScreen
        result={screen.result}
        snapshot={screen.snapshot}
        onReturnToMenu={() => setScreen({ kind: 'main-menu', hasCurrentRun: false })}
      />
      </CardArtHeroProvider>
    )
  } else if (import.meta.env.DEV && screen.kind === 'dev-home') {
    // DEV ガード: import.meta.env.DEV が false なら本番 build で dev branch は DCE される。
    content = (
      <DevHomeScreen
        onOpenCards={() => setScreen({ kind: 'dev-cards' })}
        onOpenRelics={() => setScreen({ kind: 'dev-relics' })}
        onClose={() => setScreen({ kind: 'main-menu' })}
      />
    )
  } else if (import.meta.env.DEV && screen.kind === 'dev-cards') {
    content = <DevCardsScreen onBack={() => setScreen({ kind: 'dev-home' })} />
  } else if (import.meta.env.DEV && screen.kind === 'dev-relics') {
    content = <DevRelicsScreen onBack={() => setScreen({ kind: 'dev-home' })} />
  } else if (import.meta.env.DEV && screen.kind === 'dev-content') {
    content = (
      <ContentWorkbenchScreen
        initialKind={screen.initialKind}
        onClose={() => window.location.assign(window.location.pathname)}
      />
    )
  } else if (import.meta.env.DEV && screen.kind === 'dev-scenes') {
    content = (
      <SceneLabScreen
        onBack={() => window.location.assign(window.location.pathname)}
      />
    )
  } else if (import.meta.env.DEV && screen.kind === 'dev-dialogue') {
    content = (
      <DialogueLabScreen
        onBack={() => window.location.assign(window.location.pathname)}
      />
    )
  } else if (import.meta.env.DEV && screen.kind === 'dev-audio') {
    content = (
      <AudioLabScreen
        onBack={() => window.location.assign(window.location.pathname)}
      />
    )
  } else {
    content = (
      <SettingsScreen
        onBack={() => setScreen({ kind: 'main-menu' })}
        // 開発用のビルドの時だけ、設定画面の隠し操作で開発画面（コンテンツの作業台）を開ける。
        onOpenDev={import.meta.env.DEV ? () => setScreen({ kind: 'dev-content' }) : undefined}
      />
    )
  }

  return (
    <RoomProvider accountId={accountId} active={inRoom} onClosed={handleRoomClosed}>
      <ScreenTransition transitionKey={screen.kind}>
        {content}
      </ScreenTransition>
    </RoomProvider>
  )
}
