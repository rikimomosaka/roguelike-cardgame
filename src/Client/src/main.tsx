// src/Client/src/main.tsx
import { StrictMode, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './index.css'
// ドット絵の枠（各画面の枠・ボタンの見た目を上書き）。docs/current-art-asset-spec.md §4
import './styles/pixel-frames.css'
import './styles/tokens.css'
import './App.css'
import App from './App.tsx'
import { AccountProvider } from './context/AccountContext'
import { TooltipHost } from './components/Tooltip'
import { AudioProvider } from './audio'
import { PresentationProvider } from './presentation'
import { DialogueProvider } from './dialogue'

const DESIGN_W = 1280
const DESIGN_H = 720

document.addEventListener('contextmenu', (e) => {
  e.preventDefault()
})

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
    && devParam !== null
    && devParam !== 'dialogue'
  useEffect(() => {
    if (isContentWorkbench) {
      document.documentElement.style.setProperty('--app-scale', '1')
      return
    }
    function update() {
      const scale = Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H)
      document.documentElement.style.setProperty('--app-scale', String(scale))
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [isContentWorkbench])
  return <div className={`app-stage${isContentWorkbench ? ' app-stage--workbench' : ''}`}>{children}</div>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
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
  </StrictMode>,
)
