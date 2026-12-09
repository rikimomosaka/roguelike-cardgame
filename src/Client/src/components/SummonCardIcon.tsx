/**
 * サモンカードの印（カードの中に召喚の星、右上にきらめき）。16×16 のドット絵で、色は文字の色に従う。
 * 報酬の画面で、ふつうのカード報酬と見分けるために使う。
 */
export function SummonCardIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      data-icon="summon-card"
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {/* カード */}
      <rect x="2" y="1" width="10" height="14" fill="currentColor" />
      <rect x="3" y="2" width="8" height="12" fill="#0d0a12" />
      {/* 召喚の星（四方に伸びる光） */}
      <rect x="6" y="3" width="2" height="10" fill="currentColor" />
      <rect x="4" y="7" width="6" height="2" fill="currentColor" />
      <rect x="5" y="6" width="4" height="4" fill="currentColor" />
      <rect x="6" y="7" width="2" height="2" fill="#ffffff" />
      {/* きらめき */}
      <rect x="14" y="0" width="1" height="3" fill="#ffffff" />
      <rect x="13" y="1" width="3" height="1" fill="#ffffff" />
      <rect x="14" y="11" width="1" height="3" fill="currentColor" />
      <rect x="13" y="12" width="3" height="1" fill="currentColor" />
    </svg>
  )
}
