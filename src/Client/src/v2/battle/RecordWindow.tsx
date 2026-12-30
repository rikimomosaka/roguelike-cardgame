// src/Client/src/v2/battle/RecordWindow.tsx
// 前のターンに起きた事を、元からたどる窓。画面の下に開き、戦場と上のレリックは見えたままにする。
// 項目を選ぶと、関わった相手・カード・レリックが戦場で光る。開いている間は、戦場を押しても、その人の分に切り替わるだけ（操作は届かない）。
// 記録の作り方は chronicle.ts、文は recordText.ts、光らせ方は spotlight.ts。
import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactElement } from 'react'
import type { BattleStateDto } from '../../api/types'
import { CardDesc, STATUS_DEFS } from '../../components/CardDesc'
import { reagentPopup } from '../../components/ReagentWord'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useRelicCatalog } from '../../hooks/useRelicCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { cardArt, intentIcon, potionIcon, relicIcon, statusIcon } from '../../presentation/assets'
import { toCharacterDemo } from '../../screens/battleScreen/dtoAdapter'
import { Sheet } from '../ui/kv'
import type { StageSize } from '../ui/useStageSize'
import { ActorFace, type Face } from './ActorFace'
import { fieldIcon, fieldView } from './battleField'
import { heroOf } from './battleModel'
import {
  about, allEffects, hpChanges, type Cause, type Effect, type Link, type NoRecord, type Phase, type Stray, type Topic, type TurnRecord, type What,
} from './chronicle'
import { toStage } from './grip'
import type { Point } from './layout'
import { causeWords, effectText, foldEffects, GAP_NOTE, NO_RECORD, PHASE_NAME, strayText, tallyText, type CauseWords } from './recordText'
import { shine, type Light } from './spotlight'

// ---------------------------------------------------------------- 窓の中で分け合う物

type Book = {
  chosen: number | null
  choose: (key: number) => void
  words: (cause: Cause) => CauseWords
  faceOf: (actorId: string) => Face | null
}
const BookContext = createContext<Book | null>(null)
function useBook(): Book {
  const book = useContext(BookContext)
  if (!book) throw new Error('記録の窓の外では使えない')
  return book
}

/** 元になった物の絵。敵や呼んだ仲間のカードは、使った本人の顔。 */
function CausePic({ cause }: { cause: Cause }) {
  const { faceOf } = useBook()
  const face = cause.actorId === null ? null : faceOf(cause.actorId)
  if (cause.kind === 'relic') return <img className="kv-rec__icon" src={relicIcon(cause.id)} alt="" draggable={false} />
  if (cause.kind === 'potion') return <img className="kv-rec__icon" src={potionIcon(cause.id)} alt="" draggable={false} />
  if (cause.kind === 'status') return <img className="kv-rec__icon" src={statusIcon(cause.id)} alt="" draggable={false} />
  const field = cause.kind === 'field' ? fieldIcon(fieldView(cause.id)?.known ?? null) : null
  if (field) return <img className="kv-rec__icon" src={field} alt="" draggable={false} />
  const art = (cause.kind === 'card' || cause.kind === 'power') && (!face || face.heroId) ? cardArt(cause.id, face?.heroId) : null
  if (art) return <img className="kv-rec__art" src={art} alt="" draggable={false} />
  return face && <ActorFace face={face} />
}

const signed = (value: number) => `${value > 0 ? '+' : '−'}${Math.abs(value)}`

/** 増減を、短く。長い文は、選んだ時に右へ出る。 */
function Marks({ what }: { what: What }): ReactElement {
  switch (what.kind) {
    case 'hit': return (
      <>
        {what.power !== null && <span className="kv-rec__mark"><img src={intentIcon('attack')} alt="アタック" draggable={false} />{what.power}</span>}
        {what.covered + what.guarded > 0 && <span className="kv-rec__mark" data-tone="block"><img src={intentIcon('block')} alt="ブロック" draggable={false} />−{what.covered + what.guarded}</span>}
        <span className="kv-rec__mark" data-tone={what.lost > 0 ? 'hurt' : 'safe'}>HP {what.lost > 0 ? `−${what.lost}` : '±0'}</span>
        {what.down && <span className="kv-rec__mark" data-tone="down">倒れた</span>}
      </>
    )
    case 'cover': return <span className="kv-rec__mark" data-tone="block"><img src={intentIcon('block')} alt="ブロック" draggable={false} />−{what.amount}</span>
    case 'block': return <span className="kv-rec__mark" data-tone="block"><img src={intentIcon('block')} alt="ブロック" draggable={false} />{signed(what.amount)}</span>
    case 'heal': return <span className="kv-rec__mark" data-tone="heal">HP +{what.amount}</span>
    case 'gauge': return <span className="kv-rec__mark" data-tone="gauge">ゲージ {signed(what.amount)}</span>
    case 'status': return <span className="kv-rec__mark"><img src={statusIcon(what.id)} alt="" draggable={false} />{STATUS_DEFS[what.id]?.name ?? what.id} {signed(what.amount)}</span>
    case 'charge': return <span className="kv-rec__mark" data-tone="charge"><i className="kv-bolt" aria-hidden="true" />{what.engraved ? '刻印 ' : ''}帯電 {signed(what.amount)}</span>
    case 'discharge': return what.cleared
      ? <span className="kv-rec__mark" data-tone="safe"><i className="kv-bolt" aria-hidden="true" />絶縁テープ 帯電 {signed(-what.amount)}</span>
      : what.short > 0
        ? <span className="kv-rec__mark" data-tone="safe"><i className="kv-bolt" aria-hidden="true" />放電 不発（あと{what.short}）</span>
        : <span className="kv-rec__mark" data-tone="charge"><i className="kv-bolt" aria-hidden="true" />放電 帯電 {signed(-what.amount)}</span>
    case 'engrave': return <span className="kv-rec__mark" data-tone="charge"><img src={intentIcon('engrave_charge')} alt="" draggable={false} />蓄電を刻印 ×{what.amount}</span>
  }
}

// ---------------------------------------------------------------- 並び

function CauseChip({ link }: { link: Link }) {
  const { chosen, choose, words } = useBook()
  return (
    <button type="button" className="kv-rec__chip" data-kind={link.cause.kind} aria-pressed={chosen === link.key} onClick={() => choose(link.key)}>
      <CausePic cause={link.cause} /><span>{words(link.cause).name}</span>
    </button>
  )
}

function EffectPlate({ effect, times }: { effect: Effect; times: number }) {
  const { chosen, choose, faceOf } = useBook()
  const face = faceOf(effect.targetId)
  return (
    <button type="button" className="kv-rec__plate" aria-pressed={chosen === effect.key} onClick={() => choose(effect.key)} aria-label={`${face?.name ?? ''}: ${effectText(effect.what)}${times > 1 ? `（${times}回）` : ''}`}>
      {face && <ActorFace face={face} />}<Marks what={effect.what} />{times > 1 && <small>×{times}</small>}
    </button>
  )
}

/** 元 → 起きた事 → その続き。線で結ぶのは、由来が確かめられた所だけ。 */
function LinkRow({ link }: { link: Link }) {
  return (
    <div className="kv-rec__link">
      <CauseChip link={link} />
      <i className="kv-rec__arrow" aria-hidden="true" />
      <div className="kv-rec__fan">
        {foldEffects(link.effects).map(({ effect, times }) => (
          <div key={effect.key} className="kv-rec__effect">
            <EffectPlate effect={effect} times={times} />
            {effect.links.map(next => (
              <div key={next.key} className="kv-rec__next"><i className="kv-rec__arrow" aria-hidden="true" /><LinkRow link={next} /></div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

const PHASES: readonly Phase[] = ['start', 'plan', 'end', 'next']

/** 元が確かめられない出来事: 線では結ばず、起きた順に、その時に使っていた物を添える。 */
function StrayRows({ strays }: { strays: readonly Stray[] }) {
  const { words } = useBook()
  const groups: { key: number; head: string; items: Stray[] }[] = []
  for (const stray of strays) {
    const head = stray.when ? `「${words(stray.when).name}」を使っている間` : PHASE_NAME[stray.phase]
    const last = groups.at(-1)
    if (last?.head === head) last.items.push(stray)
    else groups.push({ key: stray.key, head, items: [stray] })
  }
  return (
    <section className="kv-rec__strays">
      <h3>元は不明（起きた順）</h3>
      <div>
        {groups.map(({ key, head, items }) => (
          <div key={key} className="kv-rec__link">
            <span className="kv-rec__when">{head}</span>
            <div className="kv-rec__fan" data-row="true">
              {items.map(({ effect }) => <EffectPlate key={effect.key} effect={effect} times={1} />)}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- 選んだ物

type Item = { cause: Cause | null; effect: Effect | null; stray: Stray | null }

function itemsOf({ chains, strays }: Pick<TurnRecord, 'chains' | 'strays'>): ReadonlyMap<number, Item> {
  const items = new Map<number, Item>()
  const walk = (link: Link) => {
    items.set(link.key, { cause: link.cause, effect: null, stray: null })
    for (const effect of link.effects) {
      items.set(effect.key, { cause: link.cause, effect, stray: null })
      effect.links.forEach(walk)
    }
  }
  chains.forEach(walk)
  for (const stray of strays) items.set(stray.effect.key, { cause: null, effect: stray.effect, stray })
  return items
}

const PILES = [['hand', '手札'], ['drawPile', '山札'], ['discardPile', '捨札'], ['exhaustPile', '除外']] as const
/** 自分たちのカードが、今どこにあるか。 */
function cardPlace(state: BattleStateDto, cardId: string): string {
  const place = [state, ...state.participants ?? []].flatMap(seat => PILES.filter(([pile]) => seat[pile].some(card => card.instanceId === cardId)).map(([, name]) => name))[0]
  return place === '手札' ? '今も手札にあります。' : place === '除外' ? '今は除外されています。' : place ? `今は${place}にあります。` : 'もう場にありません。'
}

type DetailProps = { item: Item; state: BattleStateDto }

function Detail({ item: { cause, effect, stray }, state }: DetailProps) {
  const { names } = useCardCatalog()
  const { names: units } = useUnitCatalog()
  const { words, faceOf } = useBook()
  const about = cause && words(cause)
  const face = effect && faceOf(effect.targetId)
  if (effect) {
    return (
      <div className="kv-rec__detail">
        <h3>{face && <ActorFace face={face} />}{face?.name}{face?.down && <small>（倒れた）</small>}</h3>
        <p>{effectText(effect.what)}</p>
        {about && <p className="kv-muted">元: {about.kind}「{about.name}」</p>}
        {stray && <p className="kv-muted">{strayText(stray.when && words(stray.when).name, stray.phase)}</p>}
      </div>
    )
  }
  if (!cause || !about) return null
  const user = cause.actorId === null ? null : faceOf(cause.actorId)
  const own = !!user?.heroId
  return (
    <div className="kv-rec__detail">
      <h3><CausePic cause={cause} />{about.name}</h3>
      <p className="kv-muted">
        {user && !own ? `${user.name}の${about.kind}。${user.down ? '使った本人は、もう倒れています。' : ''}` : `${about.kind}。`}
        {cause.kind === 'card' && own && cause.cardId !== null && cardPlace(state, cause.cardId)}
      </p>
      {about.text && <p><CardDesc text={about.text} cardNames={names} unitNames={units} compress={false} renderItemTerm={reagentPopup} /></p>}
    </div>
  )
}

// ---------------------------------------------------------------- 窓

type Props = {
  record: TurnRecord | NoRecord
  topic: Topic
  onTopic: (topic: Topic) => void
  onClose: () => void
  state: BattleStateDto
  accountId: string
  stage: StageSize
  /** 窓の上の端（体力の棒の、すぐ下）。 */
  top: number
  /** 戦場の、その場所にいる人。 */
  whoIsAt: (point: Point) => string | null
  /** 選んだ物まで、元から光を走らせる。 */
  onTrace: (from: Cause | null, to: string | null) => void
}

const sameTopic = (a: Topic, b: Topic) => typeof a === 'object' && typeof b === 'object' ? a.actorId === b.actorId : a === b
const NOTHING: Light = { actorId: null, cardId: null, relicId: null }

/** 選んだ物が、今の戦場のどれか。もう居ない・無い物は光らせない。 */
function lightOf(item: Item | undefined, state: BattleStateDto): Light {
  if (!item) return NOTHING
  const { cause, effect } = item
  if (effect) return { ...NOTHING, actorId: effect.targetId }
  if (!cause || cause.kind === 'potion') return NOTHING
  if (cause.kind === 'relic') return { ...NOTHING, relicId: cause.id }
  const ours = [state, ...state.participants ?? []].some(seat => seat.hand.some(card => card.instanceId === cause.cardId))
  if (cause.kind === 'card' && ours) return { ...NOTHING, cardId: cause.cardId }
  const hero = state.participants?.some(seat => seat.actorInstanceId === cause.actorId && seat.characterId)
  // 自分のカードが手札に無い時に、使った本人を代わりに光らせると、起きた相手と紛れる。
  return cause.kind === 'card' && hero ? NOTHING : { ...NOTHING, actorId: cause.actorId }
}

export function RecordWindow({ record, topic, onTopic, onClose, state, accountId, stage, top, whoIsAt, onTrace }: Props) {
  const { catalog: cards } = useCardCatalog()
  const { catalog: potions } = usePotionCatalog()
  const { catalog: relics } = useRelicCatalog()
  const { catalog: enemies } = useEnemyCatalog()
  const { catalog: units } = useUnitCatalog()
  const { catalog: characters } = useCharacterCatalog()
  const written = typeof record === 'string' ? null : record
  const [chosen, setChosen] = useState<number | null>(null)
  // 話を替えたら、選び直す。
  const [seen, setSeen] = useState(topic)
  if (!sameTopic(seen, topic)) {
    setSeen(topic)
    setChosen(null)
  }

  const faces = useMemo(() => new Map(Object.values(written?.cast ?? {}).map(({ actor, characterId }): [string, Face] => {
    const demo = toCharacterDemo(actor, { enemies, units, characters }, accountId, characterId ?? undefined)
    return [actor.instanceId, { name: demo.charName ?? demo.name, demo, heroId: actor.definitionId === 'hero' ? characterId : null, down: actor.currentHp <= 0 }]
  })), [accountId, characters, enemies, units, written])
  const heroId = heroOf(state)?.instanceId
  const shown = useMemo(() => written && about(written, topic, heroId), [heroId, topic, written])
  const items = useMemo(() => shown ? itemsOf(shown) : new Map<number, Item>(), [shown])
  const book = useMemo<Book | null>(() => written && {
    chosen, choose: key => setChosen(current => current === key ? null : key),
    words: cause => causeWords(cause, written, { cards, relics, potions, characters }),
    faceOf: actorId => faces.get(actorId) ?? null,
  }, [cards, characters, chosen, faces, potions, relics, written])

  const item = chosen === null ? undefined : items.get(chosen)
  const { actorId, cardId, relicId } = lightOf(item, state)
  useEffect(() => shine({ actorId, cardId, relicId }, top), [actorId, cardId, relicId, top])
  useEffect(() => {
    if (item) onTrace(item.cause, item.effect?.targetId ?? null)
  }, [item, onTrace])

  const changes = useMemo(() => written ? hpChanges(written) : {}, [written])
  const touched = useMemo(() => new Set(written ? allEffects(written).flatMap(({ what, targetId }) => what.kind === 'gauge' ? [] : targetId) : []), [written])
  const people = Object.values(written?.cast ?? {}).map(({ actor }) => actor).filter(({ instanceId }) => touched.has(instanceId))
    .sort((a, b) => a.side === b.side ? a.slotIndex - b.slotIndex : a.side === 'Ally' ? -1 : 1)
  const gauges = written && about(written, 'gauge', heroId)
  const gauge = !!gauges && gauges.chains.length + gauges.strays.length > 0
  const focus = typeof topic === 'object' ? faces.get(topic.actorId) : null

  return (
    <Sheet labelledBy="kv-record-title" onClose={onClose} className="kv-record" style={{ '--kv-record-top': `${top}px` } as CSSProperties}
      onOutside={(event) => {
        // 戦場の人を押したら、その人の分に切り替える。それ以外の所なら閉じる。
        const id = written && whoIsAt(toStage(event, event.currentTarget, stage))
        if (id && !(typeof topic === 'object' && topic.actorId === id)) onTopic({ actorId: id })
        else if (!id) onClose()
      }}>
      <header className="kv-record__head">
        <h2 id="kv-record-title">{written ? `ターン${written.turn}に起きた事` : '前のターンの記録'}</h2>
        {written && (
          <div className="kv-record__topics" role="group" aria-label="だれの分を見るか">
            <button type="button" aria-pressed={topic === 'all'} onClick={() => onTopic('all')}>全部</button>
            {people.map(({ instanceId }) => {
              const face = faces.get(instanceId)
              const change = changes[instanceId] ?? 0
              return face && (
                <button key={instanceId} type="button" aria-pressed={typeof topic === 'object' && topic.actorId === instanceId} aria-label={`${face.name}${change === 0 ? '' : ` HP ${signed(change)}`}`} onClick={() => onTopic({ actorId: instanceId })}>
                  <ActorFace face={face} />{change !== 0 && <b data-tone={change < 0 ? 'hurt' : 'heal'}>{signed(change)}</b>}
                </button>
              )
            })}
            {gauge && <button type="button" aria-pressed={topic === 'gauge'} onClick={() => onTopic('gauge')}>ゲージ</button>}
          </div>
        )}
      </header>
      {typeof record === 'string' && <p className="kv-record__none">{NO_RECORD[record]}</p>}
      {book && written && shown && (
        <BookContext.Provider value={book}>
          <div key={typeof topic === 'object' ? topic.actorId : topic} className="kv-record__rows kv-scroll">
            {written.gap && <p className="kv-muted">{GAP_NOTE[written.gap]}</p>}
            {shown.chains.length + shown.strays.length === 0 && <p className="kv-muted">このターンに変わった事はありません。</p>}
            {PHASES.map(phase => {
              const chains = shown.chains.filter(chain => chain.phase === phase)
              return chains.length > 0 && (
                <section key={phase}><h3>{PHASE_NAME[phase]}</h3><div>{chains.map(chain => <LinkRow key={chain.key} link={chain} />)}</div></section>
              )
            })}
            {shown.strays.length > 0 && <StrayRows strays={shown.strays} />}
          </div>
          <aside className="kv-record__side" aria-live="polite">
            {item ? <Detail item={item} state={state} /> : (
              <div className="kv-rec__detail">
                {focus && <h3><ActorFace face={focus} />{focus.name}</h3>}
                {focus && <p>{tallyText(allEffects(shown).filter(({ targetId }) => typeof topic === 'object' && targetId === topic.actorId))}</p>}
                <p className="kv-muted">項目を選ぶと、関わった物が光ります。戦場の相手を押すと、その相手の分だけになります。</p>
              </div>
            )}
          </aside>
        </BookContext.Provider>
      )}
    </Sheet>
  )
}
