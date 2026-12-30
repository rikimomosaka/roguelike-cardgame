// src/Client/src/bootV1.tsx
// 従来の画面（v1）の起動処理。2026-12-22 に main.tsx から中身をそのまま移した（main.tsx は v1 / v2 の振り分けだけ）。
import { StrictMode, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './index.css'
// ドット絵の枠（各画面の枠・ボタンの見た目を上書き）。docs/current-art-asset-spec.md §4
import './styles/pixel-frames.css'
import './styles/tokens.css'
import './App.css'
import App from './App.tsx'
import './styles/Gilded.css'
import { AccountProvider } from './context/AccountContext'
import { TooltipHost } from './components/Tooltip'
import { AudioProvider } from './audio'
import { PresentationProvider } from './presentation'
import { DialogueProvider } from './dialogue'

import { computeStageLayout, setStageLayout, STAGE_BASE_HEIGHT, STAGE_BASE_WIDTH } from './stage'
import { PortraitShell } from './PortraitShell'
import { shouldUsePortraitShell } from './portraitShellLayout'
import { CrashBoundary } from './CrashBoundary'
import { installCrashReporter, setCrashScreen } from './crashReport'

document.addEventListener('contextmenu', (e) => {
  e.preventDefault()
})

// 画面が落ちた時に、1 行だけサーバーへ知らせる（crashReport.ts）。従来の画面は、細かい画面の名前を教えず「v1」とだけ書く。
installCrashReporter()
setCrashScreen('v1')

// Entry-point-only component; this module is intentionally not a refresh boundary.
// eslint-disable-next-line react-refresh/only-export-components
function AppStage({ children }: { children: ReactNode }) {
  // データ管理画面（?dev=cards など）はブラウザの幅いっぱいに出す。
  // ゲーム画面の確認用（?dev=dialogue）はゲームと同じく 1280×720 の画面を丸ごと拡大縮小する
  // （ウインドウの大きさで配置が変わらないように）。
  const devParam = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('dev')
    : null
  const isContentWorkbench = import.meta.env.DEV
    && (devParam === 'audio' || devParam === 'scenes')
  useEffect(() => {
    const root = document.documentElement.style
    if (isContentWorkbench) {
      root.setProperty('--app-scale', '1')
      setStageLayout({ width: STAGE_BASE_WIDTH, height: STAGE_BASE_HEIGHT, scale: 1 })
      return
    }
    // ウインドウに合わせて舞台を伸ばし、見切れ・黒帯を出さない（2026-12-04〜。stage.ts）。
    function update() {
      const layout = computeStageLayout(window.innerWidth, window.innerHeight)
      setStageLayout(layout)
      root.setProperty('--stage-width', `${layout.width}px`)
      root.setProperty('--stage-height', `${layout.height}px`)
      root.setProperty('--stage-aspect', `${layout.width} / ${layout.height}`)
      root.setProperty('--app-scale', String(layout.scale))
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [isContentWorkbench])
  return <div className={`app-stage${isContentWorkbench ? ' app-stage--workbench' : ''}`}>{children}</div>
}

// タッチ端末では、ゲームを同じ URL の iframe に入れて出す外枠だけを描く。
// スマホを縦に持っている間、その iframe を 90 度回して横向きで遊べるようにするため（portraitShellLayout.ts）。
// iframe の中（embedded）ではこの判定が偽になり、下のゲーム本体がそのまま描かれる。
const usePortraitShell = shouldUsePortraitShell({
  embedded: window.self !== window.top,
  coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  maxTouchPoints: navigator.maxTouchPoints ?? 0,
  search: window.location.search,
})

// いちばん外側の CrashBoundary は、画面が落ちた時の受け皿（「もう一度読み込む」と版の印を出す）。
createRoot(document.getElementById('root')!).render(
  usePortraitShell ? (
    <StrictMode>
      <CrashBoundary>
        <PortraitShell />
      </CrashBoundary>
    </StrictMode>
  ) : (
  <StrictMode>
    <CrashBoundary>
      <AccountProvider>
        <AudioProvider>
          <PresentationProvider>
            <TooltipHost>
              <AppStage>
                {/* 会話ウインドウはゲーム画面（舞台）の中に重ねるので、舞台の内側に置く。 */}
                <DialogueProvider>
                  <App />
                </DialogueProvider>
              </AppStage>
            </TooltipHost>
          </PresentationProvider>
        </AudioProvider>
      </AccountProvider>
    </CrashBoundary>
  </StrictMode>
  ),
)
