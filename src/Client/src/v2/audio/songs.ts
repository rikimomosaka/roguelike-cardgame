// src/Client/src/v2/audio/songs.ts
// 曲。16 ビット機の RPG のように、少ない楽器で旋律をはっきり聞かせる。録音は使わず、楽譜だけを持つ。
//
// 曲どうしのつながり: タイトルの旋律（ミ・ソ・ド、シ・ラ・ソ）が全体の主題。冒険の終わり（result）で戻ってきて、
// ボス戦の山場では短調になって現れる。地図の後半の旋律も、ボス戦で金管が吹く。
import { arpeggio, groove, hits, hold, line, readChords, strike, type ChordAt, type Player } from './mml'
import type { Mood } from './mood'
import { weave } from './road'
import type { Drum } from './samples'
import type { Voice } from './synth'
import { seededRandom } from './tones'

export const KV_TRACKS = ['title', 'map', 'battle', 'elite', 'boss', 'shop', 'rest', 'event', 'result'] as const
export type KvTrack = (typeof KV_TRACKS)[number]
export const isKvTrack = (id: string): id is KvTrack => (KV_TRACKS as readonly string[]).includes(id)

/** 鳴らす曲の名前。結果の曲は、# の後に歩いた道（road.ts の roadCode）を書くと、その道の旋律で始まる。 */
export type SongId = KvTrack | `result#${string}`
export const isSongId = (id: string): id is SongId => isKvTrack(id) || /^result#[A-Z]+x?$/.test(id)
const trackOf = (id: SongId) => id.split('#', 1)[0] as KvTrack

/** 場面の様子（mood.ts）で変える、大きさの倍率。書いていない時は 1。 */
export type Layers = Partial<Record<'thinking' | 'acting' | 'safe' | 'danger', number>>
/** 1 つの楽器の置き場所。near = 考えている間も、こもらせずに手前で聞かせる。 */
export type Channel = { voice: Voice | 'drums'; level: number; pan?: number; echo?: number; layers?: Layers; near?: boolean }
/** その様子の時に鳴らす大きさ。 */
export const levelIn = ({ level, layers = {} }: Channel, { acting, danger }: Mood): number =>
  level * (layers[acting ? 'acting' : 'thinking'] ?? 1) * (layers[danger ? 'danger' : 'safe'] ?? 1)
/** 鳴らす音。時刻は小節の頭からの秒。 */
export type Tone = { channel: string; at: number; seconds: number; midi: number; vel: number; drum?: Drum }
export type Song = {
  bars: Tone[][]
  /** 小節ごとの和音（音がぶつかっていないかを確かめるのに使う）。 */
  harmony: ChordAt[][]
  barSeconds: number
  /** 前奏の次に戻る小節と、終止部に入る直前の境界（0始まり、終端は含まない）。 */
  loopFrom: number
  loopEnd: number
  channels: Readonly<Record<string, Channel>>
  /** こだまの間隔（秒）。 */
  echoSeconds: number
  /** 曲全体の大きさ。どの曲も、従来の同じ場面の曲と近い大きさに聞こえるようにそろえる。 */
  gain: number
}

type Kit = Partial<Record<Drum, string>>
type Section = { chords: string; play: Record<string, Player | Kit> }
type Sheet = { bpm: number; beats: number; gain: number; loopFrom: number; loopEnd?: number; channels: Record<string, Channel>; sections: readonly Section[] }

// 戦闘の曲は、場面で鳴り方が変わる。考えている間は、太鼓と金管の合いの手が消え、旋律・刻み・低音は遠のいて、こもる。
// 考えている間だけ足す音は無い（前は時計のような高い音を足していたが、小さくこもった曲の上で目立ちすぎたので外した。2026-12-25）。
const SILENT: Layers = { thinking: 0 }
const FAR: Layers = { thinking: 0.45 }
/** 旋律は、考えている間も聞こえる大きさで残す。 */
const AFAR: Layers = { thinking: 0.7 }
/** 場面で入る楽器: HP が残り少ない間の鼓動と、細かく震える高い弦。 */
const SCENE: Readonly<Record<'heart' | 'shiver', Channel>> = {
  heart: { voice: 'drums', level: 0.68, near: true, layers: { safe: 0, thinking: 0.85 } },
  shiver: { voice: 'spiccato', level: 1, pan: 0.3, near: true, layers: { safe: 0, thinking: 0.6 } },
}
/** くり返す所の全部に入れる。 */
const SCENE_PLAY: Section['play'] = {
  heart: { lub: 'X.......X.......', dub: '...x.......x....' },
  shiver: arpeggio('4 3 4 3 4 3 4 3 4 3 4 3 4 3 4 3', { low: 60, ring: 0.9, vel: 0.8 }),
}

// ---------------------------------------------------------------- 主題

const THEME = 'o5 e4. g8 > c2 | <b4. a8 g2 | a4. g8 e4 c4 | d4. e8 g2'
/** 主題の 1 回目の続き。 */
const THEME_TURN = `${THEME} | a4. b8 > c4 d4 | e4. d8 c4 <g4 | a4. g8 f4. e8 | d2. r4`
/** 主題の山場（♭VI → ♭VII → I）。 */
const THEME_RISE = `${THEME} | a4. b8 > c4 d4 | d4. <b8 > d4 g4 | e-2. c4 | d2 f2`
const SIGH = 'o6 c4. <b8 a4 e4 | b4. a8 g4 e4 | a4. g8 f4 c4 | g2. e4 | f4. g8 a4 > c4 | c4. <b8 a4 e4 | f4. d8 f4 b-4 | > c2 <b2'
const SIGH_CHORDS = 'Am | Em | F | C | Dm7 | Am/C | Bb | Gsus4 G'
const RISE_CHORDS = 'C | G/B | Am7 | Em/G | F | G | Ab | Bb'
const ROAD = 'o5 d4. f8 b-2 | > c4. <b-8 g2 | a4. f8 d4 f4 | a2. r4 | b-4. a8 b-4 > d4 | e4. d8 c4 <g4'

// ---------------------------------------------------------------- タイトル

const TITLE: Sheet = {
  bpm: 84, beats: 4, gain: 0.81, loopFrom: 4, loopEnd: 28, // 終止の4小節を通らず、Bbから主題のCへ。
  channels: {
    harp: { voice: 'harp', level: 0.522, pan: -0.24, echo: 0.3 },
    pad: { voice: 'strings', level: 0.23 },
    low: { voice: 'strings', level: 0.425 },
    flute: { voice: 'flute', level: 0.754, pan: 0.12, echo: 0.28 },
    violin: { voice: 'violin', level: 0.614, pan: -0.12, echo: 0.24 },
    horn: { voice: 'horn', level: 0.469, pan: 0.28 },
    choir: { voice: 'choir', level: 0.2 },
    glitter: { voice: 'celesta', level: 0.367, pan: 0.38, echo: 0.5 },
    timpani: { voice: 'timpani', level: 0.601 },
    drums: { voice: 'drums', level: 0.386 },
  },
  sections: [
    { chords: 'Cadd9 | Am7 | Fmaj7 | Gsus4 G', play: {
      harp: arpeggio('0 3 4 6 7 6 4 3', { low: 41, ring: 2 }),
      glitter: line('o6 r4 e4 g4 > c4 | <a2. r4 | r4 e4 g4 > c4 | d1'),
      pad: hold(62, { vel: 0.4 }),
    } },
    { chords: 'C | G/B | Am7 | Em/G | F | C/E | Dm7 | Gsus4 G', play: {
      flute: line(THEME_TURN),
      harp: arpeggio('0 2 3 4 5 4 3 2', { low: 41, ring: 2 }),
      pad: hold(60, { vel: 0.6 }),
      low: groove('R---', 34, { vel: 0.6 }),
    } },
    { chords: SIGH_CHORDS, play: {
      violin: line(SIGH),
      flute: line('o5 r1 | r1 | r1 | r4 g8 > c8 e4 d4 | r1 | r1 | r1 | r1', { vel: 0.7 }),
      harp: arpeggio('0 2 3 4 5 4 3 4 2 4 3 4 5 4 3 2', { low: 41, ring: 3, vel: 0.62 }),
      pad: hold(60, { vel: 0.7 }),
      low: groove('R---', 34, { vel: 0.7 }),
      horn: line('o4 e1 | g1 | a1 | g1 | a2 f2 | e1 | f1 | g1', { vel: 0.7 }),
    } },
    { chords: RISE_CHORDS, play: {
      violin: line(THEME_RISE),
      flute: line(THEME_RISE, { vel: 0.8 }),
      horn: line('o4 g1 | g2 d2 | e1 | b2 > d2 | c2 <a2 | b2 > d2 | c2 e-2 | d2 f2'),
      choir: hold(66, { vel: 0.8 }),
      harp: arpeggio('0 2 3 4 5 6 5 4 3 4 5 6 7 6 5 4', { low: 41, ring: 3, vel: 0.7 }),
      pad: hold(60, { vel: 0.9 }),
      low: groove('R---', 34, { vel: 0.95 }),
      timpani: groove('R....... | R....... | R....... | R....... | R....... | R...R... | R...R.R. | RRRRRRRR', 36, { vel: 0.7 }),
      drums: { crash: 'X...............|................|................|................|................|................|................|................' },
    } },
    { chords: 'C | Bb/C | F/C | C', play: {
      flute: line('o6 e2 d4 c4 | d2. <b-4 | a2 > c2 | c1'),
      harp: arpeggio('0 2 3 4 5 4 3 2', { low: 41, ring: 2 }),
      pad: hold(60, { vel: 0.6 }),
      low: groove('R---', 34, { vel: 0.6 }),
      glitter: line('o6 r1 | r2 f4 d4 | r1 | r4 g4 > c4 e4'),
      drums: { crash: 'x...............|................|................|................' },
    } },
  ],
}

// ---------------------------------------------------------------- 地図（行進）

const MAP_A = 'Dm | Dm | Bb | C | Dm | F | Gm | A'
const MARCH = 'o3 a4 > d4. e8 f8 g8 | a2. f4 | b-4. a8 g4 f4 | g2. e4 | f4. g8 a4 > d4 | c2 <a2 | b-4. a8 g4 b-4 | a2 > c+2'
const MAP: Sheet = {
  bpm: 108, beats: 4, gain: 0.73, loopFrom: 2,
  channels: {
    steps: { voice: 'spiccato', level: 0.808, pan: -0.22, echo: 0.12 },
    bass: { voice: 'pizz', level: 0.498 },
    low: { voice: 'strings', level: 0.351 },
    horn: { voice: 'horn', level: 0.917, pan: 0.16, echo: 0.16 },
    flute: { voice: 'flute', level: 0.828, pan: 0.2, echo: 0.24 },
    violin: { voice: 'violin', level: 0.628, pan: -0.14, echo: 0.2 },
    pad: { voice: 'strings', level: 0.209 },
    harp: { voice: 'harp', level: 0.476, pan: -0.3, echo: 0.25 },
    timpani: { voice: 'timpani', level: 0.535 },
    drums: { voice: 'drums', level: 0.252 },
  },
  sections: [
    { chords: 'Dm | Dm', play: {
      steps: arpeggio('0 2 3 2 4 2 3 2', { low: 50, ring: 0.8 }),
      bass: groove('R..RR.5.', 33),
      timpani: groove('R...5...', 36, { vel: 0.6 }),
      drums: { brush: 'X..xX..xX..xX.xx', kick: 'x.......x.......' },
    } },
    { chords: MAP_A, play: {
      horn: line(MARCH),
      steps: arpeggio('0 2 3 2 4 2 3 2', { low: 50, ring: 0.8 }),
      bass: groove('R..RR.5.', 33),
      low: groove('R---', 33, { vel: 0.7 }),
      pad: hold(57, { vel: 0.5 }),
      timpani: groove('R...5...', 36, { vel: 0.6 }),
      drums: { brush: 'X..xX..xX..xX.xx', kick: 'x.......x.......' },
    } },
    { chords: 'F | C/E | Dm | Am | Bb | F/A | Gm7 | C', play: {
      flute: line('o6 c4. <a8 f4 a4 | g2. > c4 | d4. c8 <a4 f4 | e2. r4 | f4. g8 b-4 > d4 | c4. <b-8 a4 f4 | g4 a8 b-8 > d4 c4 | c2 <g4 e4'),
      horn: line('o4 a2 > c2 | c1 | <a1 | a2 > c2 | d1 | c1 | <b-1 | > c2 <b-2', { vel: 0.6 }),
      harp: arpeggio('0 2 3 4 5 4 3 2', { low: 41, ring: 2 }),
      bass: groove('R...5...', 33, { vel: 0.8 }),
      pad: hold(60, { vel: 0.6 }),
      drums: { shaker: 'x.xxx.xx', kick: 'x...............' },
    } },
    { chords: MAP_A, play: {
      violin: line(MARCH, { up: 12 }),
      horn: line('o4 d1 | d2 f2 | f1 | e1 | a1 | f1 | d2 g2 | e1', { vel: 0.75 }),
      flute: line('o5 r1 | r2 a8 > d8 f8 e8 | d1 | r1 | r1 | r4 f4 c4 d4 | d2 <b-2 | r1', { vel: 0.7 }),
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 3 2 1', { low: 50, ring: 0.8 }),
      bass: groove('R..RR.5.', 33),
      low: groove('R---', 33, { vel: 0.8 }),
      pad: hold(57, { vel: 0.7 }),
      timpani: groove('R...5...|R...5.5.', 36, { vel: 0.7 }),
      drums: { brush: 'X..xX..xX..xX.xx', kick: 'x.......x.......', crash: 'x...............|................|................|................|................|................|................|................' },
    } },
    { chords: 'Bb | C | Dm | Dm/C | Bb | C | Dsus4 | A', play: {
      violin: line(`${ROAD} | > d2 <g4 a4 | e2 a4 > c+4`),
      flute: line(`${ROAD} | > d2 <g4 a4 | e2 a4 > c+4`, { vel: 0.55 }),
      horn: strike('X--.x--.X-------|X-------x-------', 57, { vel: 0.5 }),
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 3 2 1', { low: 46, ring: 0.8 }),
      bass: groove('R.R.R.5.', 33),
      low: groove('R---', 33, { vel: 0.8 }),
      pad: hold(60, { vel: 0.8 }),
      timpani: groove('R....... | R....... | R....... | R....... | R....... | R....... | R...R... | R.R.RRRR', 36, { vel: 0.7 }),
      drums: { brush: 'X..xX..xX..xX.xx', kick: 'x.......x.......' },
    } },
  ],
}

// ---------------------------------------------------------------- 戦闘

const BATTLE_A = 'Am | F | C | G | Am | F | Dm | E'
const FIRST_BEAT = 'X...............|................|................|................|................|................|................|................'
const ROCK: Kit = { kick: 'X.....x.X..x....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', crash: FIRST_BEAT }
const BATTLE: Sheet = {
  bpm: 152, beats: 4, gain: 0.76, loopFrom: 4,
  channels: {
    lead: { voice: 'pulse', level: 0.8, pan: 0.1, echo: 0.22, layers: FAR },
    violin: { voice: 'violin', level: 0.688, pan: -0.16, echo: 0.16, layers: AFAR },
    brass: { voice: 'brass', level: 0.492, pan: 0.24, echo: 0.1, layers: SILENT },
    horn: { voice: 'brass', level: 0.673, pan: 0.1, echo: 0.12, layers: FAR },
    steps: { voice: 'spiccato', level: 0.747, pan: -0.32, layers: FAR },
    bass: { voice: 'bass', level: 0.724, layers: FAR },
    pad: { voice: 'strings', level: 0.186, layers: { thinking: 1.8 } },
    choir: { voice: 'choir', level: 0.224 },
    drums: { voice: 'drums', level: 0.353, layers: SILENT },
    ...SCENE,
  },
  sections: [
    { chords: 'Am | Am | F | G', play: {
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 3 2 1', { low: 57, ring: 0.8 }),
      brass: strike('X..X..X.........|X..X..X...x.x...', 57, { vel: 0.9, gate: 1 }),
      bass: groove('R.......|R.......|RRRRRRRR|RRRRRRRR', 33),
      drums: { crash: 'X...............|................|................|................', tom: '................|................|x..x..x.x..x..x.|x.x.x.x.xxxxxxxx', kick: 'X..X..X.........|X..X..X.........|X.......X.......|X...X...X...X...' },
    } },
    { chords: BATTLE_A, play: {
      lead: line('o5 e4. a8 a4. b8 | > c4. <b8 a4 f4 | g4. e8 g4 > c4 | <b2 g4 d4 | > c4. <b8 a4 e4 | f4. a8 > c4 <a4 | > d4. c8 d4 f4 | e2. r8 <b8'),
      violin: line('o5 e4. a8 a4. b8 | > c4. <b8 a4 f4 | g4. e8 g4 > c4 | <b2 g4 d4 | > c4. <b8 a4 e4 | f4. a8 > c4 <a4 | > d4. c8 d4 f4 | e2. r8 <b8', { vel: 0.7 }),
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 2 3 2', { low: 57, ring: 0.8 }),
      brass: strike('X..X..x.........|................', 57, { vel: 0.7 }),
      bass: groove('RRORRROR', 33),
      pad: hold(60, { vel: 0.6 }),
      drums: ROCK,
      ...SCENE_PLAY,
    } },
    { chords: BATTLE_A, play: {
      lead: line('o5 a8 e8 a8 b8 > c8 <b8 a8 e8 | f8 a8 > c8 d8 e8 c8 <a8 f8 | g8 e8 g8 > c8 e8 d8 c8 <g8 | b8 g8 b8 > d8 g4 d4 | e4. c8 <a4 > c4 | f4. e8 c4 <a4 | > d8 c8 d8 f8 a8 f8 d8 c8 | e4 <b4 g+4 e4'),
      violin: line('o5 c1 | c1 | e1 | d1 | e1 | f1 | f1 | e2 g+2', { vel: 0.6 }),
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 2 3 2', { low: 57, ring: 0.8 }),
      brass: strike('X..X..x.........|..........X.X...', 57, { vel: 0.7 }),
      bass: groove('RRORRROR|RRORRRO5', 33),
      pad: hold(60, { vel: 0.6 }),
      drums: { ...ROCK, kick: 'X.x...x.X.x...x.' },
      ...SCENE_PLAY,
    } },
    { chords: 'Fmaj7 | G | Em7 | Am | Fmaj7 | G | C | E', play: {
      violin: line('o6 c2. <b8 a8 | b2. g4 | g4. a8 b4 > d4 | c2. r8 <a8 | > c4. d8 e4 c4 | d4. <b8 g4 b4 | > c4. d8 e4 g4 | g+2 e4 <b4'),
      lead: line('o5 a2. e4 | d2. d4 | e4. f+8 g4 b4 | a2. r4 | a2 a2 | b2 g2 | g2 > c2 | <b2 b2', { vel: 0.5 }),
      horn: line('o4 r1 | r2 g8 b8 > d4 | <r1 | r2 a8 > c8 e4 | <r1 | r2 g8 b8 > d4 | r1 | <g+4 b4 > e4 <b4'),
      steps: arpeggio('0 2 3 4 3 2 3 4', { low: 53, ring: 0.9 }),
      bass: groove('R--R--5-', 33),
      pad: hold(60, { vel: 0.9 }),
      choir: hold(66, { vel: 0.7 }),
      drums: { kick: 'X.........x.....', snare: '........X.......', hat: 'x...x...x...x...', open: '............x...', crash: FIRST_BEAT },
      ...SCENE_PLAY,
    } },
    { chords: 'Am | Am | Bb | Bb | Am | Am | F | E', play: {
      horn: line('o4 a4. e8 a8 b8 > c4 | <b8 a8 g8 e8 a2 | b-4. f8 b-8 > c8 d4 | c4 <b-4 f2 | a4. e8 a8 b8 > c4 | e4 d4 c4 <a4 | a8 b8 > c8 d8 e8 f8 g8 a8 | g+8 r8 g+8 r8 g+8 g+8 b4'),
      lead: line('o5 r1 | r1 | r1 | r1 | r1 | r1 | a8 b8 > c8 d8 e8 f8 g8 a8 | g+8 r8 g+8 r8 g+8 g+8 b4', { vel: 0.5 }),
      steps: arpeggio('0 1 2 1 0 1 2 1 0 1 2 1 0 1 2 1', { low: 57, ring: 0.8 }),
      bass: groove('R.RR.RO.', 33),
      choir: hold(60, { vel: 0.8 }),
      drums: { kick: 'X..x..x.X..x..x.', tom: 'x..x..x.x..x..x.|x..x..x.x.xx.xx.', snare: '................|................|................|................|................|................|........X.x.X.x.|XxxxXxxxXxxxXXXX', crash: FIRST_BEAT },
      ...SCENE_PLAY,
    } },
  ],
}

// ---------------------------------------------------------------- 強敵（パイプオルガンと金管）

const RIFF = 'o2 e8 e8 r8 e8 b-8 a8 g8 d8'
const ELITE_A = 'Em | Em | C | B | Em | Em | Am | B'
const ELITE_TUNE = 'o4 b4. g8 e4 f+8 g8 | b4. a+8 a4 g4 | g4. e8 c4 d8 e8 | f+2 d+4 f+4 | g4. b8 > e4 d8 c8 | <b4. a8 g4. f+8 | e4. f+8 a4 > c4 | <b2 > d+4 f+4'
const HEAVY: Kit = { kick: 'X..x..X.x.X.....', snare: '....X.......X..o', hat: 'x.x.x.x.x.x.x.x.', crash: FIRST_BEAT }
const ELITE: Sheet = {
  bpm: 138, beats: 4, gain: 0.79, loopFrom: 2,
  channels: {
    organ: { voice: 'organ', level: 0.289, pan: -0.2, echo: 0.14, layers: FAR },
    tune: { voice: 'organ', level: 0.56, pan: 0.05, echo: 0.2, layers: AFAR },
    brass: { voice: 'brass', level: 0.787, pan: 0.18, echo: 0.14, layers: FAR },
    violin: { voice: 'violin', level: 0.657, pan: -0.15, echo: 0.18, layers: AFAR },
    steps: { voice: 'spiccato', level: 0.713, pan: -0.32, layers: FAR },
    bass: { voice: 'bass', level: 0.859, layers: FAR },
    choir: { voice: 'choir', level: 0.413 },
    timpani: { voice: 'timpani', level: 0.594, layers: SILENT },
    drums: { voice: 'drums', level: 0.381, layers: SILENT },
    ...SCENE,
  },
  sections: [
    { chords: 'E5 | E5', play: {
      bass: line(`${RIFF} | ${RIFF}`),
      steps: line(`${RIFF} | ${RIFF}`, { up: 24 }),
      brass: line(`o3 e2 r2 | e2 b4 b-4`, { vel: 0.8 }),
      timpani: groove('R......R|R...RRRR', 36),
      drums: { crash: 'X...............|................', kick: 'X.x...x.X.......', tom: '................|x..x..x.x.xxx.xx' },
    } },
    { chords: ELITE_A, play: {
      brass: line(ELITE_TUNE),
      organ: strike('X..X..X.X..X..X.', 57, { vel: 0.7 }),
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 2 3 2', { low: 52, ring: 0.8 }),
      bass: groove('RR.RO.5R', 28),
      drums: HEAVY,
      ...SCENE_PLAY,
    } },
    { chords: 'C | D | Em | Em | C | D | B | B', play: {
      violin: line('o5 e4. d8 c4 e4 | f+4. e8 d4 a4 | g2. f+8 e8 | b2. r4 | g4. f+8 e4 c4 | a4. g8 f+4 d4 | b4. a8 f+4 d+4 | f+2. r4'),
      brass: line('o4 g1 | a1 | b1 | r8 e8 g8 b8 > e2 | <g1 | a1 | r8 b8 b8 b8 f+2 | r8 b8 b8 b8 > d+2', { vel: 0.7 }),
      organ: hold(60, { vel: 0.8 }),
      steps: arpeggio('0 2 3 4 3 2 3 4', { low: 48, ring: 0.9 }),
      bass: groove('R-R-R-5-', 28),
      drums: { ...HEAVY, snare: '....X.......X...' },
      ...SCENE_PLAY,
    } },
    { chords: ELITE_A, play: {
      tune: line(ELITE_TUNE, { up: 12 }),
      brass: strike('X..X..X.........|................', 57, { vel: 0.7 }),
      steps: arpeggio('0 2 3 2 4 2 3 2 0 2 3 2 4 2 3 2', { low: 52, ring: 0.8 }),
      bass: groove('RR.RO.5R', 28),
      choir: hold(62, { vel: 0.6 }),
      drums: HEAVY,
      ...SCENE_PLAY,
    } },
    { chords: 'Em | F | Em | F | Em | F | C | B', play: {
      choir: line('o4 b1 | > c1 | <b1 | > c1 | e1 | f1 | e2 g2 | f+1'),
      brass: line('o3 e2 r2 | f2 r2 | e2 r2 | f2 r2 | e2 b2 | f2 > c2 | c2 e2 | d+2 f+2', { vel: 0.7 }),
      organ: hold(55, { vel: 0.5 }),
      bass: groove('RR.R.RR.', 28),
      timpani: groove('R..R..R.|R..R..RR', 36),
      drums: { kick: 'X.....x.X.......', tom: '..x..x....x..x..|..x..x....x.xxx.', crash: FIRST_BEAT },
      ...SCENE_PLAY,
    } },
  ],
}

// ---------------------------------------------------------------- 層の主（合唱）

const BOSS: Sheet = {
  bpm: 160, beats: 4, gain: 0.78, loopFrom: 4,
  channels: {
    choir: { voice: 'choir', level: 0.704, echo: 0.16, layers: AFAR },
    organ: { voice: 'organ', level: 0.225, pan: -0.16, layers: FAR },
    brass: { voice: 'brass', level: 0.64, pan: 0.2, echo: 0.12, layers: FAR },
    violin: { voice: 'violin', level: 0.607, pan: -0.14, echo: 0.16, layers: AFAR },
    steps: { voice: 'spiccato', level: 0.689, pan: -0.3, layers: FAR },
    bass: { voice: 'bass', level: 0.793, layers: FAR },
    timpani: { voice: 'timpani', level: 0.6, layers: SILENT },
    gong: { voice: 'gong', level: 0.641, echo: 0.2 },
    drums: { voice: 'drums', level: 0.345, layers: SILENT },
    ...SCENE,
  },
  sections: [
    { chords: 'Dm | Dm/C | Bb | A', play: {
      organ: hold(60, { vel: 1 }),
      choir: line('o5 d1 | d1 | f1 | e1', { vel: 0.7 }),
      bass: groove('R---|R---|R---|RRRR', 26),
      gong: line('o3 d1 | r1 | r1 | r1'),
      timpani: groove('R....... | R...R... | R.R.R.R. | RRRRRRRR', 38),
      drums: { crash: 'X...............|................|................|................', tom: '................|................|................|x.x.x.x.xxxxxxxx' },
    } },
    { chords: 'Dm | Bb | Gm | A | Dm | Bb | Eb | A', play: {
      choir: line('o5 d2. d8 e8 | f2. d4 | g2 b-2 | a2. g4 | f4. e8 d4 a4 | b-2. f4 | g4. f8 e-4 b-4 | a2 c+2'),
      brass: strike('X..X..X.........|............X.X.', 57, { vel: 0.7 }),
      steps: arpeggio('0 1 2 3 2 1 2 3 4 3 2 3 2 1 2 1', { low: 50, ring: 0.8 }),
      bass: groove('RRORRROO', 26),
      organ: hold(57, { vel: 0.6 }),
      drums: { kick: 'X.x.X.x.X.x.X.x.', snare: '....X.......X...', hat: 'xoxoxoxoxoxoxoxo', crash: FIRST_BEAT },
      ...SCENE_PLAY,
    } },
    { chords: 'Bb | C | Dm | Dm | Bb | C | F | A', play: {
      brass: line(`${ROAD} | a4 > c4 f2 | e2 c+2`, { up: -12 }),
      violin: line(`${ROAD} | a4 > c4 f2 | e2 c+2`, { vel: 0.9 }),
      choir: hold(62, { vel: 0.5 }),
      steps: arpeggio('0 2 3 4 3 2 3 4 0 2 3 4 5 4 3 2', { low: 46, ring: 0.8 }),
      bass: groove('RRORRRO5', 26),
      drums: { kick: 'X.....x.X.x.....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', crash: FIRST_BEAT },
      ...SCENE_PLAY,
    } },
    { chords: 'Gm | Gm | Dm | Dm | Eb | Eb | A | A', play: {
      brass: line('o4 g4. b-8 > d4 <b-4 | g2. r4 | f4. a8 > d4 <a4 | f2. r4 | g4. b-8 > e-4 <b-4 | > e-4. f8 g4 b-4 | a2 g2 | e2 c+2'),
      choir: line('o5 r1 | r4 d4 <b-4 g4 | r1 | r4 > d4 <a4 f4 | r1 | r1 | > e2 e2 | c+1', { vel: 0.7 }),
      steps: arpeggio('0 1 2 1 0 1 2 1 0 1 2 1 0 1 2 1', { low: 50, ring: 0.8 }),
      bass: groove('R..R..R.', 26),
      timpani: groove('R..R..R.|R..R..RR', 38),
      organ: hold(55, { vel: 0.5 }),
      drums: { kick: 'X.....X.....X...', tom: '..xx..xx..xx.xxx', crash: FIRST_BEAT, snare: '................|................|................|................|................|................|x...x...x...x...|x.x.x.x.xxxxXXXX' },
      ...SCENE_PLAY,
    } },
    { chords: 'Dm | Am/C | Bb | F/A | Gm | Dm/F | Eb | A', play: {
      choir: line('o4 f4. a8 > d2 | c4. <b-8 a2 | b-4. a8 f4 d4 | c4. f8 a2 | b-4. > c8 d4. e-8 | f4. e8 d4 <a4 | b-4. a-8 g4 e-4 | e2 > c+2'),
      violin: line('o5 f4. a8 > d2 | c4. <b-8 a2 | b-4. a8 f4 d4 | c4. f8 a2 | b-4. > c8 d4. e-8 | f4. e8 d4 <a4 | b-4. a-8 g4 e-4 | e2 c+2', { vel: 0.9 }),
      brass: line('o4 a1 | a1 | f1 | f1 | g1 | a1 | g2 b-2 | a2 g2', { vel: 0.7 }),
      organ: hold(57, { vel: 0.9 }),
      steps: arpeggio('0 2 3 4 3 2 3 4 0 2 3 4 5 4 3 2', { low: 45, ring: 0.8 }),
      bass: groove('RRORRROR', 26),
      timpani: groove('R....... | R....... | R....... | R....... | R....... | R....... | R...R... | RRRRRRRR', 38, { vel: 0.7 }),
      drums: { kick: 'X.....x.X.x.....', snare: '....X.......X...', open: '..x...x...x...x.', crash: 'X...............|................' },
      ...SCENE_PLAY,
    } },
  ],
}

// ---------------------------------------------------------------- 商人

const SHOP_A = 'F | Dm7 | Gm7 | C7 | F | Dm7 | Gm7 C7 | F'
const SHOP_B = 'Bb | Am7 | Gm7 | F | Bb | Am7 D7 | Gm7 | C7'
const SHOP_TUNE = 'o5 c8 f8 a8 f8 > c4 <a4 | f8 a8 > d8 c8 <a4 f4 | g8 b-8 a8 g8 d4 g4 | e8 g8 b-8 g8 > c4 r4 | c8 <a8 f8 a8 > c4 d4 | c8 <a8 f8 a8 d4 f4 | g8 a8 b-8 > d8 c8 <b-8 g8 e8 | f4 a8 > c8 f4 r4'
const SHOP_ANSWER = 'o6 d4. <b-8 f4 b-4 | > c4. <a8 e4 a4 | b-4. g8 d4 g4 | a4 g8 f8 c2 | > d4. e8 f4 d4 | c4 <a4 f+4 a4 | b-4 > d4 c4 <b-4 | g4 b-4 > e4 r4'
const COUNTER: Kit = { wood: 'x...x.x.', shaker: 'o.xoo.xo' }
const SHOP: Sheet = {
  bpm: 112, beats: 4, gain: 0.9, loopFrom: 0,
  channels: {
    ocarina: { voice: 'ocarina', level: 0.812, pan: 0.1, echo: 0.2 },
    celesta: { voice: 'celesta', level: 0.499, pan: 0.26, echo: 0.3 },
    flute: { voice: 'flute', level: 0.644, pan: -0.1, echo: 0.2 },
    bass: { voice: 'bass', level: 0.72 },
    chop: { voice: 'pizz', level: 0.269, pan: -0.28 },
    harp: { voice: 'harp', level: 0.465, pan: -0.3, echo: 0.2 },
    pad: { voice: 'strings', level: 0.148 },
    drums: { voice: 'drums', level: 0.252, pan: 0.2 },
  },
  sections: [
    { chords: SHOP_A, play: { ocarina: line(SHOP_TUNE, { gate: 0.85 }), bass: groove('R...5...', 41), chop: strike('..x...x.', 64), drums: COUNTER } },
    { chords: SHOP_B, play: { flute: line(SHOP_ANSWER), bass: groove('R...5...|R...5.R.', 41), chop: strike('..x...x.', 64), pad: hold(60, { vel: 0.7 }), drums: COUNTER } },
    { chords: SHOP_A, play: { celesta: line(SHOP_TUNE, { up: 12 }), ocarina: line(SHOP_TUNE, { gate: 0.6, vel: 0.6 }), bass: groove('R.R.5.5.', 41), harp: arpeggio('. 2 3 4 . 4 3 2', { low: 53, ring: 1.5 }), drums: COUNTER } },
    { chords: SHOP_B, play: { ocarina: line(SHOP_ANSWER), celesta: line('o6 r2 f8 d8 r4 | r2 e8 c8 r4 | r2 d8 <b-8 r4 | r2 > c8 <a8 r4 | > r2 f8 d8 r4 | r1 | r2 g8 d8 r4 | e8 g8 b-8 g8 > c4 r4', { vel: 0.8 }), bass: groove('R...5...|R...5.R.', 41), chop: strike('..x...x.', 64), pad: hold(60, { vel: 0.8 }), drums: COUNTER } },
  ],
}

// ---------------------------------------------------------------- 焚き火（3 拍子の子守歌）

const REST_A = 'G | D/F# | Em7 | Bm7 | C | G/B | Am7 | D7'
const LULLABY = 'o5 b4. a8 g4 | a2 d4 | g4. f+8 e4 | f+2. | e4. f+8 g4 | b2 g4 | a4. b8 > c4 | <a2.'
const REST: Sheet = {
  bpm: 84, beats: 3, gain: 0.75, loopFrom: 0, loopEnd: 24, // D7から子守歌のGへ。
  channels: {
    harp: { voice: 'harp', level: 0.585, pan: -0.22, echo: 0.28 },
    ocarina: { voice: 'ocarina', level: 0.747, pan: 0.1, echo: 0.3 },
    violin: { voice: 'violin', level: 0.565, pan: -0.16, echo: 0.24 },
    celesta: { voice: 'celesta', level: 0.492, pan: 0.32, echo: 0.4 },
    pad: { voice: 'strings', level: 0.202 },
    low: { voice: 'strings', level: 0.391 },
  },
  sections: [
    { chords: REST_A, play: { ocarina: line(LULLABY), harp: arpeggio('0 2 3 4 3 2', { low: 43, ring: 2 }), pad: hold(59, { vel: 0.5 }) } },
    { chords: 'Em7 | Bm7 | C | G | Am7 | D7 | G | G', play: {
      ocarina: line('o5 b4. > d8 <b4 | a4 f+4 d4 | e4. g8 > c4 | <b2. | > c4. <b8 a4 | f+4. a8 > c4 | <b4. a8 g4 | g2.'),
      harp: arpeggio('0 2 3 4 3 2', { low: 40, ring: 2 }), pad: hold(60, { vel: 0.7 }), low: groove('R--', 40, { vel: 0.6 }),
    } },
    { chords: REST_A, play: {
      violin: line(LULLABY), ocarina: line('o4 g2. | f+2. | g2. | f+2. | g2. | g2. | e2. | f+2.', { vel: 0.6 }),
      celesta: line('o6 r2 d4 | r2 <a4 | > r2 <b4 | r4 f+4 b4 | > r2 e4 | r2 d4 | r2 c4 | <f+4 a4 > c4'),
      harp: arpeggio('0 2 3 4 5 4', { low: 43, ring: 2 }), pad: hold(59, { vel: 0.7 }), low: groove('R--', 40, { vel: 0.6 }),
    } },
    { chords: 'C | G/B | Am7 D7 | G', play: { ocarina: line('o5 e4. g8 > c4 | <b2 g4 | a4. f+4. | g2.'), harp: arpeggio('0 2 3 4 3 2', { low: 43, ring: 2 }), pad: hold(59, { vel: 0.6 }), celesta: line('o6 r2. | r2. | r2. | r4 g4 b4') } },
  ],
}

// ---------------------------------------------------------------- 出来事（何が起きるかわからない）

const EVENT: Sheet = {
  bpm: 72, beats: 4, gain: 0.8, loopFrom: 0,
  channels: {
    celesta: { voice: 'celesta', level: 0.898, pan: 0.14, echo: 0.45 },
    harp: { voice: 'harp', level: 0.627, pan: -0.3, echo: 0.4 },
    pad: { voice: 'strings', level: 0.2 },
    choir: { voice: 'choir', level: 0.173, echo: 0.2 },
    low: { voice: 'strings', level: 0.453 },
    flute: { voice: 'flute', level: 0.551, pan: -0.16, echo: 0.4 },
    gong: { voice: 'gong', level: 0.479, echo: 0.3 },
  },
  sections: [
    { chords: 'Amadd9 | Fmaj7 | Amadd9 | Fmaj7 | Dm7 | Bbmaj7 | Esus4 | E', play: {
      celesta: line('o5 r4 e8 a8 b4 > c8 <b8 | a2. r4 | r4 e8 a8 b4 > e8 d8 | c2. r4 | <a4. f8 d4 f4 | a2 f2 | b2. a4 | g+2. r4'),
      harp: arpeggio('0 . 3 . 5 . 4 .', { low: 41, ring: 3 }),
      pad: hold(57, { vel: 0.7 }),
      low: groove('R---', 29, { vel: 0.6 }),
      gong: line('o2 a1 | r1 | r1 | r1 | r1 | r1 | r1 | r1'),
    } },
    { chords: 'Cmaj7 | Abmaj7 | Cmaj7 | Abmaj7 | Fm | Db | Dm7 | E', play: {
      celesta: line('o5 g4. e8 b4 g4 | g4. e-8 c4 e-4 | g4. b8 > e4 <b4 | > e-2 c2 | <a-4. g8 f4 c4 | f4. a-8 > d-2 | <f4. a8 > d4 c4 | <b2 g+2'),
      flute: line('o5 r1 | r1 | e1 | e-1 | c1 | d-1 | d2 f2 | e1', { vel: 0.8 }),
      harp: arpeggio('0 . 3 4 5 . 4 3', { low: 41, ring: 3 }),
      pad: hold(60, { vel: 0.8 }),
      choir: hold(64, { vel: 0.7 }),
      low: groove('R---', 29, { vel: 0.7 }),
      gong: line('o3 c1 | r1 | r1 | r1 | r1 | r1 | r1 | r1', { vel: 0.7 }),
    } },
  ],
}

// ---------------------------------------------------------------- 旅の結果（歩いた道は初回だけ。主題の山場から主題へ戻る）

const RESULT: Sheet = {
  bpm: 76, beats: 4, gain: 0.8, loopFrom: 8, loopEnd: 16,
  channels: {
    box: { voice: 'musicbox', level: 0.952, pan: 0.1, echo: 0.3 },
    harp: { voice: 'harp', level: 0.642, pan: -0.24, echo: 0.3 },
    pad: { voice: 'strings', level: 0.209 },
    low: { voice: 'strings', level: 0.419 },
    violin: { voice: 'violin', level: 0.54, pan: -0.1, echo: 0.24 },
    flute: { voice: 'flute', level: 0.682, pan: 0.16, echo: 0.28 },
    horn: { voice: 'horn', level: 0.403, pan: 0.26 },
    choir: { voice: 'choir', level: 0.217 },
    timpani: { voice: 'timpani', level: 0.689 },
  },
  sections: [
    { chords: SIGH_CHORDS, play: {
      box: line(SIGH),
      harp: arpeggio('0 . 3 . 4 . 3 .', { low: 41, ring: 3, vel: 0.5 }),
      pad: hold(57, { vel: 0.5 }),
      low: groove('....|....|....|....|R---|R---|R---|R---', 34, { vel: 0.5 }),
    } },
    { chords: RISE_CHORDS, play: {
      flute: line(THEME_RISE),
      violin: line(`o4 g1 | g1 | e1 | g1 | a1 | b1 | > c1 | d1`, { vel: 0.8 }),
      box: line('o6 r1 | r2 d4 <b4 | r1 | r2 b4 > d4 | r1 | r1 | r1 | r1', { vel: 0.7 }),
      harp: arpeggio('0 2 3 4 5 4 3 2', { low: 41, ring: 2.5, vel: 0.62 }),
      pad: hold(60, { vel: 0.8 }),
      choir: hold(64, { vel: 0.6 }),
      low: groove('R---', 34, { vel: 0.8 }),
      horn: line('o4 r1 | r1 | r1 | r1 | c2 f2 | d2 g2 | e-2 a-2 | f2 b-2', { vel: 0.8 }),
      timpani: groove('........|........|........|........|........|........|R...R...|RRRRRRRR', 36, { vel: 0.5 }),
    } },
    { chords: 'C | C', play: {
      flute: line('o6 e1 | ^1'),
      violin: line('o5 g1 | ^1', { vel: 0.8 }),
      harp: arpeggio('0 2 3 4 5 6 7 8 . . . . . . . .', { low: 36, ring: 6 }),
      box: line('o6 r2 g4 > c4 | e1', { vel: 0.8 }),
      pad: hold(60, { vel: 0.9 }),
      choir: hold(64, { vel: 0.7 }),
      horn: line('o4 e1 | ^1'),
      low: groove('R---', 34, { vel: 0.9 }),
      timpani: groove('R...|....', 36, { vel: 0.8 }),
    } },
  ],
}

const SHEETS: Readonly<Record<KvTrack, Sheet>> = { title: TITLE, map: MAP, battle: BATTLE, elite: ELITE, boss: BOSS, shop: SHOP, rest: REST, event: EVENT, result: RESULT }

// ---------------------------------------------------------------- 楽譜を、鳴らす順の音にする

function write(sheet: Sheet): Song {
  const beat = 60 / sheet.bpm
  const bars: Tone[][] = []
  const all: ChordAt[][] = []
  for (const { chords, play } of sheet.sections) {
    const harmony = readChords(chords, sheet.beats)
    all.push(...harmony)
    const first = bars.length
    for (let i = 0; i < harmony.length; i++) bars.push([])
    for (const [channel, part] of Object.entries(play)) {
      if (!sheet.channels[channel]) throw new Error(`楽器の置き場所が無い: ${channel}`)
      if (typeof part === 'function') {
        part(harmony, sheet.beats).forEach((notes, bar) => {
          for (const { at, beats, midi, vel } of notes) bars[first + bar].push({ channel, at: at * beat, seconds: beats * beat, midi, vel })
        })
      } else {
        for (const [drum, rhythm] of Object.entries(part) as [Drum, string][]) {
          harmony.forEach((_, bar) => {
            for (const { at, beats, vel } of hits(rhythm, bar, sheet.beats)) bars[first + bar].push({ channel, at: at * beat, seconds: beats * beat, midi: 60, vel, drum })
          })
        }
      }
    }
  }
  // 人が弾いたような、ごくわずかなばらつき。小節ごとに決まっているので、毎回同じになる。
  bars.forEach((tones, bar) => {
    const random = seededRandom(bar * 131 + 17)
    for (const tone of tones) {
      tone.vel *= 0.94 + random() * 0.12
      if (!tone.drum && tone.at > 0) tone.at += (random() - 0.5) * 0.008
    }
    tones.sort((a, b) => a.at - b.at)
  })
  const { loopFrom, loopEnd = bars.length } = sheet
  if (!(0 <= loopFrom && loopFrom < loopEnd && loopEnd <= bars.length)) throw new RangeError('曲の反復区間が不正です')
  return { bars, harmony: all, barSeconds: beat * sheet.beats, loopFrom, loopEnd,
    channels: sheet.channels, echoSeconds: beat * 0.75, gain: sheet.gain }
}

const written = new Map<KvTrack, Song>()
export function songOf(id: SongId): Song {
  const track = trackOf(id)
  let song = written.get(track)
  if (!song) {
    song = write(SHEETS[track])
    written.set(track, song)
  }
  return id === track ? song : weave(song, id.slice(track.length + 1))
}

/** 通算の小節番号を譜面の位置へ変換する。旅の灯り用の時計は巻き戻さない。 */
export function barAt({ loopFrom, loopEnd }: Song, index: number): number {
  return index < loopEnd ? index : loopFrom + (index - loopEnd) % (loopEnd - loopFrom)
}

/** AudioProvider に渡す曲の形。 */
export function kvTrack(id: SongId) {
  return { id: `kv:${id}`, src: `kv:${id}`, loop: true }
}
