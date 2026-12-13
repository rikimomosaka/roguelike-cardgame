export type BgmAsset = {
  id: string
  src: string
  loop: boolean
  volume: number
}

export type SeAsset = {
  id: string
  src: string
  volume: number
  cooldownMs?: number
  maxVoices?: number
  playbackRate?: number
  pan?: number
  detuneCents?: number
  voiceGroup?: string
  maxGroupVoices?: number
}

export type SeSelectionOptions = {
  /** Position the sound at the acting character without requiring unique files. */
  pan?: number
  /** Disable micro-variation for reference recordings and exact A/B checks. */
  vary?: boolean
}

const bgm = (id: string, score: string, volume: number, loop = true): BgmAsset => ({
  id,
  src: `crystal:${score}`,
  loop,
  volume,
})

const se = (
  score: string,
  volume: number,
  options: Pick<SeAsset, 'cooldownMs' | 'maxVoices'>,
): SeAsset => ({
  id: score,
  src: `crystal:${score}`,
  volume,
  ...options,
})

export const BGM_TRACKS = {
  menu: bgm('menu', 'title', 0.44),
  map: bgm('map', 'map', 0.4),
  shop: bgm('shop', 'shop', 0.4),
  battleNormal: bgm('battle-normal', 'battle', 0.46),
  // 強敵は専用の登場音を重ね、通常戦闘の曲へつなぐ。
  battleElite: bgm('battle-elite', 'battle', 0.48),
  battleBoss: bgm('battle-boss', 'boss', 0.5),
  victory: bgm('victory', 'victory', 0.54, false),
  gameOver: bgm('game-over', 'defeat', 0.48, false),
} as const

export const SE_CUES = {
  uiClick: [se('click', 0.42, { cooldownMs: 35, maxVoices: 3 })],
  uiConfirm: [se('confirm', 0.58, { cooldownMs: 80, maxVoices: 2 })],
  uiError: [se('error', 0.58, { cooldownMs: 120, maxVoices: 2 })],
  purchase: [se('purchase', 0.62, { cooldownMs: 100, maxVoices: 2 })],
  reward: [se('reward', 0.68, { cooldownMs: 140, maxVoices: 2 })],
  battleStart: [se('opening', 0.66, { cooldownMs: 300, maxVoices: 1 })],
  turnStart: [se('turn', 0.64, { cooldownMs: 250, maxVoices: 1 })],
  turnEnd: [se('turnEnd', 0.5, { cooldownMs: 200, maxVoices: 1 })],
  cardPlay: [se('play', 0.48, { cooldownMs: 18, maxVoices: 5 })],
  cardDraw: [se('draw', 0.42, { cooldownMs: 28, maxVoices: 5 })],
  cardDiscard: [se('discard', 0.43, { cooldownMs: 35, maxVoices: 4 })],
  cardExhaust: [se('exhaust', 0.57, { cooldownMs: 55, maxVoices: 4 })],
  cardAdd: [se('add', 0.46, { cooldownMs: 40, maxVoices: 3 })],
  cardRecover: [se('recover', 0.5, { cooldownMs: 45, maxVoices: 3 })],
  cardShuffle: [se('shuffle', 0.55, { cooldownMs: 250, maxVoices: 1 })],
  cardUpgrade: [se('upgrade', 0.65, { cooldownMs: 120, maxVoices: 2 })],
  attack: [se('swing', 0.53, { cooldownMs: 24, maxVoices: 5 })],
  hurt: [se('damage', 0.58, { cooldownMs: 24, maxVoices: 5 })],
  block: [se('block', 0.58, { cooldownMs: 24, maxVoices: 5 })],
  gainBlock: [se('shield', 0.48, { cooldownMs: 36, maxVoices: 4 })],
  buff: [se('buff', 0.48, { cooldownMs: 45, maxVoices: 4 })],
  debuff: [se('debuff', 0.5, { cooldownMs: 45, maxVoices: 4 })],
  heal: [se('heal', 0.55, { cooldownMs: 70, maxVoices: 3 })],
  poison: [se('poison', 0.5, { cooldownMs: 80, maxVoices: 3 })],
  energy: [se('energy', 0.45, { cooldownMs: 38, maxVoices: 4 })],
  death: [se('down', 0.62, { cooldownMs: 80, maxVoices: 4 })],
  summon: [se('summon', 0.58, { cooldownMs: 100, maxVoices: 3 })],
  potion: [se('potion', 0.55, { cooldownMs: 100, maxVoices: 2 })],
  tactical: [se('tactical', 0.7, { cooldownMs: 220, maxVoices: 1 })],
  ultimate: [se('ultimate', 0.78, { cooldownMs: 350, maxVoices: 1 })],
  contingencyArm: [se('arm', 0.55, { cooldownMs: 100, maxVoices: 2 })],
  contingencyTrigger: [se('trigger', 0.7, { cooldownMs: 120, maxVoices: 2 })],
  reenact: [se('reenact', 0.64, { cooldownMs: 85, maxVoices: 3 })],
  finisher: [se('finisher', 0.76, { cooldownMs: 180, maxVoices: 2 })],
  trait: [se('trait', 0.58, { cooldownMs: 80, maxVoices: 3 })],
  ready: [se('ready', 0.45, { cooldownMs: 100, maxVoices: 2 })],
  resolution: [se('start', 0.62, { cooldownMs: 180, maxVoices: 1 })],
  back: [se('back', 0.44, { cooldownMs: 90, maxVoices: 2 })],
  vote: [se('vote', 0.45, { cooldownMs: 90, maxVoices: 2 })],
  move: [se('move', 0.58, { cooldownMs: 90, maxVoices: 2 })],
  support: [se('support', 0.6, { cooldownMs: 90, maxVoices: 2 })],
  remove: [se('remove', 0.56, { cooldownMs: 90, maxVoices: 2 })],
  reroll: [se('reroll', 0.58, { cooldownMs: 90, maxVoices: 2 })],
  fire: [se('fire', 0.55, { cooldownMs: 90, maxVoices: 2 })],
  event: [se('event', 0.64, { cooldownMs: 90, maxVoices: 2 })],
  luck0: [se('luck0', 0.58, { cooldownMs: 90, maxVoices: 2 })],
  luck1: [se('luck1', 0.58, { cooldownMs: 90, maxVoices: 2 })],
  luck2: [se('luck2', 0.58, { cooldownMs: 90, maxVoices: 2 })],
  luck3: [se('luck3', 0.58, { cooldownMs: 90, maxVoices: 2 })],
  promote: [se('promote', 0.67, { cooldownMs: 90, maxVoices: 2 })],
  elite: [se('elite', 0.68, { cooldownMs: 90, maxVoices: 2 })],
  clear: [se('clear', 0.74, { cooldownMs: 90, maxVoices: 2 })],
  return: [se('return', 0.65, { cooldownMs: 90, maxVoices: 2 })],
  retreat: [se('retreat', 0.59, { cooldownMs: 90, maxVoices: 2 })],
  cancel: [se('cancel', 0.48, { cooldownMs: 90, maxVoices: 2 })],
  reserve: [se('reserve', 0.45, { cooldownMs: 90, maxVoices: 2 })],
  gauge: [se('gauge', 0.32, { cooldownMs: 70, maxVoices: 2 })],
  legend: [se('legend', 0.7, { cooldownMs: 90, maxVoices: 2 })],
  partial: [se('partial', 0.62, { cooldownMs: 24, maxVoices: 5 })],
  victory: [{ ...se('victory', 0.72, { cooldownMs: 1200, maxVoices: 1 }), id: 'victory-stinger' }],
  gameOver: [{ ...se('defeat', 0.68, { cooldownMs: 1200, maxVoices: 1 }), id: 'game-over-stinger' }],
} as const

export type SeCueName = keyof typeof SE_CUES

function stableHash(seed: string | number): number {
  const text = String(seed)
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function stableSigned(seed: string | number, salt: string): number {
  return ((stableHash(`${seed}:${salt}`) / 0xffff_ffff) * 2) - 1
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

const LOW_VARIATION_CUES = new Set<SeCueName>([
  'battleStart',
  'turnStart',
  'turnEnd',
  'tactical',
  'ultimate',
  'finisher',
  'victory',
  'gameOver',
])

export function selectSe(
  cue: SeCueName,
  seed: string | number = 0,
  options: SeSelectionOptions = {},
): SeAsset {
  const variants = SE_CUES[cue] as readonly SeAsset[]
  const selected = variants[stableHash(`${seed}:variant`) % variants.length]
  const pan = clamp(options.pan ?? 0, -1, 1)
  if (options.vary === false) return { ...selected, pan }

  // Small deterministic changes prevent rapid multi-hit sounds from phasing or
  // feeling machine-gunned while keeping captures and tests reproducible.
  const amount = LOW_VARIATION_CUES.has(cue) ? 0.35 : 1
  const gainMultiplier = 1 + (stableSigned(seed, `${cue}:gain`) * 0.035 * amount)
  const detuneCents = stableSigned(seed, `${cue}:pitch`) * 34 * amount
  return {
    ...selected,
    volume: clamp(selected.volume * gainMultiplier, 0, 1),
    detuneCents,
    pan,
    voiceGroup: selected.voiceGroup ?? cue,
    maxGroupVoices: selected.maxGroupVoices ?? selected.maxVoices,
  }
}
