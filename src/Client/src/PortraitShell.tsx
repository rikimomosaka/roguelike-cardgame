import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { computeShellFrame, shellInnerBox, type ShellInsets } from './portraitShellLayout'

const SHELL_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  overflow: 'hidden',
  background: '#000',
  boxSizing: 'border-box',
  // 切り欠き・ホームの線の分（index.html の viewport-fit=cover で 0 ではなくなる）。ここで読んで、ゲームの枠をその内側に置く。
  padding: 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)',
}

const NO_INSETS: ShellInsets = { top: 0, right: 0, bottom: 0, left: 0 }

const px = (value: string): number => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

/** 外枠の内側の余白（= env(safe-area-inset-*)）を、画面の px で読む。 */
function readInsets(shell: HTMLElement | null): ShellInsets {
  if (!shell) return NO_INSETS
  const style = getComputedStyle(shell)
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) }
}

function readFrame(forceRotate: boolean, shell: HTMLElement | null) {
  const box = shellInnerBox(window.innerWidth, window.innerHeight, readInsets(shell))
  return { ...computeShellFrame(box.width, box.height, forceRotate), left: box.left, top: box.top }
}

/**
 * タッチ端末用の外枠。ゲーム本体を同じ URL の iframe で出し、スマホを縦に持っている間だけ 90 度回す
 * （仕組みと理由は portraitShellLayout.ts）。切り欠き・ホームの線の分は空けて、その内側に置く。
 */
export function PortraitShell({ forceRotate = false }: { forceRotate?: boolean }) {
  const shell = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState(() => readFrame(forceRotate, null))
  // 枠の中のページは、この外枠と同じ URL（iframe の中では外枠を作らずゲームをそのまま出す）。
  const [src] = useState(() => window.location.href)

  useEffect(() => {
    const update = () => setFrame(readFrame(forceRotate, shell.current))
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [forceRotate])

  return (
    <div ref={shell} style={SHELL_STYLE} data-testid="portrait-shell" data-rotated={frame.rotated ? '1' : '0'}>
      <iframe
        title="ゲーム画面"
        src={src}
        allow="autoplay; fullscreen"
        style={{
          position: 'absolute',
          top: frame.top,
          left: frame.left,
          width: `${frame.width}px`,
          height: `${frame.height}px`,
          border: 0,
          transformOrigin: '0 0',
          transform: frame.transform,
        }}
      />
    </div>
  )
}
