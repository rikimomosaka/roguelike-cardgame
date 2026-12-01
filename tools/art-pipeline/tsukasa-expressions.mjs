#!/usr/bin/env node
// 歌言つかさ（チュートリアル用）の会話立ち絵の表情差分を、基本の絵（200×290 のドット絵）の目と口を描き替えて作る。
//   node tools/art-pipeline/tsukasa-expressions.mjs [--in art/source/standing/tsukasa.png] [--out-dir art/source/standing]
// 目・口の位置は基本の絵に合わせた座標（顔が少し傾いているので右目の線も傾ける）。
// 目・口の色の画素だけを肌色で消し、髪の毛先など他の色はそのまま残す。
import { readPng, writePng } from './png.mjs'

const a = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1]
const IN = a.in ?? 'art/source/standing/tsukasa.png'
const OUT_DIR = a['out-dir'] ?? 'art/source/standing'

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const C = {
  skin: hex('#fbebe9'),
  skinShade: hex('#f5c7c0'),
  lash: hex('#2f1418'),
  lashSoft: hex('#5c3d47'),
  mouth: hex('#f6829c'),
  mouthEdge: hex('#c64e6a'),
  mouthDark: hex('#a65473'),
  blush: hex('#f6829c'),
}
// 目・口として消す色（基本の絵のパレットから）。髪・肌の影の色は含めない。
const EYE_COLORS = ['#2f1418', '#5c3d47', '#611b32', '#741959', '#8e3e6b', '#fbfcfc', '#bcbfc8', '#8b8b93',
  '#715a5d', '#7a7076', '#a3a9b1', '#d7d1dc', '#986f7d', '#b18a98', '#883c53', '#a65473', '#f6829c']
  .map(h => hex(h).join(','))
const MOUTH_COLORS = ['#f6829c', '#c64e6a', '#ce7888', '#a65473', '#ab3c55', '#d7d1dc', '#dab4bb', '#cc9da9', '#f5c7c0']
  .map(h => hex(h).join(','))

// 基本の絵の座標（200×290 キャンバス）。
const LEFT_EYE = { x0: 96, x1: 111, y0: 59, y1: 67 }
const RIGHT_EYE = { x0: 120, x1: 133, y0: 66, y1: 74 }
const MOUTH = { x0: 108, x1: 117, y0: 77, y1: 84 }

function load() { return readPng(IN) }
function set(img, x, y, rgb) {
  const i = (y * img.width + x) * 4
  img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255
}
function erase(img, box, colors, fill = C.skin, rowFrom = box.y0, rowTo = box.y1) {
  for (let y = Math.max(box.y0, rowFrom); y <= Math.min(box.y1, rowTo); y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const i = (y * img.width + x) * 4
      const key = [img.data[i], img.data[i + 1], img.data[i + 2]].join(',')
      if (colors.includes(key)) set(img, x, y, fill)
    }
  }
}
function line(img, pts, rgb) {
  // 点を順に結ぶ（ブレゼンハム）。
  for (let k = 0; k + 1 < pts.length; k++) {
    let [x0, y0] = pts[k]; const [x1, y1] = pts[k + 1]
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
    let err = dx + dy
    for (;;) {
      set(img, x0, y0, rgb)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 >= dy) { err += dy; x0 += sx }
      if (e2 <= dx) { err += dx; y0 += sy }
    }
  }
}
const thick = (img, pts, rgb, under = C.lashSoft) => {
  line(img, pts.map(([x, y]) => [x, y + 1]), under)
  line(img, pts, rgb)
}

// 目を丸ごと消す: 髪の毛先がかかる上の行（topRows）だけ目の色を選んで消し、それより下は肌色で塗りつぶす
// （瞳の薄い色や下まぶたが残ってまだらにならないように）。
function clearEye(img, box, topRows) {
  erase(img, box, EYE_COLORS, C.skin, box.y0, box.y0 + topRows - 1)
  for (let y = box.y0 + topRows; y <= box.y1; y++)
    for (let x = box.x0 + 1; x <= box.x1 - 1; x++) set(img, x, y, C.skin)
}
// 目を閉じた時の頬の赤み（下まぶたの代わり）。
const blush = img => {
  line(img, [[100, 68], [101, 68]], C.blush); line(img, [[104, 68], [105, 68]], C.blush)
  line(img, [[123, 74], [124, 74]], C.blush); line(img, [[127, 74], [128, 74]], C.blush)
}

// ---- 目 ----
const leftClosed = img => {
  clearEye(img, LEFT_EYE, 2)
  thick(img, [[98, 65], [101, 62], [106, 62], [109, 65]], C.lash)
}
const rightClosed = img => {
  clearEye(img, RIGHT_EYE, 1)
  thick(img, [[121, 72], [124, 69], [129, 69], [132, 72]], C.lash)
}
const eyesClosedHappy = img => { leftClosed(img); rightClosed(img); blush(img) }
const rightEyeClosed = img => {
  rightClosed(img)
  line(img, [[123, 74], [124, 74]], C.blush); line(img, [[127, 74], [128, 74]], C.blush)
}
const eyesHalf = img => { // 半目（まぶたを下ろす）
  erase(img, LEFT_EYE, EYE_COLORS, C.skin, 59, 62)
  thick(img, [[97, 63], [110, 63]], C.lash)
  erase(img, RIGHT_EYE, EYE_COLORS, C.skin, 66, 69)
  thick(img, [[121, 69], [132, 70]], C.lash)
}
const eyesAngry = img => { // > <
  clearEye(img, LEFT_EYE, 2)
  thick(img, [[99, 60], [107, 63], [99, 66]], C.lash)
  clearEye(img, RIGHT_EYE, 1)
  thick(img, [[131, 67], [123, 70], [131, 73]], C.lash)
}

// ---- 口 ----
const mouthClosedSmile = img => { // ‿
  erase(img, MOUTH, MOUTH_COLORS)
  line(img, [[109, 79], [111, 81], [114, 81], [116, 79]], C.mouthEdge)
}
const mouthSmallO = img => { // o
  erase(img, MOUTH, MOUTH_COLORS)
  line(img, [[111, 79], [113, 79]], C.mouthEdge)
  line(img, [[110, 80], [110, 82]], C.mouthEdge)
  line(img, [[114, 80], [114, 82]], C.mouthEdge)
  line(img, [[111, 83], [113, 83]], C.mouthEdge)
  for (let y = 80; y <= 82; y++) for (let x = 111; x <= 113; x++) set(img, x, y, C.mouthDark)
}
const mouthFrown = img => { // へ
  erase(img, MOUTH, MOUTH_COLORS)
  line(img, [[109, 82], [112, 79], [113, 79], [116, 82]], C.mouthEdge)
}
const mouthWavy = img => { // 波
  erase(img, MOUTH, MOUTH_COLORS)
  line(img, [[109, 81], [110, 80], [111, 81], [112, 82], [113, 81], [114, 80], [115, 81], [116, 82]], C.mouthEdge)
}

const EXPRESSIONS = {
  normal: () => {},
  smile: img => { eyesClosedHappy(img) },
  gentle: img => { mouthClosedSmile(img) },
  surprise: img => { mouthSmallO(img) },
  trouble: img => { eyesHalf(img); mouthWavy(img) },
  angry: img => { eyesAngry(img); mouthFrown(img) },
  wink: img => { rightEyeClosed(img) },
}

for (const [name, apply] of Object.entries(EXPRESSIONS)) {
  const img = load()
  apply(img)
  const out = `${OUT_DIR}/tsukasa_${name}.png`
  writePng(out, img)
  console.log('wrote', out)
}
