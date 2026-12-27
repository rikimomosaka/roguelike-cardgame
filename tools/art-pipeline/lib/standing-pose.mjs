// きれいな立ち絵の「採用した置き方」（2026-12-26 の等身調整。docs/agent-log/2026-12-26-codex-proportions-result.md の L1・T1・S1・C1・A1）。
// standing-hd.mjs（600×870 の正本 PNG）と v2-standing.mjs（表示用の WebP・大写し）が、同じ表を使う。
// 数字は、試作（art/source/_prototypes/2026-12-26-proportions/candidates.mjs）と同じ物。戻す時は art/source/_archive/2026-12-26-proportions/ の手順で、この表の行も戻す。
import { createImage } from '../png.mjs'

const W = 600, H = 870, FOOT = 864

/**
 * 描き直した全身の絵（背景を抜いた原画は art/source/v2/actors/）。原画の上の座標で、頭のてっぺん top を決めてある。
 * height = 頭のてっぺんから靴底までを、600×870 の中で何 px にするか。angle = 全身を回す角度（ラジアン。左右の目の高さをそろえるため）。shift = 縦の微調整。
 */
export const POSED = {
  striker_shion: { src: 'art/source/v2/actors/striker_shion.png', height: 722, angle: 0, shift: -1, top: [515, 234] },
  enhancer_lyra: { src: 'art/source/v2/actors/enhancer_lyra.png', height: 784, angle: -0.014, shift: -0.45, top: [538, 66] },
  tutorial_tsukasa: { src: 'art/source/v2/actors/tutorial_tsukasa.png', height: 754, angle: 0, shift: 0, top: [577, 107] },
}

/** 元の絵はそのままで、いつもの置き方（左右の真ん中・下に 6px）から、足元の真ん中 (300, 864) を動かさずに全体を縮める割合。 */
export const SHRINK = {
  guardian_sylvie: 0.95,
  enhancer_ceres: 0.94,
  tactician_arle: 0.92,
}

/** 縮めた後の 600×870 の座標 → いつもの置き方の座標。 */
export const unshrink = (at, m = 1) => m === 1 ? at : { x: x => at.x(W / 2 + (x - W / 2) / m), y: y => at.y(FOOT + (y - FOOT) / m) }

/** 透明の所に残った薄いごみを落とし、ほぼ不透明の所は不透明にする（試作と同じ）。 */
export function cleanAlpha(image) {
  const data = Buffer.from(image.data)
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 8) data[i] = 0
    else if (data[i] >= 248) data[i] = 255
  }
  return { ...image, data }
}

/** 描き直した絵の置き方: 回してから、頭のてっぺん〜靴底が height になる大きさにして、左右の真ん中・靴底を 864 に置く。 */
export function posedPlacement(image, { height, angle, shift = 0, top }) {
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const turn = (x, y) => [x * cos - y * sin, x * sin + y * cos]
  let left = Infinity, right = -Infinity, foot = -Infinity
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    if (image.data[(y * image.width + x) * 4 + 3] < 128) continue
    const [u, v] = turn(x + 0.5, y + 0.5)
    left = Math.min(left, u); right = Math.max(right, u); foot = Math.max(foot, v + 0.5)
  }
  const scale = height / (foot - turn(...top)[1])
  return { scale, cos, sin, dx: W / 2 - scale * (right + left) / 2, dy: FOOT - scale * foot + shift }
}

/** 置き方どおりに、600×870 の times 倍で描く。回した絵は面積平均が取れないので、1 ドットを 4×4 に分けて平均する。 */
export function renderPosed(image, { scale, cos, sin, dx, dy }, times = 1) {
  const SUB = 4
  const out = createImage(Math.round(W * times), Math.round(H * times))
  for (let py = 0; py < out.height; py++) for (let px = 0; px < out.width; px++) {
    let r = 0, g = 0, b = 0, alpha = 0
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
      const u = ((px + (i + 0.5) / SUB) / times - dx) / scale, v = ((py + (j + 0.5) / SUB) / times - dy) / scale
      const sx = Math.floor(u * cos + v * sin), sy = Math.floor(v * cos - u * sin)
      if (sx < 0 || sy < 0 || sx >= image.width || sy >= image.height) continue
      const at = (sy * image.width + sx) * 4, a = image.data[at + 3] / 255
      r += image.data[at] * a; g += image.data[at + 1] * a; b += image.data[at + 2] * a; alpha += a
    }
    if (alpha <= 0) continue
    const o = (py * out.width + px) * 4
    out.data[o] = Math.round(r / alpha); out.data[o + 1] = Math.round(g / alpha); out.data[o + 2] = Math.round(b / alpha)
    out.data[o + 3] = Math.round(alpha / (SUB * SUB) * 255)
  }
  return out
}
