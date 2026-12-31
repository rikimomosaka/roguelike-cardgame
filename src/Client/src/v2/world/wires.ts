// src/Client/src/v2/world/wires.ts
// 「帳の塔」の画面の手前を渡る電線（虚飾の廃都。2027-01-01〜）。
// 電線は背景の絵に描き込んであるが、画面の所だけは、乱れた映像と広告（vision.ts）に塗り替えられ、途切れて見えていた。
// そこで、絵を描く道具と同じ式で電線のドットを求め、そのドットだけは、画面を塗らずに、絵の電線をそのまま見せる。
// 別の絵や要素は重ねない。絵の座標のままなので、画面の形や拡大率が変わってもずれず、二重の線にもならない。
type Dot = readonly [x: number, y: number]
type Box = readonly [left: number, top: number, width: number, height: number]

/** 電線 1 本（両端と、たるみ）。bulbs = 電球がつるしてある。tools/art-pipeline/lib/neon-city.mjs の wire() に渡す値と同じ（wires.test.ts が確かめる）。 */
export type Wire = { from: Dot; to: Dot; sag: number; bulbs?: boolean }
export type WireDot = { x: number; y: number; bulb: boolean }

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** 電線と電球の通るドット。道具の wire() と、丸め方まで同じ（60 本の短い線をつなぎ、電球は線の下に 2 ドット）。 */
export function wireDots({ from: [x0, y0], to: [x1, y1], sag, bulbs = false }: Wire): WireDot[] {
  const dots = new Map<string, WireDot>()
  // 同じドットは、後から描いた物が残る。
  const put = (atX: number, atY: number, bulb: boolean) => {
    const [x, y] = [Math.round(atX), Math.round(atY)]
    dots.set(`${x},${y}`, { x, y, bulb })
  }
  const along = (i: number): Dot => [mix(x0, x1, i / 60), mix(y0, y1, i / 60) + Math.sin(Math.PI * (i / 60)) * sag]
  for (let i = 0; i <= 60; i++) {
    const [x, y] = along(i)
    if (i > 0) {
      const [px, py] = along(i - 1)
      const steps = Math.max(1, Math.abs(Math.round(x) - Math.round(px)), Math.abs(Math.round(y) - Math.round(py)))
      for (let k = 0; k <= steps; k++) put(mix(px, x, k / steps), mix(py, y, k / steps), false)
    }
    if (bulbs && i % 4 === 2) for (const drop of [1, 2]) put(x, y + drop, true)
  }
  return [...dots.values()]
}

/** 電線のうち、画面の手前を渡っているドット。 */
export const wiresOver = (wires: readonly Wire[], [left, top, width, height]: Box): WireDot[] =>
  wires.flatMap(wire => wireDots(wire)).filter(({ x, y }) => x >= left && x < left + width && y >= top && y < top + height)
