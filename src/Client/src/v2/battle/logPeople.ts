// src/Client/src/v2/battle/logPeople.ts
// 行動の記録に並べる人（味方、敵の順）と、その顔。行動の記録の窓（ActionLog）と、行動確認の画面（ActorCheck）が使う。
import { useMemo } from 'react'
import type { BattleStateDto } from '../../api/types'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { toCharacterDemo } from '../../screens/battleScreen/dtoAdapter'
import type { Face } from './ActorFace'
import type { Doer } from './deeds'
import { characterOf, heroNameOf, type Names } from './seats'

export type Person = Doer & { face: Face }
export type FaceOf = (actorId: string | null) => Face | undefined

/** 並べる人: 味方、敵の順。席（カードの記録）を持たない人は入らない。 */
export function usePeople(state: BattleStateDto, { accountId, characters: characterNames, room }: Names): readonly Person[] {
  const { catalog: enemies } = useEnemyCatalog()
  const { catalog: units } = useUnitCatalog()
  const { catalog: characters } = useCharacterCatalog()
  return useMemo(() => {
    const seats = new Map([...state.participants ?? [], ...state.enemyParticipants ?? []].map(seat => [seat.actorInstanceId, seat.participantId]))
    const bySlot = (side: BattleStateDto['allies']) => [...side].sort((a, b) => a.slotIndex - b.slotIndex)
    return [...bySlot(state.allies), ...bySlot(state.enemies)].flatMap((actor): Person[] => {
      const { instanceId } = actor
      const participantId = seats.get(instanceId)
      if (!participantId) return []
      const heroId = characterOf(state, instanceId)
      const demo = toCharacterDemo(actor, { enemies, units, characters }, heroNameOf(state, instanceId, { accountId, characters: characterNames, room }), heroId ?? undefined)
      return [{ participantId, actorInstanceId: instanceId, face: { name: room && heroId ? demo.name : demo.charName ?? demo.name, demo, heroId, down: actor.currentHp <= 0 } }]
    })
  }, [accountId, characterNames, characters, enemies, room, state, units])
}
