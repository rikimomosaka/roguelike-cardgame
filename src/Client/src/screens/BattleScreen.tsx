import { showAuto } from '../publicPlay'
import { BackpackButton, BackpackWindow } from '../components/Backpack'
import { emptyPack, needsSorting } from '../components/packLayout'
// src/Client/src/screens/BattleScreen.tsx
//
// Phase 10.3-MVP Task 14: 本番 API 接続版 BattleScreen。
//
// 旧 demo 実装 (battle-v10.html ポート) の DEFAULT_* と Props ベースの
// データ供給を撤廃し、accountId / onBattleResolved を受け取って
// /battle 系 API を呼び出すコンポーネントに変更。
//
// JSX レイアウト・サブコンポーネント (Relic / Potion / StatusBuff /
// IntentChip / Slot / HandCard) と CSS は demo 版から流用。
// データソースのみ DTO + Catalog → 中間型 (RelicDemo 等) 経由で差し替え。
//
// 中間型 (RelicDemo / CharacterDemo / HandCardDemo / BuffDemo / IntentDemo /
// HpLv) は dtoAdapter から参照できるよう export している。

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEventHandler, ReactNode } from 'react'
import { Card } from '../components/Card'
import { CardDesc } from '../components/CardDesc'
import { CardArtHeroProvider, CardArtOwnerProvider, type CardArtOwner } from '../components/CardArtOwner'
import { AmbientScene } from '../components/ambient/AmbientScene'
import { battleScenery } from '../presentation/actScenery'
import type { CardRarity, CardType } from '../components/Card'
import { rarityCodeFromNumber } from '../components/rarity'
import { useTooltipTarget } from '../components/Tooltip'
import { isImageReady, preloadImages, useImageReadyVersion } from '../presentation/imagePreload'
import type { TooltipContent } from '../components/Tooltip'
import { potionTooltipContent } from '../components/potionTooltip'
import {
  advanceBattle,
  endTurn,
  createBattleCommandId,
  finalizeBattle,
  getBattle,
  getBattleReplay,
  playCard,
  resolveCardChoice,
  autoPlayBattle,
  setBattleController,
  setBattleTarget,
  setBattleReady,
  startBattle,
  editBattleBackpack,
  usePotion as consumeBattlePotion,
  useTacticalSkill as activateTacticalSkill,
  useUltimateSkill as activateUltimateSkill,
} from '../api/battle'
import type { BattleCommandContext } from '../api/battle'
import { findMember, projectSnapshotToMember } from '../party/partyView'
import {
  canControl,
  findControlledParticipant,
  heroParticipants,
  isCpuOnlyBattle,
  isHeroAlive,
  isPartyBattle,
  nextToControl,
  allyFormation,
  backRowOffsetPx,
  sideSpreadShiftPx,
  projectResponseForControl,
  projectStateForParticipant,
  unreadyControllable,
} from './battleScreen/partyControl'
import { useSummonEntrances } from './battleScreen/useSummonEntrances'
import { sleepUntilAborted } from './battleScreen/abortableSleep'
import {
  canInterruptRemotePlayback,
  isOtherPlayersAction,
  isOwnEntry,
  mergeRemoteState,
  myActorIds,
  pendingRemoteSequences,
  receivedFrom,
  shouldPlayRemoteEntry,
  type ReceivedAction,
} from './battleScreen/roomBattle'
import { MemberInfo } from '../room/MemberInfo'
import { RoomMemberList } from '../room/RoomMemberList'
import { useRoom } from '../room/RoomContext'
import { isRoomHost, isRoomRun, myMemberId, seatColor, seatName } from '../room/roomView'
import { ApiError } from '../api/client'
import type { CardCatalog } from '../api/catalog'
import type {
  ActorSide,
  BattleActionResponseDto,
  BattleCardInstanceDto,
  BattlePileSnapshotDto,
  BattleParticipantDto,
  EnemyParticipantSummaryDto,
  BattleReplayCardDto,
  BattleReplayEntryDto,
  BattleStateDto,
  CombatActorDto,
  PackEdit,
  RunResultDto,
  RunSnapshotDto,
} from '../api/types'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { PotionAimOverlay, toLocalPoint } from './battleScreen/PotionAimOverlay'
import { refreshCardCatalogIfMissing, resolveCardName } from '../api/catalog'
import { useCharacterCatalog } from '../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../hooks/useUnitCatalog'
import { TopBar } from '../components/TopBar'
import {
  BGM_DUCK_PRESETS,
  panForBattleSlot,
  selectBattleSoundRecipe,
  type AudioCue,
  type LayeredAudioCue,
  selectCharacterSkillSound,
  selectLegendaryCardSound,
  useAudio,
  type CharacterSoundClass,
} from '../audio'
import { selectSe } from '../audio/audioManifest'
import {
  DEFAULT_CHARACTER_PORTRAIT,
  resolveCharacterPortrait,
  usePresentationSettings,
} from '../presentation'
import {
  hpLevel,
  cardArtOwnerOf,
  toCharacterDemo,
  toHandCardDemo,
  toReplayCardDemo,
  toIntentDemos,
} from './battleScreen/dtoAdapter'
import {
  baseAnimatedBlock,
  blockAbsorbedOf,
  consumeAnimatedBlock,
  displayAnimatedBlock,
  gainAnimatedBlock,
  guardResultOf,
  readAttackAnimationHit,
  resolveBattleElementCenter,
  updateDisplayedDexterity,
  type AnimatedBlockState,
} from './battleScreen/attackAnimation'
import {
  formatAttackIntentSummary,
  formatAttackScopeLabel,
  toAttackIntentSummarySegments,
} from './battleScreen/intentSummary'
import { CardChoiceModal } from './battleScreen/CardChoiceModal'
import type { HeroAtlas } from '../presentation/assets'
import { HeroAtlasImage } from './battleScreen/HeroAtlasImage'
import { idlePhaseFor } from './battleScreen/idlePhase'
import { BattleLogModal, RecordButtons } from './battleScreen/FinisherRecordModal'
import { pickTargetAtPoint, readTargetRegions } from './battleScreen/targetHitTest'
import {
  bodyHitAreaStyle,
  DisruptionHalo,
  disruptionHaloStyle,
  SleepZzz,
  sleepZzzStyle,
  PhaseAura,
  phaseRingStyle,
  slotTooltipContent,
  type ActorPhaseDemo,
} from './battleScreen/PhaseMarks'
import { characterSkillCutinDurationMs } from './battleScreen/characterSkillCutinPresentation'
import { findCaster, isHeroActor, skillKindOf, skillNameOf } from './battleScreen/skillCaster'
import { SHOW_SKIP_BUTTON } from './battleScreen/skipButton'
import { LegendaryCardCutin, type LegendaryCardBurst } from './battleScreen/LegendaryCardCutin'
import { legendaryCardCutinDurationMs, shouldShowLegendaryCutin } from './battleScreen/legendaryCardCutinPresentation'
import { cardDisplay } from '../components/cardDisplay'
import { skillUsageLine } from '../components/skillUsage'
import {
  formatComboDescription,
  formatMaxComboThisTurn,
  nextComboCost,
} from './battleScreen/comboPresentation'
import {
  ENERGY_CARRYOVER_DESCRIPTION,
  formatEnergyOrbValue,
  formatEnergyTooltipStatusLine,
  formatEnergyTooltipTitle,
} from './battleScreen/energyPresentation'
import {
  clampComboGauge,
  COMBO_GAUGE_DESCRIPTION,
  COMBO_GAUGE_MAX,
  getComboSkillAvailability,
  TACTICAL_SKILL_COST,
  TACTICAL_SKILL_DESCRIPTION,
  ULTIMATE_SKILL_COST,
  ULTIMATE_SKILL_DESCRIPTION,
} from './battleScreen/comboSkillPresentation'
import {
  findParticipantForActor,
  findPrimaryParticipant,
  projectParticipantForDisplay,
  placeActorsBySlot,
  replayEntryToActionResponse,
  replayPresentationAtEntryStart,
  replayPresentationAtPosition,
  snapshotActor,
  snapshotBattleState,
  snapshotParticipant,
} from './battleScreen/participantPresentation'
import {
  battleAudioCuesForEvent,
  battleContactSoundRecipe,
  battleSoundRecipeForEvent,
  bgmDuckPresetForEvent,
  comboToneTier,
  statusAudioCue,
  type BattleAudioCue,
} from './battleScreen/battleAudioCues'
import {
  BattleReplayControls,
  type ReplaySpeed,
} from './battleScreen/BattleReplayControls'
import {
  CombatFeedbackStack,
  type CombatFeedbackItem,
  type CombatFeedbackKind,
} from './battleScreen/CombatFeedbackLayer'
import {
  appendCombatFeedback,
  blockGainFeedbackText,
  combatFeedbackLifetimeMs,
} from './battleScreen/combatFeedbackTiming'
import {
  actorSizeClassForTier,
  resolveActorImpactAnchorY,
  resolveActorStageProfile,
  type ActorStage,
} from './battleScreen/actorVisualManifest'
import {
  normalizeMotionPlaybackSpeed,
  scaledOneShotMotionDuration,
} from './battleScreen/motionPresentation'
import {
  hasDrawPresentationTrigger,
  hasShufflePresentationTrigger,
} from './battleScreen/drawPresentation'
import {
  hasInlineDrawEvent,
  planInlineDraws,
  type DrawPileState,
  type InlineDrawAction,
} from './battleScreen/inlineDrawPlan'
import {
  CARD_SPAWN_MAX_SPRITES,
  CARD_SPAWN_MS,
  CARD_SPAWN_STAGGER_MS,
  parseAddCardNote,
  planHandSpawns,
  shownPilesGainedCard,
  type CardSpawnPile,
} from './battleScreen/cardSpawnPlan'
import {
  resolveFeedbackStatusId,
  statusFeedbackText,
} from './battleScreen/statusFeedback'
import { attackGainFeedbackText } from './battleScreen/attackGainFeedback'
import { HEROES_WITH_OWN_UI, actorSheet, background, battlePile, heroCutin, heroUiPhase, heroStandingHd, heroStandingId, heroUi, heroUiGlow, intentIcon, potionIcon, statusIcon, tacticalPortraitHd, type HeroUiPart } from '../presentation/assets'
import { actorBottom } from '../dialogue/stage'
import type { BattleTutorialControl } from './battleScreen/tutorialControl'
import { cardFlightMs, handLayout, PLAY_LIFT_PX } from './battleScreen/handPresentation'
import './BattleScreen.css'
import './BattleAstral.css'
import { StrikeAccent, SkillSeal, FinishTrim } from './battleScreen/BattleAccents'
import './BattleGilded.css'
import './battleScreen/BattleEffects.css'
import './battleScreen/CharacterArt.css'
import type { ArtTheme } from '../presentation/presentationSettings'
import { stageSize } from '../stage'

// -------------------- Exported intermediate types --------------------

export type HpLv = '0' | '1' | '2' | '3'

export type RelicDemo = {
  icon: string
  rarity: CardRarity
  name: string
  desc: string
}

export type PotionDemo = {
  icon: string
  rarity?: CardRarity
  name?: string
  desc?: string
  empty?: boolean
  onClick?: () => void
}

export type BuffKind = 'block' | 'buff' | 'debuff'

export type BuffDemo = {
  kind: BuffKind
  icon: string
  num: number
  name: string
  desc: string
}

export type IntentKind = 'attack' | 'defend' | 'buff' | 'heal' | 'unknown'

/** 通常/ランダム/全体の攻撃予定を、種類ごとの独立した行へ投影するための内訳。 */
export type IntentAttackBreakdown = {
  single?: number
  random?: number
  all?: number
  hits?: number
  singleHits?: number
  randomHits?: number
  allHits?: number
  total?: number
  /** このターンに放電で払う帯電（ダメージの合計に入っている。数の横に稲妻の印を出す）。 */
  discharge?: number
}

export type IntentDemo = {
  kind: IntentKind
  icon: string
  num?: number
  name: string
  desc: string
  /** kind='attack' のとき per-scope 内訳 (色分け表示用)。 */
  attack?: IntentAttackBreakdown
}

export type SpriteKind = 'hero' | 'ally' | 'enemy' | 'elite'

/** Character animation state. New sprite sheets can be added without changing Slot markup. */
export type CharacterMotion = 'idle' | AttackMotion | SkillMotion | 'guard' | 'cast' | 'hurt' | 'down' | 'still'
export type AttackMotion = 'attack' | 'attackAlt' | 'attackThird'
/** skill は従来の奥義。転身の動→静だけは専用の行を持つ。 */
type SkillMotion = 'skill' | 'tactical' | 'tacticalReturn'

/** 横一列のシート、または複数の動きでセルを共有するアトラス。 */
export type SpriteSheetDemo = {
  src: string
  atlas?: HeroAtlas
  frameWidth: number
  frameHeight: number
  frameCount: number
  durationMs: number
  /** Idle usually loops; one-shot attack/hurt sheets stop on their final valid frame. */
  loop: boolean
  /**
   * 表示高さ（tier の高さ）に対応するフレームの高さ。省略時は frameHeight。
   * frameHeight の方が大きいシートは、足元をそろえたまま上にはみ出して描く（剣を振り上げる奥義など）。
   */
  baseFrameHeight?: number
}

// 業招きのみ専用の4列シート。従来と同じ16コマ・800ms。
const miasma: SpriteSheetDemo = {
  src: actorSheet('heroes', 'striker_cain', 'miasma'),
  atlas: { size: 128, columns: 4, indices: Array.from({ length: 16 }, (_, i) => i) },
  frameWidth: 128, frameHeight: 128, frameCount: 16, durationMs: 800, loop: false,
}

export type CharacterDemo = {
  occupied: boolean
  /** Stable battle identity used only to anchor presentation overlays. */
  instanceId?: string
  name: string
  desc: string
  sprite: string
  spriteKind: SpriteKind
  /** 絵を左右反転して出す（サモンカードで呼んだ敵。味方の向きにする）。 */
  mirrored?: boolean
  /** PNG 等の立ち絵 URL。指定時は text sprite ではなく <img> で描画する。 */
  image?: string
  /** Motion-specific sheets. `image` remains the static loading/error fallback. */
  animations?: Partial<Record<CharacterMotion, SpriteSheetDemo>>
  /** 位相（静・動）。位相なしは undefined。 */
  phase?: ActorPhaseDemo
  /** 攪乱の数（0 = なし）。頭上の混乱の輪と、行動失敗の表示に使う。 */
  disruption?: number
  /** 休眠の数（0 = なし）。目を閉じたコマで止め、頭の上に「ｚｚｚ」を出す（2026-12-05〜）。 */
  sleep?: number
  /** ツールチップの見出しに使うキャラ名（主人公はキャラクター名。頭上の名前とは別）。 */
  charName?: string
  /** 操作しているアカウント（人が操作する主人公だけ）。ツールチップの見出しの括弧に出す。 */
  controllerLabel?: string
  /** 現在の能力値（ツールチップ用）。分からない値は undefined。 */
  stats?: ActorCurrentStats
  /** キャラのサイズ段階 (1 〜 10)。1 = スライム級の小型、5 = 標準、10 = 巨大ボス級。
   *  立ち絵 image 表示時は heightTier に応じて高さが決定される (縦横比は維持)。 */
  heightTier?: number
  /**
   * 新規格（128×128 共通キャンバス）のキャラの表示寸法。あるときは heightTier より優先し、
   * 全キャラ同じ倍率で表示する（大きさは絵の中に描かれている）。
   */
  stage?: ActorStage
  /** Playable-character passive shown when hovering the character sprite. */
  traitName?: string
  /** Marker-bearing passive text rendered with the common card tooltip. */
  traitDescription?: string
  classTraitName?: string
  classTraitEffects?: string
  /** 登場時行動（戦闘開始時に使うカード ID、記載順）。説明に名前を出す。 */
  openingActions?: string[]
  /** 場に出ている持続効果（アーツカード。闘気循環など）。バフ・デバフ以外の効果をカーソルの説明に出す。 */
  powers?: { name: string; description: string }[]
  hpCur: number
  hpMax: number
  hpLv: HpLv
  /** Why: ブロック値は buff/debuff とは別に HP バー右端で表示する。
   *  0 のときは UI を出さない。 */
  blockValue: number
  /** 位相の倍率を入れないブロック量（blockValue と違う時だけ、数字を位相の色で出す）。 */
  blockBase?: number
  /** 単一の intent (敵の次行動)。intents が無いときの後方互換。 */
  intent?: IntentDemo
  /** 複数チップ表示 (hero の通常/ランダム/全体予定攻撃を分けて表示する用)。 */
  intents?: IntentDemo[]
  buffs: BuffDemo[]
}

/** キャラにカーソルを合わせた時に見せる、現在の能力値。 */
export type ActorCurrentStats = {
  handCount?: number
  attack?: number
  defense?: number
  drawPerTurn?: number
  energy?: number
  energyPerTurn?: number
}

export type HandCardDemo = {
  /** Replay cards retain their source instance so the hand can hide them once played. */
  instanceId?: string
  name: string
  cost: number | string
  comboReductionEligible?: boolean
  comboContinues?: boolean
  comboRingHighlighted?: boolean
  wildDisabled?: boolean
  cardUsageLimitReached?: boolean
  costUnavailable?: boolean
  /** 現在コストと異なる、コンボ参照用の元コスト。変更なしは null/undefined。 */
  costOrig?: number | null
  /** Original definition cost retained for the hover breakdown even when unchanged. */
  costOriginal?: number | null
  costChanges?: BattleCardInstanceDto['costChanges']
  /** Armed 伏策 presentation, normally populated only for Exhaust cards. */
  isContingencyArmed?: boolean
  contingencyTriggerText?: string | null
  type: CardType
  rarity: CardRarity
  poolClass?: import('../api/catalog').CardPoolClass | null
  /** カード定義 ID（イラストの解決用）。 */
  cardId?: string
  art?: ReactNode
  playable?: boolean
  unavailableReason?: string
  /** 「条件：〇〇。」を満たしていない理由（満たしている・条件が無い時は null）。条件の行だけを赤くするのに使う。 */
  unmetReason?: string | null
  desc: string
  /** 強化済みフラグ。Card 側でバッジを描画。 */
  upgraded?: boolean
  /** 通常版テキスト。右クリック長押しで強化版と切替表示するため両方保持。 */
  description?: string
  /** 強化版テキスト (未定義カードでは null/undefined)。 */
  upgradedDescription?: string | null
}

// -------------------- Props --------------------

type Props = {
  accountId: string
  /** ラン全体の最新 snapshot。TopBar (gold/playSeconds/deck/relics) の表示用。 */
  snapshot: RunSnapshotDto
  onBattleResolved: (result: RunSnapshotDto | RunResultDto) => void
  /** TopBar の MAP ボタン押下で BattleScreen → MapScreen へ peek 切替する。 */
  onTogglePeek?: () => void
  /** Why: peek 中も親が live battle state を TopBar に表示できるよう、state
   *  更新ごとに親へ通知する。null は battle 終了 (clear) を意味する。 */
  onBattleStateChange?: (state: BattleStateDto | null) => void
  /** TopBar メニューボタン / ESC でゲーム内メニューを開閉する。
   *  state は MapScreen が保持する (戦闘中 abandon/exit のフローを共有するため)。 */
  menuOpen?: boolean
  onOpenMenu?: () => void
  /** チュートリアルとして動かす（操作の許可・操作待ちの通知・決着の通知。finalize はしない）。 */
  tutorial?: BattleTutorialControl
}

/** 戦闘の画面の中身。操作するキャラを替えるたびに作り直す（外側の BattleScreen が鍵を替える）。 */
type InnerProps = Props & {
  /** パーティの戦闘で操作中のキャラ。null は今までどおり（最初の主人公）。 */
  controlledParticipantId: string | null
  /** 操作キャラを替えた直後に引き継ぐ、サーバーの状態（読み直さずに続ける）。 */
  initialBattleState: BattleStateDto | null
  /** 操作キャラを替える。rawState はサーバーの状態（写し替える前）。 */
  onControlParticipant: (participantId: string, rawState: BattleStateDto) => void
}

// -------------------- Animation timing --------------------

const STEP_DELAY_MS = 80         // 既存 fallback (汎用 event)
/** 敵が使ったカード名を読ませる間。 */
const ENEMY_CARD_ACTION_READ_MS = 650
/** 幕 → 戦闘背景の演出（背景画像は BattleScreen.css の .battle[data-act]）。 */
const BATTLE_AMBIENT_SCENES: Readonly<Record<number, string>> = {
  1: 'battle_forest',
  2: 'battle_cave',
  3: 'battle_hell',
}
/** 攪乱で行動が失敗したときに「失敗！」を読ませる間。 */
const ACTION_FAILED_READ_MS = 700
/** 毒のダメージ（緑の数字と光）を見せる間。 */
const POISON_TICK_READ_MS = 800
/** 敵によるバフ・デバフ・ブロック・回復は発光が見えるまで少し待つ。 */
const ENEMY_SUPPORT_EFFECT_MS = 320
// Readability floors used when an actor has no authored motion duration.
// A valid manifest duration takes precedence, and the slot keyframes receive
// that same value so the sheet and physical lunge always finish together.
// Contact deliberately lands before halfway, leaving a readable recovery.
const ATTACK_SLIDE_MS = 440      // minimum anticipation -> lunge -> recovery
const ATTACK_CONTACT_MS = 180    // hit feedback is emitted at the lunge apex
const HIT_FLASH_MS = 420         // minimum red flash + recoil
// 手札カード exit (捨札方向に縮小フェード / 喪失行きは中央拡大→回転消滅)。
// M6.9: 喪失アニメは 700ms (中央移動 + ホールド + 回転消滅) なので長い方に合わせる。
//  短い discard アニメ (260ms) は完了後に DOM が残るがレイアウト的に害無し
//  (.is-leaving は pointer-events: none)。
const CARD_LEAVE_MS = 700
const REENACT_APPEAR_MS = 140
const REENACT_HOLD_MS = 260
const REENACT_LEAVE_MS = 160
/** 残光による再実行は、演出（残像・斬撃・札）が読めるように少し長く見せる。 */
const AFTERIMAGE_EXTRA_HOLD_MS = 320
/** ターン終了後の再生で、手札から札が捨札・除外へ消える動き（is-leaving）を見せる間。 */
const HAND_LEAVE_READ_MS = 420
// Why: 死亡アニメーションは廃止 (ユーザ要望)。HP=0 で alive filter から外れて
// 自然消滅するため、後追い blink は入れない。
// 例外: down シートを持つキャラ（新規格で作ったキャラ）は HP 0 でも残り、倒れる姿勢で止まる。
/** 主人公専用の戦闘操作UIを CSS 変数で渡す（専用UIが無い主人公は共通の枠のまま）。 */
function heroUiStyle(heroId: string | undefined, theme: ArtTheme): CSSProperties | undefined {
  if (!heroId) return undefined
  const glow = { '--hero-ui-glow': heroUiGlow(heroId) }
  if (!HEROES_WITH_OWN_UI.has(heroId)) return glow as CSSProperties
  const parts: readonly HeroUiPart[] = ['combo', 'tactical', 'ultimate', 'ready', 'energy']
  return { ...glow, ...Object.fromEntries(parts.map(part => [`--hero-ui-${part}`, `url('${heroUi(heroId, part, theme)}')`])) } as CSSProperties
}

/**
 * 新規格のキャラのキャンバス下端（スロット上端からの y）。CSS の .sprite--stage と合わせる。
 * キャンバスの足元の下には 4 ドット（×2 = 8px）の余白があるので、影の中心 y=190 に足が乗るよう
 * キャンバス下端を 198 に置く（slot 高 260 − bottom 62）。
 */
const STAGE_CANVAS_BOTTOM_Y = 198
/** 戦技・奥義の効果を出す時点。コマ数が異なっても従来の割合を保つ。 */
const SKILL_RELEASE_RATIO = 5 / 8
/** カードに能力（双究など）が付くときの光の長さ。半分の時点で付与後の見た目に差し替える。 */
/** カードに能力が付く光の長さ。CSS の card-augment-glow と同じ。 */
const CARD_AUGMENT_GLOW_MS = 1000
/** 山札・捨札・除外への刻印: 山から中央へ出る・刻印後に読ませる・山へ戻るまでの長さ。 */
const ENGRAVE_SHOW_ARRIVE_MS = 320
const ENGRAVE_SHOW_READ_MS = 420
const ENGRAVE_SHOW_LEAVE_MS = 300
/** 光が最大（文字が読めない）の間に見た目を差し替える時点（全体に対する割合）。 */
const CARD_AUGMENT_SWAP_RATIO = 0.45
/**
 * スキルカードのモーションで、効果を出すまで待つ割合。
 * guard: 構えが固まる 2/6 コマ目でブロックを付ける。cast: 刀に力が宿る 3/6 コマ目で効果を出す。
 */
const SKILL_CARD_MOTION_RELEASE_RATIO: Readonly<Record<CardMotion, number>> = {
  guard: 2 / 6,
  cast: 3 / 6,
  attack: 3 / 6,
}
/** 伏策が発動したときに、中央のカードを見せる追加の時間（判子と光を読ませる）。 */
const CONTINGENCY_TRIGGER_EXTRA_MS = 420
/** 伏策の発動タイミング（Core の ContingencyTriggerTiming）→ 判子の下に出す言葉。 */
const CONTINGENCY_TIMING_LABEL: Readonly<Record<string, string>> = {
  TurnStart: 'ターン開始時',
  BeforeEnemyAttack: '相手の攻撃時',
  ComboReached: 'コンボ達成時',
}
/** ダウンモーションの後、敗北処理へ進む前に倒れた姿を見せる時間。 */
const DOWN_HOLD_MS = 500
/** 勝敗が決まってから、勝利の表示・結果画面へ進むまでの間（倒れた側を見せる）。 */
const OUTCOME_HOLD_MS = 1000
/** 倒れる姿勢を持たないキャラが、HP 0 になってから点滅して消えるまでの時間（CSS の is-dying と合わせる）。 */
const DEATH_BLINK_MS = 720

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Why: attack/hit アニメーション中の slot を className で識別するため
 *  の transient state。
 *  - attackerId: 攻撃中の slot (1 つ、slide 中)
 *  - hitIds: 同じ攻撃 burst で被弾した slot 群 (全体攻撃で複数同時 flash)
 *  死亡演出はユーザ要望で廃止 (HP=0 即フィルタで自然消滅)。 */
type SlotAnim = {
  attackerId?: string
  attackerSide?: 'Ally' | 'Enemy'
  /** 攻撃者が持っている型を順番に再生する。 */
  attackMotion?: AttackMotion
  /** 戦技・奥義の発動モーションを再生中のキャラ。 */
  skill?: { casterId: string; motion: SkillMotion }
  /** スキルカードを使い、そのモーション（防御 / それ以外）を再生中のキャラ。 */
  cardMotion?: { casterId: string; motion: CardMotion }
  hitIds?: ReadonlyArray<string>
  blockedIds?: ReadonlyArray<string>
  playbackSpeed?: number
}

// -------------------- Layout helpers --------------------

/**
 * Why: キャラ立ち絵の高さ段階 (1〜10) → px 換算。
 * tier 1 = スライム級小型 (60px), tier 5 = 標準 (160px),
 * tier 10 = 巨大ボス級 (260px)。線形に約 22px ずつ増加。
 * 縦横比は <img> 自身が維持するので width は auto。
 */
function heightForTier(tier: number): number {
  const clamped = Math.max(1, Math.min(10, Math.round(tier)))
  return 38 + clamped * 22  // 1→60, 5→148, 10→258
}

function emptyCharacterSlot(): CharacterDemo {
  return {
    occupied: false,
    name: '',
    desc: '',
    sprite: '',
    spriteKind: 'enemy',
    hpCur: 0,
    hpMax: 0,
    hpLv: '0',
    blockValue: 0,
    buffs: [],
  }
}

/** ほかの人の戦技・奥義の、小さな知らせ（ルームの戦闘）。 */
type SkillNotice = {
  id: number
  kind: 'tactical' | 'ultimate'
  characterId: string
  /** 使った人（席の名前）。 */
  seat: string
  /** 技の名前。 */
  name: string
  /** 使ったキャラの頭上に出す時の位置（.app-stage の中の座標）。無ければ画面の上の中央。 */
  anchor?: { actorId: string; x: number; y: number }
}
/** 小さな知らせを出しておく時間。 */
const SKILL_NOTICE_MS = 2200
/** 小さな知らせを出してから、効果の演出へ進むまでの間（全面のカットインのように待たせない）。 */
const SKILL_NOTICE_LEAD_MS = 320

type CharacterSkillBurst = {
  id: number
  kind: 'tactical' | 'ultimate'
  characterId: string
  characterClass: CharacterSoundClass
  name: string
  portrait: string
  durationMs: number
}

function toCharacterSoundClass(value: string | undefined): CharacterSoundClass {
  switch (value?.toLowerCase()) {
    case 'guardian': return 'Guardian'
    case 'tactician': return 'Tactician'
    case 'enhancer': return 'Enhancer'
    default: return 'Striker'
  }
}

function padSlots(chars: Array<CharacterDemo | null>, n: number): CharacterDemo[] {
  const out = chars.slice(0, n).map(character => character ?? emptyCharacterSlot())
  while (out.length < n) {
    out.push(emptyCharacterSlot())
  }
  return out.slice(0, n)
}

// -------------------- Small sub-components --------------------

function useTip(c: TooltipContent | null) {
  return useTooltipTarget(c)
}

// Relic / Potion 内部コンポーネントは battle__hud 撤去 (TopBar 統合) で
// 不要になったため削除。RelicDemo / PotionDemo 型は他から参照されていれば残す。

function StatusBuff({ buff }: { buff: BuffDemo }) {
  const tip = useTip({ name: buff.name, desc: buff.desc, suppressRefs: true })
  const isImageIcon = buff.icon.startsWith('/')
  return (
    <span className={`status-buff status-buff--${buff.kind}`} {...tip}>
      {isImageIcon ? (
        <img className="status-buff__icon-img" src={buff.icon}
             alt="" draggable={false} />
      ) : (
        buff.icon
      )}
      <span className="status-buff__num">{buff.num}</span>
    </span>
  )
}

/** Why: ブロック値を HP バー右端で表示する専用コンポーネント。
 *  buff/debuff と異なり、数字はアイコン中央に大きめに重ねる仕様 (ユーザ要望)。 */
function StatusBlock({ value, base, phase }: { value: number; base?: number; phase?: 'calm' | 'motion' }) {
  // 位相でブロックが変わっている間は、数字を位相の色で出す（静 1.5 倍・動 0.5 倍。2026-12-10〜）。
  const scaledBy = phase && base !== undefined && base !== value ? phase : undefined
  const tip = useTip({
    name: 'ブロック',
    desc: scaledBy
      ? `ダメージを${value}軽減する。\n位相：[P:${scaledBy}]でブロックが${scaledBy === 'calm' ? '1.5' : '0.5'}倍になっている（位相が無ければ${base}）。`
      : `ダメージを${value}軽減する。`,
  })
  return (
    <div className="status-block" data-phase={scaledBy} {...tip}>
      <img className="status-block__icon-img"
           src={statusIcon('block')}
           alt="" draggable={false} />
      <span className="status-block__num">{value}</span>
    </div>
  )
}

/** Why: HP バー幅 (100px) に収まるよう、長い名前は font-size を縮める。
 *  max-width: 12ch でのトランケート (...) は Japanese full-width に弱く
 *  「ケーブ・…」のように短い名前まで切れていたため廃止。 */
function StatusName({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fontSize, setFontSize] = useState(12)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Measure scrollWidth at baseline; if overflow, scale down proportionally.
    el.style.fontSize = '12px'
    const sw = el.scrollWidth
    const containerWidth = 100  // matches HP bar / slot width
    if (sw > containerWidth) {
      const next = Math.max(7, Math.floor(12 * containerWidth / sw))
      setFontSize(next)
    } else {
      setFontSize(12)
    }
  }, [name])
  return (
    <div
      ref={ref}
      className="status-name"
      style={{ fontSize: `${fontSize}px` }}
      title={name}
    >
      {name}
    </div>
  )
}

/** 単一 intent の中身 (icon + 値群)。tooltip 用 props は外から渡される。 */
function IntentSegment({
  intent,
  tipProps,
}: {
  intent: IntentDemo
  tipProps: ReturnType<typeof useTooltipTarget>
}) {
  const isImageIcon = intent.icon.startsWith('/')

  const renderIcon = () => (isImageIcon ? (
    <img className="intent__icon intent__icon--img" src={intent.icon}
         alt="" draggable={false} />
  ) : (
    <span className="intent__icon">{intent.icon}</span>
  ))

  const renderAttackScopeIcon = (scope: 'single' | 'random' | 'all') => {
    const src = scope === 'all'
      ? intentIcon('attack_all')
      : scope === 'random'
        ? intentIcon('attack_random')
        : intentIcon('attack')
    return <img className="intent__icon intent__icon--img" src={src} alt="" draggable={false} />
  }

  if (intent.kind === 'attack' && intent.attack) {
    const segments = toAttackIntentSummarySegments(intent.attack)
    return (
      <span className="intent__seg intent__seg--attack intent__seg--attack-scopes" {...tipProps}>
        <span className="intent__nums">
          {segments.map(segment => (
            <span className="intent__scope-row" key={segment.scope}>
              {renderAttackScopeIcon(segment.scope)}
              <span
                className="intent__scope-summary"
                data-attack-summary={formatAttackIntentSummary(segment)}
              >
                <span className={`intent__num intent__num--${segment.scope}`}>
                  {segment.total}
                </span>
                <span className="intent__scope-meta">
                  <span
                    className={`intent__scope-label intent__scope-label--${segment.scope}`}
                  >
                    {formatAttackScopeLabel(segment.scope)}
                  </span>
                  <span className="intent__hit-count">{segment.hits}HIT</span>
                </span>
              </span>
            </span>
          ))}
        </span>
      </span>
    )
  }

  return (
    <span className={`intent__seg intent__seg--${intent.kind}`} {...tipProps}>
      {renderIcon()}
      {intent.num !== undefined ? (
        <span className="intent__num">{intent.num}</span>
      ) : null}
    </span>
  )
}

function IntentChip({ intent }: { intent: IntentDemo }) {
  const tip = useTip({ name: intent.name, desc: intent.desc })
  return (
    <div className={`intent intent--${intent.kind}`}>
      <IntentSegment intent={intent} tipProps={tip} />
    </div>
  )
}

/** Why: 複数 intent (攻撃 + 防御 など) を 1 行動につき 1 行で並べる。
 *  - 攻撃内の Single / Random / All もそれぞれ独立した行にする
 *  - hover でどの segment に当てても全 intent の name/desc を統合した
 *    tooltip を表示 (片方だけでなく両方の説明を見たい、というユーザ要望) */
export function IntentChipRow({ intents }: { intents: IntentDemo[] }) {
  // Why: tooltip 重複削除。タイトルは ＆ 区切り、本文は intent ごとに ■ + desc
  // のみ (■ の後の name 重複を廃止)、複数 intent は改行で並べる。
  const mergedName = intents.map(i => i.name).join(' ＆ ')
  const mergedDesc = intents.map(i => `■ ${i.desc}`).join('\n')
  const tip = useTip({ name: mergedName, desc: mergedDesc })
  return (
    <div className={`intent intent--row${intents.length > 1 ? ' intent--multi' : ''}`}>
      {intents.map((it, i) => (
        <IntentSegment key={i} intent={it} tipProps={tip} />
      ))}
    </div>
  )
}

type SlotProps = {
  char: CharacterDemo
  /** 待機中の上下の動きを枠ごとにずらす割合（0〜1、idlePhaseFor）。 */
  idlePhase?: number
  isTargeted?: boolean
  /** Why: 同サイドの occupied slot が 1 だけ (= 選択肢が無い) のとき、
   *  ターゲティング三角形 + sprite glow を描かない。内部の isTargeted
   *  state は維持して、視覚だけ抑制する (ユーザ要望)。 */
  showTargetVisual?: boolean
  /** Why: 攻撃中 / 被弾中の演出クラス付与用 (死亡演出は廃止)。 */
  attackingDir?: 'toward-enemy' | 'toward-ally'
  richEffects?: boolean
  /** 攻撃中に使うモーション。省略時は attack。 */
  attackMotion?: AttackMotion
  /** 戦技・奥義の発動モーション中。 */
  skillMotion?: SkillMotion
  /** スキルカードのモーション中（防御効果あり = guard、それ以外 = cast）。 */
  cardMotion?: CardMotion | null
  isHit?: boolean
  isBlocked?: boolean
  /** 撃破された直後（点滅して消える）。 */
  isDying?: boolean
  /** Replay speed applied only while this slot is in a one-shot motion. */
  motionPlaybackSpeed?: number
  onClick?: () => void
  /** Opens this ally's participant action feed without changing battle targeting. */
  onViewActions?: () => void
  /** 今このキャラの行動を見ている（「行動」が押した状態。もう一度押すと戻る）。 */
  viewingActions?: boolean
  replayFeedState?: 'live' | 'ready' | 'complete'
  participantReady?: boolean
  feedbackItems?: readonly CombatFeedbackItem[]
  /** 敵がこの瞬間に使っているカード名（頭上に札として表示）。 */
  actionLabel?: { id: number; text: string } | null
  /** バフ・デバフ・ブロック・回復を受けた瞬間の発光エフェクト。 */
  aura?: { id: number; kind: SlotAuraKind } | null
  /** 後ろ（奥）の列に出す時の位置（味方の側の、敵に近い端からの px）。前の列なら渡さない。 */
  backRowOffsetPx?: number
  /** 今まさに場に出た（召喚された）所。足元の魔法陣と光の柱を出し、姿を光から現す。 */
  summoning?: boolean
}

/** curse = カース「断絶」で現在コンボが 0 に戻された時の、紫と黒の呪い。 */
const NO_SPAWN_HIDDEN: ReadonlySet<string> = new Set()

type SlotAuraKind = 'buff' | 'debuff' | 'block' | 'heal' | 'poison' | 'burn' | 'curse'
/** 呪いは、ほかの光より長く見せる。BattleScreen.css の slot-aura-curse と同じ長さ。 */
const CURSE_AURA_MS = 1100

/**
 * 敵の行動再生用の参加者表現。敵の手札の中身は公開しないため、
 * 再生に必要な識別子とエナジーだけを持つ（計画はターン開始時に完了済み＝Ready）。
 */
function enemyReplayParticipant(summary: EnemyParticipantSummaryDto): BattleParticipantDto {
  return {
    participantId: summary.participantId,
    actorInstanceId: summary.actorInstanceId,
    controllerKind: 'Cpu',
    ownerPlayerSlot: null,
    characterId: '',
    targetAllyIndex: null,
    targetEnemyIndex: null,
    energy: summary.energy,
    energyPerTurn: 0,
    drawPerTurn: 0,
    drawPile: [],
    hand: [],
    discardPile: [],
    exhaustPile: [],
    summonHeld: [],
    powerCards: [],
    comboCount: 0,
    maxComboThisTurn: 0,
    comboGauge: 0,
    lastPlayedOrigCost: null,
    nextCardComboFreePass: false,
    wildUsedInCurrentCombo: false,
    usedCharacterSkillIdsThisTurn: [],
    characterSkillUsesThisTurn: {},
    cardUsesThisTurn: {},
    cardUseLockedThisTurn: false,
    ownedRelicIds: [],
    backpack: emptyPack,
    potionUsesThisTurn: {},
    pendingCardPlay: null,
    cpuCardPlaysThisTurn: 0,
    isReady: true,
  }
}

type BattleReplayViewState = {
  /** Frozen fallback for legacy entries that predate decision snapshots. */
  battle: BattleStateDto
  participant: BattleParticipantDto
  actor: CombatActorDto
  subjectName: string
  /** The replay feed is immutable across live turn transitions. */
  turn: number
  entries: BattleReplayEntryDto[]
  feedState: string
  latestSequence: number
  position: number
  playing: boolean
  speed: ReplaySpeed
  loading: boolean
  /** Forces a fresh playback even when restart is pressed at position zero. */
  playbackEpoch: number
  /** True while playback is parked at the append-only live/ready tail. */
  followTail: boolean
}

type ReplayActionCardState = {
  demo: HandCardDemo
  stage: 'idle' | 'centering' | 'holding' | 'leaving'
  destination: ReturnType<typeof battleCardDestination>
  /** .app-stage ローカル座標。手札位置 → 中央 → 捨札または除外。 */
  startX: number
  startY: number
  destX: number
  destY: number
  /** ほかの人が使ったカード: 画面の中央ではなく、このキャラの頭上に小さく出す（カードの下端の中央をここへ置く）。 */
  overhead?: { actorId: string; x: number; y: number }
}

/**
 * キャラの頭上の位置（.app-stage の中の座標。絵の上端の中央）。キャラが画面に無ければ null。
 * ほかの人が使ったカード・戦技の知らせを、使ったキャラの上に出すのに使う。
 */
function actorHeadPoint(actorInstanceId: string | null | undefined): { x: number; y: number } | null {
  if (!actorInstanceId) return null
  const slot = Array.from(document.querySelectorAll<HTMLElement>('.battle-screen [data-actor-id]'))
    .find(element => element.dataset.actorId === actorInstanceId)
  if (!slot) return null
  const rect = (slot.querySelector<HTMLElement>('.sprite') ?? slot).getBoundingClientRect()
  const appRect = document.querySelector<HTMLElement>('.app-stage')?.getBoundingClientRect()
  const scaleX = appRect && appRect.width > 0 ? appRect.width / stageSize().width : 1
  const scaleY = appRect && appRect.height > 0 ? appRect.height / stageSize().height : 1
  const x = (rect.left + rect.width / 2 - (appRect?.left ?? 0)) / scaleX
  const y = (rect.top - (appRect?.top ?? 0)) / scaleY
  // 画面の端・上のバーにはみ出さない所へ寄せる。
  return { x: Math.min(stageSize().width - 120, Math.max(120, x)), y: Math.min(560, Math.max(230, y)) }
}

type ReenactCardState = {
  id: string
  demo: HandCardDemo
  stage: 'appearing' | 'holding' | 'leaving'
  movement?: 'popup'
    | 'contingency-discard'
    | 'contingency-exhaust'
    | 'contingency-draw'
    | 'contingency-hand'
    | 'contingency-none'
  fromX?: number
  fromY?: number
  toX?: number
  toY?: number
  /** 伏策の発動: 判子の下に出す発動タイミング（例: 相手の攻撃時）。空文字なら条件は出さない。 */
  contingencyTrigger?: string
  /** 中央のカードの絵の持ち主（敵カードで専用のイラストが無い時に、その敵のドット絵を出す）。 */
  artOwner?: CardArtOwner | null
  /** 伏策の発動: 判子に転記する、発動した効果の説明文（伏策条件の行より後）。 */
  contingencyEffect?: string
  /** 残光による再実行（残像・光の斬撃・「残光」の札で見せる）。count は「1/3」のような何回目か（無ければ空）。 */
  afterimage?: { count: string }
}

/**
 * 手札以外（山札・捨札・除外）のカードへの刻印の演出（2026-12-04〜）。
 * その山から画面中央へカードが出て、手札への刻印と同じ光り方で刻印され、元の山へ戻る。
 * 何枚もまとめて刻印された時は横に並べて同時に見せる。
 */
type EngraveShowState = {
  id: string
  pile: 'draw' | 'discard' | 'exhaust'
  cards: { key: string; before: HandCardDemo; after: HandCardDemo }[]
  stage: 'appearing' | 'holding' | 'leaving'
  /** 光っている間（手札の is-augmenting と同じ光）。 */
  glowMs: number | null
  /** 光が最大になって、付与後の見た目に差し替えたか。 */
  swapped: boolean
  fromX: number
  fromY: number
}

/** 刻印の演出で中央に並べるカードの拡大率（枚数が多いほど小さくして画面に収める）。 */
function engraveShowScale(count: number): number {
  if (count <= 1) return 1.6
  if (count === 2) return 1.4
  if (count <= 4) return 1.1
  if (count <= 6) return 0.85
  return 0.7
}

/** 再実行の印（"afterimage:1/3" / "afterimage:continued"）から、残光の演出に出す回数を取り出す。残光でなければ null。 */
// eslint-disable-next-line react-refresh/only-export-components
export function afterimageCountFromNote(note: string | null | undefined): string | null {
  if (!note || !note.startsWith('afterimage')) return null
  const count = note.slice('afterimage:'.length)
  return /^\d+\/\d+$/.test(count) ? count : ''
}

/** カードの説明文から、伏策条件の行より後（発動した時に実行される効果）を取り出す。 */
// eslint-disable-next-line react-refresh/only-export-components
export function contingencyEffectText(description: string | null | undefined): string {
  const lines = (description ?? '').replace(/\\n/g, '\n').split('\n')
  const at = lines.findIndex(line => line.includes('[K:contingency]'))
  return (at >= 0 ? lines.slice(at + 1) : lines).filter(line => line.trim() !== '').join('\n')
}

type PendingContingencyCard = {
  card: BattleCardInstanceDto
  destination: 'discard' | 'exhaust'
}

function battleCardDescription(
  card: BattleCardInstanceDto,
  catalog: CardCatalog | null,
): string {
  const definition = catalog?.[card.cardDefinitionId]
  return card.isUpgraded
    ? card.adjustedUpgradedDescription
      ?? card.adjustedDescription
      ?? definition?.upgradedDescription
      ?? definition?.description
      ?? ''
    : card.adjustedDescription ?? definition?.description ?? ''
}

function battleCardDestination(description: string): 'discard' | 'exhaust' {
  return description.includes('[K:contingency]') || description.includes('[K:exhaust]') ? 'exhaust' : 'discard'
}

function findPendingContingencyCard(
  battle: BattleStateDto,
  catalog: CardCatalog | null,
): PendingContingencyCard | null {
  const owners = [
    {
      pendingCardPlay: battle.pendingCardPlay,
      exhaustPile: battle.exhaustPile,
    },
    ...(battle.participants ?? []).map(participant => ({
      pendingCardPlay: participant.pendingCardPlay,
      exhaustPile: participant.exhaustPile,
    })),
  ]

  for (const owner of owners) {
    const pendingId = owner.pendingCardPlay?.cardInstanceId
    if (!pendingId) continue
    const card = owner.exhaustPile.find(candidate => candidate.instanceId === pendingId)
    if (!card) continue
    const description = battleCardDescription(card, catalog)
    if (!/\[K:contingency\]/.test(description)) continue
    return {
      card,
      destination: /\[K:exhaust\]/.test(description) ? 'exhaust' : 'discard',
    }
  }

  return null
}

/** ルームの戦闘で、ほかの人から受けた物の知らせ。 */
type ReceivedNotice = {
  id: string
  received: ReceivedAction
  card: BattleReplayCardDto | null
  /** 使った人のキャラ（基本カードの絵違いを、その人の物で出す）。 */
  heroId: string | null
}
/** 受けた知らせを出しておく長さと、同時に並べる数。 */
const RECEIVED_NOTICE_MS = 4500
const RECEIVED_NOTICE_MAX = 4

/** 演出中のブロックの上書きで、位相の倍率を入れない値の差分を入れておくキー（キャラの ID と重ならない）。 */
const blockBaseOverlayKey = (actorInstanceId: string) => `${actorInstanceId}#base`

type PlayStepsOptions = {
  /** Replay uses its immutable before-state instead of the changing live state. */
  baselineState?: BattleStateDto
  /** Never commits/finalizes live battle state; animations only. */
  presentationOnly?: boolean
  /**
   * ほかの人の行動を、自分の手札・山を出したまま流す時（ルームの戦闘）。
   * カードが増える演出は、自分の手札・山に実際に入った分だけ出す（ほかの人の山に入った分は出さない）。
   */
  remoteActor?: boolean
  speed?: number
  isCancelled?: () => boolean
  /** 打ち切りの合図。来たら、演出の途中の待ちをすぐ終わらせる（isCancelled を渡さなければ、これで打ち切りも見る）。 */
  signal?: AbortSignal
}

/** 流している最中の、ほかの人の行動の再生（ルームの戦闘）。 */
type RemotePlayback = {
  /** 自分の操作で打ち切ってよいか（流しているのが、ほかの人のカード・ポーション・戦技だけ）。 */
  interruptible: boolean
  abort: AbortController
  /** 打ち切った後、操作の見張り（busy）を、やり直す操作へそのまま渡す。 */
  handoff: boolean
  /** 再生が片付いたら終わる。 */
  done: Promise<void>
}

/**
 * 最新の画面の操作。ほかの人の行動の再生を打ち切った後、押された操作をここからやり直す。
 * 打ち切ると画面が先へ進むので、カード・相手は位置ではなく ID で渡す。
 */
type BattleCommands = {
  playCard: (cardInstanceId: string) => void
  dropCard: (
    cardInstanceId: string,
    target: { side: ActorSide; actorInstanceId: string } | null,
    inPlayZone: boolean,
    playable: boolean,
  ) => void
  toggleReady: () => void
  auto: (participantId: string) => void
  usePotion: (itemId: number, potionId: string) => void
  usePotionOn: (itemId: number, potionId: string, side: ActorSide, actorInstanceId: string) => void
  tactical: () => void
  ultimate: () => void
  setTarget: (side: ActorSide, actorInstanceId: string) => void
  resolveChoice: (selectedInstanceIds: string[]) => void
  advance: () => void
}

type ActiveCharacterAnimation = {
  motion: CharacterMotion
  sheet: SpriteSheetDemo
}

type CharacterMotionFlags = {
  /** 攻撃中なら使う攻撃モーション。攻撃していなければ null。 */
  attack: AttackMotion | null
  isHit: boolean
  skillMotion?: SkillMotion
  cardMotion: CardMotion | null
  /** 静の位相・休眠中は目を閉じたコマで止まる。 */
  isStill: boolean
  /** HP 0 で倒れている（down シートを持つキャラだけ表示が残る）。 */
  isDown: boolean
}

/** スキルカードを使ったときのモーション。 */
export type SkillCardMotion = 'guard' | 'cast'
/** カードの使用・伏策の発動で再生するモーション（伏策の発動で攻撃を得たときは attack）。 */
export type CardMotion = SkillCardMotion | 'attack'

/** このカード使用（次のカード使用まで）で、使ったキャラが伏策を仕込んだか。 */
// eslint-disable-next-line react-refresh/only-export-components
export function playedCardArmsContingency(
  steps: ReadonlyArray<{ event: { kind: string; casterInstanceId: string | null } }>,
  playCardIndex: number,
  casterId: string,
): boolean {
  for (let j = playCardIndex + 1; j < steps.length; j++) {
    const ev = steps[j].event
    if (ev.kind === 'PlayCard') return false
    if (ev.kind === 'ContingencyArmed' && ev.casterInstanceId === casterId) return true
  }
  return false
}

/**
 * 伏策が発動したときのモーションを、発動から解決までの出来事で決める。
 * - その場で攻撃が当たる: null（攻撃モーションに任せる）
 * - 攻撃を得る: attack
 * - ブロックを得る: guard
 * - それ以外: cast
 */
// eslint-disable-next-line react-refresh/only-export-components
export function contingencyEffectMotion(
  steps: ReadonlyArray<{ event: { kind: string; casterInstanceId: string | null; amount: number | null } }>,
  triggerIndex: number,
  casterId: string,
): CardMotion | null {
  let gainsAttack = false
  let gainsBlock = false
  for (let j = triggerIndex + 1; j < steps.length; j++) {
    const ev = steps[j].event
    if (ev.kind === 'ContingencyResolved' || ev.kind === 'ContingencyTriggered' || ev.kind === 'PlayCard') break
    if (ev.kind === 'AttackFire' && ev.casterInstanceId === casterId) return null
    if (ev.kind === 'GainAttack' && ev.casterInstanceId === casterId && (ev.amount ?? 0) > 0) gainsAttack = true
    if (ev.kind === 'GainBlock' && ev.casterInstanceId === casterId && (ev.amount ?? 0) > 0) gainsBlock = true
  }
  return gainsAttack ? 'attack' : gainsBlock ? 'guard' : 'cast'
}

/**
 * スキルカードの解決中（次のカード使用まで）の出来事から、使ったキャラのモーションを決める。
 * - 使ったキャラが攻撃する: null（攻撃モーションに任せる）
 * - 使ったキャラがブロックを付与する: guard（防御モーション）
 * - それ以外: cast（発動モーション）
 */
// eslint-disable-next-line react-refresh/only-export-components
export function skillCardMotion(
  steps: ReadonlyArray<{ event: { kind: string; casterInstanceId: string | null; amount: number | null } }>,
  playCardIndex: number,
  casterId: string,
): SkillCardMotion | null {
  let gainsBlock = false
  for (let j = playCardIndex + 1; j < steps.length; j++) {
    const ev = steps[j].event
    if (ev.kind === 'PlayCard') break
    if (ev.kind === 'AttackFire' && ev.casterInstanceId === casterId) return null
    if (ev.kind === 'GainBlock' && ev.casterInstanceId === casterId && (ev.amount ?? 0) > 0) gainsBlock = true
  }
  return gainsBlock ? 'guard' : 'cast'
}

function readableMotionDuration(
  sheet: SpriteSheetDemo | undefined,
  minimumMs: number,
): number {
  const authored = sheet?.durationMs
  return Number.isFinite(authored) && (authored ?? 0) > 0
    ? Math.max(minimumMs, Math.round(authored!))
    : minimumMs
}

/**
 * Pick the highest-priority animation that is both active and usable.
 * Failed sheets are skipped so a lower-priority motion (ultimately the static image)
 * can take over without an interval or another network request loop.
 */
/**
 * 再生候補のモーション（優先順）。
 * 優先度: ダウン > 被弾 > 戦技・奥義 > スキルカード > 攻撃 > 待機。
 * 静の位相では、発動中の専用モーションを除き、目を閉じたコマ（still）で止まる。
 * 攻撃の実行・ダウン・静を解くカードのモーション（cardMotion は呼び出し側で絞り込み済み）は再生する。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function characterMotionCandidates(flags: CharacterMotionFlags): CharacterMotion[] {
  const candidates: CharacterMotion[] = []
  if (flags.isDown) candidates.push('down')
  if (flags.isHit && !flags.isStill) candidates.push('hurt')
  if (flags.skillMotion && !flags.isStill) candidates.push(flags.skillMotion)
  if (flags.cardMotion) candidates.push(flags.cardMotion)
  if (flags.attack) candidates.push(flags.attack, 'attack')
  candidates.push(flags.isStill ? 'still' : 'idle')
  return candidates
}

/** 使ったカードの解決中（次のカード使用まで）に、使ったキャラの静が解けるか。 */
// eslint-disable-next-line react-refresh/only-export-components
export function playedCardReleasesCalm(
  steps: ReadonlyArray<{ event: { kind: string; targetInstanceId: string | null; note: string | null } }>,
  playCardIndex: number,
  casterId: string,
): boolean {
  for (let j = playCardIndex + 1; j < steps.length; j++) {
    const ev = steps[j].event
    if (ev.kind === 'PlayCard') return false
    if (ev.kind === 'PhaseChanged' && ev.targetInstanceId === casterId && (ev.note ?? '').startsWith('calm->')) return true
  }
  return false
}

function selectCharacterAnimation(
  animations: CharacterDemo['animations'],
  flags: CharacterMotionFlags,
  failedSources: ReadonlySet<string>,
): ActiveCharacterAnimation | null {
  // still が無いキャラは null（立ち絵の静止画）になる。
  const candidates = characterMotionCandidates(flags)

  for (const motion of candidates) {
    const sheet = animations?.[motion]
    if (
      sheet
      && sheet.frameWidth > 0
      && sheet.frameHeight > 0
      && sheet.frameCount > 0
      && sheet.durationMs > 0
      && !failedSources.has(sheet.src)
    ) {
      return { motion, sheet }
    }
  }

  return null
}

function Slot({
  char,
  idlePhase,
  isTargeted,
  showTargetVisual,
  attackingDir,
  richEffects,
  attackMotion = 'attack',
  skillMotion,
  cardMotion = null,
  isHit,
  isBlocked,
  isDying = false,
  motionPlaybackSpeed = 1,
  onClick,
  onViewActions,
  viewingActions = false,
  replayFeedState,
  participantReady,
  feedbackItems = [],
  actionLabel = null,
  aura = null,
  backRowOffsetPx,
  summoning = false,
}: SlotProps) {
  // 特性・登場時行動と今の位相（名前と効果）をまとめて出す。
  const { settings: { artTheme } } = usePresentationSettings()
  const characterArt = artTheme === 'character'
  const shion = characterArt && char.image === actorSheet('heroes', 'striker_shion')
  const { catalog: tipCardCatalog } = useCardCatalog()
  const traitTip = useTip(slotTooltipContent({
    ...char,
    openingActions: char.openingActions?.map(cardId => ({
      name: tipCardCatalog?.[cardId]?.displayName ?? tipCardCatalog?.[cardId]?.name ?? cardId,
      description: tipCardCatalog?.[cardId]?.description ?? '',
    })),
    powers: char.powers,
  }))
  // Why: 影の横幅は描画後の sprite 横幅と同じにしたい。silhouette は決定論的
  //  (tier-height × 0.55) で同期計算できる。画像は naturalWidth/Height が
  //  load 後にしか取れないので onLoad で aspect を State に保持し、それ以降
  //  の render で width = tier-height × aspect を渡す。影の高さは固定 (CSS)。
  const [imageMeasurement, setImageMeasurement] = useState<{
    source: string | undefined
    aspect: number
  } | null>(null)
  const [failedAnimationSources, setFailedAnimationSources] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  )
  // モーションの画像は、出てきた時点でまとめて先に読み込む。初めて攻撃・被弾した時に画像を取りに行くと、
  // 届くまでキャラが一瞬消えて見えるため（2026-12-05 修正。presentation/imagePreload.ts）。
  const cain = characterArt && char.image === actorSheet('heroes', 'striker_cain')
  const animations = useMemo(() => cain && char.animations?.tactical && !failedAnimationSources.has(miasma.src)
    ? { ...char.animations, tactical: miasma }
    : char.animations, [cain, char.animations, failedAnimationSources])
  const animationSourcesKey = [...new Set(Object.values(animations ?? {})
    .map(sheet => sheet?.src ?? ''))].join('|')
  useEffect(() => {
    preloadImages(animationSourcesKey.split('|'))
  }, [animationSourcesKey])
  const imageReadyVersion = useImageReadyVersion()
  // 待機の絵が出せるようになった後は、まだ届いていない動きの画像は使わず、届くまで今の絵（待機など）のままにする。
  const unavailableAnimationSources = useMemo(() => {
    if (!isImageReady(animations?.idle?.src)) return failedAnimationSources
    const pending = Object.values(animations ?? {})
      .map(sheet => sheet?.src)
      .filter((src): src is string => !!src && !isImageReady(src))
    return pending.length === 0 ? failedAnimationSources : new Set([...failedAnimationSources, ...pending])
    // imageReadyVersion: 先読みが済むたびに作り直す。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedAnimationSources, animations, imageReadyVersion])
  // 静の位相・休眠の間は、目を閉じたコマ（still）で止まる。コマの無いキャラは待機の揺れを止める。
  // 転身などを静から発動した時も専用の動きを見せ、休眠中は閉眼を優先する。
  const isStill = (char.sleep ?? 0) > 0 || (char.phase === 'calm' && !skillMotion)
  const activeAnimation = selectCharacterAnimation(
    animations,
    {
      attack: attackingDir !== undefined ? attackMotion : null,
      isHit: isHit === true,
      skillMotion,
      cardMotion,
      isStill,
      isDown: char.hpCur <= 0,
    },
    unavailableAnimationSources,
  )
  const imageAspect = imageMeasurement !== null
    && imageMeasurement.source === char.image
    ? imageMeasurement.aspect
    : null
  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    if (img.naturalHeight > 0) {
      setImageMeasurement({
        source: char.image,
        aspect: img.naturalWidth / img.naturalHeight,
      })
    }
  }
  const handleAnimationError = (source: string) => {
    setFailedAnimationSources(previous => {
      if (previous.has(source)) return previous
      const next = new Set(previous)
      next.add(source)
      return next
    })
  }
  const displayHeight = char.stage?.displayHeight
    ?? (char.heightTier !== undefined ? heightForTier(char.heightTier) : 148)
  const stageProfile = resolveActorStageProfile(char.image)
  const actorSizeClass = actorSizeClassForTier(char.heightTier)
  const spriteLift = Math.round(displayHeight * stageProfile.liftRatio)
  const actorImpactY = resolveActorImpactAnchorY(
    char.image,
    displayHeight,
    char.stage ? STAGE_CANVAS_BOTTOM_Y : undefined,
  )
  const oneShotPlaybackSpeed = attackingDir !== undefined || isHit || isBlocked || skillMotion || cardMotion !== null
    ? normalizeMotionPlaybackSpeed(motionPlaybackSpeed)
    : 1
  const animationFrameAspect = activeAnimation !== null
    ? activeAnimation.sheet.frameWidth / activeAnimation.sheet.frameHeight
    : null
  // 上に余白を足したシートは、その分だけ表示枠を上へ伸ばす（足元は bottom 基準なので動かない）。
  const animationFrameHeight = activeAnimation !== null
    ? displayHeight * activeAnimation.sheet.frameHeight
      / (activeAnimation.sheet.baseFrameHeight ?? activeAnimation.sheet.frameHeight)
    : displayHeight
  const animationFrameWidth = animationFrameAspect !== null
    ? animationFrameHeight * animationFrameAspect
    : null
  const idleFrameAspect = char.animations?.idle
    ? char.animations.idle.frameWidth / char.animations.idle.frameHeight
    : null
  const animationStepCount = activeAnimation !== null
    ? activeAnimation.sheet.frameCount
    : null
  const animationStepPosition = activeAnimation !== null
    && !activeAnimation.sheet.loop
    && activeAnimation.sheet.frameCount > 1
    ? 'jump-none'
    : 'end'
  const animationEndX = activeAnimation !== null && animationFrameWidth !== null
    ? -animationFrameWidth * (
        activeAnimation.sheet.loop
          ? activeAnimation.sheet.frameCount
          : Math.max(0, activeAnimation.sheet.frameCount - 1)
      )
    : null
  const shadowWidth: number | null = (() => {
    if (char.stage) return char.stage.shadowWidth
    if (char.heightTier === undefined) return null // text fallback: CSS default
    const h = heightForTier(char.heightTier)
    // Wide attack cells reserve room for weapons. They must not make the
    // grounded shadow expand during the strike, so stage it from the neutral
    // idle footprint whenever one exists.
    const groundedAspect = idleFrameAspect ?? animationFrameAspect
    if (groundedAspect !== null && Number.isFinite(groundedAspect)) {
      return h * groundedAspect
    }
    if (char.image) {
      return imageAspect !== null && Number.isFinite(imageAspect)
        ? h * imageAspect
        : null
    }
    // silhouette: 既存の width: calc(--tier-height * 0.55) と同じ
    return h * 0.55
  })()
  const shadowStyle: CSSProperties | undefined =
    shadowWidth !== null ? { width: `${Math.round(shadowWidth)}px` } : undefined
  const attackMotionDuration = scaledOneShotMotionDuration(readableMotionDuration(
    char.animations?.[attackMotion] ?? char.animations?.attack,
    ATTACK_SLIDE_MS,
  ), oneShotPlaybackSpeed)
  const hitMotionDuration = scaledOneShotMotionDuration(readableMotionDuration(
    char.animations?.hurt,
    HIT_FLASH_MS,
  ), oneShotPlaybackSpeed)
  const slotMotionStyle = {
    '--idle-phase': idlePhase ?? 0,
    '--slot-attack-duration': `${attackMotionDuration}ms`,
    '--slot-hit-duration': `${hitMotionDuration}ms`,
    '--slot-attack-duration-reduced': `${Math.max(1, Math.round(attackMotionDuration * 0.48))}ms`,
    '--slot-hit-duration-reduced': `${Math.max(1, Math.round(hitMotionDuration * 0.48))}ms`,
    '--sprite-lift': `${spriteLift}px`,
    '--actor-impact-y': `${actorImpactY}px`,
    '--actor-effect-height': `${Math.max(54, Math.round(displayHeight * 0.78))}px`,
    '--actor-effect-width': `${Math.max(54, Math.min(148, Math.round(shadowWidth ?? displayHeight * 0.64)))}px`,
    ...(backRowOffsetPx !== undefined ? { '--back-row-offset': `${backRowOffsetPx}px` } : {}),
  } as CSSProperties

  if (!char.occupied) {
    return <div className="battle__slot" data-occupied="0" />
  }
  const pct = Math.max(0, Math.min(100, (char.hpCur / char.hpMax) * 100))
  const hpFillStyle: CSSProperties = { width: `${pct}%` }
  const cls = [
    'battle__slot',
    isTargeted && (showTargetVisual ?? true) ? 'is-targeted' : '',
    attackingDir === 'toward-enemy' ? 'is-attacking-enemy' : '',
    attackingDir === 'toward-ally' ? 'is-attacking-ally' : '',
    isHit ? 'is-hit' : '',
    isBlocked ? 'is-blocked' : '',
    isDying ? 'is-dying' : '',
    aura ? `has-aura has-aura--${aura.kind}` : '',
    char.phase ? `has-phase has-phase--${char.phase}` : '',
    isStill ? 'is-still' : '',
    backRowOffsetPx !== undefined ? 'battle__slot--back' : '',
    summoning ? 'is-summoning' : '',
  ].filter(Boolean).join(' ')
  const replayButton = onViewActions ? (
    <button
      type="button"
      className="status-replay-button"
      data-feed-state={replayFeedState ?? 'live'}
      aria-label={`${char.name}の行動を見る`}
      aria-pressed={viewingActions}
      onClick={event => {
        event.stopPropagation()
        onViewActions()
      }}
    >
      REPLAY
    </button>
  ) : null
  // 呼んだユニット（後ろの列）は、行動予告の窓のすぐ下に「行動」を出す（窓に重ねると数が読めない。2026-12-10〜）。
  const hasIntent = (char.intents && char.intents.length > 0) || !!char.intent
  const replayUnderIntent = replayButton !== null && backRowOffsetPx !== undefined && hasIntent

  // Why: スプレッドにすることで onClick が undefined のとき role/tabIndex 属性自体が
  // JSX に出ない。axe/aria リンターの "role must be valid ARIA role: {expression}"
  // 誤検出（条件式値の静的解析不可）を回避する目的。
  // マウスのクリックは側（味方・敵）の枠でまとめて判定する（隣と重なった所は今の対象でない方）。
  // ここでは Enter / Space だけを受ける。
  const interactiveProps = onClick
    ? {
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onClick()
        },
        role: 'button' as const,
        tabIndex: 0,
        'aria-label': `${char.name}を対象にする`,
        'aria-pressed': isTargeted === true,
      }
    : {}
  return (
    <div
      className={cls}
      data-occupied="1"
      data-actor-id={char.instanceId}
      data-shion-phase={shion ? char.phase : undefined}
      data-targetable={onClick ? '1' : undefined}
      data-body-width={char.stage ? Math.round(char.stage.bodyWidth) : undefined}
      data-size-class={actorSizeClass}
      data-airborne={stageProfile.airborne ? 'true' : 'false'}
      style={slotMotionStyle}
      {...interactiveProps}
    >
      {richEffects && (attackingDir || isHit || isBlocked || aura?.kind === 'block') && (
        <StrikeAccent
          attacking={!!attackingDir}
          damage={!!isHit}
          blocked={!!isBlocked}
          blockGain={aura?.kind === 'block' ? aura.id : undefined}
        />
      )}
      <CombatFeedbackStack items={feedbackItems} />
      {summoning ? (
        <span className="summon-fx" data-presentation="flash" aria-hidden="true">
          <i className="summon-fx__circle" />
          <i className="summon-fx__pillar" />
          <i className="summon-fx__spark" /><i className="summon-fx__spark" /><i className="summon-fx__spark" />
        </span>
      ) : null}
      {shion && char.phase ? (
        <img className="shion-phase" src={heroUiPhase(char.phase)} alt={char.phase === 'calm' ? '静' : '動'} draggable={false} />
      ) : !characterArt && (
        <PhaseAura
          phase={char.phase}
          style={char.stage
            ? phaseRingStyle(char.stage)
            : phaseRingStyle({ bodyWidth: (shadowWidth ?? 78) / 0.8, footGap: 8 })}
        />
      )}
      {char.stage ? (
        // カーソルの当たり枠: ドットのある範囲だけで説明を出す（画像の透明な部分では反応しない）。
        <span
          className="slot-hit-area"
          style={bodyHitAreaStyle(char.stage)}
          tabIndex={0}
          aria-label={`${char.charName ?? char.name}の状態`}
          {...traitTip}
        />
      ) : null}
      <SleepZzz
        stacks={char.sleep}
        style={sleepZzzStyle(char.stage
          ?? { bodyWidth: (shadowWidth ?? 78) / 0.8, displayHeight, headTop: 40 })}
      />
      <DisruptionHalo
        stacks={char.disruption}
        style={disruptionHaloStyle(char.stage
          ?? { bodyWidth: (shadowWidth ?? 78) / 0.8, displayHeight, headTop: 40 })}
      />
      {actionLabel ? (
        <div key={actionLabel.id} className="slot-action-label" role="status">
          <span className="slot-action-label__text">{actionLabel.text}</span>
        </div>
      ) : null}
      {aura ? (
        <span
          key={aura.id}
          className={`slot-aura slot-aura--${aura.kind}`}
          data-presentation="flash"
          aria-hidden="true"
        />
      ) : null}
      {isHit ? (
        <span className="battle-hit-flash" data-presentation="flash" aria-hidden="true" />
      ) : null}
      {isBlocked && !isHit ? (
        <span className="battle-block-spark" data-presentation="flash" aria-hidden="true">
          <i /><i /><i /><i />
        </span>
      ) : null}
      {participantReady !== undefined ? (
        <div
          className={`status-readiness ${participantReady ? 'is-ready' : 'is-planning'}`}
          data-ready={participantReady ? 'true' : 'false'}
          aria-label={participantReady ? 'READY' : '行動中'}
        >
          {participantReady ? 'READY' : 'PLANNING'}
        </div>
      ) : null}
      {char.intents && char.intents.length > 0 ? (
        // Why: 複数 intent と攻撃範囲の内訳を、行動1つにつき1行で並べる。
        <div className="intents">
          <IntentChipRow intents={char.intents} />
          {replayUnderIntent ? replayButton : null}
        </div>
      ) : char.intent ? (
        replayUnderIntent ? (
          <div className="intents">
            <IntentChip intent={char.intent} />
            {replayButton}
          </div>
        ) : <IntentChip intent={char.intent} />
      ) : null}
      {/* Why: image があれば <img>、無くても heightTier があればシルエット
          placeholder（実アセット届くまでの仮置き）、両方無ければ text sprite。
          --tier-height CSS 変数で高さを段階制御 (1〜10)。 */}
      {activeAnimation || char.image ? (
        <div
          className={`sprite sprite--image sprite--${char.spriteKind}${char.stage ? ' sprite--stage' : ''}${char.mirrored && char.spriteKind !== 'hero' ? ' sprite--mirrored' : ''}`}
          // 静・休眠で止まる時は、コマの無いキャラ（敵・召喚）も揺らさない（still は待機の揺れの対象外）。
          data-motion={activeAnimation?.motion ?? (isStill ? 'still' : 'idle')}
          {...(char.stage ? {} : {
            tabIndex: char.traitDescription ? 0 : undefined,
            'aria-label': char.traitDescription
              ? `${char.name}の特性 ${char.traitName ?? '特性'}`
              : undefined,
            ...traitTip,
          })}
          style={
            ({
              '--tier-height': `${displayHeight}px`,
              ...(activeAnimation && animationFrameWidth !== null
                ? {
                    '--sprite-frame-width': `${animationFrameWidth}px`,
                    '--sprite-frame-height': `${animationFrameHeight}px`,
                    '--sprite-frame-count': activeAnimation.sheet.frameCount,
                    '--sprite-step-count': animationStepCount,
                    '--sprite-step-position': animationStepPosition,
                    '--sprite-duration': `${scaledOneShotMotionDuration(activeAnimation.sheet.durationMs, oneShotPlaybackSpeed)}ms`,
                    '--sprite-duration-reduced': `${scaledOneShotMotionDuration(activeAnimation.sheet.durationMs * 0.48, oneShotPlaybackSpeed)}ms`,
                    '--sprite-end-x': `${animationEndX}px`,
                    '--sprite-iteration-count': activeAnimation.sheet.loop ? 'infinite' : '1',
                    '--sprite-fill-mode': activeAnimation.sheet.loop ? 'none' : 'forwards',
                  }
                : {}),
            } as CSSProperties)
          }
        >
          {activeAnimation ? (
            <div className="sprite-sheet__frame">
              <div className="sprite-sheet__viewport">
                {activeAnimation.sheet.atlas ? (
                  <HeroAtlasImage
                    key={`${activeAnimation.motion}:${activeAnimation.sheet.src}`}
                    src={activeAnimation.sheet.src}
                    alt={char.name}
                    atlas={activeAnimation.sheet.atlas}
                    displayHeight={displayHeight}
                    durationMs={activeAnimation.sheet.durationMs}
                    loop={activeAnimation.sheet.loop}
                    idlePhase={idlePhase}
                    playbackSpeed={oneShotPlaybackSpeed}
                    onError={() => handleAnimationError(activeAnimation.sheet.src)}
                  />
                ) : (
                  <img
                    key={`${activeAnimation.motion}:${activeAnimation.sheet.src}`}
                    className="sprite-sheet__image"
                    src={activeAnimation.sheet.src}
                    alt={char.name}
                    draggable={false}
                    // 切り替えた最初のコマで絵が抜けないよう、描く時にその場で展開させる。
                    decoding="sync"
                    onError={() => handleAnimationError(activeAnimation.sheet.src)}
                  />
                )}
              </div>
            </div>
          ) : char.image ? (
            <img
              className="sprite__static-image"
              src={char.image}
              alt={char.name}
              draggable={false}
              onLoad={handleImageLoad}
            />
          ) : null}
        </div>
      ) : char.heightTier !== undefined ? (
        <div
          className={`sprite sprite--silhouette sprite--${char.spriteKind}`}
          style={{ '--tier-height': `${heightForTier(char.heightTier)}px` } as CSSProperties}
          aria-label={char.traitDescription
            ? `${char.name}の特性 ${char.traitName ?? '特性'}`
            : `${char.name} (placeholder)`}
          tabIndex={char.traitDescription ? 0 : undefined}
          {...traitTip}
        />
      ) : (
        <div
          className={`sprite sprite--${char.spriteKind}${char.sprite.length > 2 ? ' sprite--text' : ''}`}
          tabIndex={char.traitDescription ? 0 : undefined}
          aria-label={char.traitDescription
            ? `${char.name}の特性 ${char.traitName ?? '特性'}`
            : undefined}
          {...traitTip}
        >
          {char.sprite}
        </div>
      )}
      <div className="sprite-shadow" style={shadowStyle} />
      <div
        className="status-hp"
        data-has-block={char.blockValue > 0 ? 'true' : undefined}
      >
        <div className="status-hp__track" data-lv={char.hpLv}>
          <div className="status-hp__fill" style={hpFillStyle} />
          <span className="status-hp__num">
            {char.hpCur}/{char.hpMax}
          </span>
        </div>
      </div>
      {(char.blockValue > 0 || (char.blockBase ?? 0) > 0)
        && <StatusBlock value={char.blockValue} base={char.blockBase} phase={char.phase} />}
      {!characterArt && <StatusName name={char.name} />}
      {replayUnderIntent ? null : replayButton}
      {/* Why: バフ/デバフ/ブロック値が現れてもキャラ位置が動かないよう、常に
          status-buffs 行を確保。空配列ならエンプティ row として min-height だけ
          残す (CSS 側で 24px 確保)。 */}
      <div className="status-buffs">
        {char.buffs.map((b, i) => (
          <StatusBuff key={i} buff={b} />
        ))}
      </div>
    </div>
  )
}

type HandCardProps = {
  card: HandCardDemo
  /** 能力（双究など）が付く瞬間の光。 */
  augmenting?: boolean
  fan: { x: number; y: number; r: number }
  onClick?: () => void
  /** Why: 直前まで hand にいたが手放されたカード (play / discard / exhaust /
   *  turn end discard 等) の exit アニメーション中の表示用。CSS で
   *  .is-leaving class が付き、捨札方向に縮小フェードする。 */
  leaving?: boolean
  /** leaving 時の行先方向 (px)。card-leave keyframe が --leave-dx/--leave-dy を読む。 */
  leaveDx?: number
  leaveDy?: number
  /**
   * Phase 10.5.M6.6: 喪失/除外と通常捨札で leaving 演出を切替える。
   *  'discard': 既存の捨札方向への縮小フェード (位置移動あり)。
   *  'exhaust': その場で高速回転しながら縮小消滅 (位置移動なし)。
   */
  leavingMode?: ReturnType<typeof battleCardDestination>
  /** 親が DOM 要素を識別 (rect 計測) するための callback。 */
  onCardElement?: (el: HTMLDivElement | null) => void
  /**
   * ドラッグ中の位置（画面座標）。親はその位置のキャラを対象にする（2026-12-04〜）。
   * キャラの上にいれば true を返す（カードを小さくして相手を見えるようにする）。
   */
  onDragMove?: (clientX: number, clientY: number) => boolean
  /**
   * ドラッグを離した時。inPlayZone = 使う位置まで持ち上げた。playable = 今使える。
   * 親は通ったキャラを対象に確定し、使える時はカードを使う。
   */
  onDragDrop?: (inPlayZone: boolean, playable: boolean) => void
  onDragCancel?: () => void
  /** Why: 同じカードが <PlayingCard> overlay で表示されている間は手札側を
   *  非表示にする (visibility: hidden で fan layout 維持)。重複表示防止。 */
  hidden?: boolean
  /** Busy/choice/replay locks must not masquerade as a card-rule failure. */
  interactionLocked?: boolean
}

type BattleCardVisualProps = {
  card: HandCardDemo
  className?: string
  handComboEdge?: boolean
  detailsOnFocus?: boolean
  detailsDisabled?: boolean
  ariaHidden?: boolean
  onClick?: MouseEventHandler<HTMLDivElement>
}

/**
 * Canonical battle card face. Hand cards and every animated copy use this
 * exact prop mapping, so zooming/moving a card never drops its description,
 * cost history, keyword state, or other face elements.
 */
function BattleCardVisual({
  card,
  className,
  handComboEdge,
  detailsOnFocus,
  detailsDisabled,
  ariaHidden,
  onClick,
}: BattleCardVisualProps) {
  return (
    <Card
      cardId={card.cardId}
      name={card.name}
      cost={card.cost}
      costOrig={card.costOrig}
      costOriginal={card.costOriginal}
      costChanges={card.costChanges}
      comboReductionEligible={card.comboReductionEligible}
      comboContinues={card.comboContinues}
      comboRingHighlighted={handComboEdge ?? card.comboRingHighlighted}
      wildDisabled={card.wildDisabled}
      costUnavailable={card.costUnavailable}
      type={card.type}
      rarity={card.rarity}
      poolClass={card.poolClass}
      art={card.art}
      upgraded={card.upgraded}
      description={card.description ?? card.desc}
      upgradedDescription={card.upgradedDescription}
      contingencyArmed={card.isContingencyArmed}
      contingencyTriggerText={card.contingencyTriggerText}
      className={className}
      detailsDisabled={detailsDisabled}
      detailsOnFocus={detailsOnFocus}
      ariaHidden={ariaHidden}
      onClick={onClick}
    />
  )
}

function HandCard({
  card,
  augmenting = false,
  fan,
  onClick,
  leaving,
  leaveDx,
  leaveDy,
  leavingMode,
  onCardElement,
  onDragMove,
  onDragDrop,
  onDragCancel,
  hidden,
  interactionLocked = false,
}: HandCardProps) {
  // We need the rendered `.card` element to be a direct child of
  // `.hand` (CSS selector `.hand > .card` keys off this). Card.tsx
  // does not expose a ref. We use a sibling probe <span> (via
  // ref-callback) to capture the previous DOM sibling — which is the
  // `.card` root — and imperatively apply CSS vars (fan-x/y/r,
  // leave-dx/dy) on it.
  const { settings: { battleTheme } } = usePresentationSettings()
  const [cardEl, setCardEl] = useState<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    /** 舞台の拡大率（画面の px → 舞台の px）。 */
    scale: number
    moved: boolean
  } | null>(null)
  const suppressNextClickRef = useRef(false)
  const attemptTimerRef = useRef<number | null>(null)
  const handEntryTimerRef = useRef<number | null>(null)
  const [showUnavailableReason, setShowUnavailableReason] = useState(false)

  const showFailedAttempt = useCallback(() => {
    if (!card.unavailableReason || interactionLocked) return
    if (attemptTimerRef.current !== null) window.clearTimeout(attemptTimerRef.current)
    setShowUnavailableReason(true)
    // Re-trigger the short rejection nudge on repeated attempts.
    cardEl?.classList.remove('is-play-rejected')
    requestAnimationFrame(() => cardEl?.classList.add('is-play-rejected'))
    attemptTimerRef.current = window.setTimeout(() => {
      attemptTimerRef.current = null
      setShowUnavailableReason(false)
      cardEl?.classList.remove('is-play-rejected')
    }, 1450)
  }, [card.unavailableReason, cardEl, interactionLocked])

  const activateCard = useCallback(() => {
    if (onClick) {
      onClick()
      return
    }
    showFailedAttempt()
  }, [onClick, showFailedAttempt])

  useEffect(() => () => {
    if (attemptTimerRef.current !== null) window.clearTimeout(attemptTimerRef.current)
    if (handEntryTimerRef.current !== null) window.clearTimeout(handEntryTimerRef.current)
  }, [])

  const probeRefCb = useCallback((probe: HTMLSpanElement | null) => {
    if (!probe) {
      setCardEl(null)
      return
    }
    const prev = probe.previousElementSibling
    if (prev instanceof HTMLDivElement && prev.classList.contains('card')) {
      setCardEl(prev)
    }
  }, [])

  useEffect(() => {
    if (!cardEl) return
    cardEl.style.setProperty('--fan-x', `${fan.x}px`)
    cardEl.style.setProperty('--fan-y', `${fan.y}px`)
    cardEl.style.setProperty('--fan-r', `${fan.r}deg`)
  }, [cardEl, fan.x, fan.y, fan.r])

  // `card-enter` used to live permanently on every hand card. A temporary
  // rejection animation replaced it, then removing the rejection class
  // re-applied `card-enter` about 1.45s after a failed drag/click and looked
  // exactly like an erroneous draw. Scope entry motion to the initial mount.
  useEffect(() => {
    if (!cardEl || leaving) return
    const finishEntry = () => {
      cardEl.classList.remove('is-hand-entering')
      if (handEntryTimerRef.current !== null) {
        window.clearTimeout(handEntryTimerRef.current)
        handEntryTimerRef.current = null
      }
    }
    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.target === cardEl
          && (!event.animationName || event.animationName === 'card-enter')) finishEntry()
    }
    cardEl.classList.add('is-hand-entering')
    cardEl.addEventListener('animationend', onAnimationEnd)
    handEntryTimerRef.current = window.setTimeout(finishEntry, 300)
    return () => {
      cardEl.removeEventListener('animationend', onAnimationEnd)
      finishEntry()
    }
  }, [cardEl, leaving])

  // Why: leaving 時の行先 dx/dy は keyframe で参照される CSS 変数として注入。
  //  static keyframe (旧 +320/+10 hardcode) を動的にしてゾーン間移動の終点を
  //  実 pile 中心に合わせる (B 要件)。
  useEffect(() => {
    if (!cardEl) return
    if (leaving) {
      cardEl.style.setProperty('--leave-dx', `${leaveDx ?? 320}px`)
      cardEl.style.setProperty('--leave-dy', `${leaveDy ?? 10}px`)
    }
  }, [cardEl, leaving, leaveDx, leaveDy])

  // 親 (BattleScreen) に DOM 要素を通知して rect 計測ができるようにする。
  useEffect(() => {
    if (!onCardElement) return
    onCardElement(cardEl)
    return () => onCardElement(null)
  }, [cardEl, onCardElement])

  // ドラッグ中に親が再描画しても（対象の表示など）ドラッグが切れないよう、最新の処理は ref から呼ぶ。
  const latestRef = useRef({ activateCard, showFailedAttempt, onDragMove, onDragDrop, onDragCancel, playable: !!onClick })
  useLayoutEffect(() => {
    latestRef.current = { activateCard, showFailedAttempt, onDragMove, onDragDrop, onDragCancel, playable: !!onClick }
  })
  const draggable = !!onClick || (!!card.unavailableReason && !interactionLocked)

  useEffect(() => {
    if (!cardEl || !draggable || leaving || hidden) return
    const liftHint = battleTheme === 'gilded' ? cardEl.nextElementSibling : null
    const resetDragVisual = () => {
      if (liftHint instanceof HTMLElement) liftHint.style.removeProperty('--lift')
      cardEl.classList.remove('is-dragging')
      cardEl.classList.remove('is-over-target', 'is-in-play-zone')
      delete document.documentElement.dataset.cardDragging
      cardEl.style.removeProperty('--drag-x')
      cardEl.style.removeProperty('--drag-y')
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-scale')) || 1
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        scale,
        moved: false,
      }
      // Synthetic accessibility/E2E PointerEvents do not have an active
      // browser pointer and therefore may reject capture. Drag state itself
      // remains valid; real mouse/touch pointers still take capture normally.
      try {
        cardEl.setPointerCapture?.(event.pointerId)
      } catch {
        // No active native pointer to capture.
      }
      cardEl.classList.add('is-dragging')
      cardEl.style.setProperty('--drag-x', '0px')
      cardEl.style.setProperty('--drag-y', '0px')
    }
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      // 画面のどこへでも動かせる（2026-12-04〜。以前は中央付近に制限していた）。
      // カーソルにぴったり付いてくるよう、画面の px を舞台の px に直す。
      const dx = (event.clientX - drag.startX) / drag.scale
      const dy = (event.clientY - drag.startY) / drag.scale
      if (Math.abs(dx) + Math.abs(dy) > 8) drag.moved = true
      cardEl.style.setProperty('--drag-x', `${dx}px`)
      cardEl.style.setProperty('--drag-y', `${dy}px`)
      if (drag.moved) {
        document.documentElement.dataset.cardDragging = '1'
        // 表示だけを更新する。使用判定と同じ舞台座標を使い、ドラッグ中の再描画は増やさない。
        if (liftHint instanceof HTMLElement && latestRef.current.playable) {
          liftHint.style.setProperty('--lift', String(Math.min(1, Math.max(0, -dy / PLAY_LIFT_PX))))
        }
        const overTarget = latestRef.current.onDragMove?.(event.clientX, event.clientY) ?? false
        cardEl.classList.toggle('is-over-target', overTarget)
        cardEl.classList.toggle('is-in-play-zone', latestRef.current.playable && dy <= -PLAY_LIFT_PX)
        event.preventDefault()
      }
    }
    const finishPointer = (event: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      const dy = (event.clientY - drag.startY) / drag.scale
      dragRef.current = null
      resetDragVisual()
      if (drag.moved) {
        // A drag that returns below the play threshold is still a drag, not a
        // click. Suppress the synthetic click browsers emit after pointerup.
        suppressNextClickRef.current = true
        window.setTimeout(() => { suppressNextClickRef.current = false }, 0)
      }
      // 手札から上へ持ち上げて離したら使う（左右はどこでもよい）。
      const inPlayZone = drag.moved && dy <= -PLAY_LIFT_PX
      const latest = latestRef.current
      if (latest.onDragDrop && drag.moved) {
        latest.onDragDrop(inPlayZone, latest.playable)
        if (inPlayZone && !latest.playable) latest.showFailedAttempt()
      } else if (inPlayZone) {
        latest.activateCard()
      }
    }
    const cancelDrag = () => {
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null
      resetDragVisual()
      // 中断時は仮の照準だけを解除し、対象確定やカード使用は送らない。
      if (drag.moved) latestRef.current.onDragCancel?.()
    }
    const cancelPointer = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) cancelDrag()
    }
    cardEl.addEventListener('pointerdown', onPointerDown)
    cardEl.addEventListener('pointermove', onPointerMove)
    cardEl.addEventListener('pointerup', finishPointer)
    cardEl.addEventListener('pointercancel', cancelPointer)
    cardEl.addEventListener('lostpointercapture', cancelPointer)
    return () => {
      cancelDrag()
      cardEl.removeEventListener('pointerdown', onPointerDown)
      cardEl.removeEventListener('pointermove', onPointerMove)
      cardEl.removeEventListener('pointerup', finishPointer)
      cardEl.removeEventListener('pointercancel', cancelPointer)
      cardEl.removeEventListener('lostpointercapture', cancelPointer)
    }
  }, [battleTheme, cardEl, draggable, hidden, leaving])

  const handleCardClick: MouseEventHandler<HTMLDivElement> | undefined =
    (onClick || (card.unavailableReason && !interactionLocked))
    ? (event) => {
        if (suppressNextClickRef.current) {
          event.preventDefault()
          return
        }
        activateCard()
      }
    : undefined

  const playable = !!card.playable && !card.cardUsageLimitReached
  // 高速手札の外縁は「継続」を消費する場合や連環も含む。支払コストからは推測しない。
  const handComboEdge = battleTheme === 'classic' ? undefined
    : playable && !leaving && !hidden && !!(card.comboContinues ?? card.comboRingHighlighted)
  return (
    <>
      <BattleCardVisual
        card={card}
        handComboEdge={handComboEdge}
        detailsOnFocus={battleTheme !== 'classic'}
        className={[
          playable ? 'is-playable' : '',
          leaving ? 'is-leaving' : '',
          // M6.6: 喪失行きは別 class でその場回転縮小消滅アニメへ。
          leaving && leavingMode === 'exhaust' ? 'is-leaving-exhaust' : '',
          hidden ? 'is-playing-hidden' : '',
          augmenting ? 'is-augmenting' : '',
        ].filter(Boolean).join(' ') || undefined}
        onClick={leaving ? undefined : handleCardClick}
      />
      <span ref={probeRefCb} aria-hidden="true" className="hand__probe">
        {battleTheme !== 'classic' && onClick ? '離すと使う' : null}
      </span>
      {card.unavailableReason && !leaving && showUnavailableReason ? (
        <span
          className="hand-card-unavailable is-visible"
          style={{
            '--fan-x': `${fan.x}px`,
            '--fan-y': `${fan.y}px`,
          } as CSSProperties}
          role="status"
        >
          {card.unavailableReason}
        </span>
      ) : null}
    </>
  )
}

// -------------------- Pile modal --------------------

type PileKind = 'draw' | 'discard' | 'exhaust'

type PileModalProps = {
  kind: PileKind
  cards: import('../api/types').BattleCardInstanceDto[]
  onClose: () => void
}

function PileModal({ kind, cards, onClose }: PileModalProps) {
  const { catalog } = useCardCatalog()
  const title = { draw: 'DRAW PILE', discard: 'DISCARD PILE', exhaust: 'EXHAUST' }[kind]
  // Why: 山札はシャッフル順を伏せるためカード名でソート (TopBar デッキ表示と
  // 同じ方式)。捨札 / 除外は実際の積み順を保持する。
  const ordered = kind === 'draw'
    ? [...cards].sort((a, b) => {
        const an = catalog?.[a.cardDefinitionId]?.displayName ?? catalog?.[a.cardDefinitionId]?.name ?? a.cardDefinitionId
        const bn = catalog?.[b.cardDefinitionId]?.displayName ?? catalog?.[b.cardDefinitionId]?.name ?? b.cardDefinitionId
        return an.localeCompare(bn, 'ja')
      })
    : cards
  return (
    <div className="pile-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="pile-modal"
        data-pile={kind}
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="pile-modal__header">
          <span>
            {title} · {cards.length}
            {kind === 'draw' ? (
              <span className="pile-modal__note"> Order hidden</span>
            ) : null}
          </span>
          <button type="button" className="pile-modal__close" onClick={onClose} aria-label="閉じる">
            ×
          </button>
        </header>
        {ordered.length === 0 ? (
          <p className="pile-modal__empty">EMPTY</p>
        ) : (
          <ul className="pile-modal__list">
            {ordered.map((card, i) => {
              const def = catalog?.[card.cardDefinitionId]
              const fallbackName = def?.displayName ?? def?.name ?? card.cardDefinitionId
              // Why: 10.5.C - hero context 反映済の adjustedDescription を優先採用、
              //   未指定 (catalog 経路 fallback) は static description を使う。
              const disp = {
                name: fallbackName,
                cost: card.currentCost ?? 'X',
                costOrig: card.currentCost !== card.originalCost
                  ? card.originalCost
                  : null,
                type: ((def?.cardType ?? 'attack').toLowerCase()) as CardType,
                rarity: rarityCodeFromNumber(def?.rarity ?? 1),
                description: card.adjustedDescription ?? def?.description ?? '',
                upgradedDescription:
                  card.adjustedUpgradedDescription ?? def?.upgradedDescription ?? null,
              }
              return (
                <li key={`${card.instanceId}-${i}`} className="pile-modal__item">
                  <Card
                    cardId={card.cardDefinitionId}
                    name={disp.name}
                    cost={disp.cost}
                    costOrig={disp.costOrig}
                    costOriginal={card.originalCost}
                    costChanges={card.costChanges}
                    comboReductionEligible={card.comboReductionEligible ?? false}
                    comboContinues={card.comboContinues ?? card.comboReductionEligible ?? false}
                    comboRingHighlighted={card.comboRingHighlighted ?? false}
                    wildDisabled={card.wildDisabled ?? false}
                    costUnavailable={(card.cardUsageLimitReached ?? false) || (card.cardPlayRestricted ?? false)}
                    type={disp.type}
                    rarity={disp.rarity}
                    poolClass={card.poolClass ?? def?.poolClass ?? null}
                    description={disp.description}
                    upgradedDescription={disp.upgradedDescription}
                    upgraded={card.isUpgraded}
                    contingencyArmed={card.isContingencyArmed}
                    contingencyTriggerText={card.contingencyTriggerText}
                  />
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

/**
 * COMBO chip with hover tooltip.
 * Why: normal next-cost and pending Wild-family pass reductions must be
 * understandable without inspecting every card in hand.
 */
export function ComboChip({
  count,
  maxComboThisTurn,
  lastPlayedOrigCost,
  nextCardComboFreePass,
  comboCarryoverPending = false,
  hasContinuity = false,
}: {
  count: number
  maxComboThisTurn: number
  lastPlayedOrigCost: number | null
  nextCardComboFreePass: boolean
  comboCarryoverPending?: boolean
  hasContinuity?: boolean
}) {
  const { settings: { battleTheme } } = usePresentationSettings()
  const enhanced = battleTheme !== 'classic'
  const combo = { count, lastPlayedOrigCost, nextCardComboFreePass, comboCarryoverPending }
  const nextCost = enhanced ? nextComboCost(combo, hasContinuity) : null
  const maximum = maxComboThisTurn > count
    ? <span className="battle__combo-max">MAX {maxComboThisTurn}</span>
    : null
  const nextHint = nextCost === '任意' && !comboCarryoverPending && !nextCardComboFreePass
    ? '通常の条件を満たさないカードも、ワイルドなどの効果か「継続」の消費でコンボを継続できます。'
    : ''
  const tip = useTip({
    name: 'コンボ',
    statusLine: formatMaxComboThisTurn(maxComboThisTurn),
    desc: formatComboDescription(combo) + nextHint,
  })
  return (
    <div
      className={`battle__combo${count > 1 ? ' is-active' : ''}`}
      // 見た目の段階: コンボが 1 つ増えるごとに派手になり、5 以上が最高。
      data-combo-stage={Math.min(5, Math.max(0, count))}
      aria-label={`現在${count}コンボ${maxComboThisTurn > count ? ` 最大${maxComboThisTurn}` : ''}`}
      aria-description={nextCost === null ? undefined : nextCost === '任意'
        ? '次は任意のコストでコンボを継続できます。'
        : `次は元コスト${nextCost}でコンボを継続できます。`}
      {...tip}
    >
      <span className="battle__combo-v">
        <span
          key={count}
          className="battle__combo-current"
          data-milestone={count >= 15 ? '15' : count >= 10 ? '10' : count >= 5 ? '5' : undefined}
          data-motion="decorative"
        >
          {count}
        </span>
        {!enhanced && maximum}
      </span>
      {enhanced && (
        <span className="battle__combo-hints">
          {maximum}
          {nextCost !== null && <span className="battle__combo-next">
            {nextCost === '任意' ? 'WILD' : <>NEXT<b>{nextCost}</b></>}
          </span>}
        </span>
      )}
      <span className="battle__combo-k">COMBO</span>
    </div>
  )
}

/** ゲージの増減を見せる時間（マスの光・増減の数）。 */
const COMBO_GAUGE_CHANGE_MS = 900

export function ComboGauge({ value, spendPreview = 0 }: {
  value: number
  /** 戦技・奥義にカーソルを合わせている間の、使うゲージの量。払える時だけ、減るマス（溜まっている右端から）を赤く見せる。 */
  spendPreview?: number
}) {
  const clampedValue = clampComboGauge(value)
  const previewFrom = spendPreview > 0 && spendPreview <= clampedValue ? clampedValue - spendPreview : clampedValue
  // 増減を見せる: 増えたマスは光って満ち、減ったマスは白く光ってから消える。増減の数も浮かべる。
  const [trackedValue, setTrackedValue] = useState(clampedValue)
  const [change, setChange] = useState<{ id: number; from: number; to: number } | null>(null)
  if (trackedValue !== clampedValue) {
    setTrackedValue(clampedValue)
    setChange({ id: (change?.id ?? 0) + 1, from: trackedValue, to: clampedValue })
  }
  useEffect(() => {
    if (!change) return
    const timer = window.setTimeout(() => {
      setChange(current => current?.id === change.id ? null : current)
    }, COMBO_GAUGE_CHANGE_MS)
    return () => window.clearTimeout(timer)
  }, [change])
  const gaining = change !== null && change.to > change.from
  const spending = change !== null && change.to < change.from
  const accessibleName = `ゲージ ${clampedValue}/${COMBO_GAUGE_MAX}`
  const tip = useTip({
    name: 'ゲージ',
    statusLine: `(現在${clampedValue}/${COMBO_GAUGE_MAX})`,
    desc: COMBO_GAUGE_DESCRIPTION,
  })
  return (
    <div
      className={`combo-gauge${gaining ? ' is-gaining' : ''}${spending ? ' is-spending' : ''}${clampedValue >= COMBO_GAUGE_MAX ? ' is-full' : ''}`}
      role="meter"
      aria-label={accessibleName}
      aria-valuemin={0}
      aria-valuemax={COMBO_GAUGE_MAX}
      aria-valuenow={clampedValue}
      tabIndex={0}
      {...tip}
    >
      {Array.from({ length: COMBO_GAUGE_MAX }, (_, index) => {
        const filled = index < clampedValue
        const gained = !!change && gaining && index >= change.from && index < change.to
        const drained = !!change && spending && index >= change.to && index < change.from
        const preview = filled && index >= previewFrom
        return (
          <span
            className={`combo-gauge__segment${filled ? ' is-filled' : ''}${gained ? ' is-gained' : ''}${drained ? ' is-drained' : ''}${preview ? ' is-spend-preview' : ''}`}
            aria-hidden="true"
            // 増減のたびに付け直して、光る動きを最初から再生する。
            key={change && (gained || drained) ? `${index}:${change.id}` : index}
          />
        )
      })}
      <span className="combo-gauge__value" aria-hidden="true">
        {clampedValue}/{COMBO_GAUGE_MAX}
      </span>
      {change ? (
        <span
          key={change.id}
          className={`combo-gauge__delta combo-gauge__delta--${gaining ? 'gain' : 'spend'}`}
          aria-hidden="true"
          data-motion="decorative"
        >
          {gaining ? `+${change.to - change.from}` : `−${change.from - change.to}`}
        </span>
      ) : null}
    </div>
  )
}

type ComboSkillKind = 'tactical' | 'ultimate'

const CATALOG_USAGE_HEADER_RE = /^(?:(?:ターン中|1ターンに)\d+度だけ使用可能\(\d+\/\d+\)。(?:\r?\n|$))+/u

function withoutCatalogUsageHeader(description: string): string {
  return description.replace(CATALOG_USAGE_HEADER_RE, '')
}

function ComboSkillControl({
  kind,
  disabled,
  onClick,
  skillName,
  gaugeCost,
  energyCost,
  description,
  oncePerTurn,
  usesPerTurn,
  usesThisTurn,
  unconfigured,
  disabledReason,
  onPreview,
}: {
  /** カーソル・フォーカスが乗った／外れた（ゲージの「減るマス」の表示用）。 */
  onPreview?: (active: boolean) => void
  kind: ComboSkillKind
  disabled: boolean
  onClick: () => void
  skillName?: string
  gaugeCost?: number
  energyCost?: number
  description?: string
  oncePerTurn?: boolean
  usesPerTurn?: number
  usesThisTurn?: number
  unconfigured?: boolean
  disabledReason?: string
}) {
  const tactical = kind === 'tactical'
  const baseLabel = tactical ? '戦技' : '奥義'
  const configured = !unconfigured
    && (skillName !== undefined || gaugeCost !== undefined
      || energyCost !== undefined || description !== undefined)
  const label = unconfigured
    ? `${baseLabel}：未設定`
    : skillName
    ? `${baseLabel}：${skillName}`
    : baseLabel
  const cost = gaugeCost ?? (tactical ? TACTICAL_SKILL_COST : ULTIMATE_SKILL_COST)
  const costText = energyCost && energyCost > 0
    ? `エナジー${energyCost} / ゲージ${cost}`
    : `ゲージ${cost}`
  // The built-in fallback skills also have the current one-use-per-turn rule. Keep the
  // counter visible even before character metadata has loaded so the tooltip never falls
  // back to the obsolete uncounted wording.
  const usageLimit = usesPerTurn ?? (oncePerTurn || !configured ? 1 : 0)
  const usageCount = usesThisTurn ?? 0
  // Current catalogs expose usesPerTurn separately. Strip a legacy catalog's initial
  // (0/N) line as well, then render exactly one counter from the live battle state.
  const effectDescription = withoutCatalogUsageHeader(
    description ?? (tactical ? TACTICAL_SKILL_DESCRIPTION : ULTIMATE_SKILL_DESCRIPTION),
  )
  const liveUsageDescription = skillUsageLine(usageLimit, usageCount)
  const desc = unconfigured
    ? 'このキャラクターには設定されていません。'
    : usageLimit > 0
    ? effectDescription.length > 0
      ? `${liveUsageDescription}\n${effectDescription}`
      : liveUsageDescription
    : effectDescription
  const accessibleName = unconfigured
    ? `${baseLabel}（未設定）`
    : `${label}（${configured ? costText : `ゲージ${cost}`}消費）`
  const statusLine = unconfigured ? '(未設定)' : configured ? (
    <>
      <div>({costText}消費)</div>
      {disabledReason ? <div className="combo-skill-tip__reason">使用不可：{disabledReason}</div> : null}
    </>
  ) : `(ゲージ${cost}消費)`
  const tip = useTip({
    name: label,
    statusLine,
    desc,
  })

  return (
    <div
      className={`combo-skill-control combo-skill-control--${kind}`}
      data-combo-skill={kind}
      role="group"
      aria-label={unconfigured ? `${baseLabel} 未設定` : `${accessibleName} ${costText}`}
      aria-disabled={disabled || unconfigured}
      tabIndex={disabled || unconfigured ? 0 : undefined}
      {...tip}
      onPointerEnter={() => onPreview?.(true)}
      onPointerLeave={() => onPreview?.(false)}
      onFocusCapture={() => onPreview?.(true)}
      onBlurCapture={() => onPreview?.(false)}
    >
      <button
        type="button"
        className="combo-skill-button"
        data-dual-cost={energyCost && energyCost > 0 ? 'true' : undefined}
        aria-label={accessibleName}
        aria-describedby={tip['aria-describedby']}
        disabled={disabled || unconfigured}
        onClick={onClick}
      >
        <span className="combo-skill-button__name">{baseLabel}</span>
        {/* 消費は数だけのバッジ（「消費」の字で「戦技」「奥義」が小さくならないように）。内訳は説明のポップに出る。 */}
        {unconfigured ? (
          <span className="combo-skill-button__unset">N/A</span>
        ) : (
          <>
            {energyCost && energyCost > 0 ? (
              <span className="combo-skill-button__cost combo-skill-button__cost--energy" aria-hidden="true">{energyCost}</span>
            ) : null}
            <span className="combo-skill-button__cost combo-skill-button__cost--gauge" aria-hidden="true">{cost}</span>
          </>
        )}
      </button>
    </div>
  )
}

export function BattleComboControls({
  count,
  maxComboThisTurn,
  lastPlayedOrigCost,
  nextCardComboFreePass,
  comboCarryoverPending = false,
  hasContinuity = false,
  comboGauge,
  tacticalDisabled,
  ultimateDisabled,
  onUseTactical,
  onUseUltimate,
  tacticalSkill,
  ultimateSkill,
  tacticalUsesThisTurn,
  ultimateUsesThisTurn,
  tacticalUnconfigured,
  ultimateUnconfigured,
  tacticalHidden = false,
  ultimateHidden = false,
  tacticalDisabledReason,
  ultimateDisabledReason,
}: {
  count: number
  maxComboThisTurn: number
  lastPlayedOrigCost: number | null
  nextCardComboFreePass: boolean
  comboCarryoverPending?: boolean
  hasContinuity?: boolean
  comboGauge: number
  tacticalDisabled: boolean
  ultimateDisabled: boolean
  onUseTactical: () => void
  onUseUltimate: () => void
  tacticalSkill?: { name: string; comboGaugeCost: number; energyCost: number; description: string; oncePerTurn: boolean; usesPerTurn?: number }
  ultimateSkill?: { name: string; comboGaugeCost: number; energyCost: number; description: string; oncePerTurn: boolean; usesPerTurn?: number; requiresCardsInHand?: boolean }
  tacticalUsesThisTurn?: number
  ultimateUsesThisTurn?: number
  tacticalUnconfigured?: boolean
  ultimateUnconfigured?: boolean
  /** 戦技・奥義を持たない参加者（敵など）の表示中は UI ごと隠す。 */
  tacticalHidden?: boolean
  ultimateHidden?: boolean
  tacticalDisabledReason?: string
  ultimateDisabledReason?: string
}) {
  // 戦技・奥義にカーソル（フォーカス）を合わせている間、使う分のゲージのマスを赤く見せる。
  const [previewKind, setPreviewKind] = useState<ComboSkillKind | null>(null)
  const previewHandler = (kind: ComboSkillKind) => (active: boolean) =>
    setPreviewKind(current => active ? kind : current === kind ? null : current)
  const spendPreview = previewKind === 'tactical' && !tacticalUnconfigured
    ? tacticalSkill?.comboGaugeCost ?? TACTICAL_SKILL_COST
    : previewKind === 'ultimate' && !ultimateUnconfigured
      ? ultimateSkill?.comboGaugeCost ?? ULTIMATE_SKILL_COST
      : 0
  return (
    <div className="battle__combo-controls">
      {tacticalHidden ? <div className="battle__combo-skill-placeholder" aria-hidden="true" /> : (
      <ComboSkillControl
        kind="tactical"
        disabled={tacticalDisabled}
        onClick={onUseTactical}
        skillName={tacticalSkill?.name}
        gaugeCost={tacticalSkill?.comboGaugeCost}
        energyCost={tacticalSkill?.energyCost}
        description={tacticalSkill?.description}
        oncePerTurn={tacticalSkill?.oncePerTurn}
        usesPerTurn={tacticalSkill?.usesPerTurn}
        usesThisTurn={tacticalUsesThisTurn}
        unconfigured={tacticalUnconfigured}
        disabledReason={tacticalDisabledReason}
        onPreview={previewHandler('tactical')}
      />
      )}
      <div className="battle__combo-column">
        <ComboChip
          count={count}
          maxComboThisTurn={maxComboThisTurn}
          lastPlayedOrigCost={lastPlayedOrigCost}
          nextCardComboFreePass={nextCardComboFreePass}
          comboCarryoverPending={comboCarryoverPending}
          hasContinuity={hasContinuity}
        />
        <ComboGauge value={comboGauge} spendPreview={spendPreview} />
      </div>
      {ultimateHidden ? <div className="battle__combo-skill-placeholder" aria-hidden="true" /> : (
      <ComboSkillControl
        kind="ultimate"
        disabled={ultimateDisabled}
        onClick={onUseUltimate}
        skillName={ultimateSkill?.name}
        gaugeCost={ultimateSkill?.comboGaugeCost}
        energyCost={ultimateSkill?.energyCost}
        description={ultimateSkill?.description}
        oncePerTurn={ultimateSkill?.oncePerTurn}
        usesPerTurn={ultimateSkill?.usesPerTurn}
        usesThisTurn={ultimateUsesThisTurn}
        unconfigured={ultimateUnconfigured}
        disabledReason={ultimateDisabledReason}
        onPreview={previewHandler('ultimate')}
      />
      )}
    </div>
  )
}

export function EnergyOrb({
  cur,
  recoveryPerTurn,
}: {
  cur: number
  recoveryPerTurn: number
}) {
  const value = formatEnergyOrbValue(cur, recoveryPerTurn)
  const title = formatEnergyTooltipTitle()
  const statusLine = formatEnergyTooltipStatusLine(cur, recoveryPerTurn)
  const accessibleName = `${title}${statusLine}`
  const tip = useTip({
    name: title,
    statusLine,
    desc: ENERGY_CARRYOVER_DESCRIPTION,
  })
  return (
    <div className="energy" aria-label={accessibleName} tabIndex={0} {...tip}>
      <div className={`energy__val${value.recoveryText ? ' has-recovery' : ''}`}>
        <span className={`energy__cur${value.capped ? ' is-capped' : ''}`}>
          {value.currentText}
        </span>
        {value.recoveryText ? (
          <span className="energy__recovery">{value.recoveryText}</span>
        ) : null}
      </div>
    </div>
  )
}

// -------------------- Main component --------------------

function BattleScreenInner({
  accountId,
  snapshot,
  onBattleResolved,
  onTogglePeek,
  onBattleStateChange,
  menuOpen,
  onOpenMenu,
  tutorial,
  controlledParticipantId,
  initialBattleState,
  onControlParticipant,
}: InnerProps) {
  // チュートリアルのつなぎは毎回作り直されても操作の関数を作り直さないよう、ref で持つ。
  const tutorialRef = useRef(tutorial)
  useEffect(() => { tutorialRef.current = tutorial }, [tutorial])
  const { playComboTone, playSe, playLayeredSe, duckBgm } = useAudio()
  const { effectiveMotionLevel, settings: { battleTheme, battleEffects, artTheme }, flashesEnabled } = usePresentationSettings()
  const richEffects = battleEffects === 'rich' && effectiveMotionLevel === 'full'
  const fanLayout = useCallback((count: number) => handLayout(count, battleTheme), [battleTheme])
  const battleNodeId = snapshot.run.currentNodeId
  const isEliteBattle = (snapshot.run.unknownResolutions?.[battleNodeId]
    ?? snapshot.map.nodes.find(node => node.id === battleNodeId)?.kind) === 'Elite'
  const playBattleCue = useCallback((cue: BattleAudioCue, seed: string | number = 0) => {
    void playSe(selectSe(cue, seed))
  }, [playSe])
  // state は「操作中のキャラの内容を直下へ写した状態」。サーバーの状態そのものは rawStateRef に持つ
  // （操作キャラを替える時に、次の中身へ引き継ぐ）。1 人の戦闘では同じ物。
  const [state, setState] = useState<BattleStateDto | null>(() => initialBattleState
    ? projectStateForParticipant(initialBattleState, controlledParticipantId)
    : null)
  const rawStateRef = useRef<BattleStateDto | null>(initialBattleState)
  // 直前のコマンドで受け取った最新の状態。対象を決めてすぐカード・ポーションを使う時（ドラッグ・狙い）は、
  // 再描画を待たずに次のコマンドを送るので、行動の番号（actionRevision）はここから読む。
  const latestStateRef = useRef<BattleStateDto | null>(null)
  useLayoutEffect(() => { latestStateRef.current = state }, [state])
  const [replayView, setReplayView] = useState<BattleReplayViewState | null>(null)
  const [replayActionCard, setReplayActionCard] = useState<ReplayActionCardState | null>(null)
  const [reenactCard, setReenactCard] = useState<ReenactCardState | null>(null)
  const [engraveShow, setEngraveShow] = useState<EngraveShowState | null>(null)
  const [replayActionInProgress, setReplayActionInProgress] = useState(false)
  const [replayActionBaseline, setReplayActionBaseline] = useState<BattleStateDto | null>(null)
  const replayAnimationTokenRef = useRef(0)
  const replayStartTimerRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (replayStartTimerRef.current !== null) {
      window.clearTimeout(replayStartTimerRef.current)
    }
  }, [])
  const [readyNotice, setReadyNotice] = useState<string | null>(null)
  const previousPrimaryReadyRef = useRef<{ turn: number; participantId: string; ready: boolean } | null>(null)
  const manualUnreadyRef = useRef(false)
  // The server can reset `isReady` while the current turn's attack
  // resolution is still being animated. Keep the player's READY intent
  // visible until the authoritative turn number advances.
  const readyIntentRef = useRef<{ turn: number; participantId: string } | null>(null)
  const [animating, setAnimating] = useState(false)
  const [busy, setBusy] = useState(false)
  // チュートリアル: 操作も演出も終わってプレイヤーの操作待ちになったら知らせる（次の説明へ進む合図）。
  useEffect(() => {
    const control = tutorialRef.current
    if (!control || !state || busy || animating) return
    if (state.outcome !== 'Pending') return
    control.onIdle(state)
  }, [state, busy, animating])
  // React state is committed asynchronously, so two clicks in the same render can both
  // observe busy=false. Keep an immediate guard for every mutating battle command.
  const busyRef = useRef(false)
  const animatingRef = useRef(false)
  useLayoutEffect(() => { animatingRef.current = animating }, [animating])
  // ルームのランの戦闘: 操作するキャラは自分の席に固定。ほかの人の行動は、知らせ（BattleChanged）から
  // 行動の記録を取って流す（下の runRemoteSync）。
  const roomHub = useRoom()
  const roomRun = isRoomRun(snapshot.run)
  const roomSelfId = roomRun ? myMemberId(snapshot.run) : null
  const roomHost = roomRun && isRoomHost(snapshot.run)
  // 自分が送った命令の ID（その記録は応答で演出済みなので、知らせから流し直さない）。
  const ownCommandIdsRef = useRef(new Set<string>())
  const newCommandId = (kind: string) => {
    const id = createBattleCommandId(kind)
    ownCommandIdsRef.current.add(id)
    return id
  }
  const remoteSyncRef = useRef({
    lastSeen: null as number | null, pending: 0, running: false, disposed: false,
    /** 知らせが届いたが、まだ状態を合わせていない（行動の記録が増えない変化も含む）。 */
    stale: false,
  })
  const runRemoteSyncRef = useRef<() => Promise<void>>(async () => {})
  const [receivedNotices, setReceivedNotices] = useState<ReceivedNotice[]>([])
  // ほかの人のカードを流している間、そのカードの上に出す席の名前。
  const [remoteActionSeat, setRemoteActionSeat] = useState<string | null>(null)
  /**
   * ほかの人の行動（か、ほかの人が進めたターンの解決）を流している間か。
   * 'yielding' = 流しているのが、ほかの人のカード・ポーション・戦技だけ。自分の操作は止めず、押されたら再生を打ち切って操作を先に通す。
   * 'locked' = ターンの解決が混ざっている。サーバーはもう操作を待っていないので、流し終わるまで操作を止める。
   */
  const [remotePlayback, setRemotePlayback] = useState<'yielding' | 'locked' | null>(null)
  const remotePlaybackRef = useRef<RemotePlayback | null>(null)
  /** 再生を打ち切った後、最新の画面でやり直す操作。 */
  const deferredCommandRef = useRef<((commands: BattleCommands) => void) | null>(null)
  const [deferredCommandTick, setDeferredCommandTick] = useState(0)
  const battleCommandsRef = useRef<BattleCommands | null>(null)
  // ターンの解決（敵の行動など）を流している間か・自分の AUTO を流している間か（ルームの「待機中」の表示に使う）。
  const [turnResolving, setTurnResolving] = useState(false)
  const [autoPlaying, setAutoPlaying] = useState(false)
  const [autoQueued, setAutoQueued] = useState(false)
  const autoQueuedRef = useRef(false)
  // 応答後の表示だけを中断できる。送信済みの命令やサーバーの確定状態は取り消さない。
  const [autoReplay, setAutoReplay] = useState<AbortController | null>(null)
  const autoLifetime = useRef<AbortController | null>(null)
  useEffect(() => () => {
    autoLifetime.current?.abort()
    autoLifetime.current = null
    autoQueuedRef.current = false
  }, [])
  const handleAutoButtonRef = useRef<(participant: BattleParticipantDto) => void>(() => {})
  const [remoteActionHeroId, setRemoteActionHeroId] = useState<string | null>(null)
  /** 記録の時点での、その参加者のキャラ。 */
  const heroIdOf = (entry: BattleReplayEntryDto) =>
    (entry.stateBefore ?? rawStateRef.current)?.participants
      ?.find(participant => participant.participantId === entry.participantId)?.characterId ?? null
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (error) void playSe(selectSe('uiError', error))
  }, [error, playSe])
  const [pileOpen, setPileOpen] = useState<PileKind | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  // Why: ターン終了時 attack アニメーションの transient state。
  // attackerId: slide 中の slot、hitId: 赤点滅の被弾 slot、dyingIds: 撃破点滅中。
  const [slotAnim, setSlotAnim] = useState<SlotAnim>({})
  // キャラごとの攻撃回数。モーションの切り替えに使う（戦闘をまたいでも続く）。
  const attackMotionCountRef = useRef(new Map<string, number>())
  // Why: MVP 仕様で step.snapshotAfter は全 step が「最終 state」と同一なため、
  // burst 終了時に setState を呼ぶと一気に最終 HP / dead に飛んでしまう。
  // playSteps 中は setState せず、ここに instanceId → 累積 damage を蓄積し、
  // render 時に actor.currentHp - overlay でプログレッシブに HP を減らす。
  // 全 event 処理後に setState(finalState) + setDamageOverlay({}) で確定。
  const [damageOverlay, setDamageOverlay] = useState<Record<string, number>>({})
  // Why: 攻撃が block で完全相殺されても block 値は減るべき (ユーザ要望)。
  // engine の DealDamage は post-block damage しか出さないため、Client 側で
  // AttackFire.Amount (= totalAttack) と DealDamage.Amount (= damage) の差分を
  // block 消費量として累積する。
  const [blockOverlay, setBlockOverlay] = useState<Record<string, number>>({})
  // 再生中のゲージ（参加者の actorInstanceId → 値。参加者のいない古い状態は ''）。
  // ゲージの増減（ComboGaugeChanged）が来た時点で動かし、最後の setState(finalState) で外す。
  // 戦技・奥義の消費も、効果の後ではなく発動と同時に減って見える。
  const [comboGaugeOverlay, setComboGaugeOverlay] = useState<Record<string, number> | null>(null)
  // この戦闘で、それぞれの側の前の列が使った枠の数のいちばん多い値（立ち位置を人数に合わせる用）。
  const [sideExtent, setSideExtent] = useState({ player: 0, enemy: 0 })
  // 戦闘の途中で場に出た人（呼んだユニット・敵の増援）。少しの間、召喚の演出を付ける。
  const summonEntrances = useSummonEntrances(state
    ? [...state.allies, ...state.enemies].filter(actor => actor.currentHp > 0).map(actor => actor.instanceId)
    : [])
  const [combatFeedback, setCombatFeedback] = useState<CombatFeedbackItem[]>([])
  // 敵が使ったカード名の札と、バフ等の発光エフェクト（キャラ単位・時間で消える）。
  const [actionLabels, setActionLabels] = useState<Record<string, { id: number; text: string }>>({})
  const [slotAuras, setSlotAuras] = useState<Record<string, { id: number; kind: SlotAuraKind }>>({})
  const presentationSequenceRef = useRef(0)
  const showActionLabel = useCallback((actorId: string, text: string, lifetimeMs: number) => {
    const id = ++presentationSequenceRef.current
    setActionLabels(current => ({ ...current, [actorId]: { id, text } }))
    window.setTimeout(() => {
      setActionLabels(current => current[actorId]?.id === id
        ? Object.fromEntries(Object.entries(current).filter(([key]) => key !== actorId))
        : current)
    }, lifetimeMs)
  }, [])
  const showSlotAura = useCallback((actorId: string, kind: SlotAuraKind) => {
    const id = ++presentationSequenceRef.current
    setSlotAuras(current => ({ ...current, [actorId]: { id, kind } }))
    window.setTimeout(() => {
      setSlotAuras(current => current[actorId]?.id === id
        ? Object.fromEntries(Object.entries(current).filter(([key]) => key !== actorId))
        : current)
    }, kind === 'curse' ? CURSE_AURA_MS : 760)
  }, [])
  const feedbackSequenceRef = useRef(0)
  const feedbackTimersRef = useRef<Map<number, number>>(new Map())
  const pushCombatFeedback = useCallback((
    targetId: string,
    kind: CombatFeedbackKind,
    text: string,
  ) => {
    const id = ++feedbackSequenceRef.current
    setCombatFeedback(current => appendCombatFeedback(
      current,
      { id, targetId, kind, text },
    ))
    const timer = window.setTimeout(() => {
      feedbackTimersRef.current.delete(id)
      setCombatFeedback(current => current.filter(item => item.id !== id))
    }, combatFeedbackLifetimeMs(kind))
    feedbackTimersRef.current.set(id, timer)
  }, [])
  const clearCombatFeedback = useCallback(() => {
    for (const timer of feedbackTimersRef.current.values()) window.clearTimeout(timer)
    feedbackTimersRef.current.clear()
    setCombatFeedback([])
  }, [])
  useEffect(() => () => {
    for (const timer of feedbackTimersRef.current.values()) window.clearTimeout(timer)
    feedbackTimersRef.current.clear()
  }, [])
  // Why: 戦闘フェーズ banner (戦闘開始 / プレイヤーのターン / 敵のターン / 勝利)。
  // Map screen の ACT START と同じ 2 秒帯フォーマットで画面中央にオーバーレイ。
  // banner 表示中は他のアニメーション/入力を遅延させる (await showBanner)。
  const [phaseBanner, setPhaseBanner] = useState<string | null>(null)
  // 戦技・奥義のカットイン用の大きな絵は戦闘を開いた時に先に読み込んでおく。
  const heroIdForPreload = snapshot.run.characterId
  useEffect(() => {
    const src = heroCutin(heroIdForPreload, artTheme) ?? heroStandingHd(heroIdForPreload)
    if (src) new Image().src = src
    const tactical = tacticalPortraitHd(heroIdForPreload)
    if (tactical) new Image().src = tactical
  }, [heroIdForPreload, artTheme])
  const [characterSkillBurst, setCharacterSkillBurst] = useState<CharacterSkillBurst | null>(null)
  const skillBurstSequenceRef = useRef(0)
  // ルームの戦闘: ほかの人の戦技・奥義は、全面のカットインにせず、小さな知らせで出す（自分の操作の邪魔をしない）。
  const [skillNotice, setSkillNotice] = useState<SkillNotice | null>(null)
  // ルーム: 左の一覧で押した人（その人の様子を見る窓を開く。マップと同じ窓）。
  const [inspectedMemberId, setInspectedMemberId] = useState<string | null>(null)
  // 演出の途中でランを取り直しても演出の関数を作り直さないよう、席の名前は最新のランから読む。
  const runForSeatsRef = useRef(snapshot.run)
  useEffect(() => { runForSeatsRef.current = snapshot.run }, [snapshot.run])
  const skillNoticeTimerRef = useRef<number | null>(null)
  const showSkillNotice = useCallback((notice: Omit<SkillNotice, 'id'>) => {
    if (skillNoticeTimerRef.current !== null) window.clearTimeout(skillNoticeTimerRef.current)
    const id = ++skillBurstSequenceRef.current
    setSkillNotice({ ...notice, id })
    skillNoticeTimerRef.current = window.setTimeout(() => {
      skillNoticeTimerRef.current = null
      setSkillNotice(current => current?.id === id ? null : current)
    }, SKILL_NOTICE_MS)
  }, [])
  useEffect(() => () => {
    if (skillNoticeTimerRef.current !== null) window.clearTimeout(skillNoticeTimerRef.current)
  }, [])
  const skillBurstTimerRef = useRef<number | null>(null)
  const showCharacterSkillBurst = useCallback((
    kind: CharacterSkillBurst['kind'],
    characterId: string,
    characterClass: CharacterSoundClass,
    name: string,
    playbackSpeed = 1,
    motionEnabled = true,
  ): number => {
    if (skillBurstTimerRef.current !== null) window.clearTimeout(skillBurstTimerRef.current)
    const id = ++skillBurstSequenceRef.current
    const durationMs = characterSkillCutinDurationMs(kind, playbackSpeed, motionEnabled)
    setCharacterSkillBurst({
      id,
      kind,
      characterId,
      characterClass,
      name,
      portrait: resolveCharacterPortrait(characterId),
      durationMs,
    })
    skillBurstTimerRef.current = window.setTimeout(() => {
      skillBurstTimerRef.current = null
      setCharacterSkillBurst(current => current?.id === id ? null : current)
    }, durationMs)
    return durationMs
  }, [])
  useEffect(() => () => {
    if (skillBurstTimerRef.current !== null) window.clearTimeout(skillBurstTimerRef.current)
  }, [])
  // レジェンダリーカードのカットイン。戦闘ごと・同じカードごとに最初の 1 回だけ出す（見せたカードを覚えておく）。
  const [legendaryBurst, setLegendaryBurst] = useState<LegendaryCardBurst | null>(null)
  const legendaryShownRef = useRef(new Set<string>())
  const legendaryBurstSequenceRef = useRef(0)
  const legendaryBurstTimerRef = useRef<number | null>(null)
  const showLegendaryCardBurst = useCallback((
    card: Omit<LegendaryCardBurst, 'id' | 'durationMs'>,
    playbackSpeed = 1,
    motionEnabled = true,
  ): number => {
    if (legendaryBurstTimerRef.current !== null) window.clearTimeout(legendaryBurstTimerRef.current)
    const id = ++legendaryBurstSequenceRef.current
    const durationMs = legendaryCardCutinDurationMs(playbackSpeed, motionEnabled)
    setLegendaryBurst({ ...card, id, durationMs })
    legendaryBurstTimerRef.current = window.setTimeout(() => {
      legendaryBurstTimerRef.current = null
      setLegendaryBurst(current => current?.id === id ? null : current)
    }, durationMs)
    return durationMs
  }, [])
  useEffect(() => () => {
    if (legendaryBurstTimerRef.current !== null) window.clearTimeout(legendaryBurstTimerRef.current)
  }, [])
  // resolvedRef は finalize 後の二重呼び出しを抑止するためのラッチ。
  const resolvedRef = useRef(false)
  // Why: hand から消えたカードを exit アニメーション中だけ残しておくバッファ。
  // 表示中はクリック不可 (onClick 無効)、CSS で .is-leaving が捨札方向へ
  // 縮小フェードする。タイマーで自動削除。
  // destDx/destDy は検出時に計測した「カード中心 → 行先パイル中心」の差分。
  // .is-leaving の keyframe が --leave-dx / --leave-dy として読む。
  type LeavingHandEntry = {
    card: BattleCardInstanceDto
    demo: HandCardDemo
    fan: { x: number; y: number; r: number }
    destDx: number
    destDy: number
    destination: ReturnType<typeof battleCardDestination>
  }
  const [leavingHand, setLeavingHand] = useState<LeavingHandEntry[]>([])
  type ExhaustingCardEntry = {
    id: string
    demo: HandCardDemo
    startX: number
    startY: number
    startRot: number
  }
  const [exhaustingCards, setExhaustingCards] = useState<ExhaustingCardEntry[]>([])
  const prevHandRef = useRef<{
    initialized: boolean
    list: BattleCardInstanceDto[]
    demos: HandCardDemo[]
    fans: { x: number; y: number; r: number }[]
    /** M6.6: hand から消えたカードが exhaust pile に入ったか判定するための
     *  前回スナップショット (instanceId 集合)。差分検出で除外行きを識別。 */
    exhaustIds: Set<string>
  }>({
    initialized: false,
    list: [],
    demos: [],
    fans: [],
    exhaustIds: new Set(),
  })

  // Why: 多段階 play アニメ + パイル位置計測用の DOM ref。
  //  - handCardRefs: instanceId → カード要素 (rect 計測でゾーン間移動の dx/dy を出す)
  //  - drawPileRef / discardPileRef / exhaustPileRef: 行先パイル中心の計測用
  //  - handWrapRef: パイル位置不明時の fallback (画面下中央)
  const handCardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  // 能力（双究など）が付く瞬間に光らせる手札のカード。
  const [augmentingCardIds, setAugmentingCardIds] = useState<ReadonlySet<string>>(() => new Set())
  // Keep the last painted center even after React unmounts the hand node. The
  // state diff that identifies a random/chosen exhaust runs after that commit.
  const handCardVisuals = useRef<Map<string, { x: number; y: number; rot: number }>>(new Map())
  const drawPileRef = useRef<HTMLButtonElement | null>(null)
  const discardPileRef = useRef<HTMLButtonElement | null>(null)
  const exhaustPileRef = useRef<HTMLButtonElement | null>(null)
  const handWrapRef = useRef<HTMLDivElement | null>(null)
  // 対象の当たり判定（ドラッグ・ポーションの狙い）に使う、味方・敵の側の枠。
  const battleScreenRef = useRef<HTMLDivElement | null>(null)
  const { catalog: potionCatalog } = usePotionCatalog()
  const allySideRef = useRef<HTMLDivElement | null>(null)
  const enemySideRef = useRef<HTMLDivElement | null>(null)
  // ドラッグ中・ポーションで狙っている間に「通った」キャラ。離した時・使った時にサーバーの対象へ確定する。
  const [aimTarget, setAimTarget] = useState<{ side: ActorSide; index: number } | null>(null)
  const aimTargetRef = useRef<{ side: ActorSide; index: number } | null>(null)
  // 対象を選ぶ間だけ整理窓を畳み、キャンセルしたら同じ品に戻る。
  const [packOpen, setPackOpen] = useState(false)
  const tutorialPackOpened = useRef(false)
  const [aimedItem, setAimedItem] = useState<number>()
  const [potionAim, setPotionAim] = useState<{
    itemId: number
    potionId: string
    side: ActorSide | 'Either'
    /** バックパックのボタンの中心（舞台座標）。 */
    from: { x: number; y: number }
    /** カーソルの位置（舞台の座標）。 */
    to: { x: number; y: number }
    /** 出した時のカーソルの画面座標（説明のウインドウの最初の位置）。 */
    startClient: { x: number; y: number }
  } | null>(null)

  // Why: 多段階 play アニメ (centering → holding → leaving) の transient state。
  //  state.hand から消えても LeavingHand とは別ルートで管理し、Stage 1/2/3 を
  //  順に切り替える。leavingHand 検出側からは playingId で除外する。
  // Why: 多段階 play アニメは絶対画面座標で表現する (前バージョンは fan-x +
  //  fan-r 回転 pivot 50%/140% に依存して transform interpolation が歪み、
  //  カード位置によって最終座標がズレるバグが発生していた)。startX/Y は
  //  hand card の visual center、centerX/Y は viewport 中央、destX/Y は
  //  destination pile の visual center。playing-card は position: fixed で
  //  全て screen coords に直接配置 → 数学が単純で fan layout の影響を受けない。
  type PlayingCardState = {
    flight: ReturnType<typeof cardFlightMs>
    awaitingResponse?: boolean
    entry: LeavingHandEntry
    stage: 'idle' | 'centering' | 'holding' | 'leaving'
    startX: number
    startY: number
    startRot: number
    centerX: number
    centerY: number
    destX: number
    destY: number
  }
  const [playingCard, setPlayingCard] = useState<PlayingCardState | null>(null)

  // Why: 山札補充 (discard → draw 全消化) の弧アーチ演出用。
  //  prev.discardPile.length > 0 && current === 0 && draw 増加 → トリガ。
  //  各 sprite は捨札中心 → 山札中心へ 700ms かけて飛ぶ (中間で +Y -80px)。
  //  card には pre.discardPile スナップショットを保持し、各 sprite を
  //  実際の <Card> (face-up) として描画する。
  type ReshuffleEntry = {
    id: number
    card: BattleCardInstanceDto
    fromX: number
    fromY: number
    toX: number
    toY: number
    delay: number
  }
  const [reshuffleEntries, setReshuffleEntries] = useState<ReshuffleEntry[]>([])

  // Why: 1 枚ドローの飛行演出用。山札アイコン中心 → 手札の予定 fan 位置へ
  //  カード sprite を飛ばす。playSteps の stagger ループで 1 枚ずつトリガし、
  //  flight 終了タイミングで実 hand state にコミット (Card は通常通り mount)。
  type DrawAnimEntry = {
    id: number
    card: BattleCardInstanceDto
    fromX: number
    fromY: number
    toX: number
    toY: number
    rot: number
  }
  const [drawAnimEntries, setDrawAnimEntries] = useState<DrawAnimEntry[]>([])
  // カードの生成: 画面中央に生まれ、追加される場所（手札・山札・捨札・除外）へ飛ぶ。
  type CardSpawnEntry = {
    id: number
    card: BattleCardInstanceDto
    pile: CardSpawnPile
    fromX: number
    fromY: number
    toX: number
    toY: number
    rot: number
    delay: number
  }
  const [cardSpawnEntries, setCardSpawnEntries] = useState<CardSpawnEntry[]>([])
  /** 生成されて、まだ手札に着いていないカード（着くまで手札では見せない）。 */
  const [spawnHiddenIds, setSpawnHiddenIds] = useState<ReadonlySet<string>>(NO_SPAWN_HIDDEN)

  const { catalog: cardCatalog } = useCardCatalog()
  const { catalog: enemyCatalog } = useEnemyCatalog()
  const { catalog: unitCatalog } = useUnitCatalog()
  const { catalog: characterCatalog } = useCharacterCatalog()

  // Phase 10.5.M2-Choose T7 follow-up (I3): catalog 由来の resolver / map を memoize し、
  //  CardChoiceModal の不要な re-render を抑制する。
  const cardNamesMemo = useMemo<Record<string, string>>(() => {
    if (!cardCatalog) return {}
    const out: Record<string, string> = {}
    for (const [id, def] of Object.entries(cardCatalog)) {
      out[id] = def.displayName ?? def.name ?? id
    }
    return out
  }, [cardCatalog])

  const cardTypeOf = useCallback(
    (id: string): CardType =>
      ((cardCatalog?.[id]?.cardType ?? 'skill').toLowerCase()) as CardType,
    [cardCatalog],
  )
  const cardRarityOf = useCallback(
    (id: string): CardRarity => rarityCodeFromNumber(cardCatalog?.[id]?.rarity ?? 1),
    [cardCatalog],
  )
  // Phase 10.5.M2-Choose T7 follow-up (I1): resolveCardChoice 失敗時のエラーを
  //  CardChoiceModal 内 banner として表示するための state。
  const [chooseError, setChooseError] = useState<string | null>(null)

  // Why: state が更新されるたび親 (MapScreen) に通知。peek 中も TopBar が live
  // battle state (HP / potions) を表示し続けるための仕組み (ユーザ要望)。
  useEffect(() => {
    onBattleStateChange?.(state)
  }, [state, onBattleStateChange])

  // A pending Contingency choice can outlive the response that carried its
  // trigger (for example after reconnect). Rebuild the held centre card from
  // the authoritative pending choice and Exhaust-zone card instead of relying
  // on transient animation history.
  useEffect(() => {
    if (!state || replayView || animating) return
    const pending = findPendingContingencyCard(state, cardCatalog)
    if (!pending) return
    const pendingId = `contingency:${pending.card.instanceId}`
    const appStage = document.querySelector('.app-stage') as HTMLElement | null
    const exhaustCenter = resolveBattleElementCenter(
      exhaustPileRef.current?.getBoundingClientRect(),
      appStage?.getBoundingClientRect(),
      { x: 1216, y: 558 },
    )
    setReenactCard(current => current?.id === pendingId
      ? { ...current, stage: 'holding' }
      : {
          id: pendingId,
          demo: {
            ...toHandCardDemo(pending.card, cardCatalog, state.energy),
            instanceId: pending.card.instanceId,
          },
          stage: 'holding',
          movement: pending.destination === 'exhaust'
            ? 'contingency-exhaust'
            : 'contingency-discard',
          fromX: exhaustCenter.x,
          fromY: exhaustCenter.y,
        })
  }, [animating, cardCatalog, replayView, state])

  useEffect(() => {
    if (!state) return
    const current = findPrimaryParticipant(state)
    if (!current) return
    const previous = previousPrimaryReadyRef.current
    if (
      previous
      && previous.turn === state.turn
      && previous.participantId === current.participantId
      && previous.ready
      && !current.isReady
    ) {
      if (manualUnreadyRef.current) {
        manualUnreadyRef.current = false
      } else if (state.phase === 'PlayerInput') {
        setReadyNotice('新しく行える行動が増えたため、READYが解除されました。')
      }
    }
    previousPrimaryReadyRef.current = {
      turn: state.turn,
      participantId: current.participantId,
      ready: current.isReady,
    }
  }, [state])

  useEffect(() => {
    if (!readyNotice) return
    const timer = window.setTimeout(() => setReadyNotice(null), 3600)
    return () => window.clearTimeout(timer)
  }, [readyNotice])

  // Why: state.hand / exhaustPile が更新された瞬間にゾーン移動を検出する。
  // 捨札行きは leavingHand、除外行きは viewport中央を基準にした専用overlayへ
  // 分ける。後者を hand 内の相対transformで動かすと、選択位置やfan回転、
  // app-stageのscaleによって画面左へずれていた。
  // 注意: hooks は条件付き呼び出し不可なので state===null 早期 return より
  // 前で宣言する。state===null のときは body 冒頭で no-op return する。
  useEffect(() => {
    if (!state) return
    const hand = state.hand
    const prev = prevHandRef.current
    const currentIds = new Set(hand.map(c => c.instanceId))
    const newlyLeaving: LeavingHandEntry[] = []
    const currentExhaustIds = new Set(state.exhaustPile.map(c => c.instanceId))
    const newlyExhaustedIds = new Set<string>()
    if (prev.initialized) {
      currentExhaustIds.forEach(id => {
        if (!prev.exhaustIds.has(id)) newlyExhaustedIds.add(id)
      })
    }
    // Why: ゾーン間移動の終点は捨札パイル中心 (B 要件)。要素 rect が取れる場合は
    // それを使い、取れない場合は手札 wrap 中央を fallback にする。
    const playingId = playingCard?.entry.card.instanceId
    const handRect = handWrapRef.current?.getBoundingClientRect() ?? null
    const fallbackHandCx = handRect ? handRect.left + handRect.width / 2 : window.innerWidth / 2
    const fallbackHandCy = handRect ? handRect.top + handRect.height / 2 : window.innerHeight - 100
    const discardRect = discardPileRef.current?.getBoundingClientRect() ?? null
    const discardCx = discardRect ? discardRect.left + discardRect.width / 2 : 0
    const discardCy = discardRect ? discardRect.top + discardRect.height / 2 : 0
    prev.list.forEach((card, idx) => {
      if (currentIds.has(card.instanceId)) return
      // playingCard が引き取るカードは leavingHand から除外 (二重アニメ防止)。
      if (card.instanceId === playingId) return
      // Exhausted cards are rendered by the fixed overlay below, never by a
      // position inherited from the hand row.
      if (newlyExhaustedIds.has(card.instanceId)) return
      const visual = handCardVisuals.current.get(card.instanceId)
      const cardCx = visual?.x ?? fallbackHandCx
      const cardCy = visual?.y ?? fallbackHandCy
      newlyLeaving.push({
        card,
        demo: prev.demos[idx],
        fan: prev.fans[idx],
        destDx: discardCx - cardCx,
        destDy: discardCy - cardCy,
        destination: 'discard',
      })
    })
    if (newlyLeaving.length > 0) {
      playBattleCue('cardDiscard', newlyLeaving[0].card.instanceId)
      setLeavingHand(prevList => [...prevList, ...newlyLeaving])
      const ids = newlyLeaving.map(e => e.card.instanceId)
      window.setTimeout(() => {
        setLeavingHand(prevList =>
          prevList.filter(e => !ids.includes(e.card.instanceId)),
        )
      }, CARD_LEAVE_MS)
    }
    if (newlyExhaustedIds.size > 0) {
      const appStageEl = document.querySelector('.app-stage') as HTMLElement | null
      const appRect = appStageEl?.getBoundingClientRect()
      const appScaleX = appRect && appRect.width > 0 ? appRect.width / stageSize().width : 1
      const appScaleY = appRect && appRect.height > 0 ? appRect.height / stageSize().height : 1
      const appLeft = appRect?.left ?? 0
      const appTop = appRect?.top ?? 0
      const createdAt = Date.now()
      const newAnimations: ExhaustingCardEntry[] = []
      state.exhaustPile.forEach((card, order) => {
        if (!newlyExhaustedIds.has(card.instanceId) || card.instanceId === playingId) return
        const prevIndex = prev.list.findIndex(item => item.instanceId === card.instanceId)
        const visual = handCardVisuals.current.get(card.instanceId)
        const screenX = visual?.x ?? fallbackHandCx
        const screenY = visual?.y ?? fallbackHandCy
        newAnimations.push({
          id: `${card.instanceId}:${createdAt}:${order}`,
          demo: prevIndex >= 0
            ? prev.demos[prevIndex]
            : toHandCardDemo(card, cardCatalog, state.energy),
          startX: (screenX - appLeft) / appScaleX,
          startY: (screenY - appTop) / appScaleY,
          startRot: visual?.rot ?? (prevIndex >= 0 ? prev.fans[prevIndex]?.r ?? 0 : 0),
        })
      })
      if (newAnimations.length > 0) {
        playBattleCue('cardExhaust', newAnimations[0].id)
        setExhaustingCards(current => [...current, ...newAnimations])
        const animationIds = new Set(newAnimations.map(item => item.id))
        window.setTimeout(() => {
          setExhaustingCards(current => current.filter(item => !animationIds.has(item.id)))
        }, CARD_LEAVE_MS)
      }
    }
    // 次回比較用に現在の hand / demos / fans / exhaustIds を ref に保存。demos と
    // fans は render 内の handDemos / fan と同じ計算で生成 (cardCatalog 等は dep に
    // 入れず最新値を読む)。
    const newDemos = hand.map((c) =>
      toHandCardDemo(
        c,
        cardCatalog,
        state.energy,
      ),
    )
    const newFans = fanLayout(newDemos.length)
    prevHandRef.current = {
      initialized: true,
      list: hand.slice(),
      demos: newDemos,
      fans: newFans,
      exhaustIds: currentExhaustIds,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.hand, state?.exhaustPile, cardCatalog, playBattleCue, fanLayout])

  // Why: 山札補充は playSteps 内で「部分ドロー → reshuffle 演出 → 残りドロー」
  //  の 3 段階表示を組み立てるため、setState 後 useEffect 検出ではなく
  //  playSteps から直接 triggerReshuffleAnim を呼ぶ方式に変更。
  const triggerReshuffleAnim = useCallback((cards: BattleCardInstanceDto[]) => {
    if (cards.length === 0) return
    playBattleCue('cardShuffle', cards[0].instanceId)
    const drawEl = drawPileRef.current
    const discEl = discardPileRef.current
    if (!drawEl || !discEl) return
    const dr = drawEl.getBoundingClientRect()
    const er = discEl.getBoundingClientRect()
    // Why: handlePlayCard と同じく .app-stage scale を考慮した local 座標へ変換。
    //  reshuffle sprite は position: fixed で .app-stage 内 containing block に
    //  寄り添うため、screen 座標をそのまま渡すと sprite が画面外に飛んでいた。
    const appStageEl = document.querySelector('.app-stage') as HTMLElement | null
    const appRect = appStageEl?.getBoundingClientRect()
    const appScaleX = appRect ? appRect.width / stageSize().width : 1
    const appScaleY = appRect ? appRect.height / stageSize().height : 1
    const appLeft = appRect ? appRect.left : 0
    const appTop = appRect ? appRect.top : 0
    const fromScreenX = er.left + er.width / 2
    const fromScreenY = er.top + er.height / 2
    const toScreenX = dr.left + dr.width / 2
    const toScreenY = dr.top + dr.height / 2
    const fromX = (fromScreenX - appLeft) / appScaleX
    const fromY = (fromScreenY - appTop) / appScaleY
    const toX = (toScreenX - appLeft) / appScaleX
    const toY = (toScreenY - appTop) / appScaleY
    const base = Date.now()
    // Why: stagger 60→110ms / sprite 700ms (CSS と一致)。1 枚 1 枚が
    //  視認できる速度に減速 (ユーザ要望)。
    const stagger = 110
    const duration = 700
    const entries: ReshuffleEntry[] = cards.map((card, i) => ({
      id: base + i,
      card,
      fromX,
      fromY,
      toX,
      toY,
      delay: i * stagger,
    }))
    setReshuffleEntries(entries)
    window.setTimeout(() => {
      setReshuffleEntries(current => current === entries ? [] : current)
    }, cards.length * stagger + duration + 50)
  }, [playBattleCue])

  // Why: 1 枚を山札アイコン → 手札の予定 fan 位置へ飛ばす。返り値は flight 時間 (ms)。
  //  - playSteps の stagger ループで「triggerDrawAnim → sleep(flight) → setState (hand に追加)」を 1 サイクル。
  //  - 目標は `.hand-wrap` 中心 + fanLayout(newHandSize)[targetIndex]。
  //  - reshuffle と同じく .app-stage の transform を考慮した local 座標で渡す。
  const DRAW_FLIGHT_MS = 260
  const triggerDrawAnim = useCallback((
    card: BattleCardInstanceDto,
    targetIndex: number,
    newHandSize: number,
  ) => {
    playBattleCue('cardDraw', card.instanceId)
    const drawEl = drawPileRef.current
    const handEl = handWrapRef.current
    if (!drawEl || !handEl) return
    const dr = drawEl.getBoundingClientRect()
    const hr = handEl.getBoundingClientRect()
    const appStageEl = document.querySelector('.app-stage') as HTMLElement | null
    const appRect = appStageEl?.getBoundingClientRect()
    const appScaleX = appRect ? appRect.width / stageSize().width : 1
    const appScaleY = appRect ? appRect.height / stageSize().height : 1
    const appLeft = appRect ? appRect.left : 0
    const appTop = appRect ? appRect.top : 0
    const fromX = (dr.left + dr.width / 2 - appLeft) / appScaleX
    const fromY = (dr.top + dr.height / 2 - appTop) / appScaleY
    const handCx = (hr.left + hr.width / 2 - appLeft) / appScaleX
    const handCy = (hr.top + hr.height / 2 - appTop) / appScaleY
    const targetFan = fanLayout(newHandSize)[targetIndex] ?? { x: 0, y: 0, r: 0 }
    const toX = handCx + targetFan.x
    const toY = handCy + targetFan.y
    const id = Date.now() + Math.random()
    setDrawAnimEntries(prev => [...prev, {
      id, card, fromX, fromY, toX, toY, rot: targetFan.r,
    }])
    window.setTimeout(() => {
      setDrawAnimEntries(prev => prev.filter(e => e.id !== id))
    }, DRAW_FLIGHT_MS + 30)
  }, [playBattleCue, fanLayout])

  // カードの生成の演出を始める。返り値は全部が着くまでの時間（ms）。
  //  - 舞台の中央（少し上）に現れて一拍止まり、追加される場所へ飛ぶ。何枚もある時は横に並べ、少しずつずらす。
  //  - 手札へ行くカードは、行動後の手札での並び位置へ飛ぶ。
  const triggerCardSpawn = useCallback((items: readonly {
    card: BattleCardInstanceDto
    pile: CardSpawnPile
    handIndex?: number
    handSize?: number
  }[]) => {
    const shown = items.slice(0, CARD_SPAWN_MAX_SPRITES)
    if (shown.length === 0) return 0
    const appRect = document.querySelector('.app-stage')?.getBoundingClientRect()
    const stage = stageSize()
    const center = (element: HTMLElement | null, fallback: { x: number; y: number }) =>
      resolveBattleElementCenter(element?.getBoundingClientRect(), appRect, fallback)
    const handCenter = center(handWrapRef.current, { x: stage.width / 2, y: stage.height - 64 })
    const baseId = Date.now() + Math.random()
    const entries: CardSpawnEntry[] = shown.map((item, index) => {
      const spread = Math.min(150, 520 / shown.length)
      const fromX = stage.width / 2 + (index - (shown.length - 1) / 2) * spread
      const fromY = stage.height * 0.4
      let to = handCenter
      let rot = 0
      if (item.pile === 'hand') {
        const fanSlot = fanLayout(item.handSize ?? 1)[item.handIndex ?? 0] ?? { x: 0, y: 0, r: 0 }
        to = { x: handCenter.x + fanSlot.x, y: handCenter.y + fanSlot.y }
        rot = fanSlot.r
      } else if (item.pile === 'draw') {
        to = center(drawPileRef.current, { x: 64, y: stage.height - 64 })
      } else if (item.pile === 'discard') {
        to = center(discardPileRef.current, { x: stage.width - 64, y: stage.height - 64 })
      } else {
        to = center(exhaustPileRef.current, { x: stage.width - 64, y: stage.height - 162 })
      }
      return {
        id: baseId + index,
        card: item.card,
        pile: item.pile,
        fromX,
        fromY,
        toX: to.x,
        toY: to.y,
        rot,
        delay: index * CARD_SPAWN_STAGGER_MS,
      }
    })
    playBattleCue('cardDraw', `spawn:${shown[0].card.instanceId}`)
    setCardSpawnEntries(prev => [...prev, ...entries])
    const total = (entries.length - 1) * CARD_SPAWN_STAGGER_MS + CARD_SPAWN_MS
    const ids = new Set(entries.map(entry => entry.id))
    window.setTimeout(() => {
      setCardSpawnEntries(prev => prev.filter(entry => !ids.has(entry.id)))
    }, total + 40)
    return total
  }, [playBattleCue, fanLayout])

  // 戦闘フェーズ banner: text を 2 秒間オーバーレイ表示してから clear。
  // Map の ACT START と同じ 2s フェード仕様 (CSS keyframes 側で 10/88/100% 遷移)。
  const showBanner = useCallback(async (text: string, signal?: AbortSignal) => {
    if (signal?.aborted) return
    setPhaseBanner(text)
    await sleepUntilAborted(2000, signal)
    setPhaseBanner(null)
  }, [])

  // 戦闘終了 → /finalize 呼び出し → 親に通知。
  const handleFinalize = useCallback(async () => {
    if (resolvedRef.current) return
    resolvedRef.current = true
    // サーバーが一時的に失敗した時（5xx。保存がほかの処理とぶつかった等）は、少し待って 2 回までやり直す。
    // ここで止まると戦闘画面から先へ進めなくなるため。409 などの「やり直しても変わらない」返事はやり直さない。
    let lastError: unknown = null
    for (const waitMs of [0, 500, 1500]) {
      if (waitMs > 0) await sleep(waitMs)
      try {
        const result = await finalizeBattle(accountId)
        onBattleResolved(result)
        return
      } catch (e) {
        lastError = e
        if (!(e instanceof ApiError) || e.status < 500) break
      }
    }
    // ルームのラン: ほかの人が先に戦闘を終わらせていた（409）。結果はランの知らせ（RunChanged）から届く。
    if (roomRun && lastError instanceof ApiError && lastError.status === 409) return
    resolvedRef.current = false
    setError((lastError as Error).message)
  }, [accountId, onBattleResolved, roomRun])

  // BattleActionResponse を再生する。
  // 設計 (ユーザ要望):
  //  - Core event の HitIndex ごとに slide アニメを1回再生する。
  //    All は同じ HitIndex を全対象で共有するため、全被弾 slot を同時 flash。
  //    Single / Random の連撃は HitIndex が異なるため、実ヒット数だけ再生する。
  //  - HP 表示は damageOverlay (instanceId → 累積 damage) で progressive に
  //    減らす。playSteps 中は setState を呼ばず最後にまとめて確定するため、
  //    後続 attacker の最終 state が前 attacker の演出に染み出さない。
  //  - ActorDeath: 撃破点滅 → dyingIds から削除。HP=0 は damageOverlay に
  //    反映済 + state 未確定なので alive filter のため killedIds を別管理する。
  //  - その他 event (BattleStart / TurnStart / GainBlock / Draw / etc.):
  //    短い fallback delay。HP に影響しないので state 未確定でも見た目は同等。
  const playStepsInner = useCallback(
    async (rawResp: BattleActionResponseDto, options: PlayStepsOptions = {}) => {
      const presentationOnly = options.presentationOnly === true
      // パーティの戦闘: 操作中のキャラの内容を直下へ写してから演出する（1 人の戦闘は同じ物が返る）。
      const resp = projectResponseForControl(rawResp, controlledParticipantId)
      if (!presentationOnly) rawStateRef.current = rawResp.state
      // 戦闘開始（state === null）で登場時行動がある時は、その直前の状態を基準に演出する。
      const openingBaseline = !presentationOnly && state === null ? resp.initialState ?? null : null
      const baselineState = options.baselineState ?? state ?? openingBaseline
      // AUTO の末尾では、最後の札の確定がまだ React に描画されていないことがある。
      const liveBefore = presentationOnly ? state : (options.baselineState ?? state)
      const playbackSpeed = Math.max(0.25, options.speed ?? 1)
      const motionScale = effectiveMotionLevel === 'off'
        ? 0
        : effectiveMotionLevel === 'reduced' ? 0.48 : 1
      const abortSignal = options.signal
      // 打ち切りの合図（ルーム: ほかの人の行動の再生を、自分の操作で打ち切る）が来たら、待たずに進む。合図が無ければただの待ち。
      const pause = (ms: number) => sleepUntilAborted(ms, abortSignal)
      const isCancelled = options.isCancelled ?? (() => abortSignal?.aborted ?? false)
      const waitForPresentation = async (durationMs: number) => {
        await pause(Math.round(durationMs * motionScale / playbackSpeed))
        return !isCancelled()
      }
      // 戻りのコマと効果を並行させる。次の動作や片付けで途中のコマを切らない。
      let cardMotionEndsAt = 0
      let skillEndsAt = 0
      /**
       * カードの使用・伏策の発動のモーションを再生し、効果を出す位置（release）まで待つ。
       * 残りのコマは並行して流す。中断されたら false。シートが無い・モーション off なら何もしない。
       */
      const playCardMotion = async (casterId: string, motion: CardMotion): Promise<boolean> => {
        const sheet = actorAnimations(casterId)?.[motion]
        if (!sheet || effectiveMotionLevel === 'off') return true
        const motionDurationMs = readableMotionDuration(sheet, 1)
        const releaseMs = Math.round(motionDurationMs * SKILL_CARD_MOTION_RELEASE_RATIO[motion])
        // 省略後、同じキャラの次の動作を古いタイマーで終了させない。
        const action = { cardMotion: { casterId, motion }, playbackSpeed }
        setSlotAnim(action)
        if (!await waitForPresentation(releaseMs)) return false
        const restMs = Math.round((motionDurationMs - releaseMs) * motionScale / playbackSpeed)
        cardMotionEndsAt = performance.now() + restMs
        window.setTimeout(() => {
          setSlotAnim(current => current === action ? {} : current)
        }, restMs)
        return true
      }
      const finishActionMotion = async () => {
        const restMs = Math.max(cardMotionEndsAt, skillEndsAt) - performance.now()
        if (restMs > 0) await pause(restMs)
      }
      const clearTransientPresentation = () => {
        setSlotAnim({})
        setDamageOverlay({})
        setBlockOverlay({})
        setComboGaugeOverlay(null)
        setReenactCard(null)
        setEngraveShow(null)
        clearCombatFeedback()
        setAnimating(false)
      }
      setAnimating(true)
      // ターンが進む（か決着する）返事: ターンの解決を流している（ルームの「待機中」の表示に使う）。
      if (!presentationOnly && baselineState
        && (resp.state.turn !== baselineState.turn || resp.state.outcome !== 'Pending')) {
        setTurnResolving(true)
      }
      const steps = resp.steps
      const hasResolution = steps.some(step => step.event.kind === 'ResolutionStarted')
      // 遅れて届いた音も元の演出の中断に従う。発音完了を待たずに次へ進む。
      const withPlayback = (cue: AudioCue): AudioCue => ({
        ...cue,
        isCancelled,
        volume: (cue.volume ?? 1) * (options.remoteActor ? 0.55 : presentationOnly ? 0.72 : 1),
      })
      const playLayers = (sound: LayeredAudioCue) => {
        void playLayeredSe({
          ...sound,
          layers: sound.layers.map(layer => ({ ...layer, cue: withPlayback(layer.cue) })),
        })
      }
      // Why: 初回 (state===null) の場合、setState せずに banner を流すと
      // loading 画面 (state===null gate) が後ろに残って banner が見えない。
      // 初回は最初に resp.state を設定して battle UI を出してから演出に入る。
      // 初回 response (battle start) に DealDamage は含まれないため、
      // setState(resp.state) しても progressive HP は問題にならない。
      // 登場時行動がある時は、その直前の状態を出しておき、登場時行動の演出の後（最後）で最終状態に切り替える。
      if (!presentationOnly && state === null) {
        setState(openingBaseline ?? resp.state)
      }
      // Why: playSteps 中は setState を呼ばず、ローカル overlay を更新して
      // setDamageOverlay / setBlockOverlay でレンダーに反映させる。
      // これにより同一 turn 内で attacker A → attacker B と続く時、A の
      // 演出中に B の damage が反映 (= HP が落ちる/敵が消える) する不具合
      // を回避できる。block も同じ仕組みで progressive に減らす。
      const dmg: Record<string, number> = {}
      const blk: Record<string, number> = {}
      const liveComboGauge: Record<string, number> = {}
      const blockStateByActor: Record<string, AnimatedBlockState> = {}
      const baselineActor = (actorInstanceId: string) => baselineState
        ? [...baselineState.allies, ...baselineState.enemies]
            .find(candidate => candidate.instanceId === actorInstanceId)
        : undefined
      const actorAnimations = (actorInstanceId: string | undefined) => {
        if (!actorInstanceId) return undefined
        const actor = baselineActor(actorInstanceId)
        if (!actor) return undefined
        const participant = baselineState
          ? findParticipantForActor(baselineState, actorInstanceId)
          : null
        return toCharacterDemo(
          actor,
          { enemies: enemyCatalog, units: unitCatalog, characters: characterCatalog },
          accountId,
          participant?.characterId ?? snapshot.run.characterId,
        ).animations
      }
      const actorMotionDuration = (
        actorInstanceId: string | undefined,
        motion: CharacterMotion,
        minimumMs: number,
      ) => readableMotionDuration(actorAnimations(actorInstanceId)?.[motion], minimumMs)
      const isSkillCard = (cardId: string | null) =>
        !!cardId && (cardCatalog?.[cardId]?.cardType ?? '').toLowerCase() === 'skill'
      const nextAttackMotion = (actorInstanceId: string | undefined): AttackMotion => {
        const sheets = actorAnimations(actorInstanceId)
        if (!actorInstanceId || !sheets?.attackAlt) return 'attack'
        const count = attackMotionCountRef.current.get(actorInstanceId) ?? 0
        attackMotionCountRef.current.set(actorInstanceId, count + 1)
        const index = count % (sheets.attackThird ? 3 : 2)
        return index === 2 ? 'attackThird' : index === 1 ? 'attackAlt' : 'attack'
      }
      const currentBlockState = (actorInstanceId: string) => {
        if (Object.prototype.hasOwnProperty.call(blockStateByActor, actorInstanceId)) {
          return blockStateByActor[actorInstanceId]
        }
        const actor = baselineActor(actorInstanceId)
        const dexterity = actor?.statuses?.dexterity ?? 0
        const addCount = actor?.blockAddCount ?? 0
        const fixed = actor?.blockFixed ?? 0
        const initial: AnimatedBlockState = {
          rawSum: actor?.blockRawSum
            ?? Math.max(0, (actor?.blockBase ?? actor?.blockDisplay ?? 0) - fixed - addCount * dexterity),
          addCount,
          dexterity,
          fixed,
          phase: actor?.phase === 'calm' || actor?.phase === 'motion' ? actor.phase : null,
        }
        blockStateByActor[actorInstanceId] = initial
        return initial
      }
      const commitBlockOverlay = (actorInstanceId: string) => {
        const baseline = baselineActor(actorInstanceId)
        const baselineDisplay = baseline?.blockDisplay ?? 0
        blk[actorInstanceId] = baselineDisplay
          - displayAnimatedBlock(currentBlockState(actorInstanceId))
        // 位相の倍率を入れない値も一緒に進める（数字を位相の色で出すかの判定に使う）。
        blk[blockBaseOverlayKey(actorInstanceId)] = (baseline?.blockBase ?? baselineDisplay)
          - baseAnimatedBlock(currentBlockState(actorInstanceId))
      }
      const applyRuntimeStatusChange = (
        actorInstanceId: string,
        statusId: string | undefined,
        amount: number | undefined,
        removed: boolean | undefined,
      ) => {
        if (statusId !== 'dexterity') return
        const current = currentBlockState(actorInstanceId)
        blockStateByActor[actorInstanceId] = {
          ...current,
          dexterity: updateDisplayedDexterity(
            current.dexterity,
            statusId,
            amount,
            removed,
          ),
        }
        commitBlockOverlay(actorInstanceId)
      }
      const pileCenter = (
        element: HTMLElement | null,
        fallback: { x: number; y: number },
      ) => {
        const pileRect = element?.getBoundingClientRect()
        const appRect = document.querySelector('.app-stage')?.getBoundingClientRect()
        return resolveBattleElementCenter(pileRect, appRect, fallback)
      }
      // 敵が行うバフ・デバフ・ブロック・回復は発光を見せる間だけ長めに待つ。
      const supportEffectDelay = (casterInstanceId: string | null | undefined) =>
        casterInstanceId && baselineActor(casterInstanceId)?.side === 'Enemy'
          ? ENEMY_SUPPORT_EFFECT_MS
          : STEP_DELAY_MS
      // 効果の途中のドロー・山札再構築は、そのイベントの位置で演出する（ターン開始時の
      // ドローは従来どおり最後にまとめて演出）。手札・山札・捨札以外は行動前の表示のまま。
      const inlineDrawActorId = !presentationOnly && liveBefore
        ? findPrimaryParticipant(liveBefore)?.actorInstanceId
          ?? liveBefore.allies.find(actor => actor.definitionId === 'hero')?.instanceId
        : undefined
      // カードの生成（AddCard）: 手札に生まれたカードは、中央からの演出が着くまで手札では見せない。
      // 山札から引いたカードではないので、ドローの演出には含めない。
      const handSpawns = presentationOnly || !liveBefore
        ? new Map<number, BattleCardInstanceDto[]>()
        : planHandSpawns({
            steps,
            previousInstanceIds: new Set([
              ...liveBefore.hand, ...liveBefore.drawPile, ...liveBefore.discardPile, ...liveBefore.exhaustPile,
            ].map(card => card.instanceId)),
            handAfter: resp.state.hand,
          })
      const handSpawnIds = new Set([...handSpawns.values()].flat().map(card => card.instanceId))
      if (handSpawnIds.size > 0) setSpawnHiddenIds(handSpawnIds)
      const spawnPileUsed = new Set<string>()
      const inlineDraw = (() => {
        if (presentationOnly || !liveBefore) return null
        if (steps.some(candidate => candidate.event.kind === 'TurnStart')) return null
        if (!hasInlineDrawEvent(steps, inlineDrawActorId)) return null
        const previousHandIds = new Set(liveBefore.hand.map(card => card.instanceId))
        const drawn = resp.state.hand.filter(card =>
          !previousHandIds.has(card.instanceId) && !handSpawnIds.has(card.instanceId))
        const drawnIds = new Set(drawn.map(card => card.instanceId))
        const previousDrawIds = new Set(liveBefore.drawPile.map(card => card.instanceId))
        const afterReshuffle = drawn.filter(card => !previousDrawIds.has(card.instanceId))
        const reshuffled = hasShufflePresentationTrigger(steps, inlineDrawActorId)
          && liveBefore.discardPile.length > 0
          && afterReshuffle.length + resp.state.drawPile.length > 0
        const reshuffleCards = reshuffled ? [...resp.state.drawPile, ...afterReshuffle] : null
        const survivingHand = resp.state.hand.filter(card => !drawnIds.has(card.instanceId))
        return {
          plan: planInlineDraws({
            steps,
            actorInstanceId: inlineDrawActorId,
            newlyDrawn: drawn,
            survivingHand,
            preDrawPile: liveBefore.drawPile,
            preDiscardPile: liveBefore.discardPile,
            reshuffleCards,
          }),
          initial: {
            hand: survivingHand,
            drawPile: liveBefore.drawPile,
            discardPile: reshuffleCards ?? liveBefore.discardPile,
          } satisfies DrawPileState,
        }
      })()
      let inlineDrawStarted = false
      const commitInlinePiles = (piles: DrawPileState) => {
        const base = liveBefore
        if (!base) return
        setState({
          ...base,
          hand: piles.hand,
          drawPile: piles.drawPile,
          discardPile: piles.discardPile,
          participants: base.participants?.map(participant =>
            participant.actorInstanceId === inlineDrawActorId
              ? {
                  ...participant,
                  hand: piles.hand,
                  drawPile: piles.drawPile,
                  discardPile: piles.discardPile,
                }
              : participant),
        })
      }
      // 山札からの出発・到着を同じ中断信号に従わせ、古い手札を後から書き戻さない。
      const flyDraws = async (
        cards: readonly BattleCardInstanceDto[],
        handAt: (index: number) => readonly BattleCardInstanceDto[],
        land: (index: number) => void,
      ) => {
        await Promise.all(cards.map(async (card, index) => {
          await pause(index * 90)
          if (isCancelled()) return
          const hand = handAt(index)
          triggerDrawAnim(card, hand.length - 1, hand.length)
          await pause(DRAW_FLIGHT_MS)
          if (!isCancelled()) land(index)
        }))
      }
      const runInlineDrawAction = async (action: InlineDrawAction) => {
        if (!inlineDraw || isCancelled()) return
        if (!inlineDrawStarted) {
          inlineDrawStarted = true
          commitInlinePiles(inlineDraw.initial)
          await pause(60)
        }
        if (action.kind === 'reshuffle') {
          await pause(220)
          if (isCancelled()) return
          triggerReshuffleAnim(action.cards)
          await pause(action.cards.length * 110 + 700)
          if (!isCancelled()) commitInlinePiles(action.stateAfter)
          return
        }
        await flyDraws(action.cards, i => action.states[i].hand, i => commitInlinePiles(action.states[i]))
      }

      // ターン終了後の再生（攻撃の解決・残光・伏策・ターン終了の手札整理）では、応答の最終状態が
      // 次のターンの状態になる。途中の手札の動きは、記録に添えられた手札などで 1 つずつ見せる。
      // pileBase は「今画面に出している」手札・山札・捨札・除外（最後のドロー演出の起点にもなる）。
      // 通常のカード使用（再演など）では使ったカードがまだ手札に残った時点の記録になるので使わない。
      const pileTracking = !presentationOnly && !!liveBefore && !inlineDraw
        && steps.some(step => step.event.kind === 'EndTurn'
          || step.event.kind === 'TurnStart'
          || step.event.kind === 'HandDiscarded')
      const pileOwnerId = inlineDrawActorId
      let pileBase = liveBefore
        ? { hand: liveBefore.hand, drawPile: liveBefore.drawPile, discardPile: liveBefore.discardPile, exhaustPile: liveBefore.exhaustPile }
        : null
      let turnEndDiscardShown = false
      const commitTrackedPiles = (piles: NonNullable<typeof pileBase>) => {
        const base = liveBefore
        if (!base) return
        pileBase = piles
        // 再生中は選択待ちを出さない（確定した選択の画面が開き直さないように。次の選択は再生の最後に最終状態で出る）。
        setState({
          ...base,
          pendingCardPlay: null,
          hand: piles.hand,
          drawPile: piles.drawPile,
          discardPile: piles.discardPile,
          exhaustPile: piles.exhaustPile,
          participants: base.participants?.map(participant =>
            participant.actorInstanceId === pileOwnerId
              ? {
                  ...participant,
                  pendingCardPlay: null,
                  hand: piles.hand,
                  drawPile: piles.drawPile,
                  discardPile: piles.discardPile,
                  exhaustPile: piles.exhaustPile,
                }
              : { ...participant, pendingCardPlay: null }),
        })
      }
      const applyEventPiles = async (snapshot: BattlePileSnapshotDto) => {
        if (!pileTracking || !pileBase || snapshot.ownerInstanceId !== pileOwnerId) return
        const before = pileBase
        const beforeHandIds = new Set(before.hand.map(card => card.instanceId))
        const arrived = snapshot.hand.filter(card => !beforeHandIds.has(card.instanceId))
        const handShrank = before.hand.some(card =>
          !snapshot.hand.some(next => next.instanceId === card.instanceId))
        if (arrived.length === 0) {
          // 捨てる・除外など: 手札から消えた札は捨札・除外の方向へ消える（手札の退場演出）。
          commitTrackedPiles(snapshot)
          if (handShrank) await pause(HAND_LEAVE_READ_MS)
          return
        }
        // 引いた札: 山札から 1 枚ずつ手札へ飛ばす（効果の途中のドローと同じ見せ方）。
        const arrivedIds = new Set(arrived.map(card => card.instanceId))
        const staying = snapshot.hand.filter(card => !arrivedIds.has(card.instanceId))
        commitTrackedPiles({ ...snapshot, hand: staying })
        await pause(60)
        const handAt = (i: number) => [...staying, ...arrived.slice(0, i + 1)]
        await flyDraws(arrived, handAt, i => commitTrackedPiles({ ...snapshot, hand: handAt(i) }))
        if (!isCancelled()) commitTrackedPiles(snapshot)
      }

      // Why: 「敵のターン」 banner は 1 turn につき 1 回 (味方攻撃終了 → 初の
      // 敵 caster AttackFire の前) で出す。表示済フラグでガードする。
      // 戦闘開始時の敵の登場時行動（BattleStart と同じ応答で届く）は、「敵のターン」の帯を出さずに見せる。
      let shownEnemyTurnBanner = steps.some(step => step.event.kind === 'BattleStart')

      let i = 0
      while (i < steps.length) {
        if (isCancelled()) {
          clearTransientPresentation()
          return
        }
        const step = steps[i]
        const ev = step.event

        if (ev.classTraitNotice && ev.casterInstanceId) {
          showActionLabel(ev.casterInstanceId, ev.classTraitNotice, 1400)
        }

        // Live card-zone sounds are owned by the animation that actually moves
        // the card. Replay presentation has no live zone watcher, so its
        // journal events remain audible here.
        const deferredToLiveZoneAnimation = !presentationOnly && (
          ev.kind === 'Draw'
          || ev.kind === 'Shuffle'
          || ev.kind === 'Discard'
          || ev.kind === 'Exhaust'
        )
        if (ev.kind !== 'AttackFire' && !deferredToLiveZoneAnimation) {
          const seed = `${ev.order}:${ev.targetInstanceId ?? ev.cardId ?? ''}`
          const duckPreset = bgmDuckPresetForEvent(ev)
          if (duckPreset) duckBgm(BGM_DUCK_PRESETS[duckPreset])

          if (ev.kind === 'UseCharacterSkill' && (ev.skillCasterKind
            ? ev.skillCasterKind !== 'Hero'
            : !ev.casterInstanceId || baselineActor(ev.casterInstanceId)?.definitionId !== 'hero')) {
            if (ev.casterInstanceId && ev.skillName) showActionLabel(ev.casterInstanceId, ev.skillName, 1400)
          } else if (ev.kind === 'UseCharacterSkill') {
            const participant = baselineState?.participants?.find(candidate =>
              candidate.actorInstanceId === ev.casterInstanceId)
            const characterId = participant?.characterId ?? snapshot.run.characterId
            const kind = skillKindOf(ev)
            // 敵・呼んだ仲間・味方にした敵の技に、操作しているキャラのカットインを出さない（本人の頭上に名前だけを出す）。
            const casterActor = findCaster(ev.casterInstanceId, baselineState, step.snapshotAfter)
            const byHero = isHeroActor(casterActor)
            const characterClass = toCharacterSoundClass(
              byHero ? characterCatalog?.[characterId]?.characterClass : undefined,
            )
            const catalogSkills = byHero
              ? characterCatalog?.[characterId]?.skills
              : unitCatalog?.[casterActor?.definitionId ?? '']?.skills
            const catalogName = catalogSkills?.find(skill => skill.id === kind)?.name
            const skillName = byHero
              ? catalogName ?? (kind === 'ultimate' ? '奥義' : '戦技')
              : skillNameOf(ev, casterActor, catalogName)
            // ルームの戦闘で、ほかの人が使った分は小さな知らせだけにする（全面のカットインは自分が使った時だけ）。
            const quiet = !byHero || (roomRun && !!participant && participant.participantId !== roomSelfId)
            if (!byHero) {
              if (ev.casterInstanceId) showActionLabel(ev.casterInstanceId, skillName, 1400)
            } else if (quiet && participant) {
              const head = actorHeadPoint(ev.casterInstanceId)
              showSkillNotice({
                kind, characterId, name: skillName, seat: seatName(runForSeatsRef.current, participant.participantId),
                anchor: head && ev.casterInstanceId ? { actorId: ev.casterInstanceId, ...head } : undefined,
              })
            }
            const cutinDurationMs = quiet
              ? Math.round(SKILL_NOTICE_LEAD_MS / Math.max(0.25, playbackSpeed))
              : showCharacterSkillBurst(
                kind,
                characterId,
                characterClass,
                skillName,
                playbackSpeed,
                effectiveMotionLevel !== 'off',
              )
            playLayers(selectCharacterSkillSound(kind, characterClass, seed, {
              pan: casterActor?.side === 'Enemy' ? 0.28 : -0.28,
            }))
            // The cut-in is an inserted activation beat, not a decorative
            // overlay. Finish its equally timed entrance/exit before the
            // following skill effects begin behind it.
            await pause(cutinDurationMs)
            if (isCancelled()) {
              clearTransientPresentation()
              return
            }
            // 静→動と動→静は発動直前の位相で選ぶ。専用の戦技がないキャラは従来の動作を維持する。
            const casterId = ev.casterInstanceId ?? undefined
            const sheets = actorAnimations(casterId)
            const phase = casterId ? currentBlockState(casterId).phase : null
            const motion: SkillMotion = kind === 'tactical' && sheets?.tactical
              ? (phase === 'motion' && sheets.tacticalReturn ? 'tacticalReturn' : 'tactical')
              : 'skill'
            const skillSheet = sheets?.[motion]
            if (casterId && skillSheet && effectiveMotionLevel !== 'off'
              && (sheets?.tactical || phase !== 'calm')) {
              const skillDurationMs = readableMotionDuration(skillSheet, 1)
              const releaseMs = Math.round(skillDurationMs * SKILL_RELEASE_RATIO)
              const action = { skill: { casterId, motion }, playbackSpeed }
              setSlotAnim(action)
              if (!await waitForPresentation(releaseMs)) {
                clearTransientPresentation()
                return
              }
              const restMs = Math.round((skillDurationMs - releaseMs) * motionScale / playbackSpeed)
              if (skillSheet.atlas) skillEndsAt = performance.now() + restMs
              window.setTimeout(() => {
                setSlotAnim(current => current === action ? {} : current)
              }, restMs)
            }
          } else {
            const recipe = battleSoundRecipeForEvent(ev)
            if (recipe) {
              playLayers(selectBattleSoundRecipe(recipe, seed))
            } else {
              for (const cue of battleAudioCuesForEvent(ev)) {
                if (cue === 'turnEnd' && hasResolution) continue
                const sound = cue === 'battleStart' && isEliteBattle ? 'elite' : cue
                void playSe(withPlayback(selectSe(sound, seed)))
              }
            }
          }
        }
        if (ev.piles) {
          await applyEventPiles(ev.piles)
          if (isCancelled()) {
            clearTransientPresentation()
            return
          }
          if (ev.kind === 'HandDiscarded') {
            turnEndDiscardShown = true
            i++
            continue
          }
        }
        const inlineActions = inlineDraw?.plan.actionsByStepIndex.get(i)
        if (inlineActions) {
          for (const action of inlineActions) {
            await runInlineDrawAction(action)
            if (isCancelled()) {
              clearTransientPresentation()
              return
            }
          }
          i++
          continue
        }

        // ゲージの増減は、届いた時点で表示を動かす（演出の待ちは入れない。後の効果と同時に見える）。
        if (!presentationOnly && ev.kind === 'ComboGaugeChanged' && baselineState) {
          const gaugeActorId = ev.targetInstanceId ?? ev.casterInstanceId ?? ''
          const owner = baselineState.participants?.length
            ? findParticipantForActor(baselineState, gaugeActorId)
            : null
          if (owner || !baselineState.participants?.length) {
            const key = owner?.actorInstanceId ?? ''
            const before = liveComboGauge[key] ?? owner?.comboGauge ?? baselineState.comboGauge
            liveComboGauge[key] = clampComboGauge(before + (ev.amount ?? 0))
            setComboGaugeOverlay({ ...liveComboGauge })
          }
          // 効果でゲージを減らされた（カース「断絶」を使った時など）: 頭上に減った数を出す。
          if ((ev.amount ?? 0) < 0 && ev.note?.includes(';drained') && gaugeActorId) {
            pushCombatFeedback(gaugeActorId, 'debuff', `ゲージ${ev.amount}`)
          }
        }

        // 新しい戦闘が始まったら、レジェンダリーのカットインを「まだ見せていない」に戻す。
        if (ev.kind === 'BattleStart') legendaryShownRef.current.clear()
        // ルームの戦闘で、ほかの人が使ったレジェンダリーは、カットインを出さない（使ったカードは中央に出ている）。
        if (ev.kind === 'PlayCard'
            && !(roomRun && presentationOnly)
            && shouldShowLegendaryCutin(legendaryShownRef.current, ev.cardId, ev.cardId ? cardCatalog?.[ev.cardId]?.rarity : undefined)) {
          // レジェンダリーカードは、効果が出る前にカットインを差し込む（同じカードは戦闘中 1 回だけ）。
          const legendId = ev.cardId!
          const disp = cardDisplay(legendId, cardCatalog)
          const legendDurationMs = showLegendaryCardBurst({
            cardId: legendId,
            name: disp.name,
            cost: disp.cost,
            type: disp.type,
            rarity: disp.rarity,
            poolClass: disp.poolClass,
            description: disp.description,
            upgraded: false,
          }, playbackSpeed, effectiveMotionLevel !== 'off')
          const legendClass = toCharacterSoundClass(disp.poolClass ?? undefined)
          playLayers(selectLegendaryCardSound(legendClass, `legend:${ev.order}`))
          await pause(legendDurationMs)
          if (isCancelled()) {
            clearTransientPresentation()
            return
          }
        }
        if (ev.kind === 'PlayCard') {
          // Current responses carry the exact reset-before-Finisher value.
          // Legacy responses still receive the required first-tier sound.
          playComboTone(comboToneTier(ev.comboCountAfter) ?? 1)
          // スキルカードを使ったキャラは、防御効果があれば防御モーションで構えてからブロックを得る。
          // それ以外（強化・ドロー等）は発動モーションで力をためてから効果を出す。攻撃するスキルは攻撃モーションに任せる。
          const cardCasterId = ev.casterInstanceId ?? undefined
          // 静のキャラはカードを使っても動かない。そのカードで静が解ける時だけ動く。
          const casterStill = !!cardCasterId
            && baselineActor(cardCasterId)?.phase === 'calm'
            && !playedCardReleasesCalm(steps, i, cardCasterId)
          // 伏策を仕込むカードは、種類に関わらず発動モーション（効果は発動した時に改めて見せる）。
          const armsContingency = !!cardCasterId && playedCardArmsContingency(steps, i, cardCasterId)
          const cardMotion: CardMotion | null = !cardCasterId || casterStill
            ? null
            : armsContingency
              ? 'cast'
              : isSkillCard(ev.cardId)
                ? skillCardMotion(steps, i, cardCasterId)
                : null
          if (cardCasterId && cardMotion && !await playCardMotion(cardCasterId, cardMotion)) {
            clearTransientPresentation()
            return
          }
        }

        // 「戦闘開始」「プレイヤーのターン」 banner: BattleStart / TurnStart
        // event をそのまま trigger にする (engine が emit するタイミング)。
        if (!presentationOnly && ev.kind === 'BattleStart') {
          if (state === null && resp.state.hand.length > 0) {
            playBattleCue('cardDraw', `opening:${resp.state.hand[0].instanceId}`)
          }
          await showBanner('戦闘開始', abortSignal)
          i++
          continue
        }
        if (!presentationOnly && ev.kind === 'TurnStart') {
          await showBanner('プレイヤーのターン', abortSignal)
          i++
          continue
        }

        // 「敵のターン」 banner: 最初の敵 caster の AttackFire 直前に出す。
        // 攻撃 burst を始める前に判定し、敵側ならまず banner を流す。
        if ((ev.kind === 'GainAttack' || ev.kind === 'AttackFire'
            || ev.kind === 'EnemyCardAction')
            && !shownEnemyTurnBanner) {
          const isEnemyCaster = ev.casterInstanceId
            ? step.snapshotAfter.enemies.some(e => e.instanceId === ev.casterInstanceId)
            : false
          if (isEnemyCaster && !presentationOnly) {
            await showBanner('敵のターン', abortSignal)
            if (isCancelled()) {
              clearTransientPresentation()
              return
            }
            shownEnemyTurnBanner = true
          }
        }

        if (ev.kind === 'AttackFire') {
          const hit = readAttackAnimationHit(steps, i)
          if (!hit) {
            i++
            continue
          }
          // 攻撃音と踏み込みを同時に始めるため、両方の前で戦技・奥義の残りだけ待つ。
          const remaining = skillEndsAt - performance.now()
          if (remaining > 0) {
            await pause(remaining)
            if (isCancelled()) {
              clearTransientPresentation()
              return
            }
          }
          const casterId = hit.casterId
          const firstTargetActor = hit.targets[0]
            ? baselineActor(hit.targets[0].targetId)
            : undefined
          const attackPan = firstTargetActor
            ? panForBattleSlot(
                firstTargetActor.side === 'Ally' ? 'player' : 'enemy',
                firstTargetActor.slotIndex,
                4,
              )
            : 0
          // 防いだ音と受けの動きは「ブロックが止めた量」で決める（ブロックを消費しない時も、止めている）。
          const contactRecipe = battleContactSoundRecipe(
            hit.targets.reduce((sum, target) => sum + blockAbsorbedOf(target), 0),
            hit.targets.reduce((sum, target) => sum + target.damage, 0),
          )
          const hitSeed = `${ev.order}:${casterId ?? ''}:${hit.hitIndex ?? 0}`
          void playSe(withPlayback(selectSe('attack', hitSeed, { pan: attackPan })))

          // slide 方向は caster side で決定 (現在の state ベースで判定)。
          const side = casterId && baselineState
            ? (baselineState.allies.some(a => a.instanceId === casterId) ? 'Ally' : 'Enemy')
            : undefined

          // Why: damage > 0 の target だけ赤 flash する。block で完全相殺
          // (damage=0) の場合は flash しない (ユーザ仕様: ブロック値だけ減る)。
          const flashTargets = Array.from(new Set(
            hit.targets.filter(target => target.damage > 0).map(target => target.targetId),
          ))
          const blockedTargets = Array.from(new Set(
            hit.targets.filter(target => blockAbsorbedOf(target) > 0).map(target => target.targetId),
          ))
          const attackMotion = nextAttackMotion(casterId)
          const attackDurationMs = actorMotionDuration(
            casterId,
            attackMotion,
            ATTACK_SLIDE_MS,
          )
          const affectedTargetIds = Array.from(new Set([
            ...flashTargets,
            ...blockedTargets,
          ]))
          const hitDurationMs = affectedTargetIds.reduce(
            (longest, targetId) => Math.max(
              longest,
              actorMotionDuration(targetId, 'hurt', HIT_FLASH_MS),
            ),
            HIT_FLASH_MS,
          )
          // Outer lunge and authored attack sheet share a duration. Contact
          // stays near the lunge apex while retaining the former 180ms
          // minimum, so a longer manifest animation can never be truncated.
          const contactDurationMs = Math.min(
            Math.max(1, attackDurationMs - STEP_DELAY_MS),
            Math.max(ATTACK_CONTACT_MS, Math.round(attackDurationMs * 0.41)),
          )
          const recoveryDurationMs = Math.max(0, attackDurationMs - contactDurationMs)

          // 1論理ヒットにつき1 slide。damage/block もそのヒットの中盤で反映する。
          setSlotAnim({ attackerId: casterId, attackerSide: side, attackMotion, playbackSpeed })
          if (!await waitForPresentation(contactDurationMs)) {
            clearTransientPresentation()
            return
          }
          const hitCues = new Set<BattleAudioCue>()
          // 全体攻撃の1ヒットで同じ人が複数回かばう場合も、先の支払いを上書きしない。
          const labels = new Map<string, string>()
          for (const notice of hit.classTraits) {
            const previous = labels.get(notice.actorId)
            labels.set(notice.actorId, previous
              ? previous + '\n' + notice.text.split('\n').at(-1)
              : notice.text)
          }
          for (const [actorId, text] of labels) {
            showActionLabel(actorId, text, 1400)
            hitCues.add('trait')
          }
          for (const change of hit.stateChanges) {
            if (change.hpDelta > 0) hitCues.add('heal')
            if (change.hpDelta < 0) hitCues.add('hurt')
            if (change.gainsBlock && change.blockDelta > 0) hitCues.add('gainBlock')
            if (change.consumesBlock && change.blockDelta < 0) hitCues.add('block')
            const feedbackStatusId = resolveFeedbackStatusId(change.statusId)
            if (feedbackStatusId && !change.statusRemoved) {
              hitCues.add(statusAudioCue(feedbackStatusId, change.statusDelta ?? 0))
            }
          }
          if (contactRecipe) {
            const contact = selectBattleSoundRecipe(contactRecipe, hitSeed, { pan: attackPan })
            playLayers(contact)
            if (contactRecipe !== 'attackHit') hitCues.delete('block')
            if (contactRecipe !== 'attackBlocked') hitCues.delete('hurt')
          }
          for (const cue of hitCues) {
            void playSe(withPlayback(selectSe(cue, `${ev.order}:${cue}:${hit.hitIndex ?? 0}`)))
          }
          for (const target of hit.targets) {
            if (target.supplementalBlock) {
              blockStateByActor[target.targetId] = gainAnimatedBlock(
                currentBlockState(target.targetId), target.supplementalBlock, true,
              )
              pushCombatFeedback(target.targetId, 'block', blockGainFeedbackText(target.supplementalBlock))
            }
            if (target.blockConsumed > 0) {
              pushCombatFeedback(
                target.targetId,
                'block',
                `BLOCK -${target.blockConsumed}`,
              )
            }
            // 防いだ時の字は、エンジンの判定（blockImpact.kind）のとおりに出す。判定の無い応答は、今までどおり「完全防御」だけ。
            const guardResult = guardResultOf(target)
            if (target.damage > 0) {
              pushCombatFeedback(target.targetId, 'damage', `-${target.damage}`)
            } else if (guardResult) {
              pushCombatFeedback(target.targetId, 'guard', guardResult === 'JustGuard' ? 'ジャストガード' : '完全防御')
            }
            if (target.damage > 0) {
              dmg[target.targetId] = (dmg[target.targetId] ?? 0) + target.damage
            }
            blockStateByActor[target.targetId] = consumeAnimatedBlock(
              currentBlockState(target.targetId),
              target.blockConsumed,
            )
            commitBlockOverlay(target.targetId)
          }
          for (const change of hit.stateChanges) {
            if ((change.attackGainAmount ?? 0) > 0) {
              pushCombatFeedback(
                change.targetId,
                'attack',
                attackGainFeedbackText(
                  change.attackGainScope,
                  change.attackGainAmount ?? 0,
                ),
              )
            }
            if (change.hpDelta > 0) {
              pushCombatFeedback(change.targetId, 'heal', `+${change.hpDelta} HP`)
            } else if (change.hpDelta < 0) {
              pushCombatFeedback(change.targetId, 'damage', `${change.hpDelta}`)
            }
            if (change.gainsBlock && change.blockDelta > 0) {
              pushCombatFeedback(
                change.targetId,
                'block',
                blockGainFeedbackText(change.blockDelta),
              )
            }
            if (change.statusId) {
              const feedbackStatusId = resolveFeedbackStatusId(change.statusId)
              const statusKind = statusAudioCue(
                feedbackStatusId,
                change.statusDelta ?? 0,
              ) === 'debuff' ? 'debuff' : 'buff'
              pushCombatFeedback(
                change.targetId,
                statusKind,
                statusFeedbackText(
                  change.statusId,
                  change.statusDelta ?? 0,
                  change.statusRemoved === true,
                ),
              )
            }
            applyRuntimeStatusChange(
              change.targetId,
              resolveFeedbackStatusId(change.statusId) ?? undefined,
              change.statusDelta,
              change.statusRemoved,
            )
            if (change.hpDelta !== 0) {
              dmg[change.targetId] = (dmg[change.targetId] ?? 0) - change.hpDelta
            }
            if (change.gainsBlock) {
              blockStateByActor[change.targetId] = gainAnimatedBlock(
                currentBlockState(change.targetId),
                change.blockDelta,
              )
              commitBlockOverlay(change.targetId)
            } else if (change.consumesBlock) {
              blockStateByActor[change.targetId] = consumeAnimatedBlock(
                currentBlockState(change.targetId),
                Math.max(0, -change.blockDelta),
              )
              commitBlockOverlay(change.targetId)
            }
          }
          setDamageOverlay({ ...dmg })
          setBlockOverlay({ ...blk })
          if (flashTargets.length > 0 || blockedTargets.length > 0) {
            setSlotAnim({
              attackerId: casterId,
              attackerSide: side,
              attackMotion,
              hitIds: flashTargets,
              blockedIds: blockedTargets,
              playbackSpeed,
            })
          }
          if (!await waitForPresentation(recoveryDurationMs)) {
            clearTransientPresentation()
            return
          }
          setSlotAnim(prev => ({ ...prev, attackerId: undefined, attackerSide: undefined }))
          if (flashTargets.length > 0 || blockedTargets.length > 0) {
            if (!await waitForPresentation(Math.max(0, hitDurationMs - recoveryDurationMs))) {
              clearTransientPresentation()
              return
            }
          }
          setSlotAnim({})
          // Commit one neutral frame between consecutive hits. Without this
          // beat React can batch `{}` and the next identical attacker state,
          // leaving the same CSS animation continuously mounted so later hits
          // appear motionless.
          if (!await waitForPresentation(24)) {
            clearTransientPresentation()
            return
          }
          i = hit.nextStepIndex
          continue
        }

        // 再演・登場時行動: カードを中央にポップさせてから効果へ進む。
        if (ev.kind === 'ReenactCardEffects' || ev.kind === 'OpeningAction') {
          if (ev.card) {
            const reenactId = [
              ev.order,
              ev.card.cardInstanceId,
              ev.note ?? '',
            ].join(':')
            // 使った本人が敵（サモンカードで呼んだ敵も）なら、その絵でカードを出す。
            const casterArtOwner = ev.casterInstanceId
              ? cardArtOwnerOf(baselineActor(ev.casterInstanceId), { enemies: enemyCatalog, units: unitCatalog })
              : null
            // 残光による再実行は、残光だと分かる演出（残像・光の斬撃・「残光」の札）を重ね、少し長く見せる。
            const afterimageCount = ev.kind === 'ReenactCardEffects' ? afterimageCountFromNote(ev.note) : null
            setReenactCard({
              id: reenactId,
              demo: toReplayCardDemo(ev.card, cardCatalog),
              stage: 'appearing',
              movement: 'popup',
              artOwner: casterArtOwner,
              ...(afterimageCount !== null ? { afterimage: { count: afterimageCount } } : {}),
            })
            if (!await waitForPresentation(16)) {
              clearTransientPresentation()
              return
            }
            setReenactCard(current => current?.id === reenactId
              ? { ...current, stage: 'holding' }
              : current)
            if (!await waitForPresentation(REENACT_APPEAR_MS + REENACT_HOLD_MS
              + (afterimageCount !== null ? AFTERIMAGE_EXTRA_HOLD_MS : 0))) {
              clearTransientPresentation()
              return
            }
            setReenactCard(current => current?.id === reenactId
              ? { ...current, stage: 'leaving' }
              : current)
            if (!await waitForPresentation(REENACT_LEAVE_MS)) {
              clearTransientPresentation()
              return
            }
            setReenactCard(current => current?.id === reenactId ? null : current)
          } else if (!await waitForPresentation(STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if (ev.kind === 'ContingencyTriggered') {
          if (ev.card) {
            const reenactId = `contingency:${ev.card.cardInstanceId}`
            const exhaustCenter = pileCenter(
              exhaustPileRef.current,
              { x: 1216, y: 558 },
            )
            setReenactCard({
              id: reenactId,
              demo: toReplayCardDemo(ev.card, cardCatalog),
              stage: 'appearing',
              movement: /\[K:exhaust\]/.test(ev.card.description ?? '')
                ? 'contingency-exhaust'
                : 'contingency-discard',
              fromX: exhaustCenter.x,
              fromY: exhaustCenter.y,
              contingencyTrigger: CONTINGENCY_TIMING_LABEL[ev.note ?? ''] ?? '',
              contingencyEffect: contingencyEffectText(ev.card.description),
            })
            if (!await waitForPresentation(16)) {
              clearTransientPresentation()
              return
            }
            setReenactCard(current => current?.id === reenactId
              ? { ...current, stage: 'holding' }
              : current)
            if (!await waitForPresentation(
              REENACT_APPEAR_MS + REENACT_HOLD_MS + CONTINGENCY_TRIGGER_EXTRA_MS)) {
              clearTransientPresentation()
              return
            }
            // 仕込んだキャラが、発動した効果に合わせて動く（攻撃が当たる場合は攻撃の演出に任せる）。
            const triggerCasterId = ev.casterInstanceId
            const triggerCasterStill = !!triggerCasterId
              && baselineActor(triggerCasterId)?.phase === 'calm'
            const triggerMotion = triggerCasterId && !triggerCasterStill
              ? contingencyEffectMotion(steps, i, triggerCasterId)
              : null
            if (triggerCasterId && triggerMotion
                && !await playCardMotion(triggerCasterId, triggerMotion)) {
              clearTransientPresentation()
              return
            }
          } else if (!await waitForPresentation(STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if (ev.kind === 'ContingencyResolved') {
          if (ev.card) {
            const reenactId = `contingency:${ev.card.cardInstanceId}`
            const destination = ev.note === 'exhaust'
              ? 'exhaust'
              : ev.note === 'draw'
                ? 'draw'
                : ev.note === 'hand'
                  ? 'hand'
                  : ev.note === 'discard'
                    ? 'discard'
                    : 'none'
            const exhaustCenter = pileCenter(
              exhaustPileRef.current,
              { x: 1216, y: 558 },
            )
            const destinationCenter = destination === 'exhaust'
              ? exhaustCenter
              : destination === 'draw'
                ? pileCenter(drawPileRef.current, { x: 64, y: 656 })
                : destination === 'hand'
                  ? pileCenter(handWrapRef.current, { x: 640, y: 656 })
                  : destination === 'discard'
                    ? pileCenter(discardPileRef.current, { x: 1216, y: 656 })
                    : { x: stageSize().width / 2, y: stageSize().height / 2 }
            const movement: ReenactCardState['movement'] = destination === 'exhaust'
              ? 'contingency-exhaust'
              : destination === 'draw'
                ? 'contingency-draw'
                : destination === 'hand'
                  ? 'contingency-hand'
                  : destination === 'discard'
                    ? 'contingency-discard'
                    : 'contingency-none'
            setReenactCard(current => current?.id === reenactId
              ? {
                  ...current,
                  stage: 'holding',
                  movement,
                  toX: destinationCenter.x,
                  toY: destinationCenter.y,
                }
              : {
                  id: reenactId,
                  demo: toReplayCardDemo(ev.card!, cardCatalog),
                  stage: 'holding',
                  movement,
                  fromX: exhaustCenter.x,
                  fromY: exhaustCenter.y,
                  toX: destinationCenter.x,
                  toY: destinationCenter.y,
                })
            if (!await waitForPresentation(16)) {
              clearTransientPresentation()
              return
            }
            setReenactCard(current => current?.id === reenactId
              ? { ...current, stage: 'leaving' }
              : current)
            if (!await waitForPresentation(REENACT_LEAVE_MS)) {
              clearTransientPresentation()
              return
            }
            setReenactCard(current => current?.id === reenactId ? null : current)
          } else if (!await waitForPresentation(STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        // State snapshots in the current action DTO are action-final, so show
        // actor resources from the event deltas until that final state commits.
        // Attack-associated deltas are handled as part of the logical hit above.
        // 毒のダメージ（ターン開始時の PoisonTick）: 緑の数字と、体が緑に染まる光。HP の減りも反映する。
        if (ev.kind === 'PoisonTick' && ev.targetInstanceId) {
          const hpLoss = Math.max(0, ev.actualHpLoss ?? ev.amount ?? 0)
          if (hpLoss > 0) {
            pushCombatFeedback(ev.targetInstanceId, 'poison', `-${hpLoss}`)
            showSlotAura(ev.targetInstanceId, 'poison')
          }
          dmg[ev.targetInstanceId] = (dmg[ev.targetInstanceId] ?? 0) + hpLoss
          setDamageOverlay({ ...dmg })
          if (!await waitForPresentation(POISON_TICK_READ_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if (ev.kind === 'DealDamage' && ev.targetInstanceId) {
          const hpLoss = Math.max(0, ev.actualHpLoss ?? ev.amount ?? 0)
          // 反射もブロックで防げる（2026-12-29〜）。表示から引くのは実際に消費した分。
          const blocked = Math.max(0, ev.blockImpact?.consumed ?? ev.blockedAmount ?? 0)
          if (blocked > 0) {
            pushCombatFeedback(ev.targetInstanceId, 'block', `BLOCK -${blocked}`)
          }
          if (hpLoss > 0 && ev.damageType === 'Poison') {
            pushCombatFeedback(ev.targetInstanceId, 'poison', `-${hpLoss}`)
            showSlotAura(ev.targetInstanceId, 'poison')
          } else if (hpLoss > 0 && ev.note === 'burn') {
            // 火傷のダメージ（ターン開始時）: 橙の数字と、体が橙に染まる光（毒と同じ見せ方）。
            pushCombatFeedback(ev.targetInstanceId, 'burn', `-${hpLoss}`)
            showSlotAura(ev.targetInstanceId, 'burn')
          } else if (hpLoss > 0) {
            pushCombatFeedback(ev.targetInstanceId, 'damage', `-${hpLoss}`)
          } else if (blocked > 0 && ev.damageType === 'Attack') {
            pushCombatFeedback(ev.targetInstanceId, 'guard', '完全防御')
          }
          dmg[ev.targetInstanceId] = (dmg[ev.targetInstanceId] ?? 0) + hpLoss
          if (ev.damageType === 'Attack' || ev.damageType === 'Reflected') {
            blockStateByActor[ev.targetInstanceId] = consumeAnimatedBlock(
              currentBlockState(ev.targetInstanceId),
              blocked,
            )
            commitBlockOverlay(ev.targetInstanceId)
          }
          setDamageOverlay({ ...dmg })
          setBlockOverlay({ ...blk })
          // 火傷は毒と同じく、数字と光を読める間を取る。
          if (!await waitForPresentation(ev.note === 'burn' && hpLoss > 0 ? POISON_TICK_READ_MS : STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        // 敵が予約したカードの実行開始: カード名を頭上に札で見せ、読める間を取る。
        if (ev.kind === 'EnemyCardAction' && ev.casterInstanceId) {
          // カタログの取得前（戦闘開始時の登場時行動など）でも ID ではなく名前を出す。
          const cardName = ev.cardId ? await resolveCardName(ev.cardId) : '行動'
          const readMs = Math.round(ENEMY_CARD_ACTION_READ_MS * motionScale / playbackSpeed)
          showActionLabel(ev.casterInstanceId, cardName, Math.max(readMs + 900, 1200))
          if (!await waitForPresentation(ENEMY_CARD_ACTION_READ_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        // 攪乱で行動が失敗した: 頭上に「失敗！」を出して、読める間を取る。
        if (ev.kind === 'ActionFailed' && ev.casterInstanceId) {
          pushCombatFeedback(ev.casterInstanceId, 'fail', '失敗！')
          if (!await waitForPresentation(ACTION_FAILED_READ_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        // 代償を払った・現在コンボを 0 に戻された（カース「断絶」）: 頭上に短い文字を出す。演出は待たない。
        if (ev.kind === 'SacrificePaid' && ev.casterInstanceId) {
          pushCombatFeedback(ev.casterInstanceId, 'debuff', '代償')
          i++
          continue
        }
        // カードの生成: 画面中央に生まれて、追加される場所へ飛ぶ。
        if (ev.kind === 'AddCard') {
          const parsed = parseAddCardNote(ev.note)
          const amount = ev.amount ?? 0
          // 見せるのは、表示中の手札・山に入る分（自分の行動と、敵が押し付けてくる分）。
          const ours = options.remoteActor
            ? !!parsed && shownPilesGainedCard(parsed.cardId, baselineState, resp.state)
            : presentationOnly
            || ev.casterInstanceId === inlineDrawActorId
            || (!!ev.casterInstanceId && baselineActor(ev.casterInstanceId)?.side === 'Enemy')
          if (parsed && amount > 0 && ours) {
            const handCards = handSpawns.get(i) ?? []
            const finalHand = resp.state.hand
            const items: Parameters<typeof triggerCardSpawn>[0][number][] = handCards.map(card => ({
              card,
              pile: 'hand' as const,
              handIndex: Math.max(0, finalHand.findIndex(c => c.instanceId === card.instanceId)),
              handSize: finalHand.length,
            }))
            // 手札以外（と、手札がいっぱいで捨札へ流れた分）は、その山へ飛ばす。
            const restPile = parsed.pile === 'hand' ? 'discard' : parsed.pile
            const restSource = restPile === 'draw' ? resp.state.drawPile
              : restPile === 'discard' ? resp.state.discardPile
              : resp.state.exhaustPile
            for (let k = items.length; k < amount; k++) {
              const real = restSource.find(card => card.cardDefinitionId === parsed.cardId
                && !spawnPileUsed.has(card.instanceId)
                && !(liveBefore && [liveBefore.drawPile, liveBefore.discardPile, liveBefore.exhaustPile, liveBefore.hand]
                  .some(list => list.some(old => old.instanceId === card.instanceId))))
              if (real) spawnPileUsed.add(real.instanceId)
              items.push({
                card: real ?? {
                  instanceId: `spawn-${i}-${k}`,
                  cardDefinitionId: parsed.cardId,
                  isUpgraded: false,
                  originalCost: null,
                  currentCost: null,
                  costOverride: null,
                  adjustedDescription: null,
                  adjustedUpgradedDescription: null,
                },
                pile: restPile,
              })
            }
            const spawnMs = triggerCardSpawn(items)
            if (!await waitForPresentation(spawnMs)) {
              clearTransientPresentation()
              return
            }
            if (handCards.length > 0) {
              setSpawnHiddenIds(prev => {
                const next = new Set(prev)
                for (const card of handCards) next.delete(card.instanceId)
                return next
              })
            }
          } else if (!await waitForPresentation(STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }
        if (ev.kind === 'ComboReset' && ev.casterInstanceId) {
          pushCombatFeedback(ev.casterInstanceId, 'debuff', '断絶')
          // 紫と黒の呪いが体にまとわり付く。
          showSlotAura(ev.casterInstanceId, 'curse')
          i++
          continue
        }

        // 位相が変わった瞬間は一時的な光を出す（続く間のオーラは state の phase で描く）。
        // カードに能力（双究・刻印など）が付いた: 連続する付与をまとめて手札のカードを白く光らせ、
        // 光が最大（文字が読めない）の間に付与後の見た目（説明文）へ差し替える。
        if (ev.kind === 'CardAugmented') {
          const augmentedIds: string[] = []
          let j = i
          while (j < steps.length && steps[j].event.kind === 'CardAugmented') {
            const id = steps[j].event.targetInstanceId
            if (id && !augmentedIds.includes(id)) augmentedIds.push(id)
            j++
          }
          const inHand = augmentedIds.filter(id => handCardRefs.current.has(id))
          if (inHand.length > 0 && !presentationOnly) {
            const updated = new Map(resp.state.hand
              .filter(card => inHand.includes(card.instanceId))
              .map(card => [card.instanceId, card] as const))
            // 画面の手札は参加者 DTO（participants[].hand）から描くので、そちらも同じ時点で差し替える
            //（root の hand だけだと、ターン終了時の付与が次のターンの最終状態まで文字に出ない）。
            // 付与後の写しは最終状態の手札・参加者の手札から探す。
            for (const participant of resp.state.participants ?? []) {
              for (const card of participant.hand) {
                if (inHand.includes(card.instanceId)) updated.set(card.instanceId, card)
              }
            }
            const withAugments = (cards: BattleCardInstanceDto[]) =>
              cards.map(card => updated.get(card.instanceId) ?? card)
            const applyAugments = () => setState(current => current
              ? {
                  ...current,
                  hand: withAugments(current.hand),
                  participants: current.participants?.map(participant => ({
                    ...participant,
                    hand: withAugments(participant.hand),
                  })),
                }
              : current)
            if (effectiveMotionLevel === 'off') {
              applyAugments()
            } else {
              // 白く飛ぶほど光らせ、光が最大（文字が読めない）の間に見た目を差し替える。光が引くと新しい文字が見える。
              const glowMs = Math.max(1, Math.round(CARD_AUGMENT_GLOW_MS * motionScale / playbackSpeed))
              setAugmentingCardIds(new Set(inHand))
              // 描き直しの都合で光の始まりを取りこぼさないよう、カード要素の光を直接やり直す
              //（クラスを外して再計算させてから付け直すと、アニメーションが最初から再生される）。
              // 再生速度に合わせて CSS の長さも変える（差し替えの時点と光の最大をそろえる）。
              for (const id of inHand) {
                const el = handCardRefs.current.get(id)
                if (!el) continue
                el.classList.remove('is-augmenting')
                el.style.animationDuration = `${glowMs}ms`
                void el.offsetWidth
                el.classList.add('is-augmenting')
              }
              try {
                const reachedSwap = await waitForPresentation(CARD_AUGMENT_GLOW_MS * CARD_AUGMENT_SWAP_RATIO)
                applyAugments()
                if (!reachedSwap || !await waitForPresentation(CARD_AUGMENT_GLOW_MS * (1 - CARD_AUGMENT_SWAP_RATIO))) {
                  clearTransientPresentation()
                  return
                }
              } finally {
                // AUTO の省略時も、次の手札へ移る前に光と再生時間を片付ける。
                setAugmentingCardIds(new Set())
                for (const id of inHand) handCardRefs.current.get(id)?.style.removeProperty('animation-duration')
              }
            }
          }
          // 山札・捨札・除外のカードへの刻印: その山から中央へ出して、光らせて刻印し、元の山へ戻す。
          const shownPiles = pileBase
          if (shownPiles && !presentationOnly && effectiveMotionLevel !== 'off') {
            const finalCards = new Map<string, BattleCardInstanceDto>()
            const collect = (cards: BattleCardInstanceDto[] | undefined) => {
              for (const card of cards ?? []) finalCards.set(card.instanceId, card)
            }
            collect(resp.state.hand)
            collect(resp.state.drawPile)
            collect(resp.state.discardPile)
            collect(resp.state.exhaustPile)
            for (const participant of resp.state.participants ?? []) {
              collect(participant.hand)
              collect(participant.drawPile)
              collect(participant.discardPile)
              collect(participant.exhaustPile)
            }
            const pileOrder = [
              ['discard', shownPiles.discardPile],
              ['draw', shownPiles.drawPile],
              ['exhaust', shownPiles.exhaustPile],
            ] as const
            for (const [pile, cards] of pileOrder) {
              const targets = cards.filter(card =>
                augmentedIds.includes(card.instanceId) && !handCardRefs.current.has(card.instanceId))
              if (targets.length === 0) continue
              const demo = (card: BattleCardInstanceDto) => toHandCardDemo(card, cardCatalog, 99)
              const showId = `engrave:${pile}:${steps[i].event.order}`
              const origin = pile === 'draw'
                ? pileCenter(drawPileRef.current, { x: 64, y: 656 })
                : pile === 'exhaust'
                  ? pileCenter(exhaustPileRef.current, { x: 1216, y: 558 })
                  : pileCenter(discardPileRef.current, { x: 1216, y: 656 })
              const glowMs = Math.max(1, Math.round(CARD_AUGMENT_GLOW_MS * motionScale / playbackSpeed))
              setEngraveShow({
                id: showId,
                pile,
                cards: targets.map(card => ({
                  key: card.instanceId,
                  before: demo(card),
                  after: demo(finalCards.get(card.instanceId) ?? card),
                })),
                stage: 'appearing',
                glowMs: null,
                swapped: false,
                fromX: origin.x,
                fromY: origin.y,
              })
              const update = (patch: Partial<EngraveShowState>) =>
                setEngraveShow(current => current?.id === showId ? { ...current, ...patch } : current)
              // 山から中央へ → 光って刻印（光が最大の間に差し替え）→ 少し読ませる → 元の山へ。
              if (!await waitForPresentation(16)) { clearTransientPresentation(); return }
              update({ stage: 'holding' })
              if (!await waitForPresentation(ENGRAVE_SHOW_ARRIVE_MS)) { clearTransientPresentation(); return }
              update({ glowMs })
              if (!await waitForPresentation(CARD_AUGMENT_GLOW_MS * CARD_AUGMENT_SWAP_RATIO)) {
                clearTransientPresentation()
                return
              }
              update({ swapped: true })
              if (!await waitForPresentation(CARD_AUGMENT_GLOW_MS * (1 - CARD_AUGMENT_SWAP_RATIO))) {
                clearTransientPresentation()
                return
              }
              update({ glowMs: null })
              if (!await waitForPresentation(ENGRAVE_SHOW_READ_MS)) { clearTransientPresentation(); return }
              update({ stage: 'leaving' })
              if (!await waitForPresentation(ENGRAVE_SHOW_LEAVE_MS)) { clearTransientPresentation(); return }
              setEngraveShow(current => current?.id === showId ? null : current)
            }
          }
          i = j
          continue
        }

        if (ev.kind === 'PhaseChanged' && ev.targetInstanceId) {
          showSlotAura(ev.targetInstanceId, 'buff')
          // 位相が変わると、ブロックの倍率も変わる（note は "calm->none:used" の形）。
          const nextPhase = (ev.note ?? '').split('->')[1]?.split(':')[0]
          blockStateByActor[ev.targetInstanceId] = {
            ...currentBlockState(ev.targetInstanceId),
            phase: nextPhase === 'calm' || nextPhase === 'motion' ? nextPhase : null,
          }
          commitBlockOverlay(ev.targetInstanceId)
          setBlockOverlay({ ...blk })
          i++
          continue
        }

        if (ev.kind === 'Heal' && ev.targetInstanceId) {
          const amount = Math.max(0, ev.amount ?? 0)
          if (amount > 0) {
            pushCombatFeedback(ev.targetInstanceId, 'heal', `+${amount} HP`)
            showSlotAura(ev.targetInstanceId, 'heal')
          }
          dmg[ev.targetInstanceId] = (dmg[ev.targetInstanceId] ?? 0) - amount
          setDamageOverlay({ ...dmg })
          if (!await waitForPresentation(supportEffectDelay(ev.casterInstanceId))) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if (ev.kind === 'BlockSpent' && ev.targetInstanceId) {
          blockStateByActor[ev.targetInstanceId] = consumeAnimatedBlock(
            currentBlockState(ev.targetInstanceId), ev.amount ?? 0,
          )
          commitBlockOverlay(ev.targetInstanceId)
          setBlockOverlay({ ...blk })
          i++
          continue
        }

        if (ev.kind === 'GainBlock' && ev.targetInstanceId) {
          if ((ev.amount ?? 0) > 0) {
            pushCombatFeedback(
              ev.targetInstanceId,
              'block',
              blockGainFeedbackText(ev.amount ?? 0),
            )
            showSlotAura(ev.targetInstanceId, 'block')
          }
          blockStateByActor[ev.targetInstanceId] = gainAnimatedBlock(
            currentBlockState(ev.targetInstanceId),
            ev.amount ?? 0,
          )
          commitBlockOverlay(ev.targetInstanceId)
          setBlockOverlay({ ...blk })
          if (!await waitForPresentation(supportEffectDelay(ev.casterInstanceId))) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if (ev.kind === 'GainAttack') {
          const actorInstanceId = ev.casterInstanceId ?? ev.targetInstanceId
          const amount = ev.amount ?? 0
          if (actorInstanceId && amount > 0) {
            pushCombatFeedback(
              actorInstanceId,
              'attack',
              attackGainFeedbackText(ev.note, amount),
            )
          }
          if (!await waitForPresentation(STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if ((ev.kind === 'ApplyStatus' || ev.kind === 'RemoveStatus')
            && ev.targetInstanceId) {
          if (ev.note) {
            const feedbackStatusId = resolveFeedbackStatusId(ev.note)
            const feedbackKind = ev.kind === 'RemoveStatus'
              ? 'buff'
              : statusAudioCue(feedbackStatusId, ev.amount) === 'debuff' ? 'debuff' : 'buff'
            pushCombatFeedback(
              ev.targetInstanceId,
              feedbackKind,
              statusFeedbackText(ev.note, ev.amount ?? 0, ev.kind === 'RemoveStatus'),
            )
            if (ev.kind === 'ApplyStatus') showSlotAura(ev.targetInstanceId, feedbackKind)
          }
          applyRuntimeStatusChange(
            ev.targetInstanceId,
            resolveFeedbackStatusId(ev.note) ?? undefined,
            ev.kind === 'ApplyStatus' ? (ev.amount ?? 0) : undefined,
            ev.kind === 'RemoveStatus',
          )
          setBlockOverlay({ ...blk })
          if (!await waitForPresentation(ev.kind === 'ApplyStatus'
            ? supportEffectDelay(ev.casterInstanceId)
            : STEP_DELAY_MS)) {
            clearTransientPresentation()
            return
          }
          i++
          continue
        }

        if (ev.kind === 'ActorDeath') {
          // Why: ユーザ要望で死亡アニメーションは廃止 (HP=0 で消えるのが
          // 優先される現状のレンダーに対し、後追い演出だと一瞬復活したように
          // 見える)。event は consume するだけで delay も入れない。
          // down シートを持つキャラの倒れる演出は、表示側（HP 0 で down を再生して残す）と
          // 敗北時の待ち（playSteps の最後）で扱う。攻撃のヒット処理がこの event を
          // 先に読み飛ばすことがあるため、ここでは待たない。
          i++
          continue
        }

        // その他 (BattleStart / TurnStart / GainBlock / Draw / etc.)
        // HP 以外のフィールドは playSteps 終了時に state 確定で反映するため、
        // ここでは見た目を変えずに短い delay のみ取る。
        if (!await waitForPresentation(STEP_DELAY_MS)) {
          clearTransientPresentation()
          return
        }
        i++
      }

      // Why: 山札補充 + 複数枚ドローを 1 枚ずつ進行させる。
      //  - reshuffle あり: pre-reshuffle 部分ドロー (1枚ずつ flight) → reshuffle anim →
      //    post-reshuffle 残りドロー (1枚ずつ flight) の 3 段。
      //  - reshuffle なしで複数枚ドロー: 1 枚ずつ flight。
      //  各ドローは triggerDrawAnim で山札アイコン → 予定 fan 位置へカード sprite を
      //  飛ばし、flight 完了で setState して実 hand に追加する。
      //  staging 中は resp.state を baseline にするので HP/energy/status は
      //  最終値で表示される。damageOverlay 等の累積を二重適用しないよう、
      //  staging 開始前にオーバレイをクリアする。
      if (inlineDraw) {
        for (const action of inlineDraw.plan.trailing) await runInlineDrawAction(action)
      }
      if (!presentationOnly && liveBefore && !inlineDraw) {
        const drawActorId = findPrimaryParticipant(liveBefore)?.actorInstanceId
          ?? liveBefore.allies.find(actor => actor.definitionId === 'hero')?.instanceId
        const hasDrawTrigger = hasDrawPresentationTrigger(steps, drawActorId)
        const hasShuffleTrigger = hasShufflePresentationTrigger(steps, drawActorId)
        // ターンをまたぐ時、前ターンの手札は「待機」等で残る札以外は捨札へ行く。
        //  捨札→山札の再構築で同じ札を引き直すことがあるので、残らない札は
        //  「引いたカード」として扱い、着地するまで手札に出さない。
        //  （retainsAtTurnEnd を持たない古いサーバーでは従来どおり）
        const crossesTurnBoundary = steps.some(step => step.event.kind === 'TurnStart')
        // 途中の手札の動き（残光のドロー・ターン終了の手札整理など）を見せた後は、その時点の手札・山札・捨札が起点。
        const basePiles = pileBase ?? liveBefore
        const oldHandIds = new Set(basePiles.hand
          .filter(card => turnEndDiscardShown || !crossesTurnBoundary || card.retainsAtTurnEnd !== false)
          .map(c => c.instanceId))
        // 生成されたカードは中央からの演出で手札に着いているので、山札から引いた扱いにしない。
        for (const spawnedId of handSpawnIds) oldHandIds.add(spawnedId)
        const newlyDrawn = resp.state.hand.filter(c => !oldHandIds.has(c.instanceId))
        const preDrawIds = new Set(basePiles.drawPile.map(c => c.instanceId))
        const postReshuffleDrawn = newlyDrawn.filter(c => !preDrawIds.has(c.instanceId))
        const preReshuffleDrawn = newlyDrawn.filter(c => preDrawIds.has(c.instanceId))
        // reshuffle が起きた = pre.discard が消えて draw に補充された
        const reshuffleHappened = hasShuffleTrigger
          &&
          basePiles.discardPile.length > 0
          && resp.state.discardPile.length < basePiles.discardPile.length
          && postReshuffleDrawn.length + resp.state.drawPile.length > 0

        const shouldStage = reshuffleHappened || (hasDrawTrigger && newlyDrawn.length >= 1)
        if (shouldStage) {
          // Why: HP overlay 等は events ループで累積済み。staging 用 setState は
          //  resp.state ベースなので、ここでクリアして二重適用を避ける。
          await finishActionMotion()
          setSlotAnim({})
          setDamageOverlay({})
          setBlockOverlay({})
          setComboGaugeOverlay(null)

          // 既存手札 (resp.state.hand から newlyDrawn を除外) = 残存 hand。
          // EndTurn では空、カードプレイ + draw 効果では残った手札。
          const newlyDrawnIds = new Set(newlyDrawn.map(c => c.instanceId))
          const survivingHand = resp.state.hand.filter(c => !newlyDrawnIds.has(c.instanceId))

          // Why: 「ドロー開始前の手札」を先に commit して、前ターンの手札が
          //  ドローと混ざって表示されるのを防ぐ (ユーザ要望: 手札全捨てが
          //  完了してからドロー開始)。EndTurn では survivingHand=[] になる。
          const reshuffleCards = reshuffleHappened
            ? [...resp.state.drawPile, ...postReshuffleDrawn]
            : null
          // Why: 画面の手札・山札・捨札は参加者 DTO（participants[].hand 等）から
          //  表示される。root だけ途中状態にすると最終手札が最初から見えてしまうため、
          //  ドローする参加者の資源も同じ途中状態にそろえる。
          const stagePiles = (piles: {
            hand: BattleCardInstanceDto[]
            drawPile: BattleCardInstanceDto[]
            discardPile?: BattleCardInstanceDto[]
          }): BattleStateDto => {
            const discardPile = piles.discardPile ?? resp.state.discardPile
            return {
              ...resp.state,
              hand: piles.hand,
              drawPile: piles.drawPile,
              discardPile,
              participants: resp.state.participants?.map(participant =>
                participant.actorInstanceId === drawActorId
                  ? { ...participant, hand: piles.hand, drawPile: piles.drawPile, discardPile }
                  : participant),
            }
          }
          setState(stagePiles({
            hand: survivingHand,
            drawPile: basePiles.drawPile,
            discardPile: reshuffleCards ?? resp.state.discardPile,
          }))
          await pause(80)

          // 飛行は重ね、各札の到着時に対応する手札と山札を表示する。
          const runStaggered = (
            cards: BattleCardInstanceDto[],
            handAfters: BattleCardInstanceDto[][],
            drawPileAfters: BattleCardInstanceDto[][],
            discardPileAfter: BattleCardInstanceDto[] | null,
          ) => flyDraws(cards, i => handAfters[i], i => {
            setState(stagePiles({
              hand: handAfters[i],
              drawPile: drawPileAfters[i],
              ...(discardPileAfter !== null ? { discardPile: discardPileAfter } : {}),
            }))
          })

          if (reshuffleHappened && reshuffleCards) {
            // Phase 1: pre-reshuffle 分を parallel stagger で flight + commit。
            //  discardPile は reshuffleCards (リシャッフル対象一式) 固定。
            const phase1HandAfters = preReshuffleDrawn.map((_, i) =>
              [...survivingHand, ...preReshuffleDrawn.slice(0, i + 1)])
            const phase1DrawAfters = preReshuffleDrawn.map((_, i) =>
              basePiles.drawPile.slice(i + 1))
            await runStaggered(preReshuffleDrawn, phase1HandAfters, phase1DrawAfters, reshuffleCards)

            // Phase 2: reshuffle 演出 (sprite が 1 枚ずつ弧で飛ぶ)
            await pause(220)
            if (isCancelled()) {
              clearTransientPresentation()
              return
            }
            triggerReshuffleAnim(reshuffleCards)
            const reshuffleMs = reshuffleCards.length * 110 + 700
            await pause(reshuffleMs)

            // Phase 3: post-reshuffle 分を parallel stagger で flight + commit。
            const phase3HandAfters = postReshuffleDrawn.map((_, i) =>
              [...survivingHand, ...preReshuffleDrawn, ...postReshuffleDrawn.slice(0, i + 1)])
            const phase3DrawAfters = postReshuffleDrawn.map((_, i) =>
              reshuffleCards.slice(0, reshuffleCards.length - (i + 1)))
            await runStaggered(postReshuffleDrawn, phase3HandAfters, phase3DrawAfters, null)
          } else {
            // reshuffle なし: parallel stagger で flight + commit。
            const handAfters = newlyDrawn.map((_, i) =>
              [...survivingHand, ...newlyDrawn.slice(0, i + 1)])
            const drawAfters = newlyDrawn.map((_, i) => basePiles.drawPile.slice(i + 1))
            await runStaggered(newlyDrawn, handAfters, drawAfters, null)
          }
        }
      }

      // 全 event 処理完了 → 最終 state に確定 + overlay クリア
      await finishActionMotion()
      setSlotAnim({})
      setDamageOverlay({})
      setBlockOverlay({})
      setComboGaugeOverlay(null)
      const pendingContingency = presentationOnly
        ? null
        : findPendingContingencyCard(resp.state, cardCatalog)
      if (pendingContingency) {
        const pendingId = `contingency:${pendingContingency.card.instanceId}`
        const exhaustCenter = pileCenter(
          exhaustPileRef.current,
          { x: 1216, y: 558 },
        )
        setReenactCard(current => current?.id === pendingId
          ? { ...current, stage: 'holding' }
          : {
              id: pendingId,
              demo: {
                ...toHandCardDemo(
                  pendingContingency.card,
                  cardCatalog,
                  resp.state.energy,
                ),
                instanceId: pendingContingency.card.instanceId,
              },
              stage: 'holding',
              movement: pendingContingency.destination === 'exhaust'
                ? 'contingency-exhaust'
                : 'contingency-discard',
              fromX: exhaustCenter.x,
              fromY: exhaustCenter.y,
            })
      } else {
        setReenactCard(null)
      }
      if (isCancelled()) {
        setAnimating(false)
        return
      }
      if (!presentationOnly) setState(resp.state)

      // 決着したら、倒れた側（撃破の点滅・倒れる姿勢）を見せてから先へ進む（ユーザ要望: 約 1 秒）。
      //  敗北時に倒れる姿勢（down シート）を持つキャラは、倒れ切ってから少し止めるまで待つ。
      if (!presentationOnly
        && (resp.state.outcome === 'Victory' || resp.state.outcome === 'Defeat')) {
        const downDurations = resp.state.outcome === 'Defeat'
          ? resp.state.allies
              .filter(ally => ally.currentHp <= 0)
              .map(ally => actorAnimations(ally.instanceId)?.down)
              .filter((sheet): sheet is SpriteSheetDemo => !!sheet)
              .map(sheet => readableMotionDuration(sheet, 1) + DOWN_HOLD_MS)
          : []
        await waitForPresentation(Math.max(OUTCOME_HOLD_MS, ...downDurations))
      }
      // Victory のみ「勝利」banner を出す (ユーザ要望、Defeat は banner なし)。
      if (!presentationOnly && resp.state.outcome === 'Victory') {
        await showBanner('勝利', abortSignal)
      }
      setAnimating(false)
      if (isCancelled()) return

      if (!presentationOnly
        && (resp.state.outcome === 'Victory' || resp.state.outcome === 'Defeat')) {
        if (abortSignal) setAutoReplay(null)
        // チュートリアルは報酬（finalize）へ進まず、決着をチュートリアル側へ知らせる。
        if (tutorialRef.current) tutorialRef.current.onOutcome(resp.state.outcome)
        else await handleFinalize()
      }
    },
    [
      accountId,
      cardCatalog,
      characterCatalog,
      clearCombatFeedback,
      duckBgm,
      effectiveMotionLevel,
      enemyCatalog,
      handleFinalize,
      isEliteBattle,
      playBattleCue,
      playComboTone,
      playLayeredSe,
      playSe,
      pushCombatFeedback,
      snapshot.run.characterId,
      controlledParticipantId,
      showActionLabel,
      showCharacterSkillBurst,
      showSkillNotice,
      roomRun,
      roomSelfId,
      showLegendaryCardBurst,
      showSlotAura,
      state,
      showBanner,
      triggerCardSpawn,
      triggerDrawAnim,
      triggerReshuffleAnim,
      unitCatalog,
    ],
  )
  // 再生がどこで終わっても（途中で打ち切られても）、生成の演出のために隠したカードを出し直す。
  const playSteps = useCallback(
    async (resp: BattleActionResponseDto, options: PlayStepsOptions = {}) => {
      try {
        await playStepsInner(resp, options)
      } finally {
        setSpawnHiddenIds(NO_SPAWN_HIDDEN)
        setTurnResolving(false)
      }
    },
    [playStepsInner],
  )

  // Keep the replay effect stable while still calling the latest animation
  // pipeline. Live state updates must not restart the action currently shown.
  const playStepsRef = useRef(playSteps)
  useEffect(() => {
    playStepsRef.current = playSteps
  }, [playSteps])

  // 初期化: GET /battle → 既存ならそれを表示、なければ POST /start。
  useEffect(() => {
    // 操作キャラを替えた直後は、引き継いだ状態で続ける（読み直さない）。
    if (initialBattleState) return
    let cancelled = false
    async function init() {
      try {
        if (roomSelfId) {
          // ここまでの行動の記録の番号を覚える（これより後に届いた分だけを流す）。
          try {
            const head = await getBattleReplay(accountId, { afterSequence: Number.MAX_SAFE_INTEGER })
            remoteSyncRef.current.lastSeen = head.latestSequence
          } catch {
            remoteSyncRef.current.lastSeen = 0
          }
          if (cancelled) return
        }
        const existing = await getBattle(accountId)
        if (cancelled) return
        if (existing) {
          rawStateRef.current = existing
          setState(projectStateForParticipant(existing, controlledParticipantId))
          if (existing.outcome === 'Victory' || existing.outcome === 'Defeat') {
            await handleFinalize()
          }
        } else {
          const resp = await startBattle(accountId)
          if (cancelled) return
          await playSteps(resp)
        }
        // 読み込みの間に届いていた知らせの分を流す。
        if (roomSelfId) void runRemoteSyncRef.current()
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      }
    }
    void init()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId])

  // ルームの戦闘: ほかの人が動いた知らせを受けたら、見た番号より後の記録を取りに行く。
  useEffect(() => { runRemoteSyncRef.current = runRemoteSync })
  const subscribeRoom = roomHub.subscribe
  useEffect(() => {
    if (!roomSelfId) return
    const sync = remoteSyncRef.current
    sync.disposed = false
    const unsubscribe = subscribeRoom('battle', lastSequence => {
      sync.stale = true
      sync.pending = typeof lastSequence === 'number'
        ? Math.max(sync.pending, lastSequence)
        : Math.max(sync.pending, (sync.lastSeen ?? 0) + 1)
      void runRemoteSyncRef.current()
    })
    return () => {
      unsubscribe()
      sync.disposed = true
    }
  }, [roomSelfId, subscribeRoom])
  // つなぎ直した時は、切れていた間の分を取りに行く。
  const roomConnectionState = roomHub.connectionState
  const seenRoomConnectionRef = useRef(roomConnectionState)
  useEffect(() => {
    const previous = seenRoomConnectionRef.current
    seenRoomConnectionRef.current = roomConnectionState
    if (!roomSelfId || roomConnectionState !== 'connected' || previous === 'connected') return
    const sync = remoteSyncRef.current
    sync.stale = true
    sync.pending = Math.max(sync.pending, (sync.lastSeen ?? 0) + 1)
    void runRemoteSyncRef.current()
  }, [roomConnectionState, roomSelfId])

  const replayParticipantId = replayView?.participant.participantId
  const replayActorId = replayView?.actor.instanceId
  const replayTurn = replayView?.turn
  const replayLatestSequence = replayView?.latestSequence ?? 0
  const replayFeedComplete = replayView?.feedState.toLowerCase() === 'complete'
  const replayCurrentEntry = replayView?.entries[replayView.position]
  const replayCurrentSequence = replayCurrentEntry?.sequence

  // Keep a LIVE/READY feed open as an append-only stream. The participant and
  // actor snapshots above it remain frozen, so new live battle DTOs never leak
  // into a replay already being watched.
  useEffect(() => {
    if (!replayParticipantId || !replayActorId || replayTurn === undefined || replayFeedComplete) return
    let cancelled = false
    const poll = async () => {
      try {
        const incoming = await getBattleReplay(accountId, {
          participantId: replayParticipantId,
          actorInstanceId: replayActorId,
          turn: replayTurn,
          afterSequence: replayLatestSequence,
        })
        if (cancelled) return
        setReplayView(previous => {
          if (!previous
            || previous.participant.participantId !== replayParticipantId
            || previous.turn !== replayTurn) {
            return previous
          }
          const bySequence = new Map(previous.entries.map(entry => [entry.sequence, entry]))
          incoming.entries.forEach(entry => bySequence.set(entry.sequence, entry))
          const mergedEntries = Array.from(bySequence.values())
            .sort((a, b) => a.sequence - b.sequence)
          const wasAtTail = previous.position >= previous.entries.length
          const previousFeedCanReopen = ['live', 'ready'].includes(
            previous.feedState.toLowerCase(),
          )
          const resumeAtAppendedTail = previous.followTail
            && !previous.playing
            && wasAtTail
            && mergedEntries.length > previous.position
            && previousFeedCanReopen
          return {
            ...previous,
            entries: mergedEntries,
            feedState: incoming.feedState,
            latestSequence: Math.max(previous.latestSequence, incoming.latestSequence),
            loading: false,
            playing: previous.playing || resumeAtAppendedTail,
          }
        })
      } catch {
        // A transient poll failure must not close the replay or disturb battle commands.
      }
    }
    const timer = window.setInterval(() => void poll(), 900)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [
    accountId,
    replayActorId,
    replayFeedComplete,
    replayLatestSequence,
    replayParticipantId,
    replayTurn,
  ])

  // Replay the immutable decision journal through the same attack/hit pipeline
  // as a live command. The cursor advances only after the visual transition
  // from StateBefore to StateAfter has completed.
  useEffect(() => {
    if (!replayView?.playing || replayView.loading) return
    const entry = replayView.entries[replayView.position]
    if (!entry) {
      if (replayView.feedState.toLowerCase() !== 'live') {
        setReplayView(previous => previous
          ? { ...previous, playing: false, followTail: true }
          : null)
      }
      return
    }

    const token = ++replayAnimationTokenRef.current
    const isCancelled = () => replayAnimationTokenRef.current !== token
    const waitReplay = async (durationMs: number) => {
      await sleep(Math.round(durationMs / Math.max(0.25, replayView.speed)))
      return !isCancelled()
    }
    const before = replayPresentationAtEntryStart(
      replayView.turn,
      replayView.participant.participantId,
      replayView.actor.instanceId,
      replayView.battle,
      replayView.entries,
      replayView.position,
      replayView.participant,
      replayView.actor,
    ).state
    const after = replayPresentationAtPosition(
      replayView.turn,
      replayView.participant.participantId,
      replayView.actor.instanceId,
      replayView.battle,
      replayView.entries,
      replayView.position + 1,
      replayView.participant,
      replayView.actor,
    ).state
    const response = replayEntryToActionResponse(entry, before, after)

    const run = async () => {
      setReplayActionBaseline(before)
      setReplayActionInProgress(true)
      if (entry.card) {
        const replayDemo = toReplayCardDemo(entry.card, cardCatalog)
        setReplayActionCard({
          demo: replayDemo,
          stage: 'idle',
          ...measureReplayCardPath(entry.card.description, replayDemo.instanceId),
        })
        if (!await waitReplay(16)) return
        setReplayActionCard(current => current ? { ...current, stage: 'centering' } : null)
        if (!await waitReplay(200)) return
        setReplayActionCard(current => current ? { ...current, stage: 'holding' } : null)
        playBattleCue('cardPlay', `replay:${entry.sequence}`)
        playComboTone(comboToneTier(entry.comboCountAfter) ?? 1)
      }

      await playStepsRef.current(response, {
        baselineState: before,
        presentationOnly: true,
        speed: replayView.speed,
        isCancelled,
      })
      if (isCancelled()) return

      // Keep a decision card readable briefly even when it only queued intent
      // and consequently produced no immediate battle effect events.
      if (entry.card && response.steps.length === 0 && !await waitReplay(160)) return
      if (entry.card) {
        setReplayActionCard(current => current ? { ...current, stage: 'leaving' } : null)
        if (!await waitReplay(280)) return
      }
      // Keep a readable beat between consecutive actions. The card motion
      // remains unchanged; this only separates one play from the next.
      if (!await waitReplay(220)) return
      if (isCancelled()) return

      setReplayActionCard(null)
      setReenactCard(null)
      setReplayActionBaseline(null)
      setReplayActionInProgress(false)
      setReplayView(previous => {
        if (!previous
          || previous.position !== replayView.position
          || previous.entries[previous.position]?.sequence !== entry.sequence) {
          return previous
        }
        return {
          ...previous,
          position: Math.min(previous.entries.length, previous.position + 1),
        }
      })
    }
    void run()

    return () => {
      if (replayAnimationTokenRef.current === token) {
        replayAnimationTokenRef.current += 1
      }
      setReplayActionCard(null)
      setReenactCard(null)
      setReplayActionBaseline(null)
      setReplayActionInProgress(false)
      setSlotAnim({})
      setDamageOverlay({})
      setBlockOverlay({})
      setAnimating(false)
    }
    // The current sequence is the stable identity for the action being played.
    // Depending on the whole append-only entries array would restart animation
    // whenever a later live-feed entry arrives during the current action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    replayCurrentSequence,
    replayView?.loading,
    replayView?.playbackEpoch,
    replayView?.playing,
    replayView?.position,
    replayView?.speed,
  ])

  // 再生カードの移動経路を .app-stage ローカル座標 (1280×720) で求める。
  // 手札にあるカードはその位置から、無ければ手札中央付近から出す。
  function measureReplayCardPath(description: string, cardInstanceId?: string) {
    const appRect = (document.querySelector('.app-stage') as HTMLElement | null)
      ?.getBoundingClientRect()
    const toLocal = (rect: DOMRect) => ({
      x: appRect ? (rect.left + rect.width / 2 - appRect.left) / (appRect.width / stageSize().width) : rect.left + rect.width / 2,
      y: appRect ? (rect.top + rect.height / 2 - appRect.top) / (appRect.height / stageSize().height) : rect.top + rect.height / 2,
    })
    const handEl = cardInstanceId ? handCardRefs.current.get(cardInstanceId) : undefined
    const start = handEl ? toLocal(handEl.getBoundingClientRect()) : { x: stageSize().width / 2, y: stageSize().height - 100 }
    const destination = battleCardDestination(description)
    const pile = destination === 'exhaust' ? exhaustPileRef.current : discardPileRef.current
    const dest = pile ? toLocal(pile.getBoundingClientRect()) : { x: 120, y: 640 }
    return { destination, startX: start.x, startY: start.y, destX: dest.x, destY: dest.y }
  }

  /** 自分が受けた物の知らせを出す（数秒で消える。続けて届いたら並べる）。 */
  function pushReceivedNotice(received: ReceivedAction, entry: BattleReplayEntryDto) {
    const id = String(entry.sequence)
    playBattleCue('support', id)
    setReceivedNotices(previous => previous.some(notice => notice.id === id)
      ? previous
      : [...previous, { id, received, card: entry.card ?? null, heroId: heroIdOf(entry) }].slice(-RECEIVED_NOTICE_MAX))
    window.setTimeout(() => {
      setReceivedNotices(previous => previous.filter(notice => notice.id !== id))
    }, RECEIVED_NOTICE_MS)
  }

  /** ほかの人（か解決）の記録を 1 つ、記録の前の状態から後の状態へ演出つきで進める。 */
  async function playRemoteEntry(
    entry: BattleReplayEntryDto,
    isCancelled: () => boolean,
    origin: 'remote' | 'auto',
    /** 打ち切りの合図（来たら、途中の待ちをすぐ終わらせる）。 */
    signal?: AbortSignal,
  ) {
    const rawBefore = entry.stateBefore
    const rawAfter = entry.stateAfter
    if (!rawBefore || !rawAfter) return
    const before = projectStateForParticipant(rawBefore, controlledParticipantId)
    rawStateRef.current = rawBefore
    latestStateRef.current = before
    setState(before)
    const response = replayEntryToActionResponse(entry, rawBefore, rawAfter)
    try {
      if (entry.card) {
        // 空文字は席名なしで演出中、null は演出なし。AUTO には内部の参加者 ID を表示しない。
        const seat = origin === 'remote'
          ? snapshot.run.room?.seats.find(s => s.memberId === entry.participantId)
          : undefined
        setRemoteActionSeat(seat?.accountId ?? '')
        setRemoteActionHeroId(heroIdOf(entry))
        setReplayActionCard({
          demo: toReplayCardDemo(entry.card, cardCatalog),
          stage: 'idle',
          ...measureReplayCardPath(entry.card.description),
          // ほかの人のカードは、使ったキャラの頭上に小さく出す（画面の中央に出すと、自分の操作の邪魔になる）。
          ...(() => {
            const head = origin === 'remote' ? actorHeadPoint(entry.actorInstanceId) : null
            return head && entry.actorInstanceId ? { overhead: { actorId: entry.actorInstanceId, ...head } } : {}
          })(),
        })
        await sleepUntilAborted(16, signal)
        if (isCancelled()) return
        setReplayActionCard(current => current ? { ...current, stage: 'centering' } : null)
        await sleepUntilAborted(200, signal)
        if (isCancelled()) return
        setReplayActionCard(current => current ? { ...current, stage: 'holding' } : null)
        playBattleCue('cardPlay', `remote:${entry.sequence}`)
      }
      await playStepsRef.current(
        response, { baselineState: before, presentationOnly: true, remoteActor: true, isCancelled, signal })
      if (isCancelled()) return
      if (entry.card) {
        // 効果がその場で起きないカードも、何を使ったか読める間を置く。
        await sleepUntilAborted(response.steps.length === 0 ? 420 : 160, signal)
        if (isCancelled()) return
        setReplayActionCard(current => current ? { ...current, stage: 'leaving' } : null)
        await sleepUntilAborted(280, signal)
        if (isCancelled()) return
      }
    } finally {
      setReplayActionCard(null)
      setRemoteActionSeat(null)
      setRemoteActionHeroId(null)
      setReenactCard(null)
    }
    acceptRawState(rawAfter)
  }

  /**
   * ルームの戦闘: 見た番号より後の行動の記録を取り、ほかの人・解決の分を順に流してから、サーバーの状態に合わせる。
   * 受けた知らせはすぐ出し、演出は自分の操作・演出が終わってから流す。同時に 1 本だけ動く。
   *
   * 流す物が、ほかの人のカード・ポーション・戦技だけの間は、自分の操作を止めない（2026-12-13〜）:
   * サーバーではその行動はもう終わっているので、操作が押されたら再生を打ち切り、取ってある記録の最後の状態へ進めて、
   * 押された操作を先に通す（yieldRemotePlayback）。打ち切った分は流し直さない（「行動」から見直せる）。
   * ターンの解決が混ざっている時だけ、今までどおり流し終わるまで操作を止める。
   */
  async function runRemoteSync() {
    const sync = remoteSyncRef.current
    if (!roomSelfId || sync.running) return
    sync.running = true
    // 取ってきた状態が、見た行動の記録より先へ進んでいた時に、記録を取り直す（下の説明）。
    let recheck = false
    try {
      while (!sync.disposed && sync.lastSeen !== null) {
        const rechecking = recheck
        recheck = false
        const range = pendingRemoteSequences(sync.lastSeen, sync.pending)
          ?? (rechecking ? { afterSequence: sync.lastSeen } : null)
        // 番号が進んでいない知らせ（操作の切り替えなど、行動の記録が増えない変化）は、状態だけ合わせる。
        if (!range && !sync.stale) break
        sync.stale = false
        let entries: BattleReplayEntryDto[] = []
        if (range) {
          const replay = await getBattleReplay(accountId, range)
          if (sync.disposed) return
          sync.lastSeen = Math.max(sync.lastSeen ?? 0, sync.pending, replay.latestSequence)
          entries = replay.entries
            .filter(entry => entry.sequence > range.afterSequence)
            .sort((a, b) => a.sequence - b.sequence)
        }
        const own = ownCommandIdsRef.current

        for (const entry of entries) {
          if (isOwnEntry(entry, own) || !isOtherPlayersAction(entry, roomSelfId)) continue
          const reference = entry.stateBefore ?? rawStateRef.current
          if (!reference) continue
          const received = receivedFrom(
            entry, entry.stateBefore, entry.stateAfter, myActorIds(reference, roomSelfId))
          if (received) pushReceivedNotice(received, entry)
        }

        // 自分の操作と演出が終わるまで待つ（その間に届いた分は、終わってから流す）。
        while (busyRef.current || animatingRef.current) {
          await sleep(50)
          if (sync.disposed) return
        }
        busyRef.current = true
        // 手元の状態に既に入っている分（自分の命令の返事の方が後だった）は、流し直さない。
        const isNewToPlay = (entry: BattleReplayEntryDto) => shouldPlayRemoteEntry(entry, roomSelfId, own)
          && entry.revisionAfter > (rawStateRef.current?.actionRevision ?? -1)
        const toPlay = entries.filter(isNewToPlay)
        // ほかの人のカードなどだけなら、自分の操作で打ち切れる（操作は止めない）。
        const interruptible = canInterruptRemotePlayback(toPlay, roomSelfId)
        let finishPlayback = () => {}
        const playback: RemotePlayback = {
          interruptible,
          abort: new AbortController(),
          handoff: false,
          done: new Promise<void>(resolve => { finishPlayback = resolve }),
        }
        const signal = playback.abort.signal
        const isCancelled = () => sync.disposed || signal.aborted
        // 流す行動がある時だけ「処理中」の見た目にする。状態を合わせるだけ（対象の指定・操作の切り替えの知らせ）で
        // ボタンを止めると、READY・「行動」・AUTO が一瞬消えたり薄くなったりして、点滅して見える。
        if (toPlay.length > 0) {
          remotePlaybackRef.current = playback
          setRemotePlayback(interruptible ? 'yielding' : 'locked')
          if (!interruptible) setBusy(true)
        }
        try {
          let played = false
          for (const entry of toPlay) {
            if (sync.disposed) return
            if (signal.aborted) break
            if (!interruptible) setBusy(true)
            await playRemoteEntry(entry, isCancelled, 'remote', signal)
            played = true
          }
          if (sync.disposed) return
          if (signal.aborted) {
            // 自分の操作で打ち切った: 残りは流さず、取ってある記録の最後の状態へ進める。
            // サーバーの状態との突き合わせは、押された操作が終わってから（次の周）に回す。
            const newest = toPlay[toPlay.length - 1]?.stateAfter
            if (newest) acceptRawState(mergeRemoteState(rawStateRef.current, newest))
            setAnimating(false)
            sync.stale = true
            continue
          }
          const fetched = await getBattle(accountId)
          if (sync.disposed) return
          if (fetched) {
            // 状態を取りに行く間に、ほかの人が動いていた（取ってきた状態が、見た記録より先）:
            // このまま受け取ると、後から届く記録が「もう入っている」扱いになって流れない。先に記録を取り直して流す。
            // 記録が増えない変化（対象の指定など）で進んだだけなら、取り直しても空なので、次の周でそのまま受け取る。
            const knownRevision = entries.reduce(
              (max, entry) => Math.max(max, entry.revisionAfter), rawStateRef.current?.actionRevision ?? -1)
            if ((fetched.actionRevision ?? -1) > knownRevision && (!rechecking || entries.length > 0)) {
              recheck = true
              sync.stale = true
              continue
            }
            const merged = mergeRemoteState(rawStateRef.current, fetched)
            acceptRawState(merged)
            if (merged.outcome === 'Victory' || merged.outcome === 'Defeat') {
              if (played && merged.outcome === 'Victory') await showBanner('勝利')
              await handleFinalize()
            }
          }
        } finally {
          remotePlaybackRef.current = null
          setRemotePlayback(null)
          // 打ち切って操作へ渡す時は、見張りを掛けたままにする（やり直す操作が、始める直前に外す）。
          if (!(playback.handoff && !sync.disposed)) endBattleCommand()
          finishPlayback()
        }
      }
    } catch {
      // 一時的な失敗（通信・戦闘がもう終わっていた）: 次の知らせでやり直す。
    } finally {
      sync.running = false
    }
  }

  /**
   * 操作の入口で呼ぶ。ほかの人のカードなどを流している最中なら、再生を打ち切って、同じ操作を最新の画面でやり直す。
   * サーバーではその行動はもう終わっているので、流し終わるのを待たせない。
   * @param retry 打ち切った後の画面でやり直す操作（カード・相手は ID で指す）。
   * @returns 打ち切りに回した（呼んだ側は、何もせずに戻る）。
   */
  function yieldRemotePlayback(retry: (commands: BattleCommands) => void): boolean {
    const playback = remotePlaybackRef.current
    if (!playback?.interruptible) return false
    // 既に別の操作で打ち切っている最中: 二重には受けない。
    if (playback.handoff) return true
    playback.handoff = true
    playback.abort.abort()
    void playback.done.then(() => {
      if (remoteSyncRef.current.disposed) return
      // 打ち切った後の状態（最新の状態・演出の片付け）が画面に出てから実行する（下の effect）。
      deferredCommandRef.current = retry
      setDeferredCommandTick(tick => tick + 1)
    })
    return true
  }

  /**
   * @param quiet 画面を「処理中」の見た目にしない（二重に送らない見張りだけ掛ける）。
   *   対象の指定のようにすぐ返る命令で使う: ボタンが一瞬消えたり薄くなったりして、点滅して見えるのを防ぐ。
   */
  function beginBattleCommand(quiet = false): boolean {
    if (animating || busyRef.current) return false
    busyRef.current = true
    if (!quiet) setBusy(true)
    setError(null)
    return true
  }

  function endBattleCommand() {
    busyRef.current = false
    setBusy(false)
  }

  async function withBusy<T>(fn: () => Promise<T>, quiet = false): Promise<T | null> {
    if (!beginBattleCommand(quiet)) return null
    try {
      return await fn()
    } catch (e) {
      setAnimating(false)
      setError((e as Error).message)
      return null
    } finally {
      endBattleCommand()
    }
  }

  function commandContext(
    kind: string,
    participant = state ? findPrimaryParticipant(state) : null,
  ): BattleCommandContext {
    return {
      commandId: newCommandId(kind),
      ...(participant
        ? {
            participantId: participant.participantId,
            actorInstanceId: participant.actorInstanceId,
          }
        : {}),
      // ルームでは、ほかの人の操作で版が進むので「この版の続き」という指定を付けない。
      ...(!roomRun && (latestStateRef.current ?? state)?.actionRevision !== undefined
        ? { expectedRevision: (latestStateRef.current ?? state)!.actionRevision }
        : {}),
    }
  }

  async function handlePlayCard(handIndex: number) {
    // Why: コスト不足 / 範囲外の hand クリックでサーバー 400 が頻発するのは UX
    // 上ノイズなので、Client 側で事前にプレイ可否を判定して握り潰す。Server は
    // engine ロジックで無効化されるが、わざわざ呼ばないのが望ましい。
    const card = state?.hand[handIndex]
    if (!card) return
    if (yieldRemotePlayback(commands => commands.playCard(card.instanceId))) return
    if (tutorialRef.current && !tutorialRef.current.allow({ kind: 'play-card', cardId: card.cardDefinitionId })) return
    const commandParticipant = state ? findPrimaryParticipant(state) : null
    const playCommand = commandContext('play-card', commandParticipant)
    // Server/Coreが投影した現在支払コストを使用し、Clientではルールを再計算しない。
    const payCost = card.currentCost
    if (payCost === null) return
    if (state && payCost > state.energy) return

    // Lock before the first animation frame. React state is asynchronous, so a
    // ref guard is needed to stop another command during the centering animation.
    if (!beginBattleCommand()) return
    try {

    // 多段階 play アニメ用に DOM 位置を計測する。
    // demo / fan は現フレームで生成された値を ref から拾う (render との 1:1)。
    // Use the currently rendered presentation. The initial hand can mount
    // before the async catalog arrives; a stale pre-catalog snapshot has no
    // description and caused the enlarged card face to appear blank.
    const demo = handDemos[handIndex]
    const fanEntry = fan[handIndex]
    const cardEl = handCardRefs.current.get(card.instanceId)
    if (!cardEl || !demo || !fanEntry) {
      // Fallback: 計測不能 → アニメ無しで従来動作。
      const resp = await playCard(accountId, {
        handIndex,
        cardInstanceId: card.instanceId,
        ...playCommand,
      })
      await playSteps(resp)
      return
    }
    // Why: .app-stage が transform: scale() を持つため position: fixed の
    //  containing block は viewport ではなく .app-stage (1280×720 unscaled
    //  ローカル空間)。getBoundingClientRect は screen 座標を返すので、
    //  そのまま fixed 要素の top/left に当てると座標系が合わずズレる
    //  (ユーザ報告の「右下に拡大表示」「リフレッシュ非表示」の根本原因)。
    //  screen → .app-stage local の変換を介して 1280×720 空間で扱う。
    const appStageEl = document.querySelector('.app-stage') as HTMLElement | null
    const appRect = appStageEl?.getBoundingClientRect()
    const appScaleX = appRect ? appRect.width / stageSize().width : 1
    const appScaleY = appRect ? appRect.height / stageSize().height : 1
    const appLeft = appRect ? appRect.left : 0
    const appTop = appRect ? appRect.top : 0
    const screenToLocal = (sx: number, sy: number) => ({
      x: (sx - appLeft) / appScaleX,
      y: (sy - appTop) / appScaleY,
    })

    const cardRect = cardEl.getBoundingClientRect()
    const startScreenX = cardRect.left + cardRect.width / 2
    const startScreenY = cardRect.top + cardRect.height / 2
    const startLocal = screenToLocal(startScreenX, startScreenY)
    const startX = startLocal.x
    const startY = startLocal.y

    // .app-stage 内中央 (1280/2, 720/2)
    const centerX = stageSize().width / 2
    const centerY = stageSize().height / 2

    const dest = battleCardDestination(battleCardDescription(card, cardCatalog))
    const destEl = dest === 'exhaust' ? exhaustPileRef.current : discardPileRef.current
    let destX = centerX
    let destY = centerY
    if (destEl) {
      const r = destEl.getBoundingClientRect()
      const destLocal = screenToLocal(r.left + r.width / 2, r.top + r.height / 2)
      destX = destLocal.x
      destY = destLocal.y
    }

    // 既存 leavingHand 経路 (turn-end discard 等) との互換のため LeavingHandEntry
    // にも destDx/destDy (相対 delta) を保持する。playing-card 自身の
    // transform は startX/startY (絶対座標) を直接使う。
    const entry: LeavingHandEntry = {
      card,
      demo,
      fan: fanEntry,
      destDx: destX - startX,
      destDy: destY - startY,
      destination: dest,
    }

    // Stage 0: idle (hand card の visual center に絶対座標で配置 + fan-r 回転)。
    // Why: いきなり data-play-stage="centering" で mount すると初期スタイルが
    // centering のスタイルだけになって transition 発火せず瞬間移動。idle で
    // mount → 2 RAF 待って初期フレーム commit → centering に flip で
    // transform interpolation が確実に走る。
    const flight = cardFlightMs(battleTheme, effectiveMotionLevel, dest)
    setPlayingCard({
      flight,
      entry,
      stage: 'idle',
      startX,
      startY,
      startRot: fanEntry.r,
      centerX,
      centerY,
      destX,
      destY,
    })
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })

    setPlayingCard(p => (p ? { ...p, stage: 'centering' } : null))
    await sleep(flight.center)
    // Stage 2: holding (server 呼び出し + playSteps の演出をホールド)
    setPlayingCard(p => (p ? { ...p, stage: 'holding', awaitingResponse: true } : null))
    const resp = await playCard(accountId, {
      handIndex,
      cardInstanceId: card.instanceId,
      ...playCommand,
    })
    setPlayingCard(p => (p ? { ...p, awaitingResponse: false } : null))
    await playSteps(resp)
    // Stage 3: leaving (パイル中心 / 喪失なら回転縮小消滅)
    //   discard/exhaust: centre -> destination pile (CSS と一致)。
    playBattleCue(dest === 'exhaust' ? 'cardExhaust' : 'cardDiscard', card.instanceId)
    setPlayingCard(p => (p ? { ...p, stage: 'leaving' } : null))
    await sleep(flight.leave)
    } catch (e) {
      setAnimating(false)
      setError((e as Error).message)
    } finally {
      // Never leave the moving-card overlay or command lock behind on failure.
      setPlayingCard(null)
      endBattleCommand()
    }
  }

  async function handleOpenReplay(
    participant: BattleParticipantDto,
    actor: CombatActorDto,
    subjectName: string,
  ) {
    if (!state) return
    const replayTurn = state.turn
    const participantSnapshot = snapshotParticipant(participant)
    const actorSnapshot = snapshotActor(actor)
    const battleSnapshot = snapshotBattleState(state)
    setReplayView({
      battle: battleSnapshot,
      participant: participantSnapshot,
      actor: actorSnapshot,
      subjectName,
      turn: replayTurn,
      entries: [],
      feedState: participant.isReady ? 'ready' : 'live',
      latestSequence: 0,
      position: 0,
      // 開いた時はカードを使う前の状態で止めておき、「再生」で再生する（2026-12-03〜）。
      playing: false,
      speed: 1,
      loading: true,
      playbackEpoch: 0,
      followTail: false,
    })
    try {
      const replay = await getBattleReplay(accountId, {
        participantId: participant.participantId,
        actorInstanceId: actor.instanceId,
        turn: replayTurn,
      })
      setReplayView(previous => {
        if (!previous
          || previous.participant.participantId !== participant.participantId
          || previous.turn !== replayTurn) {
          return previous
        }
        return {
          ...previous,
          entries: replay.entries.slice().sort((a, b) => a.sequence - b.sequence),
          feedState: replay.feedState,
          latestSequence: replay.latestSequence,
          loading: false,
        }
      })
    } catch (e) {
      setReplayView(previous => previous
        ? { ...previous, loading: false, playing: false, followTail: false }
        : null)
      setError((e as Error).message)
    }
  }

  /** 行動再生を閉じて戦闘操作へ戻る（「戻る」ボタンと右上の × で共通）。 */
  function closeReplay() {
    if (replayStartTimerRef.current !== null) {
      window.clearTimeout(replayStartTimerRef.current)
      replayStartTimerRef.current = null
    }
    setReplayView(null)
  }

  async function handleEndTurn() {
    if (yieldRemotePlayback(commands => commands.toggleReady())) return
    if (tutorialRef.current && !tutorialRef.current.allow({ kind: 'ready' })) return
    const participant = state ? findPrimaryParticipant(state) : null
    const requestingReady = !!participant && !participant.isReady
    if (participant?.isReady) {
      manualUnreadyRef.current = true
      readyIntentRef.current = null
    } else if (participant && state) {
      readyIntentRef.current = {
        turn: state.turn,
        participantId: participant.participantId,
      }
    }
    const completed = await withBusy(async () => {
      const resp = participant
        ? await setBattleReady(accountId, {
            participantId: participant.participantId,
            isReady: !participant.isReady,
            actorInstanceId: participant.actorInstanceId,
            commandId: newCommandId('ready'),
            ...(!roomRun && state?.actionRevision !== undefined
              ? { expectedRevision: state.actionRevision }
              : {}),
          })
        : await endTurn(accountId, {
            commandId: newCommandId('end-turn'),
            expectedRevision: state?.actionRevision ?? 0,
          })
      await playSteps(resp)
      return resp
    })
    if (!completed) {
      manualUnreadyRef.current = false
      if (requestingReady) readyIntentRef.current = null
      return
    }
    // パーティの戦闘: READY にしたら、まだ READY でない次のキャラへ替わる（ターンが進んだ時は替えない）。
    const raw = rawStateRef.current
    if (requestingReady && participant && raw && isPartyBattle(raw)
      && raw.outcome === 'Pending' && raw.phase === 'PlayerInput') {
      const me = heroParticipants(raw).find(hero => hero.participantId === participant.participantId)
      const next = me?.isReady ? nextToControl(raw, me.participantId) : null
      if (next) onControlParticipant(next, raw)
    }
  }

  /** サーバーが返した状態（演出なし）を受け取る。 */
  function acceptRawState(raw: BattleStateDto) {
    rawStateRef.current = raw
    const projected = projectStateForParticipant(raw, controlledParticipantId)
    latestStateRef.current = projected
    setState(projected)
  }

  /** パーティの帯でキャラを押した: そのキャラの操作に替える（待ち受け中だけ）。 */
  function handleControlParticipant(participantId: string) {
    const raw = rawStateRef.current
    if (!raw || busyRef.current || raw.phase !== 'PlayerInput' || raw.outcome !== 'Pending') return
    const target = heroParticipants(raw).find(hero => hero.participantId === participantId)
    if (!target || !canControl(raw, target)) return
    if (state && findPrimaryParticipant(state)?.participantId === participantId) return
    onControlParticipant(participantId, raw)
  }

  /**
   * AUTO: このターンの残りを CPU に進めさせる。CPU の判断で使えるカードを最後まで使い、READY まで押して、操作は手動に戻る。
   * CPU が使ったカードは、返事の記録から 1 枚ずつ再生する（ほかの人のカードを流す時と同じ演出）。
   * その後、READY と、全員そろった時のターンの解決を流す。
   */
  async function handleAutoPlay(participant: BattleParticipantDto) {
    const completed = await withBusy(async () => {
      const controller = new AbortController()
      const { signal } = controller
      autoLifetime.current = controller
      setAutoPlaying(true)
      try {
        const resp = await autoPlayBattle(accountId, {
          participantId: participant.participantId,
          // 自分の命令として覚える（ルーム: この命令から生まれた記録を、知らせから流し直さない）。
          commandId: newCommandId('auto'),
        })
        if (autoLifetime.current !== controller) return null
        setAutoReplay(controller)
        for (const entry of resp.autoEntries ?? []) {
          if (signal.aborted) break
          if (!entry.card && !entry.ability) continue
          await playRemoteEntry(entry, () => signal.aborted, 'auto', signal)
        }
        // 最後の CPU 行動後の手札と体力をターン解決の起点にする。
        if (!signal.aborted) {
          await playStepsRef.current(resp, { signal, baselineState: latestStateRef.current ?? undefined })
        }
        if (signal.aborted && autoLifetime.current === controller) {
          setSlotAnim({})
          setDamageOverlay({})
          setBlockOverlay({})
          setComboGaugeOverlay(null)
          setEngraveShow(null)
          setReenactCard(null)
          setCharacterSkillBurst(null)
          setSkillNotice(null)
          setLegendaryBurst(null)
          setActionLabels({})
          setSlotAuras({})
          setReshuffleEntries([])
          setDrawAnimEntries([])
          setCardSpawnEntries([])
          setLeavingHand([])
          setExhaustingCards([])
          prevHandRef.current = { ...prevHandRef.current, initialized: false, list: [] }
          clearCombatFeedback()
          setAnimating(false)
          acceptRawState(resp.state)
          // 途中で打ち切った時も勝敗の確定を通す。handleFinalize は多重実行を防ぐ。
          if (resp.state.outcome === 'Victory' || resp.state.outcome === 'Defeat') await handleFinalize()
        }
        return resp
      } finally {
        autoLifetime.current = null
        setAutoReplay(null)
        setAutoPlaying(false)
      }
    })
    if (!completed) return
    // パーティの戦闘: READY になったら、まだ READY でない次のキャラへ替わる（READY を押した時と同じ。ターンが進んだ時は替えない）。
    const raw = rawStateRef.current
    if (raw && !roomRun && isPartyBattle(raw) && raw.outcome === 'Pending' && raw.phase === 'PlayerInput') {
      const me = heroParticipants(raw).find(hero => hero.participantId === participant.participantId)
      const controlled = state ? findPrimaryParticipant(state)?.participantId : null
      const next = me?.isReady && controlled === me.participantId ? nextToControl(raw, me.participantId) : null
      if (next) onControlParticipant(next, raw)
    }
  }

  /** AUTO ボタン: 手動のキャラは、このターンを AUTO で進める。CPU が動かしているキャラ（席を外していた人など）は、その場で手動に戻す。 */
  function handleAutoButton(participant: BattleParticipantDto) {
    if (!showAuto(accountId) && (participant.pendingControllerKind ?? participant.controllerKind) !== 'Cpu') return
    // ほかの人のカードなどを流している最中に押した: 再生を打ち切って、すぐ実行する。
    if (yieldRemotePlayback(commands => commands.auto(participant.participantId))) return
    // ターンの解決を流している最中に押した: 断らずに受け付け、流し終わってから実行する。
    if (busyRef.current || animatingRef.current) {
      queueAutoButton(participant.participantId)
      return
    }
    const effective = participant.pendingControllerKind ?? participant.controllerKind
    if (effective === 'Cpu') void handleToggleController(participant)
    else void handleAutoPlay(participant)
  }

  function queueAutoButton(participantId: string) {
    if (autoQueuedRef.current) return
    autoQueuedRef.current = true
    setAutoQueued(true)
    void (async () => {
      try {
        while (busyRef.current || animatingRef.current) {
          await sleep(50)
          if (!autoQueuedRef.current || remoteSyncRef.current.disposed) return
        }
        const raw = rawStateRef.current
        const latest = raw?.participants?.find(candidate => candidate.participantId === participantId)
        // 待っている間に戦闘が終わった・操作を待つ場面でなくなった時は、何もしない。
        if (!raw || !latest || raw.outcome !== 'Pending' || raw.phase !== 'PlayerInput') return
        if (!isHeroAlive(raw, latest) || latest.pendingCardPlay) return
        handleAutoButtonRef.current(latest)
      } finally {
        autoQueuedRef.current = false
        setAutoQueued(false)
      }
    })()
  }
  useEffect(() => { handleAutoButtonRef.current = handleAutoButton })

  // 最新の画面の操作。ほかの人の行動の再生を打ち切った後、押された操作をここからやり直す（下の effect）。
  useEffect(() => {
    const current = state
    if (current === null) {
      battleCommandsRef.current = null
      return
    }
    const handIndexOf = (cardInstanceId: string) =>
      current.hand.findIndex(card => card.instanceId === cardInstanceId)
    const aimAt = (side: ActorSide, actorInstanceId: string) => {
      const index = (side === 'Enemy' ? current.enemies : current.allies)
        .findIndex(actor => actor.instanceId === actorInstanceId)
      return index >= 0 ? { side, index } : null
    }
    battleCommandsRef.current = {
      playCard: cardInstanceId => {
        const index = handIndexOf(cardInstanceId)
        if (index >= 0) void handlePlayCard(index)
      },
      dropCard: (cardInstanceId, target, inPlayZone, playable) => {
        const index = handIndexOf(cardInstanceId)
        // 狙っていた相手が、進んだ画面にもういない時は、何もしない（別の相手に使ってしまわない）。
        const aim = target ? aimAt(target.side, target.actorInstanceId) : null
        if (index < 0 || (target && !aim)) return
        aimTargetRef.current = aim
        void handleCardDragDrop(index, inPlayZone, playable)
      },
      toggleReady: () => void handleEndTurn(),
      auto: participantId => {
        const participant = rawStateRef.current?.participants
          ?.find(candidate => candidate.participantId === participantId)
        if (participant) handleAutoButton(participant)
      },
      usePotion: (itemId, potionId) => {
        if (current.backpack.items.find(i => i.id === itemId)?.definitionId === potionId) void handleUsePotion(itemId)
      },
      usePotionOn: (itemId, potionId, side, actorInstanceId) => {
        const aim = aimAt(side, actorInstanceId)
        if (!aim || current.backpack.items.find(i => i.id === itemId)?.definitionId !== potionId) return
        void handleUsePotion(itemId, aim)
      },
      tactical: () => void handleUseTacticalSkill(),
      ultimate: () => void handleUseUltimateSkill(),
      setTarget: (side, actorInstanceId) => {
        const aim = aimAt(side, actorInstanceId)
        if (aim) void handleSetTarget(aim.side, aim.index)
      },
      resolveChoice: selectedInstanceIds => void handleResolveCardChoice(selectedInstanceIds),
      advance: () => void handleAdvance(),
    }
  })

  // 再生を打ち切った後: 最新の状態と演出の片付けが画面に出た所で、押された操作をやり直す。
  useEffect(() => {
    const retry = deferredCommandRef.current
    if (!retry) return
    deferredCommandRef.current = null
    // 打ち切った再生から預かっていた見張りを外して、すぐ操作を始める（間にほかの処理は入らない）。
    busyRef.current = false
    const commands = battleCommandsRef.current
    // 打ち切っている間に決着していたら、何もしない。
    if (commands && rawStateRef.current?.outcome === 'Pending') retry(commands)
  }, [deferredCommandTick])

  /**
   * 手動／CPU をその場で切り替える。CPU へ渡すと、残りの手札を CPU が使って READY まで済ませる
   * （全員の READY がそろえばターンが解決する）ので、返事は READY と同じ形（状態 + 演出）で来る。
   * 「次から」の予約（席に戻った人など）がある時は、その予約の向きを今の操作と見なして逆へ替える。
   */
  async function handleToggleController(participant: BattleParticipantDto) {
    const effective = participant.pendingControllerKind ?? participant.controllerKind
    await withBusy(async () => {
      const resp = await setBattleController(accountId, {
        participantId: participant.participantId,
        controllerKind: effective === 'Cpu' ? 'Human' : 'Cpu',
        // 自分の命令として覚える（ルーム: この命令から生まれた記録を、知らせから流し直さない）。
        commandId: newCommandId('controller'),
      })
      await playSteps(resp)
      return resp
    })
  }

  /** 全員 CPU の時にターンを進める。 */
  async function handleAdvance() {
    if (yieldRemotePlayback(commands => commands.advance())) return
    await withBusy(async () => {
      const resp = await advanceBattle(accountId)
      await playSteps(resp)
      return resp
    })
  }

  /** READY でないキャラを全員 READY にする。操作中のキャラを最後にして、解決の演出を今の画面で見る。 */
  async function handleReadyAll() {
    const raw = rawStateRef.current
    if (!raw) return
    const currentId = state ? findPrimaryParticipant(state)?.participantId : null
    const ids = unreadyControllable(raw)
    const ordered = [...ids.filter(id => id !== currentId), ...ids.filter(id => id === currentId)]
    if (ordered.length === 0) return
    await withBusy(async () => {
      let revision = raw.actionRevision
      let last: BattleActionResponseDto | null = null
      for (const id of ordered) {
        const latest: BattleStateDto = last?.state ?? raw
        const hero = heroParticipants(latest).find(candidate => candidate.participantId === id)
        if (!hero || hero.isReady) continue
        const resp = await setBattleReady(accountId, {
          participantId: id,
          isReady: true,
          actorInstanceId: hero.actorInstanceId,
          commandId: newCommandId('ready'),
          ...(revision !== undefined ? { expectedRevision: revision } : {}),
        })
        revision = resp.state.actionRevision
        last = resp
        await playSteps(resp)
        // 途中でターンが進んだ・決着した時は、そこで止める。
        if (resp.state.outcome !== 'Pending' || resp.state.turn !== raw.turn) break
      }
      return last
    })
  }

  async function handleUsePotion(itemId: number, target?: { side: ActorSide; index: number }) {
    const usedPotionId = state?.backpack.items.find(i => i.id === itemId)?.definitionId ?? ''
    if (yieldRemotePlayback(commands => commands.usePotion(itemId, usedPotionId))) return
    if (tutorialRef.current && !tutorialRef.current.allow({ kind: 'potion', potionId: usedPotionId })) return
    await withBusy(async () => {
      const commandParticipant = state ? findPrimaryParticipant(state) : null
      const resp = await consumeBattlePotion(accountId, {
        itemId,
        potionId: usedPotionId,
        targetEnemyIndex: target?.side === 'Enemy' ? target.index : undefined,
        targetAllyIndex: target?.side === 'Ally' ? target.index : undefined,
        ...commandContext('use-potion', commandParticipant),
      })
      await playSteps(resp)
      return resp
    })
  }

  async function handleUseTacticalSkill() {
    if (yieldRemotePlayback(commands => commands.tactical())) return
    if (tutorialRef.current && !tutorialRef.current.allow({ kind: 'tactical' })) return
    await withBusy(async () => {
      const resp = await activateTacticalSkill(
        accountId,
        commandContext('use-tactical-skill'),
      )
      await playSteps(resp)
      return resp
    })
  }

  async function handleUseUltimateSkill() {
    if (yieldRemotePlayback(commands => commands.ultimate())) return
    if (tutorialRef.current && !tutorialRef.current.allow({ kind: 'ultimate' })) return
    await withBusy(async () => {
      const resp = await activateUltimateSkill(
        accountId,
        commandContext('use-ultimate-skill'),
      )
      await playSteps(resp)
      return resp
    })
  }

  /**
   * 側（味方・敵）の枠のクリック。押した位置にいるキャラを対象にする。
   * キャラの領域は隣と重なってよく、重なった所は今の対象でない方を選ぶ。
   * 位置で決まらない時（テスト環境など）は、押した要素が属するキャラ。
   */
  function handleSideTargetClick(side: ActorSide, event: React.MouseEvent<HTMLDivElement>) {
    if (interactionsDisabled) return
    const clicked = event.target as HTMLElement
    // スロット内のボタン（行動の再生など）は、それぞれの操作に任せる。
    if (clicked.closest('button, a, [data-no-target]')) return
    const actors = side === 'Enemy' ? displayedState.enemies : displayedState.allies
    const currentIndex = side === 'Enemy' ? displayedState.targetEnemyIndex : displayedState.targetAllyIndex
    const currentId = currentIndex !== null && currentIndex !== undefined
      ? actors[currentIndex]?.instanceId ?? null
      : null
    const picked = pickTargetAtPoint(
      readTargetRegions(event.currentTarget), event.clientX, event.clientY, currentId)
      ?? clicked.closest<HTMLElement>('.battle__slot[data-targetable="1"]')?.dataset.actorId
      ?? null
    if (!picked) return
    const index = actors.findIndex(actor => actor.instanceId === picked)
    if (index < 0) return
    void handleSetTarget(side, index)
  }

  /** 画面の位置にいるキャラ（対象にできるもの）。sides で側を絞る。 */
  function hitTestTarget(
    clientX: number,
    clientY: number,
    sides: ReadonlyArray<ActorSide> = ['Enemy', 'Ally'],
  ): { side: ActorSide; index: number } | null {
    for (const side of sides) {
      const container = side === 'Enemy' ? enemySideRef.current : allySideRef.current
      if (!container) continue
      const actors = side === 'Enemy' ? displayedState.enemies : displayedState.allies
      const currentIndex = side === 'Enemy' ? displayedState.targetEnemyIndex : displayedState.targetAllyIndex
      const currentId = currentIndex !== null && currentIndex !== undefined
        ? actors[currentIndex]?.instanceId ?? null
        : null
      const picked = pickTargetAtPoint(readTargetRegions(container), clientX, clientY, currentId)
      if (!picked) continue
      const index = actors.findIndex(actor => actor.instanceId === picked)
      if (index >= 0) return { side, index }
    }
    return null
  }

  function updateAimTarget(next: { side: ActorSide; index: number } | null) {
    const prev = aimTargetRef.current
    if (prev?.side === next?.side && prev?.index === next?.index) return
    aimTargetRef.current = next
    setAimTarget(next)
  }

  /** 狙っていたキャラをサーバーの対象に確定する（今の対象と同じなら何もしない）。 */
  async function commitAimTarget(target: { side: ActorSide; index: number } | null) {
    if (!target) return
    const currentIndex = target.side === 'Enemy' ? displayedState.targetEnemyIndex : displayedState.targetAllyIndex
    if (currentIndex === target.index) return
    await handleSetTarget(target.side, target.index)
  }

  /** 手札のカードをドラッグ中。通ったキャラを対象として表示する（クリックで選ぶのと同じ）。 */
  function handleCardDragMove(clientX: number, clientY: number): boolean {
    const hit = hitTestTarget(clientX, clientY)
    // 通ったキャラは、離れても対象のまま（最後に通ったキャラ）。
    if (hit) updateAimTarget(hit)
    return hit !== null
  }

  /** 手札のカードを離した。通ったキャラを対象に確定し、持ち上げていれば使う。 */
  async function handleCardDragDrop(handIndex: number, inPlayZone: boolean, playable: boolean) {
    const target = aimTargetRef.current
    const droppedCardId = displayedState.hand[handIndex]?.instanceId
    const targetActorId = target ? actorsOnSide(target.side)[target.index]?.instanceId : undefined
    if (droppedCardId && yieldRemotePlayback(commands => commands.dropCard(
      droppedCardId,
      target && targetActorId ? { side: target.side, actorInstanceId: targetActorId } : null,
      inPlayZone,
      playable,
    ))) {
      updateAimTarget(null)
      return
    }
    await commitAimTarget(target)
    updateAimTarget(null)
    if (inPlayZone && playable) await handlePlayCard(handIndex)
  }

  function submitBackpackEdit(edit: PackEdit) {
    return withBusy(async () => {
      const response = await editBattleBackpack(accountId, { ...edit, ...commandContext('backpack') })
      await playSteps(response)
      return response
    })
  }

  async function openBackpack() {
    // 戦闘開始時から外に出すと整理が終わるまでカードも READY も使えない。
    // 練習用の薬は初めて開く時だけ廃棄領域へ移し、収納後は選んだ位置を保つ。
    if (tutorial && !tutorialPackOpened.current) {
      if (interactionsDisabled) return
      const potion = displayedState.backpack?.items.find(i => !i.card && i.position)
      if (potion && !await submitBackpackEdit({ action: 'move', itemId: potion.id, position: null })) return
      tutorialPackOpened.current = true
    }
    setPackOpen(true)
  }

  /** ポーションの「使用」。対象を取るものは、相手をクリックするまで狙う。 */
  function handleRequestPotion(itemId: number) {
    const potionId = displayedState.backpack.items.find(i => i.id === itemId)?.definitionId
    // チュートリアル: 今使うポーションでなければ、狙い始める前に止める（合っていても、まだ「操作した」ことにはしない）。
    if (potionId && tutorialRef.current && !tutorialRef.current.allow({ kind: 'potion', potionId }, true)) return
    setAimedItem(itemId)
    setPackOpen(false)
    const side = displayedState.backpack.targets?.[itemId] ?? null
    if (!potionId || !side) {
      void handleUsePotion(itemId)
      return
    }
    const root = battleScreenRef.current
    const slotEl = root?.querySelector<HTMLElement>('.pack-button--battle') ?? null
    const slotRect = slotEl?.getBoundingClientRect()
    const from = root && slotRect
      ? toLocalPoint(root, slotRect.left + slotRect.width / 2, slotRect.top + slotRect.height / 2)
      : { x: 0, y: 0 }
    const startClient = slotRect
      ? { x: slotRect.left + slotRect.width / 2 + 40, y: slotRect.top + slotRect.height / 2 + 60 }
      : { x: 0, y: 0 }
    const to = root ? toLocalPoint(root, startClient.x, startClient.y) : { x: from.x + 40, y: from.y + 60 }
    updateAimTarget(null)
    setPotionAim({ itemId, potionId, side, from, to, startClient })
  }

  function cancelPotionAim() {
    setPackOpen(true)
    setPotionAim(null)
    updateAimTarget(null)
  }

  function handlePotionAimMove(clientX: number, clientY: number, local: { x: number; y: number }) {
    if (!potionAim) return
    setPotionAim({ ...potionAim, to: local })
    // ポーションは対象の側のキャラだけを狙える。カーソルの下にいる間だけ対象として表示する。
    updateAimTarget(hitTestTarget(clientX, clientY, potionAim.side === 'Either' ? ['Ally', 'Enemy'] : [potionAim.side]))
  }

  async function handlePotionAimPick(clientX: number, clientY: number) {
    if (!potionAim) return
    const aim = potionAim
    const hit = hitTestTarget(clientX, clientY, aim.side === 'Either' ? ['Ally', 'Enemy'] : [aim.side])
    setPotionAim(null)
    if (!hit) {
      setPackOpen(true)
      updateAimTarget(null)
      return
    }
    const hitActorId = actorsOnSide(hit.side)[hit.index]?.instanceId
    if (hitActorId && yieldRemotePlayback(
      commands => commands.usePotionOn(aim.itemId, aim.potionId, hit.side, hitActorId))) {
      updateAimTarget(null)
      return
    }
    updateAimTarget(null)
    await handleUsePotion(aim.itemId, hit)
  }

  /** 画面に出ている、その側のキャラ（対象の位置は、この並びの番号）。 */
  function actorsOnSide(side: ActorSide): CombatActorDto[] {
    return side === 'Enemy' ? displayedState.enemies : displayedState.allies
  }

  /** カードの選択（捨てる・除外するカードを選ぶ等）を確定する。 */
  async function handleResolveCardChoice(selectedInstanceIds: string[]) {
    if (!state) return
    if (yieldRemotePlayback(commands => commands.resolveChoice(selectedInstanceIds))) return
    // Why (I1): withBusy は throw を catch して null を返すが、
    //  念のため try/catch も入れて両ルートをカバー。失敗時は banner を出す。
    setChooseError(null)
    try {
      const completed = await withBusy(async () => {
        const commandParticipant = findPrimaryParticipant(state)
        const resp = await resolveCardChoice(accountId, {
          selectedInstanceIds,
          pendingCardInstanceId:
            commandParticipant?.pendingCardPlay?.cardInstanceId,
          ...commandContext('resolve-card-choice', commandParticipant),
        })
        // 確定したら選択画面はすぐ閉じる（続きの再生、例えば残光の後の敵のターンが終わるまで開いたままにしない）。
        setState(current => current
          ? {
              ...current,
              pendingCardPlay: null,
              participants: current.participants?.map(participant => ({
                ...participant,
                pendingCardPlay: null,
              })),
            }
          : current)
        await playSteps(resp)
        return true
      })
      if (!completed) {
        console.error('resolveCardChoice failed: withBusy returned null')
        setChooseError('カード選択の確定に失敗しました。再度お試しください。')
        return
      }
    } catch (err) {
      console.error('resolveCardChoice failed:', err)
      setChooseError(
        'カード選択の確定に失敗しました: ' +
          String(err instanceof Error ? err.message : err),
      )
    }
  }

  async function handleSetTarget(side: ActorSide, slotIndex: number) {
    const targetActorId = actorsOnSide(side)[slotIndex]?.instanceId
    if (targetActorId && yieldRemotePlayback(commands => commands.setTarget(side, targetActorId))) return
    const commandParticipant = state ? findPrimaryParticipant(state) : null
    const newState = await withBusy(() =>
      setBattleTarget(accountId, {
        side,
        slotIndex,
        ...commandContext('set-target', commandParticipant),
      }),
      // 対象を替えるだけ。READY・「行動」・AUTO などを一瞬止めない（点滅して見えるため）。
      true,
    )
    if (newState) acceptRawState(newState)
  }

  // 撃破の点滅: 表示上の HP が 0 になったキャラを、消える前に DEATH_BLINK_MS だけ点滅させる。
  //  （倒れる姿勢を持つキャラは点滅させず、HP 0 のまま倒れた姿で残る。描画側で判定する。）
  const [dyingIds, setDyingIds] = useState<ReadonlySet<string>>(() => new Set())
  const aliveIdsRef = useRef<Set<string> | null>(null)
  const dyingIdsRef = useRef(new Set<string>())
  useEffect(() => {
    if (!state) return
    const alive = new Set<string>()
    const newlyDead: string[] = []
    for (const actor of [...state.allies, ...state.enemies]) {
      const hp = actor.currentHp - (damageOverlay[actor.instanceId] ?? 0)
      if (hp > 0) alive.add(actor.instanceId)
      else if (aliveIdsRef.current?.has(actor.instanceId) && !dyingIdsRef.current.has(actor.instanceId)) {
        newlyDead.push(actor.instanceId)
      }
    }
    aliveIdsRef.current = alive
    if (newlyDead.length === 0) return
    newlyDead.forEach(id => dyingIdsRef.current.add(id))
    setDyingIds(new Set(dyingIdsRef.current))
    window.setTimeout(() => {
      newlyDead.forEach(id => dyingIdsRef.current.delete(id))
      setDyingIds(new Set(dyingIdsRef.current))
    }, DEATH_BLINK_MS)
  }, [state, damageOverlay])

  // パーティの戦闘: 操作中のキャラが操作できなくなったら（ダウンした・CPU に替わった）、操作できるキャラへ替える。
  useEffect(() => {
    if (!state || animating || busy || replayView) return
    const raw = rawStateRef.current
    if (!raw || !isPartyBattle(raw) || raw.outcome !== 'Pending' || raw.phase !== 'PlayerInput') return
    const currentId = findPrimaryParticipant(state)?.participantId
    const current = heroParticipants(raw).find(hero => hero.participantId === currentId)
    if (current && canControl(raw, current)) return
    const next = findControlledParticipant(raw, null)
    if (next && canControl(raw, next) && next.participantId !== currentId) {
      onControlParticipant(next.participantId, raw)
    }
  }, [state, animating, busy, replayView, onControlParticipant])

  // ------------- Render -------------

  if (state === null) {
    return (
      <div className="battle">
        <div className="battle__pattern" />
        <div className="battle__loading">LOADING…</div>
        {error ? <div className="battle__error">{error}</div> : null}
      </div>
    )
  }

  const primaryParticipant = findPrimaryParticipant(state)
  const replayPresentation = replayView
    ? replayActionBaseline
      ? replayPresentationAtPosition(
          replayView.turn,
          replayView.participant.participantId,
          replayView.actor.instanceId,
          replayActionBaseline,
          [],
          0,
          replayView.participant,
          replayView.actor,
        )
      : replayPresentationAtPosition(
          replayView.turn,
          replayView.participant.participantId,
          replayView.actor.instanceId,
          replayView.battle,
          replayView.entries,
          replayView.position,
          replayView.participant,
          replayView.actor,
        )
    : null
  const displayedParticipant = replayPresentation?.participant ?? primaryParticipant
  const displayBaseState = replayPresentation?.state ?? state
  const comboOwner = displayedParticipant
    ? displayBaseState.allies.find(actor => actor.instanceId === displayedParticipant.actorInstanceId)
      ?? displayBaseState.enemies.find(actor => actor.instanceId === displayedParticipant.actorInstanceId)
    : displayBaseState.allies.find(actor => actor.definitionId === 'hero')
  const afterimage = comboOwner?.statuses.afterimage ?? 0
  const projectedDisplayedState = projectParticipantForDisplay(displayBaseState, displayedParticipant)
  const replayPlayingInstanceId = replayActionCard?.demo.instanceId
  const displayedState = replayPlayingInstanceId
    ? {
        ...projectedDisplayedState,
        hand: projectedDisplayedState.hand.filter(card => card.instanceId !== replayPlayingInstanceId),
      }
    : projectedDisplayedState
  // 再生中はゲージの増減が届いた時点の値を出す（記録の再生中は記録側の値のまま）。
  const shownComboGauge = !replayPresentation && comboGaugeOverlay
    ? comboGaugeOverlay[displayedParticipant?.actorInstanceId ?? ''] ?? displayedState.comboGauge
    : displayedState.comboGauge
  // 表示中のカードにカタログに無いもの（ページを開いた後にサーバーで増えたカード）があれば、カタログを 1 回取り直す。
  // 取り直しは非同期で、届いたら useCardCatalog が描き直す。
  refreshCardCatalogIfMissing(cardCatalog, [
    ...displayedState.hand,
    ...(displayedState.participants ?? []).flatMap(participant => participant.hand),
  ].map(card => card.cardDefinitionId))
  const primaryIsReady = primaryParticipant?.isReady ?? false
  const readyIntent = readyIntentRef.current
  const viewingReplay = replayView !== null
  const armedContingencyCount = displayedState.exhaustPile.filter(
    card => card.isContingencyArmed,
  ).length

  // データソース変換
  // パーティの戦闘では、操作中のキャラの主人公。
  const heroActorRaw = (displayedState.allies.find(
    (a) => a.definitionId === 'hero' && a.instanceId === primaryParticipant?.actorInstanceId,
  ) ?? displayedState.allies.find(
    (a) => a.definitionId === 'hero',
  )) as CombatActorDto | undefined
  // damageOverlay 反映: TopBar/HUD の HP 表示も progressive に減らす。
  const heroActor = heroActorRaw
    ? {
        ...heroActorRaw,
        currentHp: replayPresentation && !replayActionInProgress
          ? heroActorRaw.currentHp
          : Math.min(
              heroActorRaw.maxHp,
              Math.max(
                0,
              heroActorRaw.currentHp - (damageOverlay[heroActorRaw.instanceId] ?? 0),
              ),
            ),
      }
    : undefined
  const heroHp = heroActor
    ? {
        cur: heroActor.currentHp,
        max: heroActor.maxHp,
        lv: hpLevel(heroActor.currentHp, heroActor.maxHp),
      }
    : { cur: 0, max: 0, lv: '0' as const }
  // 上部バーのキャラアイコンに出す、戦闘中の能力値（攻撃力・守備力は主人公、ドロー・エナジーは戦闘の値）。
  const battleHeroStats = heroActorRaw
    ? {
        attack: heroActorRaw.attackPower,
        defense: heroActorRaw.defensePower,
        energyPerTurn: primaryParticipant?.energyPerTurn ?? displayedState.energyPerTurn,
        drawPerTurn: primaryParticipant?.drawPerTurn,
      }
    : null
  // Why: HP / relics は TopBar に集約済 (battle__hud 撤去済)。
  // 旧 demo 用の hpPct / relicDemos / potionDemos は不要になったため削除。

  // Why: BattleEngine は死亡した actor を state.Allies / Enemies から削除せず、
  // CurrentHp=0 のまま残す (.Where(a => a.IsAlive) で都度フィルタ)。Client 側でも
  // 表示前にフィルタして「死んだのに残り続ける」現象を回避する。
  // damageOverlay は playSteps 中の累積ダメージで、表示用 HP に減算する。
  // blockOverlay は同じく block 消費量で blockDisplay に減算する。
  // 死亡アニメーションは廃止 (ユーザ要望) のため HP=0 で即フィルタ → 自然消滅。
  const applyOverlay = (a: CombatActorDto): CombatActorDto => {
    const dmg = damageOverlay[a.instanceId] ?? 0
    const blk = blockOverlay[a.instanceId] ?? 0
    const blkBase = blockOverlay[blockBaseOverlayKey(a.instanceId)] ?? 0
    if (dmg === 0 && blk === 0 && blkBase === 0) return a
    return {
      ...a,
      currentHp: Math.min(a.maxHp, Math.max(0, a.currentHp - dmg)),
      blockDisplay: Math.max(0, a.blockDisplay - blk),
      blockBase: Math.max(0, (a.blockBase ?? a.blockDisplay) - blkBase),
    }
  }
  const applyCurrentOverlay = replayPresentation && !replayActionInProgress
    ? (actor: CombatActorDto) => actor
    : applyOverlay
  const allAllies = displayedState.allies.map(applyCurrentOverlay)
  const allEnemies = displayedState.enemies.map(applyCurrentOverlay)
  // down シートを持つキャラ（新規格のキャラ）は HP 0 でも残し、倒れた姿勢を見せる。
  const showsDownPose = (actor: CombatActorDto) => !!toCharacterDemo(
    actor,
    { enemies: enemyCatalog, units: unitCatalog, characters: characterCatalog },
    accountId,
    findParticipantForActor(displayedState, actor.instanceId)?.characterId
      ?? snapshot.run.characterId,
  ).animations?.down
  const isDyingBlink = (actor: CombatActorDto) =>
    actor.currentHp <= 0 && dyingIds.has(actor.instanceId) && !showsDownPose(actor)
  const aliveAllies = allAllies.filter((a) => a.currentHp > 0 || showsDownPose(a) || isDyingBlink(a))
  const aliveEnemies = allEnemies.filter((e) => e.currentHp > 0 || showsDownPose(e) || isDyingBlink(e))

  // 4 スロット zero-pad で side ごとに描画。
  // 味方: 前の列は主人公だけ。呼んだユニットは後ろ（奥）の列で、主人公と主人公の間に出す。
  const partyBattle = isPartyBattle(state)
  const playerFormation = allyFormation(aliveAllies)
  const playerActorsBySlot = playerFormation.slots
  const enemyActorsBySlot = placeActorsBySlot(aliveEnemies, 4)
  // 人数に合わせた立ち位置: 前の列で使っている枠の数（いちばん外の人まで）で、側を外へずらす。
  // 途中で外の人が倒れても動かないよう、この戦闘で見たいちばん多い数を使う（増えた時だけ動く）。
  const frontExtent = (slots: readonly (CombatActorDto | null | undefined)[]) =>
    slots.slice(0, 4).reduce((extent, actor, index) => actor ? index + 1 : extent, 0)
  const playerExtent = Math.max(sideExtent.player, frontExtent(playerActorsBySlot))
  const enemyExtent = Math.max(sideExtent.enemy, frontExtent(enemyActorsBySlot))
  const frontSlots = Math.max(playerExtent, enemyExtent)
  const formation = frontSlots <= 1 ? 'duel' : frontSlots <= 2 ? 'small' : 'dense'
  if (playerExtent !== sideExtent.player || enemyExtent !== sideExtent.enemy) {
    setSideExtent({ player: playerExtent, enemy: enemyExtent })
  }
  // 場に出ているアーツカード（闘気循環など）を、カーソルの説明に出す持続効果にする。
  const powerSummaries = (cards: BattleCardInstanceDto[] | undefined) => {
    if (!cards || cards.length === 0) return undefined
    return cards.map(card => {
      const entry = cardCatalog?.[card.cardDefinitionId]
      const description = (card.isUpgraded
        ? card.adjustedUpgradedDescription ?? entry?.upgradedDescription
        : card.adjustedDescription) ?? entry?.description ?? ''
      return {
        name: `${entry?.displayName ?? entry?.name ?? card.cardDefinitionId}${card.isUpgraded ? '[B:upgrade]' : ''}`,
        description,
      }
    })
  }
  const playerSlots = padSlots(
    playerActorsBySlot
      .map(actor => actor
        ? (() => {
            const participant = findParticipantForActor(displayedState, actor.instanceId)
            // ルーム: 主人公の名前は、その席の人の名前（自分の名前を全員に付けない）。
            const ownerName = roomRun && participant
              ? seatName(snapshot.run, `player:${participant.ownerPlayerSlot ?? 0}`)
              : accountId
            const demo = toCharacterDemo(
              actor,
              { enemies: enemyCatalog, units: unitCatalog, characters: characterCatalog },
              ownerName,
              participant?.characterId ?? snapshot.run.characterId,
              participant
                ? {
                    handCount: participant.hand.length,
                    energy: participant.energy,
                    energyPerTurn: participant.energyPerTurn,
                    drawPerTurn: participant.drawPerTurn,
                    // 人が操作するキャラだけ操作アカウントを出す（自分以外の人は P2 などの席番号）。
                    controllerLabel: participant.controllerKind !== 'Human'
                      ? undefined
                      : roomRun || participant.participantId === primaryParticipant?.participantId
                        ? ownerName
                        : `P${(participant.ownerPlayerSlot ?? 0) + 1}`,
                  }
                : undefined,
            )
            return { ...demo, powers: powerSummaries(participant?.powerCards) }
          })()
        : null),
    playerActorsBySlot.length,
  )
  const enemySlots = padSlots(
    enemyActorsBySlot
      .map(actor => actor
        ? (() => {
            const enemyParticipant = displayedState.enemyParticipants?.find(candidate =>
              candidate.actorInstanceId === actor.instanceId)
            const demo = toCharacterDemo(
              actor,
              { enemies: enemyCatalog, units: unitCatalog, characters: characterCatalog },
              accountId,
              undefined,
              enemyParticipant
                ? {
                    handCount: enemyParticipant.handCount,
                    energy: enemyParticipant.energy,
                    energyPerTurn: enemyParticipant.energyPerTurn,
                    drawPerTurn: enemyParticipant.drawPerTurn,
                  }
                : undefined,
            )
            // 敵の参加者の概要にはアーツカードが無い（敵はアーツを使わない）。
            return demo
          })()
        : null),
    4,
  )

  // Why: 片側に occupied slot が 1 つしか無い場合、選択肢が無いので
  // ターゲティング三角形 + sprite glow は描かない (ユーザ要望)。
  const playerOccupiedCount = playerSlots.filter(c => c.occupied).length
  const enemyOccupiedCount = enemySlots.filter(c => c.occupied).length
  // 敵の行動を見ている間、左上の ◀ ▶ で隣の敵の行動に切り替える（敵の並び順。2026-12-03〜）。
  const enemyReplayTargets = enemySlots
    .map((slot, index) => ({ name: slot.name, actor: enemyActorsBySlot[index] }))
    .filter((target): target is { name: string; actor: CombatActorDto } => !!target.actor
      && !!state?.enemyParticipants?.some(candidate => candidate.actorInstanceId === target.actor!.instanceId))
  const viewingEnemyIndex = replayView?.actor.side === 'Enemy'
    ? enemyReplayTargets.findIndex(target => target.actor.instanceId === replayView.actor.instanceId)
    : -1
  const openEnemyReplayAt = (index: number) => {
    const target = enemyReplayTargets[index]
    const participant = target
      ? state?.enemyParticipants?.find(candidate => candidate.actorInstanceId === target.actor.instanceId)
      : undefined
    if (!target || !participant) return
    void handleOpenReplay(enemyReplayParticipant(participant), target.actor, target.name)
  }
  const showTransientBattleAnimation = !viewingReplay || replayActionInProgress

  const handDemos = displayedState.hand.map((c) =>
    toHandCardDemo(
      c,
      cardCatalog,
      displayedState.energy,
    ),
  )
  const fan = fanLayout(handDemos.length)

  // Phase 10.5.M2-Choose T7: pendingCardPlay 中は modal 以外の全操作 (手札クリック /
  //  ターゲット切替 / end-turn / potion) を disable し、Server 側 RejectIfPending と
  //  二重防御する。
  // パーティの帯。操作中のキャラが操作できない間（全員 CPU・ダウン）は、手札などの操作を止める。
  const partyHeroes = partyBattle ? heroParticipants(state) : []
  // ルーム: 左の一覧で押した人（デッキなどはランの記録から、HP は戦闘の今の値）。
  const inspectedMember = roomRun && inspectedMemberId ? findMember(snapshot.run, inspectedMemberId) : null
  const inspectedActor = inspectedMember
    ? state.allies.find(ally => ally.instanceId
      === partyHeroes.find(hero => hero.participantId === inspectedMember.memberId)?.actorInstanceId)
    : undefined
  // 召喚の参加者は数えず、主人公が一人の通常戦闘でも同じ AUTO 命令を使う。
  const soloHero = !tutorial && !roomRun && !partyBattle && primaryParticipant
    && isHeroAlive(state, primaryParticipant)
    && state.allies.some(actor => actor.instanceId === primaryParticipant.actorInstanceId && actor.definitionId === 'hero')
    ? primaryParticipant : null
  const cpuOnlyBattle = isCpuOnlyBattle(state)
  const controlLocked = partyBattle && !(primaryParticipant && canControl(state, primaryParticipant))
  /** 今そのキャラの行動を見ているか（「行動」を押した状態にして、もう一度押すと戻れるようにする）。 */
  const isViewingActionsOf = (actorInstanceId: string) => replayView?.actor.instanceId === actorInstanceId
  // ルーム: ほかの人のカードなどを流しているだけの間は、操作を止めない（押されたら再生を打ち切って、その操作を先に通す）。
  // この間の animating は、その再生の物（自分の操作は動いていない）。
  const yieldingToMe = remotePlayback === 'yielding'
  const inputAnimating = animating && !yieldingToMe
  const inputBusy = busy && !yieldingToMe
  const partyIdle = !inputAnimating
    && !inputBusy
    && !viewingReplay
    && state.pendingCardPlay === null
    && state.phase === 'PlayerInput'
    && state.outcome === 'Pending'
  const interactionsDisabled = inputAnimating
    || inputBusy
    || state.pendingCardPlay !== null
    || primaryIsReady
    || viewingReplay
    || controlLocked
  const readyToggleDisabled = inputAnimating
    || inputBusy
    || state.pendingCardPlay !== null
    || viewingReplay
    || state.phase !== 'PlayerInput'
  // ルーム: 操作できない間は、そのことと理由を READY のボタンの上に出す（押しても反応しないだけに見えないように）。
  // 自分のカード 1 枚のような短い処理では出さない（そのたびにちらつくため）。
  // 操作できない理由が別に出ている時（CPU が操作中・ダウン中）と、ほかの人のカードを流しているだけの時（操作できる）も出さない。
  const waitingFor = !roomRun || viewingReplay || controlLocked || state.outcome !== 'Pending'
    ? null
    : remotePlayback === 'locked' || turnResolving
      ? 'Resolving turn'
      : autoPlaying
        ? 'AUTO in progress'
        : primaryIsReady && state.phase === 'PlayerInput' && state.pendingCardPlay === null
          ? 'For other players'
          : null
  const displayedSkillOwnerId = displayedParticipant?.characterId
    ?? snapshot.run.characterId
  const characterSkills = characterCatalog?.[displayedSkillOwnerId]?.skills
    ?? unitCatalog?.[displayedSkillOwnerId]?.skills
    ?? []
  const tacticalSkill = characterSkills.find((skill) => skill.id === 'tactical')
  const ultimateSkill = characterSkills.find((skill) => skill.id === 'ultimate')
  // 位相が必要な戦技・奥義（転相拳士シオンの転身）は、使用者が位相なしの間は使えない。
  const skillOwnerActorId = displayedParticipant?.actorInstanceId
    ?? displayedState.allies.find(actor => actor.definitionId === 'hero')?.instanceId
  const skillOwner = displayedState.allies.find(actor => actor.instanceId === skillOwnerActorId)
  const skillOwnerPhase = skillOwner?.phase ?? 'none'
  const lacksBlock = (skillOwner?.blockDisplay ?? 0) < 1
  const tacticalNeedsBlock = tacticalSkill?.requiresBlock === true && lacksBlock
  const ultimateNeedsBlock = ultimateSkill?.requiresBlock === true && lacksBlock
  const tacticalNeedsPhase = tacticalSkill?.requiresPhase === true && skillOwnerPhase === 'none'
  const ultimateNeedsPhase = ultimateSkill?.requiresPhase === true && skillOwnerPhase === 'none'
  const rawComboSkillAvailability = getComboSkillAvailability({
    comboGauge: displayedState.comboGauge,
    energy: displayedState.energy,
    phase: displayedState.phase,
    animating: inputAnimating,
    busy: inputBusy,
    hasPendingChoice: displayedState.pendingCardPlay !== null,
    handCount: displayedState.hand.length,
    tacticalUsedThisTurn: displayedState.usedCharacterSkillIdsThisTurn.includes('tactical'),
    tacticalUsesThisTurn: displayedState.characterSkillUsesThisTurn?.tactical ??
      (displayedState.usedCharacterSkillIdsThisTurn.includes('tactical') ? 1 : 0),
    tacticalUsesPerTurn: tacticalSkill?.usesPerTurn ?? (tacticalSkill?.oncePerTurn ? 1 : 0),
    ultimateUsesThisTurn: displayedState.characterSkillUsesThisTurn?.ultimate ?? 0,
    ultimateUsesPerTurn: ultimateSkill?.usesPerTurn ?? (ultimateSkill?.oncePerTurn ? 1 : 0),
    tacticalGaugeCost: tacticalSkill?.comboGaugeCost,
    ultimateGaugeCost: ultimateSkill?.comboGaugeCost,
    skillsRestricted: !!(displayedState.characterSkillsRestricted || displayedState.backpack?.brewingBlocked),
    tacticalEnergyCost: tacticalSkill?.energyCost,
    ultimateEnergyCost: ultimateSkill?.energyCost,
    ultimateRequiresHand: false,
  })
  // READY にしている間は、戦技・奥義を押せない（押してもサーバーが断る。READY を外すと使える）。
  const skillsLockedByReady = !viewingReplay && primaryIsReady
  const restrictions = displayedState.skillRestrictions
  const comboSkillAvailability = {
    ...rawComboSkillAvailability,
    tacticalDisabled: rawComboSkillAvailability.tacticalDisabled || tacticalNeedsPhase || tacticalNeedsBlock || !!restrictions?.tactical || skillsLockedByReady,
    ultimateDisabled: rawComboSkillAvailability.ultimateDisabled || ultimateNeedsPhase || ultimateNeedsBlock || !!restrictions?.ultimate || skillsLockedByReady,
  }
  const sharedSkillDisabledReason = viewingReplay
    ? 'リプレイ表示中'
    : inputBusy || inputAnimating
      ? '効果処理中'
      : skillsLockedByReady
        ? 'READY 中（解除すると使えます）'
      : displayedState.pendingCardPlay !== null
        ? 'カード選択中'
        : displayedState.phase !== 'PlayerInput'
          ? '計画フェーズ外'
          : displayedState.backpack?.brewingBlocked
            ? 'バックパックに縦2マスの空きが必要です'
            : displayedState.characterSkillsRestricted
              // 休眠でも戦技・奥義は使えない（2026-12-05〜）。封印と区別して理由を出す。
              ? ((heroActorRaw?.statuses?.sleep ?? 0) > 0 ? '休眠中のため使用できません' : '戦技・奥義が封印中')
              : undefined
  const skillDisabledReason = (
    kind: ComboSkillKind,
    disabled: boolean,
  ): string | undefined => {
    if (!disabled) return undefined
    if (sharedSkillDisabledReason) return sharedSkillDisabledReason
    const skill = kind === 'tactical' ? tacticalSkill : ultimateSkill
    const uses = kind === 'tactical'
      ? displayedState.characterSkillUsesThisTurn?.tactical ??
        (displayedState.usedCharacterSkillIdsThisTurn.includes('tactical') ? 1 : 0)
      : displayedState.characterSkillUsesThisTurn?.ultimate ?? 0
    const limit = skill?.usesPerTurn ?? (skill?.oncePerTurn ? 1 : 0)
    if (limit > 0 && uses >= limit) return 'このターンの使用回数に到達'
    const gaugeCost = skill?.comboGaugeCost
      ?? (kind === 'tactical' ? TACTICAL_SKILL_COST : ULTIMATE_SKILL_COST)
    if (displayedState.comboGauge < gaugeCost) {
      return `ゲージ不足 ${displayedState.comboGauge}/${gaugeCost}`
    }
    if (displayedState.energy < (skill?.energyCost ?? 0)) {
      return `エナジー不足 ${displayedState.energy}/${skill?.energyCost ?? 0}`
    }
    if (kind === 'tactical' ? tacticalNeedsBlock : ultimateNeedsBlock) return 'ブロックが1以上必要です'
    if (kind === 'tactical' ? tacticalNeedsPhase : ultimateNeedsPhase) return '位相がないため使用できません'
    return restrictions?.[kind] ?? '現在使用できません'
  }
  const tacticalDisabledReason = skillDisabledReason(
    'tactical',
    comboSkillAvailability.tacticalDisabled || viewingReplay,
  )
  const ultimateDisabledReason = skillDisabledReason(
    'ultimate',
    comboSkillAvailability.ultimateDisabled || viewingReplay,
  )
  const gilded = battleTheme === 'gilded'
  const phaseLabel: Record<BattleStateDto['phase'], string> = {
    PlayerInput: 'PLANNING',
    PlayerAttacking: 'ALLY ACTION',
    EnemyAttacking: 'ENEMY ACTION',
    Resolved: 'RESULT',
  }
  const readyParticipants = displayedState.participants?.filter(participant =>
    participant.isReady
      || (readyIntent?.participantId === participant.participantId
        && readyIntent.turn === displayedState.turn)).length ?? 0
  const participantCount = displayedState.participants?.length ?? 1
  const battleStatus = (
    <div className="battle-state-ribbon" role="status" aria-live="polite">
      <span className="battle-state-ribbon__turn">TURN <b>{displayedState.turn}</b></span>
      <span className={`battle-state-ribbon__phase is-${displayedState.phase.toLowerCase()}`}>
        {phaseLabel[displayedState.phase] ?? displayedState.phase}
      </span>
      <span className="battle-state-ribbon__ready">
        READY {readyParticipants}/{participantCount}
      </span>
    </div>
  )

  // 行動を見ている相手が敵（サモンカードで呼んだ敵も）なら、その絵でカードを出す。
  const { currentNodeId, unknownResolutions } = snapshot.run
  const kind = unknownResolutions?.[currentNodeId] ?? snapshot.map.nodes.find(node => node.id === currentNodeId)?.kind
  const field = battleScenery(snapshot.run, kind ?? 'Enemy')
  const enemyCardArtOwner: CardArtOwner | null = replayView
    ? cardArtOwnerOf(replayView.actor, { enemies: enemyCatalog, units: unitCatalog })
    : null
  return (
    // 「攻撃の基本」などの絵違いと枠は、今見ているキャラの物で出す: ふだんは操作中のキャラ、ほかの人の「行動」を見ている間はその人のキャラ
    // （パーティでも 1 人目の物のままにしない。味方の手札・使ったカードを、自分のキャラの絵で出さない）。
    <CardArtHeroProvider heroId={displayedParticipant?.characterId ?? primaryParticipant?.characterId ?? snapshot.run.characterId}>
    {/* 敵の行動を再生している間は、敵カード（専用イラスト無し）にその敵のドット絵を出す。 */}
    <CardArtOwnerProvider owner={enemyCardArtOwner}>
    <div
      className="battle-screen"
      data-battle-theme={battleTheme}
      data-art-theme={artTheme}
      data-battle-effects={richEffects ? 'rich' : undefined}
      data-sparks={richEffects && flashesEnabled ? 'on' : undefined}
      data-battle-layout={battleTheme !== 'classic' ? 'fan' : undefined}
      ref={battleScreenRef}
    >
      {/* 舞台の高さはどのテーマも同じ。金縁では進行状況を上部の中央に組み込む。 */}
      <TopBar
        battleStatus={gilded ? battleStatus : undefined}
        currentHp={heroHp.cur}
        maxHp={heroHp.max}
        instantHp={replayActionInProgress}
        gold={snapshot.run.gold}
        deck={snapshot.run.deck}
        relics={displayedState.ownedRelicIds}
        onOpenMenu={onOpenMenu ?? (() => {})}
        menuActive={menuOpen ?? false}
        onTogglePeek={onTogglePeek}
        peekActive={false}
        peekDisabled={!onTogglePeek}
        playSeconds={snapshot.run.playSeconds}
        hero={{
          characterId: snapshot.run.characterId,
          controllerLabel: accountId,
          maxHp: heroHp.max,
          stats: battleHeroStats ?? snapshot.run.heroStats ?? null,
        }}
      />
      <div
        className={`battle${((slotAnim.hitIds?.length ?? 0) + (slotAnim.blockedIds?.length ?? 0)) > 0 ? ' is-impacting' : ''}`}
        data-act={snapshot.run.currentAct}
        // 主人公ごとの戦闘操作UI（コンボ・戦技・奥義・READY）の画像。CSS が var(--hero-ui-*) で使う。
        style={{
          ...heroUiStyle(displayedSkillOwnerId, artTheme),
          backgroundImage: field ? `url(${background('battle', field)})` : undefined,
        }}
        // 敵の行動再生中はプレイヤーUIを敵用の装飾に切り替える。
        data-ui-owner={replayView?.actor.side === 'Enemy' ? 'enemy' : undefined}
        // ルーム: 操作できない間（待機中の表示が出ている間）は、手札を暗くする。
        data-waiting={waitingFor ? '1' : undefined}
      >
        <div className="battle__pattern" />
        {/* 背景の控えめな演出（揺れる草木・差し込む光・漂う粒など）。背景と同じ範囲に重ねる。 */}
        <AmbientScene scene={field ?? BATTLE_AMBIENT_SCENES[snapshot.run.currentAct]} />
        <div className="battle__content" data-presentation="shake">
        {/* Stage */}
        <div
          className="battle__stage"
          data-formation={formation}
        >
          {!gilded && battleStatus}
          {!roomRun && partyHeroes.length > 0 ? (
            <div className="battle-party" role="group" aria-label="パーティ">
              {partyHeroes.map(hero => {
                const name = characterCatalog?.[hero.characterId]?.name ?? hero.characterId
                const alive = isHeroAlive(state, hero)
                const controlled = hero.participantId === primaryParticipant?.participantId
                const cpu = hero.controllerKind === 'Cpu'
                const effectiveKind = hero.pendingControllerKind ?? hero.controllerKind
                return (
                  <div
                    key={hero.participantId}
                    className={`battle-party__member${controlled ? ' is-controlled' : ''}${alive ? '' : ' is-down'}${cpu ? ' is-cpu' : ''}`}
                  >
                    <button
                      type="button"
                      className="battle-party__chip"
                      aria-label={`${name} を操作する`}
                      aria-pressed={controlled}
                      disabled={!canControl(state, hero) || !partyIdle}
                      onClick={() => handleControlParticipant(hero.participantId)}
                    >
                      <span className="battle-party__name">{name}</span>
                      {!alive ? <span className="battle-party__mark is-down">DOWN</span>
                        : cpu ? <span className="battle-party__mark is-cpu">CPU</span>
                        : hero.isReady ? <span className="battle-party__mark is-ready">READY</span>
                        : controlled ? <span className="battle-party__mark is-controlled">ACTIVE</span>
                        : null}
                    </button>
                    {hero.pendingControllerKind ? (
                      <span className="battle-party__pending">
                        {hero.pendingControllerKind === 'Cpu' ? 'NEXT · CPU' : 'NEXT · MANUAL'}
                      </span>
                    ) : null}
                    {alive && hero.humanOwned !== false && (showAuto(accountId) || effectiveKind === 'Cpu') ? (
                      <button
                        type="button"
                        className="battle-party__toggle"
                        aria-label={effectiveKind === 'Cpu' ? `${name} を手動に戻す` : `${name} を AUTO で進める`}
                        // CPU が動かしている間だけ押した状態（押すと手動に戻す）。手動のキャラは、このターンを AUTO で進める。
                        aria-pressed={effectiveKind === 'Cpu'}
                        disabled={!partyIdle}
                        onClick={() => handleAutoButton(hero)}
                      >
                        {showAuto(accountId) ? 'AUTO' : '手動に戻す'}
                      </button>
                    ) : null}
                  </div>
                )
              })}
              {!cpuOnlyBattle && unreadyControllable(state).length >= 2 ? (
                <button
                  type="button"
                  className="battle-party__ready-all"
                  disabled={!partyIdle}
                  onClick={() => void handleReadyAll()}
                >
                  READY ALL
                </button>
              ) : null}
            </div>
          ) : null}
          {replayView?.actor.side === 'Enemy' ? (
            <div className="battle-enemy-view-badge" role="status">
              <button
                type="button"
                className="battle-enemy-view-badge__switch"
                onClick={() => openEnemyReplayAt(viewingEnemyIndex - 1)}
                disabled={viewingEnemyIndex <= 0}
                aria-label="前の敵の行動を見る"
              >
                ◀
              </button>
              <span>ENEMY ACTIONS · {replayView.subjectName}</span>
              <button
                type="button"
                className="battle-enemy-view-badge__switch"
                onClick={() => openEnemyReplayAt(viewingEnemyIndex + 1)}
                disabled={viewingEnemyIndex < 0 || viewingEnemyIndex >= enemyReplayTargets.length - 1}
                aria-label="次の敵の行動を見る"
              >
                ▶
              </button>
            </div>
          ) : null}
          <div className="battle__chars">
            <div
              ref={allySideRef}
              className="battle__side battle__side--player"
              style={{ '--side-spread': `${sideSpreadShiftPx(playerExtent)}px` } as CSSProperties}
              onClick={event => handleSideTargetClick('Ally', event)}
            >
              {playerSlots.map((c, i) => {
                // Visual placement uses stable SlotIndex; command targeting
                // below resolves the actor back to its DTO array index.
                const actor = playerActorsBySlot[i] ?? undefined
                const actorParticipant = actor
                  ? findParticipantForActor(displayedState, actor.instanceId)
                  : null
                const actorArrayIndex = actor
                  ? displayedState.allies.findIndex(candidate =>
                      candidate.instanceId === actor.instanceId)
                  : -1
                const isTargeted =
                  actorArrayIndex >= 0 &&
                  (aimTarget ? aimTarget.side === 'Ally' && aimTarget.index === actorArrayIndex
                    : displayedState.targetAllyIndex === actorArrayIndex)
                // Why: hero クリックは「targetAllyIndex を hero (slot 0) に
                // 戻す」操作として有効化する。召喚 ally を選択した後に hero へ
                // 戻せない不具合への対応。targetEnemyIndex も同時にクリアして
                // ターゲット状態をリセットする (現状 SetTarget は片方しか動かさ
                // ないのでそのまま敵スロット 0 に戻すか、味方 0 だけ戻すかは
                // Engine 仕様に従う。ここでは Ally,0 を呼ぶことで味方ターゲットを
                // hero に戻す挙動を提供)。
                const onClick =
                  c.occupied && actorArrayIndex >= 0 && !interactionsDisabled
                    ? () => void handleSetTarget('Ally', actorArrayIndex)
                    : undefined
                // Why: ally が攻撃側の時は敵側 (右) に slide。
                const attackingDir =
                  showTransientBattleAnimation && actor && slotAnim.attackerId === actor.instanceId
                    ? ('toward-enemy' as const)
                    : undefined
                const isHit = !!(showTransientBattleAnimation
                  && actor
                  && (slotAnim.hitIds ?? []).includes(actor.instanceId))
                const isBlocked = !!(showTransientBattleAnimation
                  && actor
                  && (slotAnim.blockedIds ?? []).includes(actor.instanceId))
                return (
                  <Slot
                    key={`p-${i}`}
                    char={c}
                    summoning={!!actor && summonEntrances.has(actor.instanceId)}
                    backRowOffsetPx={playerFormation.backGapByIndex[i] !== undefined
                      ? backRowOffsetPx(playerFormation.backGapByIndex[i])
                      : undefined}
                    idlePhase={idlePhaseFor('player', i)}
                    isTargeted={isTargeted}
                    showTargetVisual={playerOccupiedCount > 1}
                    attackingDir={attackingDir}
                    richEffects={richEffects && flashesEnabled}
                    attackMotion={attackingDir ? slotAnim.attackMotion : undefined}
                    skillMotion={showTransientBattleAnimation && actor
                      && slotAnim.skill?.casterId === actor.instanceId
                      ? slotAnim.skill.motion
                      : undefined}
                    cardMotion={showTransientBattleAnimation && actor
                      && slotAnim.cardMotion?.casterId === actor.instanceId
                      ? slotAnim.cardMotion.motion
                      : null}
                    isHit={isHit}
                    isBlocked={isBlocked}
                    isDying={!!actor && isDyingBlink(actor)}
                    motionPlaybackSpeed={slotAnim.playbackSpeed}
                    onClick={onClick}
                    onViewActions={
                      // 見ている最中は、もう一度押すと戻る。
                      actor && isViewingActionsOf(actor.instanceId) ? closeReplay
                      : !viewingReplay && !animating && !busy && state.pendingCardPlay === null
                        && actor && actorParticipant
                        && actorParticipant.participantId !== primaryParticipant?.participantId
                        // ルームの戦闘: 主人公の分は、左の参加者の一覧から見る。
                        && !(roomRun && partyHeroes.some(hero => hero.participantId === actorParticipant.participantId))
                        ? () => void handleOpenReplay(actorParticipant, actor, c.name)
                        : undefined
                    }
                    viewingActions={!!actor && isViewingActionsOf(actor.instanceId)}
                    replayFeedState={actorParticipant?.isReady ? 'ready' : 'live'}
                    feedbackItems={actor
                      ? combatFeedback.filter(item => item.targetId === actor.instanceId)
                      : []}
                    actionLabel={actor ? actionLabels[actor.instanceId] ?? null : null}
                    aura={showTransientBattleAnimation && actor ? slotAuras[actor.instanceId] ?? null : null}
                    participantReady={actorParticipant
                      ? actorParticipant.isReady
                        || (readyIntent?.participantId === actorParticipant.participantId
                          && readyIntent.turn === displayedState.turn)
                        || displayedState.phase === 'PlayerAttacking'
                        || displayedState.phase === 'EnemyAttacking'
                      : undefined}
                  />
                )
              })}
            </div>
            <div
              ref={enemySideRef}
              className="battle__side battle__side--enemy"
              style={{ '--side-spread': `${sideSpreadShiftPx(enemyExtent)}px` } as CSSProperties}
              onClick={event => handleSideTargetClick('Enemy', event)}
            >
              {enemySlots.map((c, i) => {
                const actor = enemyActorsBySlot[i] ?? undefined
                const actorArrayIndex = actor
                  ? displayedState.enemies.findIndex(candidate =>
                      candidate.instanceId === actor.instanceId)
                  : -1
                const isTargeted =
                  actorArrayIndex >= 0 &&
                  (aimTarget ? aimTarget.side === 'Enemy' && aimTarget.index === actorArrayIndex
                    : displayedState.targetEnemyIndex === actorArrayIndex)
                const onClick =
                  c.occupied && actorArrayIndex >= 0 && !interactionsDisabled
                    ? () => void handleSetTarget('Enemy', actorArrayIndex)
                    : undefined
                // Why: enemy が攻撃側の時は味方側 (左) に slide。
                const attackingDir =
                  showTransientBattleAnimation && actor && slotAnim.attackerId === actor.instanceId
                    ? ('toward-ally' as const)
                    : undefined
                const isHit = !!(showTransientBattleAnimation
                  && actor
                  && (slotAnim.hitIds ?? []).includes(actor.instanceId))
                const isBlocked = !!(showTransientBattleAnimation
                  && actor
                  && (slotAnim.blockedIds ?? []).includes(actor.instanceId))
                return (
                  <Slot
                    key={`e-${i}`}
                    char={c}
                    summoning={!!actor && summonEntrances.has(actor.instanceId)}
                    idlePhase={idlePhaseFor('enemy', i)}
                    isTargeted={isTargeted}
                    showTargetVisual={enemyOccupiedCount > 1}
                    attackingDir={attackingDir}
                    richEffects={richEffects && flashesEnabled}
                    attackMotion={attackingDir ? slotAnim.attackMotion : undefined}
                    skillMotion={showTransientBattleAnimation && actor
                      && slotAnim.skill?.casterId === actor.instanceId
                      ? slotAnim.skill.motion
                      : undefined}
                    cardMotion={showTransientBattleAnimation && actor
                      && slotAnim.cardMotion?.casterId === actor.instanceId
                      ? slotAnim.cardMotion.motion
                      : null}
                    isHit={isHit}
                    isBlocked={isBlocked}
                    isDying={!!actor && isDyingBlink(actor)}
                    motionPlaybackSpeed={slotAnim.playbackSpeed}
                    onClick={onClick}
                    onViewActions={(() => {
                      // カード制御の敵も、このターンに計画したカード使用を再生できる。
                      const enemyParticipant = actor
                        ? state.enemyParticipants?.find(candidate =>
                            candidate.actorInstanceId === actor.instanceId)
                        : undefined
                      if (actor && isViewingActionsOf(actor.instanceId)) return closeReplay
                      return !viewingReplay && !animating && !busy && state.pendingCardPlay === null
                        && actor && enemyParticipant
                        ? () => void handleOpenReplay(
                            enemyReplayParticipant(enemyParticipant), actor, c.name)
                        : undefined
                    })()}
                    viewingActions={!!actor && isViewingActionsOf(actor.instanceId)}
                    replayFeedState="ready"
                    feedbackItems={actor
                      ? combatFeedback.filter(item => item.targetId === actor.instanceId)
                      : []}
                    actionLabel={actor ? actionLabels[actor.instanceId] ?? null : null}
                    aura={showTransientBattleAnimation && actor ? slotAuras[actor.instanceId] ?? null : null}
                  />
                )
              })}
            </div>
          </div>

          {/* Energy orb */}
          {!viewingReplay && <BackpackButton battle bag={displayedState.backpack} onClick={openBackpack} />}
          <EnergyOrb cur={displayedState.energy} recoveryPerTurn={displayedState.energyPerTurn} />

          <RecordButtons record={displayedState.finisherRecord} afterimage={afterimage} onOpen={() => setLogOpen(true)} />
          {/* Piles (clickable to open modal) */}
          {replayView ? (
            // 行動再生を閉じる（「戻る」と同じ）。捨札・除外と同じ右端の列、画面右上に置く。
            <button
              type="button"
              className="battle-replay-close"
              onClick={closeReplay}
              aria-label="行動再生を閉じる"
              title="閉じる"
            />
          ) : null}
          <button
            ref={drawPileRef}
            type="button"
            className="pile pile--draw"
            onClick={() => setPileOpen('draw')}
            aria-label={`山札 (${displayedState.drawPile.length}枚) を表示`}
          >
            <img className="pile__sym pile__sym--img" src={battlePile('draw', artTheme)} alt="" draggable={false} />
            <span className="pile__num">{displayedState.drawPile.length}</span>
          </button>
          <button
            ref={exhaustPileRef}
            type="button"
            className={[
              'pile pile--exhaust',
              armedContingencyCount > 0 ? 'has-armed-contingency' : '',
            ].filter(Boolean).join(' ')}
            onClick={() => setPileOpen('exhaust')}
            aria-label={armedContingencyCount > 0
              ? `除外 (${displayedState.exhaustPile.length}枚、伏策待機中${armedContingencyCount}枚) を表示`
              : `除外 (${displayedState.exhaustPile.length}枚) を表示`}
          >
            <img className="pile__sym pile__sym--img" src={battlePile('exhaust', artTheme)} alt="" draggable={false} />
            <span className="pile__num">{displayedState.exhaustPile.length}</span>
            {armedContingencyCount > 0 ? (
              <span className="pile__armed">SET {armedContingencyCount}</span>
            ) : null}
          </button>
          <button
            ref={discardPileRef}
            type="button"
            className="pile pile--discard"
            onClick={() => setPileOpen('discard')}
            aria-label={`捨札 (${displayedState.discardPile.length}枚) を表示`}
          >
            <img className="pile__sym pile__sym--img" src={battlePile('discard', artTheme)} alt="" draggable={false} />
            <span className="pile__num">{displayedState.discardPile.length}</span>
          </button>

          {roomRun && controlLocked && state.outcome === 'Pending' ? (
            // ルーム: 自分のキャラを操作できない間も、ほかのキャラへは替えない。理由だけ出す。
            <div className="battle-room-lock" role="status">
              {primaryParticipant && isHeroAlive(state, primaryParticipant) ? 'CPU CONTROL' : 'DOWN'}
            </div>
          ) : null}
          {waitingFor ? (
            // ルーム: 操作できない間の表示（READY のボタンの上。手札は CSS の .battle[data-waiting] で暗くなる）。
            <div className="battle-wait" role="status" aria-live="polite">
              <span className="battle-wait__title">WAITING</span>
              <span className="battle-wait__detail">{waitingFor}</span>
            </div>
          ) : null}
          {receivedNotices.length > 0 ? (
            <div className="room-received" role="status" aria-live="polite">
              {receivedNotices.map(notice => (
                <div key={notice.id} className="room-received__item" data-kind={notice.received.kind}>
                  <span className="room-received__art">
                    {notice.card
                      ? (
                        <CardArtHeroProvider heroId={notice.heroId ?? snapshot.run.characterId}>
                          <BattleCardVisual card={toReplayCardDemo(notice.card, cardCatalog)} detailsDisabled ariaHidden />
                        </CardArtHeroProvider>
                      )
                      : notice.received.kind === 'potion'
                        ? <img src={potionIcon(notice.received.id)} alt="" draggable={false} />
                        : <span className="room-received__skill">SKILL</span>}
                  </span>
                  <span className="room-received__text">
                    {`${seatName(snapshot.run, notice.received.sourceMemberId)} の「${notice.received.name}」を受けた`}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          {readyNotice ? (
            <div className="battle-ready-notice" role="status" aria-live="polite">
              {readyNotice}
            </div>
          ) : null}

          {replayView ? (
            <BattleReplayControls
              subjectName={replayView.subjectName}
              entries={replayView.entries}
              position={replayView.position}
              playing={replayView.playing}
              loading={replayView.loading}
              onBack={closeReplay}
              onRestart={() => {
                if (replayStartTimerRef.current !== null) {
                  window.clearTimeout(replayStartTimerRef.current)
                  replayStartTimerRef.current = null
                }
                setReplayView(previous => previous
                  ? {
                      ...previous,
                      position: 0,
                      playing: false,
                      followTail: false,
                      playbackEpoch: previous.playbackEpoch + 1,
                    }
                  : null)
              }}
              onTogglePlaying={() => setReplayView(previous => {
                if (!previous) return null
                if (previous.playing) return { ...previous, playing: false, followTail: false }
                // 最後まで再生し終えていたら、最初から再生し直す。
                const position = previous.position >= previous.entries.length ? 0 : previous.position
                return {
                  ...previous,
                  position,
                  playing: true,
                  followTail: true,
                  playbackEpoch: position === previous.position ? previous.playbackEpoch : previous.playbackEpoch + 1,
                }
              })}
              onStepBack={() => setReplayView(previous => previous
                ? {
                    ...previous,
                    position: Math.max(0, previous.position - 1),
                    playing: false,
                    followTail: false,
                    playbackEpoch: previous.playbackEpoch + 1,
                  }
                : null)}
              onStepForward={() => setReplayView(previous => previous
                ? {
                    ...previous,
                    position: Math.min(previous.entries.length, previous.position + 1),
                    playing: false,
                    followTail: false,
                    playbackEpoch: previous.playbackEpoch + 1,
                  }
                : null)}
              renderCard={entry => entry.card
                ? <BattleCardVisual card={toReplayCardDemo(entry.card, cardCatalog)} detailsDisabled />
                : null}
            />
          ) : null}

          {/* Tactical / COMBO + gauge / Ultimate controls + Ready toggle */}
          <BattleComboControls
            count={displayedState.comboCount}
            maxComboThisTurn={displayedState.maxComboThisTurn}
            lastPlayedOrigCost={displayedState.lastPlayedOrigCost}
            nextCardComboFreePass={displayedState.nextCardComboFreePass}
            comboCarryoverPending={displayedState.comboCarryoverPending ?? false}
            hasContinuity={(comboOwner?.statuses.continuity ?? 0) > 0}
            comboGauge={shownComboGauge}
            tacticalDisabled={comboSkillAvailability.tacticalDisabled || viewingReplay}
            ultimateDisabled={comboSkillAvailability.ultimateDisabled || viewingReplay}
            onUseTactical={() => void handleUseTacticalSkill()}
            onUseUltimate={() => void handleUseUltimateSkill()}
            tacticalSkill={tacticalSkill}
            ultimateSkill={ultimateSkill}
            tacticalUnconfigured={viewingReplay && !tacticalSkill}
            ultimateUnconfigured={viewingReplay && !ultimateSkill}
            tacticalHidden={viewingReplay && !tacticalSkill}
            ultimateHidden={viewingReplay && !ultimateSkill}
            tacticalDisabledReason={tacticalDisabledReason}
            ultimateDisabledReason={ultimateDisabledReason}
            tacticalUsesThisTurn={displayedState.characterSkillUsesThisTurn?.tactical ??
              (displayedState.usedCharacterSkillIdsThisTurn.includes('tactical') ? 1 : 0)}
            ultimateUsesThisTurn={displayedState.characterSkillUsesThisTurn?.ultimate ??
              (displayedState.usedCharacterSkillIdsThisTurn.includes('ultimate') ? 1 : 0)}
          />
          {showAuto(accountId) && soloHero && !viewingReplay && state.outcome === 'Pending'
            && (soloHero.controllerKind === 'Human' || autoPlaying) && (
            <button
              type="button"
              className="battle-auto"
              aria-label={`${characterCatalog?.[soloHero.characterId]?.name ?? '主人公'} を AUTO で進める`}
              aria-pressed={autoQueued || (autoPlaying && !turnResolving)}
              title={turnResolving ? '次のターンの AUTO を予約します' : 'このターンの残りを CPU に任せます。次のターンは手動に戻ります。'}
              disabled={autoQueued || (!partyIdle && !turnResolving) || !!state.pendingCardPlay}
              onClick={() => handleAutoButton(soloHero)}
            >
              {autoQueued ? 'AUTO QUEUED' : turnResolving ? 'QUEUE AUTO'
                : autoReplay ? 'AUTO REPLAY' : autoPlaying ? 'THINKING…' : 'AUTO'}
            </button>
          )}
          {autoReplay && SHOW_SKIP_BUTTON ? (
            <button
              type="button"
              className="battle-auto battle-auto--skip"
              onClick={() => autoReplay.abort()}
              title="AUTO の演出を省略して、確定した状態に進みます"
              aria-label="AUTO の演出を省略"
            >
              SKIP
            </button>
          ) : cpuOnlyBattle && (!roomRun || roomHost) ? (
            // 全員 CPU（ルームではホストだけ）: READY を待つ人がいないので、押すたびに 1 ターン進める。
            <button
              type="button"
              className="end-turn end-turn--advance"
              onClick={() => void handleAdvance()}
              disabled={!partyIdle}
            >
              <span className="end-turn__label">NEXT</span>
            </button>
          ) : (
            <button
              type="button"
              className={`end-turn${primaryIsReady ? ' is-ready' : ''}`}
              onClick={() => void handleEndTurn()}
              disabled={readyToggleDisabled || controlLocked}
              aria-pressed={primaryIsReady}
              aria-label={primaryIsReady ? 'READY 解除' : undefined}
            >
              <span className="end-turn__label">
                {primaryIsReady ? 'UNDO' : 'READY'}
              </span>
            </button>
          )}

          {/* Hand (fanned).
              Why: key を instanceId にすることで React が DOM を 1:1 で追跡し、
              新規カードのみ entry CSS animation が走り、再 mount 不要なカードは
              アニメ再生されない (急に再描画されない)。 */}
          <div className="hand-wrap" ref={handWrapRef}>
            <div className="hand" data-audio-ui="off" data-crowded={handDemos.length > 5 || undefined}>
              {handDemos.map((c, i) => {
                const inst = displayedState.hand[i]
                const id = inst?.instanceId ?? `idx-${i}`
                const isPlaying =
                  !viewingReplay &&
                  !!inst &&
                  !!playingCard &&
                  playingCard.entry.card.instanceId === inst.instanceId
                return (
                  <HandCard
                    key={id}
                    card={c}
                    augmenting={!!inst && augmentingCardIds.has(inst.instanceId)}
                    fan={fan[i]}
                    onClick={
                      interactionsDisabled || !c.playable || c.cardUsageLimitReached
                        ? undefined
                        : () => void handlePlayCard(i)
                    }
                    interactionLocked={interactionsDisabled}
                    onDragMove={interactionsDisabled ? undefined : handleCardDragMove}
                    onDragCancel={() => updateAimTarget(null)}
                    onDragDrop={interactionsDisabled
                      ? undefined
                      : (inPlayZone, playable) => void handleCardDragDrop(i, inPlayZone, playable)}
                    onCardElement={(el) => {
                      if (!inst) return
                      if (el) {
                        // チュートリアルの注目表示が手札のカードを見つけるための印。
                        el.dataset.cardDef = inst.cardDefinitionId
                        handCardRefs.current.set(inst.instanceId, el)
                        const rect = el.getBoundingClientRect()
                        handCardVisuals.current.set(inst.instanceId, {
                          x: rect.left + rect.width / 2,
                          y: rect.top + rect.height / 2,
                          rot: fan[i]?.r ?? 0,
                        })
                      } else {
                        // Keep handCardVisuals: the removal diff runs after this
                        // DOM node has unmounted and still needs its last center.
                        handCardRefs.current.delete(inst.instanceId)
                      }
                    }}
                    hidden={isPlaying || (!!inst && spawnHiddenIds.has(inst.instanceId))}
                  />
                )
              })}
              {/* leaving cards: 直前の hand には居たが今 hand にいないカード。
                  exit アニメ完了後に leavingHand から削除される。 */}
              {!viewingReplay && leavingHand.map((lh) => (
                <HandCard
                  key={`leaving-${lh.card.instanceId}`}
                  card={lh.demo}
                  fan={lh.fan}
                  leaving
                  leaveDx={lh.destDx}
                  leaveDy={lh.destDy}
                  leavingMode={lh.destination}
                />
              ))}
            </div>
          </div>
        </div>

        {error ? <div className="battle__error">{error}</div> : null}
        </div>
      </div>
      {pileOpen ? (
        <PileModal
          kind={pileOpen}
          cards={
            pileOpen === 'draw' ? displayedState.drawPile
              : pileOpen === 'discard' ? displayedState.discardPile
                : displayedState.exhaustPile
          }
          onClose={() => setPileOpen(null)}
        />
      ) : null}
      {logOpen ? (
        <BattleLogModal
          key={`${displayedParticipant?.participantId}:${comboOwner?.instanceId}:${state.turn}`}
          accountId={accountId}
          participantId={displayedParticipant?.participantId}
          actorInstanceId={comboOwner?.instanceId}
          subject={replayView?.subjectName ?? characterCatalog?.[displayedParticipant?.characterId ?? snapshot.run.characterId]?.name}
          turn={displayedState.turn}
          history={displayedState.playHistoryThisTurn ?? []}
          heroId={displayedSkillOwnerId}
          actorImage={[...playerSlots, ...enemySlots].find(slot => slot.instanceId === comboOwner?.instanceId)?.image}
          record={displayedState.finisherRecord ?? null}
          afterimage={afterimage}
          onClose={() => setLogOpen(false)}
          plannedIntent={displayedState.finisherRecord?.plannedAfterimageIntent ? (
            <div className="intents finisher-record__intents">
              <IntentChipRow
                intents={toIntentDemos(displayedState.finisherRecord.plannedAfterimageIntent)}
              />
            </div>
          ) : null}
        />
      ) : null}
      {/* Phase 10.5.M2-Choose T7: pendingCardPlay 中の choose modal。
          T7 では pile=hand のみ実装、draw / discard は T8 で List モード追加。 */}
      {state.pendingCardPlay && (
        <CardChoiceModal
          pending={state.pendingCardPlay}
          hand={state.hand}
          drawPile={state.drawPile}
          discardPile={state.discardPile}
          exhaustPile={state.exhaustPile}
          cardNames={cardNamesMemo}
          cardTypeOf={cardTypeOf}
          cardRarityOf={cardRarityOf}
          errorMessage={chooseError}
          onConfirm={handleResolveCardChoice}
        />
      )}
      {richEffects && !viewingReplay && (state.outcome === 'Victory' || state.outcome === 'Defeat') && (
        <FinishTrim outcome={state.outcome} />
      )}
      {/* Why: 戦闘フェーズ banner。Map の ACT START と同じ 2 秒帯を画面中央に
          オーバーレイ。表示中は他の input/anim が await でブロックされている。
          phaseBanner の key に text を使うことで、連続表示時にアニメーションが
          再起動するようにする (同じ要素を残すと再アニメが走らない)。 */}
      {phaseBanner !== null && (
        <div
          key={phaseBanner}
          className="battle-screen__phase-banner"
          data-phase={phaseBanner === '勝利' ? 'victory' : phaseBanner === '敵のターン' ? 'enemy' : 'player'}
          role="status"
          aria-live="polite"
        >
          <span className="battle-screen__phase-banner-text">{phaseBanner}</span>
        </div>
      )}
      {characterSkillBurst ? (
        <CharacterSkillCutin key={characterSkillBurst.id} burst={characterSkillBurst} rich={richEffects} />
      ) : null}
      {roomRun && partyHeroes.length > 0 ? (
        // ルーム: 参加者の一覧（マップと同じ部品・同じ位置。操作するキャラは席で決まるので、切り替えは無い）。
        <RoomMemberList
          className="room-members--battle"
          onInspect={setInspectedMemberId}
          rows={partyHeroes.map(hero => {
            const name = characterCatalog?.[hero.characterId]?.name ?? hero.characterId
            const alive = isHeroAlive(state, hero)
            const cpu = hero.controllerKind === 'Cpu'
            const effectiveKind = hero.pendingControllerKind ?? hero.controllerKind
            const self = hero.participantId === roomSelfId
            const heroActor = state.allies.find(ally => ally.instanceId === hero.actorInstanceId)
            const away = snapshot.run.room?.seats
              .find(seat => seat.memberId === hero.participantId)?.connected === false
            const seat = seatName(snapshot.run, hero.participantId)
            const viewingThis = !!heroActor && isViewingActionsOf(heroActor.instanceId)
            const canViewActions = !!heroActor && !viewingReplay && !animating && !busy
              && state.pendingCardPlay === null
            return {
              memberId: hero.participantId,
              characterId: hero.characterId,
              seatName: seat,
              characterName: name,
              color: seatColor(snapshot.run, hero.participantId),
              isSelf: self,
              className: `${alive ? '' : 'is-down'}${cpu ? ' is-cpu' : ''}`.trim() || undefined,
              tags: [
                ...(!alive ? [{ label: 'DOWN', tone: 'down' as const }]
                  : cpu ? [{ label: 'CPU', tone: 'cpu' as const }]
                  : []),
                ...(away ? [{ label: 'OFFLINE', tone: 'away' as const }] : []),
                ...(hero.pendingControllerKind
                  ? [{ label: hero.pendingControllerKind === 'Cpu' ? 'NEXT · CPU' : 'NEXT · MANUAL', tone: 'pending' as const }]
                  : []),
              ],
              side: !self ? (
                // ほかの人がこのターンに使ったカードを見る。見ている間は押した状態で、もう一度押すと戻る。
                <button
                  type="button"
                  className="room-member__button"
                  aria-label={`${seat} の行動を見る`}
                  aria-pressed={viewingThis}
                  disabled={!viewingThis && !canViewActions}
                  onClick={() => {
                    if (viewingThis) closeReplay()
                    else if (heroActor) void handleOpenReplay(hero, heroActor, name)
                  }}
                >
                  REPLAY
                </button>
              ) : alive && (showAuto(accountId) || effectiveKind === 'Cpu') ? (
                // このターンの残りを CPU に進めさせる（終わると手動に戻る）。CPU が動かしている間（席を外していた時など）は
                // 押した状態で、押すとその場で手動に戻す。ルームでは自分の席は必ず人なので、持ち主の記録によらず出す。
                <button
                  type="button"
                  className="room-member__button room-member__button--auto"
                  aria-label={effectiveKind === 'Cpu' ? `${name} を手動に戻す` : `${name} を AUTO で進める`}
                  aria-pressed={effectiveKind === 'Cpu' || autoQueued}
                  // ターンの解決を流している間も押せる（流し終わってから実行する）。
                  disabled={!partyIdle && !(remotePlayback !== null && !viewingReplay && state.outcome === 'Pending')}
                  onClick={() => handleAutoButton(hero)}
                >
                  {showAuto(accountId) ? 'AUTO' : '手動に戻す'}
                </button>
              ) : null,
            }
          })}
        />
      ) : null}
      {inspectedMember ? (
        <MemberInfo
          member={inspectedMember}
          seatName={seatName(snapshot.run, inspectedMember.memberId)}
          characterName={characterCatalog?.[inspectedMember.characterId]?.name ?? inspectedMember.characterId}
          color={seatColor(snapshot.run, inspectedMember.memberId)}
          isSelf={inspectedMember.memberId === roomSelfId}
          hp={inspectedActor ? { current: inspectedActor.currentHp, max: inspectedActor.maxHp } : undefined}
          onClose={() => setInspectedMemberId(null)}
        />
      ) : null}
      {skillNotice ? (
        <div
          key={skillNotice.id}
          className={`skill-notice${skillNotice.anchor ? ' skill-notice--overhead' : ''}`}
          data-skill-kind={skillNotice.kind}
          data-anchor-actor={skillNotice.anchor?.actorId}
          style={{
            '--skill-glow': heroUiGlow(skillNotice.characterId),
            ...(skillNotice.anchor ? { left: `${skillNotice.anchor.x}px`, top: `${skillNotice.anchor.y}px` } : {}),
          } as CSSProperties}
          role="status"
          aria-live="polite"
        >
          <img
            className="skill-notice__face"
            src={resolveCharacterPortrait(skillNotice.characterId)}
            alt=""
            draggable={false}
          />
          <span className="skill-notice__text">
            <span className="skill-notice__who">{skillNotice.seat}</span>
            <span className="skill-notice__kind">{skillNotice.kind === 'ultimate' ? '奥義' : '戦技'}</span>
            <span className="skill-notice__name">{skillNotice.name}</span>
          </span>
        </div>
      ) : null}
      {legendaryBurst ? (
        <LegendaryCardCutin key={legendaryBurst.id} burst={legendaryBurst} />
      ) : null}
      {/* Cards moved to exhaust by random/all/choose effects share one fixed,
          viewport-centred animation. Their source position no longer depends
          on the selected hand slot or the hand container's transform. */}
      {exhaustingCards.map((entry) => (
        <div
          key={entry.id}
          className="effect-exhaust-card"
          data-animation-kind="effect-exhaust"
          style={{
            '--exhaust-start-x': `${entry.startX}px`,
            '--exhaust-start-y': `${entry.startY}px`,
            '--exhaust-start-rot': `${entry.startRot}deg`,
            '--exhaust-center-x': `${stageSize().width / 2}px`,
            '--exhaust-center-y': `${stageSize().height / 2}px`,
          } as CSSProperties}
        >
          <BattleCardVisual card={entry.demo} detailsDisabled ariaHidden />
        </div>
      ))}
      {/* Why: 多段階 play アニメ用の overlay。.battle-screen 直下に置くことで
          祖先要素の transform/will-change で containing block が作られて
          position: fixed が viewport 基準にならないリスクを排除する。
          state.hand から消えても LeavingHand とは別ルートで表示し続け、
          centering → holding (server + playSteps) → leaving の 3 段で
          top/left + transform を切り替えるアニメーション。 */}
      {!viewingReplay && playingCard && (
        <div
          className="playing-card"
          data-play-stage={playingCard.stage}
          data-leaving-mode={playingCard.entry.destination}
          style={{
            '--card-play-center-ms': `${playingCard.flight.center}ms`,
            '--card-play-discard-ms': `${playingCard.flight.leave}ms`,
            '--card-play-exhaust-ms': `${playingCard.flight.leave}ms`,
            '--start-x': `${playingCard.startX}px`,
            '--start-y': `${playingCard.startY}px`,
            '--start-rot': `${playingCard.startRot}deg`,
            '--center-x': `${playingCard.centerX}px`,
            '--center-y': `${playingCard.centerY}px`,
            '--dest-x': `${playingCard.destX}px`,
            '--dest-y': `${playingCard.destY}px`,
          } as CSSProperties}
        >
          <BattleCardVisual card={playingCard.entry.demo} detailsDisabled ariaHidden />
          {battleTheme !== 'classic' && playingCard.awaitingResponse && (
            <span className="playing-card__pending">SYNCING</span>
          )}
        </div>
      )}
      {(viewingReplay || remoteActionSeat !== null) && replayActionCard && (
        <div
          className="playing-card replay-playing-card"
          data-replay-action="card"
          data-remote-action={remoteActionSeat !== null ? 'card' : undefined}
          data-overhead-actor={replayActionCard.overhead?.actorId}
          data-play-stage={replayActionCard.stage}
          data-leaving-mode={replayActionCard.destination}
          style={(replayActionCard.overhead ? {
            // 使ったキャラの頭上: その場に出て、その場で消える（手札・捨札へは動かさない）。
            '--center-x': `${replayActionCard.overhead.x}px`,
            '--center-y': `${replayActionCard.overhead.y}px`,
          } as CSSProperties : {
            // Why: translate の % はカード自身の大きさ基準になり左上に出てしまうため px で指定する。
            '--start-x': `${replayActionCard.startX}px`,
            '--start-y': `${replayActionCard.startY}px`,
            '--start-rot': '0deg',
            // 舞台の中央（横長の画面では舞台が 1280 より広いので、640 固定にしない）。
            '--center-x': `${stageSize().width / 2}px`,
            '--center-y': `${stageSize().height / 2}px`,
            '--dest-x': `${replayActionCard.destX}px`,
            '--dest-y': `${replayActionCard.destY}px`,
          } as CSSProperties)}
        >
          {remoteActionHeroId ? (
            <CardArtHeroProvider heroId={remoteActionHeroId}>
              <BattleCardVisual card={replayActionCard.demo} detailsDisabled ariaHidden />
            </CardArtHeroProvider>
          ) : <BattleCardVisual card={replayActionCard.demo} detailsDisabled ariaHidden />}
          {remoteActionSeat ? <span className="replay-playing-card__seat">{remoteActionSeat}</span> : null}
        </div>
      )}
      {reenactCard && (
        <div
          key={reenactCard.id}
          className="reenact-card"
          data-reenact-card={reenactCard.demo.instanceId}
          data-reenact-stage={reenactCard.stage}
          data-reenact-movement={reenactCard.movement ?? 'popup'}
          data-reenact-kind={reenactCard.afterimage ? 'afterimage' : undefined}
          style={reenactCard.fromX === undefined ? undefined : {
            '--reenact-from-x': `${reenactCard.fromX}px`,
            '--reenact-from-y': `${reenactCard.fromY}px`,
            '--reenact-to-x': `${reenactCard.toX}px`,
            '--reenact-to-y': `${reenactCard.toY}px`,
          } as CSSProperties}
          aria-hidden="true"
        >
          <CardArtOwnerProvider owner={reenactCard.artOwner ?? enemyCardArtOwner}>
            <BattleCardVisual card={reenactCard.demo} detailsDisabled ariaHidden />
            {reenactCard.afterimage ? (
              <>
                {/* 残光: 紅い残像が横から重なって実体になり、光の斬撃が走る。上に「残光」の札。 */}
                <span className="reenact-card__ghost reenact-card__ghost--far">
                  <BattleCardVisual card={reenactCard.demo} detailsDisabled ariaHidden />
                </span>
                <span className="reenact-card__ghost reenact-card__ghost--near">
                  <BattleCardVisual card={reenactCard.demo} detailsDisabled ariaHidden />
                </span>
                <span className="reenact-card__slash" />
                <span className="reenact-card__afterimage-label">
                  <b>残光</b>
                  {reenactCard.afterimage.count ? <small>{reenactCard.afterimage.count}</small> : null}
                </span>
              </>
            ) : null}
          </CardArtOwnerProvider>
          {reenactCard.contingencyTrigger !== undefined ? (
            <>
              <span className="reenact-card__burst" />
              <span className="reenact-card__stamp">
                <b>伏策発動</b>
                {reenactCard.contingencyTrigger ? <small>{reenactCard.contingencyTrigger}</small> : null}
                {reenactCard.contingencyEffect ? (
                  <span className="reenact-card__stamp-effect">
                    <CardDesc text={reenactCard.contingencyEffect} compress={false} />
                  </span>
                ) : null}
              </span>
            </>
          ) : null}
        </div>
      )}
      {engraveShow && (
        <div
          key={engraveShow.id}
          className="engrave-show"
          data-engrave-pile={engraveShow.pile}
          data-engrave-stage={engraveShow.stage}
          style={{
            '--engrave-from-x': `${engraveShow.fromX}px`,
            '--engrave-from-y': `${engraveShow.fromY}px`,
            '--engrave-scale': engraveShowScale(engraveShow.cards.length),
          } as CSSProperties}
          aria-hidden="true"
        >
          {engraveShow.cards.map(card => (
            <div
              key={card.key}
              className={`engrave-show__card${engraveShow.glowMs !== null ? ' is-augmenting' : ''}`}
              style={engraveShow.glowMs !== null ? { animationDuration: `${engraveShow.glowMs}ms` } : undefined}
            >
              <BattleCardVisual
                card={engraveShow.swapped ? card.after : card.before}
                detailsDisabled
                ariaHidden
              />
            </div>
          ))}
        </div>
      )}
      {/* Why: 山札補充 (discard → draw) の弧アーチ演出。fixed overlay で
          捨札中心 → 山札中心へ 110ms stagger で順次飛ばす。各 sprite は
          700ms で中間 +Y -80px の弧を描く。
          sprite は実際の <Card> (face-up) を表示し、hand と同じ視覚で
          「どのカードが reshuffle されたか」を見せる。 */}
      {reshuffleEntries.length > 0 && (
        <div className="reshuffle-overlay">
          {reshuffleEntries.map((e) => {
            const demo = toHandCardDemo(
              e.card,
              cardCatalog,
              state?.energy ?? 0,
            )
            return (
              <div
                key={e.id}
                className="reshuffle-sprite"
                style={{
                  '--rs-from-x': `${e.fromX}px`,
                  '--rs-from-y': `${e.fromY}px`,
                  '--rs-to-x': `${e.toX}px`,
                  '--rs-to-y': `${e.toY}px`,
                  '--rs-delay': `${e.delay}ms`,
                } as CSSProperties}
              >
                <BattleCardVisual card={demo} detailsDisabled ariaHidden />
              </div>
            )
          })}
        </div>
      )}
      {/* Why: 1 枚ドロー演出。山札アイコン中心 → 手札の予定 fan 位置へ
          DRAW_FLIGHT_MS で飛ぶ。reshuffle と同じ fixed overlay 構造。 */}
      {drawAnimEntries.length > 0 && (
        <div className="draw-overlay">
          {drawAnimEntries.map((e) => {
            const demo = toHandCardDemo(
              e.card,
              cardCatalog,
              state?.energy ?? 0,
            )
            return (
              <div
                key={e.id}
                className="draw-sprite"
                style={{
                  '--draw-from-x': `${e.fromX}px`,
                  '--draw-from-y': `${e.fromY}px`,
                  '--draw-to-x': `${e.toX}px`,
                  '--draw-to-y': `${e.toY}px`,
                  '--draw-rot': `${e.rot}deg`,
                } as CSSProperties}
              >
                <BattleCardVisual card={demo} detailsDisabled ariaHidden />
              </div>
            )
          })}
        </div>
      )}
      {/* カードの生成: 画面中央に生まれて、追加される場所へ飛ぶ。 */}
      {cardSpawnEntries.length > 0 && (
        <div className="draw-overlay card-spawn-overlay">
          {cardSpawnEntries.map((e) => (
            <div
              key={e.id}
              className={`card-spawn-sprite card-spawn-sprite--${e.pile}`}
              data-card-spawn={e.card.cardDefinitionId}
              style={{
                '--spawn-from-x': `${e.fromX}px`,
                '--spawn-from-y': `${e.fromY}px`,
                '--spawn-to-x': `${e.toX}px`,
                '--spawn-to-y': `${e.toY}px`,
                '--spawn-rot': `${e.rot}deg`,
                '--spawn-delay': `${e.delay}ms`,
              } as CSSProperties}
            >
              <BattleCardVisual
                card={toHandCardDemo(e.card, cardCatalog, state?.energy ?? 0)}
                detailsDisabled
                ariaHidden
              />
            </div>
          ))}
        </div>
      )}
      {!potionAim && !viewingReplay && (packOpen || needsSorting(displayedState.backpack)) && (
        <BackpackWindow battle tutorial={!!tutorial} bag={displayedState.backpack} initialId={aimedItem}
          potionUsesThisTurn={displayedState.potionUsesThisTurn}
          locked={primaryIsReady ? 'READY を解除してから操作してください' : interactionsDisabled ? '今は操作できません' : undefined}
          onClose={() => setPackOpen(false)} onUse={handleRequestPotion}
          onEdit={async edit => {
            if (tutorialRef.current && edit.action !== 'move') {
              tutorialRef.current.allow({ kind: 'discard-potion' })
              throw new Error('練習では薬を捨てずに緑のマスに戻そう。')
            }
            const result = await submitBackpackEdit(edit)
            if (!result) throw new Error('整理できません。最新の状態で再度お試しください。')
          }} />
      )}
      {potionAim && !interactionsDisabled ? (
        <PotionAimOverlay
          potionId={potionAim.potionId}
          from={potionAim.from}
          to={potionAim.to}
          tooltip={potionTooltipContent(
            potionAim.potionId,
            potionCatalog,
            displayedState.potionUsesThisTurn?.[potionAim.potionId] ?? 0,
            displayedState.backpack?.items.find(i => i.id === potionAim.itemId)?.brewed,
          )}
          startClient={potionAim.startClient}
          overTarget={aimTarget !== null}
          onMove={handlePotionAimMove}
          onPick={(x, y) => void handlePotionAimPick(x, y)}
          onCancel={cancelPotionAim}
        />
      ) : null}
      </div>
    </CardArtOwnerProvider>
    </CardArtHeroProvider>
  )
}

/**
 * 戦技・奥義のカットイン（2026-12-02 作り直し）。
 * 戦技: 斜めの帯が閃光とともに開き、流れる疾風線の上を顔絵が滑り込む。技名は打ち付けるように出る。
 * 奥義: 画面全体を暗くし、光の筋を背に、きれいな立ち絵が会話と同じ左の位置へ滑り込む。右に奥義名。
 */
function CharacterSkillCutin({ burst, rich }: { burst: CharacterSkillBurst; rich: boolean }) {
  const ultimate = burst.kind === 'ultimate'
  const { settings: { artTheme } } = usePresentationSettings()
  const [failed, setFailed] = useState(false)
  const cutin = ultimate && !failed ? heroCutin(burst.characterId, artTheme) : null
  const tactical = !ultimate && !failed ? tacticalPortraitHd(burst.characterId) : null
  const standing = ultimate ? heroStandingHd(burst.characterId) : null
  const sigil = burst.characterClass === 'Guardian' ? '◆'
    : burst.characterClass === 'Tactician' ? '⌖'
      : burst.characterClass === 'Enhancer' ? '♪' : '✦'
  return (
    <div
      className={[
        'character-skill-burst',
        `character-skill-burst--${burst.kind}`,
        `character-skill-burst--${burst.characterClass.toLowerCase()}`,
      ].join(' ')}
      data-character-id={burst.characterId}
      data-skill-kind={burst.kind}
      data-illustrated={cutin ? 'true' : undefined}
      style={{
        '--skill-burst-duration': `${burst.durationMs}ms`,
        '--skill-glow': heroUiGlow(burst.characterId),
      } as CSSProperties}
      role="status"
      aria-live="polite"
    >
      {rich && !cutin && <SkillSeal ultimate={ultimate} />}
      {ultimate ? <span className="character-skill-burst__rays" aria-hidden="true" /> : (
        <span className="character-skill-burst__slashes" aria-hidden="true"><i /><i /><i /></span>
      )}
      <span className="character-skill-burst__flash" data-presentation="flash" aria-hidden="true" />
      {cutin ? (
        <img className="character-skill-burst__art" src={cutin} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : <span
        className="character-skill-burst__portrait-wrap"
        aria-hidden="true"
        style={standing ? { bottom: `${actorBottom(heroStandingId(burst.characterId))}px` } : undefined}
      >
        <img
          className={`character-skill-burst__portrait${standing ? ' is-standing' : tactical ? ' is-hd' : ''}`}
          src={standing ?? tactical ?? burst.portrait}
          alt=""
          draggable={false}
          onError={(event) => {
            const img = event.currentTarget
            // 戦技・奥義の絵が読めなければ顔絵、顔絵も読めなければ既定の顔絵。
            if (tactical) { setFailed(true); return }
            if (standing && img.src.endsWith(standing)) { img.src = burst.portrait; img.classList.remove('is-standing'); return }
            if (!img.src.endsWith(DEFAULT_CHARACTER_PORTRAIT)) img.src = DEFAULT_CHARACTER_PORTRAIT
          }}
        />
      </span>}
      <span className="character-skill-burst__copy">
        <span className="character-skill-burst__kind">{ultimate ? '奥義' : '戦技'}</span>
        <span className="character-skill-burst__name">{burst.name}</span>
        <span className="character-skill-burst__bar" aria-hidden="true" />
      </span>
      <span className="character-skill-burst__sigil" aria-hidden="true">{sigil}</span>
    </div>
  )
}

/**
 * 戦闘の画面。パーティの戦闘では、操作するキャラを替えるたびに中身（BattleScreenInner）を作り直す。
 * 中身は「操作中の 1 人ぶん」として動くので、手札の演出などが前のキャラの物と混ざらない。
 * 1 人の戦闘では作り直しは起きない。
 */
export function BattleScreen(props: Props) {
  const { snapshot } = props
  // ルームのラン: 操作するキャラは自分の席に固定する（ダウン・CPU 中も、ほかのキャラへ替えない）。
  const roomMemberId = isRoomRun(snapshot.run) ? myMemberId(snapshot.run) : null
  const [control, setControl] = useState<{ id: string | null; seed: BattleStateDto | null }>(
    { id: roomMemberId, seed: null })
  const handleControl = useCallback((id: string, rawState: BattleStateDto) => {
    if (roomMemberId) return
    setControl({ id, seed: rawState })
  }, [roomMemberId])
  // 上のバー・絵などは、操作中のキャラ（メンバー ID = 参加者 ID）の中身で出す。
  const memberSnapshot = useMemo(
    () => control.id ? projectSnapshotToMember(snapshot, control.id) : snapshot,
    [snapshot, control.id])
  return (
    <BattleScreenInner
      key={control.id ?? 'host'}
      {...props}
      snapshot={memberSnapshot}
      controlledParticipantId={control.id}
      initialBattleState={control.seed}
      onControlParticipant={handleControl}
    />
  )
}
