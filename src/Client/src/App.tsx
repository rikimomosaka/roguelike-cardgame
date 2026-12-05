// src/Client/src/App.tsx
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getAccount } from './api/accounts'
import { ApiError, UNAUTHORIZED_EVENT, readAccountToken } from './api/client'
import type { RunResultDto, RunSnapshotDto } from './api/types'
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
  | { kind: 'main-menu'; hasCurrentRun?: boolean }
  | { kind: 'character-pick'; force: boolean }
  | { kind: 'settings' }
  | { kind: 'achievements' }
  | { kind: 'tutorial' }
  | { kind: 'map'; snapshot: RunSnapshotDto }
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

export default function App() {
  const { accountId, logout } = useAccount()
  const { playBgm, playSe, stopBgm } = useAudio()
  const [screen, setScreen] = useState<Screen>({ kind: 'bootstrapping' })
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
    // Defeat can originate from battle, map events, or direct HP loss. Owning
    // the game-over stinger here guarantees every route plays it exactly once.
    if (screen.kind === 'run-result' && screen.result.outcome === 'GameOver') {
      const resultKey = `${screen.result.runId}:${screen.result.endedAtUtc}`
      if (playedRunResultSoundRef.current !== resultKey) {
        playedRunResultSoundRef.current = resultKey
        void playSe(selectSe('gameOver', resultKey))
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
      void playSe(selectSe('uiClick', `${control.textContent ?? control.getAttribute('aria-label') ?? ''}`))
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
  }, [accountId, logout])

  // 遊んでいる途中でトークンが無効になったら（パスワードの再設定など）、ログイン画面へ戻す。
  useEffect(() => {
    const onUnauthorized = () => {
      logout()
      setScreen({ kind: 'login' })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [logout])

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
        onOpenSettings={() => setScreen({ kind: 'settings' })}
        onLogout={() => { logout(); setScreen({ kind: 'login' }) }}
        onStartRun={(snap) => setScreen({ kind: 'map', snapshot: snap })}
        onPickCharacter={(force) => setScreen({ kind: 'character-pick', force })}
        onAchievements={() => setScreen({ kind: 'achievements' })}
        onTutorial={() => setScreen({ kind: 'tutorial' })}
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
        selectionLimit={1}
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
    <ScreenTransition transitionKey={screen.kind}>
      {content}
    </ScreenTransition>
  )
}
