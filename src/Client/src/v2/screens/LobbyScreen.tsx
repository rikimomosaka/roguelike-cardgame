// src/Client/src/v2/screens/LobbyScreen.tsx
// ルームの待合。番号を伝えて集まり、各自が自分のキャラクターを 1 人選んで「準備できた」を押す。ホストが開始すると、全員の旅が始まる。
// 画面の作りはキャラクター選択と同じで、輪の上に番号と席が並ぶ。席の様子は RoomContext が持つ（サーバーの知らせで取り直す）。
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { leaveRoom, setRoomCharacter, setRoomReady, startRoom } from '../../api/rooms'
import { carriedOf, isCarryConflict, setRoomSummonCarry } from '../../api/summonCarry'
import type { RoomDto } from '../../api/types'
import { FitText } from '../../components/FitText'
import { useAccount } from '../../context/AccountContext'
import { useRoom } from '../../room/RoomContext'
import { SEAT_COLORS } from '../../room/roomView'
import { useKvSound } from '../ui/kvHooks'
import { SeatFace } from '../ui/SeatFace'
import { useStageSize } from '../ui/useStageSize'
import { usePlace } from '../world/world'
import { CarrySheet, CarrySlot } from './CarrySlot'
import { HeroRing, HeroShelf, HeroWindow, StartDeck, type TileTag } from './HeroPick'
import { ROOM_SEATS, isHostSeat, readLobby, seatState } from './lobby'
import { useRoster } from './useRoster'
import { useSummonCarry } from './useSummonCarry'

type Props = {
  /** ランが始まった（自分が開始した・ホストが開始した）。 */
  onStarted: () => void
  /** 自分でルームを出た。 */
  onLeft: () => void
}

/** 番号を写した・写せなかった知らせを、出しておく長さ。 */
const COPIED_MS = 3000
/** 立ち姿の頭と、上にある番号と席の窓との間（舞台の px）。 */
const ROOM_GAP = 8

export function LobbyScreen({ onStarted, onLeft }: Props) {
  const { accountId } = useAccount()
  const { room, setRoom, refresh: refreshRoom, connectionState } = useRoom()
  const sound = useKvSound()
  const stage = useStageSize()
  const roster = useRoster()
  /** 右の窓で見ている主人公（押すまでは、自分の選んだ人）。 */
  const [looked, setLooked] = useState<string | null>(null)
  const [deckOpen, setDeckOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  /** 番号と席の窓の下の端（舞台の px）。立ち姿は、その下に収める（窓の縁で頭を切らない）。 */
  const roomRef = useRef<HTMLElement>(null)
  const [roomFoot, setRoomFoot] = useState<number | null>(null)
  /** 持ち込むサモンカード（各自 1 枚まで。api/summonCarry.ts）。 */
  const { offer: carry, refresh: refreshCarry } = useSummonCarry(accountId)
  const [carried, setCarried] = useState<string | null>(null)
  const [carryOpen, setCarryOpen] = useState(false)
  usePlace('lobby')

  useLayoutEffect(() => {
    const panel = roomRef.current
    if (!panel) return
    const measure = () => setRoomFoot(panel.offsetHeight > 0 ? panel.offsetTop + panel.offsetHeight : null)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(panel)
    return () => watch.disconnect()
  }, [])

  // ランが始まったら（ホストが開始した知らせで取り直した時も）、旅へ。
  const started = useRef(false)
  useEffect(() => {
    if (room?.phase !== 'InRun' || started.current) return
    started.current = true
    onStarted()
  }, [onStarted, room?.phase])
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  const { mine, host, canStart, hint } = readLobby(room, accountId ?? '')
  const shown = looked ?? mine?.characterId ?? roster.first
  const hero = (shown && roster.heroes?.[shown]) || null
  function tagOf(id: string): TileTag | undefined {
    const owner = room?.seats.find(seat => seat.characterId === id)
    if (!owner) return undefined
    return owner === mine ? { label: 'あなたのキャラクター', note: 'あなた' } : { label: `${owner.accountId} が選択中`, note: owner.accountId, taken: true }
  }
  const tag = shown ? tagOf(shown) : undefined

  /** 返事の席の様子を返す（断られた・送らなかった時は null）。 */
  async function send(command: (account: string) => Promise<RoomDto>): Promise<RoomDto | null> {
    if (!accountId || busyRef.current) return null
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const answer = await command(accountId)
      setRoom(answer)
      return answer
    } catch (caught) {
      sound.se('error')
      setError(caught instanceof Error ? caught.message : '操作できませんでした。')
      // 「もう持っていない・ほかの人が選んだ・開始が重なった」と断られたら、席と持ち込める札を取り直す（サーバーの文は出したまま）。
      if (isCarryConflict(caught)) {
        void refreshRoom()
        void refreshCarry()
      }
      return null
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  /** 続けて押した時は、返事を待ってから、最後に押した人を選ぶ。 */
  const wish = useRef<{ id: string | null } | null>(null)
  async function choose(id: string | null) {
    wish.current = { id }
    // キャラクターを替えても、持ち込む 1 枚はそのまま（サーバーは、添えずに送ると持ち込みを外すので、今の 1 枚を添えて送る）。選ぶのをやめた時は、持ち込みも外れる。
    const connected = carry?.link === 'connected'
    let keep = connected ? carriedOf(mine) : null
    while (wish.current && !busyRef.current) {
      const next = wish.current.id
      wish.current = null
      const card = keep
      const answer = await send(account => next && card ? setRoomSummonCarry(account, next, card) : setRoomCharacter(account, next))
      if (answer && connected) keep = carriedOf(answer.seats.find(seat => seat.memberId === answer.myMemberId))
    }
  }
  /** 棚の顔を押す: その人を見て、空いていれば自分の主人公にする。見ている自分の主人公をもう一度押すと、選ぶのをやめる。 */
  function press(id: string) {
    setLooked(id)
    if (!mine || mine.ready || roster.heroes?.[id]?.playable === false || tagOf(id)?.taken) return
    void choose(mine.characterId === id && shown === id && !busyRef.current ? null : id)
  }

  /** 持ち込む 1 枚。つながっている時は席に載せ（サーバーが持つ。キャラクターを選んだ席だけ）、画面だけの時は、この画面の中だけで持つ。 */
  const picked = carry?.link === 'connected' ? carriedOf(mine) : carried
  function pickCarry(cardId: string | null) {
    const characterId = mine?.characterId
    if (carry?.link !== 'connected') setCarried(cardId)
    else if (characterId) void send(account => setRoomSummonCarry(account, characterId, cardId))
  }
  /** つながっている時に、持ち込みを選べない訳（キャラクターを選ぶ前・準備を済ませた後）。 */
  const carryHold = carry?.link !== 'connected' ? null
    : !mine?.characterId ? 'キャラクターを選ぶと、持ち込む札を選べます'
      : mine.ready ? '準備を取り消すと、替えられます' : null

  async function copy() {
    if (!room) return
    try {
      await navigator.clipboard.writeText(room.code)
      setCopied('コピーしました')
    } catch {
      setCopied('番号をそのまま伝えてください')
    }
  }
  async function leave() {
    if (!accountId || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    // 出られなくても（もう席が無い等）、メニューへ戻る。
    await leaveRoom(accountId).catch(() => undefined)
    onLeft()
  }

  return (
    <main className="kv-screen kv-select kv-lobby">
      <h1 className="kv-ribbon kv-select__title">ルーム</h1>
      <HeroShelf groups={roster.groups} shown={shown} onPick={press} tagOf={tagOf} />
      <HeroRing id={hero?.id ?? null} height={stage.height < 820 ? 380 : 440} ceiling={roomFoot === null ? undefined : roomFoot + ROOM_GAP} />

      <section ref={roomRef} className="kv-win kv-lobby__room" aria-label="ルームの番号と席">
        <button type="button" className="kv-lobby__code" onClick={() => void copy()} disabled={!room} aria-label={room ? `ルーム番号 ${room.code} をコピー` : 'ルーム番号'}>
          <span>ルーム番号</span>
          <b>{room?.code ?? '------'}</b>
          <small aria-live="polite">{connectionState === 'connected' ? copied ?? '押すとコピー' : connectionState === 'reconnecting' ? 'つなぎ直しています…' : '接続しています…'}</small>
        </button>
        <ul className="kv-lobby__seats" aria-label="席">
          {Array.from({ length: ROOM_SEATS }, (_, index) => {
            const seat = room?.seats[index]
            if (!seat) return <li key={index} className="kv-lobby__seat" data-empty="true"><span className="kv-lobby__state">空席</span></li>
            return (
              <li key={seat.memberId} className="kv-lobby__seat" data-mine={seat === mine ? 'true' : undefined} data-ready={seat.ready ? 'true' : undefined} data-away={seat.connected ? undefined : 'true'}
                style={{ '--kv-seat': SEAT_COLORS[index % SEAT_COLORS.length] } as CSSProperties}>
                {seat.characterId ? <SeatFace characterId={seat.characterId} /> : <i className="kv-seatface" aria-hidden="true" />}
                <FitText className="kv-lobby__name" align="start">{seat.accountId}{seat === mine && <span className="kv-hidden">（あなた）</span>}</FitText>
                <FitText className="kv-lobby__state" align="start">{room && isHostSeat(room, seat) && <em>ホスト</em>}{seatState(seat)}</FitText>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="kv-lobby__leave">
        <button type="button" className="kv-btn" onClick={() => void leave()} disabled={busy}>出る</button>
        {host && <span>出るとルームは解散します。</span>}
      </div>

      <HeroWindow roster={roster} hero={hero} onDeck={() => setDeckOpen(true)} guide>
        <footer className="kv-select__go kv-lobby__go">
          {/* 各自が 1 枚。準備を済ませたら変えられない。 */}
          {mine && <CarrySlot offer={carry} picked={picked} onOpen={() => setCarryOpen(true)} disabled={busy || mine.ready || (carry?.link === 'connected' && !mine.characterId)} hold={carryHold} />}
          <div className="kv-select__say">
            {error ? <p className="kv-alert" role="alert">{error}</p> : <p role="status">{tag?.taken ? `${tag.label}です。` : hint}</p>}
          </div>
          <button type="button" className={mine?.ready ? 'kv-btn' : 'kv-btn kv-btn--key kv-btn--large'} data-kv-sound="off" disabled={busy || !mine?.characterId}
            onClick={() => {
              sound.se(mine?.ready ? 'back' : 'ready')
              void send(account => setRoomReady(account, !mine?.ready))
            }}>
            {mine?.ready ? '準備を取り消す' : '準備できた'}
          </button>
          {host && <button type="button" className={canStart ? 'kv-btn kv-btn--key kv-btn--large' : 'kv-btn'} disabled={busy || !canStart} onClick={() => void send(startRoom)}>開始</button>}
        </footer>
      </HeroWindow>

      {deckOpen && hero && <StartDeck hero={hero} onClose={() => setDeckOpen(false)} />}
      {carryOpen && carry && <CarrySheet offer={carry} picked={picked} onClose={() => setCarryOpen(false)} onPick={(cardId) => { pickCarry(cardId); setCarryOpen(false) }} />}
    </main>
  )
}
