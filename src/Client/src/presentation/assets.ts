/**
 * 画像素材のパス（表示用）。規格: docs/current-art-asset-spec.md
 *
 * コードから画像パスを直接書かず、必ずここの関数を通す。
 * 表示用ファイルは tools/art-pipeline/build-assets.mjs が art/source/ から生成する。
 */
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
export type BackgroundKind = 'battle' | 'map' | 'events'
export const background = (kind: BackgroundKind, id: string) => `${ROOT}/backgrounds/${kind}/${id}.png`

// ---- アイコン ----
/** 状態（バフ・デバフ）アイコン。16×16。ID は camelCase のままでよい。 */
export const statusIcon = (statusId: string) => `${ROOT}/icons/status/${toAssetName(statusId)}.png`
/** 敵の行動予測アイコン。16×16。 */
export type IntentIconId = 'attack' | 'attack_all' | 'attack_random' | 'block' | 'buff' | 'debuff' | 'heal'
export const intentIcon = (id: IntentIconId) => `${ROOT}/icons/intent/${id}.png`
/** 設定・地図・山札などのシステムアイコン。16×16。 */
export type SystemIconId =
  | 'abandon' | 'bestiary' | 'close' | 'continue' | 'deck' | 'discard' | 'gold' | 'loading' | 'lock'
  | 'map' | 'merchant' | 'rest' | 'reward' | 'reward_gold'
  | 'settings' | 'time' | 'unavailable' | 'upgrade'
export const systemIcon = (id: SystemIconId) => `${ROOT}/icons/system/${id}.png`
/** 戦闘画面の大きいアイコン（山札・捨札・除外）。32×32（×2 表示）。 */
export type BattleIconId = 'pile_draw' | 'pile_discard' | 'pile_exhaust'
export const battleIcon = (id: BattleIconId) => `${ROOT}/icons/battle/${id}.png`
export const relicIcon = (relicId: string) => `${ROOT}/icons/relics/${safe(relicId, 'unknown')}.png`
/** ポーションのアイコン。強化形態（ID の末尾が "+"）は元のポーションと同じ絵。 */
export const potionIcon = (potionId: string) =>
  `${ROOT}/icons/potions/${safe(potionId.replace(/\+$/, ''), 'unknown')}.png`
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
export const cardArt = (cardId: string | null | undefined, heroId?: string | null): string | null => {
  if (!cardId) return null
  const variant = heroId ? `${cardId}__${heroId}` : null
  if (variant && CARD_ART_IDS.has(variant)) return `${ROOT}/cards/art/${variant}.png`
  return CARD_ART_IDS.has(cardId) ? `${ROOT}/cards/art/${cardId}.png` : null
}

/** レジェンダリーカードの全面の絵（112×157）がある ID。 */
const CARD_ART_FULL_IDS: ReadonlySet<string> = new Set((actorAssets as { cardArtFull?: string[] }).cardArtFull ?? [])
/** カード全面の絵（レジェンダリー）。無いカードは null（ふつうのカードの見た目で出す）。 */
export const cardArtFull = (cardId: string | null | undefined): string | null =>
  cardId && CARD_ART_FULL_IDS.has(cardId) ? `${ROOT}/cards/art-full/${cardId}.png` : null

// ---- キャラクター ----
export const DEFAULT_HERO_ID = 'default'
/** バストアップの立ち絵（キャラ選択・カットインなど）。 */
export const portrait = (characterId: string | null | undefined) =>
  `${ROOT}/portraits/${safe(characterId, DEFAULT_HERO_ID)}.png`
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
  characterId && HD_PORTRAITS.has(characterId)
    ? { src: `${ROOT}/portraits_hd/${characterId}.webp`, hd: true }
    : { src: portrait(characterId), hd: false }

export type ActorKind = 'heroes' | 'units' | 'enemies'
/** 戦闘キャラの画像（立ち絵、横一列のシート、または共有アトラス）。 */
export const actorSheet = (kind: ActorKind, id: string, motion = 'stand') =>
  `${ROOT}/actors/${kind}/${safe(id, 'unknown')}/${motion}.png`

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
export const heroMotions = (heroId: string): Record<string, HeroMotionInfo> | undefined => HERO_MOTIONS[heroId]

// ---- UI ----
/** タイトルロゴ（ログイン画面・メインメニュー。横 880 の WebP。元の絵は art/source/ui/title/logo.png）。 */
export const TITLE_LOGO = `${ROOT}/ui/title/logo.webp`
export type HeroUiPart = 'combo' | 'tactical' | 'ultimate' | 'ready' | 'energy' | 'intent_plate'
/**
 * 主人公ごとの戦闘操作UI（tools/art-pipeline/gen-hero-ui.mjs がキャラの配色・モチーフで描く、2026-12-02）。
 * 専用の絵が無い主人公（新キャラの試作中・設定抜け）は汎用の枠（default_frame）。
 */
export const HEROES_WITH_OWN_UI: ReadonlySet<string> = new Set<string>([
  'default', 'striker_shion', 'striker_cain', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra', 'tutorial_tsukasa',
])
export const heroUi = (heroId: string | null | undefined, part: HeroUiPart) => {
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
 * きれいな絵が無い表情（つかさの angry など）は、その表情だけドット絵のまま出す。
 */
const HD_STANDING: Readonly<Record<string, readonly string[] | null>> = {
  default: null, striker_shion: null, striker_cain: null, guardian_mireille: null, tactician_yuno: null, enhancer_lyra: null,
  tsukasa: ['normal', 'smile', 'gentle', 'wink', 'surprise', 'trouble'],
}
/** 会話・カットインの立ち絵。hd はきれいな絵（ぼかして拡大してよい）、それ以外はドット絵。 */
export function standingImage(actorId: string, expression?: string): { src: string; hd: boolean } {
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
