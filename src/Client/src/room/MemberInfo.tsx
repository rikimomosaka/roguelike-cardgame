import { useMemo } from 'react'
import type { RunPartyMemberStateDto } from '../api/types'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { cardDisplay } from '../components/cardDisplay'
import { Popup } from '../components/Popup'
import { potionTooltipContent } from '../components/potionTooltip'
import { RelicIcon } from '../components/RelicIcon'
import { useTooltipTarget } from '../components/Tooltip'
import { useCardCatalog, usePotionCatalog } from '../hooks/useCardCatalog'
import { useRelicCatalog } from '../hooks/useRelicCatalog'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { portraitHd, potionIcon } from '../presentation/assets'
import { DEFAULT_CHARACTER_PORTRAIT, resolveCharacterPortrait } from '../presentation/playableCharacterVisuals'
import './MemberInfo.css'

type Props = {
  member: RunPartyMemberStateDto
  /** 席の名前（アカウント ID）。 */
  seatName: string
  /** キャラクターの名前。 */
  characterName: string
  color: string
  isSelf: boolean
  onClose: () => void
}

/**
 * ルームのラン: メンバー 1 人の今の様子（HP・所持金・レリック・ポーション・デッキ）を見るだけの窓。
 * 左のメンバーの一覧を押すと開く。ここからは何も操作できない。
 */
export function MemberInfo({ member, seatName, characterName, color, isSelf, onClose }: Props) {
  const { names, catalog } = useCardCatalog()
  const { names: relicNames, catalog: relicCatalog } = useRelicCatalog()
  const portrait = portraitHd(member.characterId)
  const sortedDeck = useMemo(
    () => [...member.deck].sort((a, b) => (names[a.id] ?? a.id).localeCompare(names[b.id] ?? b.id, 'ja')),
    [member.deck, names],
  )
  const slots = Array.from(
    { length: Math.max(member.potionSlotCount, member.potions.length) }, (_, i) => member.potions[i] ?? '')
  const heldPotions = slots.filter(id => id !== '').length
  return (
    <Popup
      open
      variant="modal"
      width={720}
      onClose={onClose}
      closeOnBackdrop
      panelClassName="member-info"
      title={`${seatName}${isSelf ? '（あなた）' : ''}`}
      subtitle={characterName}
      // 開いた時は「閉じる」に合わせる（先頭のレリックに合うと、その説明が開いた瞬間に出てしまう）。
      footer={<Button onClick={onClose} aria-label="閉じる" data-autofocus>閉じる</Button>}
    >
      <div className="member-info__summary">
        <img
          className="member-info__portrait"
          style={{ borderColor: color }}
          src={portrait.src}
          data-hd={portrait.hd ? '' : undefined}
          alt=""
          draggable={false}
          onError={(event) => {
            event.currentTarget.onerror = null
            event.currentTarget.removeAttribute('data-hd')
            event.currentTarget.src = resolveCharacterPortrait(member.characterId) ?? DEFAULT_CHARACTER_PORTRAIT
          }}
        />
        <dl className="member-info__stats">
          <div><dt>HP</dt><dd className="member-info__hp">{member.currentHp}/{member.maxHp}</dd></div>
          <div><dt>所持金</dt><dd className="member-info__gold">{member.gold}</dd></div>
          {member.controlMode === 'Cpu' && <div><dt>操作</dt><dd>CPU</dd></div>}
        </dl>
      </div>

      <section className="member-info__section">
        <h3>レリック ({member.relics.length}個)</h3>
        {member.relics.length === 0 ? <p className="member-info__empty">なし</p> : (
          <ul className="member-info__relics" aria-label={`レリック (${member.relics.length}個)`}>
            {member.relics.map((id, i) => (
              <li key={`${id}-${i}`}><RelicIcon id={id} catalog={relicCatalog} names={relicNames} /></li>
            ))}
          </ul>
        )}
      </section>

      <section className="member-info__section">
        <h3>ポーション ({heldPotions}/{slots.length})</h3>
        <ul className="member-info__potions" aria-label={`ポーション (${heldPotions}/${slots.length})`}>
          {slots.map((id, i) => <li key={i}><PotionView potionId={id} /></li>)}
        </ul>
      </section>

      <section className="member-info__section">
        <h3>デッキ ({member.deck.length}枚)</h3>
        {sortedDeck.length === 0 ? <p className="member-info__empty">デッキは空です</p> : (
          <CardArtHeroProvider heroId={member.characterId}>
            <ul className="member-info__deck" aria-label={`デッキ (${member.deck.length}枚)`}>
              {sortedDeck.map((card, i) => {
                const disp = cardDisplay(card.id, catalog, names[card.id] ?? card.id, card)
                return (
                  <li key={`${card.id}-${i}`}>
                    <Card
                      cardId={card.id}
                      name={disp.name}
                      cost={disp.cost}
                      type={disp.type}
                      rarity={disp.rarity}
                      poolClass={disp.poolClass}
                      description={disp.description}
                      upgradedDescription={disp.upgradedDescription}
                      upgraded={card.upgraded}
                    />
                  </li>
                )
              })}
            </ul>
          </CardArtHeroProvider>
        )}
      </section>
    </Popup>
  )
}

/** ポーション 1 つ（見るだけ。使う・捨てるは出さない）。 */
function PotionView({ potionId }: { potionId: string }) {
  const { catalog } = usePotionCatalog()
  const content = useMemo(() => potionTooltipContent(potionId, catalog), [catalog, potionId])
  const tip = useTooltipTarget(content)
  if (potionId === '') return <span className="member-info__potion member-info__potion--empty" aria-label="空" />
  return (
    <span className="member-info__potion" aria-label={catalog?.[potionId]?.name ?? potionId} tabIndex={0} {...tip}>
      <img src={potionIcon(potionId)} alt="" draggable={false} />
    </span>
  )
}
