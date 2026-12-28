// src/Client/src/v2/battle/ActionLog.tsx
// 行動の記録の窓。味方と敵の 1 人ずつ、使ったカード・ポーション・戦技・奥義を、ターンごとに使った順で並べる。
// 選ぶと、その行動を上の戦場で見せ直す（projector.ts）。「再生」は、そのターンの行動を続けて見せる。
// 見ている間は何も送らない。閉じれば、今の戦いがそのまま映る。並べ方は deeds.ts、見た目は「前のターンの記録」（RecordWindow）と同じ .kv-record。
import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties } from 'react'
import { getBattleReplay } from '../../api/battle'
import type { BattleStateDto } from '../../api/types'
import { CardDesc } from '../../components/CardDesc'
import { reagentPopup } from '../../components/ReagentWord'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { actorSheet, cardArt, intentIcon, potionIcon } from '../../presentation/assets'
import { toCharacterDemo } from '../../screens/battleScreen/dtoAdapter'
import { Sheet } from '../ui/kv'
import type { StageSize } from '../ui/useStageSize'
import { ActorFace, SpriteFace, type Face } from './ActorFace'
import { DEED_NAME, deedIcon, deedsOf, stateAt, type Deed, type Doer } from './deeds'
import { toStage } from './grip'
import type { Point } from './layout'
import type { Projector } from './projector'
import { characterOf, heroNameOf, type BattleRoom, type Names } from './seats'

type Person = Doer & { face: Face }

/** 並べる人: 味方、敵の順。 */
function usePeople(state: BattleStateDto, { accountId, characters: characterNames, room }: Names): readonly Person[] {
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

/** 見せ直している所: ターンの何件目まで見せたか。one = 1 件だけ、on = 続けて流している。tail = 最後まで流し終えて、続きを待っている。 */
type Reel = { turn: number; at: number; running: 'one' | 'on' | null; tail?: boolean }
/** 読んだ分。'lost' = 読めなかったターン。 */
type Book = { guards:Readonly<Record<number,number>>; who: string; pages: Readonly<Record<number, readonly Deed[] | 'lost'>>; reel: Reel | null }
const blank = (who: string): Book => ({ who, pages: {}, guards:{}, reel: null })
const pageOf = ({ pages }: Book, turn: number): readonly Deed[] => {
  const page = pages[turn]
  return page === undefined || page === 'lost' ? [] : page
}

// ---------------------------------------------------------------- 並びと、選んだ物

type FaceOf = (actorId: string | null) => Face | undefined

function DeedPic({ deed: { kind, entries: [entry] }, doer, faceOf }: { deed: Deed; doer: Person; faceOf: FaceOf }) {
  const { catalog } = useCardCatalog()
  if (kind === 'potion') return <img className="kv-rec__icon" src={potionIcon(entry.ability?.definitionId ?? 'unknown')} alt="" draggable={false} />
  // サモンカードは、呼ぶ相手の顔。
  const summon = kind === 'card' ? catalog?.[entry.card?.definitionId ?? '']?.summon : null
  if (summon) return <SpriteFace image={actorSheet(summon.isEnemy ? 'enemies' : 'units', summon.imageId, 'stand')} mirrored={summon.isEnemy} />
  const art = kind === 'card' && doer.face.heroId ? cardArt(entry.card?.definitionId, doer.face.heroId) : null
  if (art) return <img className="kv-rec__art" src={art} alt="" draggable={false} />
  if (kind === 'card') return <img className="kv-rec__icon" src={intentIcon(deedIcon(entry))} alt="" draggable={false} />
  const face = kind === 'received' ? faceOf(entry.actorInstanceId) : doer.face
  return face && <ActorFace face={face} />
}

function DeedDetail({ deed, doer, faceOf }: { deed: Deed; doer: Person; faceOf: FaceOf }) {
  const { names } = useCardCatalog()
  const { names: units } = useUnitCatalog()
  const { kind, name, text, entries: [{ card, ability, actorInstanceId, source }] } = deed
  const costs = [
    (card?.paidCost ?? ability?.energyCost ?? 0) > 0 && `エナジー${card?.paidCost ?? ability?.energyCost}`, (ability?.comboGaugeCost ?? 0) > 0 && `ゲージ${ability?.comboGaugeCost}`,
  ].filter(Boolean).join('・')
  return (
    <>
      <h3><DeedPic deed={deed} doer={doer} faceOf={faceOf} />{name}</h3>
      <p className="kv-muted">{kind === 'received' ? `${faceOf(actorInstanceId)?.name ?? source?.actorDisplayName ?? 'ほかの人'}から受けた効果。` : `${doer.face.name}の${DEED_NAME[kind]}。${costs && `${costs}を使った。`}`}</p>
      {deed.entries.some(entry=>entry.effects.some(e=>e.blockImpact?.kind==='JustGuard')) && <p>ジャストガード！</p>}
      {text && <p><CardDesc text={text} cardNames={names} unitNames={units} compress={false} renderItemTerm={reagentPopup} /></p>}
    </>
  )
}

/** その時点で、手元にあった物。敵の手札は、枚数だけ。 */
function Holdings({ scene, doer: { participantId } }: { scene: BattleStateDto; doer: Doer }) {
  const { names } = useCardCatalog()
  const seat = scene.participants?.find(one => one.participantId === participantId)
  const foe = scene.enemyParticipants?.find(one => one.participantId === participantId)
  if (foe) return <p className="kv-muted">エナジー {foe.energy}・手札 {foe.handCount}枚</p>
  if (!seat) return null
  const { energy, energyPerTurn, hand, drawPile, discardPile } = seat
  return (
    <p className="kv-muted">
      エナジー {energy}/{energyPerTurn}・山札 {drawPile.length}・捨札 {discardPile.length}<br />
      手札: {hand.map(card => `${names[card.cardDefinitionId] ?? card.cardDefinitionId}${card.isUpgraded ? '+' : ''}`).join('、') || 'なし'}
    </p>
  )
}

// ---------------------------------------------------------------- 窓

type Props = {
  /** 今の戦い（並べる人とターンの数を決める）と、戦場に映している時点。 */
  state: BattleStateDto
  scene: BattleStateDto
  names: Names
  /** 今見ている人と、操作している席。 */
  doerId: string
  seat: string | null
  onDoer: (actorId: string) => void
  onClose: () => void
  projector: Projector
  stage: StageSize
  /** 窓の上の端（体力の棒の、すぐ下）。 */
  top: number
  whoIsAt: (point: Point) => string | null
  /** ルーム: ほかの人が何かした時の知らせ。 */
  subscribe?: BattleRoom['subscribe']
  /** ルーム: ターンが解決した。見せている 1 件が終わったら閉じる。 */
  called: boolean
}

export function ActionLog(props: Props) {
  const people = usePeople(props.state, props.names)
  const doer = people.find(({ actorInstanceId }) => actorInstanceId === props.doerId) ?? people.at(0)
  return doer ? <LogWindow {...props} people={people} doer={doer} /> : null
}

function LogWindow({ state: { turn }, scene, names: { accountId }, people, doer, seat, onDoer, onClose, projector, stage, top, whoIsAt, subscribe, called }: Props & { people: readonly Person[]; doer: Person }) {
  const { participantId, actorInstanceId, face: { heroId } } = doer
  const [book, setBook] = useState(() => blank(actorInstanceId))
  if (book.who !== actorInstanceId) setBook(blank(actorInstanceId))
  const { pages, reel } = book
  /** 流している途中でも、いちばん新しい並びと知らせを見る。 */
  const latest = useRef({ book, called })
  useEffect(() => { latest.current = { book, called } })
  const roll = (next: Reel) => setBook(now => now.who === actorInstanceId ? { ...now, reel: next } : now)

  // 人を替えた時と閉じた時は、見せている物を片付ける。
  useEffect(() => {
    projector.sitAs(heroId ? participantId : seat, seat)
    return projector.clear
  }, [heroId, participantId, projector, seat])

  /** そのターンの at 件目から見せる。on = 続きも流す。 */
  const play = async (at: number, number: number, on: boolean) => {
    for (let now = at; ; now++) {
      const deed = pageOf(latest.current.book, number)[now]
      if (!deed) return
      roll({ turn: number, at: now, running: on ? 'on' : 'one' })
      if (!await projector.run(deed.entries)) return
      const more = pageOf(latest.current.book, number).length > now + 1
      const next = on && more && !latest.current.called
      roll({ turn: number, at: now + 1, running: next ? 'on' : null, tail: on && !more })
      if (!next) return
    }
  }
  const stop = (number: number, at: number) => {
    const still = stateAt(pageOf(book, number), at)
    roll({ turn: number, at, running: null })
    if (still) projector.still(still)
  }

  // 今のターンから、古い方へ順に読む。ルームでは、ほかの人が何かするたびに、今のターンを読み直す。
  const [tries, setTries] = useState(0)
  const receive = useEffectEvent((number: number, page: readonly Deed[] | 'lost', guards:number) => {
    setBook((now) => {
      if (now.who !== actorInstanceId || (page === 'lost' && pageOf(now, number).length > 0)) return now
      return { ...now, guards:{...now.guards,[number]:guards}, pages: { ...now.pages, [number]: page } }
    })
    // 最後まで流し終えて待っている間に、続きの行動が届いた。
    if (page !== 'lost' && reel?.tail && reel.turn === number && page.length > reel.at) window.setTimeout(() => void play(reel.at, number, true))
  })
  useEffect(() => {
    let left = false
    const read = async (number: number) => {
      const entries = await getBattleReplay(accountId, { participantId, actorInstanceId, turn: number }).then(r=>r.entries,()=>null)
      if (left) return
      const guards = entries?.filter(e=>e.isResolution).flatMap(e=>e.effects)
        .filter(e=>e.targetActorInstanceId===actorInstanceId && e.blockImpact?.kind==='JustGuard').length??0
      receive(number, entries?deedsOf(entries, { participantId, actorInstanceId }):'lost',guards)
    }
    const readAll = async () => { for (let number = turn; number > 0 && !left; number--) await read(number) }
    void readAll()
    const leave = subscribe?.(() => void read(turn))
    return () => {
      left = true
      leave?.()
    }
  }, [accountId, actorInstanceId, participantId, subscribe, tries, turn])

  const running = reel?.running ?? null
  useEffect(() => { if (called && running === null) onClose() }, [called, onClose, running])

  const turns = Array.from({ length: turn }, (_, index) => turn - index)
  const newest = turns.find(number => pageOf(book, number).length > 0) ?? turn
  const here = reel ?? { turn: newest, at: 0, running: null }
  const length = pageOf(book, here.turn).length
  /** 見せている（か、見せ終わった）1 件。 */
  const shownAt = running ? here.at : here.at - 1
  const shown = reel && pageOf(book, here.turn)[shownAt]
  const faceOf: FaceOf = id => people.find(person => person.actorInstanceId === id)?.face

  return (
    <Sheet labelledBy="kv-log-title" onClose={onClose} className="kv-record kv-record--log" style={{ '--kv-record-top': `${top}px` } as CSSProperties}
      onOutside={(event) => {
        const id = whoIsAt(toStage(event, event.currentTarget, stage))
        if (id && id !== actorInstanceId && faceOf(id)) onDoer(id)
        else if (!id) onClose()
      }}>
      <header className="kv-record__head">
        <h2 id="kv-log-title">行動の記録</h2>
        <div className="kv-record__topics" role="group" aria-label="だれの行動を見るか">
          {people.map(({ actorInstanceId: id, face }) => (
            <button key={id} type="button" aria-pressed={id === actorInstanceId} aria-label={face.name} onClick={() => onDoer(id)}><ActorFace face={face} /></button>
          ))}
        </div>
        <div className="kv-reelbar" role="group" aria-label={`ターン${here.turn}の再生 ${here.at}/${length}`}>
          <button type="button" className="kv-btn kv-btn--small" aria-label="ひとつ前" disabled={here.at <= 0} onClick={() => stop(here.turn, here.at - 1)}><i data-mark="prev" /></button>
          <button type="button" className="kv-btn kv-btn--small kv-btn--key" disabled={length === 0}
            onClick={() => { if (running) stop(here.turn, here.at); else void play(here.at < length ? here.at : 0, here.turn, true) }}>
            <i data-mark={running ? 'pause' : 'play'} />{running ? '停止' : '再生'}
          </button>
          <button type="button" className="kv-btn kv-btn--small" aria-label="ひとつ後" disabled={here.at >= length} onClick={() => stop(here.turn, here.at + 1)}><i data-mark="next" /></button>
        </div>
      </header>
      <div key={actorInstanceId} className="kv-record__rows kv-scroll">
        {turns.map((number) => {
          const page = pages[number]
          return (
            <section key={number}>
              <h3>ターン{number}{book.guards[number]>0 && <small> ジャストガード ×{book.guards[number]}</small>}</h3>
              <div className="kv-rec__fan" data-row="true">
                {page === undefined ? <p className="kv-rec__when">読み込み中…</p>
                  : page === 'lost' ? <p className="kv-rec__when">読み込めませんでした。<button type="button" className="kv-btn kv-btn--small" onClick={() => setTries(count => count + 1)}>もう一度</button></p>
                    : page.length === 0 ? <p className="kv-rec__when">行動なし</p>
                      : page.map((deed, at) => {
                        const on = reel?.turn === number && at === shownAt
                        return (
                          <button key={deed.entries[0].sequence} type="button" className="kv-rec__chip" data-kind={deed.kind} aria-pressed={on} data-running={on && running ? 'true' : undefined}
                            onClick={() => void play(at, number, false)}>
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
          {shown ? <DeedDetail deed={shown} doer={doer} faceOf={faceOf} /> : (
            <>
              <h3><ActorFace face={doer.face} />{doer.face.name}</h3>
              <p className="kv-muted">行動を選ぶと、上の戦場でもう一度見られます。</p>
            </>
          )}
          <Holdings scene={scene} doer={doer} />
        </div>
      </aside>
    </Sheet>
  )
}
