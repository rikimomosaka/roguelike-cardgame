// src/Client/src/CrashBoundary.tsx
// 画面が落ちた時の受け皿（2026-12-28〜）。画面全体を包み、描いている途中で例外が出たら、真っ白にする代わりに
// 「もう一度読み込む」と版の印を出す。新しい画面（v2/boot.tsx）と従来の画面（bootV1.tsx）の両方が、いちばん外側に 1 つ置く。
// 受け止めた例外は、サーバーへも 1 行だけ知らせる（crashReport.ts。2026-12-30〜）。
//
// 見た目は、この中に直接書く（CSS のファイルを読み込まない）。理由は 2 つ:
// - 2 つの画面の CSS の束を分けたままにする（skinBundles.ts。ここが CSS を持つと、両方の束に同じ規則が入る）。
// - 舞台（拡大縮小する枠）ごと消えた後に出るので、舞台の中の決まり（--stage-vw など）に頼れない。
import { Component, type CSSProperties, type ErrorInfo, type ReactNode } from 'react'
import { BUILD_STAMP, BUILD_STAMP_LABEL } from './buildStamp'
import { reportCrash } from './crashReport'

type Props = { children: ReactNode }
type State = { crashed: boolean; detail: string }

/** 友達が画面の写真を送ってくれた時に、何が起きたかの手がかりになる 1 行（長い文は切る）。 */
function describeCrash(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 160 ? `${line.slice(0, 160)}…` : line
}

const SCREEN: CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 2147483000, boxSizing: 'border-box',
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18,
  padding: 24, overflow: 'auto',
  background: '#0b1022', color: '#e8ecff', font: 'inherit', fontSize: 18, lineHeight: 1.6, textAlign: 'center',
}
const TITLE: CSSProperties = { margin: 0, fontSize: 22, fontWeight: 400 }
const TEXT: CSSProperties = { margin: 0, maxWidth: 560 }
const BUTTON: CSSProperties = {
  minWidth: 240, minHeight: 52, padding: '8px 24px', cursor: 'pointer',
  background: '#27326b', color: '#ffffff', border: '2px solid #c0cbf2', borderRadius: 0, font: 'inherit', fontSize: 20,
}
const SMALL: CSSProperties = { margin: 0, maxWidth: 640, fontSize: 14, color: '#c0cbf2', overflowWrap: 'anywhere' }

export class CrashBoundary extends Component<Props, State> {
  state: State = { crashed: false, detail: '' }

  static getDerivedStateFromError(error: unknown): State {
    return { crashed: true, detail: describeCrash(error) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // 例外そのものは React がコンソールへ出す。ここでは、どの版で・どの部品で落ちたかを足す。
    console.error(`[rcg] 画面が落ちました（版 ${BUILD_STAMP}）`, info.componentStack)
    // サーバーへも 1 行だけ知らせる（起動のプログラムが入れた時だけ。crashReport.ts）。
    reportCrash(error)
  }

  render() {
    if (!this.state.crashed) return this.props.children
    return (
      <div role="alert" className="rcg-crash" style={SCREEN}>
        <h1 style={TITLE}>画面を表示できなくなりました</h1>
        <p style={TEXT}>申し訳ありません。問題が起きたため、画面を出せなくなりました。下のボタンで読み込み直してください。</p>
        <button type="button" className="rcg-crash__reload" style={BUTTON} autoFocus onClick={() => window.location.reload()}>
          もう一度読み込む
        </button>
        <p className="rcg-crash__stamp" style={SMALL}>{BUILD_STAMP_LABEL}</p>
        {this.state.detail && <p className="rcg-crash__detail" style={SMALL}>{this.state.detail}</p>}
      </div>
    )
  }
}
