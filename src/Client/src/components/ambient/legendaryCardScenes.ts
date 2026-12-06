import type { AmbientScene } from './ambientScenes'

/**
 * レジェンダリーカードの絵の演出（2026-12-05〜）。絵そのものは動かさず、背景（マップ・イベント・戦闘）と同じ仕組み
 * （AmbientScene: 差し込む光・光のゆらぎ・漂う粒）を、カード全面の絵（112×157）に重ねて動いているように見せる。
 * 座標・大きさは絵のドット単位。背景と違って主役なので、光は背景より強くしてよい。
 * カードごとの定義が無い時は、所属の色の既定の演出を使う。
 */
const W = 112
const H = 157

type CardScene = Omit<AmbientScene, 'src' | 'width' | 'height'>

/** 所属ごとの既定の演出（絵に合わせた定義がまだ無いカード用）。 */
const DEFAULT_BY_AFFILIATION: Readonly<Record<string, CardScene>> = {
  striker: classDefault('#ff7a4a', ['#ffe2a8', '#ffb060'], 'ember'),
  guardian: classDefault('#5fd6e6', ['#d6fbff', '#8fe6f2'], 'sparkle'),
  tactician: classDefault('#a6e05a', ['#eaffc0', '#b8ee78'], 'firefly'),
  enhancer: classDefault('#b78cff', ['#f0e2ff', '#c9a8ff'], 'sparkle'),
  universal: classDefault('#ffd866', ['#fff6c8', '#ffe58a'], 'mote'),
}

function classDefault(color: string, particleColors: string[], kind: 'ember' | 'sparkle' | 'firefly' | 'mote'): CardScene {
  return {
    rays: [
      { x: 60, y: -6, w: 46, h: 150, angle: 14, color, min: 0.1, max: 0.34, period: 7 },
      { x: 78, y: -6, w: 28, h: 130, angle: 24, color, min: 0.06, max: 0.26, period: 9, delay: -4 },
    ],
    glows: [{ x: 56, y: 58, r: 46, color, min: 0.12, max: 0.4, period: 5, style: 'pulse' }],
    particles: [{
      kind, count: 14, area: { x: 8, y: kind === 'ember' ? 70 : 12, w: 96, h: kind === 'ember' ? 80 : 130 },
      colors: particleColors, duration: kind === 'ember' ? 6 : 8, opacity: 0.9,
    }],
  }
}

/** カードの絵に合わせた演出。 */
const BY_CARD: Readonly<Record<string, CardScene>> = {
  // 天下無双: 山を割る紅い斬撃。割れ目が火のようにゆらぎ、火の粉が舞い上がる。
  striker_legend_peerless: {
    glows: [
      { x: 55, y: 92, r: 40, ry: 34, color: '#ff8a3a', min: 0.14, max: 0.5, period: 2.6 },
      { x: 62, y: 38, r: 18, ry: 40, color: '#ff4a3a', min: 0.1, max: 0.38, period: 3.4, delay: -1.2 },
      { x: 54, y: 132, r: 14, ry: 26, color: '#ffb060', min: 0.08, max: 0.3, period: 2.1, delay: -0.6 },
    ],
    particles: [
      { kind: 'ember', count: 22, area: { x: 26, y: 62, w: 60, h: 56 }, colors: ['#fff0b0', '#ffd27a', '#ff9a4a'], duration: 5, opacity: 0.95 },
      { kind: 'mote', count: 8, area: { x: 8, y: 20, w: 96, h: 70 }, colors: ['#ffb07a'], duration: 9, opacity: 0.5 },
    ],
  },
  // 不落の城塞: 盾の紋章と結界がゆっくり脈打ち、結界にきらめきが走る。足元は波しぶき。
  guardian_legend_bastion: {
    rays: [
      { x: 56, y: 34, w: 40, h: 96, angle: 0, color: 'rgba(150, 245, 255, 1)', min: 0.06, max: 0.26, period: 6 },
    ],
    glows: [
      { x: 56, y: 31, r: 30, color: '#7af2ff', min: 0.16, max: 0.52, period: 4.4, style: 'pulse' },
      { x: 56, y: 44, r: 52, ry: 34, color: '#3fd0e0', min: 0.06, max: 0.24, period: 4.4, delay: -1.1, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 12, area: { x: 14, y: 10, w: 84, h: 52 }, colors: ['#e6feff', '#a8f6ff'], duration: 4.5, opacity: 0.95 },
      { kind: 'mote', count: 12, area: { x: 8, y: 112, w: 96, h: 36 }, colors: ['#eafcff', '#bfe9f2'], duration: 6, opacity: 0.7 },
    ],
  },
  // 天上の讃歌: 天井から光が差し、鐘がゆっくり脈打つ。音の輪のあたりにきらめきが散る。
  enhancer_legend_hymn: {
    rays: [
      { x: 56, y: -6, w: 56, h: 150, angle: 0, color: 'rgba(236, 214, 255, 1)', min: 0.1, max: 0.36, period: 6 },
      { x: 44, y: -6, w: 26, h: 130, angle: 10, color: 'rgba(214, 180, 255, 1)', min: 0.06, max: 0.26, period: 8, delay: -3 },
      { x: 68, y: -6, w: 26, h: 130, angle: -10, color: 'rgba(214, 180, 255, 1)', min: 0.06, max: 0.26, period: 7, delay: -5 },
    ],
    glows: [
      { x: 56, y: 62, r: 34, color: '#c58cff', min: 0.14, max: 0.5, period: 4, style: 'pulse' },
      { x: 56, y: 30, r: 40, ry: 12, color: '#f0dcff', min: 0.08, max: 0.34, period: 4, delay: -2, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 16, area: { x: 10, y: 14, w: 92, h: 120 }, colors: ['#ffffff', '#e8d2ff'], duration: 4.5, opacity: 0.95 },
      { kind: 'mote', count: 10, area: { x: 20, y: 80, w: 72, h: 60 }, colors: ['#e2c6ff'], duration: 9, opacity: 0.7 },
    ],
  },
  // 黄金の夜明け: 朝日がゆっくり強まり、光の筋が空へ伸びる。川面がきらめき、金の粒が漂う。
  universal_legend_golden_dawn: {
    rays: [
      { x: 58, y: 72, w: 40, h: 84, angle: 180, color: 'rgba(255, 236, 150, 1)', min: 0.08, max: 0.32, period: 6 },
      { x: 58, y: 72, w: 30, h: 84, angle: 142, color: 'rgba(255, 226, 130, 1)', min: 0.06, max: 0.28, period: 8, delay: -3 },
      { x: 58, y: 72, w: 30, h: 84, angle: 218, color: 'rgba(255, 226, 130, 1)', min: 0.06, max: 0.28, period: 7, delay: -5 },
    ],
    glows: [
      { x: 58, y: 72, r: 22, color: '#fff6c0', min: 0.2, max: 0.6, period: 5, style: 'pulse' },
      { x: 58, y: 72, r: 58, ry: 44, color: '#ffc94a', min: 0.08, max: 0.3, period: 5, delay: -1, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 8, area: { x: 56, y: 92, w: 44, h: 34 }, colors: ['#fffbe0', '#ffe58a'], duration: 3.5, opacity: 0.95 },
      { kind: 'mote', count: 16, area: { x: 8, y: 14, w: 96, h: 120 }, colors: ['#fff2b0', '#ffd866'], duration: 9, opacity: 0.8 },
    ],
  },
  // 緋天一閃（セラ専用）: 右上の紅い月が脈打ち、頭上を走る三日月の斬撃がゆらめく。紅い花びらが舞い落ちる。
  striker_sera_legend_crimson_heaven: {
    glows: [
      { x: 87, y: 20, r: 28, color: '#ff4a5a', min: 0.12, max: 0.42, period: 5, style: 'pulse' },
      { x: 62, y: 34, r: 48, ry: 16, color: '#ff6a8a', min: 0.14, max: 0.5, period: 2.4 },
      { x: 62, y: 56, r: 24, color: '#ffd0d8', min: 0.04, max: 0.18, period: 4, delay: -2, style: 'pulse' },
    ],
    particles: [
      { kind: 'leaf', count: 9, area: { x: 30, y: -6, w: 110, h: 60 }, colors: ['#ff5a6a', '#d92a44', '#ff8a9a'], duration: 7, opacity: 0.95 },
      { kind: 'sparkle', count: 10, area: { x: 16, y: 20, w: 90, h: 34 }, colors: ['#ffe0e6', '#ff9ab0'], duration: 3, opacity: 0.95 },
      { kind: 'mote', count: 8, area: { x: 8, y: 60, w: 96, h: 70 }, colors: ['#ff8a9a'], duration: 8, opacity: 0.6 },
    ],
  },
  // 双龍天翔（シオン専用）: 左の水の龍は静かに脈打ち、右の炎の龍は火のようにゆらぐ。火の粉と水の粒が舞う。
  striker_shion_legend_two_heavens: {
    glows: [
      { x: 30, y: 28, r: 32, color: '#6ad0ff', min: 0.12, max: 0.42, period: 5.5, style: 'pulse' },
      { x: 88, y: 32, r: 30, color: '#ff8a3a', min: 0.14, max: 0.5, period: 2.3 },
      { x: 40, y: 64, r: 14, color: '#ffb060', min: 0.14, max: 0.5, period: 1.8, delay: -0.7 },
      { x: 78, y: 122, r: 34, ry: 26, color: '#ff7a3a', min: 0.08, max: 0.34, period: 2.7, delay: -1.3 },
      { x: 30, y: 120, r: 30, ry: 24, color: '#5ac0ff', min: 0.08, max: 0.3, period: 5.5, delay: -2.5, style: 'pulse' },
    ],
    particles: [
      { kind: 'ember', count: 16, area: { x: 56, y: 60, w: 50, h: 80 }, colors: ['#fff0b0', '#ffc27a', '#ff8a4a'], duration: 4.5, opacity: 0.95 },
      { kind: 'mote', count: 12, area: { x: 6, y: 20, w: 48, h: 110 }, colors: ['#d6f4ff', '#8adcff'], duration: 7, opacity: 0.85 },
      { kind: 'sparkle', count: 6, area: { x: 10, y: 8, w: 40, h: 40 }, colors: ['#e6faff'], duration: 4, opacity: 0.9 },
    ],
  },
  // 終焉の断頭台（カイン専用）: 頭上の紅い蝕が脈打ち、左の大鎌の刃が赤く光る。燃える札の火がゆらぎ、火の粉が立ちのぼる。
  striker_cain_legend_final_guillotine: {
    glows: [
      { x: 56, y: 27, r: 30, color: '#ff3a3a', min: 0.14, max: 0.46, period: 5.5, style: 'pulse' },
      { x: 18, y: 46, r: 16, ry: 30, color: '#ff5a5a', min: 0.1, max: 0.4, period: 2.6 },
      { x: 9, y: 90, r: 10, color: '#ff9a4a', min: 0.14, max: 0.5, period: 1.9 },
      { x: 102, y: 80, r: 9, color: '#ff9a4a', min: 0.12, max: 0.46, period: 2.2, delay: -0.8 },
      { x: 100, y: 124, r: 12, color: '#ff8a3a', min: 0.14, max: 0.5, period: 2, delay: -1.3 },
    ],
    particles: [
      { kind: 'ember', count: 16, area: { x: 0, y: 60, w: 112, h: 90 }, colors: ['#ffd9a0', '#ff9a4a', '#ff5a3a'], duration: 4.5, opacity: 0.95 },
      { kind: 'mote', count: 8, area: { x: 20, y: 4, w: 72, h: 50 }, colors: ['#ff6a6a', '#c0303a'], duration: 8, opacity: 0.6 },
    ],
  },
  // 神算鬼謀: 盤が緑に光り、星座がまたたく。盤から光の粒が立ちのぼり、地上の焚き火がゆらぐ。
  tactician_legend_stratagem: {
    glows: [
      { x: 57, y: 70, r: 42, ry: 26, color: '#7dff9a', min: 0.14, max: 0.46, period: 5, style: 'pulse' },
      { x: 64, y: 137, r: 9, color: '#ffb04a', min: 0.14, max: 0.5, period: 1.9 },
      { x: 37, y: 144, r: 6, color: '#ffb04a', min: 0.1, max: 0.4, period: 2.3, delay: -0.8 },
    ],
    particles: [
      { kind: 'sparkle', count: 14, area: { x: 8, y: 6, w: 96, h: 42 }, colors: ['#d6ffd0', '#8dffa6'], duration: 4, opacity: 0.95 },
      { kind: 'firefly', count: 12, area: { x: 28, y: 56, w: 58, h: 30 }, colors: ['#b6ffb0', '#7dff9a'], duration: 7, opacity: 0.9 },
    ],
  },
}

export function legendaryCardScene(
  cardId: string | null | undefined,
  affiliation: string,
  src: string,
): AmbientScene {
  const scene = (cardId ? BY_CARD[cardId] : undefined) ?? DEFAULT_BY_AFFILIATION[affiliation] ?? DEFAULT_BY_AFFILIATION.universal
  return { src, width: W, height: H, ...scene }
}
