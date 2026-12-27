// src/Client/src/v2/screens/codex/PeoplePage.tsx
// 図鑑・ユニット（2026-12-27 に「人物」から名前を変えた。内側の ID は people のまま）: 左に顔絵、真ん中に姿、右に能力と技。窓は、見ている人の姿になる。
// 右の頁は、だれを選んでも同じ枠（位置と大きさ）: 名前・クラスは字幅を詰めて 1 行に収め、説明と、特性・技の文は、それぞれの欄の中だけで巻く（styles/codex.css）。
// まだ出会っていないユニットは、顔も姿も黒い影で出し、名前・クラス・説明・能力値・特性・技を「？？？」に伏せる（見分けるのは codexModel.ts の isUnitMet だけ）。
import { useState } from 'react'
import type { BestiaryCharacterDto } from '../../../api/types'
import { FitText } from '../../../components/FitText'
import { useCardCatalog } from '../../../hooks/useCardCatalog'
import { Ability } from '../../ui/Ability'
import { HeroIcon } from '../../ui/HeroIcon'
import { CLASS_GEM, CLASS_NAME, CLASS_ORDER, skillCost } from '../../ui/labels'
import { actorSheet } from '../../../presentation/assets'
import { PixelHero } from '../../ui/PixelHero'
import { StandingHero } from '../../ui/StandingHero'
import { StatLine } from '../../ui/StatLine'
import { heightWithin } from '../../ui/standing'
import { useKit } from '../../ui/useKit'
import { StartDeck } from '../HeroPick'
import { NO_FIND, isUnitMet, matches, personWords } from './codexModel'
import { Exhibit } from './Exhibit'
import { Finder, NoneFound } from './Shelf'

/** 書庫の窓の光（右上から）。 */
const WINDOWLIGHT = { from: 1, color: 'rgba(170, 205, 255, 0.95)' } as const
/**
 * 立つ姿の高さ（比が 1 の人の絵の高さ。人ごとの比は、ui/standing.ts の背の段階から出る）。
 * 高さ 510 = 足元から、上のタブの下の端まで（スマホの並びの方が低いので、そちらに合わせる）。いちばん上まで届く人（鎌を掲げたカイン）の絵の上の端が、タブに当たらない。
 * 幅 396 = 左の棚と右の頁の間（342）に、片側 30px ほど窓の後ろへ入ってよい分を足した幅。いちばん幅を取る人（カイン）の外套と鎌の端だけが、窓の後ろへ入る。
 * スマホの並びは間が 274 と狭く、カインの鎌の刃先は 70px 近く頁の後ろへ入る（顔と体は出る）。ここをスマホに合わせると全員が 2 割近く小さくなるので、合わせていない。
 */
const STAND = heightWithin(440, 510, 396)

/**
 * 名前・クラス名の字幅を詰める下限。今ある名前（8 字まで）は、いちばん狭い頁（16:9 のスマホ）でも 0.7 倍ほどで収まる。
 * これから長い名前が増えても、切らずに枠の中へ収めるために、下限は低くしてある。
 */
const FIT_FLOOR = 0.25
/** まだ出会っていないユニットの、伏せた字。 */
const UNKNOWN = '？？？'
type Slot = { kind: string; name: string; cost?: string; text: string }
/** まだ出会っていないユニットの欄（種類だけを出す。数と並びは、主人公と同じ 4 つ）。 */
const HIDDEN_SLOTS: readonly Slot[] = [
  { kind: '特性', name: UNKNOWN, text: UNKNOWN }, { kind: 'クラス特性', name: UNKNOWN, text: UNKNOWN },
  { kind: '戦技', name: UNKNOWN, cost: 'ゲージ ？', text: UNKNOWN }, { kind: '奥義', name: UNKNOWN, cost: 'ゲージ ？', text: UNKNOWN },
]

/** 特性・クラス特性・戦技・奥義の欄。 */
function slotsOf(person: BestiaryCharacterDto): Slot[] {
  return [
    { kind: '特性', name: person.traitName ?? '特性', text: person.traitEffects?.trim() || person.traitDescription?.trim() || '特性は未実装です。' },
    ...(person.classTraitName ? [{ kind: 'クラス特性', name: person.classTraitName, text: person.classTraitEffects ?? '' }] : []),
    ...person.actions.map(action => ({ kind: action.category, name: action.name, cost: skillCost(action), text: action.description })),
  ]
}

export function PeoplePage({ people }: { people: readonly BestiaryCharacterDto[] }) {
  const { names } = useCardCatalog()
  const [picked, setPicked] = useState<string | null>(null)
  const [find, setFind] = useState(NO_FIND)
  const [deckOpen, setDeckOpen] = useState(false)
  // 始めは、出会っている最初のユニット（まだ誰にも出会っていなければ、最初の影）。
  const selected = people.find(person => person.id === picked) ?? people.find(isUnitMet) ?? people[0] ?? null
  const met = selected !== null && isUnitMet(selected)
  const ally = selected?.kind === 'ally'
  const klass = selected?.characterClass ?? 'Striker'
  const deck = met ? selected.deck ?? [] : []
  // 主人公を選ぶ画面と同じく、見ている人の姿の窓になる（出会っていないユニットは、色も伏せて、元の姿の窓のまま）。
  useKit(met ? selected.id : null)
  const shown = people.filter(person => matches({ known: isUnitMet(person), search: personWords(person, names) }, find))
  const groups = CLASS_ORDER
    .map(id => ({ id, members: shown.filter(person => (person.characterClass ?? 'Striker') === id) }))
    .filter(group => group.members.length > 0)

  return (
    <>
      <nav className="kv-win kv-rack" aria-label="ユニット">
        <Finder label="ユニット" find={find} onChange={setFind} metToggle={false} />
        <div className="kv-rack__inner kv-scroll">
          {groups.length === 0 && <NoneFound />}
          {groups.map(group => (
            <div key={group.id} className="kv-roster" role="group" aria-label={CLASS_NAME[group.id]}>
              <span className="kv-roster__class"><i className="kv-gem" data-tone={CLASS_GEM[group.id]} aria-hidden="true" />{CLASS_NAME[group.id]}</span>
              <div className="kv-roster__row">
                {group.members.map(person => {
                  const known = isUnitMet(person)
                  return (
                    <button key={person.id} type="button" className="kv-tile" aria-pressed={person.id === selected?.id}
                      aria-label={known ? person.name : 'まだ出会っていないユニット'} data-unmet={known ? undefined : 'true'}
                      data-locked={known && person.playable === false ? 'true' : undefined} onClick={() => setPicked(person.id)}>
                      {person.kind === 'ally' ? <img src={actorSheet('units', person.imageId ?? person.id)} alt="" /> : <HeroIcon characterId={person.id} />}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </nav>
      {selected ? (
        <>
          {/* 出会っていないユニットは、光と、ドットが集まる演出を付けない（色が見えてしまうため）。影にするのは Exhibit。 */}
          <Exhibit id={selected.id} unmet={!met}>{ally
            ? <PixelHero kind="units" id={selected.imageId ?? selected.id} scale={3} rim={met ? WINDOWLIGHT : undefined} summon={met} />
            : <StandingHero id={selected.id} height={STAND} rim={met ? WINDOWLIGHT : undefined} summon={met} />}</Exhibit>
          <section className="kv-win kv-codexpage kv-people__page" aria-live="polite" data-unmet={met ? undefined : 'true'}>
            <header className="kv-select__head kv-people__head">
              <h2 className="kv-select__name"><FitText align="start" minScale={FIT_FLOOR}>{met ? selected.name : UNKNOWN}</FitText></h2>
              <span className="kv-select__class kv-people__class">
                {met && !ally && <i className="kv-gem" data-tone={CLASS_GEM[klass]} aria-hidden="true" />}
                <FitText align="start" minScale={FIT_FLOOR}>{!met ? UNKNOWN : ally ? '召喚' : CLASS_NAME[klass] ?? klass}</FitText>
              </span>
              <span className="kv-people__corner">
                {met && !ally && (selected.playable === false ? <span className="kv-chip kv-people__closed"><FitText>準備中・デッキ非公開</FitText></span> : (
                  <button type="button" className="kv-btn kv-people__deck" onClick={() => setDeckOpen(true)} disabled={deck.length === 0}>
                    初期デッキ<span>{deck.length}</span>
                  </button>
                ))}
              </span>
            </header>
            <p className="kv-select__desc kv-people__desc kv-scroll" key={`desc:${selected.id}`}>
              {!met ? 'まだ出会っていないユニットです。' : ally ? '' : selected.description?.trim() || 'キャラクター説明は未設定です。'}
            </p>
            {met
              ? <StatLine hp={selected.maxHp} attack={selected.attack} defense={selected.defense} energy={selected.energyPerTurn} draw={selected.drawPerTurn} />
              : <StatLine />}
            <div className="kv-select__abilities kv-people__abilities kv-scroll" key={selected.id}>
              {(met ? slotsOf(selected) : HIDDEN_SLOTS).map(slot => <Ability key={`${slot.kind}:${slot.name}`} {...slot} cardNames={names} />)}
            </div>
          </section>
        </>
      ) : <p className="kv-win kv-codexpage kv-codex__nothing">まだ誰にも出会っていません。</p>}
      {deckOpen && selected && met && <StartDeck hero={selected} onClose={() => setDeckOpen(false)} />}
    </>
  )
}
