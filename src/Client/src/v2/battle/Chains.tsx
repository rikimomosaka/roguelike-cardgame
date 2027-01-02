// src/Client/src/v2/battle/Chains.tsx
// 絡んだ鎖と錠前 1 組。封印された戦技・奥義のボタン（skill）と、束縛・沈黙で使えない手札の絵の所（card）に重ねる。
// 見た目だけで、押す・読む・つかむ操作は下へ通す（battle.css の .kv-chains）。使えない理由は、ボタンと札の説明が言う。
import { CHAIN_PLAN, chainPaths, type ChainShape } from './chainLook'

const PATHS = { skill: chainPaths('skill'), card: chainPaths('card') } satisfies Record<ChainShape, unknown>

export function Chains({ shape }: { shape: ChainShape }) {
  const { width, height } = CHAIN_PLAN[shape]
  return (
    <svg className="kv-chains" data-shape={shape} viewBox={`0 0 ${width} ${height}`} width={width * 2} height={height * 2} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {PATHS[shape].map(({ color, d }) => <path key={color} fill={color} d={d} />)}
    </svg>
  )
}
