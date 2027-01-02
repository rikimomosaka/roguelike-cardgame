/**
 * 画像素材のパス（表示用）。規格: docs/current-art-asset-spec.md
 *
 * コードから画像パスを直接書かず、必ずここの関数を通す。
 * 表示用ファイルは tools/art-pipeline/build-assets.mjs が art/source/ から生成する。
 */
import art from './generated/adopted-art.json'
import type { ArtTheme } from './presentationSettings'
import actorAssets from './generated/actor-assets.json'

const ROOT = '/assets'
const SAFE_ID = /^[a-z0-9][a-z0-9_-]*$/i

/** camelCase の ID をファイル名（snake_case）にする。例: handCostReduction → hand_cost_reduction */
export function toAssetName(id: string): string {
  return id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
}

function safe(id: string | null | undefined, fallback: string): string {
  const trimmed = id?.trim()
  return trimmed && SAFE_ID.test(trimmed) ? trimmed : fallback
}

// ---- 背景 ----
export const eventIllustration = (id: string) => `${ROOT}/v2/events/${id}.png`
export const kyoshokuChest = `${ROOT}/v2/chests/kyoshoku.png`
export type BackgroundKind = 'battle' | 'map' | 'events'
export const background = (kind: BackgroundKind, id: string) => `${ROOT}/backgrounds/${kind}/${id}.png`

// ---- アイコン ----
const sharedStatusIcons: Record<string, string> = { healingLight: 'regeneration' }
/** PNG ではなく、ドット単位の SVG で描いた絵（30×30。1 ドット = 1）。build-assets は通さず、public に直接置く。 */
const svgStatusIcons: ReadonlySet<string> = new Set(['mikiri'])
/** 状態（バフ・デバフ）アイコン。30×30（block・on_hit・status_unknown は16×16）。ID は camelCase のままでよい。 */
export const statusIcon = (statusId: string) =>
  `${ROOT}/icons/status/${toAssetName(sharedStatusIcons[statusId] ?? statusId)}.${svgStatusIcons.has(statusId) ? 'svg' : 'png'}`
/** 敵の行動予測アイコン。16×16。 */
export type IntentIconId = 'attack' | 'attack_all' | 'attack_random' | 'block' | 'buff' | 'debuff' | 'heal' | 'engrave_charge'
export const intentIcon = (id: IntentIconId) => `${ROOT}/icons/intent/${id}.png`
/** 設定・地図・山札などのシステムアイコン。16×16。 */
export type SystemIconId =
  | 'abandon' | 'bestiary' | 'charge' | 'close' | 'continue' | 'deck' | 'discard' | 'gold' | 'loading' | 'lock'
  | 'map' | 'merchant' | 'rest' | 'reward' | 'reward_gold'
  | 'settings' | 'time' | 'unavailable' | 'upgrade'
export const systemIcon = (id: SystemIconId) => `${ROOT}/icons/system/${id}.png`
/** 戦闘画面の大きいアイコン（山札・捨札・除外）。32×32（×2 表示）。 */
export type BattleIconId = 'pile_draw' | 'pile_discard' | 'pile_exhaust'
export const battleIcon = (id: BattleIconId) => `${ROOT}/icons/battle/${id}.png`
const itemIcons: Record<string, string> = {
  wide_backpack: 'big_bag', tall_backpack: 'magic_pouch',
  big_bag: 'scholar_lens', magic_pouch: 'fate_silver_coin',
  ward_token: 'honeycomb_stone', quick_leaf: 'iron_feather', spark_candy: 'nice_acorn',
}
// 管理画面で割り当てた絵（開発時だけ）。割り当てが空の時は「絵なし」の印を出す。
function inventoryArt(key:string) {
  if (!import.meta.env.DEV || typeof window === 'undefined') return
  const image=window.developmentArt?.[key]
  return image==='' ? systemIcon('unavailable') : image
}
const baseRelicIcon = (id:string) => `${ROOT}/icons/relics/${safe(itemIcons[id] ?? id, 'unknown')}.png`
export const relicIcon = (relicId: string) => inventoryArt('relics/'+relicId) ?? baseRelicIcon(relicId)
/** ポーションのアイコン。強化形態（ID の末尾が "+"）は元のポーションと同じ絵。 */
export const potionIcon = (potionId: string) => {
  const id=potionId.replace(/\+$/, '')
  return inventoryArt('potions/'+id) ?? inventoryArt('medicines/'+id) ?? (itemIcons[id] ? baseRelicIcon(id) :
    `${ROOT}/icons/potions/${safe(id, 'unknown')}.png`)
}
export type MapIconId = 'boss' | 'elite' | 'enemy' | 'event' | 'merchant' | 'rest' | 'start' | 'treasure' | 'unknown'
export const mapIcon = (id: MapIconId) => `${ROOT}/icons/map/${id}.png`
/** 休憩画面などの場面の絵。48×48（×4 表示）。 */
export type SceneArtId = 'rest_fire' | 'rest_flame' | 'rest_heal' | 'rest_logs'
export const sceneArt = (id: SceneArtId) => `${ROOT}/icons/scene/${id}.png`

// ---- カード ----
export type CardFramePart = 'affiliations' | 'types' | 'costs' | 'masks' | 'legend'
export const cardFrame = (part: CardFramePart, id: string) => `${ROOT}/cards/frames/${part}/${id}.png`

// カードイラスト（106×80）。イラストの無いカードは null（仮表示のまま）。
const CARD_ART_IDS: ReadonlySet<string> = new Set((actorAssets as { cardArt?: string[] }).cardArt ?? [])
/**
 * カードのイラスト。heroId を渡すと、そのキャラ用の絵違い（<カード ID>__<キャラ ID>）があればそちらを使う
 * （全クラス共通の基本カード「攻撃の基本」等を、遊んでいるキャラの絵にする）。
 */
export function cardArt(
  cardId: string | null | undefined, heroId?: string | null, theme: ArtTheme = 'character',
  ownerId?: string,
): string | null {
  if (!cardId) return null
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.developmentArt) {
    const dev = window.developmentArt
    const selected = (heroId && dev['cards/'+cardId+'/'+heroId]) || dev['cards/'+cardId]
    if (selected) return selected
  }
  const original = theme === 'original'
  const variant = heroId ? `${cardId}__${heroId}` : null
  const key = variant && CARD_ART_IDS.has(variant) && !(original && art.added.includes(variant)) ? variant : cardId
  if (original && art.replaced.includes(key)) return `${ROOT}/original/cards/art/${key}.png`
  if (CARD_ART_IDS.has(key) && !(original && art.added.includes(key))) return `${ROOT}/cards/art/${key}.png`
  // 同じ行動でも使い手が違えば、従来の持ち主ドットに任せる。
  const actor = cardOwnerImageId(cardId)
  if (original || !actor) return null
  // 固有行動は図鑑でも出せる。共通行動に限り実際の持ち主が必須。
  if ((ownerId || cardId.startsWith('enemy_common_')) && actor !== ownerId) return null
  return `${ROOT}/cards/owners/${cardId}.png`
}

const owners: Readonly<Record<string, string>> = art.owners
export const cardOwnerImageId = (id: string) => Object.hasOwn(owners, id) ? owners[id] : undefined

/** レジェンダリーカードの全面の絵（112×157）がある ID。 */
const CARD_ART_FULL_IDS: ReadonlySet<string> = new Set((actorAssets as { cardArtFull?: string[] }).cardArtFull ?? [])
/** カード全面の絵（レジェンダリー）。無いカードは null（ふつうのカードの見た目で出す）。 */
export const cardArtFull = (cardId: string | null | undefined, theme: ArtTheme = 'character'): string | null =>
  cardId && CARD_ART_FULL_IDS.has(cardId)
    ? `${ROOT}${theme === 'original' && art.full.includes(cardId) ? '/original' : ''}/cards/art-full/${cardId}.png` : null

// ---- キャラクター ----
// 画像のない試作は仮の姿で表示する。ゲーム側にも候補側にも同じ画像 ID を渡す。
export function actorArt(kind: ActorKind, id?: string | null): string | undefined {
  if (!import.meta.env.DEV || typeof window === 'undefined' || !id) return undefined
  const src = window.developmentArt?.[(kind === 'heroes' ? 'characters' : kind) + '/' + id]
  if (src !== '') return src
  return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><g fill="#7890a8"><circle cx="64" cy="45" r="24"/><path d="M29 122V94a35 26 0 0 1 70 0v28Z"/></g><text x="64" y="102" fill="white" text-anchor="middle" font-size="20">仮</text></svg>')
}

export const DEFAULT_HERO_ID = 'default'
/** バストアップの立ち絵（キャラ選択・カットインなど）。顔絵が未制作のセレスは本人の立ち姿を使う。 */
export const portrait = (characterId: string | null | undefined) =>
  actorArt('heroes', characterId) ?? (characterId === 'enhancer_ceres' ? actorSheet('heroes', characterId) : `${ROOT}/portraits/${safe(characterId, DEFAULT_HERO_ID)}.png`)
/**
 * 顔絵のきれいな版（原画をなめらかに縮めたもの、480×640。tools/art-pipeline/portrait-hd.mjs、2026-12-02）がある主人公。
 * ドット絵ではない大きな絵（きれいな顔絵・きれいな立ち絵・タイトルロゴ）は、表示用だけ WebP にしてある
 * （tools/art-pipeline/to-webp.mjs、2026-12-12。PNG のままだと 1 枚 0.4〜2 MB で、回線の遠い人には重い）。
 */
const HD_PORTRAITS: ReadonlySet<string> = new Set([
  'default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra', 'tutorial_tsukasa',
])
/** キャラ選択・図鑑で出す顔絵。きれいな版が無いキャラはドット絵の顔絵（hd: false）。 */
export const portraitHd = (characterId: string | null | undefined): { src: string; hd: boolean } =>
  characterId && !actorArt('heroes', characterId) && HD_PORTRAITS.has(characterId)
    ? { src: `${ROOT}/portraits_hd/${characterId}.webp`, hd: true }
    : { src: portrait(characterId), hd: false }

/** 選択画面と戦技「エール」は同じつかさの絵。図鑑やマップでは従来の顔絵を使う。 */
const TSUKASA_PICK_PORTRAIT = `${ROOT}/portraits_hd/tutorial_tsukasa_pick.webp`
export const pickPortrait = (id: string) => id === 'tutorial_tsukasa' && !actorArt('heroes', id)
  ? { src: TSUKASA_PICK_PORTRAIT, hd: true }
  : portraitHd(id)

export const tacticalPortraitHd = (id: string) => id === 'tutorial_tsukasa' ? TSUKASA_PICK_PORTRAIT : null

export type ActorKind = 'heroes' | 'units' | 'enemies'
/** 戦闘キャラの画像（立ち絵、横一列のシート、または共有アトラス）。 */
export const actorSheet = (kind: ActorKind, id: string, motion = 'stand') => {
  // セラ旧版のセル5以降は斬撃。16コマ待機の再生表と旧キャッシュを混ぜない。
  const version = kind === 'heroes' && id === DEFAULT_HERO_ID && motion === 'battle' ? '?v=991bf2fbfcd6' : ''
  return actorArt(kind, id) ?? `${ROOT}/actors/${kind}/${safe(id, 'unknown')}/${motion}.png${version}`
}

/** 戦闘キャラ共通の論理座標（docs/current-art-asset-spec.md §3）。 */
export const ACTOR_CANVAS = { size: 128, footRow: 123, scale: 2 } as const

export type ActorMetrics = {
  /** 見た目の中心の高さ（キャンバス上端からの割合）。 */
  centerY: number
  /** 横幅（ドット）。影の幅に使う。 */
  footprint: number
  /** 一番左のドットの列（古い生成物には無い）。 */
  left?: number
  /** 一番上のドットの行。 */
  top: number
  /** 一番下のドットの行（地面の線 123 より上なら空中にいる）。 */
  bottom: number
}
const ACTOR_METRICS = actorAssets.actors as Record<string, ActorMetrics>
export const actorMetrics = (kind: ActorKind, id: string): ActorMetrics | undefined => ACTOR_METRICS[`${kind}/${id}`]

export type HeroAtlas = {
  size: number
  columns: number
  indices: readonly number[]
  frameMs?: readonly number[]
}
export type HeroMotionInfo = { frames: number; durationMs: number; loop: boolean; atlas?: HeroAtlas }
const HERO_MOTIONS = actorAssets.heroes as Record<string, Record<string, HeroMotionInfo>>
/** 主人公ごとに用意されているモーション（ビルド時に生成）。 */
export const heroMotions = (heroId: string): Record<string, HeroMotionInfo> | undefined => actorArt('heroes', heroId) ? undefined : HERO_MOTIONS[heroId]

// ---- UI ----
/** タイトルロゴ（ログイン画面・メインメニュー。横 880 の WebP。元の絵は art/source/ui/title/logo.png）。 */
export const TITLE_LOGO = `${ROOT}/ui/title/logo.webp`
export type HeroUiPart = 'combo' | 'tactical' | 'ultimate' | 'ready' | 'energy' | 'intent_plate'
/**
 * 主人公ごとの戦闘操作UI。キャラ別の採用素材は ui/battle、従来版は ui/heroes を使う。
 * 専用の絵が無い主人公（新キャラの試作中・設定抜け）は汎用の枠（default_frame）。
 */
export const HEROES_WITH_OWN_UI: ReadonlySet<string> = new Set<string>([
  'default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra', 'tutorial_tsukasa',
])
export const heroUiPhase = (phase: 'calm' | 'motion') => `${ROOT}/ui/battle/striker_shion/${phase}.png`

export const heroCutin = (id: string | undefined, theme: ArtTheme) =>
  theme === 'character' && id && HEROES_WITH_OWN_UI.has(id) ? `${ROOT}/ui/battle/${id}/cutin.png` : null

export function battlePile(id: 'draw' | 'discard' | 'exhaust', theme: ArtTheme) {
  return theme === 'character' ? `${ROOT}/ui/battle/common/pile_${id}.png` : battleIcon(`pile_${id}`)
}

export const heroUi = (heroId: string | null | undefined, part: HeroUiPart, theme: ArtTheme = 'character') => {
  if (theme === 'character' && heroId && HEROES_WITH_OWN_UI.has(heroId) && part !== 'combo' && part !== 'intent_plate') {
    return `${ROOT}/ui/battle/${heroId}/${part}.png`
  }
  const id = heroId && HEROES_WITH_OWN_UI.has(heroId) ? heroId : 'default_frame'
  return `${ROOT}/ui/heroes/${id}/${part}.png`
}
/** 戦技・奥義の名前の光の色（UI の絵の差し色に合わせる）。無い主人公は汎用の色。 */
const HERO_UI_GLOW: Readonly<Record<string, string>> = {
  default: '#ff6a4a', striker_shion: '#6aa8ff', striker_cain: '#e0344a', guardian_mireille: '#5fc8ff', tactician_yuno: '#a6e060',
  enhancer_lyra: '#c99cff', tutorial_tsukasa: '#ff7ab0',
}
export const heroUiGlow = (heroId: string | null | undefined): string => (heroId && HERO_UI_GLOW[heroId]) || '#e8c87a'
/**
 * きれいな立ち絵（ドット絵にしない版、tools/art-pipeline/standing-hd.mjs、2026-12-02）がある立ち絵 ID と、その絵で出せる表情。
 * null は表情の指定なし（元の絵）だけ。normal は元の絵、それ以外の表情は `<id>_<表情>.webp`（元の絵と顔の位置をそろえてある）。
 * 従来版でHDがない表情にはドット絵を使う。
 */
const HD_STANDING: Readonly<Record<string, readonly string[] | null>> = {
  default: null, striker_shion: null, striker_cain: null, guardian_mireille: null, tactician_yuno: null, enhancer_lyra: null,
  tsukasa: ['normal', 'smile', 'gentle', 'wink', 'surprise', 'trouble'],
}
export const TSUKASA_EXPRESSIONS = art.expressions

/** つかさの会話用立ち絵はHD・ドットとも下中央を固定。旧版にない表情は通常に戻す。 */
export function standingImage(actorId: string, expression?: string, theme: ArtTheme = 'character'): {
  src: string; hd: boolean; fallback?: string
} {
  if (actorId === 'tsukasa') expression ||= 'normal'
  if (actorId === 'tsukasa' && expression && Object.hasOwn(TSUKASA_EXPRESSIONS, expression)) {
    if (theme === 'character') {
      const suffix = expression === 'normal' ? '' : '_' + expression
      return {
        src: `${ROOT}/dialogue/tsukasa${suffix}.webp`, hd: true,
        fallback: `${ROOT}/dialogue/tsukasa_${expression}.png`,
      }
    }
    if (expression !== 'angry' && !HD_STANDING.tsukasa?.includes(expression)) expression = 'normal'
  }
  const hd = HD_STANDING[actorId]
  if (hd !== undefined && (!expression || (hd ?? []).includes(expression))) {
    const name = !expression || expression === 'normal' ? actorId : `${actorId}_${expression}`
    return { src: `${ROOT}/standing_hd/${name}.webp`, hd: true }
  }
  return { src: `${ROOT}/standing/${expression ? `${actorId}_${expression}` : actorId}.png`, hd: false }
}
/** 主人公 ID → 立ち絵 ID（チュートリアルのつかさだけ違う）。 */
export const heroStandingId = (heroId: string): string => (heroId === 'tutorial_tsukasa' ? 'tsukasa' : heroId)
/** 主人公のきれいな立ち絵（奥義のカットイン用）。無ければ null。 */
export const heroStandingHd = (heroId: string | null | undefined): string | null =>
  heroId && HD_STANDING[heroStandingId(heroId)] !== undefined ? `${ROOT}/standing_hd/${heroStandingId(heroId)}.webp` : null
/** カードの背面（山札・墓地・デッキのアイコンもこの絵を描いたもの）。 */
export const cardBack = () => `${ROOT}/cards/back/default.png`
export type EnemyUiPart = 'intent_plate' | 'action_plate' | 'action_button' | 'energy'
export const enemyUi = (part: EnemyUiPart) => `${ROOT}/ui/enemy/${part}.png`
