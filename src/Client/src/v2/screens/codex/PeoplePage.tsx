// src/Client/src/v2/screens/codex/PeoplePage.tsx
// 図鑑・人物: 左に顔絵、真ん中に姿、右に能力と技。窓は、見ている人の姿になる。
import { useState } from 'react'
import type { BestiaryCharacterDto } from '../../../api/types'
import { useCardCatalog } from '../../../hooks/useCardCatalog'
import { Ability } from '../../ui/Ability'
import { Portrait } from '../../ui/kv'
import { CLASS_GEM, CLASS_NAME, CLASS_ORDER, skillCost } from '../../ui/labels'
import { StandingHero } from '../../ui/StandingHero'
import { StatLine } from '../../ui/StatLine'
import { useKit } from '../../ui/useKit'
import { StartDeck } from '../HeroPick'
import { NO_FIND, matches, personWords } from './codexModel'
import { Exhibit } from './Exhibit'
import { Finder, NoneFound } from './Shelf'

/** 書庫の窓の光（右上から）。 */
const WINDOWLIGHT = { from: 1, color: 'rgba(170, 205, 255, 0.95)' } as const

export function PeoplePage({ people }: { people: readonly BestiaryCharacterDto[] }) {
  const { names } = useCardCatalog()
  const [picked, setPicked] = useState<string | null>(null)
  const [find, setFind] = useState(NO_FIND)
  const [deckOpen, setDeckOpen] = useState(false)
  const met = people.filter(person => person.isDiscovered)
  const selected = met.find(person => person.id === picked) ?? met[0] ?? null
  const klass = selected?.characterClass ?? 'Striker'
  const deck = selected?.deck ?? []
  // 主人公を選ぶ画面と同じく、見ている人の姿の窓になる。
  useKit(selected?.id)
  const shown = people.filter(person => matches({ known: person.isDiscovered, search: personWords(person, names) }, find))
  const groups = CLASS_ORDER
    .map(id => ({ id, members: shown.filter(person => (person.characterClass ?? 'Striker') === id) }))
    .filter(group => group.members.length > 0)

  return (
    <>
      <nav className="kv-win kv-rack" aria-label="人物">
        <Finder label="人物" find={find} onChange={setFind} />
        <div className="kv-rack__inner kv-scroll">
          {groups.length === 0 && <NoneFound />}
          {groups.map(group => (
            <div key={group.id} className="kv-roster" role="group" aria-label={CLASS_NAME[group.id]}>
              <span className="kv-roster__class"><i className="kv-gem" data-tone={CLASS_GEM[group.id]} aria-hidden="true" />{CLASS_NAME[group.id]}</span>
              <div className="kv-roster__row">
                {group.members.map(person => (
                  <button key={person.id} type="button" className="kv-tile" aria-pressed={person.id === selected?.id} disabled={!person.isDiscovered}
                    aria-label={person.isDiscovered ? person.name : 'まだ出会っていない'} data-locked={person.playable === false ? 'true' : undefined}
                    onClick={() => setPicked(person.id)}>
                    {person.isDiscovered ? <Portrait characterId={person.id} /> : <span className="kv-tile__unknown" aria-hidden="true">？</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>
      {selected ? (
        <>
          <Exhibit id={selected.id}><StandingHero id={selected.id} height={480} rim={WINDOWLIGHT} summon /></Exhibit>
          <section className="kv-win kv-codexpage kv-people__page" aria-live="polite">
            <header className="kv-select__head">
              <h2 className="kv-select__name">{selected.name}</h2>
              <span className="kv-select__class"><i className="kv-gem" data-tone={CLASS_GEM[klass]} aria-hidden="true" />{CLASS_NAME[klass]}</span>
              {selected.playable === false ? <span className="kv-chip">準備中</span> : (
                <button type="button" className="kv-btn kv-people__deck" onClick={() => setDeckOpen(true)} disabled={deck.length === 0}>
                  初期デッキ<span>{deck.length}</span>
                </button>
              )}
            </header>
            <p className="kv-select__desc">{selected.description?.trim() || 'キャラクター説明は未設定です。'}</p>
            <StatLine hp={selected.maxHp} attack={selected.attack} defense={selected.defense} energy={selected.energyPerTurn} draw={selected.drawPerTurn} />
            <div className="kv-select__abilities kv-scroll" key={selected.id}>
              <Ability kind="特性" name={selected.traitName ?? '特性'} cardNames={names}
                text={selected.traitEffects?.trim() || selected.traitDescription?.trim() || '特性は未実装です。'} />
              {selected.classTraitName && <Ability kind="クラス特性" name={selected.classTraitName} text={selected.classTraitEffects ?? ''} cardNames={names} />}
              {selected.actions.map(action => (
                <Ability key={`${action.category}:${action.name}`} kind={action.category} name={action.name} cost={skillCost(action)} text={action.description} cardNames={names} />
              ))}
            </div>
            {selected.playable === false && <p className="kv-muted">初期デッキは、準備中のため非公開です。</p>}
          </section>
        </>
      ) : <p className="kv-win kv-codexpage kv-codex__nothing">まだ誰にも出会っていません。</p>}
      {deckOpen && selected && <StartDeck hero={selected} onClose={() => setDeckOpen(false)} />}
    </>
  )
}
