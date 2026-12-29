// src/Client/src/v2/battle/deedReader.ts
// 1 人の、1 ターン分の行動の記録を、サーバーから読む（読むだけ。命令は送らない）。行動の記録の窓（ActionLog）と、行動確認の画面（ActorCheck）が使う。
import { getBattleReplay } from '../../api/battle'
import { deedsOf, type Deed, type Doer } from './deeds'

export type TurnDeeds = {
  deeds: Deed[]
  /** そのターンの解決で、その人がジャストガードした回数。 */
  guards: number
}

/** 読めなかった時は null。 */
export function readTurnDeeds(accountId: string, doer: Doer, turn: number): Promise<TurnDeeds | null> {
  const { participantId, actorInstanceId } = doer
  return getBattleReplay(accountId, { participantId, actorInstanceId, turn }).then(({ entries }) => {
    const guards = entries.filter(entry => entry.isResolution).flatMap(entry => entry.effects)
      .filter(effect => effect.targetActorInstanceId === actorInstanceId && effect.blockImpact?.kind === 'JustGuard').length
    return { deeds: deedsOf(entries, doer), guards }
  }, () => null)
}
