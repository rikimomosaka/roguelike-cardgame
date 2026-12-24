// src/Client/src/v2/run/MemberSheet.tsx
// ルームのだれかの様子（隊の札を押すと開く）: HP・ゴールド・レリック・バックパック・デッキ。見るだけ。
import { useMemo, type CSSProperties } from 'react'
import type { RunStateDto } from '../../api/types'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { CardStatProvider } from '../../components/CardStatRefs'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { findMember } from '../../party/partyView'
import { systemIcon } from '../../presentation/assets'
import { myMemberId, seatColor, seatName } from '../../room/roomView'
import { CardFace } from '../ui/CardFace'
import { DeckShelf } from '../ui/DeckShelf'
import { PotionBadge, RelicBadge } from '../ui/items'
import { HpBar, Sheet } from '../ui/kv'
import { SeatFace } from '../ui/SeatFace'
import type { HeroNames } from './party'

type Props = {
  run: RunStateDto
  memberId: string
  heroes: HeroNames
  /** 戦っている間の、今の HP。 */
  hp?: { current: number; max: number }
  onClose: () => void
}

export function MemberSheet({ run, memberId, heroes, hp, onClose }: Props) {
  const member = findMember(run, memberId)
  const { names } = useCardCatalog()
  const cards = useMemo(() => {
    const nameOf = (id: string) => names[id] ?? id
    return [...member?.deck ?? []].sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id), 'ja') || Number(a.upgraded) - Number(b.upgraded))
  }, [member?.deck, names])
  if (!member) return null
  const packed = member.backpack.items.filter(item => item.position !== null)
  const { current, max } = hp ?? { current: member.currentHp, max: member.maxHp }
  return (
    <Sheet title={`${seatName(run, memberId)}${memberId === myMemberId(run) ? '（あなた）' : ''}`} onClose={onClose} className="kv-member">
      <div className="kv-member__who kv-scroll" style={{ '--kv-seat': seatColor(run, memberId) } as CSSProperties}>
        <SeatFace characterId={member.characterId} />
        <p className="kv-member__hero">{heroes[member.characterId] ?? member.characterId}{member.controlMode === 'Cpu' && <span className="kv-chip">CPU が操作中</span>}</p>
        <HpBar current={current} max={max} />
        <p className="kv-member__gold"><img className="kv-icon" src={systemIcon('gold')} alt="ゴールド" draggable={false} />{member.gold}</p>
        <h3>レリック {member.relics.length}個</h3>
        <div className="kv-member__items">{member.relics.map((id, index) => <RelicBadge key={`${id}:${index}`} relicId={id} size={32} />)}</div>
        <h3>バックパック {packed.length}個</h3>
        <div className="kv-member__items">
          {packed.map(item => item.card
            ? <span key={item.id} className="kv-chip">{names[item.card.id] ?? item.card.id}{item.card.upgraded ? '+' : ''}</span>
            : <PotionBadge key={item.id} potionId={item.definitionId} size={32} />)}
        </div>
      </div>
      <section className="kv-member__deck" aria-label={`デッキ ${cards.length}枚`}>
        <h3>デッキ {cards.length}枚</h3>
        <CardArtHeroProvider heroId={member.characterId}>
          <CardStatProvider stats={member.heroStats}>
            <DeckShelf most={[1.5, 1.9]} className="kv-scroll">
              {scale => cards.map((card, index) => <CardFace key={`${card.id}:${index}`} cardId={card.id} upgraded={card.upgraded} instance={card} scale={scale} />)}
            </DeckShelf>
          </CardStatProvider>
        </CardArtHeroProvider>
      </section>
    </Sheet>
  )
}
