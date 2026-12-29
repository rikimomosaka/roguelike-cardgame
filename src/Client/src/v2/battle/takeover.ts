// src/Client/src/v2/battle/takeover.ts
// 行動確認: 操作していないキャラ（ほかの席の主人公・CPU の味方・呼んだ仲間・敵）の「その人を操作している時の画面」を、読むだけで見る。
// 誰を見られるか・その人の目線の状態・再生する行動の並び・その人の戦技と奥義・手元の道具の姿を決める純粋関数。ゲームの計算はしない。
// 戦場ごと映すのは projector.ts（席は sitAt）、画面の差し替えは BattleView.tsx、上の帯は TakeoverBar.tsx、手順は useTakeover.ts。旧 UI（?ui=v1）の「行動」（参加者リプレイ）と同じ決まり。
import type {
  ActorSide, BattleParticipantDto, BattleReplayEntryDto, BattleStateDto, CharacterSkillCatalogEntryDto, CombatActorDto, EnemyParticipantSummaryDto,
} from '../../api/types'
import { emptyPack } from '../../components/packLayout'
import { findParticipantForActor, projectParticipantForDisplay } from '../../screens/battleScreen/participantPresentation'
import { BASE, FOE, themeOf, type HeroTheme } from '../ui/heroThemes'
import { skillViews, type SkillView } from './battleModel'
import { foeSkillsOf, meterLine, turnsLeftText, type FoeSkill } from './foeSkills'

/** 見ている相手。fallback = 状態にその席が載っていない時（敵の、行動の前後でない状態）に使う席。 */
export type Watched = { actorId: string; participantId: string; side: ActorSide; fallback: BattleParticipantDto }

/** 見ている間に、操作しようとした時の一言。 */
export const WATCH_LOCK = '行動確認の間は操作できません（解除で戻ります）'

/**
 * 敵の席。今の状態には、敵の手札・山札の中身は届かない（枚数だけ）ので、中身は空にしておく。
 * 本人の行動の前後にある席には中身も載っている（stepsOf）。
 */
export function foeSeat(summary: EnemyParticipantSummaryDto, gauge = 0): BattleParticipantDto {
  return {
    participantId: summary.participantId, actorInstanceId: summary.actorInstanceId, controllerKind: 'Cpu', ownerPlayerSlot: null, characterId: '',
    targetAllyIndex: null, targetEnemyIndex: null, energy: summary.energy, energyPerTurn: summary.energyPerTurn ?? 0, drawPerTurn: summary.drawPerTurn ?? 0,
    drawPile: [], hand: [], discardPile: [], exhaustPile: [], summonHeld: [], powerCards: [], comboCount: 0, maxComboThisTurn: 0, comboGauge: gauge,
    lastPlayedOrigCost: null, nextCardComboFreePass: false, wildUsedInCurrentCombo: false, usedCharacterSkillIdsThisTurn: [], characterSkillUsesThisTurn: {},
    cardUsesThisTurn: {}, cardUseLockedThisTurn: false, ownedRelicIds: [], backpack: emptyPack, potionUsesThisTurn: {}, pendingCardPlay: null,
    cpuCardPlaysThisTurn: 0, isReady: true,
  }
}

/**
 * その人の画面を見られるか。見られるのは、席（カードの記録）を持っていて、倒れていない、自分が操作していない人:
 * ほかの席の主人公・CPU の味方・呼んだ仲間・カードで動く敵。mine = 自分が操作している席（その人の分は、自分の画面で全部見えるので出さない）。
 */
export function watchableOf(state: BattleStateDto, actorId: string | null | undefined, mine: string | null): Watched | null {
  if (!actorId) return null
  const ally = state.allies.find(actor => actor.instanceId === actorId)
  if (ally) {
    const seat = findParticipantForActor(state, actorId)
    if (!seat || ally.currentHp <= 0 || seat.participantId === mine) return null
    return { actorId, participantId: seat.participantId, side: 'Ally', fallback: seat }
  }
  const foe = state.enemies.find(actor => actor.instanceId === actorId)
  const summary = state.enemyParticipants?.find(one => one.actorInstanceId === actorId)
  if (!foe || !summary || foe.currentHp <= 0) return null
  return { actorId, participantId: summary.participantId, side: 'Enemy', fallback: foeSeat(summary, foe.gauge ?? 0) }
}

/**
 * その人の目線の状態: 直下の手札・エナジー・コンボ・ゲージ・山・バックパック・選んでいる相手を、その席の物にする（増減は計算しない。届いた席の中身を写すだけ）。
 * 敵の予告は、その席に対する値（主人公の席だけにある）。無ければ viewer（自分の席）に対する値。もう直してある物は、そのまま返す。
 */
export function deskOf(state: BattleStateDto, { participantId, fallback }: Pick<Watched, 'participantId' | 'fallback'>, viewer: string | null = null): BattleStateDto {
  if (state.controlledParticipantId === participantId) return state
  const seat = state.participants?.find(one => one.participantId === participantId) ?? fallback
  const seen = !state.enemies.some(enemy => enemy.intentByMember) ? state : {
    ...state,
    enemies: state.enemies.map(enemy => enemy.intentByMember
      ? { ...enemy, intent: enemy.intentByMember[participantId] ?? (viewer ? enemy.intentByMember[viewer] : undefined) ?? enemy.intent, intentByMember: undefined }
      : enemy),
  }
  return { ...projectParticipantForDisplay(seen, seat), controlledParticipantId: participantId }
}

export type WatchStep = BattleReplayEntryDto & { stateBefore: BattleStateDto; stateAfter: BattleStateDto }

/** 履歴の一覧と違い、対象変更・持ち物・選択の確定もそれぞれ 1 手。READY の通知と全員の解決は含めない。 */
export function stepsOf(entries: readonly BattleReplayEntryDto[], who: Watched, turn: number): WatchStep[] {
  const steps = entries.filter((entry): entry is WatchStep => {
    if (entry.turn !== turn || entry.isResolution || !entry.stateBefore || !entry.stateAfter) return false
    if (entry.viewKind === 'externalEffect') {
      // 召喚したカードも外部効果として届くが、その直前にはまだ本人も手札もない。
      const side = who.side === 'Enemy' ? entry.stateBefore.enemies : entry.stateBefore.allies
      return side.some(actor => actor.instanceId === who.actorId)
    }
    return entry.viewKind === 'action' && entry.participantId === who.participantId
      && entry.actorInstanceId === who.actorId && entry.kind !== 'ready' && entry.kind !== 'controller'
  }).sort((a, b) => a.sequence - b.sequence)
  // 他の人から受けた効果だけなら、まだ本人は行動していない。現在の状態を静止表示する。
  if (!steps.some(entry => entry.viewKind === 'action')) return []
  if (who.side !== 'Enemy') return steps

  // 敵の席は本人の行動の前後にだけ届く。受けた効果の間も、直近の手札を保つ。
  const seatIn = (state: BattleStateDto) => state.participants?.find(one => one.participantId === who.participantId)
  let last = steps.map(step => seatIn(step.stateBefore)).find(seat => !!seat)
  const fix = (state: BattleStateDto) => {
    const seat = seatIn(state)
    if (seat) last = seat
    return seat || !last ? state : { ...state, participants: [...state.participants ?? [], last] }
  }
  return steps.map(step => ({ ...step, stateBefore: fix(step.stateBefore), stateAfter: fix(step.stateAfter) }))
}

export function stepName(entry: WatchStep): string {
  if (entry.viewKind === 'externalEffect') return `${entry.source?.actionDisplayName ?? '効果'}を受けた`
  if (entry.kind === 'setTarget') return '対象変更'
  if (entry.kind === 'backpack') return 'バックパック'
  if (entry.kind === 'resolveCardChoice') return 'カード選択'
  if (entry.card) return entry.card.displayName + (entry.card.isUpgraded ? '+' : '')
  return entry.ability?.displayName ?? entry.source?.actionDisplayName ?? '行動'
}

/**
 * 手元の道具（エナジーの器・戦技と奥義の札・ゲージ・山・窓の縁）の姿。行動確認の間は、見ている人の物にする。
 * hero = その主人公の姿。foe = 敵向けの姿（敵と、味方にした敵 = サモンカードで呼んだ敵。黒い石に深紅の縁）。
 * plain = だれの物でもない元の姿（召喚キャラ = 敵ではない、呼んだ仲間）。操作している主人公の姿は、どの人を見ている時にも残さない。
 */
export type DeskLook = { kind: 'hero' | 'foe' | 'plain'; theme: HeroTheme }

/** heroId = 見ている人が主人公なら、そのキャラ。units = 召喚キャラの図鑑（味方の側にいて、ここに載っていない人は、味方にした敵）。 */
export function deskLookOf(
  who: Pick<CombatActorDto, 'side' | 'definitionId'>, heroId: string | null | undefined, units: Readonly<Record<string, unknown>> | null | undefined,
): DeskLook {
  if (heroId) return { kind: 'hero', theme: themeOf(heroId) }
  if (who.side === 'Ally' && units?.[who.definitionId]) return { kind: 'plain', theme: BASE }
  return { kind: 'foe', theme: FOE }
}

/**
 * 見ている敵の戦技・奥義の全部（行動確認の間、右下の READY の場所に並べる。決まりは foeSkills.ts、出す所は FoeSkillBoard.tsx）。
 * 戦場の頭上には出さない（2026-12-29〜）ので、いつ発動するかは、ここで分かる。敵の側の人だけ（味方にした敵は、戦技・奥義を引き継がない）。
 */
export function watchedFoeSkills(actor: CombatActorDto | undefined, turn: number): FoeSkill[] {
  return actor?.side === 'Enemy' ? foeSkillsOf(actor, turn) : []
}

/**
 * 見ている人の戦技・奥義（左下のボタンに出す。押しても使えない）。
 * 主人公と、呼んだ仲間は、図鑑の定義と、その席のゲージ・使った回数。
 * 敵（と、戦技・奥義が届いている、味方にした敵）は、ゲージで使う物も、決まったターンごとに使う物も出す（2026-12-29 改訂。前は、ゲージで使う物だけ）。
 * 決まったターンごとに使う物は、ゲージを使わないので、要るゲージは 0。あと何ターンかは、種類の横の一言（note）と説明に出す（右下の一覧 = watchedFoeSkills と同じ数）。
 * 数が届いていない物（次に使うターンが分からない）は、出さない。
 */
export function watchedSkills(
  desk: BattleStateDto, actor: CombatActorDto | undefined, defs: readonly CharacterSkillCatalogEntryDto[] | null | undefined,
): SkillView[] {
  if (!actor) return []
  if (actor.side !== 'Enemy' && !actor.tacticalSkill && !actor.ultimateSkill) return skillViews(desk, defs ?? [], { busy: false, ready: false }, actor)
  return foeSkillsOf(actor, desk.turn).flatMap((skill): SkillView[] => {
    const { meter } = skill
    if (!meter) return []
    const description = [skill.description, meterLine(skill)].filter(Boolean).join('\n')
    if (meter.mode === 'cycle') {
      const left = skill.planned ? 0 : meter.left
      const when = turnsLeftText(left)
      return [{ id: skill.id, kind: skill.kind, name: skill.name, description, gaugeCost: 0, energyCost: 0, filled: left <= 0 ? 1 : 0, reason: left <= 0 ? null : when, note: when }]
    }
    const due = skill.planned || skill.ready || meter.now >= meter.max
    return [{
      id: skill.id, kind: skill.kind, name: skill.name, description,
      gaugeCost: meter.max, energyCost: 0, filled: meter.filled, reason: due ? null : `ゲージ不足 ${meter.now}/${meter.max}`,
    }]
  })
}

/** 左下のゲージを出すか: 見ている人が主人公ではない時は、ゲージを使う戦技・奥義を持つ時だけ（決まったターンごとに使う物は、ゲージを使わない）。 */
export const usesGauge = (skills: readonly SkillView[]): boolean => skills.some(skill => skill.gaugeCost > 0)
