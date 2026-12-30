export type AccountDto = {
  id: string
  createdAt: string
  hasPassword?: boolean
  /** 作成・ログインの応答にだけ入る。 */
  token?: string | null
}

export type CardInstanceDto = {
  id: string
  upgraded: boolean
  /** 刻印されたカードだけ付く、刻印込みの説明文（無ければカード図鑑の説明文を使う）。 */
  description?: string | null
  upgradedDescription?: string | null
}

export type MerchantOfferDto = {
  kind: string
  id: string
  price: number
  sold: boolean
}

export type MerchantTradeItem = {
  kind: 'card' | 'relic' | 'potion'
  id: string
  price: number
}

export type MerchantTradeDto = MerchantTradeItem & {
  tradeId: string
  recipientId: string | null
  expiresAt: string
}

export type MerchantInventoryDto = {
  trades?: MerchantTradeDto[]
  cards: MerchantOfferDto[]
  relics: MerchantOfferDto[]
  potions: MerchantOfferDto[]
  discardSlotUsed: boolean
  discardPrice: number
}

export type EventChoiceSnapshotDto = {
  label: string
  conditionSummary: string | null
  conditionMet: boolean
  resultMessage: string
  /** 選ぶ時に送る番号（隠された選択肢があっても元の番号）。古いサーバーでは無い。 */
  index?: number
}

/** デッキから選ぶ保留（削除・強化・複製・変化）。 */
export type EventCardSelectionDto = {
  operation: 'remove' | 'upgrade' | 'duplicate' | 'transform' | 'engrave'
  count: number
  prompt: string
  candidates: {
    deckIndex: number
    cardId: string
    upgraded: boolean
    description?: string | null
    upgradedDescription?: string | null
  }[]
}

/** レリックを選ぶ保留（lose=true なら手放すもの）。 */
export type EventRelicSelectionDto = {
  lose: boolean
  prompt: string
  relicIds: string[]
}

export type EventInstanceDto = {
  eventId: string
  name: string
  /** 今の本文（多段イベントでは差し替わる）。 */
  startMessage: string
  choices: EventChoiceSnapshotDto[]
  chosenIndex: number | null
  /** 選んだ後の結果文（確率分岐の結果を含む）。 */
  resultMessage?: string | null
  pendingCardSelection?: EventCardSelectionDto | null
  pendingRelicSelection?: EventRelicSelectionDto | null
  /** 背景画像の ID（省略時はイベント ID）。 */
  backgroundId?: string | null
  /** パーティで 1 つの答えにそろえるイベントか（戦闘が始まるかもしれない選択肢がある。全員の票がそろうと確定する）。 */
  sharedDecision?: boolean
  /** このメンバーが入れた票（選択肢の番号）。 */
  voteIndex?: number | null
}

export type AudioSettingsDto = {
  schemaVersion: number
  master: number
  bgm: number
  se: number
  voice: number
}

export type TileKind =
  | 'Start'
  | 'Enemy'
  | 'Elite'
  | 'Rest'
  | 'Merchant'
  | 'Treasure'
  | 'Event'
  | 'Unknown'
  | 'Boss'

// Returned = 層をクリアした所で帰った（途中帰還）。
export type RunProgress = 'InProgress' | 'Cleared' | 'GameOver' | 'Abandoned' | 'Returned'

export type BattleOutcome = 'Pending' | 'Victory'
export type CardRewardStatus = 'Pending' | 'Claimed' | 'Skipped'

export type PlaceholderEnemyInstanceDto = {
  enemyDefinitionId: string
  name: string
  imageId: string
  currentHp: number
  maxHp: number
  currentMoveId: string
}

export type BattlePlaceholderStateDto = {
  encounterId: string
  /** 戦いの区分。背景と、ルージュの広告の出し分けに使う。省略した時は、マスの種類と敵から決める（presentation/kyoshokuScene.ts）。 */
  encounterTier?: EnemyTier | null
  enemies: PlaceholderEnemyInstanceDto[]
  outcome: BattleOutcome
}

export type RewardStateDto = {
  gold: number
  goldClaimed: boolean
  potionId: string | null
  potionClaimed: boolean
  cardChoices: string[]
  cardStatus: CardRewardStatus
  relicId: string | null
  relicClaimed: boolean
  isBossReward: boolean
  rerollUsed: boolean       // Phase 10.6.B T7
  rerollAvailable: boolean  // Phase 10.6.B T7: server-derived capability flag
  /** サモンカード（倒した敵が落とした物。別枠）。落ちなかった時は null。古いサーバーでは無い。 */
  summonCardId?: string | null
  summonCardClaimed?: boolean
  /** カードの候補を引いたプール（Mixed = クラスとユニバーサルの両方）。古いサーバーでは無い（Class として扱う）。 */
  cardPoolKind?: 'Class' | 'Universal' | 'Mixed'
  /** 報酬の出所。カードパックの表紙を選ぶのに使う。古いサーバーでは無い（Battle として扱う）。 */
  source?: 'Battle' | 'Elite' | 'Boss' | 'Event' | 'Treasure'
}

export type ActStartRelicChoiceDto = {
  relicIds: string[]
}

export type RunResultCardDto = {
  id: string
  upgraded: boolean
}

export type RunResultJourneyEntryDto = {
  act: number
  nodeId: number
  kind: TileKind
  resolvedKind: TileKind | null
}

export type RunResultDto = {
  schemaVersion: number
  accountId: string
  runId: string
  outcome: RunProgress
  actReached: number
  nodesVisited: number
  playSeconds: number
  characterId: string
  finalHp: number
  finalMaxHp: number
  finalGold: number
  finalDeck: RunResultCardDto[]
  finalRelics: string[]
  endedAtUtc: string
  seenCardBaseIds: string[]
  acquiredRelicIds: string[]
  acquiredPotionIds: string[]
  encounteredEnemyIds: string[]
  journeyLog: RunResultJourneyEntryDto[]
  /** このランから持ち帰ったサモンカード（クリア・途中帰還の時だけ）。古い記録には無い。 */
  broughtBackSummonCardIds?: string[]
  /** 倒れた旅の、最後に負けた遭遇（編成）の ID。倒れていない旅・古い記録は null か、無い。 */
  defeatedEncounterId?: string | null
}

export type RunHistoryDto = RunResultDto[]

export type RunStateDto = {
  schemaVersion: number
  currentAct: number
  firstAct?: { id: string; name: string }
  /** 今の層の景色の ID（'neon-ruins' = 虚飾の廃都。presentation/kyoshokuFoes.ts の KYOSHOKU_PATTERN）。無ければ、今までどおり層の番号と firstAct で決める。 */
  sceneryId?: string | null
  currentNodeId: number
  visitedNodeIds: number[]
  unknownResolutions: Record<number, TileKind>
  characterId: string
  currentHp: number
  maxHp: number
  gold: number
  deck: CardInstanceDto[]
  backpack: BackpackDto
  activeBattle: BattlePlaceholderStateDto | null
  activeReward: RewardStateDto | null
  activeMerchant: MerchantInventoryDto | null
  activeEvent: EventInstanceDto | null
  /** イベント等で得た、ラン中ずっと続く能力値の補正。 */
  statBonuses?: { attack: number; defense: number; energy: number; draw: number }
  /** 次の戦闘に持ち越す効果の説明。 */
  pendingBattleEffects?: string[]
  /** この層の「？」マスの中身が見えているか。 */
  unknownRoomsRevealed?: boolean
  /** 今の能力値（キャラの初期値 + レリック + イベントの補正）。 */
  heroStats?: { attack: number; defense: number; energyPerTurn: number; drawPerTurn: number } | null
  activeRestPending: boolean
  activeRestCompleted: boolean
  relics: string[]
  playSeconds: number
  progress: RunProgress
  savedAtUtc: string
  activeActStartRelicChoice: ActStartRelicChoiceDto | null
  restHealPreview?: RestHealPreviewDto | null
  hostMemberId?: string
  partyMembers?: RunPartyMemberStateDto[]
  /** ルームのランの時だけ付く（席・行き先の票など）。 */
  room?: RoomRunDto | null
}

/** ルームのランの席。 */
export type RoomRunSeatDto = {
  memberId: string
  accountId: string
  connected: boolean
}

/**
 * ルームのランで、ランの状態と一緒に届く物。myMemberId は問い合わせた人の席（その人が操作できる唯一のメンバー）。
 * destinationVotes はメンバー → 行き先のマス。hostGraceEndsAtUtc はホストが切れている時の、ランが終わる期限。
 */
export type RoomRunDto = {
  code: string
  myMemberId: string
  hostAccountId: string
  seats: RoomRunSeatDto[]
  destinationVotes: Record<string, number>
  hostGraceEndsAtUtc: string | null
}

export type RunPartyMemberStateDto = {
  memberId: string
  slotIndex: number
  characterId: string
  controlMode: 'Human' | 'Cpu'
  currentHp: number
  maxHp: number
  gold: number
  deck: CardInstanceDto[]
  backpack: BackpackDto
  relics: string[]
  activeReward: RewardStateDto | null
  activeMerchant: MerchantInventoryDto | null
  activeEvent: EventInstanceDto | null
  activeRestPending: boolean
  activeRestCompleted: boolean
  activeActStartRelicChoice: ActStartRelicChoiceDto | null
  restHealPreview: RestHealPreviewDto | null
  discardUsesSoFar: number
  /** このメンバーの今の能力値（初期値 + レリック + イベントの補正）。 */
  heroStats?: { attack: number; defense: number; energyPerTurn: number; drawPerTurn: number } | null
}

export type RestHealPreviewDto = {
  currentHpBefore: number
  maxHpBefore: number
  basePercent: number
  baseHealAmount: number
  passiveBonusAmount: number
  currentHpAfter: number
  maxHpAfter: number
  /** デッキのサモンカードの、休む前と後の HP（デッキの並び順。満タンで変わらないカードも入る）。前の版のサーバーの返事には無い。 */
  summonCards?: RestSummonHealDto[]
}

export type RestSummonHealDto = { deckIndex: number; hpBefore: number; hpAfter: number; maxHp: number }

export type MapNodeDto = {
  id: number
  row: number
  column: number
  kind: TileKind
  outgoingNodeIds: number[]
  /** そのマスの戦いの場（BattleFieldDto の id と同じ値）。入る前に分かる時だけ。無ければ、地図に何も出さない。 */
  fieldId?: string | null
}

export type MapDto = {
  startNodeId: number
  bossNodeId: number
  nodes: MapNodeDto[]
}

export type RunSnapshotDto = {
  run: RunStateDto
  map: MapDto
}

export type BestiaryDto = {
  schemaVersion: number
  discoveredCardBaseIds: string[]
  discoveredRelicIds: string[]
  discoveredPotionIds: string[]
  encounteredEnemyIds: string[]
  allKnownCardBaseIds: string[]
  allKnownRelicIds: string[]
  allKnownPotionIds: string[]
  allKnownEnemyIds: string[]
  playerCharacters: BestiaryCharacterDto[]
  allyCharacters: BestiaryCharacterDto[]
  /** ランから持ち帰ったサモンカード（手に入れた順。同じ物も 1 枚ずつ）。古いサーバーでは無い。 */
  summonCollection?: string[]
  /**
   * コレクションの札を、次の旅へ持ち込めるか（summonCollection と同じ順・同じ枚数。持ち込めない時は reason に訳）。
   * 持ち込みを受け付けないサーバーでは無い（api/summonCarry.ts）。
   */
  summonCarryOptions?: { cardId: string; canCarry: boolean; reason: string | null }[]
}

export type BestiaryCharacterDto = {
  id: string
  name: string
  kind: 'player' | 'ally'
  maxHp: number
  imageId: string | null
  heightTier: number
  lifetimeTurns: number | null
  isDiscovered: boolean
  description: string
  traitDescription: string
  actions: BestiaryCharacterActionDto[]
  summonCards: BestiarySummonCardDto[]
  characterClass?: import('./catalog').CharacterClass | null
  /** 特性名と書式付き効果文（[K:..]/[S:..] マーカー入り）。 */
  traitName?: string | null
  traitEffects?: string | null
  classTraitName?: string | null
  classTraitEffects?: string | null
  /** 操作キャラの初期デッキ（カード ID。重複あり）。 */
  deck?: string[] | null
  /** エナジー（ターン開始時の規定値）。 */
  energyPerTurn?: number
  /** ドロー（ターン開始時の枚数）。 */
  drawPerTurn?: number
  attack?: number
  defense?: number
  /** false = 準備中の操作キャラ（まだ遊べない。初期デッキは非公開で、空で届く）。 */
  playable?: boolean
}

export type BestiaryCharacterActionDto = {
  category: string
  name: string
  description: string
  energyCost: number
  comboGaugeCost: number
}

export type BestiarySummonCardDto = {
  id: string
  name: string
  rarity: number
  cardType: string
  cost: number | null
  description: string
  upgradedDescription: string | null
  poolClass?: import('./catalog').CardPoolClass | null
}

// ===== Phase 10.3-MVP Battle DTOs =====
// 注意: 旧来の `BattleStateDto` は Task 0 で `BattlePlaceholderStateDto` にリネーム済み。
// ここでの新 `BattleStateDto` は Phase 10.3-MVP の本格バトル用。

export type BattlePhase = 'PlayerInput' | 'PlayerAttacking' | 'EnemyAttacking' | 'Resolved'
export type BattleOutcomeKind = 'Pending' | 'Victory' | 'Defeat'
export type ActorSide = 'Ally' | 'Enemy'
export type BattleEventKind =
  | 'BattleStart' | 'TurnStart' | 'PlayCard'
  | 'AttackFire' | 'DealDamage' | 'GainBlock' | 'BlockSpent'
  | 'ActorDeath' | 'EndTurn' | 'BattleEnd'
  | 'ApplyStatus' | 'RemoveStatus' | 'PoisonTick'
  | 'Heal' | 'Draw' | 'Discard' | 'Upgrade' | 'Exhaust'
  | 'GainEnergy' | 'Summon' | 'UsePotion'
  | 'UseCharacterSkill' | 'ComboGaugeChanged'
  | 'ModifyCardCost'
  // Phase 10.5.F: engine 新 actions
  | 'AddCard' | 'RecoverFromDiscard' | 'RecoverFromExhaust' | 'GainMaxEnergy'
  | 'ParticipantReadyChanged' | 'ResolutionStarted'
  | 'ContingencyArmed' | 'ContingencyTriggered' | 'ContingencyResolved'
  | 'FinisherResolved' | 'ReenactCardEffects' | 'CoverBlockSpent'
  | 'CharacterTraitTriggered' | 'Shuffle'
  | 'GainAttack'
  /** カード制御の敵が予約したカードの実行を始めた（cardId = カード定義 ID）。 */
  | 'EnemyCardAction'
  /** キャラの位相が変わった（note = 前->後:理由）。 */
  | 'PhaseChanged'
  /** カードに後付け能力が足された（targetInstanceId = カード、note = キーワード:後の数）。 */
  | 'CardAugmented'
  /** 攪乱で行動（カード 1 枚・技 1 回）が失敗した（casterInstanceId、cardId、amount = 失敗率%）。 */
  | 'ActionFailed'
  /** 登場時行動のカードを使った（casterInstanceId、card = 表示用の写し。説明の一行目に [K:opening]）。 */
  | 'OpeningAction'
  // ターン終了時の手札整理（piles に整理後の手札などが付く）。
  | 'HandDiscarded'
  /** 現在コンボが 0 に戻された（カース「断絶」など。targetInstanceId = 戻されたキャラ）。 */
  | 'ComboReset'
  /** 代償で手札を 1 枚除外した（cardId = 除外したカード、note = curse ならカースから）。 */
  | 'SacrificePaid'
  // 虚飾の廃都（2026-12-31〜。古いサーバーは送らない）。
  /**
   * 帯電が増えた。targetInstanceId = 増えた本人、amount = 増えた数（蓄電 1 つにつき 1 件。まとめない）。
   * source.kind = CardEffect（蓄電。cardId = 引いたカードの定義 ID、source.instanceId = その個体）／ Field（場）。note = engraved なら刻印の蓄電。
   */
  | 'ChargeGained'
  /** 放電で帯電を払った（targetInstanceId = 払った本人、amount = 払った数）。足りずに不発の時は amount = 0、note = short:<足りない数>（画面には出さず、記録にだけ残す）。 */
  | 'ChargeSpent'
  /** 自分の札に蓄電を刻んだ（casterInstanceId = 刻んだ本人、amount = 刻んだ枚数、note = drawPile / discardPile）。 */
  | 'ChargeEngraved'

export type IntentDto = {
  /** 通常攻撃 (single) の予定ダメージ。 */
  attackSingle: number | null
  /** ランダム攻撃 (random) の予定ダメージ。 */
  attackRandom: number | null
  /** 全体攻撃 (all) の予定ダメージ。 */
  attackAll: number | null
  /** 全 scope を合計した攻撃回数。 */
  attackHits: number | null
  /** single の攻撃回数。 */
  attackSingleHits: number | null
  /** random の攻撃回数。 */
  attackRandomHits: number | null
  /** all の攻撃回数。 */
  attackAllHits: number | null
  /** block 予定値。 */
  block: number | null
  hasBuff: boolean
  hasDebuff: boolean
  hasHeal: boolean
  /** このターンに放電で払う帯電の合計（0・省略 = 放電しない）。攻撃の予定ダメージは、放電の分を含めた合計で送る。 */
  dischargeAmount?: number | null
  /** このターンに、自分の札へ蓄電を刻む枚数（0・省略 = 刻まない）。 */
  engravedCards?: number | null
}

export type CombatActorDto = {
  instanceId: string
  definitionId: string
  side: ActorSide
  slotIndex: number
  currentHp: number
  maxHp: number
  blockDisplay: number
  /** Number of Block.Add calls still contributing Dexterity retroactively. */
  blockAddCount?: number
  /** Raw Block sum before Dexterity; present on current servers. */
  blockRawSum?: number | null
  /** 位相の倍率を入れないブロック量（blockDisplay は倍率を入れた、実際に防ぐ量）。旧サーバーでは省略。 */
  blockBase?: number
  /** 確定したブロック（攻撃を受けた後の残り・持ち越し。守勢も位相の倍率も掛からない）。旧サーバーでは省略。 */
  blockFixed?: number
  nextAttackBlockLimit?: number
  blockReserve?: number
  preserveBlockThisTurn?: boolean
  attackSingleDisplay: number
  attackRandomDisplay: number
  attackAllDisplay: number
  statuses: Record<string, number>
  /** Status ids in acquisition order; newly gained statuses are appended. */
  statusOrder?: string[] | null
  /** 帯電（0 以上）。状態ではないので statuses には入れない。省略 = 帯電の仕組みの無いサーバー（何も出さない）。 */
  charge?: number | null
  /** ターンの終わりの落雷で減る HP の見込み（敵のアタックとブロックの後）。省略した時は、画面が今見えている数から出す（v2/battle/charge.ts）。 */
  lightningHpLoss?: number | null
  /** 本人の山札・捨札・手札にある、蓄電を刻んだ枚数（行動確認に出す）。 */
  engravedCharge?: { drawPile: number; hand: number; discardPile: number } | null
  /** 位相（none = なし、calm = 静、motion = 動）。旧サーバーでは省略。 */
  phase?: 'none' | 'calm' | 'motion'
  /** 基礎攻撃力・基礎守備力（攻勢・守勢は含まない）。旧サーバーでは省略。 */
  attackPower?: number
  defensePower?: number
  currentMoveId: string | null
  remainingLifetimeTurns: number | null
  associatedSummonHeldInstanceId: string | null
  intent: IntentDto | null
  /** 操作する主人公によって異なる場合だけ、サーバーで計算した敵の予告。 */
  intentByMember?: Record<string, IntentDto>
  /** 敵のゲージ（計画後の残量）と上限。味方・旧Move敵は null/省略。 */
  gauge?: number | null
  gaugeMax?: number | null
  /** 敵の戦技・奥義（持たない敵は null/省略。読むのは v2/battle/foeSkills.ts）。 */
  tacticalSkill?: EnemySkillDto | null
  ultimateSkill?: EnemySkillDto | null
}

/**
 * 敵の戦技・奥義 1 件（サーバーの EnemySkillDto そのまま。戦闘の enemies[] と図鑑の両方で同じ形）。
 * triggerKind = gauge は gaugeCost 分のゲージで使用、turnCycle は periodTurns ターンごとに使用。
 * planned = このターンに予約済み（強調表示はこれ）、ready = 今のゲージで支払える。
 * nextTurn / turnsRemaining は周期型だけ（予約中は現在ターンと 0）。図鑑では planned/ready/nextTurn/turnsRemaining は null。
 */
export type EnemySkillDto = {
  name: string
  description: string
  triggerKind: 'gauge' | 'turnCycle'
  /** 「ゲージ4で使用」「3ターンごとに使用」などの生成文。 */
  triggerText: string
  gaugeCost: number | null
  periodTurns: number | null
  firstTurn: number | null
  effects: EnemySkillEffectDto[]
  planned: boolean | null
  ready: boolean | null
  nextTurn: number | null
  turnsRemaining: number | null
  /** 条件：〇〇。を満たさない時の理由（「エナジーがあと1足りない」）。満たしている・条件が無い時は null か省略。 */
  unmetReason?: string | null
  /** 封印などで、今は使えない。 */
  sealed?: boolean | null
}

export type EnemySkillEffectDto = {
  action: string
  scope: string
  side: string | null
  amount: number
  amountSource: string | null
  amountScalePercent: number | null
  statusChanges: { name: string; amount: number }[]
}

export type PackPosition = { x: number; y: number; rotation?: number }
export type PackItem = {
  id: number
  definitionId: string
  position: PackPosition | null
  shape: string
  origin: 'Stored' | 'Event' | 'Merchant' | 'Reward' | 'RewardCard' | 'Purchased'
  card?: CardInstanceDto | null
  consumable: boolean
  brewed?: boolean
}
export type BackpackDto = {
  width: number
  height: number
  items: PackItem[]
  cards?: Record<number, BattleCardInstanceDto>
  restrictions?: Record<number, string | null>
  targets?: Record<number, ActorSide | null>
  recipes?: Record<number, Record<number, { resultId: string | null; copy: boolean; draw: boolean }>> | null
  canDrawPotions?: boolean
  brewingBlocked?: boolean
}
export type PackEdit =
  | { action: 'mix'; itemId: number; secondItemId: number }
  | { action: 'move'; itemId: number; position: PackPosition | null }
  | { action: 'close'; confirmed: number[]; rewardCardId?: number }
  | { action: 'reselect' | 'use' | 'addToHand'; itemId: number }
  | { action: 'chooseCard'; cardId: string }

export type BattleCardInstanceDto = {
  consumable?: boolean
  instanceId: string
  cardDefinitionId: string
  isUpgraded: boolean
  /** Acquisition class used by the canonical card frame; null for mate/token cards. */
  poolClass?: import('./catalog').CardPoolClass | null
  /** Card definition cost used exclusively for combo chaining. */
  originalCost: number | null
  /** Authoritative cost payable in the DTO's current zone/context. */
  currentCost: number | null
  /** Core判定: このカードの使用でコンボが継続するか。 */
  comboReductionEligible?: boolean
  /** Core判定: このカードを使うとコンボ自体が継続するか。 */
  comboContinues?: boolean
  /** 継続バフを消費せずコンボ継続できる時だけカード外周オーラを表示する。 */
  comboRingHighlighted?: boolean
  wildDisabled?: boolean
  /** True when a per-turn effect limit on this card has been exhausted. */
  cardUsageLimitReached?: boolean
  /** Core判定: 状態変化によって現在このカードを使用できない。 */
  cardPlayRestricted?: boolean
  cardPlayRestrictionReason?: string | null
  /** 「条件：〇〇。」を満たさない時の理由（「エナジーがあと1足りない」）。満たしている・条件が無い時は null か省略。この時は cardPlayRestricted も true の想定。 */
  conditionUnmetReason?: string | null
  /** 「nターンに1度だけ使用可能」の、次に使えるまでのターン数。0・省略 = 待たなくてよい。 */
  turnsUntilUsable?: number | null
  /** Ordered Core-authored explanation of every active cost influence. */
  costChanges?: CardCostChangeDto[] | null
  /** True only while this card is armed and waiting in the normal Exhaust pile. */
  isContingencyArmed?: boolean
  /** Authoritative Japanese trigger label, for example `3コンボ達成時`. */
  contingencyTriggerText?: string | null
  /** ターン終了時に手札へ残る（待機・自己保持）。ドロー演出で引き直しと区別する。 */
  retainsAtTurnEnd?: boolean
  /** Compatibility alias: currentCost when it differs from originalCost. */
  costOverride: number | null
  /**
   * Phase 10.5.C: hero (caster) の statuses を反映した description。
   * 戦闘外 (catalog 等) では null。Client は null なら catalog の description にフォールバック。
   */
  adjustedDescription: string | null
  /**
   * Phase 10.5.C: 強化版の context 反映後 description。
   * IsUpgradable でない、または context 不要なら null。
   */
  adjustedUpgradedDescription: string | null
}

/** 防御者ごとに、補充後・消費前の値と実消費を記録。かばう・護衛の damage は肩代わりする残りの値。 */
export type BlockImpactDto = {
  kind: 'Guard' | 'JustGuard' | null
  damage: number
  block: number
  consumed: number
}

export type BattleEventDto = {
  kind: BattleEventKind
  order: number
  casterInstanceId: string | null
  targetInstanceId: string | null
  amount: number | null
  cardId: string | null
  note: string | null
  /** Combo count immediately after this card play, before a Finisher resets it. */
  comboCountAfter?: number | null
  /** この記録の直後の手札など（残光・伏策の途中やターン終了の手札整理で、手札が動いた時だけ付く）。 */
  piles?: BattlePileSnapshotDto | null
  /** DealDamage の対象自身がBlockで吸収した量。護衛者分はCoverBlockSpent。 */
  blockedAmount: number | null
  /** 同じ論理ヒットを共有するイベントの 0 始まり番号。 */
  hitIndex: number | null
  /** 攻撃・毒・固定ダメージなど、ダメージ計算ルールの区分。 */
  damageType?: string | null
  /** カード、敵行動、召喚など、この効果を発生させた出所。 */
  source?: CombatSourceDto | null
  /** 反射などで派生した効果を、最初の原因まで遡るための決定的な列。 */
  causeChain?: DamageCauseFrameDto[] | null
  /** Blockと過剰ダメージを除き、対象のHPを実際に減らした量。 */
  actualHpLoss?: number | null
  /** 残りHPを超えた分。 */
  overkill?: number | null
  /** ダメージが0でも、対象へヒット自体が成立したか。 */
  hitLanded?: boolean | null
  classTraitNotice?: string | null
  blockImpact?: BlockImpactDto | null
  /** Exact effect-only card face for Reprise/Afterimage presentation. */
  card?: BattleReplayCardDto | null
}

export type CardCostChangeDto = {
  kind: 'fixed' | 'modifier' | 'status' | 'combo' | 'trait' | 'unknown'
  /** Replacement cost for fixed; signed delta for every other kind. */
  value: number
  sourceId: string | null
  sourceName: string | null
}

export type CombatSourceDto = {
  kind: string
  /** 所有者が存在しない環境・旧データではnull。プレイヤー0へ誤帰属させない。 */
  ownerSlot: number | null
  ownerInstanceId: string | null
  actorInstanceId: string | null
  definitionId: string | null
  instanceId: string | null
  moveId: string | null
  effectIndex: number | null
  scope: string | null
}

export type DamageCauseFrameDto = {
  depth: number
  damageType: string
  source: CombatSourceDto
  hitIndex: number | null
  cause: string
}

/**
 * Phase 10.5.M2-Choose: choose modal の表示中の保留状態。
 * pile=hand なら手札 UI、それ以外 (draw/discard) はリスト UI で選択させる。
 */
export type PendingChoiceDto = {
  action:
    | 'discard'
    | 'exhaustCard'
    | 'upgrade'
    | 'recoverFromDiscard'
    | 'recoverFromExhaust'
    | 'modifyCardCost'
  pile: 'hand' | 'draw' | 'discard' | 'exhaust'
  count: number
  candidateInstanceIds: string[]
}

export type PendingCardPlayDto = {
  cardInstanceId: string
  effectIndex: number
  choice: PendingChoiceDto
}

export type BattleStateDto = {
  /** 戦いの場（雷雨・サーチライト）。場が無い戦い・古いサーバーは null か省略。 */
  field?: BattleFieldDto | null
  /**
   * 画面だけが付ける印（サーバーは送らない）: パーティの戦闘で、直下の手札などを誰の内容に写したか。
   * 付いていれば、その参加者を「操作中のキャラ」として扱う。
   */
  controlledParticipantId?: string
  turn: number
  phase: BattlePhase
  outcome: BattleOutcomeKind
  allies: CombatActorDto[]
  enemies: CombatActorDto[]
  targetAllyIndex: number | null
  targetEnemyIndex: number | null
  energy: number
  /** Amount added at the start of each turn; this is not a holding cap. */
  energyPerTurn: number
  drawPile: BattleCardInstanceDto[]
  hand: BattleCardInstanceDto[]
  discardPile: BattleCardInstanceDto[]
  exhaustPile: BattleCardInstanceDto[]
  summonHeld: BattleCardInstanceDto[]
  powerCards: BattleCardInstanceDto[]
  comboCount: number
  maxComboThisTurn: number
  comboGauge: number
  usedCharacterSkillIdsThisTurn: string[]
  characterSkillUsesThisTurn?: Record<string, number>
  skillRestrictions?: Record<string, string> | null
  /** 「条件：〇〇。」を満たさない戦技・奥義の理由（'tactical' / 'ultimate' → 「エナジーがあと1足りない」）。満たしている物は入れない。 */
  characterSkillUnmetReasons?: Record<string, string> | null
  /** 「nターンに1度」の戦技・奥義が、使えるまであと何ターンか（'tactical' / 'ultimate' → 1 以上。使える物は 0 か、入れない）。 */
  characterSkillTurnsUntilUsable?: Record<string, number> | null
  lastPlayedOrigCost: number | null
  nextCardComboFreePass: boolean
  ownedRelicIds: string[]
  backpack: BackpackDto
  potionUsesThisTurn?: Record<string, number>
  encounterId: string
  /** Phase 10.5.M2-Choose: choose 中なら non-null。modal を表示。 */
  pendingCardPlay: PendingCardPlayDto | null
  /** True while 封印 prevents tactical and ultimate skills. */
  characterSkillsRestricted?: boolean
  /** Monotonic command revision used by participant-aware battle commands. */
  actionRevision?: number
  /** Independent card/resource state for the human and card-controlled allies. */
  participants?: BattleParticipantDto[]
  /** カード制御の敵のカード資源の概要（行動再生の入口・開発確認用）。 */
  enemyParticipants?: EnemyParticipantSummaryDto[]
  /** Latest Finisher record owned by the primary participant, if one is saved. */
  finisherRecord?: FinisherRecordDto | null
  /** The first card after 連環 continues the combo at full cost. */
  comboCarryoverPending?: boolean
  /** このターンに使用したカード（使用順）。プレイ履歴表示用。 */
  playHistoryThisTurn?: FinisherRecordCardDto[]
  /** 戦闘の判断支援（このターンに受けるアタック・倒せる敵の見立て）。古いサーバーでは無い（画面は、敵の頭上の予告の合計で代わりにする）。 */
  outlook?: BattleOutlookDto | null
}

/**
 * 戦いの場。id = 'thunderstorm'（雷雨）／ 'searchlight'（サーチライト）。画面の名前と文は id から出す（components/CardDesc.tsx の FIELD_DEFS）。
 * 知らない id の時だけ、name と description をそのまま出す。
 */
export type BattleFieldDto = {
  id: string
  name?: string | null
  description?: string | null
  /** サーチライト: 次に標的が付く相手（現在HPが最多。同率は全員）。省略した時は、画面が今見えている HP から出す（v2/battle/battleField.ts）。 */
  nextTargetInstanceIds?: string[] | null
}

/** 戦闘の判断支援の値（Core が、本番の解決と同じ計算で求める。画面では計算しない。読むのは v2/battle/outlook.ts）。 */
export type BattleOutlookDto = {
  allies: BattleOutlookAllyDto[]
  enemies: BattleOutlookEnemyDto[]
}

/** 味方 1 人が、このターンに受けるアタックの見立て。 */
export type BattleOutlookAllyDto = {
  instanceId: string
  /** この味方に当たると決まっているアタックの合計（単体の相手・かばう・護衛の肩代わりを解決した後。ブロック・バリアで防ぐ前）。ランダムの分は含まない。 */
  incomingTotal: number
  /** だれに当たるかが決まっていない、ランダムなアタックの分（incomingTotal には含まない）。 */
  incomingRandomTotal: number
  /** アタックの回数。 */
  hits: number
  /** 今のブロック・バリアで防いだ後の、HP の減りの見込み。 */
  hpLossAfterBlock: number
  /** ジャストガードまでに足りないブロックの量（0 = 今のブロックでジャストガードになる）。出せない時は null。 */
  justGuardShortfall?: number | null
  /** 見立てに入っていない物がある（敵がこれから引くカード・ランダムな効果など）。値は確定ではない。 */
  hasUncertain: boolean
}

/** 敵 1 体の見立て。 */
export type BattleOutlookEnemyDto = {
  instanceId: string
  /** 今予約しているアタックを解決すると、この敵を倒せる。 */
  killableByReserved: boolean
  /**
   * 見ている人が今予約しているアタックで減る、この敵の HP の見込み（自分の分だけ。ランダムな分は 0 として数える。今の HP が上限）。
   * 古いサーバーでは無い（画面は、無い・0 の時は何も出さない）。画面の「HP-N」は、これだけで決める（killableByReserved は見ない）。
   */
  reservedHpLoss?: number
  /** この敵のアタックの合計（補正を入れた後）と、補正を入れる前の値。違えば、増えている・減っている。 */
  attackTotal: number
  attackBaseTotal: number
}

export type FinisherRecordCardDto = {
  /** Stable ordering/key even if the same physical card was reused in one combo. */
  playSequence: number
  card: BattleReplayCardDto
}

export type FinisherRecordDto = {
  afterimageStacks: number
  cards: FinisherRecordCardDto[]
  /** Planned values against the selected enemy; target mitigation and random outcomes are excluded. */
  plannedAfterimageIntent: IntentDto | null
  /** null when 残光 is inactive; false when Core cannot determine an exact preview. */
  isPlannedAfterimageIntentAvailable: boolean | null
  /** 終撃が保存した記録なら true。false（最後のアタックの通常保存）は UI で強調しない。 */
  savedByFinisher?: boolean
}

export type BattleParticipantControllerKind = 'Human' | 'Cpu'

/** Card/resources owned by one independently controlled combat actor. */
export type EnemyParticipantSummaryDto = {
  participantId: string
  actorInstanceId: string
  energy: number
  handCount: number
  drawPileCount: number
  discardPileCount: number
  exhaustPileCount: number
  /** ターン開始時のエナジーの規定値・ドロー枚数。旧サーバーでは省略。 */
  energyPerTurn?: number
  drawPerTurn?: number
}

export type BattleParticipantDto = {
  /** 味方選択から決まるかばう先（出力専用）。allies[].instanceId と照合。 */
  guardTargetInstanceId?: string | null
  participantId: string
  actorInstanceId: string
  controllerKind: BattleParticipantControllerKind
  ownerPlayerSlot: number | null
  characterId: string
  targetAllyIndex: number | null
  targetEnemyIndex: number | null
  energy: number
  energyPerTurn: number
  drawPerTurn: number
  drawPile: BattleCardInstanceDto[]
  hand: BattleCardInstanceDto[]
  discardPile: BattleCardInstanceDto[]
  exhaustPile: BattleCardInstanceDto[]
  summonHeld: BattleCardInstanceDto[]
  powerCards: BattleCardInstanceDto[]
  comboCount: number
  maxComboThisTurn: number
  comboGauge: number
  lastPlayedOrigCost: number | null
  nextCardComboFreePass: boolean
  wildUsedInCurrentCombo: boolean
  usedCharacterSkillIdsThisTurn: string[]
  characterSkillUsesThisTurn: Record<string, number>
  skillRestrictions?: Record<string, string> | null
  /** 「条件：〇〇。」を満たさない戦技・奥義の理由（'tactical' / 'ultimate' → 「エナジーがあと1足りない」）。満たしている物は入れない。 */
  characterSkillUnmetReasons?: Record<string, string> | null
  /** 「nターンに1度」の戦技・奥義が、使えるまであと何ターンか（'tactical' / 'ultimate' → 1 以上。使える物は 0 か、入れない）。 */
  characterSkillTurnsUntilUsable?: Record<string, number> | null
  cardUsesThisTurn: Record<string, number>
  cardUseLockedThisTurn: boolean
  ownedRelicIds: string[]
  backpack: BackpackDto
  potionUsesThisTurn: Record<string, number>
  pendingCardPlay: PendingCardPlayDto | null
  characterSkillsRestricted?: boolean
  /** Debug-only CPU planning counter; production UI does not expose it. */
  cpuCardPlaysThisTurn: number
  isReady: boolean
  /** 持ち主が人間か（CPU に任せていても true）。旧サーバーでは省略。 */
  humanOwned?: boolean
  /** 次のターンから替わる操作（手動／CPU）。頼んでいなければ null。 */
  pendingControllerKind?: BattleParticipantControllerKind | null
  finisherRecord?: FinisherRecordDto | null
  /** The first card after 連環 continues the combo at full cost. */
  comboCarryoverPending?: boolean
  /** このターンに使用したカード（使用順）。プレイ履歴表示用。 */
  playHistoryThisTurn?: FinisherRecordCardDto[]
}

export type BattleReplayDto = {
  fromSequenceExclusive: number
  latestSequence: number
  returnedThroughSequence: number
  turn: number | null
  participantId: string | null
  actorInstanceId: string | null
  feedState: 'live' | 'ready' | 'complete' | string
  isReady: boolean
  isComplete: boolean
  participantFeeds: BattleReplayParticipantFeedDto[]
  entries: BattleReplayEntryDto[]
}

export type BattleReplayParticipantFeedDto = {
  turn: number
  participantId: string
  state: 'live' | 'ready' | 'complete' | string
  isReady: boolean
  isComplete: boolean
  lastSequence: number
}

export type BattleReplayEntryDto = {
  sequence: number
  entryId?: string
  turn: number
  commandId: string
  kind: string
  viewKind: 'action' | 'externalEffect' | 'resolution' | 'feedState' | string
  participantId: string | null
  actorInstanceId: string | null
  revisionBefore: number
  revisionAfter: number
  card: BattleReplayCardDto | null
  targetActorInstanceIds: string[]
  effects: BattleReplayEffectDto[]
  intents: BattleReplayIntentDto[]
  feedChanges: BattleReplayFeedChangeDto[]
  isResolution: boolean
  note: string | null
  /** Combo count immediately after the replayed card decision. */
  comboCountAfter?: number | null
  selectedInstanceIds?: string[]
  ability?: BattleReplayAbilityDto | null
  /** Full decision-time battle presentation; optional for older journals. */
  stateBefore?: BattleStateDto | null
  stateAfter?: BattleStateDto | null
  /** Compact origin retained even when the full source card/ability is hidden. */
  source?: BattleReplaySourceDto | null
}

export type BattleReplaySourceDto = {
  actorInstanceId: string | null
  actorDisplayName: string
  actionKind: string
  actionDefinitionId: string | null
  actionDisplayName: string
}

export type BattleReplayCardDto = {
  cardInstanceId: string
  definitionId: string
  displayName: string
  cardType: string
  rarity: string
  isUpgraded: boolean
  originalCost: number
  currentCost: number
  paidCost: number
  description: string
  costChanges: BattleReplayCardCostChangeDto[]
  poolClass?: import('./catalog').CardPoolClass | null
}

export type BattleReplayCardCostChangeDto = {
  kind: string
  value: number
  sourceId: string | null
  sourceName: string | null
}

export type BattleReplayAbilityDto = {
  definitionId: string
  displayName: string
  kind: string
  description: string
  energyCost: number
  comboGaugeCost: number
  usesBefore: number
  usesPerTurn: number
}

export type BattleReplayEffectDto = {
  kind: string
  sourceActorInstanceId: string | null
  targetParticipantId: string | null
  targetActorInstanceId: string | null
  amount: number | null
  statusId: string | null
  description: string | null
  actualHpLoss?: number | null
  blockedAmount?: number | null
  hitIndex?: number | null
  hitLanded?: boolean | null
  /** ダメージの種類。届かない時は、由来（causeChain・source）から落雷だけを見分ける。 */
  damageType?: string | null
  classTraitNotice?: string | null
  blockImpact?: BlockImpactDto | null
  cardDefinitionId?: string | null
  cardInstanceId?: string | null
  /** Decision-time card face captured for ReenactCardEffects. */
  card?: BattleReplayCardDto | null
  /** どのカード・レリック・状態異常で起きたか。自分の操作の返事（BattleEventDto）と同じ形。 */
  source?: CombatSourceDto | null
  causeChain?: DamageCauseFrameDto[] | null
}

export type BattleReplayIntentDto = {
  kind: string
  scope: string
  amount: number
  hits: number
  targetParticipantId: string | null
  targetActorInstanceId: string | null
}

export type BattleReplayFeedChangeDto = {
  participantId: string
  isReady: boolean | null
  isComplete: boolean | null
}

/** 記録の直後の手札・山札・捨札・除外（ターン終了後の再生で途中の手札の動きを見せるため）。 */
export type BattlePileSnapshotDto = {
  ownerInstanceId: string
  hand: BattleCardInstanceDto[]
  drawPile: BattleCardInstanceDto[]
  discardPile: BattleCardInstanceDto[]
  exhaustPile: BattleCardInstanceDto[]
}

export type BattleEventStepDto = {
  event: BattleEventDto
  snapshotAfter: BattleStateDto
}

export type BattleActionResponseDto = {
  state: BattleStateDto
  steps: BattleEventStepDto[]
  /** 戦闘開始の応答だけ: 登場時行動を使う直前の状態。画面はこれを先に出し、演出の後で state に切り替える。 */
  initialState?: BattleStateDto | null
  /**
   * AUTO（auto-play）の応答だけ: CPU がこの命令で使ったカードの記録（前後の状態つき、使った順）。
   * 画面はこれを 1 枚ずつ再生してから、steps（READY と、そろった時のターンの解決）を流す。
   */
  autoEntries?: BattleReplayEntryDto[] | null
}

export type EnemyTier = 'Normal' | 'Elite' | 'Boss'

export type EnemyCatalogEntryDto = {
  id: string
  name: string
  imageId: string
  hp: number
  initialMoveId: string
  heightTier: number
  /** 基礎攻撃力・守備力（攻勢・守勢とは別の能力値） */
  attack?: number
  defense?: number
  initialEnergy?: number
  energyPerTurn?: number
  drawPerTurn?: number
  handLimit?: number
  /** カード制御の敵の通常行動デッキ（旧 Move 敵は null） */
  deck?: UnitDeckEntryDto[] | null
  /** 登場時行動（登場時に発動するカード ID、記載順） */
  openingActions?: string[]
  /** 生息地（出現する幕）。 */
  act?: number
  /** 遭遇に登場する層。どの編成にも含まれない場合は空。 */
  layers?: number[]
  /** 第1層の出現パターン。第2層以降だけに登場する場合も空。 */
  patterns?: string[]
  /** この敵が出る遭遇（編成）の ID。結果の画面で、倒れた遭遇から相手の名前を引く（2026-12-30〜）。 */
  encounters?: string[]
  /** 帯電を使う敵（図鑑に稲妻の印を付ける）。届かない間は、画面の対応表（presentation/kyoshokuFoes.ts）で決める。 */
  usesCharge?: boolean
  /** ポジション（通常の弱・通常の強・強敵・ボス）。 */
  tier?: EnemyTier
  /** 図鑑用のキャラクター説明。 */
  description?: string | null
  /** 敵の戦技・奥義（未設定は null）。 */
  tacticalSkill?: EnemySkillDto | null
  ultimateSkill?: EnemySkillDto | null
}

export type UnitCatalogEntryDto = {
  id: string
  name: string
  imageId: string
  hp: number
  initialMoveId: string
  lifetimeTurns: number | null
  heightTier: number
  deck?: UnitDeckEntryDto[] | null
  initialEnergy?: number
  energyPerTurn?: number
  drawPerTurn?: number
  handLimit?: number
  aiProfileId?: string | null
  traitDescription?: string | null
  skills?: CharacterSkillCatalogEntryDto[]
  ownedRelicIds?: string[]
  openingActions?: string[]
  potions?: string[]
  attack?: number
  defense?: number
}

export type UnitDeckEntryDto = {
  cardId: string
  count: number
  upgraded: boolean
  priority: number
}

export type CharacterCatalogEntryDto = {
  id: string
  name: string
  maxHp: number
  startingGold: number
  potionSlotCount: number
  heightTier: number
  skills?: CharacterSkillCatalogEntryDto[]
  /** Pool-aware servers always return these; optional supports older cached responses. */
  characterClass?: 'Striker' | 'Guardian' | 'Tactician' | 'Enhancer'
  deck?: string[]
  description?: string | null
  traitDescription?: string | null
  energyPerTurn?: number
  drawPerTurn?: number
  traitName?: string | null
  /** Marker-bearing passive effect text formatted by the server like a card description. */
  traitEffects?: string | null
  classTraitName?: string | null
  classTraitEffects?: string | null
  attack?: number
  defense?: number
  /** キャラ選択・図鑑に出さない（チュートリアル専用キャラ）。 */
  hidden?: boolean
  /** 実装の陣。表示にはサーバーのカタログ順を使う。 */
  releaseWave?: number
  /** false = 準備中（表示はするが選べない。初期デッキも届かない）。 */
  playable?: boolean
}

export type CharacterSkillCatalogEntryDto = {
  id: string
  name: string
  energyCost: number
  comboGaugeCost: number
  oncePerTurn: boolean
  usesPerTurn?: number
  description: string
  requiresCardsInHand: boolean
  /** nターンに1度だけ使える（2 以上。無ければ、その制限は無い）と、初めて使えるターン（無ければ 1 ターン目から）。 */
  everyTurns?: number | null
  firstTurn?: number | null
  /** 使用者が位相（静・動）を持つ時だけ使える。旧サーバーでは省略。 */
  requiresPhase?: boolean
  requiresBlock?: boolean
}

/** ルームの席。名前はアカウント ID。 */
export type RoomSeatDto = {
  memberId: string
  accountId: string
  characterId: string | null
  ready: boolean
  /** ハブにつながっているか。 */
  connected: boolean
  /** 持ち込むサモンカード（選んでいなければ null。持ち込みを受け付けないサーバーでは無い）。 */
  summonCardId?: string | null
}

/** ルーム（番号で集まって一緒に遊ぶ）。myMemberId は、問い合わせた人の席。 */
export type RoomDto = {
  code: string
  phase: 'Lobby' | 'InRun'
  hostAccountId: string
  myMemberId: string
  seats: RoomSeatDto[]
}
