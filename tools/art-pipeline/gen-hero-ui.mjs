#!/usr/bin/env node
// 主人公ごとの戦闘操作UI（エナジー・コンボ・戦技・奥義・READY・頭上の予告の下地）をコードで描いて
// art/source/ui/heroes/<id>/ に書く（2026-12-02）。キャラの配色とモチーフを各テーマにまとめてある。
// default_frame は新キャラの試作や設定が無い時に使う汎用の枠。
//   node tools/art-pipeline/gen-hero-ui.mjs [id] && node tools/art-pipeline/build-assets.mjs ui/heroes
import fs from 'node:fs'
import path from 'node:path'
import { writePng } from './png.mjs'
import {
  Canvas, arrowMask, bladeMask, chamferMask, circleMask, gradient, notchMask, paintShape, polygonMask,
  ribbonMask, roundMask, shieldMask, starPoints,
} from './lib/draw.mjs'

const OUT = 'art/source/ui/heroes'
const SIZE = {
  combo: [56, 28], tactical: [44, 28], ultimate: [44, 28], ready: [76, 32], energy: [32, 32], intent_plate: [48, 16],
}
const PARTS = Object.keys(SIZE)

// ---- 共通の小物 ----

/** 菱形の宝石（5×5）。 */
function gem(cv, cx, cy, { o, light, mid, dark }) {
  cv.sprite(cx - 2, cy - 2, ['..o..', '.oLo.', 'oLMDo', '.oDo.', '..o..'], { o, L: light, M: mid, D: dark })
}

/** 形の中（縁より内側）だけに色を置く。 */
const fillOnly = (cv, info, depthMin) => (x, y, c) => { if (info.depth(x, y) >= depthMin) cv.set(x, y, c) }

/** 横一列の光の筋（右ほど明るい）。 */
function streak(put, y, x0, x1, colors) {
  const n = x1 - x0 + 1
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / Math.max(1, n - 1)
    const idx = Math.min(colors.length - 1, Math.floor(t * colors.length))
    // 暗い方の端は市松で途切れさせる（残光が薄れていく感じ）。
    if (idx === 0 && (x + y) % 2 && t < 0.5 / colors.length) continue
    put(x, y, colors[idx])
  }
}

function save(id, part, cv) {
  const dir = path.join(OUT, id)
  fs.mkdirSync(dir, { recursive: true })
  writePng(path.join(dir, `${part}.png`), cv.img, { palette: true })
  fs.writeFileSync(path.join(dir, `${part}.json`), JSON.stringify({ mode: 'native' }) + '\n')
}

// ---- テーマ ----
// 各テーマ: plate(part) → { mask, rings, fill }、decorate(cv, part, info)（任意）。

/** 汎用（新キャラの試作・設定抜け用）: 茶色の地に真鍮の縁。飾りは角の鋲だけの落ち着いた枠。 */
const GENERIC = {
  glow: '#e8c87a',
  pal: {
    o: '#0a0604', rim: { light: '#e8c87a', mid: '#c9985a', dark: '#5a3a1a' }, inset: '#2a1810',
    gold: { light: '#fff0a8', mid: '#ffd54f', dark: '#b07a20' }, stud: '#ffd54f',
  },
  fill: gradient([[0, '#4a2e18'], [0.1, '#3a2414'], [0.6, '#2a1810'], [0.88, '#1e120b']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, part === 'ultimate' ? p.gold : p.rim, p.inset]
    if (part === 'energy') return { mask: circleMask(16, 16, 14.5), rings: [p.o, p.rim, p.rim, p.inset] }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 2), rings: [p.o, p.rim] }
    if (part === 'ready') return { mask: chamferMask(0, 3, W - 1, H - 4, 4), rings }
    return { mask: chamferMask(0, 3, W - 1, H - 1, 3), rings }
  },
  decorate(cv, part, info) {
    const p = this.pal
    if (part === 'energy' || part === 'intent_plate') return
    // 角の鋲。
    const y0 = info.minY + 2, y1 = info.maxY - 2
    for (const [x, y] of [[3, y0], [cv.w - 4, y0], [3, y1], [cv.w - 4, y1]]) cv.set(x, y, p.stud)
    if (part === 'ultimate') gem(cv, cv.w / 2, 3, { o: p.o, ...p.gold })
  },
}

/** 残光剣士セラ: 紺の地・銀の縁・赤の残光。角は刀で切り落としたように斜め、下に赤い光の筋。 */
const SERA = {
  glow: '#ff6a4a',
  pal: {
    o: '#0b0a14', rim: { light: '#eef0f6', mid: '#a9b0c2', dark: '#5d6478' }, inset: '#0d1020',
    red: { light: '#ff9a78', mid: '#d9533f', dark: '#7a2420' }, glowC: '#ffd9c2',
  },
  fill: gradient([[0, '#3a4470'], [0.1, '#262d4a'], [0.55, '#1c2238'], [0.86, '#141829']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, part === 'ultimate' ? p.red : p.rim, p.inset]
    if (part === 'energy') {
      // 右下に赤い残光が差す銀の輪。
      const arc = (x, y) => { const a = Math.atan2(y + 0.5 - 16, x + 0.5 - 16); return a > -0.2 && a < 1.9 }
      const rim = (x, y, side) => (arc(x, y) ? p.red : p.rim)[side]
      return { mask: circleMask(16, 16, 12.5), rings: [p.o, rim, rim, p.inset] }
    }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 3), rings: [p.o, p.rim] }
    if (part === 'ready') return { mask: bladeMask(0, 3, W - 1, H - 4, 10), rings }
    return { mask: chamferMask(0, 3, W - 1, H - 1, 5), rings }
  },
  decorate(cv, part, info) {
    const p = this.pal
    const put = fillOnly(cv, info, 4)
    if (part === 'intent_plate') { cv.set(3, 3, p.red.mid); cv.set(cv.w - 4, cv.h - 4, p.red.mid); return }
    if (part === 'energy') {
      // 東西南北の刃先。
      const blade = new Canvas(cv.w, cv.h)
      // 上向きの刃先（先端 2 ドット → 根元 4 ドット）を作り、90 度ずつ回して置く。
      const tip = [[15, 0], [16, 0], [15, 1], [16, 1], [14, 2], [15, 2], [16, 2], [17, 2], [14, 3], [15, 3], [16, 3], [17, 3]]
      const rot = [(x, y) => [x, y], (x, y) => [31 - y, x], (x, y) => [x, 31 - y], (x, y) => [y, x]]
      for (const r of rot) for (const [x, y] of tip) { const [rx, ry] = r(x, y); blade.set(rx, ry, x <= 15 ? p.rim.light : p.rim.mid) }
      cv.overlay(blade, p.o)
      return
    }
    // 下側の残光の筋（右ほど明るい）。
    const y = info.maxY - 3
    const reach = part === 'ready' ? [12, cv.w - 13] : [6, cv.w - 7]
    streak(put, y, reach[0], reach[1], [p.red.dark, p.red.mid, p.red.light, p.glowC])
    if (part === 'combo') {
      // 鍔（つば）の飾りと赤い宝石。
      const guard = new Canvas(cv.w, cv.h)
      const cx = cv.w / 2
      for (let x = cx - 8; x < cx + 8; x++) { guard.set(x, 2, p.rim.light); guard.set(x, 3, p.rim.dark) }
      cv.overlay(guard, p.o)
      gem(cv, cx, 2, { o: p.o, ...p.red })
    }
    if (part === 'tactical') {
      // 右上を走る一閃。
      const slash = new Canvas(cv.w, cv.h)
      slash.line(cv.w - 14, 1, cv.w - 3, 12, p.red.light)
      slash.line(cv.w - 13, 1, cv.w - 3, 11, p.glowC)
      cv.overlay(slash, p.o)
    }
    if (part === 'ultimate') {
      // 交差した二本の刀。
      const swords = new Canvas(cv.w, cv.h)
      const cx = cv.w / 2
      swords.line(cx - 6, 0, cx + 3, 9, p.rim.light)
      swords.line(cx + 5, 0, cx - 4, 9, p.rim.light)
      for (const [x, y] of [[cx - 5, 8], [cx + 4, 8]]) { swords.set(x, y, p.red.mid); swords.set(x - 1, y + 1, p.red.dark); swords.set(x + 1, y - 1, p.red.dark) }
      cv.overlay(swords, p.o)
    }
    if (part === 'ready') {
      // 刃の両端寄りに銀の鋲。
      for (const x of [11, cv.w - 12]) gem(cv, x, 15, { o: p.o, ...p.rim })
    }
  },
}

/** 転相拳士シオン: 左が静（青）、右が動（赤）。両端にバンテージ、上に陰陽の印。 */
const SHION = {
  glow: '#6aa8ff',
  pal: {
    o: '#0c0b10', blue: { light: '#a8d4ff', mid: '#3f82d8', dark: '#1f3f80' }, red: { light: '#ffa08e', mid: '#d8473b', dark: '#7a1f1c' },
    inset: '#101018', wrap: '#eef0f4', wrapD: '#aeb3c2', gold: { light: '#fff0b0', mid: '#ffd36b', dark: '#a8781e' },
  },
  fill: gradient([[0, '#3e4054'], [0.1, '#2c2e3e'], [0.6, '#212331'], [0.88, '#18181f']]),
  split(cx) {
    const p = this.pal
    return (x, y, side) => (x + 0.5 < cx ? p.blue : p.red)[side]
  },
  plate(part, W, H) {
    const p = this.pal
    if (part === 'energy') {
      // 陰陽の輪: S 字で青と赤に分かれる。
      const s = (x, y) => x + 0.5 < 16 + Math.sin(((y + 0.5 - 16) / 14) * Math.PI) * 4
      const rim = (x, y, side) => (s(x, y) ? p.blue : p.red)[side]
      return { mask: circleMask(16, 16, 14.5), rings: [p.o, rim, rim, rim, p.inset] }
    }
    if (part === 'intent_plate') return { mask: roundMask(0, 0, W - 1, H - 1, 3), rings: [p.o, this.split(W / 2)] }
    const rings = [p.o, this.split(W / 2), part === 'ultimate' ? p.gold : p.inset]
    if (part === 'ready') return { mask: roundMask(0, 3, W - 1, H - 4, 7), rings }
    return { mask: roundMask(0, 3, W - 1, H - 1, 5), rings }
  },
  taijitu(cv, cx, cy, r) {
    const p = this.pal
    const t = new Canvas(cv.w, cv.h)
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy
      if (dx * dx + dy * dy > r * r) continue
      const blue = dx < Math.sin((dy / r) * Math.PI) * (r * 0.5)
      t.set(x, y, blue ? p.blue.mid : p.red.mid)
    }
    t.set(Math.floor(cx) - 1 + (r > 4 ? 0 : 0), Math.floor(cy - r / 2), p.red.light)
    t.set(Math.floor(cx), Math.floor(cy + r / 2), p.blue.light)
    cv.overlay(t, p.o)
  },
  decorate(cv, part, info) {
    const p = this.pal
    if (part === 'energy') {
      // 陰陽の目（青の中に赤、赤の中に青）。
      cv.rect(15, 6, 16, 7, p.red.light)
      cv.rect(15, 24, 16, 25, p.blue.light)
      return
    }
    if (part === 'intent_plate') return
    // 両端のバンテージ（縁に巻いた白い布）。
    // 端から 4〜8 ドット目を上から下まで巻く。布の重なりは斜めの影の線で見せる。
    const band = part === 'ready' ? [5, 10] : [4, 8]
    for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
      const d = info.depth(x, y)
      if (d < 2) continue
      const lx = x <= cv.w / 2 ? x : cv.w - 1 - x
      if (lx < band[0] || lx > band[1]) continue
      const edge = lx === band[0] || lx === band[1]
      const fold = (lx + y) % 3 === 0
      cv.set(x, y, edge ? p.wrapD : fold ? '#c4c8d4' : p.wrap)
    }
    // 布の外側の縁取り。
    for (let y = 0; y < cv.h; y++) for (const lx of [band[0] - 1, band[1] + 1]) {
      for (const x of [lx, cv.w - 1 - lx]) if (info.depth(x, y) >= 2) cv.set(x, y, p.o)
    }
    if (part === 'combo') this.taijitu(cv, cv.w / 2, 4, 3.5)
    if (part === 'ultimate') this.taijitu(cv, cv.w / 2, 4.5, 4.5)
    if (part === 'tactical') {
      // 転身: 上に向かい合う二つの矢印（反転）。
      const a = new Canvas(cv.w, cv.h)
      const cx = cv.w / 2
      a.sprite(cx - 6, 0, ['.b....', 'bbbbb.', '.b....'], { b: p.blue.light })
      a.sprite(cx, 3, ['....r.', '.rrrrr', '....r.'], { r: p.red.light })
      cv.overlay(a, p.o)
    }
  },
}

/** 鉄衛騎士ミレイユ: 鋼の縁に金の縁取り、王家の青。四隅の鋲、盾と翼の紋章。 */
const MIREILLE = {
  glow: '#5fc8ff',
  pal: {
    o: '#0d0f14', steel: { light: '#f4f6fa', mid: '#b9c1cf', dark: '#646d80' }, steel2: { light: '#b9c1cf', mid: '#808a9e', dark: '#454c5e' },
    gold: { light: '#ffe08a', mid: '#d6a840', dark: '#8a6420' }, rivet: '#f4f6fa', rivetD: '#3e4556',
    wing: '#f6f8fc', wingD: '#b8c2d4', blue: { light: '#9edcff', mid: '#3f8ee0', dark: '#1c4a96' },
  },
  fill: gradient([[0, '#4f74b8'], [0.1, '#30528f'], [0.55, '#25427a'], [0.86, '#1b305a']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.steel, p.steel2, p.gold]
    if (part === 'energy') return { mask: shieldMask(3, 1, 28, 30, 0.42), rings }
    if (part === 'intent_plate') return { mask: chamferMask(0, 0, W - 1, H - 1, 2), rings: [p.o, p.steel, p.gold] }
    if (part === 'ready') return { mask: chamferMask(0, 3, W - 1, H - 4, 3), rings }
    return { mask: chamferMask(0, 3, W - 1, H - 1, 3), rings }
  },
  rivets(cv, pts) {
    for (const [x, y] of pts) { cv.set(x, y, this.pal.rivet); cv.set(x + 1, y + 1, this.pal.rivetD) }
  },
  decorate(cv, part, info) {
    const p = this.pal
    if (part === 'intent_plate') return
    if (part === 'energy') {
      this.rivets(cv, [[6, 4], [24, 4]])
      return
    }
    const y0 = info.minY + 1, y1 = info.maxY - 2
    this.rivets(cv, [[3, y0], [cv.w - 5, y0], [3, y1], [cv.w - 5, y1]])
    if (part === 'ready') this.rivets(cv, [[1, 15], [cv.w - 3, 15]])
    const cx = cv.w / 2
    if (part === 'combo') gem(cv, cx, 3, { o: p.o, ...p.blue })
    if (part === 'tactical') {
      // 守護配置: 小さな盾の紋章。
      const s = new Canvas(cv.w, cv.h)
      s.sprite(cx - 3, 0, ['ssssss', 'sbbbbs', 'sbwbbs', 'sbbbbs', '.sbbs.', '..ss..'], { s: p.steel.light, b: p.blue.mid, w: p.wing })
      cv.overlay(s, p.o)
    }
    if (part === 'ultimate') {
      // 鉄壁反攻: 宝石を挟む白い翼。
      const w = new Canvas(cv.w, cv.h)
      const wing = ['wwww...', '.Wwwww.', '..wwwww', '...WwwW', '....WW.']
      w.sprite(cx - 10, 0, wing, { w: p.wing, W: p.wingD })
      w.sprite(cx + 3, 0, wing, { w: p.wing, W: p.wingD }, { flip: true })
      cv.overlay(w, p.o)
      gem(cv, cx, 3, { o: p.o, ...p.gold })
    }
  },
}

/** 方眼の線は地の色より一段だけ暗くする（地の色 → 線の色）。 */
const YUNO_GRID = { '#3f7348': '#356440', '#2d5735': '#284d2f', '#23462b': '#1f3e26', '#193421': '#152d1c' }

/** 作戦参謀ユノ: 深緑の地図に革と真鍮。角は四角く欠き、うっすら方眼。羅針盤・照準・鎖の印。 */
const YUNO = {
  glow: '#a6e060',
  pal: {
    o: '#0b120c', brass: { light: '#f6e09a', mid: '#caa44c', dark: '#7a5a22' }, leather: { light: '#9a6c48', mid: '#6a4429', dark: '#3e2716' },
    grid: '#1e3b25', red: '#d0483a', feather: '#f0ece0', featherD: '#b8ae96', poison: { light: '#d8ff9a', mid: '#8ee05a', dark: '#3e8a2a' },
  },
  fill: gradient([[0, '#3f7348'], [0.1, '#2d5735'], [0.6, '#23462b'], [0.88, '#193421']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.leather, p.brass]
    if (part === 'energy') return { mask: circleMask(16, 16, 11.5), rings: [p.o, p.brass, p.leather, p.brass] }
    if (part === 'intent_plate') return { mask: notchMask(0, 0, W - 1, H - 1, 2), rings: [p.o, p.brass] }
    if (part === 'ready') return { mask: arrowMask(0, 4, W - 1, H - 5, 11, 6), rings }
    return { mask: notchMask(0, 3, W - 1, H - 1, 3), rings }
  },
  decorate(cv, part, info) {
    const p = this.pal
    if (part === 'intent_plate') return
    if (part === 'energy') {
      // 羅針盤の針（北は赤）と斜めの目盛り。
      const n = new Canvas(cv.w, cv.h)
      n.sprite(14, 0, ['.r.', '.r.', 'rRr', 'rRr'], { r: p.red, R: '#ff8a70' })
      n.sprite(14, 28, ['bBb', 'bBb', '.b.', '.b.'], { b: p.brass.mid, B: p.brass.light })
      n.sprite(0, 14, ['..bb', 'bBBb', '..bb'], { b: p.brass.mid, B: p.brass.light })
      n.sprite(28, 14, ['bb..', 'bBBb', 'bb..'], { b: p.brass.mid, B: p.brass.light })
      cv.overlay(n, p.o)
      for (const [x, y] of [[8, 8], [23, 8], [8, 23], [23, 23]]) cv.set(x, y, p.brass.light)
      return
    }
    // うっすら方眼。
    const put = fillOnly(cv, info, 4)
    for (let y = info.minY + 4; y <= info.maxY - 4; y++) for (let x = 4; x < cv.w - 4; x++) {
      if (((x - 2) % 7 === 0 || (y - info.minY - 2) % 7 === 0) && info.depth(x, y) >= 4) put(x, y, YUNO_GRID[this.fill(x, y, (y - info.minY) / (info.maxY - info.minY))] ?? p.grid)
    }
    if (part !== 'ready') {
      // 内側の角の L 字金具。
      const y0 = info.minY + 3, y1 = info.maxY - 3, x0 = 3, x1 = cv.w - 4
      for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
        cv.set(x, y, p.brass.light); cv.set(x + dx, y, p.brass.mid); cv.set(x, y + dy, p.brass.mid)
      }
    }
    const cx = cv.w / 2
    if (part === 'combo') {
      const s = new Canvas(cv.w, cv.h)
      s.sprite(cx - 4, 0, ['....b....', '...bBb...', 'bbbBrBbbb', '...bBb...', '....b....'], { b: p.brass.mid, B: p.brass.light, r: p.red })
      cv.overlay(s, p.o)
    }
    if (part === 'tactical') {
      // 継戦指揮: 照準の目盛り（各辺の中央）。
      const t = new Canvas(cv.w, cv.h)
      t.rect(cx - 1, 0, cx, 4, p.brass.light)
      t.rect(cx - 1, cv.h - 3, cx, cv.h - 1, p.brass.light)
      cv.overlay(t, p.o)
    }
    if (part === 'ultimate') {
      // 連環毒計: 二つ連なる鎖と毒の雫。
      const c = new Canvas(cv.w, cv.h)
      c.sprite(cx - 7, 0, ['.bbb...bbb.', 'b...b.b...b', 'b...bBb...b', '.bbb...bbb.'], { b: p.brass.light, B: p.brass.mid })
      cv.overlay(c, p.o)
      gem(cv, cx - 1, 4, { o: p.o, ...p.poison })
    }
    if (part === 'ready') {
      // 矢羽（左端）。
      for (let y = info.minY + 3; y <= info.maxY - 3; y++) for (let x = 7; x <= 14; x++) {
        if (info.depth(x, y) < 4) continue
        if ((x + y) % 3 === 0) cv.set(x, y, (y < 16 ? p.feather : p.featherD))
      }
    }
  },
}

/** 調律師リラ: 紫の地に金とラベンダーの縁。うっすら五線、音符と竪琴の飾り。 */
const LYRA = {
  glow: '#c99cff',
  pal: {
    o: '#120c18', gold: { light: '#fff0b0', mid: '#d9b25a', dark: '#8a6526' }, lav: { light: '#e2d2ff', mid: '#a98ae0', dark: '#6a4aa8' },
    staff: '#3f2d68', note: '#f4ecff', gem: { light: '#ffd0f4', mid: '#d46cff', dark: '#7a2aa8' },
  },
  fill: gradient([[0, '#5e4292'], [0.1, '#463272'], [0.58, '#37275c'], [0.88, '#291c45']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.gold, p.lav]
    if (part === 'energy') return { mask: circleMask(16, 17, 13.5), rings: [p.o, p.gold, p.gold, p.lav] }
    if (part === 'intent_plate') return { mask: roundMask(0, 0, W - 1, H - 1, 3), rings: [p.o, p.gold] }
    if (part === 'ready') return { mask: roundMask(0, 3, W - 1, H - 4, 6), rings }
    return { mask: roundMask(0, 3, W - 1, H - 1, 4), rings }
  },
  note(cv, x, y) {
    const n = new Canvas(cv.w, cv.h)
    n.sprite(x, y, ['..nn.', '..n.n', '..n..', 'nnn..', 'nnn..'], { n: this.pal.note })
    cv.overlay(n, this.pal.o)
  },
  decorate(cv, part, info) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'intent_plate') return
    if (part === 'energy') {
      // 上に竪琴の頭飾り。
      const l = new Canvas(cv.w, cv.h)
      l.sprite(cx - 3, 0, ['g.....g', '.g...g.', '..ggg..'], { g: p.gold.light })
      cv.overlay(l, p.o)
      return
    }
    // うっすら五線（下寄り）。
    for (let k = 0; k < 5; k++) {
      const y = info.maxY - 4 - k * 3
      if (y <= info.minY + 4) break
      for (let x = 4; x < cv.w - 4; x++) if (info.depth(x, y) >= 4) cv.set(x, y, p.staff)
    }
    if (part === 'combo') {
      const f = new Canvas(cv.w, cv.h)
      f.sprite(cx - 5, 1, ['gg......gg', '.gg....gg.', '..gggggg..'], { g: p.gold.light })
      cv.overlay(f, p.o)
      gem(cv, cx, 3, { o: p.o, ...p.gem })
    }
    if (part === 'tactical') this.note(cv, 2, 0)
    if (part === 'ultimate') {
      // 生命交響曲: 竪琴の紋章。
      const l = new Canvas(cv.w, cv.h)
      l.sprite(cx - 5, 0, ['g........g', 'g........g', '.g.s..s.g.', '.g.s..s.g.', '..gggggg..'], { g: p.gold.light, s: p.lav.light })
      cv.overlay(l, p.o)
      gem(cv, cx, 5, { o: p.o, ...p.gem })
    }
    if (part === 'ready') { this.note(cv, 5, 9); this.note(cv, cv.w - 11, 9) }
  },
}

/** 歌言つかさ: 桃色の地に白とシアンの縁。リボン・星・ハート・きらきら。 */
const TSUKASA = {
  glow: '#ff7ab0',
  pal: {
    o: '#2a0f22', rim: { light: '#ffffff', mid: '#ffc6de', dark: '#e07aa6' }, cyan: { light: '#c8f6fa', mid: '#7fdde8', dark: '#3aa8bc' },
    ribbon: { light: '#ff8aa6', mid: '#e8365a', dark: '#9e1c3a' }, star: '#ffe066', starD: '#e0a020', spark: '#fff0f8', heart: '#ff5a7a',
  },
  fill: gradient([[0, '#d8609a'], [0.1, '#b8487f'], [0.58, '#9c396b'], [0.88, '#7e2c56']]),
  plate(part, W, H) {
    const p = this.pal
    const rings = [p.o, p.rim, p.cyan]
    if (part === 'energy') return { mask: polygonMask(starPoints(16, 17.5, 16.5, 10)), rings }
    if (part === 'intent_plate') return { mask: roundMask(0, 0, W - 1, H - 1, 4), rings: [p.o, p.rim] }
    if (part === 'ready') return { mask: roundMask(8, 2, W - 9, H - 3, 6), rings }
    return { mask: roundMask(0, 3, W - 1, H - 1, 6), rings }
  },
  sparkle(cv, x, y) {
    cv.sprite(x - 1, y - 1, ['.s.', 'sSs', '.s.'], { s: this.pal.rim.mid, S: this.pal.spark })
  },
  star(cv, x, y) {
    const s = new Canvas(cv.w, cv.h)
    s.sprite(x, y, ['...y...', '..yYy..', 'yyyYyyy', '.yyyyy.', '..yyy..', '.yy.yy.', 'y.....y'], { y: this.pal.star, Y: '#fff6c0' })
    cv.overlay(s, this.pal.o)
  },
  decorate(cv, part, info) {
    const p = this.pal
    const cx = cv.w / 2
    if (part === 'intent_plate') return
    if (part === 'energy') return
    // きらきら（端の方だけ、文字にかからない所）。
    const marks = part === 'ready' ? [[14, 8], [cv.w - 15, 23]] : [[6, info.maxY - 5], [cv.w - 7, info.minY + 5]]
    for (const [x, y] of marks) this.sparkle(cv, x, y)
    if (part === 'combo') {
      const b = new Canvas(cv.w, cv.h)
      b.sprite(cx - 5, 0, ['rr......rr', 'rRr....rRr', 'rrrrkkrrrr', 'rRr....rRr', 'rr......rr'], { r: p.ribbon.mid, R: p.ribbon.light, k: p.ribbon.dark })
      cv.overlay(b, p.o)
    }
    if (part === 'tactical') {
      const h = new Canvas(cv.w, cv.h)
      h.sprite(1, 0, ['.hh.hh.', 'hHhhhhh', 'hhhhhhh', '.hhhhh.', '..hhh..', '...h...'], { h: p.heart, H: '#ffd0da' })
      cv.overlay(h, p.o)
    }
    if (part === 'ultimate') this.star(cv, cx - 3, 0)
  },
  /** READY は後ろにリボンの尾を描いてから本体を重ねる。 */
  under(cv, part) {
    if (part !== 'ready') return
    const p = this.pal
    paintShape(cv, ribbonMask(0, 7, cv.w - 1, cv.h - 8, 6), {
      rings: [p.o, p.ribbon],
      fill: gradient([[0, p.ribbon.light], [0.2, p.ribbon.mid], [0.75, p.ribbon.dark]]),
    })
  },
}

const THEMES = {
  default_frame: GENERIC,
  default: SERA,
  striker_shion: SHION,
  guardian_mireille: MIREILLE,
  tactician_yuno: YUNO,
  enhancer_lyra: LYRA,
  tutorial_tsukasa: TSUKASA,
}

const only = process.argv[2]
for (const [id, theme] of Object.entries(THEMES)) {
  if (only && id !== only) continue
  for (const part of PARTS) {
    const [W, H] = SIZE[part]
    const cv = new Canvas(W, H)
    theme.under?.(cv, part)
    const { mask, rings } = theme.plate(part, W, H)
    const info = paintShape(cv, mask, { rings, fill: theme.fill })
    theme.decorate?.(cv, part, info)
    save(id, part, cv)
    const n = cv.colors()
    if (n > 32) console.warn(`${id}/${part}: ${n} colors`)
  }
  console.log(`${id}: ${PARTS.length} parts`)
}

/** 表示側（文字の光の色）用に書き出す。 */
export const HERO_UI_GLOW = Object.fromEntries(Object.entries(THEMES).map(([id, t]) => [id, t.glow]))
