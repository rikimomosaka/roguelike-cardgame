// src/Client/src/v2/run/RunScreen.tsx
// ランの画面。地図を土台に、マスの場面（報酬・イベント・休憩・商人・レリック選び）と戦闘を切り替える。
// 背景の世界も、場面と一緒に移る（今いるマスの位置から、景色が組み替わる。scenePlace.ts）。
// 決まりは v1 の MapScreen と同じ。命令はすべて perform を通し、サーバーの返事も知らせも、adopt が 1 つずつ順に受け取る。
// 何人かの旅では、見ている人の分を写した状態（snapshot）で、1 人の旅と同じ画面を動かす（party.ts）。
// 1 人で何人も動かす旅では、用の済んだ人から次の人へ替わっていく。ルームでは、いつも自分の席の人を見る。
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { enterActStart } from '../../api/actStart'
import { getCardCatalog } from '../../api/catalog'
import { skipActForDebug } from '../../api/debug'
import { useTradeTime } from '../../hooks/useTradeTime'
import { setActiveRunMember } from '../../api/client'
import { editBackpack, proceedReward } from '../../api/rewards'
import { abandonRun, getCurrentRun, moveToNode } from '../../api/runs'
import type { PackEdit, RunResultDto, RunSnapshotDto, RunStateDto, TileKind } from '../../api/types'
import { BackpackWindow } from '../../components/Backpack'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { cardChangesForOperation, inferCardChanges, type CardChangeSet } from '../../components/cardChanges'
import { CardStatProvider } from '../../components/CardStatRefs'
import { needsSorting } from '../../components/packLayout'
import { useAccount } from '../../context/AccountContext'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { findMember, hostMemberId, isPartyRun, membersWithReward, projectSnapshotToMember } from '../../party/partyView'
import { usePresentationSettings } from '../../presentation'
import { useRoom } from '../../room/RoomContext'
import { isMyMemberHandedOver, isRoomHost, isRoomRun, seatColor, seatName } from '../../room/roomView'
import { hasUnclaimedReward } from '../../screens/rewardPresentation'
import type { KvTrack } from '../audio/songs'
import type { BattleTurn } from '../battle/battleModel'
import { BattleView } from '../battle/BattleView'
import { toStage } from '../battle/grip'
import type { BattleCompany } from '../battle/seats'
import { Sheet, Toast } from '../ui/kv'
import { useKvSound } from '../ui/kvHooks'
import { PartyStrip, PartyWait } from '../ui/PartyStrip'
import { Pins, type Pin } from '../ui/Pins'
import { useKit } from '../ui/useKit'
import { useLanded } from '../ui/useLanded'
import { PALM_BOARD, stageNow, useStageSize } from '../ui/useStageSize'
import { WindowHostContext } from '../ui/windowHost'
import { placeOf, type PlaceId } from '../world/places'
import { RougeAd } from '../world/RougeAd'
import { rougeAdOf } from '../world/rougeSpots'
import { usePlace, world } from '../world/world'
import { readPlace } from '../world/worldEngine'
import { ActStartLayer } from './ActStartLayer'
import { BlockWipe } from './BlockWipe'
import { CardChangeLayer } from './CardChangeLayer'
import { DeckViewer } from './DeckViewer'
import { EventLayer } from './EventLayer'
import { GainLayer } from './GainLayer'
import { inferGains, type Gain } from './gains'
import { MemberSheet } from './MemberSheet'
import { MerchantLayer } from './MerchantLayer'
import { eventVotes, hasVoted, holdingUp, isOlder, nextInLine, nodeVoters, roadHint, roadSeats, roomWaiting, viewerOf, walkers, type DismissedBy, type HeroNames } from './party'
import { PauseMenu } from './PauseMenu'
import { setCrashScreen } from '../../crashReport'
import { sharedPen, sheetKey, soloPen } from './penLines'
import { RestLayer } from './RestLayer'
import { RewardLayer } from './RewardLayer'
import { RunHeader } from './RunHeader'
import { activeLayer, canEnterStart, canReopenHere, currentNode, isRunResult, layoutMap, mapBox, shownKind, type Dismissed, type LayerKind } from './runLogic'
import type { PerformOptions, RunCommand, RunTools } from './runTools'
import { fieldsAhead, mapPlace, scenePlace } from './scenePlace'
import { useRoomSync, useRoomTrouble } from './useRoomSync'
import { useRunClock } from './useRunClock'
import { WIPE_MS, actWipe, battleWipe, type WipeLook, type WipePhase } from './wipes'
import { WALK_MS } from './roads'
import { WorldMap } from './WorldMap'
import '../styles/run.css'

type Props = {
  snapshot: RunSnapshotDto
  /** ルームのランが、ほかの人の操作で終わった時の、記録に残った結果。見ている物が済んだら、そこへ移る。 */
  ended?: RunResultDto
  onExitToHub: () => void
  onFinished: (result: RunResultDto, snapshot: RunSnapshotDto) => void
  /** result が無い時は、ほかの所でランが終わっていた（メニューへ戻す）。 */
  onAbandoned: (result: RunResultDto | null, snapshot: RunSnapshotDto) => void
}

type Panel = 'hero' | 'deck' | 'pack' | 'menu' | 'map'
/** 起きた事を、画面の中央で 1 つずつ見せる。 */
type Show = { id: number } & ({ change: CardChangeSet } | { gain: Gain })
type Hp = { current: number; max: number }

const wait = (ms: number) => new Promise<void>(resolve => { window.setTimeout(resolve, ms) })
/** 層の名前を見せておく長さ。 */
const ACT_HOLD_MS = 900
/** 次の層の地図が描けるまで（描けない時は待たずに進む）。 */
const mapReady = (place: PlaceId) => Promise.all([Promise.race([readPlace(placeOf(place)).catch(() => undefined), wait(4000)]), wait(ACT_HOLD_MS)])
const LAYER_TRACK: Readonly<Partial<Record<LayerKind, KvTrack>>> = { event: 'event', merchant: 'shop', rest: 'rest' }
const CLOSING: Readonly<Partial<Record<RunResultDto['outcome'], string>>> = {
  Cleared: 'すべての層を越えた', GameOver: '力尽きた…', Abandoned: '旅はここまで', Returned: '帰り道へ',
}
const NONE_DISMISSED: Dismissed = {}
/** ランが終わった後も、戦いの続きを見ていてよい長さ（見終われば、待たずに移る）。 */
const LAST_LOOK_MS = 20_000

/** 今のマスの戦いの種類（曲と、入る時の字に使う）。 */
function battleKind(snapshot: RunSnapshotDto): TileKind {
  const node = currentNode(snapshot)
  const kind = node ? shownKind(node, snapshot.run) : 'Enemy'
  return kind === 'Elite' || kind === 'Boss' ? kind : 'Enemy'
}

/** 前後のランから、見せる物を作る（手に入れた物 → カードの変化の順）。 */
function showsOf(change: NonNullable<PerformOptions['change']>, before: RunStateDto, after: RunStateDto): ({ change: CardChangeSet } | { gain: Gain })[] {
  const cards = change === 'infer' ? inferCardChanges(before.deck, after.deck) : cardChangesForOperation(change.kind, change.indices, before.deck, after.deck)
  const gains = change === 'infer' && !after.activeBattle ? inferGains(before, after) : []
  return [...gains.map(gain => ({ gain })), ...cards ? [{ change: cards }] : []]
}

function SkipActButton({ accountId, run, room, perform }: RunTools) {
  const [confirm, setConfirm] = useState(false)
  if (room === 'guest' || run.progress !== 'InProgress' || run.currentAct >= 3 || run.activeBattle
    || canReopenHere(run) || run.partyMembers?.some(member => canReopenHere(member) || needsSorting(member.backpack))) return null
  return (
    <>
      <button type="button" className="kv-btn kv-btn--small kv-dev-skip" onClick={() => setConfirm(true)}>層をスキップ（開発用）</button>
      {confirm && (
        <Sheet title="層をスキップ（開発用）" onClose={() => setConfirm(false)} closeLabel="やめる" className="kv-confirm">
          <p>ボス報酬を受け取らずに、{room && '全員で'}第{run.currentAct + 1}層へ進みますか？ この進行は保存されます。</p>
          <div className="kv-sheet__foot">
            <button type="button" className="kv-btn kv-btn--key" onClick={() => {
              setConfirm(false)
              void perform('層をスキップできませんでした。', () => skipActForDebug(accountId))
            }}>次の層へ進む</button>
          </div>
        </Sheet>
      )}
    </>
  )
}

export function RunScreen({ snapshot: initial, ended, onExitToHub, onFinished, onAbandoned }: Props) {
  const { accountId } = useAccount()
  const hub = useRoom()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { catalog: characters } = useCharacterCatalog()
  const heroes = useMemo<HeroNames>(() => Object.fromEntries(Object.entries(characters ?? {}).map(([id, { name }]) => [id, name])), [characters])
  const sound = useKvSound()

  /** サーバーの今の状態。読み書きは put と rawRef（返事を待っている間にも変わるので）。 */
  const [raw, setRaw] = useState(initial)
  const rawRef = useRef(initial)
  /** 何回受け取ったか（取り直している間に、自分の命令が先に進んだかを見分ける）。 */
  const version = useRef(0)
  /** 1 人で何人も動かす旅で、選んで見ている人。 */
  const [picked, setPicked] = useState<string | null>(null)
  const inRoom = isRoomRun(raw.run)
  const party = isPartyRun(raw.run)
  const tradeTime = useTradeTime(raw.run)
  const crew = party && !inRoom
  const viewed = viewerOf(raw.run, picked)
  const snapshot = useMemo(() => projectSnapshotToMember(raw, viewed), [raw, viewed])
  const role = !inRoom ? undefined : isRoomHost(raw.run) ? 'host' : 'guest'
  const clock = useRunClock(accountId, role !== 'guest')
  // 1 人で何人も動かす旅では、命令に「だれの分か」を付ける。ルームでは、席で決まる。
  const asMember = inRoom || viewed === hostMemberId(raw.run) ? null : viewed
  useLayoutEffect(() => {
    setActiveRunMember(asMember)
    return () => setActiveRunMember(null)
  }, [asMember])

  const [dismissals, setDismissals] = useState<DismissedBy>({})
  const dismissed = dismissals[viewed] ?? NONE_DISMISSED
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [toast, setToast] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [travelling, setTravelling] = useState(false)
  const [shows, setShows] = useState<readonly Show[]>([])
  const showId = useRef(0)
  const [closing, setClosing] = useState<string | null>(null)
  const [battleOn, setBattleOn] = useState(initial.run.activeBattle !== null)
  const battleOnRef = useRef(battleOn)
  /** 層の始まりは、層の名前を出した幕から開ける（続きから入った時は出さない）。 */
  const [opening] = useState(motion !== 'off' && canEnterStart(initial))
  const [wipe, setWipe] = useState<{ look: WipeLook; phase: WipePhase } | null>(opening ? { look: actWipe(initial.run.currentAct), phase: 'cover' } : null)
  /** 幕が下りきるまで、地図を隠しておく。 */
  const [veiled, setVeiled] = useState(opening)
  const battleReady = useRef<(() => void) | null>(null)
  const [battleHp, setBattleHp] = useState<Hp | null>(null)
  const [battleTurn, setBattleTurn] = useState<BattleTurn | null>(null)
  const [windowHost, setWindowHost] = useState<HTMLElement | null>(null)
  /** ルーム: 様子を見ている人。 */
  const [inspected, setInspected] = useState<{ id: string; hp?: Hp } | null>(null)

  const { run } = snapshot
  useKit(run.characterId)
  const layer = battleOn || travelling || closing ? null : activeLayer(run, dismissed)
  /** しまう所を決めていない物がある（窓を開くのは、受け取った物が上の帯へ飛び終えてから）。 */
  const unsorted = !run.activeBattle && !battleOn && !travelling && shows.length === 0 && needsSorting(run.backpack)
  const sorting = useLanded(unsorted)
  const packOpen = panel === 'pack' || sorting

  // 1 人で何人も動かす旅: 見ている人の用が済んだら、まだ用のある次の人へ替わる。自分で替えた時は、その人が何かを済ませるまで動かさない。
  const [passing, setPassing] = useState(true)
  /** 今のマスに着いた時刻。前のマスで押されたピンは、もう出さない。 */
  const [arrivedAt, setArrivedAt] = useState(0)
  const settled = !busy && !battleOn && !travelling && closing === null && wipe === null && shows.length === 0 && (layer === null || hasVoted(raw.run, viewed))
  const next = crew && passing && settled ? nextInLine(raw.run, dismissals, viewed) : null
  const passed = useLanded(next !== null && panel === null)
  if (passed && next !== null) setPicked(next)
  /** 開いている場面。次の人へ替わる間は、その人の場面のつもりで、地図へ戻さない。 */
  const scene = layer ?? (next === null ? null : activeLayer(projectSnapshotToMember(raw, next).run, dismissals[next] ?? NONE_DISMISSED))
  // 落ちた知らせに添える「今の画面」（crashReport.ts。旅の途中のメニューの感想と同じ呼び名）。
  const where = battleOn ? 'battle' : scene ?? 'map'
  useEffect(() => setCrashScreen(where), [where])
  const seat = useRef(viewed)
  useEffect(() => {
    if (seat.current === viewed) return
    seat.current = viewed
    if (!battleOn && !travelling) sound.se('flip')
  }, [battleOn, sound, travelling, viewed])

  const kind = battleKind(snapshot)
  /** 戦い・場面の途中で、地図を見ている。景色も地図の物に替え、戦場や場面は、そのまま置いて隠す。 */
  const canPeek = battleOn || scene !== null
  const peeking = canPeek && panel === 'map'
  // 地図に引いた線。歩く地図と、戦いの途中で開く地図で、同じ物を使う。
  const sheet = useMemo(() => sheetKey(accountId ?? '', raw), [accountId, raw])
  const pen = useMemo(() => inRoom ? sharedPen(hub, viewed, id => findMember(raw.run, id)?.characterId) : soloPen(sheet, run.characterId), [hub, inRoom, raw.run, run.characterId, sheet, viewed])

  // 今いるマスの位置（舞台の px）。景色も、場面転換の幕も、ここから広がる。
  const stage = useStageSize()
  const spot = useMemo(() => layoutMap(snapshot.map, mapBox(stage, party)).get(run.currentNodeId) ?? null, [party, run.currentNodeId, snapshot.map, stage])
  const node = currentNode(snapshot)
  const { place, dim } = scenePlace(run, node ? shownKind(node, run) : 'Enemy', peeking ? null : scene, battleOn && !peeking, snapshot.map)
  useEffect(() => { if (spot) world.from(spot) }, [place, spot])
  usePlace(place, dim)
  const ad = rougeAdOf(place, run, node ? shownKind(node, run) : 'Enemy')
  // 景色が組み替わる音（戦いへ入る時は、幕の音がある）。
  const seen = useRef({ place, battleOn })
  useEffect(() => {
    const before = seen.current
    seen.current = { place, battleOn }
    if (before.place !== place && before.battleOn === battleOn) sound.se('wipe', { volume: 0.6 })
  }, [battleOn, place, sound])
  // 戦場の絵は、着く前に読んでおく（強敵とボスの戦場は、手前のマスに来たら）。
  const ahead = fieldsAhead(snapshot).join()
  useEffect(() => { for (const id of ahead.split(',')) void readPlace(placeOf(id as PlaceId)).catch(() => undefined) }, [ahead])
  // カードの一覧も。開き直した直後に札が変わる・増える時に、名前の無い札が一瞬見えないように。
  useEffect(() => { void getCardCatalog().catch(() => undefined) }, [])

  // 曲: 戦い・店・休憩・イベントで替える。結果へ移る時は V2App が替える。
  const track: KvTrack = battleOn || run.activeBattle
    ? kind === 'Boss' ? 'boss' : kind === 'Elite' ? 'elite' : 'battle'
    : (scene && LAYER_TRACK[scene]) || 'map'
  useEffect(() => {
    if (closing) sound.stop(900)
    else sound.bgm(track, 900)
  }, [closing, sound, track])

  const openingMap = mapPlace(initial.run, initial.map)
  useEffect(() => {
    if (!opening) return
    let gone = false
    void (async () => {
      await wait(WIPE_MS)
      if (gone) return
      setVeiled(false)
      sound.se('reveal2')
      await mapReady(openingMap)
      if (gone) return
      setWipe(current => current && { ...current, phase: 'leave' })
      await wait(WIPE_MS)
      if (!gone) setWipe(null)
    })()
    return () => { gone = true }
  }, [opening, openingMap, sound])

  // ---------------------------------------------------------------- サーバーの状態を受け取る

  function put(value: RunSnapshotDto) {
    version.current += 1
    rawRef.current = value
    setRaw(value)
  }

  /** 新しいマス・戦いの後: 閉じた窓も、見ている人も、初めから。 */
  function startAfresh() {
    setArrivedAt(Date.now())
    setDismissals({})
    setPicked(null)
    setPassing(true)
  }

  function closeBattle() {
    battleOnRef.current = false
    setBattleOn(false)
    setBattleHp(null)
    setPanel(null)
  }

  /** 次の層へ。層の名前を出した幕の裏で、地図を差し替える。 */
  async function crossAct(value: RunSnapshotDto) {
    setPanel(null)
    if (motion === 'off') {
      put(value)
      return
    }
    const look = actWipe(value.run.currentAct)
    setWipe({ look, phase: 'cover' })
    sound.se('wipe')
    await wait(WIPE_MS)
    put(value)
    sound.se('reveal2')
    await mapReady(mapPlace(value.run, value.map))
    setWipe({ look, phase: 'leave' })
    await wait(WIPE_MS)
    setWipe(null)
  }

  async function walk(value: RunSnapshotDto) {
    sound.se('move')
    setPanel(current => current === 'map' ? null : current)
    setTravelling(true)
    put(value)
    await wait(motion === 'off' ? 0 : WALK_MS)
    setTravelling(false)
  }

  /** 幕で覆ってから戦場を出し、用意ができたら引き払う。 */
  async function enterBattle(battleOf: TileKind) {
    battleOnRef.current = true
    setBattleHp(null)
    setPanel(null)
    if (motion === 'off') {
      setBattleOn(true)
      return
    }
    const look = battleWipe(battleOf)
    setWipe({ look, phase: 'cover' })
    sound.se('wipe')
    await wait(WIPE_MS)
    const ready = new Promise<void>(resolve => { battleReady.current = resolve })
    setBattleOn(true)
    await Promise.all([Promise.race([ready, wait(8000)]), wait(520)])
    battleReady.current = null
    setWipe({ look, phase: 'leave' })
    await wait(WIPE_MS)
    setWipe(null)
  }

  /** 新しいランの状態を受け取る。マスが変わっていれば歩き、層が変わっていれば次の層へ、戦いが始まっていれば戦場へ入る。 */
  async function takeIn(value: RunSnapshotDto, change: PerformOptions['change']) {
    const before = rawRef.current
    if (inRoom && isOlder(value, before)) return
    const crossing = value.run.currentAct !== before.run.currentAct
    const moved = crossing || value.run.currentNodeId !== before.run.currentNodeId
    if (battleOnRef.current) {
      if (!moved) {
        put(value)
        return
      }
      // ルーム: 自分が戦いの続きを見ている間に、みんなが先へ進んでいた。
      closeBattle()
    }
    if (moved) startAfresh()
    if (crossing) await crossAct(value)
    else if (moved) await walk(value)
    else put(value)
    if (value.run.activeBattle) void enterBattle(battleKind(value))

    const [was, now] = [before, value].map(one => projectSnapshotToMember(one, viewed).run)
    // ルームのイベントは、最後の人が選んだ時に決まる。自分が先に選んでいた時も、起きた事を見せる。
    const decided = inRoom && was.activeEvent?.chosenIndex === null && now.activeEvent != null && now.activeEvent.chosenIndex !== null
    const told = change ?? (decided ? 'infer' as const : undefined)
    const made = told ? showsOf(told, was, now).map((one): Show => ({ ...one, id: ++showId.current })) : []
    if (made.length) setShows(current => [...current, ...made])
  }

  const queue = useRef<Promise<void>>(Promise.resolve())
  /** 歩いている間・層を越える間に次の状態が来たら、終わるまで待たせる。 */
  function adopt(value: RunSnapshotDto, change?: PerformOptions['change']): Promise<void> {
    const turn = queue.current.then(() => takeIn(value, change))
    queue.current = turn.catch(() => undefined)
    return turn
  }

  // ---------------------------------------------------------------- ルームの知らせ

  const left = useRef(false)
  useEffect(() => {
    left.current = false
    return () => { left.current = true }
  }, [])
  const syncing = useRef(false)
  /** 取り直している間・自分の命令の返事を待つ間に、また知らせが来た。 */
  const behind = useRef(false)
  /** サーバーの今の状態を取り直す。取り直している間に自分の命令が進んだら、取り直した物は使わずに、もう一度取る。 */
  async function sync() {
    if (!accountId) return
    if (syncing.current || busyRef.current) {
      behind.current = true
      return
    }
    syncing.current = true
    behind.current = false
    const at = version.current
    // 無くなっていたら、ルームが閉じた知らせが画面を替える。
    const value = await getCurrentRun(accountId).catch(() => null)
    syncing.current = false
    if (left.current) return
    if (busyRef.current || at !== version.current) behind.current = true
    else if (value) await adopt(value)
    if (behind.current && !busyRef.current) void sync()
  }
  const hubRef = useRef(hub)
  useEffect(() => { hubRef.current = hub }, [hub])
  const listenRun = useCallback((listener: () => void) => hubRef.current.subscribe('run', listener), [])
  const listenBattle = useCallback((listener: (sequence?: number) => void) => hubRef.current.subscribe('battle', listener), [])
  useRoomSync(raw.run, hub.room, listenRun, () => void sync())

  // ---------------------------------------------------------------- 命令

  /** ランが、もう無い（別のタブなどで終わっていた）。 */
  const lost = () => { if (!inRoom) onAbandoned(null, rawRef.current) }

  const finishing = useRef(false)
  async function finish(result: RunResultDto) {
    if (finishing.current) return
    finishing.current = true
    clock.close()
    setPanel(null)
    setClosing(CLOSING[result.outcome] ?? '旅はここまで')
    await wait(motion === 'off' ? 300 : 1900)
    if (result.outcome === 'Abandoned') onAbandoned(result, rawRef.current)
    else onFinished(result, rawRef.current)
  }

  // ルーム: ほかの人の操作で、ランが終わった。戦いの続きを見ている間は、見終わるまで待つ。
  const [gone, setGone] = useState(false)
  const markGone = useCallback(() => setGone(true), [])
  const watching = battleOn && !gone
  const conclude = useEffectEvent((result: RunResultDto) => { void finish(result) })
  useEffect(() => {
    if (!ended) return
    const timer = window.setTimeout(() => conclude(ended), watching ? LAST_LOOK_MS : 0)
    return () => window.clearTimeout(timer)
  }, [ended, watching])

  /**
   * うまくいかなかった後は、サーバーの今の状態に合わせ直す。
   * 命令は届いたのに返事だけを失った時、古い状態のまま先へ進めなくなるのを防ぐ。
   */
  async function resync(account: string) {
    const value = await getCurrentRun(account).catch(() => undefined)
    if (value === null) lost()
    else if (value) await adopt(value)
  }

  function begin() {
    busyRef.current = true
    setBusy(true)
  }
  function end() {
    busyRef.current = false
    setBusy(false)
    if (behind.current) void sync()
  }

  async function perform(errorText: string, command: RunCommand, options: PerformOptions = {}): Promise<boolean> {
    if (busyRef.current || !accountId) return false
    begin()
    try {
      const value = await command() ?? await getCurrentRun(accountId)
      if (value && isRunResult(value)) {
        await finish(value)
        return true
      }
      if (!value) {
        lost()
        return true
      }
      await adopt(value, options.change)
      setPassing(true)
      return true
    } catch {
      sound.se('error')
      setToast(errorText)
      await resync(accountId)
      return false
    } finally {
      end()
    }
  }

  /** 行き先を選ぶ。ルームでは票になり、全員の票が同じマスにそろうと歩き出す（同じマスをもう一度選ぶと、取り消し）。 */
  async function move(nodeId: number) {
    if (busyRef.current || !accountId) return
    begin()
    try {
      // 受け取っていない報酬は、ここで閉じる（1 人で何人も動かす旅では、全員の分）。
      const owners = crew ? membersWithReward(raw.run) : run.activeReward ? [viewed] : []
      try {
        for (const owner of owners) {
          if (crew) setActiveRunMember(owner === hostMemberId(raw.run) ? null : owner)
          await proceedReward(accountId, clock.take())
        }
      } finally {
        if (crew) setActiveRunMember(asMember)
      }
      const value = await moveToNode(accountId, nodeId, clock.take()) ?? await getCurrentRun(accountId)
      if (!value) {
        lost()
        return
      }
      if (inRoom && value.run.currentNodeId === rawRef.current.run.currentNodeId) sound.se('flip')
      await adopt(value)
    } catch {
      sound.se('error')
      setToast(inRoom ? '行き先を選べませんでした。もう一度お試しください。' : '移動できませんでした。もう一度お試しください。')
      await resync(accountId)
    } finally {
      end()
    }
  }

  async function packEdit(edit: PackEdit) {
    if (!accountId) return
    // 失敗の知らせはバックパックの窓の中に出す（throw を渡す）。
    await editBackpack(accountId, edit)
    const value = await getCurrentRun(accountId)
    if (value) await adopt(value)
    setPassing(true)
  }

  function leaveBattle(value: RunSnapshotDto | RunResultDto) {
    if (isRunResult(value)) {
      void finish(value)
      return
    }
    closeBattle()
    startAfresh()
    // ルームでは、戦いの終わりを見ている間に、もっと新しい知らせが届いていることがある。
    const latest = inRoom && isOlder(value, rawRef.current) ? rawRef.current : value
    put(latest)
    if (latest.run.activeBattle && inRoom) void enterBattle(battleKind(latest))
  }

  const closeLayer = (which: LayerKind) => {
    setDismissals(current => ({ ...current, [viewed]: { ...current[viewed], [which]: true } }))
    setPassing(true)
  }
  const closeShow = useCallback(() => setShows(current => current.slice(1)), [])
  const clearToast = useCallback(() => setToast(null), [])
  const notifyBattleReady = useCallback(() => battleReady.current?.(), [])

  const toggleMap = useCallback(() => setPanel(current => current === 'map' ? null : 'map'), [])

  // Esc でメニュー、M で地図を開く（窓が開いている時は、その窓が Esc を使う）。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const map = canPeek && (event.key === 'm' || event.key === 'M')
      if ((event.key !== 'Escape' && !map) || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return
      if (document.querySelector('.kv-sheet, .pack-layer, .kv-overlay, .kv-change, [data-kv-escape]')) return
      setPanel(current => current === 'map' ? null : current ?? (map ? 'map' : 'menu'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canPeek])

  // ---------------------------------------------------------------- いっしょにいる人

  const trouble = useRoomTrouble(raw.run, hub.connectionState)
  const roomSeats = hub.room?.seats ?? raw.run.room?.seats
  const away = useMemo(() => new Set(roomSeats?.filter(one => !one.connected).map(one => one.memberId)), [roomSeats])
  const inspect = useCallback((id: string, hp?: Hp) => setInspected({ id, hp }), [])
  const takeBack = useCallback(() => hubRef.current.back(), [])
  const linked = hub.connectionState === 'connected'
  const company = useMemo<BattleCompany | undefined>(() => {
    if (!party) return undefined
    if (!inRoom) return { first: viewed, onControl: setPicked }
    return {
      room: {
        me: viewed, host: role === 'host', nameOf: id => seatName(raw.run, id), colorOf: id => seatColor(raw.run, id), away, subscribe: listenBattle,
        linked, over: raw.run.activeBattle === null || !!ended, notice: trouble, onInspect: inspect, onTakeBack: takeBack, onGone: markGone,
      },
    }
  }, [away, ended, inRoom, inspect, linked, listenBattle, markGone, party, raw.run, role, takeBack, trouble, viewed])
  const pinsOn = (name: string): Pin[] => Object.entries(hub.pins).flatMap(([id, { screen, x, y, at }]) => {
    const member = screen === name ? findMember(raw.run, id) : null
    return member && at >= arrivedAt ? [{ id, name: seatName(raw.run, id), characterId: member.characterId, color: seatColor(raw.run, id), x, y, at }] : []
  })

  if (!accountId) return null
  const tools: RunTools = {
    map: snapshot.map,
    accountId, run, busy: busy || unsorted || next !== null, perform, ...party && { me: viewed, votes: eventVotes(raw.run, viewed, heroes) }, ...role && { room: role },
  }
  const show = shows[0]
  /** まだ見せていないレリックは、上の帯にも出さない（見せた後、そこへ飛んで入る）。 */
  const heldRelics = shows.filter(entry => 'gain' in entry && entry.gain.kind === 'relic' && !entry.gain.lost).length
  const heldPack = shows.some(entry => 'gain' in entry && entry.gain.kind === 'potion' && !entry.gain.lost)
  const heldDeck = shows.some(entry => 'change' in entry && (entry.change.kind === 'gain' || entry.change.kind === 'duplicate'))
  const mapLocked = busy || travelling || scene !== null || battleOn || wipe !== null || closing !== null || unsorted
  const handedOver = isMyMemberHandedOver(raw.run)
  const note = trouble ?? roomWaiting(raw.run)
  const seats = party && !battleOn ? roadSeats(raw.run, { heroes, viewed, dismissals, locked: busy || travelling || wipe !== null || closing !== null || shows.length > 0, away }) : []

  /**
   * ルームのイベント: 押した位置を、みんなに見せる。画面の大きさが違っても同じ物を指すように、下の真ん中から測る（窓は、どれも下の真ん中に並ぶ）。
   * 選択肢を押した時は、票の顔が出るので、ピンは立てない（字が隠れる）。
   */
  function pointOut(event: ReactPointerEvent<HTMLElement>) {
    if (!inRoom || layer !== 'event' || peeking || event.button !== 0 || !(event.target instanceof Element)) return
    if (!event.target.closest('.kv-scene--event') || event.target.closest('.kv-choice')) return
    const now = stageNow()
    const { x, y } = toStage(event, event.currentTarget, now)
    hub.sendPin('event', 0.5 + (x - now.width / 2) / 1280, 1 - (now.height - y) / 720, viewed)
  }

  return (
    <CardArtHeroProvider heroId={run.characterId}>
    <CardStatProvider stats={run.heroStats}>
      <WindowHostContext.Provider value={windowHost}>
      <main ref={setWindowHost} className="kv-screen kv-run" data-battle={battleOn ? 'true' : undefined} data-layer={scene ?? undefined} data-peek={peeking ? 'true' : undefined}
        data-veiled={veiled ? 'true' : undefined} data-party={party ? 'true' : undefined} style={{ '--kv-seats': raw.run.partyMembers?.length ?? 1 } as CSSProperties} onPointerDownCapture={pointOut}>
        {ad && <RougeAd key={place} place={place} spot={ad} dim={dim} />}
        {(!battleOn || peeking) && (
          <WorldMap snapshot={snapshot} locked={mapLocked} travelling={travelling} losesReward={!party && hasUnclaimedReward(run.activeReward)}
            peek={peeking ? { label: battleOn ? '戦いに戻る' : '元の場面に戻る', onBack: toggleMap } : undefined} pen={pen}
            band={party ? walkers(raw.run, viewed) : undefined} held={crew && holdingUp(raw.run).length > 0} say={roadHint(raw.run, viewed, heroes, tradeTime)}
            voters={inRoom ? nodeVoters(raw.run, heroes) : undefined} pins={inRoom ? pinsOn('map') : undefined} onPin={inRoom ? (x, y) => hub.sendPin('map', x, y, viewed) : undefined}
            onMove={(nodeId) => void move(nodeId)}
            onEnterStart={() => {
              setDismissals({})
              void perform('開始地点へ入れませんでした。', () => enterActStart(accountId))
            }}
            onReopen={() => setDismissals(current => ({ ...current, [viewed]: NONE_DISMISSED }))} />
        )}
        {(import.meta.env.DEV || import.meta.env.VITE_RCG_TUTORIAL_VOICE === '1')
          && !mapLocked && !peeking && !panel && !inspected && !show && !ended && (
            <SkipActButton key={run.currentAct} {...tools} />
          )}
        {battleOn && (
          <BattleView accountId={accountId} snapshot={snapshot} kind={kind} onReady={notifyBattleReady} onHp={setBattleHp} onResolved={leaveBattle} company={company} onTurn={setBattleTurn} />
        )}
        {layer === 'relic' && run.activeActStartRelicChoice && (
          <ActStartLayer key={`scene:${viewed}`} tools={tools} relicIds={run.activeActStartRelicChoice.relicIds} onClose={() => closeLayer('relic')} />
        )}
        {layer === 'event' && run.activeEvent && (
          <EventLayer key={`scene:${viewed}`} tools={tools} event={run.activeEvent} leadsToReward={!!run.activeReward && !dismissed.reward} onClose={() => closeLayer('event')} />
        )}
        {layer === 'event' && inRoom && !peeking && <Pins pins={pinsOn('event').map(pin => ({ ...pin, x: stage.width / 2 + (pin.x - 0.5) * 1280, y: stage.height - (1 - pin.y) * 720 }))} />}
        {layer === 'reward' && run.activeReward && (
          <RewardLayer key={`scene:${viewed}`} tools={tools} reward={run.activeReward} clock={clock} chest={!!node && shownKind(node, run) === 'Treasure'} onClose={() => closeLayer('reward')} />
        )}
        {layer === 'merchant' && run.activeMerchant && (
          <MerchantLayer key={`scene:${viewed}`} tools={tools} inventory={run.activeMerchant} onClose={() => closeLayer('merchant')} />
        )}
        {layer === 'rest' && <RestLayer key={`scene:${viewed}`} tools={tools} onClose={() => closeLayer('rest')} />}
        {seats.length > 0 && (
          <PartyStrip seats={seats} onPress={id => {
            if (inRoom) {
              setInspected({ id })
              return
            }
            setPassing(false)
            setPicked(id)
          }} tail={note && (
            <>
              <PartyWait>{note}</PartyWait>
              {handedOver && linked && <button type="button" className="kv-btn kv-btn--small" onClick={takeBack}>操作を戻す</button>}
            </>
          )} />
        )}
        <RunHeader key={`head:${viewed}`} run={run} hp={battleOn ? battleHp : null} inBattle={battleOn} turn={battleOn ? battleTurn : null} heldRelics={heldRelics} heldDeck={heldDeck} heldPack={heldPack}
          onHero={() => setPanel('hero')} onDeck={() => setPanel('deck')} onPack={() => setPanel('pack')} onMenu={() => setPanel('menu')}
          onMap={canPeek ? toggleMap : undefined} mapOpen={peeking} />
        {(panel === 'hero' || panel === 'deck') && <DeckViewer key={panel} run={run} start={panel} onClose={() => setPanel(null)} />}
        {packOpen && !battleOn && (
          <BackpackWindow key={`pack:${viewed}`} bag={run.backpack} detail boardSize={stage.compact ? PALM_BOARD.road : undefined} onEdit={packEdit} onClose={() => setPanel(null)}
            locked={raw.run.room?.destinationVotes[viewed] === undefined ? undefined : '行き先の票を取り消すと整理できます'} />
        )}
        {panel === 'menu' && (
          <PauseMenu inBattle={battleOn} room={role} busy={busy} where={where} onClose={() => setPanel(null)} onExit={onExitToHub}
            onAbandon={() => void perform('ランを終えられませんでした。もう一度お試しください。', () => abandonRun(accountId, clock.take()))} />
        )}
        {inspected && <MemberSheet run={raw.run} memberId={inspected.id} heroes={heroes} hp={battleOn ? inspected.hp : undefined} onClose={() => setInspected(null)} />}
        {show && ('gain' in show
          ? <GainLayer key={show.id} gain={show.gain} onDone={closeShow} />
          : <CardChangeLayer key={show.id} change={show.change} onDone={closeShow} />)}
        {wipe && <BlockWipe look={wipe.look} phase={wipe.phase} from={spot} />}
        {closing && <div className="kv-closing" role="status"><span>{closing}</span></div>}
        <Toast message={toast} onDone={clearToast} />
      </main>
      </WindowHostContext.Provider>
    </CardStatProvider>
    </CardArtHeroProvider>
  )
}
