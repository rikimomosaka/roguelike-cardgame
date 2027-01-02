// src/Client/src/v2/audio/cues.ts
// ドットファンタジー（v2）の効果音。名前・従来の音からの読み替え・鳴らし方。
// 昔のゲーム機の矩形波と粗い雑音を芯にして、曲と同じ楽器（竪琴・鈴・金管・太鼓）を重ねる。
import type { AudioCue } from '../../audio/audioEngine'
import type { Synth, Voice } from './synth'
import { midiToFreq } from './tones'

/** v2 の効果音の名前。 */
export type KvCue =
  | 'tap' | 'confirm' | 'back' | 'error' | 'open' | 'close' | 'letter' | 'wipe'
  | 'cardPlay' | 'cardTouch' | 'cardPick' | 'cardDown' | 'draw' | 'shuffle' | 'hit' | 'hitHeavy' | 'block' | 'blocked' | 'justGuard'
  | 'heal' | 'buff' | 'debuff' | 'poison' | 'death' | 'energy' | 'turn' | 'ready'
  | 'victory' | 'defeat' | 'gold' | 'reward' | 'relic' | 'purchase' | 'move' | 'seal'
  | 'upgrade' | 'skill' | 'ultimate' | 'summon' | 'gather' | 'reveal0' | 'reveal1' | 'reveal2' | 'reveal3'
  | 'target' | 'swing' | 'remove'
  | 'brandish' | 'echo' | 'cutin' | 'release' | 'throw' | 'shatter' | 'mix'
  | 'flip' | 'coin' | 'coins' | 'chest' | 'chestOpen' | 'hammer' | 'roll' | 'jackpot' | 'charge'
  | 'tear' | 'unseal' | 'omen' | 'promote' | 'prize'

/** 従来の音（crystal:<id>）の名前を、v2 の効果音へ読み替える（v1 の部品を v2 の中で使った時のため）。 */
const CRYSTAL_TO_KV: Readonly<Record<string, KvCue>> = {
  click: 'tap', confirm: 'confirm', back: 'back', cancel: 'back', error: 'error',
  play: 'cardPlay', draw: 'draw', discard: 'draw', exhaust: 'remove', add: 'draw', shuffle: 'shuffle',
  swing: 'swing', damage: 'hit', partial: 'hit', block: 'blocked', shield: 'block',
  buff: 'buff', debuff: 'debuff', heal: 'heal', recover: 'heal', poison: 'poison', down: 'death',
  energy: 'energy', turn: 'turn', turnEnd: 'turn', ready: 'ready', start: 'confirm', vote: 'confirm',
  reward: 'reward', purchase: 'purchase', move: 'move', upgrade: 'upgrade', remove: 'remove',
  tactical: 'skill', ultimate: 'ultimate', summon: 'summon', potion: 'heal', fire: 'heal',
  victory: 'victory', defeat: 'defeat', clear: 'victory', return: 'reward', retreat: 'defeat',
  legend: 'relic', promote: 'reveal3', luck0: 'reveal0', luck1: 'reveal1', luck2: 'reveal2', luck3: 'reveal3',
  elite: 'hitHeavy', opening: 'turn', reroll: 'shuffle', event: 'open', gauge: 'energy', arm: 'seal',
  trigger: 'seal', reenact: 'cardPlay', finisher: 'hitHeavy', trait: 'buff', support: 'buff', reserve: 'seal',
}

/** 鳴らす音の ID（kv:<名前> か crystal:<名前>）から、v2 の効果音を決める。知らない物は null（鳴らさない）。 */
export function resolveCue(source: string): KvCue | null {
  const [space, rawName] = source.includes(':') ? source.split(':', 2) : ['kv', source]
  const name = rawName.replace(/\.[a-z0-9]+$/i, '')
  if (space === 'kv') return isKvCue(name) ? name : null
  if (space === 'crystal') {
    if (/^combo-\d+$/.test(name)) return 'energy'
    return CRYSTAL_TO_KV[name] ?? null
  }
  return null
}

/** v2 の効果音を AudioProvider の playSe に渡す形にする。 */
export function kvCue(id: KvCue, options: Partial<Omit<AudioCue, 'id' | 'src'>> = {}): AudioCue {
  return { id: `kv:${id}`, src: `kv:${id}`, ...options }
}

/**
 * 効果音ごとの大きさの調整（dB）。従来の音と同じくらいに聞こえるよう、いちばん大きい 0.1 秒を測ってそろえた。
 * 手元の操作は控えめ、当たり・奥義・決着は大きく。
 */
export const CUE_LEVEL: Readonly<Record<KvCue, number>> = {
  tap: 13, confirm: 0, back: 5, error: 5, open: 7, close: 8, letter: 20, wipe: 5, cardPlay: 15, draw: 18, shuffle: 13, target: 16,
  cardTouch: 14, cardPick: 14, cardDown: 6,
  swing: 16, hit: 0, hitHeavy: -2, block: 4, blocked: 13, justGuard: 9, heal: -5, buff: 2, debuff: 8, poison: 12, death: 0,
  energy: 1, turn: -3, ready: 5, skill: -3, ultimate: -5, summon: 0, gather: 8, victory: -5, defeat: 1,
  gold: 9, reward: -2, relic: 0, purchase: 6, move: -1, seal: -1, upgrade: 0, remove: 10,
  reveal0: 5, reveal1: 2, reveal2: 0, reveal3: -1,
  brandish: 14, echo: 1, cutin: -3, release: -5, throw: 16, shatter: 10, mix: -1,
  flip: 11, coin: 7, coins: 13, chest: -3, chestOpen: -3, hammer: 1, roll: -2, jackpot: -5, charge: -2,
  tear: 12, unseal: 0, omen: 5, promote: -3, prize: -2,
}

const isKvCue = (name: string): name is KvCue => Object.hasOwn(CUE_LEVEL, name)

/** 長調の 5 音（飛んで入る金貨）。 */
const FIVE_STEPS = [0, 2, 4, 7, 9]
/** 飛んで入る金貨の、index 枚目の高さ（半音）。1 オクターブ下から上って、いつもの高さで止まる。 */
export const coinLift = (index: number) => Math.min(0, FIVE_STEPS[index % 5] + 12 * Math.floor(index / 5) - 12)

/** 長調の音階（ドレミファソラシ）。コンボの音は、この上を 1 つずつ上る。 */
const SCALE = [0, 2, 4, 5, 7, 9, 11]
/** コンボの 1 枚目の高さ（MIDI）と、音が上がるのをやめる枚数（2 オクターブ上のド）。 */
const COMBO_FROM = 72
const COMBO_TOP = 15
/** 音階の up 段目の高さ（MIDI。0 段目 = コンボの 1 枚目）。 */
const onScale = (up: number) => COMBO_FROM + SCALE[up % 7] + 12 * Math.floor(up / 7)
/** コンボの count 枚目の、音階の段。 */
const comboStep = (count: number) => Math.min(COMBO_TOP, Math.max(1, Math.floor(count))) - 1
/** コンボの count 枚目の音の高さ（MIDI）。1 枚ごとに隣の音へ上り、途中の音を飛ばさない。 */
export const comboTone = (count: number) => onScale(comboStep(count))
/** 音階のそれぞれの音に付ける和音の、根の音（ド・ファ・ソの、明るい 3 つの和音だけ）。 */
const HARMONY = [0, 4, 0, 3, 0, 3, 4]

/**
 * コンボの音。1 枚つなぐごとに、長調の音階を 1 音ずつ上る。つながるほど音が厚くなり（重ねる音も、一緒に 1 つずつ上る）、
 * 3・5・7・10 枚目の節目では、太鼓と和音で盛り上げる。
 */
export function playCombo(synth: Synth, out: AudioNode, t: number, combo: number) {
  const count = Math.max(1, Math.floor(combo))
  const step = comboStep(count)
  const midi = comboTone(count)
  const note = (tone: number, delay = 0, vel = 0.5) => synth.note(out, 'celesta', t + delay, 0.5, Math.min(108, tone), vel)
  synth.chip(out, t, { from: midiToFreq(midi), dur: 0.2, vel: 0.16, hold: 0.03 })
  note(midi)
  // 重ねるのは、同じ音階の 3 つ目の音と、1 オクターブ上。
  if (count >= 3) note(onScale(step + 2), 0.045, 0.32)
  if (count >= 5) {
    note(midi + 12, 0.09, 0.32)
    synth.note(out, 'bell', t + 0.03, 0.5, Math.min(103, midi + 12), 0.14)
    synth.drum(out, 'kick', t, 0.34, 1.3)
  }
  if (count >= 7) synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 2600, to: 400, dur: 0.24, vel: 0.12 })
  // 節目: 和音が一度に開く。
  if (count !== 3 && count !== 5 && count !== 7 && count < 10) return
  const level = count >= 10 ? 4 : count >= 7 ? 3 : count >= 5 ? 2 : 1
  const chord = [0, 2, 4].map(up => SCALE[(HARMONY[step % 7] + up) % 7])
  /** 和音の音（12 で割った余りが、ドを 0 とする音の名前）を、top から下へ many 個。低い方から並べる。 */
  const voicing = (top: number, many: number) => {
    const tones: number[] = []
    for (let at = top; tones.length < many; at--) if (chord.includes(at % 12)) tones.unshift(at)
    return tones
  }
  synth.drum(out, 'kick', t, 0.4 + level * 0.12)
  // 金管は、コンボの音をいちばん上に置いた和音。竪琴は、その 1 オクターブ上まで駆け上がる。
  for (const tone of voicing(midi - 12, 4)) synth.note(out, 'brass', t + 0.02, 0.16 + level * 0.07, tone, 0.08 + level * 0.03)
  voicing(Math.min(103, midi + 12), level * 2).forEach((tone, i) => synth.note(out, 'harp', t + 0.05 + i * 0.03, 0.5, tone, 0.2))
  if (level >= 3) synth.drum(out, 'crash', t, 0.06 + level * 0.03)
}

/** lift = 高さを何半音上げるか（続けて鳴らす金貨・槌・裂ける箔と、手札の札に触れる・持ち上げる音だけが使う）。 */
export function playCue(synth: Synth, out: AudioNode, t: number, cue: KvCue, lift = 0) {
  /** 矩形波で 1 音。 */
  const beep = (delay: number, midi: number, dur: number, vel: number, hold = dur * 0.4) => synth.chip(out, t + delay, { from: midiToFreq(midi), dur, vel, hold })
  /** 楽器で順に弾く。 */
  const run = (voice: Voice, delay: number, step: number, midis: readonly number[], vel: number, seconds: number) => {
    midis.forEach((midi, i) => synth.note(out, voice, t + delay + i * step, seconds, midi, vel))
  }
  const chord = (voice: Voice, delay: number, seconds: number, midis: readonly number[], vel: number) => {
    for (const midi of midis) synth.note(out, voice, t + delay, seconds, midi, vel)
  }
  /** 体が光の粒になって散る（集まる）音。細かい音が、下がっていく（上がっていく）。 */
  const dots = (count: number, seconds: number, from: number, to: number, vel: number) => {
    for (let i = 0; i < count; i++) {
      const u = i / count
      const at = seconds * u + Math.random() * 0.03
      const pitch = from * Math.pow(to / from, u) * (0.8 + Math.random() * 0.45)
      synth.chip(out, t + at, { wave: i % 3 ? 'pulse' : 'square', from: pitch, to: pitch * (to < from ? 0.8 : 1.25), dur: 0.05, vel: vel * (1 - 0.6 * u) })
    }
  }
  switch (cue) {
    // ---- 手元の操作
    case 'tap': synth.chip(out, t, { from: 1245, dur: 0.045, vel: 0.2, hold: 0.012 }); return
    case 'letter': synth.chip(out, t, { wave: 'square', from: 540 + Math.random() * 90, dur: 0.022, vel: 0.12 }); return
    case 'confirm': beep(0, 76, 0.06, 0.24, 0.04); beep(0.055, 83, 0.2, 0.26, 0.05); synth.note(out, 'celesta', t + 0.055, 0.4, 83, 0.24); return
    case 'back': beep(0, 76, 0.05, 0.2, 0.03); beep(0.05, 69, 0.13, 0.2, 0.04); return
    case 'error': for (const at of [0, 0.1]) synth.chip(out, t + at, { wave: 'square', from: 156, to: 139, dur: 0.085, vel: 0.24, hold: 0.06 }); return
    case 'open': [72, 76, 79, 84].forEach((midi, i) => beep(i * 0.024, midi, 0.05, 0.14, 0.02)); synth.noise(out, t, { from: 1200, to: 4200, dur: 0.12, vel: 0.06 }); return
    case 'close': [84, 79, 76, 72].forEach((midi, i) => beep(i * 0.022, midi, 0.045, 0.12, 0.018)); synth.noise(out, t, { from: 3800, to: 900, dur: 0.12, vel: 0.05 }); return
    // 景色が四角く崩れて、次の景色に組み替わる。
    case 'wipe': synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 3600, to: 500, dur: 0.42, vel: 0.16, rise: 0.12 }); dots(14, 0.32, 1500, 380, 0.05); return
    case 'target': synth.chip(out, t, { wave: 'triangle', from: 1568, to: 1760, dur: 0.04, vel: 0.26 }); return
    // ---- カード（紙の札の音。短く乾いた雑音が芯で、音程のある音は重ねない。使った時の音程は、コンボの音が受け持つ）
    // 札を出す: 手から滑り出て（シュッ）、卓に置かれる（パシッ）。
    case 'cardPlay':
      synth.noise(out, t, { from: 1100, to: 5200, q: 1.2, dur: 0.13, vel: 0.26, rise: 0.06 })
      synth.noise(out, t + 0.115, { grain: 'crunch', type: 'highpass', from: 2600, dur: 0.035, vel: 0.13, rise: 0.002 })
      synth.drum(out, 'wood', t + 0.115, 0.06, 0.85)
      synth.chip(out, t + 0.115, { wave: 'triangle', from: 250, to: 150, dur: 0.06, vel: 0.1 })
      return
    // 札の面を指が擦る（手札の上をなぞると、続けて鳴る。lift で、札の場所ごとに高さを変える）。
    // 触れた瞬間の軽い当たり → 擦る（シャ）→ 返す（カ）。紙の雑音だけで作り、音程の付く物（木の芯・矩形波・狭い帯）は使わない。
    case 'cardTouch': {
      const up = 2 ** (lift / 12)
      synth.noise(out, t, { type: 'highpass', from: 3200 * up, dur: 0.012, vel: 0.08, rise: 0.001 })
      synth.noise(out, t, { from: 900 * up, q: 0.8, dur: 0.02, vel: 0.06, rise: 0.002 })
      synth.noise(out, t, { grain: 'paper', from: 3800 * up, to: 5600 * up, q: 0.6, dur: 0.05, vel: 0.12, rise: 0.012 })
      synth.noise(out, t + 0.038, { grain: 'paper', from: 5200 * up, to: 3400 * up, q: 0.7, dur: 0.042, vel: 0.08, rise: 0.006 })
      return
    }
    // 札を持ち上げる: 紙が長めに擦れて上がり（シャッ）、指から縁が離れる（カ）。触れる音と同じ紙の雑音で作る。
    case 'cardPick': {
      const up = 2 ** (lift / 12)
      synth.noise(out, t, { grain: 'paper', from: 1900 * up, to: 5200 * up, q: 0.7, dur: 0.085, vel: 0.25, rise: 0.035 })
      synth.noise(out, t + 0.06, { grain: 'paper', from: 4200 * up, to: 3000 * up, q: 0.7, dur: 0.035, vel: 0.16, rise: 0.002 })
      return
    }
    // 札を手札へ戻して置く: 低く短い、紙の当たり（トン）。
    case 'cardDown':
      synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 1800, to: 500, dur: 0.06, vel: 0.3, rise: 0.002 })
      synth.noise(out, t, { type: 'highpass', from: 4200, dur: 0.018, vel: 0.1, rise: 0.002 })
      synth.chip(out, t, { wave: 'sine', from: 210, to: 120, dur: 0.05, vel: 0.2 })
      return
    // 山から札が滑り出て（シャッ）、縁が軽くはじける。
    case 'draw':
      synth.noise(out, t, { from: 2400, to: 5800, q: 1.1, dur: 0.075, vel: 0.2, rise: 0.02 })
      synth.noise(out, t + 0.06, { grain: 'crunch', type: 'highpass', from: 3600, dur: 0.02, vel: 0.1, rise: 0.002 })
      synth.drum(out, 'wood', t + 0.06, 0.05, 1.6)
      return
    case 'shuffle': for (let i = 0; i < 6; i++) synth.noise(out, t + i * 0.042, { from: 2600 + i * 260, to: 5200, dur: 0.05, vel: 0.18, rise: 0.008 }); return
    case 'remove': synth.noise(out, t, { grain: 'crunch', type: 'highpass', from: 1200, to: 4800, dur: 0.42, vel: 0.12, rise: 0.05 }); dots(9, 0.3, 900, 260, 0.09); return
    // ---- 戦い
    case 'swing': synth.noise(out, t, { from: 500, to: 3800, q: 1.4, dur: 0.15, vel: 0.34, rise: 0.07 }); return
    case 'hit':
      synth.drum(out, 'kick', t, 0.5, 1.25)
      synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 5200, to: 500, dur: 0.17, vel: 0.42 })
      synth.chip(out, t, { wave: 'square', from: 330, to: 70, dur: 0.12, vel: 0.24 })
      return
    case 'hitHeavy':
      synth.drum(out, 'kick', t, 0.9)
      synth.drum(out, 'tom', t + 0.02, 0.5, 0.7)
      synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 6000, to: 240, dur: 0.42, vel: 0.56 })
      synth.chip(out, t, { wave: 'square', from: 260, to: 38, dur: 0.3, vel: 0.3 })
      synth.drum(out, 'crash', t, 0.16, 0.8)
      return
    // 盾を張る: 金属が重なって閉じる。
    case 'block': beep(0, 79, 0.05, 0.16, 0.03); beep(0.05, 86, 0.16, 0.18, 0.04); synth.note(out, 'bell', t + 0.05, 0.3, 86, 0.2); synth.noise(out, t, { type: 'highpass', from: 5200, dur: 0.05, vel: 0.08 }); return
    // 防いだ: 割れずに、高く鳴る。
    case 'blocked':
      synth.chip(out, t, { wave: 'square', from: 2093, dur: 0.06, vel: 0.16, hold: 0.015 })
      synth.chip(out, t, { wave: 'sine', from: 2793, dur: 0.24, vel: 0.16 })
      synth.chip(out, t, { wave: 'sine', from: 4186, dur: 0.16, vel: 0.1 })
      synth.noise(out, t, { grain: 'crunch', type: 'highpass', from: 3000, dur: 0.05, vel: 0.2 })
      return
    // ジャストガード: 刃を弾く、短く澄んだ金属の音（キン）。当たりの一瞬の雑音の後に、整数倍からずらした高い正弦波が 3 つ、上の音ほど早く消える。
    // 防いだ音（blocked）より高く、粗い雑音と低い音を混ぜない。0.4 秒までに鳴り終わる。
    case 'justGuard':
      synth.noise(out, t, { type: 'highpass', from: 6800, dur: 0.018, vel: 0.2, rise: 0.001 })
      synth.chip(out, t, { wave: 'triangle', from: 3729, to: 3520, dur: 0.03, vel: 0.16 })
      synth.chip(out, t, { wave: 'sine', from: 3520, dur: 0.38, vel: 0.22, hold: 0.02 })
      synth.chip(out, t, { wave: 'sine', from: 5274, dur: 0.26, vel: 0.14, hold: 0.01 })
      synth.chip(out, t, { wave: 'sine', from: 7459, dur: 0.14, vel: 0.09 })
      return
    case 'heal': run('celesta', 0, 0.055, [84, 88, 91, 96], 0.42, 0.5); run('harp', 0, 0.055, [72, 76, 79, 84], 0.3, 0.5); return
    case 'buff': [69, 73, 76, 81].forEach((midi, i) => beep(i * 0.045, midi, i === 3 ? 0.2 : 0.06, 0.18, i === 3 ? 0.08 : 0.03)); synth.note(out, 'celesta', t + 0.135, 0.4, 93, 0.24); return
    case 'debuff': [64, 60, 56].forEach((midi, i) => synth.chip(out, t + i * 0.075, { from: midiToFreq(midi), to: midiToFreq(midi - 3), dur: i === 2 ? 0.24 : 0.09, vel: 0.2, hold: 0.04 })); return
    case 'poison': for (let i = 0; i < 5; i++) { const from = 190 + Math.random() * 160; synth.chip(out, t + i * 0.055, { wave: 'sine', from, to: from * 2.4, dur: 0.055, vel: 0.34 }) } return
    case 'death':
      synth.drum(out, 'kick', t, 0.6, 0.8)
      synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 5000, to: 160, dur: 0.75, vel: 0.4 })
      dots(26, 0.62, 1700, 120, 0.16)
      return
    case 'energy': synth.chip(out, t, { wave: 'triangle', from: 988, to: 1319, dur: 0.05, vel: 0.2 }); synth.note(out, 'celesta', t + 0.02, 0.6, 88, 0.42); return
    case 'turn':
      for (let i = 0; i < 3; i++) synth.drum(out, 'brush', t + i * 0.07, 0.3 + i * 0.12)
      synth.drum(out, 'kick', t + 0.21, 0.6)
      chord('horn', 0.21, 0.36, [60, 67, 72], 0.26)
      return
    case 'ready': beep(0, 79, 0.05, 0.18, 0.03); beep(0.06, 84, 0.14, 0.2, 0.05); synth.drum(out, 'wood', t, 0.24, 0.9); return
    case 'seal': synth.drum(out, 'kick', t, 0.6, 1.1); synth.chip(out, t, { wave: 'square', from: 420, to: 105, dur: 0.09, vel: 0.2 }); synth.note(out, 'celesta', t + 0.05, 0.3, 81, 0.24); return
    // 戦技: 駆け上がって、短く決める。
    case 'skill':
      synth.noise(out, t, { from: 400, to: 5200, q: 1.2, dur: 0.24, vel: 0.24, rise: 0.17 })
      ;[69, 72, 76, 81].forEach((midi, i) => beep(i * 0.045, midi, 0.07, 0.16, 0.03))
      chord('brass', 0.2, 0.2, [57, 64, 69, 76], 0.24)
      synth.drum(out, 'kick', t + 0.2, 0.7)
      return
    // 奥義の名乗り: 光を吸い込むように太鼓をため、金管の和音で姿が割り込む。その後は、放つ瞬間（release）まで上りつめていく。
    case 'ultimate':
      for (let i = 0; i < 6; i++) synth.note(out, 'timpani', t + i * 0.045, 0.2, 38, 0.24 + i * 0.09)
      synth.noise(out, t, { from: 200, to: 5600, dur: 0.3, vel: 0.24, rise: 0.27 })
      synth.drum(out, 'kick', t + 0.28, 1)
      synth.drum(out, 'crash', t + 0.28, 0.4)
      synth.note(out, 'timpani', t + 0.28, 0.9, 38, 0.8)
      chord('brass', 0.28, 0.5, [50, 57, 62, 65, 69], 0.3)
      chord('choir', 0.3, 1.1, [62, 65, 69, 74], 0.26)
      run('harp', 0.44, 0.05, [62, 65, 69, 74, 77, 81, 86, 89, 93, 98, 101], 0.2, 0.6)
      for (let i = 0; i < 9; i++) synth.drum(out, 'brush', t + 0.86 + i * 0.055, 0.16 + i * 0.05)
      synth.noise(out, t + 0.84, { from: 300, to: 7000, dur: 0.52, vel: 0.2, rise: 0.48 })
      return
    // 奥義を放つ: 低い爆発の上に、明るい和音がひらく。
    case 'release':
      synth.drum(out, 'kick', t, 1, 0.8)
      synth.drum(out, 'tom', t + 0.03, 0.8, 0.6)
      synth.drum(out, 'crash', t, 0.5, 0.9)
      synth.noise(out, t, { grain: 'crunch', type: 'lowpass', from: 7000, to: 120, dur: 0.95, vel: 0.5 })
      synth.chip(out, t, { wave: 'square', from: 220, to: 30, dur: 0.5, vel: 0.3 })
      synth.note(out, 'timpani', t, 1.1, 38, 0.9)
      chord('brass', 0.02, 0.7, [50, 57, 62, 66, 69, 74], 0.3)
      chord('choir', 0.02, 1.1, [66, 69, 74, 78], 0.3)
      run('harp', 0.08, 0.03, [74, 78, 81, 86, 90, 93, 98], 0.24, 0.9)
      synth.note(out, 'bell', t + 0.3, 1.2, 98, 0.24)
      return
    // 奥義が使えるようになった: 光が駆け上がって、鐘が 1 つ鳴る。
    case 'charge':
      run('harp', 0, 0.045, [62, 69, 74, 78, 81, 86, 90], 0.34, 0.7)
      synth.noise(out, t, { from: 900, to: 5600, dur: 0.32, vel: 0.08, rise: 0.28 })
      chord('brass', 0.32, 0.26, [62, 69, 74, 78], 0.13)
      synth.note(out, 'bell', t + 0.32, 1, 93, 0.3)
      beep(0.32, 86, 0.18, 0.12, 0.05)
      return
    // 名乗りの帯が走る。
    case 'cutin':
      synth.noise(out, t, { from: 700, to: 7600, q: 1.3, dur: 0.2, vel: 0.32, rise: 0.13 })
      synth.chip(out, t + 0.1, { wave: 'square', from: 1760, to: 2637, dur: 0.12, vel: 0.08 })
      synth.drum(out, 'kick', t + 0.12, 0.5, 1.2)
      return
    // 武器を構える。
    case 'brandish':
      synth.noise(out, t, { from: 1400, to: 5200, q: 1.8, dur: 0.12, vel: 0.24, rise: 0.05 })
      synth.chip(out, t + 0.07, { wave: 'sine', from: 3136, to: 3520, dur: 0.16, vel: 0.08 })
      return
    // 残光: 光の残りが、もう一度形になる（音が逆さまに吸い込まれて、澄んだ音で鳴る）。
    case 'echo':
      synth.noise(out, t, { from: 5200, to: 900, q: 1.5, dur: 0.16, vel: 0.16, rise: 0.14 })
      for (const [i, midi] of [86, 93, 98].entries()) {
        synth.chip(out, t + 0.05 + i * 0.03, { wave: 'triangle', from: midiToFreq(midi - 12), to: midiToFreq(midi), dur: 0.09, vel: 0.14 })
        synth.note(out, 'celesta', t + 0.1 + i * 0.035, 0.5, midi, 0.3)
      }
      return
    // ---- 品
    case 'throw': synth.noise(out, t, { from: 600, to: 2800, q: 1.6, dur: 0.24, vel: 0.26, rise: 0.09 }); synth.chip(out, t, { wave: 'triangle', from: 440, to: 988, dur: 0.2, vel: 0.12 }); return
    case 'shatter':
      synth.noise(out, t, { grain: 'crunch', type: 'highpass', from: 2400, to: 6800, dur: 0.2, vel: 0.34 })
      for (let i = 0; i < 6; i++) synth.chip(out, t + i * 0.022, { wave: 'sine', from: 2200 + Math.random() * 2600, dur: 0.08, vel: 0.1 })
      return
    case 'mix':
      for (let i = 0; i < 6; i++) { const from = 260 + i * 60 + Math.random() * 80; synth.chip(out, t + i * 0.05, { wave: 'sine', from, to: from * 2.2, dur: 0.06, vel: 0.3 }) }
      run('celesta', 0.3, 0.05, [79, 83, 86, 91], 0.4, 0.6)
      synth.noise(out, t + 0.28, { type: 'highpass', from: 5200, dur: 0.14, vel: 0.06 })
      return
    case 'summon':
      dots(16, 0.42, 260, 1900, 0.09)
      chord('choir', 0.1, 0.8, [62, 69, 74, 78], 0.2)
      run('harp', 0.06, 0.05, [62, 66, 69, 74, 78, 81, 86], 0.34, 0.8)
      synth.note(out, 'bell', t + 0.46, 0.8, 90, 0.24)
      return
    // 光の粒が集まって、形になる。
    case 'gather': synth.noise(out, t, { grain: 'crunch', type: 'bandpass', from: 500, to: 3200, dur: 0.5, vel: 0.12, rise: 0.4 }); dots(20, 0.46, 220, 1700, 0.09); return
    // ---- 決着
    case 'victory':
      for (const [at, notes, seconds] of [[0, [60, 64, 67, 72], 0.09], [0.13, [60, 64, 67, 72], 0.09], [0.26, [60, 65, 69, 72], 0.26], [0.58, [58, 65, 70, 74], 0.26], [0.9, [60, 67, 72, 76, 79], 1.3]] as const) {
        chord('brass', at, seconds, notes, 0.26)
        synth.drum(out, 'brush', t + at, 0.5)
      }
      synth.drum(out, 'kick', t + 0.9, 0.9)
      synth.drum(out, 'crash', t + 0.9, 0.36)
      synth.note(out, 'timpani', t + 0.9, 1, 36, 0.7)
      run('harp', 0.95, 0.05, [72, 76, 79, 84, 88, 91, 96], 0.3, 1)
      return
    case 'defeat':
      for (const [at, notes, seconds] of [[0, [62, 65, 69], 0.4], [0.42, [60, 64, 67], 0.4], [0.84, [58, 62, 65], 0.5], [1.38, [50, 57, 62, 65], 1.6]] as const) chord('strings', at, seconds, notes, 0.34)
      run('musicbox', 0, 0.42, [81, 79, 77], 0.36, 0.6)
      synth.note(out, 'gong', t + 1.38, 2.2, 50, 0.4)
      return
    // ---- 旅
    case 'gold': [88, 93, 91, 96].forEach((midi, i) => { beep(i * 0.04, midi, i === 3 ? 0.18 : 0.045, 0.12, 0.02); synth.noise(out, t + i * 0.04, { type: 'highpass', from: 6500, dur: 0.025, vel: 0.06 }) }); return
    case 'coin': beep(0, 95 + lift, 0.04, 0.14, 0.015); beep(0.045, 100 + lift, 0.2, 0.14, 0.03); synth.noise(out, t, { type: 'highpass', from: 6500, dur: 0.02, vel: 0.08 }); return
    // 金貨がじゃらじゃらと降る。
    case 'coins':
      for (let i = 0; i < 18; i++) {
        const at = i * 0.045 + Math.random() * 0.03
        const midi = [88, 91, 93, 96, 98, 100][Math.floor(Math.random() * 6)]
        beep(at, midi, 0.07, 0.09, 0.012)
        synth.noise(out, t + at, { type: 'highpass', from: 6800, dur: 0.02, vel: 0.05 })
      }
      return
    // 宝箱が、中から押されて鳴る。
    case 'chest':
      for (const [i, at] of [0, 0.12, 0.21].entries()) {
        synth.drum(out, 'tom', t + at, 0.34 + i * 0.12, 0.8 + i * 0.12)
        synth.noise(out, t + at, { grain: 'crunch', type: 'bandpass', from: 420, to: 260, dur: 0.09, vel: 0.2 })
      }
      return
    // 留め金が外れて、ふたが開き、光がこぼれる。
    case 'chestOpen':
      synth.chip(out, t, { wave: 'square', from: 1568, dur: 0.03, vel: 0.14 })
      synth.drum(out, 'wood', t, 0.4, 0.8)
      synth.noise(out, t + 0.03, { grain: 'crunch', type: 'bandpass', from: 300, to: 900, dur: 0.26, vel: 0.16, rise: 0.1 })
      synth.drum(out, 'kick', t + 0.2, 0.7)
      run('harp', 0.2, 0.035, [60, 64, 67, 71, 74, 79, 83, 86, 91], 0.34, 1)
      chord('choir', 0.22, 0.9, [67, 71, 74, 79], 0.18)
      return
    // 槌を 1 度打つ。
    case 'hammer':
      synth.drum(out, 'kick', t, 0.6, 1.4)
      synth.chip(out, t, { wave: 'square', from: midiToFreq(88 + lift), to: midiToFreq(87 + lift), dur: 0.06, vel: 0.16 })
      synth.note(out, 'bell', t, 0.4, 88 + lift, 0.42)
      synth.noise(out, t, { grain: 'crunch', type: 'highpass', from: 2600, dur: 0.08, vel: 0.3 })
      return
    // くじの太鼓。
    case 'roll': for (let i = 0; i < 20; i++) synth.drum(out, 'brush', t + i * 0.042, 0.1 + i * 0.022); synth.noise(out, t, { from: 300, to: 3600, dur: 0.84, vel: 0.1, rise: 0.8 }); return
    // 大当たり: 鐘と金管がいっせいに鳴り、金の音が降ってくる。
    case 'jackpot':
      synth.drum(out, 'kick', t, 1, 0.9)
      synth.drum(out, 'crash', t, 0.44)
      synth.note(out, 'timpani', t, 1.2, 36, 0.8)
      for (const [at, notes, seconds] of [[0, [60, 64, 67, 72], 0.12], [0.16, [60, 64, 67, 72], 0.1], [0.28, [62, 67, 71, 74], 0.14], [0.44, [64, 67, 72, 76, 79], 1.1]] as const) chord('brass', at, seconds, notes, 0.26)
      synth.drum(out, 'kick', t + 0.44, 0.9)
      synth.drum(out, 'crash', t + 0.44, 0.34)
      chord('choir', 0.44, 1.2, [67, 72, 76, 79], 0.26)
      for (let i = 0; i < 22; i++) synth.note(out, i % 3 ? 'celesta' : 'bell', t + 0.44 + i * 0.045, 0.6, [96, 91, 88, 84, 100, 95, 91][i % 7], i % 3 ? 0.26 : 0.12)
      return
    // 宝箱からエピックの品が出た: 明るい和音が 1 度だけひらく（大当たり jackpot より、短く軽い）。
    case 'prize':
      synth.drum(out, 'kick', t, 0.8)
      synth.drum(out, 'crash', t, 0.22)
      chord('brass', 0.02, 0.44, [60, 67, 72, 76], 0.24)
      chord('choir', 0.04, 0.9, [67, 72, 76, 79], 0.2)
      run('harp', 0.06, 0.034, [72, 76, 79, 84, 88, 91, 96], 0.3, 0.9)
      synth.note(out, 'bell', t + 0.32, 1.1, 96, 0.28)
      return
    case 'purchase': synth.drum(out, 'wood', t, 0.36, 1.2); [91, 96].forEach((midi, i) => beep(0.05 + i * 0.05, midi, i ? 0.18 : 0.05, 0.13, 0.025)); chord('celesta', 0.1, 0.4, [84, 88], 0.2); return
    case 'reward': run('harp', 0, 0.04, [72, 76, 79, 84], 0.4, 0.6); synth.note(out, 'celesta', t + 0.16, 0.6, 96, 0.3); return
    case 'relic':
      run('harp', 0, 0.05, [67, 71, 74, 78, 83, 86, 90], 0.36, 1)
      chord('choir', 0.12, 0.9, [67, 71, 74, 78], 0.14)
      synth.note(out, 'bell', t + 0.36, 1, 91, 0.3)
      return
    case 'move': synth.drum(out, 'tom', t, 0.3, 1.2); synth.drum(out, 'tom', t + 0.12, 0.36, 1); synth.chip(out, t + 0.12, { wave: 'triangle', from: 523, to: 784, dur: 0.08, vel: 0.2 }); return
    // 鍛える: 槌を 2 度打って、火花が上がる。
    case 'upgrade':
      for (const at of [0, 0.16]) {
        synth.chip(out, t + at, { wave: 'square', from: 1318, dur: 0.05, vel: 0.14 })
        synth.note(out, 'bell', t + at, 0.3, 88, 0.36)
        synth.noise(out, t + at, { grain: 'crunch', type: 'highpass', from: 2600, dur: 0.07, vel: 0.24 })
      }
      run('celesta', 0.32, 0.05, [81, 85, 88, 93], 0.34, 0.6)
      return
    // ---- カードパック
    // 箔が、少し裂ける（裂け進むほど、高く鳴らす）。
    case 'tear': {
      const up = 2 ** (lift / 12)
      synth.noise(out, t, { grain: 'crunch', type: 'bandpass', from: 1500 * up, to: 3200 * up, q: 0.9, dur: 0.08, vel: 0.32, rise: 0.008 })
      synth.noise(out, t, { type: 'highpass', from: 5600, dur: 0.035, vel: 0.12 })
      return
    }
    // 封が切れて、口から光と風があふれる。
    case 'unseal':
      synth.drum(out, 'kick', t, 0.4, 1.3)
      synth.noise(out, t, { grain: 'crunch', type: 'highpass', from: 2200, to: 6400, dur: 0.16, vel: 0.2 })
      synth.noise(out, t + 0.03, { from: 700, to: 5200, dur: 0.34, vel: 0.14, rise: 0.08 })
      run('harp', 0.02, 0.028, [67, 71, 74, 79, 83, 86], 0.3, 0.7)
      synth.note(out, 'bell', t + 0.18, 0.8, 91, 0.16)
      return
    // よい札が、めくれる途中で止まって、光をためる（どれだけよいかは、まだ分からない）。
    case 'omen':
      synth.noise(out, t, { from: 260, to: 4200, dur: 0.62, vel: 0.12, rise: 0.56 })
      ;[67, 71, 74, 78, 79, 83, 86, 90, 91].forEach((midi, i) => beep(i * 0.058, midi, 0.07, 0.05 + i * 0.012, 0.03))
      chord('choir', 0, 0.6, [55, 62, 67], 0.16)
      return
    // 昇格の合図: 低い太鼓と金管が割り込み、決まる瞬間へ向かって一気に駆け上がる（着地の音は、別に鳴らす）。
    case 'promote':
      synth.drum(out, 'kick', t, 0.7, 1)
      synth.note(out, 'timpani', t, 0.4, 43, 0.6)
      chord('brass', 0.02, 0.14, [55, 62, 67, 71], 0.22)
      run('harp', 0.1, 0.028, [67, 71, 74, 79, 83, 86, 91, 95, 98, 103], 0.24, 0.5)
      synth.noise(out, t + 0.04, { from: 500, to: 7600, q: 1.2, dur: 0.38, vel: 0.2, rise: 0.34 })
      for (let i = 0; i < 6; i++) synth.drum(out, 'brush', t + 0.12 + i * 0.05, 0.14 + i * 0.06)
      return
    // ---- めくる（運がよいほど、長く高く鳴る）
    case 'flip': synth.noise(out, t, { from: 1800, to: 5200, q: 1.3, dur: 0.1, vel: 0.24, rise: 0.05 }); synth.drum(out, 'wood', t + 0.07, 0.2, 1.5); return
    case 'reveal0': beep(0, 72, 0.12, 0.18, 0.04); synth.note(out, 'harp', t, 0.4, 72, 0.3); return
    case 'reveal1': run('harp', 0, 0.05, [72, 79], 0.36, 0.6); beep(0.05, 79, 0.18, 0.16, 0.05); return
    case 'reveal2': run('harp', 0, 0.045, [72, 76, 79, 84], 0.38, 0.8); beep(0.135, 84, 0.24, 0.16, 0.08); synth.note(out, 'bell', t + 0.14, 0.8, 91, 0.2); return
    case 'reveal3':
      synth.drum(out, 'kick', t, 0.8)
      synth.drum(out, 'crash', t, 0.3)
      run('harp', 0, 0.04, [60, 64, 67, 72, 76, 79, 84, 88, 91, 96], 0.36, 1)
      chord('brass', 0.02, 0.5, [60, 64, 67, 72], 0.2)
      synth.note(out, 'bell', t + 0.38, 1.2, 96, 0.3)
      return
  }
}
