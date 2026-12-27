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
  // 不落の城塞: 雷光を受けて結界が脈打ち、城門から落ちる二筋の滝が水面を照らす。
  guardian_legend_bastion: {
    rays: [
      { x: 56, y: 34, w: 40, h: 96, angle: 0, color: 'rgba(150, 245, 255, 1)', min: 0.06, max: 0.26, period: 6 },
    ],
    glows: [
      { x: 37, y: 16, r: 16, ry: 22, color: '#b2daff', min: 0.04, max: 0.48, period: 2.7 },
      { x: 62, y: 32, r: 44, ry: 26, color: '#65f5ff', min: 0.1, max: 0.46, period: 4.4, delay: -1.1, style: 'pulse' },
      { x: 44, y: 83, r: 12, ry: 29, color: '#66dfff', min: 0.08, max: 0.4, period: 3.6, style: 'pulse' },
      { x: 70, y: 87, r: 13, ry: 26, color: '#b6faff', min: 0.08, max: 0.42, period: 3.6, delay: -1.5, style: 'pulse' },
      { x: 56, y: 115, r: 37, ry: 13, color: '#53d6ff', min: 0.08, max: 0.38, period: 4.2, delay: -2.4, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 14, area: { x: 10, y: 25, w: 92, h: 36 }, colors: ['#e6feff', '#a8f6ff'], duration: 3.3, opacity: 0.95 },
      { kind: 'drip', count: 8, area: { x: 38, y: 68, w: 10, h: 32 }, colors: ['#acfcff', '#76dfff'], duration: 2.6, opacity: 0.8 },
      { kind: 'drip', count: 9, area: { x: 65, y: 66, w: 11, h: 33 }, colors: ['#eafcff', '#9defff'], duration: 2.2, opacity: 0.85 },
    ],
  },
  // 天上の讃歌: 天井から光が差し、鐘がゆっくり脈打つ。音の輪のあたりにきらめきが散る。
  // 鐘の口（x 58・y 73）は鳴っているように金色にゆらぎ、そこから音の輪が内 → 外の順に明るくなって広がる（2026-12-27 に足した）。
  enhancer_legend_hymn: {
    rays: [
      { x: 56, y: -6, w: 56, h: 150, angle: 0, color: 'rgba(236, 214, 255, 1)', min: 0.1, max: 0.36, period: 6 },
      { x: 44, y: -6, w: 26, h: 130, angle: 10, color: 'rgba(214, 180, 255, 1)', min: 0.06, max: 0.26, period: 8, delay: -3 },
      { x: 68, y: -6, w: 26, h: 130, angle: -10, color: 'rgba(214, 180, 255, 1)', min: 0.06, max: 0.26, period: 7, delay: -5 },
    ],
    glows: [
      { x: 56, y: 62, r: 34, color: '#c58cff', min: 0.14, max: 0.5, period: 4, style: 'pulse' },
      { x: 56, y: 30, r: 40, ry: 12, color: '#f0dcff', min: 0.08, max: 0.34, period: 4, delay: -2, style: 'pulse' },
      { x: 58, y: 73, r: 23, ry: 8, color: '#ffd27a', min: 0.08, max: 0.34, period: 2.4 },
      { x: 58, y: 78, r: 40, ry: 13, color: '#f0d6ff', min: 0.03, max: 0.22, period: 3, style: 'pulse' },
      { x: 58, y: 84, r: 54, ry: 18, color: '#d2a8ff', min: 0.02, max: 0.18, period: 3, delay: -2.2, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 16, area: { x: 10, y: 14, w: 92, h: 120 }, colors: ['#ffffff', '#e8d2ff'], duration: 4.5, opacity: 0.95 },
      { kind: 'mote', count: 10, area: { x: 20, y: 80, w: 72, h: 60 }, colors: ['#e2c6ff'], duration: 9, opacity: 0.7 },
    ],
  },
  // 銀河の奏で（リラ専用）: 竪琴（x 82・y 66）が弦のふるえのように金色にゆらぎ、そこから流れ出た光の帯が、右 → 湖の渦の順に明るくなる
  // （同じ周期で少し遅らせて、音が流れていくように見せる）。渦を巻く髪の金の縁取りがきらめき、頭上の雲が夕焼けの色に息づく。
  // 右上の流れ星がまたたき、空の星と、竪琴・帯のまわりの光の粒。顔（x 50〜66・y 52〜70）には光の中心を置かない。
  enhancer_lyra_legend_galaxy_song: {
    rays: [
      // 流れ星: 頭（x 81・y 52）から右上へ尾を引く。
      { x: 81, y: 52, w: 9, h: 24, angle: 248, color: 'rgba(255, 244, 255, 1)', min: 0.02, max: 0.6, period: 2.6, delay: -1 },
    ],
    glows: [
      { x: 82, y: 66, r: 17, color: '#ffd98a', min: 0.14, max: 0.52, period: 2.2 },
      { x: 95, y: 80, r: 14, ry: 22, color: '#ec9aff', min: 0.1, max: 0.5, period: 3, style: 'pulse' },
      { x: 58, y: 132, r: 36, ry: 24, color: '#cc74ff', min: 0.08, max: 0.52, period: 3, delay: -2.1, style: 'pulse' },
      { x: 30, y: 74, r: 20, ry: 26, color: '#eaa2ff', min: 0.06, max: 0.34, period: 2.7, delay: -1.3 },
      { x: 56, y: 40, r: 46, ry: 11, color: '#ff9ad8', min: 0.05, max: 0.3, period: 4.6, delay: -2, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 14, area: { x: 4, y: 3, w: 104, h: 50 }, colors: ['#ffffff', '#f0d8ff', '#ffe6b0'], duration: 3.6, opacity: 0.95 },
      { kind: 'firefly', count: 9, area: { x: 68, y: 48, w: 38, h: 48 }, colors: ['#fff0c0', '#ffc8f4'], duration: 5, opacity: 0.9 },
      { kind: 'sparkle', count: 7, area: { x: 14, y: 46, w: 36, h: 50 }, colors: ['#fff0c0', '#ffd98a'], duration: 2.8, opacity: 0.95 },
      { kind: 'firefly', count: 8, area: { x: 26, y: 98, w: 78, h: 50 }, colors: ['#ffe9b0', '#f4b8ff'], duration: 6, opacity: 0.9 },
    ],
  },
  // 黎明の灯（セレス専用）: 掲げた灯（x 76・y 61）の火がゆらぎ、光の輪が息づく。右の水平線の朝日（x 93・y 85）が強まり、
  // 光の筋が空へ伸びて、朝焼けの雲が息づき、海がきらめく。風になびく髪と金のリボン（左）がきらめき、左下の百合がほのかに光る。
  // 白い花びらが髪と同じ向き（左下）へ風に流れる。顔（x 46〜66・y 50〜72）には、灯の光の輪の端しか掛けない。
  enhancer_ceres_legend_dawn_lamp: {
    rays: [
      { x: 93, y: 86, w: 30, h: 84, angle: 178, color: 'rgba(255, 232, 160, 1)', min: 0.08, max: 0.42, period: 3.8 },
      { x: 93, y: 86, w: 22, h: 72, angle: 152, color: 'rgba(255, 214, 150, 1)', min: 0.04, max: 0.24, period: 4.8, delay: -3 },
      { x: 93, y: 86, w: 22, h: 60, angle: 206, color: 'rgba(255, 214, 150, 1)', min: 0.05, max: 0.34, period: 4.4, delay: -4 },
    ],
    glows: [
      { x: 76, y: 61, r: 10, color: '#fff0b0', min: 0.12, max: 0.4, period: 1.9 },
      { x: 76, y: 60, r: 29, color: '#ffc45a', min: 0.05, max: 0.28, period: 2.8, delay: -1, style: 'pulse' },
      { x: 93, y: 85, r: 28, ry: 14, color: '#ffb85a', min: 0.16, max: 0.54, period: 3.8, style: 'pulse' },
      { x: 96, y: 46, r: 20, ry: 16, color: '#ffb4a0', min: 0.05, max: 0.38, period: 3.2, delay: -1.9, style: 'pulse' },
      { x: 30, y: 80, r: 20, ry: 16, color: '#ffd9a0', min: 0.05, max: 0.34, period: 2.5, delay: -1.1 },
      { x: 19, y: 137, r: 21, ry: 17, color: '#fff2d6', min: 0.06, max: 0.42, period: 5.2, delay: -2.6, style: 'pulse' },
    ],
    particles: [
      { kind: 'firefly', count: 9, area: { x: 66, y: 38, w: 38, h: 44 }, colors: ['#fff4c0', '#ffd870'], duration: 5.5, opacity: 0.9 },
      { kind: 'sparkle', count: 10, area: { x: 58, y: 90, w: 52, h: 26 }, colors: ['#fff8dc', '#ffdc9a'], duration: 3, opacity: 0.95 },
      { kind: 'leaf', count: 6, area: { x: 36, y: -8, w: 110, h: 70 }, colors: ['#fffaf0', '#ffe9f2', '#ffe2b0'], duration: 8, opacity: 0.9 },
      { kind: 'sparkle', count: 5, area: { x: 4, y: 120, w: 46, h: 34 }, colors: ['#ffffff', '#fff0c8'], duration: 4.2, opacity: 0.9 },
    ],
  },
  // 宵闇の渦（リリス専用）: 頭上の紅い蝕（x 72・y 10）が脈打ち、右手の渦は青緑の火のようにゆらいで、芯の紫の宝玉（x 86・y 57）が速く明滅する。
  // 左手の先と、左下へ流れる渦もゆらぎ、魂火が渦のまわりを漂う。右下の城の窓の灯がゆれる。顔（x 56〜72・y 30〜52）には渦の光の端しか掛けない。
  enhancer_lilith_legend_dusk_vortex: {
    glows: [
      { x: 72, y: 10, r: 25, color: '#ff3a5a', min: 0.12, max: 0.46, period: 5.5, style: 'pulse' },
      { x: 87, y: 56, r: 25, color: '#3fe8d8', min: 0.12, max: 0.5, period: 2.1 },
      { x: 86, y: 57, r: 8, color: '#d08cff', min: 0.12, max: 0.48, period: 1.7, delay: -0.5, style: 'pulse' },
      { x: 18, y: 52, r: 16, ry: 24, color: '#35d8d0', min: 0.06, max: 0.36, period: 2.6, delay: -1.7 },
      { x: 34, y: 130, r: 32, ry: 26, color: '#35d8d0', min: 0.08, max: 0.5, period: 2.9, delay: -1.2 },
      { x: 99, y: 106, r: 11, ry: 17, color: '#ff9a4a', min: 0.1, max: 0.5, period: 2.3, delay: -0.8 },
    ],
    particles: [
      { kind: 'firefly', count: 12, area: { x: 72, y: 32, w: 38, h: 50 }, colors: ['#c8fff6', '#62f0e2', '#d6a8ff'], duration: 5, opacity: 0.95 },
      { kind: 'sparkle', count: 10, area: { x: 6, y: 100, w: 84, h: 52 }, colors: ['#d8fff8', '#7cf2e6'], duration: 3.2, opacity: 0.95 },
      { kind: 'sparkle', count: 6, area: { x: 6, y: 4, w: 36, h: 28 }, colors: ['#d8fff8', '#7cf2e6'], duration: 3.6, opacity: 0.9 },
      { kind: 'mote', count: 8, area: { x: 44, y: 0, w: 60, h: 28 }, colors: ['#ff6a7a', '#c0304a'], duration: 8, opacity: 0.6 },
    ],
  },
  // 黄金の夜明け: 朝日がゆっくり強まり、光の筋が空へ伸びる。川面がきらめき、金の粒が漂う。
  // 光の筋は周期の違う細い 2 本を間に足して、扇がまたたくようにした。川の照り返し（x 70・y 109）はゆらぎ、
  // 剣（x 36・y 28〜92）は朝日を受けて縁がゆっくり光る（2026-12-27 に足した）。
  universal_legend_golden_dawn: {
    rays: [
      { x: 58, y: 72, w: 40, h: 84, angle: 180, color: 'rgba(255, 236, 150, 1)', min: 0.08, max: 0.32, period: 6 },
      { x: 58, y: 72, w: 30, h: 84, angle: 142, color: 'rgba(255, 226, 130, 1)', min: 0.06, max: 0.28, period: 8, delay: -3 },
      { x: 58, y: 72, w: 30, h: 84, angle: 218, color: 'rgba(255, 226, 130, 1)', min: 0.06, max: 0.28, period: 7, delay: -5 },
      { x: 58, y: 72, w: 18, h: 80, angle: 161, color: 'rgba(255, 244, 190, 1)', min: 0.03, max: 0.26, period: 4.2, delay: -1.5 },
      { x: 58, y: 72, w: 18, h: 80, angle: 199, color: 'rgba(255, 244, 190, 1)', min: 0.03, max: 0.26, period: 4.8, delay: -3.4 },
    ],
    glows: [
      { x: 58, y: 72, r: 22, color: '#fff6c0', min: 0.2, max: 0.6, period: 5, style: 'pulse' },
      { x: 58, y: 72, r: 58, ry: 44, color: '#ffc94a', min: 0.08, max: 0.3, period: 5, delay: -1, style: 'pulse' },
      { x: 70, y: 109, r: 14, ry: 5, color: '#fff0b0', min: 0.1, max: 0.44, period: 2.3 },
      { x: 36, y: 62, r: 6, ry: 30, color: '#ffe9a0', min: 0.04, max: 0.3, period: 3.6, delay: -1.5, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 8, area: { x: 56, y: 92, w: 44, h: 34 }, colors: ['#fffbe0', '#ffe58a'], duration: 3.5, opacity: 0.95 },
      { kind: 'mote', count: 16, area: { x: 8, y: 14, w: 96, h: 120 }, colors: ['#fff2b0', '#ffd866'], duration: 9, opacity: 0.8 },
      { kind: 'sparkle', count: 4, area: { x: 31, y: 28, w: 10, h: 34 }, colors: ['#ffffff', '#fff2b0'], duration: 3, opacity: 0.95 },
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
  // 神算鬼謀: 星座の両端から中央の星へ、さらに盤の駒へ光が伝わる。雲の下では焚き火がゆらぐ。
  tactician_legend_stratagem: {
    rays: [
      { x: 54, y: 46, w: 30, h: 42, angle: -6, color: '#94ffdc', min: 0.04, max: 0.32, period: 5, delay: -0.6 },
    ],
    glows: [
      { x: 86, y: 11, r: 17, color: '#8bffda', min: 0.04, max: 0.5, period: 5, delay: -2.4, style: 'pulse' },
      { x: 32, y: 31, r: 14, color: '#7affb0', min: 0.04, max: 0.46, period: 5, delay: -1.8, style: 'pulse' },
      { x: 54, y: 46, r: 13, color: '#bdfff1', min: 0.06, max: 0.5, period: 5, delay: -1.2, style: 'pulse' },
      { x: 57, y: 70, r: 42, ry: 26, color: '#7dff9a', min: 0.14, max: 0.46, period: 5, style: 'pulse' },
      { x: 80, y: 136, r: 11, color: '#ffb04a', min: 0.1, max: 0.5, period: 1.9, delay: -0.8 },
    ],
    particles: [
      { kind: 'sparkle', count: 14, area: { x: 8, y: 6, w: 96, h: 42 }, colors: ['#d6ffd0', '#8dffa6'], duration: 4, opacity: 0.95 },
      { kind: 'firefly', count: 14, area: { x: 28, y: 56, w: 58, h: 30 }, colors: ['#b6ffb0', '#7dff9a'], duration: 4.8, opacity: 0.9 },
      { kind: 'mote', count: 8, area: { x: 12, y: 95, w: 84, h: 20 }, colors: ['#93cfff', '#c7edff'], duration: 7, opacity: 0.6 },
    ],
  },
  // 蒼天の誓い（ミレイユ専用）: 稲妻が盾の縁を打ち、翼の紋章に青白い光が宿る。雨の中で剣と足元の水が光る。
  guardian_mireille_legend_sky_oath: {
    rays: [
      { x: 107, y: 2, w: 22, h: 64, angle: 17, color: '#80bdff', min: 0.06, max: 0.34, period: 3.6, delay: -1.4 },
    ],
    glows: [
      { x: 96, y: 31, r: 15, ry: 32, color: '#478aff', min: 0.08, max: 0.5, period: 2.4 },
      { x: 92, y: 58, r: 20, ry: 17, color: '#b4faff', min: 0.06, max: 0.56, period: 2.4, delay: -2.1 },
      { x: 85, y: 76, r: 19, ry: 22, color: '#589aff', min: 0.1, max: 0.46, period: 4.8, delay: -1.1, style: 'pulse' },
      { x: 12, y: 98, r: 13, ry: 22, color: '#a4cfff', min: 0.06, max: 0.42, period: 3.1, delay: -1.7, style: 'pulse' },
      { x: 32, y: 134, r: 34, ry: 12, color: '#68baff', min: 0.08, max: 0.36, period: 3.3, delay: -0.6 },
    ],
    particles: [
      { kind: 'drip', count: 12, area: { x: 3, y: 2, w: 35, h: 64 }, colors: ['#acd8ff', '#79aaff'], duration: 2.7, opacity: 0.7 },
      { kind: 'sparkle', count: 13, area: { x: 74, y: 43, w: 29, h: 53 }, colors: ['#efffff', '#88daff'], duration: 2.8, opacity: 0.95 },
      { kind: 'mote', count: 9, area: { x: 6, y: 125, w: 50, h: 15 }, colors: ['#e4faff', '#9cbaff'], duration: 4, opacity: 0.85 },
    ],
  },
  // 月下の返し（シルヴィ専用）: 月光を拾った刃の弧が白く走る。小盾で弾いた火花と屋根を蹴る火の粉。
  guardian_sylvie_legend_moon_counter: {
    rays: [
      { x: 61, y: 11, w: 24, h: 92, angle: 39, color: '#9abaff', min: 0.04, max: 0.24, period: 6.4, delay: -2.8 },
    ],
    glows: [
      { x: 73, y: 14, r: 32, ry: 21, color: '#86baff', min: 0.1, max: 0.42, period: 5.6, style: 'pulse' },
      { x: 95, y: 41, r: 18, color: '#ffac45', min: 0.06, max: 0.54, period: 1.9, delay: -0.8 },
      { x: 6, y: 84, r: 14, ry: 20, color: '#d2eaff', min: 0.05, max: 0.48, period: 2.6, delay: -0.6, style: 'pulse' },
      { x: 22, y: 104, r: 21, ry: 10, color: '#aca2ff', min: 0.06, max: 0.44, period: 2.6, style: 'pulse' },
      { x: 35, y: 143, r: 23, ry: 12, color: '#ff9040', min: 0.08, max: 0.44, period: 2.2, delay: -1.3 },
    ],
    particles: [
      { kind: 'sparkle', count: 11, area: { x: 3, y: 72, w: 28, h: 36 }, colors: ['#f5fcff', '#bcaaff'], duration: 2.7, opacity: 0.95 },
      { kind: 'firefly', count: 8, area: { x: 92, y: 32, w: 15, h: 24 }, colors: ['#ffe299', '#ff9e46'], duration: 2.4, opacity: 0.95 },
      { kind: 'ember', count: 10, area: { x: 14, y: 136, w: 21, h: 14 }, colors: ['#ffe49a', '#ff985a'], duration: 4.6, opacity: 0.85 },
    ],
  },
  // 山砕き（バルド専用）: 拳から岩の割れ目に沿って火が走る。火の粉が噴き上がり、外套と飛び散る岩を照らす。
  guardian_baldo_legend_mountain_breaker: {
    rays: [
      { x: 69, y: 145, w: 19, h: 74, angle: 126, color: '#ff952e', min: 0.06, max: 0.36, period: 2.8 },
      { x: 71, y: 145, w: 16, h: 50, angle: 232, color: '#ffbb50', min: 0.06, max: 0.32, period: 2.8, delay: -0.4 },
    ],
    glows: [
      { x: 70, y: 144, r: 30, ry: 14, color: '#ffcc57', min: 0.12, max: 0.56, period: 1.9 },
      { x: 42, y: 130, r: 23, ry: 18, color: '#ff6328', min: 0.08, max: 0.48, period: 2.1, delay: -1.4 },
      { x: 98, y: 57, r: 18, ry: 36, color: '#ff8628', min: 0.06, max: 0.48, period: 2.4, delay: -0.7 },
      { x: 87, y: 8, r: 29, ry: 24, color: '#ff3c26', min: 0.1, max: 0.52, period: 3.2, delay: -1.6 },
      { x: 19, y: 39, r: 27, ry: 34, color: '#ff6932', min: 0.06, max: 0.44, period: 2.7, delay: -1.2 },
    ],
    particles: [
      { kind: 'ember', count: 13, area: { x: 10, y: 120, w: 27, h: 31 }, colors: ['#ffda72', '#ff7638', '#fff0a6'], duration: 4, opacity: 0.95 },
      { kind: 'ember', count: 10, area: { x: 89, y: 112, w: 19, h: 36 }, colors: ['#ff9e42', '#ffe294'], duration: 3.2, opacity: 0.9 },
      { kind: 'sparkle', count: 9, area: { x: 36, y: 134, w: 57, h: 18 }, colors: ['#fff3ae', '#ffae54'], duration: 2.3, opacity: 0.95 },
    ],
  },
  // 天を射る（ユノ専用）: 矢先から空の渦へ金の光が広がる。滝のしずくが落ち、風に乗った木の葉が谷を横切る。
  tactician_yuno_legend_pierce_heaven: {
    rays: [
      { x: 103, y: 15, w: 14, h: 54, angle: 52, color: '#ffdf62', min: 0.08, max: 0.38, period: 3.2, delay: -0.4 },
    ],
    glows: [
      { x: 103, y: 15, r: 16, ry: 13, color: '#fff074', min: 0.1, max: 0.56, period: 3.2, style: 'pulse' },
      { x: 94, y: 11, r: 32, ry: 17, color: '#72ffc2', min: 0.04, max: 0.38, period: 3.2, delay: -2.5, style: 'pulse' },
      { x: 76, y: 33, r: 21, ry: 15, color: '#ffbd44', min: 0.06, max: 0.46, period: 2.4, delay: -1.2 },
      { x: 11, y: 59, r: 13, ry: 46, color: '#75e6ff', min: 0.06, max: 0.36, period: 4.7, delay: -1.9, style: 'pulse' },
      { x: 93, y: 58, r: 27, ry: 18, color: '#67ffb0', min: 0.06, max: 0.42, period: 4.2, delay: -1.7, style: 'pulse' },
    ],
    particles: [
      { kind: 'leaf', count: 9, area: { x: 87, y: 26, w: 22, h: 44 }, colors: ['#c6eb62', '#79bd46', '#f2dc70'], duration: 7, opacity: 0.9 },
      { kind: 'drip', count: 11, area: { x: 5, y: 14, w: 12, h: 86 }, colors: ['#e8ffff', '#85ddff'], duration: 2.8, opacity: 0.8 },
      { kind: 'sparkle', count: 10, area: { x: 70, y: 9, w: 38, h: 26 }, colors: ['#fff8ad', '#baffce'], duration: 3.2, opacity: 0.95 },
    ],
  },
  // 空中大回転（テオ専用）: 舞台の光の下で金の輪を反射が一周する。赤と青の軌跡を光の粒が彩り、紙吹雪が舞う。
  tactician_theo_legend_grand_orbit: {
    rays: [
      { x: 109, y: 2, w: 18, h: 38, angle: 27, color: '#ffc45c', min: 0.08, max: 0.36, period: 4.6 },
      { x: 2, y: 48, w: 24, h: 65, angle: -29, color: '#ff854a', min: 0.05, max: 0.28, period: 5.2, delay: -2.4 },
    ],
    glows: [
      { x: 92, y: 96, r: 13, ry: 19, color: '#fff084', min: 0.05, max: 0.52, period: 3, delay: -2.2, style: 'pulse' },
      { x: 68, y: 128, r: 25, ry: 13, color: '#ffae39', min: 0.06, max: 0.48, period: 3, delay: -1.45, style: 'pulse' },
      { x: 34, y: 132, r: 15, ry: 20, color: '#ffdb56', min: 0.06, max: 0.54, period: 3, delay: -0.7, style: 'pulse' },
      { x: 61, y: 103, r: 23, ry: 11, color: '#ffad45', min: 0.06, max: 0.48, period: 3, style: 'pulse' },
      { x: 103, y: 67, r: 16, ry: 23, color: '#ff364f', min: 0.08, max: 0.42, period: 2.3, delay: -1.1 },
    ],
    particles: [
      { kind: 'sparkle', count: 14, area: { x: 30, y: 94, w: 64, h: 49 }, colors: ['#fff7ba', '#ffca4a'], duration: 2.6, opacity: 0.95 },
      { kind: 'firefly', count: 12, area: { x: 10, y: 82, w: 90, h: 40 }, colors: ['#54beff', '#ff4a6e', '#9cdcff'], duration: 3.4, opacity: 0.95 },
      { kind: 'leaf', count: 8, area: { x: 73, y: 60, w: 37, h: 28 }, colors: ['#ff4b4b', '#ffcf4a'], duration: 6.4, opacity: 0.85 },
    ],
  },
  // 極彩の一滴（アルル専用）: 左の紅と右の青が混ざり、虹色のしずくが輝く。釜の縁に紫の光が広がり、泡が揺れる。
  tactician_arle_legend_prism_drop: {
    rays: [
      { x: 40, y: 70, w: 16, h: 42, angle: -34, color: '#ff68aa', min: 0.04, max: 0.34, period: 2.4, delay: -1.2 },
      { x: 91, y: 77, w: 14, h: 41, angle: 48, color: '#6adfff', min: 0.04, max: 0.32, period: 2.8, delay: -0.5 },
    ],
    glows: [
      { x: 44, y: 79, r: 23, ry: 23, color: '#ff387d', min: 0.04, max: 0.5, period: 3.6, delay: -2.4, style: 'pulse' },
      { x: 84, y: 84, r: 23, ry: 25, color: '#328dff', min: 0.04, max: 0.52, period: 3.6, delay: -2.1, style: 'pulse' },
      { x: 62, y: 102, r: 24, ry: 15, color: '#dc5aff', min: 0.08, max: 0.48, period: 3.6, delay: -1.5, style: 'pulse' },
      { x: 62, y: 116, r: 16, ry: 14, color: '#ffef9a', min: 0.12, max: 0.58, period: 3.6, delay: -0.9, style: 'pulse' },
      { x: 61, y: 137, r: 38, ry: 15, color: '#bf5aff', min: 0.08, max: 0.5, period: 3.6, style: 'pulse' },
    ],
    particles: [
      { kind: 'sparkle', count: 12, area: { x: 37, y: 69, w: 56, h: 41 }, colors: ['#ffb8e0', '#b4f4ff', '#fff2ac'], duration: 2.7, opacity: 0.95 },
      { kind: 'drip', count: 4, area: { x: 60, y: 110, w: 4, h: 8 }, colors: ['#fff4aa', '#ff80cb', '#94faff'], duration: 2.2, opacity: 0.95 },
      { kind: 'firefly', count: 13, area: { x: 25, y: 120, w: 69, h: 20 }, colors: ['#e990ff', '#b78aff', '#ffe0ff'], duration: 4.3, opacity: 0.9 },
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
