// src/Client/src/v2/run/Scene.tsx
// マスに着いた時の場面（報酬・イベント・休憩・商人・レリック選び）の共通の枠。
// 背景は、その場所の景色そのもの（どこへ行くかは RunScreen が決める）。ここは見出しと、下に置くボタンだけを持つ。
import type { ReactNode } from 'react'

type Kind = 'reward' | 'event' | 'rest' | 'merchant' | 'relic'

type Props = {
  title: string
  kind: Kind
  children: ReactNode
  /** 右下（注意書き・次へ進むボタン）。 */
  foot?: ReactNode
}

export function Scene({ title, kind, children, foot }: Props) {
  return (
    <section className={`kv-scene kv-scene--${kind}`} role="dialog" aria-label={title}>
      <h2 className="kv-ribbon kv-scene__title" data-tone={kind === 'reward' ? 'gold' : undefined}>{title}</h2>
      {children}
      {foot && <footer className="kv-scene__foot">{foot}</footer>}
    </section>
  )
}
