// src/Client/src/v2/boot.tsx
// 新しい画面（v2「ドットファンタジー」）の起動処理。main.tsx が「v2」と決めた時だけ読み込まれる（v1 の全体 CSS は読み込まない）。
// 中身（API・アカウント・設定・音量の保存）は v1 と同じ物を使い、見た目・動き・音だけを入れ替える。
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/fonts.css'
import '../styles/tokens.css'
import './styles/pixel.css'
import './styles/compact.css'
import { AccountProvider } from '../context/AccountContext'
import { TooltipHost } from '../components/Tooltip'
import { AudioProvider } from '../audio'
import { PresentationProvider } from '../presentation'
import { computeStageLayout, setStageLayout, setViewportInsets, viewportBox } from '../stage'
import { CrashBoundary } from '../CrashBoundary'
import { PixelAudioEngine } from './audio/pixelAudio'
import { voiceWith } from './audio/voice'
import { holdWindowsForFont } from './ui/fontGate'
import { installPixelKit } from './ui/pixelKit'
import { RotateGuard } from './ui/RotateGuard'
import { readInsets, usesRotateGuard } from './ui/landscape'
import { isCompact } from './ui/useStageSize'
import { WorldCanvas } from './world/WorldCanvas'
import { V2App } from './V2App'

document.addEventListener('contextmenu', (e) => {
  e.preventDefault()
})

// 舞台（1280×720 を基準に、窓に合わせて伸ばす）。決め方は v1 と同じ stage.ts。
// スマホは、本体を横に倒したブラウザーの窓にそのまま出す（2026-12-29〜。前は、縦持ちの間だけ、枠に入れて 90 度回していた）。
// 切り欠き・ホームの線の分（env(safe-area-inset-*)。#root の内側の余白に入れてある）は、舞台を置ける大きさから引く。
function layoutStage() {
  const root = document.documentElement.style
  setViewportInsets(readInsets(document.getElementById('root')))
  const box = viewportBox()
  const layout = computeStageLayout(box.width, box.height)
  setStageLayout(layout)
  root.setProperty('--stage-width', `${layout.width}px`)
  root.setProperty('--stage-height', `${layout.height}px`)
  root.setProperty('--stage-aspect', `${layout.width} / ${layout.height}`)
  root.setProperty('--app-scale', String(layout.scale))
  // 小さく縮んで出ている時は、字と押す所を大きくする（styles/compact.css と battle.css の html[data-compact]）。
  document.documentElement.toggleAttribute('data-compact', isCompact(layout.scale))
}
layoutStage()
window.addEventListener('resize', layoutStage)
// 本体の向きを変えた直後は、窓の大きさがまだ前のままの端末がある。少し待って、もう一度みんなに測り直してもらう。
window.addEventListener('orientationchange', () => { window.setTimeout(() => window.dispatchEvent(new Event('resize')), 300) })

// 窓・ボタン・数字のドット絵を打って、CSS 変数にする（画面を出す前に 1 度だけ）。
installPixelKit()
holdWindowsForFont()

// eslint-disable-next-line react-refresh/only-export-components
function KvStage({ children }: { children: ReactNode }) {
  return <div className="kv-stage"><WorldCanvas />{children}</div>
}

// スマホを縦に持っている間は、横向きにするよう促す幕で画面を塞ぐ（ui/RotateGuard.tsx）。塞ぐ端末かどうかは、開いた時に 1 度決める。
const guarded = usesRotateGuard({
  embedded: window.self !== window.top,
  coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  maxTouchPoints: navigator.maxTouchPoints ?? 0,
  search: window.location.search,
})

const engine = new PixelAudioEngine()
// 録った声（チュートリアルの台詞）も、同じエンジンで鳴らす（音のスイッチと音量が、そのまま効く）。
voiceWith(engine)

// いちばん外側の CrashBoundary は、画面が落ちた時の受け皿（「もう一度読み込む」と版の印を出す）。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
      <AccountProvider>
        <AudioProvider engine={engine}>
          <PresentationProvider>
            <TooltipHost>
              <KvStage>
                <V2App />
              </KvStage>
            </TooltipHost>
          </PresentationProvider>
        </AudioProvider>
      </AccountProvider>
      {guarded && <RotateGuard />}
    </CrashBoundary>
  </StrictMode>,
)
