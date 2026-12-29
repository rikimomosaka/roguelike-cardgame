// src/Client/src/v2/fx/marks.ts
// 演出で舞う小さな印（回復の ＋・強化の ▲・主人公ごとの印など）の形。
import { sift, type Field } from './plot'

export const MARKS = {
  plus: ['.#.', '###', '.#.'],
  up: ['..#..', '.###.', '##.##', '#...#'],
  down: ['#...#', '##.##', '.###.', '..#..'],
  mote: ['##', '##'],
  twinkle: ['..#..', '..#..', '##.##', '..#..', '..#..'],
  drop: ['.#.', '.#.', '###', '###', '.#.'],
  bubble: ['.##.', '#..#', '#..#', '.##.'],
  // 鎖の輪（正面と、横から見た所）。
  link: ['.#####.', '##...##', '##...##', '.#####.'],
  bar: ['#####', '#####'],
  // 主人公ごとの印（ui/heroThemes.ts）。
  flame: ['..#..', '.##..', '.###.', '##.##', '.###.'],
  swirl: ['.###.', '#...#', '#.#.#', '#.##.', '.#...'],
  crescent: ['.###.', '..##.', '...##', '..##.', '.###.'],
  heart: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  feather: ['...##', '..###', '.###.', '.##..', '#....'],
  rock: ['.##.', '####', '####', '.###'],
  cross: ['..#..', '..#..', '#####', '..#..', '..#..'],
  bat: ['#...#', '##.##', '#####', '.#.#.'],
  note: ['..###', '..#.#', '..#..', '###..', '###..'],
  lily: ['..#..', '#.#.#', '#####', '.###.', '..#..'],
  leaf: ['..###', '.####', '####.', '###..', '#....'],
  diamond: ['..#..', '.###.', '#####', '.###.', '..#..'],
} as const satisfies Record<string, readonly string[]>
export type Mark = keyof typeof MARKS

/** 印を 1 つ打つ（x・y は真ん中。size = 印の 1 マスを何ドットで打つか）。 */
export function plotMark(field: Field, mark: Mark, x: number, y: number, size: number, color: number, keep = 1) {
  const rows = MARKS[mark]
  const left = Math.round(x - (rows[0].length * size) / 2)
  const top = Math.round(y - (rows.length * size) / 2)
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i < rows[j].length; i++) {
      if (rows[j][i] !== '#') continue
      for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) sift(field, left + i * size + a, top + j * size + b, color, keep)
    }
  }
}
