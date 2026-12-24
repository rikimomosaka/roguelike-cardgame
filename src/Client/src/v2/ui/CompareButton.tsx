// src/Client/src/v2/ui/CompareButton.tsx
// 指で読んでいる札に付く、強化した時の姿と見比べるボタン。押しても、札を使う・選ぶ操作にはならない。
// マウスでは、右ボタンを押している間に見られるので出さない。

export type Compare = { on: boolean; onToggle: () => void }

export function CompareButton({ on, onToggle, upgraded }: Compare & { /** 札は、もう強化してある。 */ upgraded?: boolean }) {
  return (
    // 押しても、札からフォーカスを取らない（札は、フォーカスを失うと寝る）。
    <button type="button" className="kv-btn kv-btn--small kv-compare" data-kv-sound="on" aria-pressed={on} onMouseDown={event => event.preventDefault()} onClick={onToggle}>
      {on ? '戻す' : upgraded ? '強化前を見る' : '強化後を見る'}
    </button>
  )
}
