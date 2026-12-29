// src/Client/src/v2/battle/ActorCheck.tsx
// 行動確認の画面。戦場で選んでいる人（味方・敵）の頭上の「行動確認」で開き、画面を切り替えて、その人の今の様子を見せる:
// 名前・HP・ブロック・状態、手札・山札・捨札・除外（味方は中身まで。敵は枚数と、図鑑と同じ行動デッキ）、ゲージと戦技・奥義、これまでの行動。
// 見ている間は何も送らない。閉じれば、選んでいる相手も戦いも、そのまま続く。出す物の決まりは checkModel.ts、見た目は styles/check.css。
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { BattleStateDto } from '../../api/types'
import { CardDesc } from '../../components/CardDesc'
import { reagentPopup } from '../../components/ReagentWord'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { toCharacterDemo, toHandCardDemo } from '../../screens/battleScreen/dtoAdapter'
import { CardFace } from '../ui/CardFace'
import { DeckShelf } from '../ui/DeckShelf'
import { HpBar, Sheet } from '../ui/kv'
import { PixelNumber } from '../ui/PixelNumber'
import { DeedDetail, DeedPic } from './ActionLog'
import { ActorFace, type Face } from './ActorFace'
import { actorCheckOf, deckCards, GAUGE_MAX, orderPile, seatSkills, type ActorCheck as Check, type CheckPileId } from './checkModel'
import { BattleCardFace } from './BattleCardFace'
import { readTurnDeeds } from './deedReader'
import type { Deed, Doer } from './deeds'
import { foeSkillsOf, meterLine, meterText, type FoeSkill } from './foeSkills'
import { usePeople, type FaceOf, type Person } from './logPeople'
import { characterOf, heroNameOf, type BattleRoom, type Names } from './seats'

type Props = {
  /** 今の戦い。 */
  state: BattleStateDto
  /** 見ている人。 */
  actorId: string
  names: Names
  onActor: (actorId: string) => void
  onClose: () => void
  /** その人の行動を、戦場で見直す（行動の記録の窓へ移る）。 */
  onReplay: (actorId: string) => void
  /** ルーム: ほかの人が何かした時の知らせ。 */
  subscribe?: BattleRoom['subscribe']
}

type TabId = CheckPileId | 'deck' | 'history'
type Tab = { id: TabId; label: string; count?: number }

// ---------------------------------------------------------------- 左: 今の様子

const PHASE_NAME = { calm: '静', motion: '動' } as const

function Profile({ check, face, turn }: { check: Check; face: Face; turn: number }) {
  const { names } = useCardCatalog()
  const { names: unitNames } = useUnitCatalog()
  const { catalog: characters } = useCharacterCatalog()
  const { catalog: units } = useUnitCatalog()
  const { actor, seat, foe } = check
  const { demo } = face
  const skills = seat ? seatSkills(face.heroId ? characters?.[face.heroId]?.skills : units?.[actor.definitionId]?.skills, seat) : []
  const foeSkills = foeSkillsOf(actor, turn)
  const energy = seat ? `${seat.energy}/${seat.energyPerTurn}` : foe ? (foe.energyPerTurn ? `${foe.energy}/${foe.energyPerTurn}` : String(foe.energy)) : null
  const draw = seat?.drawPerTurn ?? foe?.drawPerTurn ?? null
  const text = (value: string) => <CardDesc text={value} cardNames={names} unitNames={unitNames} compress={false} renderItemTerm={reagentPopup} />
  return (
    <aside className="kv-check__profile kv-scroll" aria-label="今の様子">
      <h3 className="kv-check__name"><ActorFace face={face} /><span>{face.name}</span>{face.down && <small>（倒れた）</small>}</h3>
      <HpBar current={actor.currentHp} max={actor.maxHp} />
      <dl className="kv-check__stats">
        {actor.blockDisplay > 0 && <div><dt>ブロック</dt><dd><PixelNumber value={actor.blockDisplay} tone="crystal" /></dd></div>}
        {demo.phase && <div><dt>位相</dt><dd data-phase={demo.phase}>{PHASE_NAME[demo.phase]}</dd></div>}
        {actor.attackPower !== undefined && <div><dt>攻撃力</dt><dd><PixelNumber value={actor.attackPower} tone="ruby" /></dd></div>}
        {actor.defensePower !== undefined && <div><dt>守備力</dt><dd><PixelNumber value={actor.defensePower} tone="crystal" /></dd></div>}
        {energy !== null && <div><dt>エナジー</dt><dd><PixelNumber value={energy} tone="gold" /></dd></div>}
        {draw !== null && draw > 0 && <div><dt>ドロー</dt><dd><PixelNumber value={draw} tone="violet" /></dd></div>}
        {foe?.counts.map(({ label, count }) => <div key={label}><dt>{label}</dt><dd><PixelNumber value={count} /><small>枚</small></dd></div>)}
      </dl>

      {(seat || foeSkills.length > 0) && (
        <section className="kv-check__part" aria-label="ゲージと戦技・奥義">
          <h4>ゲージと戦技・奥義</h4>
          {seat && skills.length > 0 && (
            <p className="kv-check__gauge" role="meter" aria-label="ゲージ" aria-valuemin={0} aria-valuemax={GAUGE_MAX} aria-valuenow={seat.gauge}>
              <span>ゲージ</span><PixelNumber value={`${seat.gauge}/${GAUGE_MAX}`} tone="gold" />
            </p>
          )}
          {seat && skills.length === 0 && <p className="kv-muted">戦技・奥義は持っていません。</p>}
          {skills.map(skill => (
            <div key={skill.id} className="kv-check__skill" data-skill={skill.id} data-due={skill.charged ? 'true' : undefined}>
              <p><i aria-hidden="true" /><small>{skill.kind}</small><b>{skill.name}</b><span>ゲージ {Math.min(seat?.gauge ?? 0, skill.gaugeCost)}/{skill.gaugeCost}{skill.energyCost > 0 && `・エナジー ${skill.energyCost}`}</span></p>
              {skill.description && <p className="kv-check__text">{text(skill.description)}</p>}
            </div>
          ))}
          {foeSkills.map(skill => <FoeSkillRow key={skill.key} skill={skill} text={text} />)}
        </section>
      )}

      <section className="kv-check__part" aria-label="状態">
        <h4>状態</h4>
        {demo.buffs.length === 0 ? <p className="kv-muted">付いている状態はありません。</p> : (
          <ul className="kv-check__buffs">
            {demo.buffs.map(buff => (
              <li key={buff.name} data-kind={buff.kind}>
                <img className="kv-icon" src={buff.icon} alt="" draggable={false} />
                <p><b>{buff.name} {buff.num}</b><span>{buff.desc}</span></p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  )
}

/** 敵の戦技・奥義 1 つ: 名前、ゲージ（今/要る数）か次に発動するターン、説明。 */
function FoeSkillRow({ skill, text }: { skill: FoeSkill; text: (value: string) => ReactNode }) {
  const { meter } = skill
  const due = skill.planned || skill.ready || (meter !== null && (meter.mode === 'gauge' ? meter.now >= meter.max : meter.left <= 0))
  return (
    <div className="kv-check__skill" data-skill={skill.id} data-due={due ? 'true' : undefined} data-planned={skill.planned ? 'true' : undefined}>
      <p><i aria-hidden="true" /><small>{skill.kind}</small><b>{skill.name}</b>{(meter || skill.planned) && <span>{!skill.planned && meter?.mode === 'gauge' ? `ゲージ ${meterText(skill)}` : meterText(skill)}</span>}</p>
      {(meter || skill.planned || skill.triggerText) && <p className="kv-check__text kv-muted">{meterLine(skill)}</p>}
      {skill.description && <p className="kv-check__text">{text(skill.description)}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- 右: これまでの行動

/** 読んだ分。'lost' = 読めなかったターン。 */
type Pages = { who: string; pages: Readonly<Record<number, readonly Deed[] | 'lost'>>; guards: Readonly<Record<number, number>> }

/** その人の行動を、今のターンから古い方へ順に読む。ルームでは、ほかの人が何かするたびに、今のターンを読み直す。 */
function useDeedPages(accountId: string, { participantId, actorInstanceId }: Doer, turn: number, subscribe: BattleRoom['subscribe'] | undefined) {
  const [book, setBook] = useState<Pages>({ who: actorInstanceId, pages: {}, guards: {} })
  if (book.who !== actorInstanceId) setBook({ who: actorInstanceId, pages: {}, guards: {} })
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let left = false
    const read = async (number: number) => {
      const page = await readTurnDeeds(accountId, { participantId, actorInstanceId }, number)
      if (left) return
      setBook((now) => {
        // 読めていたターンを、読み直しの失敗で消さない。
        if (now.who !== actorInstanceId || (!page && Array.isArray(now.pages[number]))) return now
        return { ...now, pages: { ...now.pages, [number]: page?.deeds ?? 'lost' }, guards: { ...now.guards, [number]: page?.guards ?? 0 } }
      })
    }
    const readAll = async () => { for (let number = turn; number > 0 && !left; number--) await read(number) }
    void readAll()
    const leave = subscribe?.(() => void read(turn))
    return () => {
      left = true
      leave?.()
    }
  }, [accountId, actorInstanceId, participantId, subscribe, tries, turn])
  return { ...book, retry: () => setTries(count => count + 1) }
}

type HistoryProps = { accountId: string; doer: Person; turn: number; faceOf: FaceOf; subscribe: BattleRoom['subscribe'] | undefined; onReplay: () => void }

/** 並べ方は、行動の記録の窓（ActionLog）と同じ。選ぶと、右に中身が出る（戦場で見直すのは、行動の記録の窓）。 */
function History({ accountId, doer, turn, faceOf, subscribe, onReplay }: HistoryProps) {
  const { pages, guards, retry } = useDeedPages(accountId, doer, turn, subscribe)
  const [chosen, setChosen] = useState<number | null>(null)
  const turns = Array.from({ length: turn }, (_, index) => turn - index)
  const all = turns.flatMap(number => { const page = pages[number]; return Array.isArray(page) ? page as readonly Deed[] : [] })
  const shown = all.find(deed => deed.entries[0].sequence === chosen)
  return (
    <div className="kv-check__history">
      <div className="kv-record__rows kv-scroll">
        {turns.map((number) => {
          const page = pages[number]
          return (
            <section key={number}>
              <h3>ターン{number}{guards[number] > 0 && <small> ジャストガード ×{guards[number]}</small>}</h3>
              <div className="kv-rec__fan" data-row="true">
                {page === undefined ? <p className="kv-rec__when">読み込み中…</p>
                  : page === 'lost' ? <p className="kv-rec__when">読み込めませんでした。<button type="button" className="kv-btn kv-btn--small" onClick={retry}>もう一度</button></p>
                    : page.length === 0 ? <p className="kv-rec__when">行動なし</p>
                      : page.map((deed) => {
                        const key = deed.entries[0].sequence
                        return (
                          <button key={key} type="button" className="kv-rec__chip" data-kind={deed.kind} aria-pressed={chosen === key} onClick={() => setChosen(current => current === key ? null : key)}>
                            <DeedPic deed={deed} doer={doer} faceOf={faceOf} /><span>{deed.name}{deed.kind === 'received' && <small>を受けた</small>}</span>
                          </button>
                        )
                      })}
              </div>
            </section>
          )
        })}
      </div>
      <aside className="kv-record__side" aria-live="polite">
        <div className="kv-rec__detail">
          {shown ? <DeedDetail deed={shown} doer={doer} faceOf={faceOf} /> : <p className="kv-muted">行動を選ぶと、ここに中身が出ます。</p>}
          <button type="button" className="kv-btn kv-btn--small kv-check__replay" onClick={onReplay}>戦場で見直す</button>
        </div>
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------- 画面

function tabsOf(check: Check, deck: number): Tab[] {
  const piles: Tab[] = check.seat?.piles.map(({ id, label, cards }) => ({ id, label, count: cards.length })) ?? []
  return [...piles, ...(check.foe && deck > 0 ? [{ id: 'deck' as const, label: '行動デッキ', count: deck }] : []), ...(check.doer ? [{ id: 'history' as const, label: '行動履歴' }] : [])]
}

export function ActorCheck({ state, actorId, names, onActor, onClose, onReplay, subscribe }: Props) {
  const { catalog: cards } = useCardCatalog()
  const { catalog: enemies } = useEnemyCatalog()
  const { catalog: units } = useUnitCatalog()
  const { catalog: characters } = useCharacterCatalog()
  const people = usePeople(state, names)
  const check = useMemo(() => actorCheckOf(state, actorId), [actorId, state])
  // 席を持たない人（記録の無い敵など）は、並びには入らないが、今の様子は見せる。
  const face = useMemo<Face | null>(() => {
    const person = people.find(one => one.actorInstanceId === actorId)
    if (person || !check) return person?.face ?? null
    const heroId = characterOf(state, actorId)
    const demo = toCharacterDemo(check.actor, { enemies, units, characters }, heroNameOf(state, actorId, names), heroId ?? undefined)
    return { name: demo.charName ?? demo.name, demo, heroId, down: check.actor.currentHp <= 0 }
  }, [actorId, characters, check, enemies, names, people, state, units])
  const deck = useMemo(() => check?.foe ? deckCards(enemies?.[check.actor.definitionId]?.deck) : [], [check, enemies])
  const deckCount = deck.reduce((sum, { count }) => sum + count, 0)
  const tabs = check ? tabsOf(check, deckCount) : []
  const [picked, setPicked] = useState<TabId | null>(null)
  const tab = tabs.find(one => one.id === picked) ?? tabs.at(0) ?? null
  // 見ている人がいなくなった（戦場から消えた）ら、閉じる。
  const gone = !check || !face
  useEffect(() => { if (gone) onClose() }, [gone, onClose])
  if (!check || !face) return null

  const person = people.find(one => one.actorInstanceId === actorId)
  const faceOf: FaceOf = id => people.find(one => one.actorInstanceId === id)?.face
  const pile = check.seat?.piles.find(one => one.id === tab?.id)
  const pileCards = pile ? orderPile(pile.id, pile.cards.map((card, index) => {
    const demo = toHandCardDemo(card, cards, Number.MAX_SAFE_INTEGER)
    return { key: `${card.instanceId}:${index}`, demo, name: demo.name }
  })) : []

  return (
    <Sheet labelledBy="kv-check-title" onClose={onClose} closeLabel="戦闘に戻る" className="kv-check">
      <header className="kv-check__head">
        <h2 id="kv-check-title">行動確認</h2>
        <div className="kv-record__topics" role="group" aria-label="だれを見るか">
          {people.map(({ actorInstanceId: id, face: one }) => (
            <button key={id} type="button" aria-pressed={id === actorId} aria-label={one.name} onClick={() => onActor(id)}><ActorFace face={one} /></button>
          ))}
        </div>
      </header>
      <Profile check={check} face={face} turn={state.turn} />
      <div className="kv-check__main">
        {tabs.length === 0 ? <p className="kv-muted">見られるカードの記録はありません。</p> : (
          <div className="kv-toggle kv-check__tabs" role="tablist" aria-label="見る物">
            {tabs.map(one => (
              <button key={one.id} type="button" role="tab" aria-selected={one.id === tab?.id} onClick={() => setPicked(one.id)}>{one.label}{one.count !== undefined && ` ${one.count}`}</button>
            ))}
          </div>
        )}
        {pile && (
          <>
            {pile.note && pileCards.length > 0 && <p className="kv-muted kv-check__note">{pile.note}</p>}
            <DeckShelf most={[1.2, 1.5]} className="kv-scroll kv-check__shelf">
              {scale => pileCards.length === 0 ? <p className="kv-muted">{pile.empty}</p> : pileCards.map(({ key, demo }) => <BattleCardFace key={key} demo={demo} scale={scale} />)}
            </DeckShelf>
          </>
        )}
        {tab?.id === 'deck' && (
          <>
            <p className="kv-muted kv-check__note">この敵が使う行動の一覧です（図鑑と同じ）。今の手札と山札の中身・引く順番は分かりません。</p>
            <DeckShelf most={[1.2, 1.5]} className="kv-scroll kv-check__shelf">
              {scale => deck.map(({ cardId, upgraded, count }) => (
                <div key={`${cardId}:${upgraded}`} className="kv-check__card" style={{ '--kv-scale': scale } as CSSProperties}>
                  <CardFace cardId={cardId} upgraded={upgraded} scale={scale} />
                  {count > 1 && <b aria-label={`${count}枚`}>×{count}</b>}
                </div>
              ))}
            </DeckShelf>
          </>
        )}
        {tab?.id === 'history' && person && (
          <History key={actorId} accountId={names.accountId} doer={person} turn={state.turn} faceOf={faceOf} subscribe={subscribe} onReplay={() => onReplay(actorId)} />
        )}
      </div>
    </Sheet>
  )
}
