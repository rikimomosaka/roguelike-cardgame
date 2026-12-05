import { useEffect, useState, type CSSProperties } from 'react'
import { computeShellFrame } from './portraitShellLayout'

const SHELL_STYLE: CSSProperties = {
  position: 'fixed',
  inset: 0,
  overflow: 'hidden',
  background: '#000',
}

function readFrame(forceRotate: boolean) {
  return computeShellFrame(window.innerWidth, window.innerHeight, forceRotate)
}

/**
 * タッチ端末用の外枠。ゲーム本体を同じ URL の iframe で出し、スマホを縦に持っている間だけ 90 度回す
 * （仕組みと理由は portraitShellLayout.ts）。
 */
export function PortraitShell({ forceRotate = false }: { forceRotate?: boolean }) {
  const [frame, setFrame] = useState(() => readFrame(forceRotate))
  // 枠の中のページは、この外枠と同じ URL（iframe の中では外枠を作らずゲームをそのまま出す）。
  const [src] = useState(() => window.location.href)

  useEffect(() => {
    const update = () => setFrame(readFrame(forceRotate))
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [forceRotate])

  return (
    <div style={SHELL_STYLE} data-testid="portrait-shell" data-rotated={frame.rotated ? '1' : '0'}>
      <iframe
        title="ゲーム画面"
        src={src}
        allow="autoplay; fullscreen"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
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
