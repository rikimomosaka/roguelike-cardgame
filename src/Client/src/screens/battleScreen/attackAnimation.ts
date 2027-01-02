import type { BattleEventStepDto, BlockImpactDto } from '../../api/types'
import { stageSize } from '../../stage'
import { isLightning } from './chargeEvents'

export type AttackAnimationTarget = {
  targetId: string
  damage: number
  blockImpact?: BlockImpactDto
  blockConsumed: number
  coverPayment?: boolean
  supplementalBlock?: number
}

/**
 * ヒットの中で起きた、ゲージの増減。ownerId = ゲージの持ち主（書かれていなければ null）、
 * sourceKind = 何で増減したか（出来事の source.kind。ジャストガードなら 'JustGuard'。書かれていなければ null）。
 */
export type AttackAnimationGaugeChange = { ownerId: string | null; delta: number; sourceKind: string | null }

/** 防いだ結果。Guard = ブロックの方が多くて全部防いだ、JustGuard = ちょうど同じ量のブロックで防いだ。 */
export type GuardResult = 'Guard' | 'JustGuard'

/**
 * この対象が「防いだ」か（画面に GUARD / JUST GUARD を出すか）。決めるのはエンジンで、画面は blockImpact.kind をそのまま読む。
 *  - blockImpact がある（エンジンの判定つきの応答）: kind のとおり。ブロックを消費しなかった時（consumed が 0）も、
 *    かばう・護衛で払った人も、ゲージが満タンで増えなかった時も、同じに出す。kind が null なら出さない。
 *  - blockImpact が無い（判定の付かない応答・古い記録）: 今までどおり「HP が減らず、自分のブロックを使った」時だけ Guard。
 *    画面はジャストガードを決めない（ちょうど同じ量でも Guard）。
 */
export function guardResultOf(target: AttackAnimationTarget): GuardResult | null {
  const impact = target.blockImpact
  if (impact) return impact.kind === 'Guard' || impact.kind === 'JustGuard' ? impact.kind : null
  return target.damage <= 0 && target.blockConsumed > 0 && !target.coverPayment ? 'Guard' : null
}

/**
 * この対象のブロックが止めた量（結界の光・防いだ音・受けの構えを出すかどうかに使う）。
 * 表示のブロックから引く量（blockConsumed = 実際に消費した量）とは別で、消費しない時も、止めた量は残る。
 */
export function blockAbsorbedOf(target: AttackAnimationTarget): number {
  const impact = target.blockImpact
  return impact ? Math.max(0, Math.min(impact.damage, impact.block)) : target.blockConsumed
}

export type AttackAnimationHit = {
  casterId: string | undefined
  hitIndex: number | null
  targets: AttackAnimationTarget[]
  /** Non-primary state changes emitted while this logical hit resolves. */
  classTraits: { actorId: string; text: string }[]
  stateChanges: AttackAnimationStateChange[]
  /** このヒットの中で起きた、ゲージの増減（ジャストガード・堅陣など）。 */
  gaugeChanges: AttackAnimationGaugeChange[]
  nextStepIndex: number
}

export type AttackAnimationStateChange = {
  targetId: string
  /** Positive heals, negative values are standalone damage. */
  hpDelta: number
  /** Positive gains Block; negative values consume it. */
  blockDelta: number
  /** Status mutations remain ordered with resource changes inside one hit. */
  statusId?: string
  statusDelta?: number
  statusRemoved?: boolean
  /** True when Core routes this damage through BlockPool.Consume. */
  consumesBlock?: boolean
  /** This change came from one BlockPool.Add call, even when amount <= 0. */
  gainsBlock?: boolean
  /** Attack gained from a reaction while this logical hit was resolving. */
  attackGainAmount?: number
  attackGainScope?: string | null
}

/** Apply the status-event contract used while an action is being animated. */
export function updateDisplayedDexterity(
  current: number,
  statusId: string | undefined,
  amount: number | undefined,
  removed: boolean | undefined,
): number {
  if (statusId !== 'dexterity') return current
  return removed ? 0 : current + (amount ?? 0)
}

export type AnimatedBlockState = {
  rawSum: number
  addCount: number
  dexterity: number
  /** 確定したブロック（攻撃を受けた後の残り・持ち越し）。守勢も位相の倍率も掛からない。 */
  fixed?: number
  /** 位相（静はブロック 1.5 倍、動は 0.5 倍。切り捨て）。 */
  phase?: 'calm' | 'motion' | null
}

/** 位相によるブロックの倍率（Core の BlockPool.ScaleForPhase と同じ）。 */
export function scaleBlockForPhase(amount: number, phase: 'calm' | 'motion' | null | undefined): number {
  if (phase === 'calm') return Math.floor(amount * 3 / 2)
  if (phase === 'motion') return Math.floor(amount / 2)
  return amount
}

/** 位相の倍率を入れないブロック量。 */
export function baseAnimatedBlock(state: AnimatedBlockState): number {
  return (state.fixed ?? 0) + Math.max(0, state.rawSum + state.addCount * state.dexterity)
}

/** 実際に防ぐブロック量（位相の倍率を入れた値）。 */
export function displayAnimatedBlock(state: AnimatedBlockState): number {
  return (state.fixed ?? 0)
    + scaleBlockForPhase(Math.max(0, state.rawSum + state.addCount * state.dexterity), state.phase)
}

export function gainAnimatedBlock(
  state: AnimatedBlockState,
  rawAmount: number,
  settled = false,
): AnimatedBlockState {
  if (settled) return { ...state, fixed: (state.fixed ?? 0) + rawAmount }
  return {
    ...state,
    rawSum: state.rawSum + rawAmount,
    addCount: state.addCount + 1,
  }
}

export function consumeAnimatedBlock(
  state: AnimatedBlockState,
  blockedAmount: number,
): AnimatedBlockState {
  return {
    ...state,
    rawSum: 0,
    addCount: 0,
    fixed: Math.max(0, displayAnimatedBlock(state) - Math.max(0, blockedAmount)),
  }
}

type RectLike = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

/** Convert a measured viewport rect to the stage's local space (1280×720 base, stretched to the window). */
export function resolveBattleElementCenter(
  elementRect: RectLike | null | undefined,
  appRect: RectLike | null | undefined,
  fallback: { x: number; y: number },
): { x: number; y: number } {
  if (!elementRect || elementRect.width <= 0 || elementRect.height <= 0
      || !appRect || appRect.width <= 0 || appRect.height <= 0) {
    return fallback
  }
  return {
    x: (elementRect.left + elementRect.width / 2 - appRect.left) / (appRect.width / stageSize().width),
    y: (elementRect.top + elementRect.height / 2 - appRect.top) / (appRect.height / stageSize().height),
  }
}

/**
 * AttackFire から始まる「論理上の1ヒット」を読み取る。
 *
 * All は同じ hitIndex を持つ AttackFire/DealDamage が対象数だけ並ぶため、
 * それらを1回のスライドと同時着弾へまとめる。Single/Random の次ヒットは
 * hitIndex が変わるので、次の呼び出しで別々に再生される。
 */
export function readAttackAnimationHit(
  steps: readonly BattleEventStepDto[],
  startStepIndex: number,
): AttackAnimationHit | null {
  const first = steps[startStepIndex]?.event
  if (!first || first.kind !== 'AttackFire') return null

  const casterId = first.casterInstanceId ?? undefined
  // Older saved/API responses do not contain hitIndex at all.  Normalize the
  // runtime `undefined` to the same legacy path as an explicit null so that
  // consecutive old AttackFire/DealDamage pairs remain separate hits.
  const hitIndex = first.hitIndex ?? null
  const targets: AttackAnimationTarget[] = []
  const classTraits: AttackAnimationHit['classTraits'] = []
  const stateChanges: AttackAnimationStateChange[] = []
  const supplements = new Map<string, number>()
  function payment(targetId: string, impact: BlockImpactDto | null | undefined, fallback: number) {
    const supplementalBlock = supplements.get(targetId)
    supplements.delete(targetId)
    return {
      blockConsumed: impact?.consumed ?? fallback,
      ...(impact ? { blockImpact: impact } : {}),
      ...(supplementalBlock ? { supplementalBlock } : {}),
    }
  }
  let pendingFireAmount = 0
  let pendingFireTargetId: string | undefined
  let consumedLegacyPair = false
  let index = startStepIndex
  const gaugeChanges: AttackAnimationGaugeChange[] = []

  while (index < steps.length) {
    const event = steps[index].event

    // hitIndex が無い旧レスポンスは隣接する1組だけを読む。
    // 新レスポンスでは、All対象間へOnHit・吸血・反射イベントが挟まっても、
    // 次のAttackFireまでは同じ論理ヒットとして走査する。
    const sameCaster = (event.casterInstanceId ?? undefined) === casterId
    const belongsToHit = sameCaster && (hitIndex === null
      ? !consumedLegacyPair
      : event.hitIndex === hitIndex)

    // かばう・救護の発動者は攻撃者とは異なる。同じヒット内の支払い・回復を分断しない。
    if (event.classTraitNotice && event.casterInstanceId && hitIndex !== null && event.hitIndex === hitIndex) {
      classTraits.push({ actorId: event.casterInstanceId, text: event.classTraitNotice })
      index++
      continue
    }
    if (event.kind === 'AttackFire' && !belongsToHit) break
    if (index !== startStepIndex && (
      event.kind === 'BattleStart'
      || event.kind === 'TurnStart'
      || event.kind === 'EndTurn'
      || event.kind === 'BattleEnd'
      || event.kind === 'PlayCard'
      || event.kind === 'UsePotion'
      || event.kind === 'ReenactCardEffects'
      || event.kind === 'ContingencyTriggered'
      || event.kind === 'ContingencyResolved'
      // 次に行動する敵のカード名演出。ここで区切らないと次の敵の行動が
      // 前の攻撃ヒットに吸収され、カード名もバフ演出も出なくなる。
      || event.kind === 'EnemyCardAction'
      || event.kind === 'UseCharacterSkill'
      // 攻撃の後に続く特性の発動・カードへの刻印・位相の変化は、それぞれ自分の演出（光る等）を持つ。
      // ここで区切らないと攻撃のヒットに吸収され、ターン終了時の刻印が光らずに最終状態で急に付く。
      // 同じ着弾に紐づくジャストガード特性は全体攻撃を分割しない。
      || (event.kind === 'CharacterTraitTriggered' && (hitIndex === null || event.hitIndex !== hitIndex))
      || event.kind === 'CardAugmented'
      || event.kind === 'PhaseChanged'
      // 落雷は、アタックが全て済んだ後の、場の出来事。蓄電・放電・刻印も、着弾に紐づく物でなければ自分の演出を持つ。
      // ここで区切らないと、最後のアタックのヒットに吸収され、稲妻が出ないまま数だけが一度に減る。
      || isLightning(event)
      || ((event.kind === 'ChargeGained' || event.kind === 'ChargeSpent' || event.kind === 'ChargeEngraved') && (hitIndex === null || event.hitIndex !== hitIndex))
    )) break

    // ヒットの中のゲージの増減（ジャストガード・堅陣）は、このヒットと一緒に運ぶ。
    // 旧レスポンス（hitIndex なし）のゲージの増減は、今までどおり、ヒットの外の出来事として扱う。
    if (hitIndex !== null && event.kind === 'ComboGaugeChanged' && (event.amount ?? 0) !== 0) {
      gaugeChanges.push({ ownerId: event.targetInstanceId ?? null, delta: event.amount ?? 0, sourceKind: event.source?.kind ?? null })
      index++
      continue
    }

    if (event.kind === 'AttackFire' && belongsToHit) {
      if (hitIndex === null && index !== startStepIndex) break
      pendingFireAmount = event.amount ?? 0
      pendingFireTargetId = event.targetInstanceId ?? undefined
      index++
      continue
    }

    if (event.kind === 'DealDamage' && belongsToHit) {
      const targetId = event.targetInstanceId ?? undefined
      if (targetId) {
        const damage = event.actualHpLoss ?? event.amount ?? 0
        const legacyEstimate = pendingFireTargetId === targetId
          ? Math.max(0, pendingFireAmount - damage)
          : 0
        targets.push({
          targetId,
          damage,
          ...payment(targetId, event.blockImpact, event.blockedAmount ?? legacyEstimate),
        })
      }
      pendingFireAmount = 0
      pendingFireTargetId = undefined
      consumedLegacyPair = hitIndex === null
      index++
      continue
    }

    if (event.kind === 'CoverBlockSpent' && belongsToHit) {
      const targetId = event.targetInstanceId ?? undefined
      if (targetId) {
        targets.push({
          targetId,
          damage: 0,
          ...payment(targetId, event.blockImpact, Math.max(0, event.amount ?? 0)),
          coverPayment: true,
        })
      }
      index++
      continue
    }

    // 本人と肩代わりの補充を区別し、該当する着弾の直前にだけ加える。
    if (event.kind === 'GainBlock' && event.targetInstanceId
        && (event.note === 'mikiri' || event.note === 'nextAttackBlock' || event.note === 'blockReserve')) {
      const id = event.targetInstanceId
      supplements.set(id, (supplements.get(id) ?? 0) + (event.amount ?? 0))
      index++
      continue
    }
    if (event.kind === 'GainBlock') {
      const targetId = event.targetInstanceId ?? undefined
      if (targetId) {
        stateChanges.push({
          targetId,
          hpDelta: 0,
          blockDelta: event.amount ?? 0,
          gainsBlock: true,
        })
      }
      index++
      continue
    }

    if (event.kind === 'GainAttack') {
      const targetId = event.casterInstanceId
        ?? event.targetInstanceId
        ?? undefined
      if (targetId) {
        stateChanges.push({
          targetId,
          hpDelta: 0,
          blockDelta: 0,
          attackGainAmount: event.amount ?? 0,
          attackGainScope: event.note,
        })
      }
      index++
      continue
    }

    if (event.kind === 'Heal') {
      const targetId = event.targetInstanceId ?? undefined
      if (targetId) {
        stateChanges.push({
          targetId,
          hpDelta: Math.max(0, event.amount ?? 0),
          blockDelta: 0,
        })
      }
      index++
      continue
    }

    if ((event.kind === 'ApplyStatus' || event.kind === 'RemoveStatus')
        && event.targetInstanceId && event.note) {
      stateChanges.push({
        targetId: event.targetInstanceId,
        hpDelta: 0,
        blockDelta: 0,
        statusId: event.note,
        statusDelta: event.kind === 'ApplyStatus' ? (event.amount ?? 0) : undefined,
        statusRemoved: event.kind === 'RemoveStatus',
      })
      index++
      continue
    }

    // Reflected/self/status damage can be interleaved with a logical Attack
    // hit. It is not one of the primary targets above, but its HP change must
    // still become visible before the next hit starts.
    if (event.kind === 'DealDamage' && !belongsToHit) {
      const targetId = event.targetInstanceId ?? undefined
      if (targetId) {
        stateChanges.push({
          targetId,
          hpDelta: -Math.max(0, event.actualHpLoss ?? event.amount ?? 0),
          blockDelta: -Math.max(0, event.blockImpact?.consumed ?? event.blockedAmount ?? 0),
          ...(event.damageType === 'Attack' || event.damageType === 'Reflected' ? { consumesBlock: true } : {}),
        })
      }
      index++
      continue
    }

    // 構造化レスポンスの反応イベントは別スライドを作らない。最終状態は
    // response適用時に描画されるため、同じAllヒットの対象探索中は消費する。
    if (hitIndex !== null) {
      index++
      continue
    }

    break
  }

  return { casterId, hitIndex, targets, classTraits, stateChanges, gaugeChanges, nextStepIndex: index }
}
