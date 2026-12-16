import { BackpackButton, BackpackWindow } from '../components/Backpack'
import { canFitBottle, needsSorting } from '../components/packLayout'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { setActiveRunMember } from '../api/client'
import { fetchCharacterCatalog, peekCharacterCatalog } from '../api/catalog'
import type { CharacterCatalog } from '../api/catalog'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { CardStatProvider } from '../components/CardStatRefs'
import { useTooltipTarget } from '../components/Tooltip'
import { PartyBar } from '../party/PartyBar'
import { useRoom } from '../room/RoomContext'
import { TapPins } from '../room/TapPins'
import { portraitHd } from '../presentation/assets'
import { DEFAULT_CHARACTER_PORTRAIT } from '../presentation/playableCharacterVisuals'
import { MapDrawings } from '../room/MapDrawings'
import { MemberInfo } from '../room/MemberInfo'
import { RoomMemberList } from '../room/RoomMemberList'
import { appendPoint, newStrokeId, penWidthAt, strokeFraction, upsertStroke, type RoomStroke } from '../room/strokes'
import {
  destinationVotesByNode,
  formatSecondsLeft,
  hostGraceSecondsLeft,
  isHostConnected,
  isMyMemberHandedOver,
  isRoomHost,
  isRoomRun,
  myMemberId,
  roomEventPicksByChoice,
  seatColor,
  seatName,
  waitingOn,
} from '../room/roomView'
import {
  eventVotesByChoice,
  findMember,
  hostMemberId,
  isPartyRun,
  liveBattleViewOf,
  membersBlockingMove,
  membersNeedingAction,
  membersWaitingForVotes,
  membersWithReward,
  projectSnapshotToMember,
} from '../party/partyView'
import { AmbientScene } from '../components/ambient/AmbientScene'
import type { PointerEvent as ReactPointerEvent, ReactNode, SetStateAction } from 'react'
import { getCurrentRun, heartbeat, moveToNode, returnHome } from '../api/runs'
import {
  claimGold,
  claimPotion,
  claimRelic,
  claimSummonCard,
  editBackpack,
  pickCard,
  proceedReward,
  rerollCardChoices,
  skipCard,
} from '../api/rewards'
import { buyFromMerchant, discardAtMerchant, leaveMerchant } from '../api/merchant'
import { chooseEvent, chooseEventRelic, selectEventCards } from '../api/event'
import { restHeal, restUpgrade } from '../api/rest'
import { chooseActStartRelic, enterActStart } from '../api/actStart'
import { applyDebugDamage } from '../api/debug'
import type { MapNodeDto, RunSnapshotDto, RunResultDto, TileKind } from '../api/types'
import { useAudio } from '../audio'
import { BGM_TRACKS, selectSe } from '../audio/audioManifest'
import { resolveMapBgmScene } from '../audio/audioScene'
import { useAccount } from '../context/AccountContext'
import { useRelicCatalog } from '../hooks/useRelicCatalog'
import { Button } from '../components/Button'
import { TopBar } from '../components/TopBar'
import {
  BATTLE_SHUTTER_CLOSE_MS,
  BATTLE_SHUTTER_HOLD_MS,
  BATTLE_SHUTTER_OPEN_MS,
  BattleStartShutter,
  type BattleShutterPhase,
} from '../components/BattleStartShutter'
import { usePresentationSettings } from '../presentation'
import { BattleScreen } from './BattleScreen'
import { stageScale } from '../stage'
import { RewardPopup } from './RewardPopup'
import { hasUnclaimedReward } from './rewardPresentation'
import { InGameMenuScreen } from './InGameMenuScreen'
import { MerchantScreen } from './MerchantScreen'
import { EventScreen } from './EventScreen'
import { RestScreen } from './RestScreen'
import { ActStartRelicScreen } from './ActStartRelicScreen'
import { mapIcon } from '../presentation/assets'
import './MapScreen.css'
import { CardChangeReveal } from '../components/CardChangeReveal'
import {
  cardChangesForOperation,
  inferCardChanges,
  type CardChangeKind,
  type CardChangeSet,
} from '../components/cardChanges'

type Props = {
  snapshot: RunSnapshotDto
  onExitToMenu: () => void
  onAbandon: (result: RunResultDto | null, snapshot: RunSnapshotDto) => void
  onDebugDamage?: () => void
  onRunFinished?: (result: RunResultDto, snapshot: RunSnapshotDto) => void
}

const SHOP_MESSAGE_MS = 2500
/** 戦闘開始のシャッターを閉じたまま、読み込みを待つ最長の時間。これを過ぎたら開く。 */
const BATTLE_SHUTTER_GIVE_UP_MS = 10000
const MAX_ROW = 16

const TILE_IMG_SRC: Record<TileKind, string> = {
  Enemy: mapIcon('enemy'),
  Elite: mapIcon('elite'),
  Merchant: mapIcon('merchant'),
  Rest: mapIcon('rest'),
  Treasure: mapIcon('treasure'),
  Event: mapIcon('event'),
  Unknown: mapIcon('unknown'),
  Boss: mapIcon('boss'),
  Start: mapIcon('start'),
}

function iconFor(kind: TileKind, resolvedKind: TileKind | null): ReactNode {
  const k = kind === 'Unknown' && resolvedKind === null ? 'Unknown' : (resolvedKind ?? kind)
  return <img src={TILE_IMG_SRC[k]} alt="" className="map-screen__node-img" draggable={false} />
}

function kindClassFor(kind: TileKind, resolvedKind: TileKind | null): string {
  const k = kind === 'Unknown' && resolvedKind === null ? 'Unknown' : (resolvedKind ?? kind)
  return `k--${k.toLowerCase()}`
}

const legend = {
  Start: { name: '開始', desc: '各層の出発点です。最初にレリックを選びます。' },
  Enemy: { name: '敵', desc: '戦闘に勝利すると、ゴールドやカードなどの報酬を獲得できます。' },
  Elite: { name: '強敵', desc: '通常よりも手ごわい敵と戦います。残りHPとデッキを確認して挑みましょう。' },
  Rest: { name: '休憩', desc: 'HPを回復するか、カードを強化するかを選べます。' },
  Merchant: { name: '商店', desc: 'ゴールドでカードやレリックなどを購入できます。' },
  Treasure: { name: '宝箱', desc: '宝箱を開けてレリックを入手できます。' },
  Event: { name: 'イベント', desc: '選択肢によって結果が変わります。得られるものと失うものを確認しましょう。' },
  Unknown: { name: '不明', desc: '通常は移動するまで何が起こるか分からないマスです。' },
  Boss: { name: 'ボス', desc: '層の最後に待ち受ける敵です。最終層のボスを倒して帰還するとクリアです。' },
} satisfies Record<TileKind, { name: string; desc: string }>

export function nodeLabelFor(kind: TileKind, resolvedKind: TileKind | null): string {
  return legend[resolvedKind ?? kind].name
}

function nodeTooltipFor(kind: TileKind, resolvedKind: TileKind | null): string {
  const k = kind === 'Unknown' && resolvedKind === null ? 'Unknown' : (resolvedKind ?? kind)
  switch (k) {
    case 'Enemy': return '敵との戦闘'
    case 'Elite': return '強敵との戦闘'
    case 'Rest': return '休憩 (回復 or 強化)'
    case 'Merchant': return '商人 (購入)'
    case 'Treasure': return '宝箱 (レリック入手)'
    case 'Event': return 'イベント'
    case 'Unknown': return '未知のマス'
    case 'Boss': return 'ボス戦'
    case 'Start': return '開始地点'
  }
}

// 期限ごとにマウントし直し、時計の更新でマップ全体を描画し直さない。
function HostDeadline({ run }: { run: RunSnapshotDto['run'] }) {
  const [now, setNow] = useState(() => Date.now())
  const remaining = hostGraceSecondsLeft(run, now)
  const ticking = remaining !== null && remaining > 0
  useEffect(() => {
    if (!ticking) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [ticking])

  if (remaining === null) return null
  if (!ticking) return <p className="is-warning">ホストの復帰期限に達しました。接続状況を確認中です。</p>
  return (
    <p className="is-warning">
      <span role="timer" aria-live="off">ホストの接続を待っています（残り {formatSecondsLeft(remaining)}）</span>
      <span>　期限までに戻らないとランは終了します。</span>
    </p>
  )
}

export function MapScreen({ snapshot, onExitToMenu, onAbandon, onDebugDamage, onRunFinished }: Props) {
  const { accountId } = useAccount()
  const { playBgm, playSe, setBgmDuck, stopBgm } = useAudio()
  // rawSnap = サーバーの状態（直下はホストの写し）。snap = 今見ているメンバーの中身を直下に写した状態で、
  // この画面の表示と判定はすべて snap を見る（1 人のラン・ホストを見ている時は rawSnap と同じ物）。
  const [rawSnap, setSnapState] = useState<RunSnapshotDto>(snapshot)
  // 手元の状態を替えた回数。ルームのランで、知らせを受けて取り直した結果が「取り直しを始めた後の自分の操作」より
  // 古い時に捨てるために数える。
  const snapVersionRef = useRef(0)
  const setSnap = useCallback((value: SetStateAction<RunSnapshotDto>) => {
    snapVersionRef.current += 1
    setSnapState(value)
  }, [])
  const [pickedMemberId, setPickedMemberId] = useState<string>(() => hostMemberId(snapshot.run))
  const isParty = isPartyRun(rawSnap.run)
  // ルームのラン（1 人 1 キャラ）: 見るメンバーは自分の席に固定する。API に memberId は付けない（サーバーが席で決める）。
  const roomHub = useRoom()
  const roomRun = isRoomRun(rawSnap.run)
  const viewedMemberId = roomRun
    ? myMemberId(rawSnap.run)
    : isParty && findMember(rawSnap.run, pickedMemberId)
      ? pickedMemberId
      : hostMemberId(rawSnap.run)
  const snap = useMemo(
    () => projectSnapshotToMember(rawSnap, viewedMemberId), [rawSnap, viewedMemberId])
  // このマスで、報酬の画面を閉じた（見終わった）メンバー。次のマスへ進むと空に戻す。
  // ルームのラン: 様子を見ているメンバー（左の一覧を押すと開く）。
  const [inspectedMemberId, setInspectedMemberId] = useState<string | null>(null)
  const [rewardSeenBy, setRewardSeenBy] = useState<ReadonlySet<string>>(() => new Set())
  const [characterNames, setCharacterNames] = useState<Record<string, string>>(
    () => characterNamesOf(peekCharacterCatalog()))
  useEffect(() => {
    if (!isParty) return
    let cancelled = false
    fetchCharacterCatalog()
      .then(catalog => { if (!cancelled) setCharacterNames(characterNamesOf(catalog)) })
      .catch(() => { /* 名前が取れない時は ID で出す */ })
    return () => { cancelled = true }
  }, [isParty])
  // メンバーごとの API（報酬・商人・イベント・休憩など）に、見ているメンバーを付ける。
  useEffect(() => {
    setActiveRunMember(roomRun || viewedMemberId === hostMemberId(rawSnap.run) ? null : viewedMemberId)
    return () => setActiveRunMember(null)
  }, [roomRun, viewedMemberId, rawSnap.run])
  const { names: relicNames, catalog: relicCatalog } = useRelicCatalog()
  const relicDescriptions = relicCatalog
    ? Object.fromEntries(Object.entries(relicCatalog).map(([k, v]) => [k, v.description]))
    : undefined
  // Phase 10.6.B フォローアップ: ActStartRelicScreen tooltip で effectText / flavor を分離表示するため
  const relicEffectTexts = relicCatalog
    ? Object.fromEntries(Object.entries(relicCatalog).map(([k, v]) => [k, v.effectText]))
    : undefined
  const relicFlavors = relicCatalog
    ? Object.fromEntries(Object.entries(relicCatalog).map(([k, v]) => [k, v.flavor]))
    : undefined
  const [packOpen, setPackOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shopMessage, setShopMessage] = useState<string | null>(null)
  const [rewardDismissed, setRewardDismissed] = useState(false)
  const [merchantDismissed, setMerchantDismissed] = useState(false)
  const [eventDismissed, setEventDismissed] = useState(false)
  // デッキのカードの変化・強化・削除・複製を画面中央で見せる演出（イベント・休憩所・商人）。
  const [cardChangeReveal, setCardChangeReveal] = useState<CardChangeSet | null>(null)
  const [restDismissed, setRestDismissed] = useState(false)
  const [peekMap, setPeekMap] = useState(false)
  // Why: バトル中は live battle state (HP) を TopBar に表示する。
  // peek でマップへ切り替えても snap.run の戦闘前の値ではなくここに保持した
  // 直近 battle state を使い続ける (ユーザ要望)。
  const [livefBattleState, setLivefBattleState] = useState<import('../api/types').BattleStateDto | null>(null)
  // Why: 戦闘中のタイマー継続用 tick。MapScreen / BattleScreen を切り替えても
  // 親が継続して秒数をカウントすることで、TopBar の playSeconds 表示が peek
  // 切替時にリセットされない (ユーザ要望)。
  const [battleClock, setBattleClock] = useState({ key: '', ticks: 0 })
  const [actStartRelicDismissed, setActStartRelicDismissed] = useState(false)
  const [travel, setTravel] = useState<{ fromId: number; toId: number } | null>(null)
  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  // 戦闘開始の画面転換（シャッター）。閉じている間に戦闘の読み込みを済ませ、読み込めたら開く（2026-12-04〜）。
  // closedAt は閉じ切った時刻（紋章を読ませる最短の時間を数える起点）。
  const [battleIntro, setBattleIntro] = useState<{ phase: BattleShutterPhase; closedAt: number } | null>(null)
  const [pendingFinish, setPendingFinish] = useState<
    | { kind: 'gameover'; result: RunResultDto; cause: 'hp' }
    | { kind: 'abandon'; result: RunResultDto | null }
    | null
  >(null)
  const mountedAt = useRef<number>(0)
  const snapRef = useRef<RunSnapshotDto>(snap)
  const rawSnapRef = useRef<RunSnapshotDto>(rawSnap)
  const viewedMemberIdRef = useRef(viewedMemberId)
  useEffect(() => {
    rawSnapRef.current = rawSnap
    viewedMemberIdRef.current = viewedMemberId
  }, [rawSnap, viewedMemberId])
  useEffect(() => {
    mountedAt.current = performance.now()
  }, [])
  useEffect(() => { snapRef.current = snap }, [snap])

  const toggleMenu = useCallback(() => setMenuOpen(v => !v), [])

  const elapsedSeconds = useCallback(() => {
    const e = Math.max(0, Math.floor((performance.now() - mountedAt.current) / 1000))
    // 報告した整数秒ぶんだけ起点を進め、サブ秒の余りを次回に持ち越す。
    // performance.now() で起点をリセットすると毎回端数が捨てられ、
    // サーバ PlaySeconds が TopBar のリアル時刻表示よりじわじわ遅れていく。
    mountedAt.current += e * 1000
    return e
  }, [])

  const refresh = useCallback(async () => {
    if (!accountId) return null
    const next = await getCurrentRun(accountId)
    if (next) setSnap(next)
    return next
  }, [accountId, setSnap])

  const internalDebugDamage = useCallback(async () => {
    if (!accountId) return
    try {
      const resp = await applyDebugDamage(accountId, 10)
      if ('outcome' in resp) {
        const result = resp as RunResultDto
        if (result.outcome === 'GameOver') {
          // Zero HP locally first so the topbar bar animates down, then
          // show GAME OVER once the animation has had time to play out.
          setSnap(s => ({ ...s, run: { ...s.run, currentHp: 0 } }))
          window.setTimeout(() => {
            setPendingFinish({ kind: 'gameover', result, cause: 'hp' })
          }, 600)
        } else {
          onRunFinished?.(result, rawSnapRef.current)
        }
      } else {
        setSnap(resp as RunSnapshotDto)
      }
    } catch (err) {
      console.error('[DEBUG -10HP] applyDebugDamage failed:', err)
      await refresh()
    }
  }, [accountId, onRunFinished, refresh, setSnap])

  // ---- ルームのラン: ほかの人の操作で変わった状態を取り込む ----
  /** サーバーから取り直した状態を入れる。マスが進んでいたら、閉じていた画面を開き直せるように戻す。 */
  const applyRemoteSnapshot = useCallback((next: RunSnapshotDto) => {
    const before = rawSnapRef.current.run
    if (next.run.currentNodeId !== before.currentNodeId || next.run.currentAct !== before.currentAct) {
      setRewardDismissed(false)
      setMerchantDismissed(false)
      setEventDismissed(false)
      setRestDismissed(false)
      setActStartRelicDismissed(false)
      setRewardSeenBy(new Set())
    }
    if (before.activeBattle && !next.run.activeBattle) {
      // ほかの人が戦闘を終わらせた: 戦闘中の表示を片付けて、報酬を出す。
      setLivefBattleState(null)
      setPeekMap(false)
      setRewardDismissed(false)
    }
    setSnap(next)
  }, [setSnap])

  // 取り直しは 1 本にまとめる（途中で次の知らせが来たら、終わってからもう 1 回だけ取る）。
  const roomRefreshState = useRef({ running: false, dirty: false })
  const roomRefresh = useCallback(async () => {
    if (!accountId) return
    const state = roomRefreshState.current
    if (state.running) {
      state.dirty = true
      return
    }
    state.running = true
    try {
      do {
        state.dirty = false
        const version = snapVersionRef.current
        const next = await getCurrentRun(accountId).catch(() => null)
        // ランが終わっていれば何も返らない（終わりの知らせで画面が替わる）。
        if (!next) break
        // 取り直している間に自分の操作の応答が入った: この結果は古いかもしれないので、取り直す。
        if (snapVersionRef.current !== version) {
          state.dirty = true
          continue
        }
        applyRemoteSnapshot(next)
      } while (state.dirty)
    } finally {
      state.running = false
    }
  }, [accountId, applyRemoteSnapshot])

  const subscribeRoom = roomHub.subscribe
  useEffect(() => {
    if (!roomRun) return
    return subscribeRoom('run', () => { void roomRefresh() })
  }, [roomRun, subscribeRoom, roomRefresh])

  // 席の様子（つながった・切れた）が変わったら、ランも取り直す（切断中の印・ホストの期限が入っている）。
  const roomSeatsKey = roomHub.room?.seats.map(seat => `${seat.memberId}:${seat.connected ? 1 : 0}`).join(',') ?? ''
  const seenSeatsKeyRef = useRef(roomSeatsKey)
  useEffect(() => {
    if (!roomRun || seenSeatsKeyRef.current === roomSeatsKey) return
    seenSeatsKeyRef.current = roomSeatsKey
    void roomRefresh()
  }, [roomRun, roomSeatsKey, roomRefresh])

  // ホストが切れている間は、数秒おきに取り直す（「ランが終わる期限」は、切れて少し経ってから決まる）。
  const hostAway = roomRun && !isHostConnected(rawSnap.run)
  useEffect(() => {
    if (!hostAway) return
    const id = window.setInterval(() => { void roomRefresh() }, 3000)
    return () => window.clearInterval(id)
  }, [hostAway, roomRefresh])

  const hostGraceEndsAt = rawSnap.run.room?.hostGraceEndsAtUtc ?? null

  useEffect(() => {
    return () => {
      if (!accountId) return
      const elapsed = Math.max(0, Math.floor((performance.now() - mountedAt.current) / 1000))
      if (elapsed > 0) {
        mountedAt.current += elapsed * 1000
        void heartbeat(accountId, elapsed).catch(() => {})
      }
    }
  }, [accountId])

  // Why: ESC で in-game menu を開閉。menu 開いている間は Popup 側
  // (mode==='main' のときの closeOnEsc=true) に任せ、ここでは何もしない。
  // 確認サブ Popup (closeOnEsc=false) 中は ESC 無効。
  // INPUT/TEXTAREA/SELECT focus 中や modifier キー併用時は捕まえない。
  useEffect(() => {
    if (menuOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Escape') {
        e.preventDefault()
        toggleMenu()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [menuOpen, toggleMenu])

  useEffect(() => {
    if (!shopMessage) return
    const h = window.setTimeout(() => setShopMessage(null), SHOP_MESSAGE_MS)
    return () => window.clearTimeout(h)
  }, [shopMessage])


  // GAME OVER intermission: show the end-of-run banner for 2s before the
  // parent transitions to the result screen. Triggered for HP=0 (gameover)
  // and abandon. Cleared (boss kill) bypasses this and goes straight to the
  // result screen — the user's spec only asks for GAME OVER.
  useEffect(() => {
    if (!pendingFinish) return
    const t = window.setTimeout(() => {
      if (pendingFinish.kind === 'abandon') {
        onAbandon(pendingFinish.result, rawSnapRef.current)
      } else {
        onRunFinished?.(pendingFinish.result, rawSnapRef.current)
      }
    }, 2000)
    return () => window.clearTimeout(t)
  }, [pendingFinish, onAbandon, onRunFinished])

  const currentNode = snap.map.nodes.find((n) => n.id === snap.run.currentNodeId)!
  const visited = new Set(snap.run.visitedNodeIds)
  const activeBattle = snap.run.activeBattle
  const activeBattleKey = activeBattle
    ? `${snap.run.currentNodeId}:${activeBattle.encounterId}`
    : null

  const battleTicks = activeBattleKey !== null && battleClock.key === activeBattleKey
    ? battleClock.ticks
    : 0

  // Why: 戦闘中の秒カウンタ。切替で親が継続するため peek でも timer が止まらない。
  useEffect(() => {
    if (activeBattleKey === null) return
    const id = window.setInterval(() => {
      setBattleClock((clock) => clock.key === activeBattleKey
        ? { ...clock, ticks: clock.ticks + 1 }
        : { key: activeBattleKey, ticks: 1 })
    }, 1000)
    return () => window.clearInterval(id)
  }, [activeBattleKey])

  // ---- 戦闘開始の画面転換（シャッター） ----
  // 新しく始まった戦闘は、シャッターが閉じ切ってから戦闘画面に切り替え、裏で読み込みを済ませて開く。
  // 開いた画面（続きから・マップの覗き見から戻る）で既に戦闘中なら、シャッターなしでそのまま出す。
  const { effectiveMotionLevel } = usePresentationSettings()
  const shutterEnabled = effectiveMotionLevel !== 'off'
  const [shownBattleKey, setShownBattleKey] = useState<string | null>(activeBattleKey)
  const currentNodeId = snap.run.currentNodeId
  const viewport = useMapViewport(snap, viewedMemberId, activeBattleKey, peekMap, shownBattleKey)
  const startBattleIntro = useCallback(() => {
    setBattleIntro(current => current ?? { phase: 'closing', closedAt: 0 })
  }, [])
  // 新しい戦闘が始まった（マスへの移動・イベントの戦闘など）: まだ閉じていなければ閉じ始める。
  useEffect(() => {
    if (activeBattleKey === null || activeBattleKey === shownBattleKey) return
    if (!shutterEnabled) {
      setShownBattleKey(activeBattleKey)
      return
    }
    startBattleIntro()
  }, [activeBattleKey, shownBattleKey, shutterEnabled, startBattleIntro])
  // 閉じる動きが終わったら「閉じた」にする。
  const introPhase = battleIntro?.phase ?? null
  useEffect(() => {
    if (introPhase !== 'closing') return
    const t = window.setTimeout(() => {
      setBattleIntro(current => current?.phase === 'closing'
        ? { phase: 'closed', closedAt: performance.now() }
        : current)
    }, BATTLE_SHUTTER_CLOSE_MS)
    return () => window.clearTimeout(t)
  }, [introPhase])
  // 閉じている間に戦闘画面へ切り替える。
  useEffect(() => {
    if (introPhase !== 'closed') return
    if (activeBattleKey !== null && activeBattleKey !== shownBattleKey) setShownBattleKey(activeBattleKey)
  }, [introPhase, activeBattleKey, shownBattleKey])
  // 戦闘を読み込めたら（または戦闘にならなかったら）、紋章を読める間を取ってから開く。
  // 読み込みが返ってこない時も、閉じたままにならないよう一定時間で開く（戦闘画面の「準備中」と失敗の文が見える）。
  const battleLoaded = activeBattleKey !== null && activeBattleKey === shownBattleKey && livefBattleState !== null
  const noBattleAfterMove = activeBattleKey === null && !busy
  useEffect(() => {
    if (introPhase !== 'closed' || !battleIntro) return
    const elapsed = performance.now() - battleIntro.closedAt
    const ready = battleLoaded || noBattleAfterMove
    const waitMs = ready
      ? Math.max(0, BATTLE_SHUTTER_HOLD_MS - elapsed)
      : Math.max(0, BATTLE_SHUTTER_GIVE_UP_MS - elapsed)
    const t = window.setTimeout(() => {
      setBattleIntro(current => current?.phase === 'closed' ? { ...current, phase: 'opening' } : current)
    }, waitMs)
    return () => window.clearTimeout(t)
  }, [introPhase, battleIntro, battleLoaded, noBattleAfterMove])
  useEffect(() => {
    if (introPhase !== 'opening') return
    const t = window.setTimeout(() => setBattleIntro(null), BATTLE_SHUTTER_OPEN_MS)
    return () => window.clearTimeout(t)
  }, [introPhase])
  const battleShutter = battleIntro ? <BattleStartShutter phase={battleIntro.phase} /> : null

  const activeReward = snap.run.activeReward
  const activeMerchant = snap.run.activeMerchant
  const activeEvent = snap.run.activeEvent
  const activeRestPending = snap.run.activeRestPending
  const activeActStartRelicChoice = snap.run.activeActStartRelicChoice
  // イベントの中で「カード・レリックを選ぶ」が残っている間は、イベント画面を閉じられず移動もできない。
  const eventSelectionPending = !!activeEvent?.pendingCardSelection || !!activeEvent?.pendingRelicSelection
  // カード報酬とイベントの選択が同時にある時は、イベントの選択を先に済ませる。
  const rewardVisible = activeReward !== null && !rewardDismissed && !eventSelectionPending
  const merchantVisible = activeMerchant !== null && !merchantDismissed
  const eventVisible = activeEvent !== null && (!eventDismissed || eventSelectionPending)
  const restVisible = activeRestPending && !restDismissed
  const actStartRelicVisible = activeActStartRelicChoice !== null && !actStartRelicDismissed
  const resolvedCurrentNodeKind = currentNode.kind === 'Unknown'
    ? (snap.run.unknownResolutions[currentNode.id] ?? null)
    : null
  // 確定した移動とイベント結果だけを鳴らす。再接続時の初期表示には鳴らさない。
  const locationKey = `${snap.run.currentAct}:${currentNodeId}`
  const eventResolved = activeEvent?.chosenIndex != null
  const previousLocation = useRef({ locationKey, eventResolved, viewedMemberId })
  useEffect(() => {
    const before = previousLocation.current
    previousLocation.current = { locationKey, eventResolved, viewedMemberId }
    if (before.locationKey !== locationKey) {
      void playSe(selectSe('move', locationKey))
    } else if (eventResolved && !before.eventResolved && before.viewedMemberId === viewedMemberId) {
      void playSe(selectSe('event', locationKey))
    }
  }, [locationKey, eventResolved, viewedMemberId, playSe])

  const bgmScene = resolveMapBgmScene({
    activeBattle: activeBattle !== null,
    currentNodeKind: currentNode.kind,
    resolvedNodeKind: resolvedCurrentNodeKind,
    merchantVisible,
  })

  useEffect(() => {
    if (pendingFinish?.kind === 'gameover') {
      stopBgm({ fadeMs: 500 })
      return
    }
    playBgm(BGM_TRACKS[bgmScene], {
      fadeMs: bgmScene.startsWith('battle') ? 600 : 800,
    })
  }, [bgmScene, pendingFinish?.kind, playBgm, stopBgm])

  useEffect(() => {
    setBgmDuck(menuOpen ? 0.6 : 1, 140)
    return () => setBgmDuck(1, 80)
  }, [menuOpen, setBgmDuck])

  // 選択未完了の間は (popup を一旦閉じていても) 移動を禁止する。
  const choicePending = activeActStartRelicChoice !== null
  // Closing a required-choice popup only hides it; it does not resolve the
  // current node. Keep outgoing nodes locked until the server snapshot confirms
  // that the choice was completed, matching Core RunActions.
  const requiredChoicePending = (activeEvent !== null && activeEvent.chosenIndex === null)
    || eventSelectionPending
    || (activeRestPending && !snap.run.activeRestCompleted)
    || choicePending
  const blockedByModal = activeBattle !== null
    || rewardVisible
    || merchantVisible
    || eventVisible
    || restVisible
    || choicePending
    || pendingFinish !== null

  // Start タイルが未通過のときは、まず Start マスを踏んでレリック選択イベントを
  // 発動させる必要がある。それまでは次マスを選べないようにする。
  const isActStartEntry = (n: MapNodeDto): boolean =>
    n.id === snap.run.currentNodeId
    && n.kind === 'Start'
    && !visited.has(n.id)
    && activeActStartRelicChoice === null

  /** メンバーを切り替える（閉じていた画面は、その人の物として開き直す）。 */
  function switchMember(memberId: string) {
    setPickedMemberId(memberId)
    setRewardDismissed(false)
    setMerchantDismissed(false)
    setEventDismissed(false)
    setRestDismissed(false)
    setActStartRelicDismissed(false)
  }

  /**
   * 見ているメンバーが選び終わっていたら、まだ選んでいない次のメンバーへ切り替える。
   * 選び終わらずに画面を閉じただけの時は、そのまま（自分で開き直せる）。
   */
  function advanceToNextMember(
    run: RunSnapshotDto['run'] = rawSnapRef.current.run,
    seen: ReadonlySet<string> = rewardSeenBy,
  ) {
    // ルームのランは、自分の席だけを見る（切り替えない）。
    if (!isPartyRun(run) || isRoomRun(run)) return
    const todo = membersNeedingAction(run, seen)
    if (todo.includes(viewedMemberIdRef.current)) return
    if (todo.length > 0) switchMember(todo[0])
  }

  /** サーバーの応答を、今見ているメンバーの中身で読む（デッキの変化を比べる時など）。 */
  function viewOf(next: RunSnapshotDto): RunSnapshotDto {
    return projectSnapshotToMember(next, viewedMemberIdRef.current)
  }

  // 複数キャラのラン: イベント・休憩・層の最初のレリックをまだ選んでいない人がいる間は進めない。
  // ルームのランは、自分の選び残しだけが自分の票を止める（下の requiredChoicePending が見る）。
  const partyBlockers = isParty && !roomRun ? membersBlockingMove(rawSnap.run) : []

  function isSelectable(n: MapNodeDto): boolean {
    if (blockedByModal || requiredChoicePending) return false
    if (partyBlockers.length > 0) return false
    if (snap.run.progress !== 'InProgress') return false
    // 現在マスが未通過（= スタートマス入場イベント未消化）の間は次マスを選べない。
    if (!visited.has(currentNode.id)) return false
    return currentNode.outgoingNodeIds.includes(n.id)
  }

  function isCurrentReopenable(n: MapNodeDto): boolean {
    if (n.id !== snap.run.currentNodeId) return false
    if (activeReward !== null && rewardDismissed) return true
    if (activeMerchant !== null && merchantDismissed) return true
    if (activeEvent !== null && eventDismissed) return true
    if (activeRestPending && restDismissed) return true
    if (activeActStartRelicChoice !== null && actStartRelicDismissed) return true
    return false
  }

  async function handleClick(n: MapNodeDto) {
    if (!accountId || busy) return
    if (isActStartEntry(n)) {
      setBusy(true)
      try {
        const next = await enterActStart(accountId)
        setSnap(next)
      } catch {
        setShopMessage('開始地点へ入れませんでした。')
      } finally { setBusy(false) }
      return
    }
    if (isCurrentReopenable(n)) {
      setRewardDismissed(false)
      setMerchantDismissed(false)
      setEventDismissed(false)
      setRestDismissed(false)
      setActStartRelicDismissed(false)
      return
    }
    if (!isSelectable(n)) return
    if (roomRun) {
      // ルームのラン: マスを押すのは「行き先の票」（同じマスをもう一度押すと取り消し）。
      // 全員の票がそろうとサーバーが進める（自分の票でそろった時は、この応答が進んだ後の状態）。
      setBusy(true)
      try {
        // 票を入れる前に、自分の報酬を閉じる（受け取らずに進むのは 1 人のランと同じ）。
        if (activeReward) await proceedReward(accountId, elapsedSeconds())
        const next = await moveToNode(accountId, n.id, elapsedSeconds())
          ?? await getCurrentRun(accountId)
        if (next) {
          // 最後の一票では、確定した移動の音だけを出す。
          if (next.run.currentNodeId === currentNodeId
              && destinationVotesByNode(next.run).get(n.id)?.includes(viewedMemberId)) {
            void playSe(selectSe('vote', n.id))
          }
          applyRemoteSnapshot(next)
        }
      } catch {
        setShopMessage('行き先を選べませんでした。もう一度お試しください。')
      } finally {
        setBusy(false)
      }
      return
    }
    setBusy(true)
    setBusyLabel(`${nodeTooltipFor(n.kind, null)}へ移動中…`)
    setTravel({ fromId: currentNode.id, toId: n.id })
    // 戦闘のマスは、移動の応答を待たずにシャッターを閉じ始める（移動と戦闘の読み込みを演出の裏で済ませる）。
    // 不明のマスは戦闘になると分かった時点で閉じ始める。
    if (shutterEnabled && (n.kind === 'Enemy' || n.kind === 'Elite' || n.kind === 'Boss')) startBattleIntro()
    try {
      if (isParty) {
        // 複数キャラのラン: 残っている全員の報酬を閉じてから進む（サーバーは、報酬が残っている人がいると進ませない）。
        const hostId = hostMemberId(rawSnap.run)
        try {
          for (const memberId of membersWithReward(rawSnap.run)) {
            setActiveRunMember(memberId === hostId ? null : memberId)
            await proceedReward(accountId, elapsedSeconds())
          }
        } finally {
          setActiveRunMember(viewedMemberId === hostId ? null : viewedMemberId)
        }
        setRewardSeenBy(new Set())
      } else if (activeReward) {
        await proceedReward(accountId, elapsedSeconds())
      }
      // Fetch the new snapshot BEFORE flipping dismissed flags so all state updates
      // batch into a single render. Otherwise the previous tile's popup flashes
      // briefly (old snap still has activeReward, but dismissed is already false).
      // 移動の応答に移動後の状態が入っている（入っていない古いサーバーなら取り直す）。
      const next = await moveToNode(accountId, n.id, elapsedSeconds())
        ?? await getCurrentRun(accountId)
      if (next) setSnap(next)
      setRewardDismissed(false)
      setMerchantDismissed(false)
      setEventDismissed(false)
      setRestDismissed(false)
      setActStartRelicDismissed(false)
    } catch {
      setShopMessage('移動できませんでした。もう一度お試しください。')
    } finally {
      setBusy(false)
      setBusyLabel(null)
      setTravel(null)
    }
  }

  async function handleClaimGold() {
    if (!accountId) return
    await claimGold(accountId)
    void playSe(selectSe('reward', `gold:${snap.run.currentNodeId}`))
    await refresh()
  }

  async function handleClaimPotion() {
    if (!accountId) return
    await claimPotion(accountId)
    void playSe(selectSe('reward', `potion:${snap.run.currentNodeId}`))
    await refresh()
  }

  async function handlePickCard(cardId: string) {
    if (!accountId) return
    await pickCard(accountId, cardId)
    void playSe(selectSe('reward', cardId))
    await refresh()
  }

  async function handleSkipCard() {
    if (!accountId) return
    await skipCard(accountId)
    await refresh()
  }

  async function handleProceed() {
    if (!accountId || busy) return
    // Boss reward triggers server-side act transition. Non-boss rewards dismiss locally
    // so the player can re-open the reward popup by clicking the current tile.
    if (activeReward?.isBossReward) {
      setBusy(true)
      try {
        const next = await proceedReward(accountId, elapsedSeconds())
        setRewardDismissed(false)
        setSnap(next)
        // 複数キャラのラン: ほかの人のボス報酬が残っていれば、その人へ（最後の 1 人が閉じると次の層へ進む）。
        advanceToNextMember(next.run)
      } finally {
        setBusy(false)
      }
      return
    }
    setRewardDismissed(true)
    if (isParty) {
      const seen = new Set(rewardSeenBy).add(viewedMemberId)
      setRewardSeenBy(seen)
      advanceToNextMember(rawSnap.run, seen)
    }
  }

  /** ボスの報酬で、次の層へ行かずに帰る（途中帰還）。ランはここで終わり、結果画面へ。 */
  async function handleReturnHome() {
    if (!accountId) return
    const result = await returnHome(accountId, elapsedSeconds())
    onRunFinished?.(result, rawSnapRef.current)
  }

  async function handlePack(edit: import('../api/types').PackEdit) {
    if (!accountId || activeBattle) throw new Error('今は整理できません')
    await editBackpack(accountId, edit)
    if (edit.action === 'use') void playSe(selectSe('potion', edit.itemId))
    await refresh()
  }

  async function handleClaimRelic() {
    if (!accountId) return
    await claimRelic(accountId)
    void playSe(selectSe('reward', `relic:${snap.run.currentNodeId}`))
    await refresh()
  }

  async function handleClaimSummonCard() {
    if (!accountId) return
    await claimSummonCard(accountId)
    void playSe(selectSe('reward', `summon:${snap.run.currentNodeId}`))
    await refresh()
  }

  async function handleRerollCard() {
    if (!accountId) return
    const next = await rerollCardChoices(accountId)
    void playSe(selectSe('reroll', snap.run.currentNodeId))
    setSnap(next)
  }

  async function handleBuy(kind: 'card' | 'relic' | 'potion', id: string) {
    if (!accountId) return
    const next = await buyFromMerchant(accountId, { kind, id })
    void playSe(selectSe('purchase', `${kind}:${id}`))
    // 応答の状態をそのまま使う（取り直しの 1 往復を省く）。
    if (next) setSnap(next)
    else await refresh()
  }

  async function handleDiscardAtMerchant(deckIndex: number) {
    if (!accountId) return
    const before = snapRef.current.run.deck
    const next = await discardAtMerchant(accountId, deckIndex)
    void playSe(selectSe('remove', deckIndex))
    // 応答の状態をそのまま使う（取り直しの 1 往復を省く）。
    if (next) {
      showCardChanges(cardChangesForOperation('remove', [deckIndex], before, viewOf(next).run.deck))
      setSnap(next)
    } else await refresh()
  }

  async function handleLeaveMerchant() {
    if (!accountId) return
    await leaveMerchant(accountId)
    setMerchantDismissed(true)
    advanceToNextMember()
  }

  async function handleChooseEvent(choiceIndex: number) {
    if (!accountId) return
    const result = await chooseEvent(accountId, choiceIndex)
    applyEventResult(result)
    // 投票のイベントで票を入れた: 結果はまだ出ないので、まだ票を入れていない次の人へ。
    if (!('outcome' in result) && membersWaitingForVotes(result.run).includes(viewedMemberId)) {
      advanceToNextMember(result.run)
    }
  }

  async function handleSelectEventCards(deckIndices: number[]) {
    if (!accountId) return
    // 選んだカードに何をしたか（削除・強化・複製・変化）が分かっているので、選んだカードだけを見せる。刻印は別の演出。
    const operation = snapRef.current.run.activeEvent?.pendingCardSelection?.operation
    applyEventResult(
      await selectEventCards(accountId, deckIndices),
      operation && operation !== 'engrave' ? { kind: operation, deckIndices } : undefined,
    )
  }

  async function handleChooseEventRelic(relicId: string) {
    if (!accountId) return
    applyEventResult(await chooseEventRelic(accountId, relicId))
  }

  function applyEventResult(
    result: RunSnapshotDto | RunResultDto,
    selected?: { kind: CardChangeKind; deckIndices: number[] },
  ) {
    if ('outcome' in result) {
      onRunFinished?.(result, rawSnapRef.current)
    } else {
      // デッキのカードが変わったら画面中央で見せる。選んだ操作なら選んだカード、
      // 選択肢だけで起きた変更（ランダム・全部が対象）なら前後のデッキを比べて推し量る。
      const before = snapRef.current.run.deck
      const after = viewOf(result).run.deck
      showCardChanges(selected
        ? cardChangesForOperation(selected.kind, selected.deckIndices, before, after)
        : inferCardChanges(before, after))
      setSnap(result)
    }
  }

  function showCardChanges(set: CardChangeSet | null) {
    if (set) setCardChangeReveal(set)
  }

  async function handleRestHeal() {
    if (!accountId) return
    const next = await restHeal(accountId)
    void playSe(selectSe('fire', snap.run.currentNodeId))
    // 応答の状態をそのまま使う（取り直しの 1 往復を省く）。
    if (next) setSnap(next)
    else await refresh()
  }

  async function handleRestUpgrade(deckIndex: number) {
    if (!accountId) return
    const before = snapRef.current.run.deck
    const next = await restUpgrade(accountId, deckIndex)
    void playSe(selectSe('cardUpgrade', deckIndex))
    // 応答の状態をそのまま使う（取り直しの 1 往復を省く）。
    if (next) {
      showCardChanges(cardChangesForOperation('upgrade', [deckIndex], before, viewOf(next).run.deck))
      setSnap(next)
    } else await refresh()
  }

  function handleCloseEvent() { setEventDismissed(true); advanceToNextMember() }
  function handleCloseRest() { setRestDismissed(true); advanceToNextMember() }

  // Why: 戦闘中 (activeBattle && !peekMap) は確認ダイアログを挟み、戦闘外 (peek
  // 中 / 戦闘なし) は即タイトルに戻す。両分岐で同じ menuNode を render することで
  // onAbandon / onClose の closures が一箇所に集約され、二重メンテナンスを防ぐ。
  const requireExitConfirm = !!activeBattle && !peekMap
  const menuNode = menuOpen ? (
    <InGameMenuScreen
      onClose={() => setMenuOpen(false)}
      onExitToMenu={onExitToMenu}
      onAbandon={(result) => {
        setMenuOpen(false)
        if (!result) void playSe(selectSe('retreat'))
        setPendingFinish({ kind: 'abandon', result })
      }}
      elapsedSecondsRef={mountedAt}
      requireExitConfirm={requireExitConfirm}
      roomRole={roomRun ? (isRoomHost(rawSnap.run) ? 'host' : 'guest') : undefined}
    />
  ) : null

  // マップと戦闘で同じ接続状態・猶予時間を使う。行き先の投票待ちはマップ限定。
  const reconnecting = roomHub.connectionState === 'reconnecting' || roomHub.connectionState === 'disconnected'
  const connectionNotice = roomRun && (reconnecting || hostGraceEndsAt || hostAway) ? (
    <>
      {reconnecting ? <p className="is-warning">サーバーへ再接続中…</p> : null}
      {hostGraceEndsAt
        ? <HostDeadline key={hostGraceEndsAt} run={rawSnap.run} />
        : hostAway && <p className="is-warning">ホストの接続を待っています。復帰期限を確認中です。</p>}
    </>
  ) : null

  // 戦闘中はマップ UI ではなく BattleScreen をフルスクリーン表示する。
  // BattleScreen が /finalize を呼び終えたら RunSnapshotDto (続行) または
  // RunResultDto (ラン終了) を渡してくる。
  // peekMap=true のときは戦闘中でもマップ表示にスイッチ (BattleScreen の MAP
  // ボタンから peek 切替で再帰的に来る)。Server 側の戦闘 session は維持される
  // ので peek 解除で BattleScreen に戻ると getBattle で復元される。
  // 新しく始まった戦闘は、シャッターが閉じ切るまでマップのまま（shownBattleKey が追いつくまで）。
  if (activeBattle && accountId && !peekMap && activeBattleKey === shownBattleKey) {
    // playSeconds に battleTicks を加算した snapshot を渡し、TopBar timer が
    // 切替で reset しないようにする (ユーザ要望)。
    // 戦闘はパーティ全体の物なので、サーバーの状態（直下はホスト）をそのまま渡す。
    // 操作中のキャラへの写し替えは BattleScreen が行う。
    const snapWithTickedTime = {
      ...rawSnap,
      run: { ...rawSnap.run, playSeconds: rawSnap.run.playSeconds + battleTicks },
    }
    return (
      <>
        <BattleScreen
          accountId={accountId}
          snapshot={snapWithTickedTime}
          onTogglePeek={() => setPeekMap(true)}
          onBattleStateChange={setLivefBattleState}
          onBattleResolved={(result) => {
            setLivefBattleState(null)
            if ('outcome' in result) {
              onRunFinished?.(result, rawSnapRef.current)
            } else {
              setSnap(result)
              setRewardDismissed(false)
              setPeekMap(false)
            }
          }}
          menuOpen={menuOpen}
          onOpenMenu={toggleMenu}
        />
        {connectionNotice && (
          <div className="map-screen__room-status" role="status" aria-live="polite">
            {connectionNotice}
          </div>
        )}
        {menuNode}
        {battleShutter}
      </>
    )
  }

  // Why: peek 中も TopBar に live battle state を表示する (ユーザ要望)。
  // 直近受け取った livefBattleState の hero HP を優先使用。
  // 複数キャラのランでは、見ているメンバーの主人公の物を出す。
  const live = liveBattleViewOf(livefBattleState, viewedMemberId)
  const liveHp = live?.hp ?? snap.run.currentHp
  const liveMaxHp = live?.maxHp ?? snap.run.maxHp
  const liveRelics = live?.relics ?? snap.run.relics
  const partyTodo = isParty ? membersNeedingAction(rawSnap.run, rewardSeenBy) : []
  // ---- ルームのランの表示 ----
  const roomSeats = rawSnap.run.room?.seats ?? []
  const characterOfSeat = (memberId: string) => findMember(rawSnap.run, memberId)?.characterId
  const inspectedMember = roomRun && inspectedMemberId ? findMember(rawSnap.run, inspectedMemberId) : undefined
  const nameOfSeat = (memberId: string) => seatName(rawSnap.run, memberId)
  const colorOfSeat = (memberId: string) => seatColor(rawSnap.run, memberId)
  const roomMemberRows = roomRun ? (() => {
    const waiting = membersWaitingForVotes(rawSnap.run)
    const anyPending = partyTodo.length > 0 || waiting.length > 0
    return [...(rawSnap.run.partyMembers ?? [])]
      .sort((left, right) => left.slotIndex - right.slotIndex)
      .map(member => {
        const cpu = member.controlMode === 'Cpu'
        const away = roomSeats.some(seat => seat.memberId === member.memberId && !seat.connected)
        // まだ選んでいない・ほかの人を待っている・済み（CPU の席は、選ぶ事が無いので出さない）。
        const mark = cpu ? null
          : partyTodo.includes(member.memberId) ? { kind: 'todo', glyph: '●', label: 'まだ選んでいません' }
          : waiting.includes(member.memberId) ? { kind: 'waiting', glyph: '…', label: 'ほかの人を待っています' }
          : anyPending ? { kind: 'done', glyph: '✓', label: '済み' }
          : null
        return {
          memberId: member.memberId,
          characterId: member.characterId,
          seatName: nameOfSeat(member.memberId),
          characterName: characterNames[member.characterId] ?? member.characterId,
          color: colorOfSeat(member.memberId),
          isSelf: member.memberId === viewedMemberId,
          className: cpu ? 'is-cpu' : undefined,
          tags: [
            ...(cpu ? [{ label: 'CPU', tone: 'cpu' as const }] : []),
            ...(away ? [{ label: '切断中', tone: 'away' as const }] : []),
          ],
          side: mark ? (
            <span className={`room-member__mark room-member__mark--${mark.kind}`} title={mark.label}>
              <span aria-hidden="true">{mark.glyph}</span>
              <span className="room-member__sr">{mark.label}</span>
            </span>
          ) : null,
        }
      })
  })() : []
  const nodeVotes = roomRun ? destinationVotesByNode(rawSnap.run) : null
  const waitedMembers = roomRun ? waitingOn(rawSnap.run).filter(memberId => memberId !== viewedMemberId) : []
  const handedOver = roomRun && isMyMemberHandedOver(rawSnap.run)
  const leavingReward = isParty && !roomRun
    ? rawSnap.run.partyMembers?.some(member => hasUnclaimedReward(member.activeReward))
    : hasUnclaimedReward(activeReward)
  const warnBeforeMove = leavingReward && !handedOver && !busy && snap.map.nodes.some(isSelectable)
  const roomStatus = roomRun ? (
    <div className="map-screen__room-status" role="status" aria-live="polite">
      {connectionNotice}
      {handedOver && (
        <p className="is-warning">
          あなたのキャラは CPU が操作中です。
          <button type="button" className="map-screen__room-back" onClick={() => roomHub.back()}>操作を戻す</button>
        </p>
      )}
      {!handedOver && requiredChoicePending && (
        <p>まだ選んでいない物があります。選び終えると行き先を選べます。</p>
      )}
      {nodeVotes && nodeVotes.size > 1 && !handedOver && !blockedByModal && (
        <p>票が分かれています。別のマスで変更、同じマスで取り消せます。</p>
      )}
      {waitedMembers.length > 0 && (
        <p>{waitedMembers.map(nameOfSeat).join('・')} を待っています</p>
      )}
    </div>
  ) : null
  return (
      <CardArtHeroProvider heroId={snap.run.characterId}>
      <CardStatProvider stats={snap.run.heroStats}>
      <main className="map-screen">
        {!activeBattle && (packOpen || needsSorting(snap.run.backpack)) && (
          <BackpackWindow key={viewedMemberId} bag={snap.run.backpack}
            locked={rawSnap.run.room?.destinationVotes[viewedMemberId] != null ? '行き先の票を取り消すと整理できます' : undefined}
            onEdit={handlePack} onClose={() => setPackOpen(false)} />
        )}
        {battleShutter}
        {isParty && roomRun && (
          // ルーム: 参加者の一覧（戦闘の画面と同じ部品・同じ位置）。押すと、その人の様子を見る窓が開く。
          <RoomMemberList rows={roomMemberRows} onInspect={setInspectedMemberId} />
        )}
        {isParty && !roomRun && (
          <PartyBar
            members={rawSnap.run.partyMembers ?? []}
            names={characterNames}
            viewedId={viewedMemberId}
            needingAction={partyTodo}
            waitingForOthers={membersWaitingForVotes(rawSnap.run)}
            onSelect={switchMember}
            disabled={busy}
          />
        )}
        {roomStatus}
        <TopBar
          currentHp={liveHp}
          maxHp={liveMaxHp}
          gold={snap.run.gold}
          backpack={!activeBattle && <BackpackButton bag={snap.run.backpack} onClick={() => setPackOpen(true)} />}
          deck={snap.run.deck}
          relics={liveRelics}
          onOpenMenu={toggleMenu}
          menuActive={menuOpen}
          onTogglePeek={activeBattle ? () => setPeekMap(v => !v) : () => {}}
          peekActive={peekMap}
          peekDisabled={!activeBattle}
          playSeconds={snap.run.playSeconds + battleTicks}
          hero={{
            characterId: snap.run.characterId,
            controllerLabel: accountId,
            maxHp: liveMaxHp,
            stats: snap.run.heroStats ?? null,
          }}
        />
        <div className="map-screen__body" data-act={snap.run.currentAct}>
          <MapBoard
            snap={snap} rawSnap={rawSnap} viewport={viewport}
            isSelectable={isSelectable} isCurrentReopenable={isCurrentReopenable}
            isActStartEntry={isActStartEntry} handleClick={handleClick}
            reopenReward={!!activeReward && rewardDismissed} warnBeforeMove={warnBeforeMove}
            busyLabel={busyLabel} travel={travel}
          />

        {warnBeforeMove && (
          <p id="map-reward-warning" className="map-screen__reward-warning" role="status">
            {roomRun
              ? '投票すると自分の未受取の報酬を失います。投票を取り消しても戻りません。'
              : isParty
                ? '行き先を選ぶと、全員の未受取の報酬を失います。'
                : '行き先を選ぶと、未受取の報酬を失います。'}
          </p>
        )}

        {shopMessage && (
          <div className="map-screen__shop-toast" role="status">{shopMessage}</div>
        )}

        {pendingFinish !== null && (
          <div className="map-screen__gameover" role="status" aria-live="polite">
            <span className="map-screen__gameover-title">GAME OVER</span>
            <span className="map-screen__gameover-cause">
              {pendingFinish.kind === 'abandon'
                ? 'ゲームを諦めた'
                : '体力が0になった'}
            </span>
          </div>
        )}

        {import.meta.env.DEV && (
          <div className="map-screen__debug">
            <Button onClick={onDebugDamage ?? internalDebugDamage} aria-label="DEBUG -10HP">DEBUG -10HP</Button>
          </div>
        )}

        {rewardVisible && activeReward && (
          <RewardPopup
            reward={activeReward}
            roomRun={roomRun}
            onPackCard={cardId => handlePack({ action: 'chooseCard', cardId })}
            onClaimGold={handleClaimGold}
            onClaimPotion={handleClaimPotion}
            onPickCard={handlePickCard}
            onSkipCard={handleSkipCard}
            onProceed={handleProceed}
            onClaimRelic={handleClaimRelic}
            onRerollCard={handleRerollCard}
            onClaimSummonCard={handleClaimSummonCard}
            // ルームのランで帰るかを決められるのは、ホストだけ。
            onReturnHome={roomRun && !isRoomHost(rawSnap.run) ? undefined : handleReturnHome}
          />
        )}

        {menuNode}

        {merchantVisible && activeMerchant && (
          <MerchantScreen
            gold={snap.run.gold}
            deck={snap.run.deck}
            inventory={activeMerchant}
            onBuy={handleBuy}
            onDiscard={handleDiscardAtMerchant}
            onLeave={handleLeaveMerchant}
          />
        )}

        {cardChangeReveal && (
          <CardChangeReveal set={cardChangeReveal} onDone={() => setCardChangeReveal(null)} />
        )}

        {eventVisible && activeEvent && (
          <EventScreen
            event={activeEvent}
            bottleSpace={canFitBottle(snap.run.backpack)}
            votes={roomRun
              ? Object.fromEntries(Object.entries(roomEventPicksByChoice(rawSnap.run))
                .map(([choice, memberIds]) => [
                  choice, memberIds.filter(memberId => memberId !== viewedMemberId).map(nameOfSeat),
                ])
                .filter(([, names]) => (names as string[]).length > 0))
              : isParty ? votesWithNames(rawSnap.run, characterNames) : undefined}
            myPick={roomRun && activeEvent.chosenIndex === null ? activeEvent.voteIndex ?? null : undefined}
            onTap={roomRun ? (x, y) => roomHub.sendPin('event', x, y, viewedMemberId) : undefined}
            overlay={roomRun ? (
              <TapPins
                screen="event"
                pins={roomHub.pins}
                nameOf={nameOfSeat}
                colorOf={colorOfSeat}
                characterOf={characterOfSeat}
              />
            ) : undefined}
            onChoose={handleChooseEvent}
            onClose={handleCloseEvent}
            onSelectCards={handleSelectEventCards}
            onChooseRelic={handleChooseEventRelic}
            relicNames={relicNames}
            relicEffectTexts={relicEffectTexts}
            relicFlavors={relicFlavors}
          />
        )}

        {inspectedMember && (
          <MemberInfo
            member={inspectedMember}
            seatName={nameOfSeat(inspectedMember.memberId)}
            characterName={characterNames[inspectedMember.characterId] ?? inspectedMember.characterId}
            color={colorOfSeat(inspectedMember.memberId)}
            isSelf={inspectedMember.memberId === viewedMemberId}
            onClose={() => setInspectedMemberId(null)}
          />
        )}

        {restVisible && (
          <RestScreen
            deck={snap.run.deck}
            completed={snap.run.activeRestCompleted}
            healPreview={snap.run.restHealPreview}
            onHeal={handleRestHeal}
            onUpgrade={handleRestUpgrade}
            onClose={handleCloseRest}
          />
        )}

        {actStartRelicVisible && activeActStartRelicChoice && (
          <ActStartRelicScreen
            choices={activeActStartRelicChoice.relicIds}
            relicNames={relicNames}
            relicDescriptions={relicDescriptions}
            relicEffectTexts={relicEffectTexts}
            relicFlavors={relicFlavors}
            onChoose={async (relicId) => {
              if (!accountId) return
              await chooseActStartRelic(accountId, relicId)
            }}
            onClose={async () => {
              setActStartRelicDismissed(true)
              const next = await refresh()
              advanceToNextMember(next?.run)
            }}
          />
        )}
        </div>
      </main>
      </CardStatProvider>
      </CardArtHeroProvider>
  )
}

/** 地図の拡大率の範囲（2026-12-08 に 60〜200% から広げた）。 */
const MIN_ZOOM = 0.3
const MAX_ZOOM = 4

/** 票の印などに出す、使っているキャラの顔（小さい丸の中身）。 */
function SeatFace({ characterId }: { characterId: string | null | undefined }) {
  const face = portraitHd(characterId)
  return (
    <img
      src={face.src}
      data-hd={face.hd ? '' : undefined}
      alt=""
      draggable={false}
      onError={(event) => {
        event.currentTarget.onerror = null
        event.currentTarget.removeAttribute('data-hd')
        event.currentTarget.src = DEFAULT_CHARACTER_PORTRAIT
      }}
    />
  )
}

/** 線の点を足す最小の間隔（地図の層に対する割合）。細かすぎる点を送らない。 */
const MIN_STROKE_STEP = 0.003
const MAP_TOOLS = '.map-screen__controls, .map-screen__draw-tools, .map-screen__key'

function characterNamesOf(catalog: CharacterCatalog | null): Record<string, string> {
  return Object.fromEntries(Object.values(catalog ?? {}).map(character => [character.id, character.name]))
}

/** 投票のイベントの様子を、選択肢の番号 → 票を入れた人の名前 にする。 */
function votesWithNames(
  run: RunSnapshotDto['run'], names: Record<string, string>,
): Record<number, string[]> {
  return Object.fromEntries(Object.entries(eventVotesByChoice(run)).map(([choice, memberIds]) => [
    choice,
    memberIds.map(memberId => {
      const characterId = findMember(run, memberId)?.characterId ?? memberId
      return names[characterId] ?? characterId
    }),
  ]))
}

// 表示位置は戦闘中も親画面で保持する。練習でも同じドラッグ・倍率・現在地復帰を使う。
export function useMapViewport(snap: RunSnapshotDto, viewedMemberId = '',
  activeBattleKey: string | null = null, peekMap = false, shownBattleKey: string | null = null) {
  const roomHub = useRoom()
  const roomRun = isRoomRun(snap.run)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [actBanner, setActBanner] = useState<number | null>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startPan: { x: number; y: number } } | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const clampPan = useCallback((value: { x: number; y: number }, atZoom = zoom) => {
    const stage = stageRef.current
    if (!stage || stage.clientWidth <= 0 || stage.clientHeight <= 0) return value
    // The route is three viewports tall and intentionally allows the first and
    // last floor to be centred. These bounds keep the map recoverable without
    // preventing that edge-to-centre travel.
    const xLimit = 48 + stage.clientWidth * Math.max(0, atZoom - 1) * 0.5
    const yLimit = stage.clientHeight * 1.55 * atZoom
    return {
      x: Math.max(-xLimit, Math.min(xLimit, value.x)),
      y: Math.max(-yLimit, Math.min(yLimit, value.y)),
    }
  }, [zoom])

  const setZoomClamped = useCallback((next: number) => {
    const value = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next))
    setZoom(value)
    setPan(current => clampPan(current, value))
  }, [clampPan])

  // ソロのメモは同じランのマップで共有し、戦闘中もここに保持する。ルームには送らない。
  const [notes, setNotes] = useState<RoomStroke[]>([])
  const penMemberId = roomRun ? viewedMemberId : hostMemberId(snap.run)
  const strokes = roomRun ? roomHub.strokes : notes
  const undoStroke = () => roomRun ? roomHub.undoStroke(penMemberId) : setNotes(lines => lines.slice(0, -1))
  const clearStrokes = () => roomRun ? roomHub.clearStrokes(penMemberId) : setNotes([])
  const [penOn, setPenOn] = useState(false)
  const drawingRef = useRef<{ pointerId: number; stroke: RoomStroke } | null>(null)
  const drawPoint = (stage: HTMLElement, clientX: number, clientY: number) => {
    const inner = stage.querySelector('.map-screen__inner')
    return inner ? strokeFraction(inner.getBoundingClientRect(), clientX, clientY) : null
  }

  function onStagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const captured = dragRef.current?.pointerId ?? drawingRef.current?.pointerId
    if (captured !== undefined && e.currentTarget.hasPointerCapture?.(captured)) return
    dragRef.current = null
    drawingRef.current = null
    setDragging(false)
    const target = e.target as HTMLElement
    if (target.closest(MAP_TOOLS)) return
    if (e.button === 2 || (penOn && e.button === 0)) {
      const point = drawPoint(e.currentTarget, e.clientX, e.clientY)
      if (!point) return
      e.preventDefault()
      drawingRef.current = {
        pointerId: e.pointerId,
        stroke: {
          id: newStrokeId(), memberId: penMemberId, act: snap.run.currentAct,
          // 描く人の画面ではいつも同じ太さ。縮小して引いた線ほど、地図の上では太い。
          width: penWidthAt(zoom), points: [point.x, point.y],
        },
      }
      e.currentTarget.setPointerCapture?.(e.pointerId)
      return
    }
    if (e.button !== 0 || target.closest('.map-screen__node')) return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPan: pan,
    }
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function onStagePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drawing = drawingRef.current
    if (drawing) {
      if (drawing.pointerId !== e.pointerId) return
      const point = drawPoint(e.currentTarget, e.clientX, e.clientY)
      const points = point ? appendPoint(drawing.stroke.points, point.x, point.y, MIN_STROKE_STEP) : null
      if (!points) return
      // 描いている途中も、同じ ID で伸ばして流す（ほかの人の画面でも、引いている所が見える）。
      const stroke = { ...drawing.stroke, points }
      drawing.stroke = stroke
      if (roomRun) roomHub.drawStroke(stroke)
      else setNotes(lines => upsertStroke(lines, stroke))
      return
    }
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    // ポインターは画面座標、translate は拡大前の舞台座標。
    const scale = stageScale()
    setPan(clampPan({ x: d.startPan.x + dx / scale, y: d.startPan.y + dy / scale }))
  }

  function onStagePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if ((dragRef.current?.pointerId ?? drawingRef.current?.pointerId) !== e.pointerId) return
    drawingRef.current = null
    dragRef.current = null
    setDragging(false)
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId)
    }
  }

  // Act transition: reset pan so START is centered. Show ACT X START banner for
  // 2s only when the player is currently AT the start node (i.e. the first
  // moment of an act, or when restoring a saved run that was paused at the
  // start). Mid-act snapshots — including saved runs resumed from anywhere
  // else on the map — must not show the banner.
  // Start node (row 0) sits at y% = 4 + 94 = 98 inside a 300%-tall inner container
  // that is offset top: -100%. So in body coords, start = -100% + 98% * 300% = 194%.
  // To center it at 50% of body, pan.y = 50% - 194% = -144% of body height.
  const currentActValue = snap.run.currentAct
  const startNodeId = snap.map.startNodeId
  const atStartNode = snap.run.currentNodeId === startNodeId
  useEffect(() => {
    const stage = stageRef.current
    if (stage) {
      const h = stage.clientHeight
      setPan({ x: 0, y: -1.44 * h })
    }
    setZoom(1)
    if (!atStartNode) {
      setActBanner(null)
      return
    }
    setActBanner(currentActValue)
    const t = window.setTimeout(() => setActBanner(null), 2000)
    return () => window.clearTimeout(t)
  }, [currentActValue, atStartNode])

  useEffect(() => {
    const onResize = () => setPan(current => clampPan(current))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [clampPan])
  // The stage is unmounted while the battle view is open and mounted again
  // after returning. Rebind the wheel handler to that new DOM node; a []
  // effect would keep the old (detached) node and zoom would stop working.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom(z => {
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + (e.deltaY < 0 ? 0.1 : -0.1)))
        setPan(current => clampPan(current, next))
        return next
      })
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [activeBattleKey, peekMap, clampPan])


  // 現在地が変わったら（マスを進んだ・続きから再開した）、現在地を画面の中央に寄せる。
  // 寄せないと START が中央のままで、3 マス目から先の「次に進めるマス」が画面の上に隠れる。
  // 寄せるのは現在地が変わった時の 1 回だけ（その後に手で動かした位置はそのまま）。START にいる時は動かさない。
  // 戦闘中はマップを描いていないので、マップが戻って来た時に寄せる。
  const centeredNodeRef = useRef<number | null>(null)
  const currentNodeId = snap.run.currentNodeId
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || stage.clientHeight <= 0 || centeredNodeRef.current === currentNodeId) return
    centeredNodeRef.current = currentNodeId
    if (currentNodeId === snap.map.startNodeId) return
    const node = snap.map.nodes.find(n => n.id === currentNodeId)
    if (!node) return
    const maxColumn = Math.max(1, ...snap.map.nodes.map(n => n.column))
    const x = 14 + (node.column / maxColumn) * 72
    const y = 4 + ((MAX_ROW - node.row) / MAX_ROW) * 94
    setPan(clampPan({
      x: (50 - x) / 100 * stage.clientWidth * zoom,
      y: (50 - (-100 + y * 3)) / 100 * stage.clientHeight * zoom,
    }))
  }, [currentNodeId, snap.map, activeBattleKey, peekMap, shownBattleKey, clampPan, zoom])

  return {
    actBanner, stageRef, pan, setPan, zoom, setZoomClamped, clampPan, dragging, penOn, setPenOn,
    onStagePointerDown, onStagePointerMove, onStagePointerUp, roomHub, roomRun, viewedMemberId,
    strokes, penMemberId, undoStroke, clearStrokes,
  }
}

type MapBoardProps = {
  snap: RunSnapshotDto
  rawSnap?: RunSnapshotDto
  viewport: ReturnType<typeof useMapViewport>
  isSelectable: (node: MapNodeDto) => boolean
  isCurrentReopenable?: (node: MapNodeDto) => boolean
  isActStartEntry: (node: MapNodeDto) => boolean
  handleClick: (node: MapNodeDto) => void
  reopenReward?: boolean
  warnBeforeMove?: boolean
  busyLabel?: string | null
  travel?: { fromId: number; toId: number } | null
}

const legendKinds = Object.keys(legend) as TileKind[]

function LegendRow({ kind }: { kind: TileKind }) {
  const tip = useTooltipTarget(legend[kind])
  return (
    <button type="button" className="map-screen__key-row" {...tip}>
      <img src={TILE_IMG_SRC[kind]} alt="" draggable={false} />
      {legend[kind].name}
    </button>
  )
}

/** 地図の表示と入力だけを共用し、移動・投票・保存は呼び出し元に任せる。 */
export function MapBoard({
  snap, rawSnap = snap, viewport, isSelectable, isCurrentReopenable, isActStartEntry,
  handleClick, reopenReward: rewardDismissed, warnBeforeMove, busyLabel, travel,
}: MapBoardProps) {
  const {
    actBanner, stageRef, pan, setPan, zoom, setZoomClamped, clampPan, dragging, penOn, setPenOn,
    onStagePointerDown, onStagePointerMove, onStagePointerUp, roomHub, roomRun, viewedMemberId,
    strokes, penMemberId, undoStroke, clearStrokes,
  } = viewport
  const currentNode = snap.map.nodes.find((n) => n.id === snap.run.currentNodeId)!
  const visited = new Set(snap.run.visitedNodeIds)
  const characterOfSeat = (memberId: string) => findMember(rawSnap.run, memberId)?.characterId
  const hasMyStroke = strokes.some(
    stroke => stroke.memberId === penMemberId && stroke.act === rawSnap.run.currentAct)
  const nameOfSeat = (memberId: string) => seatName(rawSnap.run, memberId)
  const colorOfSeat = (memberId: string) => seatColor(rawSnap.run, memberId)
  const nodeVotes = roomRun ? destinationVotesByNode(rawSnap.run) : null
  const resolved = snap.run.unknownResolutions
  const maxCol = Math.max(1, ...snap.map.nodes.map((n) => n.column))

  // Node coordinates in viewBox units (0-100) for SVG edge rendering.
  function posViewBox(n: MapNodeDto): { x: number; y: number } {
    const colSpan = Math.max(1, maxCol)
    return {
      x: 14 + (n.column / colSpan) * 72,
      y: 4 + ((MAX_ROW - n.row) / MAX_ROW) * 94,
    }
  }

  return (
    <>
      <div className="map-screen__pattern" aria-hidden="true" />
      <div className="map-screen__bg" aria-hidden="true" />
      {/* 背景の控えめな演出（揺れる草木・蛍・灯りのゆらぎなど）。背景と同じ範囲に重ねる（地図の拡大・移動には付いていかない）。 */}
      <AmbientScene className="map-screen__ambient" scene={`map_act${snap.run.currentAct}`} />

      <div
        className="map-screen__stage"
        ref={stageRef}
        onContextMenu={event => event.preventDefault()}
        onPointerDownCapture={roomRun ? (event) => {
          // 押した位置を、ほかの人へ流す（地図の中の位置。相手の拡大・移動が違っても同じ場所に出る）。
          // 線を引く時（右ボタン・ペン）と、道具のボタンを押した時は流さない。
          if (event.button !== 0 || penOn
            || (event.target as HTMLElement).closest(MAP_TOOLS)) return
          const inner = event.currentTarget.querySelector('.map-screen__inner')
          // 地図の層の外（下の余白など）を押しても出す。
          const point = inner ? strokeFraction(inner.getBoundingClientRect(), event.clientX, event.clientY) : null
          if (point) roomHub.sendPin('map', point.x, point.y, viewedMemberId)
        } : undefined}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        onLostPointerCapture={onStagePointerUp}
        style={{ cursor: penOn ? 'crosshair' : dragging ? 'grabbing' : 'grab', touchAction: penOn ? 'none' : undefined }}
      >
        <div className="map-screen__draw-tools" role="group" aria-label="線を引く道具">
          <button
            type="button"
            className={penOn ? 'is-on' : undefined}
            aria-label="ペン"
            aria-pressed={penOn}
            title="ペン（入れている間は、左ボタン・指でなぞって線を引く。右ボタンを押したまま動かせば、いつでも引ける）"
            style={{ color: colorOfSeat(penMemberId) }}
            onClick={() => setPenOn(on => !on)}
          >
            ✎ ペン
          </button>
          <button
            type="button"
            aria-label="線をひとつ戻す"
            title="自分が最後に引いた線を消す"
            disabled={!hasMyStroke}
            onClick={undoStroke}
          >
            戻す
          </button>
          <button
            type="button"
            aria-label="自分の線を全て削除"
            title="自分の線を全て消す"
            disabled={!hasMyStroke}
            onClick={clearStrokes}
          >
            全消
          </button>
        </div>
        <div className="map-screen__controls" aria-label="マップ表示操作">
          <button type="button" onClick={() => setZoomClamped(zoom + 0.2)} aria-label="拡大">＋</button>
          <output aria-label="ズーム率">{Math.round(zoom * 100)}%</output>
          <button type="button" onClick={() => setZoomClamped(zoom - 0.2)} aria-label="縮小">－</button>
          <button
            type="button"
            onClick={() => {
              const stage = stageRef.current
              if (!stage) return
              const p = posViewBox(currentNode)
              setPan(clampPan({
                x: (50 - p.x) / 100 * stage.clientWidth * zoom,
                y: (50 - (-100 + p.y * 3)) / 100 * stage.clientHeight * zoom,
              }))
            }}
            aria-label="現在地を中央に戻す"
          >
            ◎
          </button>
        </div>
        <div className="map-screen__act-badge" aria-hidden="true">
          <span className="k">ACT</span>
          <span className="v">{snap.run.currentAct}</span>
          <span className="sep">·</span>
          <span className="k">FLOOR</span>
          <span className="v">{currentNode.row} / {MAX_ROW}</span>
        </div>

        <div
          className="map-screen__inner"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          <svg
            className="map-screen__svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {snap.map.nodes.map((n) =>
              n.outgoingNodeIds.map((toId) => {
                const to = snap.map.nodes.find((x) => x.id === toId)
                if (!to) return null
                const a = posViewBox(n)
                const b = posViewBox(to)
                const visitedEdge = visited.has(n.id) && visited.has(toId)
                // Hide "next" highlighting on outgoing edges from a Start
                // tile that hasn't been entered yet — the player must step
                // on Start first; only then do the next-tile previews appear.
                const startEntryActive = currentNode.kind === 'Start' && !visited.has(currentNode.id)
                const nextEdge = !startEntryActive
                  && n.id === snap.run.currentNodeId
                  && isSelectable(to)
                // Why: 過去の道は青、次に行ける道は黄色、それ以外は白。
                // 全ての道を黒で縁取り (ユーザ要望)。
                const stroke = visitedEdge
                  ? '#3ec6ff'
                  : nextEdge
                    ? '#f1c95b'
                    : '#ffffff'
                // Why: 旧太さ (viewBox 単位 0.45) は斜道で十分太かったが、
                // vector-effect="non-scaling-stroke" 化で px 換算したら
                // 細すぎたため、斜道相当の見た目に合わせて太く。
                // outer (黒縁) は inner (色) より太く描画して縁取り効果を出す。
                const edgeState = visitedEdge ? 'is-traced' : nextEdge ? 'is-next' : 'is-far'
                return (
                  <g key={`${n.id}-${toId}`}>
                    <line
                      x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      stroke="#000000"
                      strokeOpacity={0.85}
                      strokeWidth={9}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      className={`map-screen__edge ${edgeState}`}
                      x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      stroke={stroke}
                      strokeOpacity={1}
                      strokeWidth={6}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                )
              }),
            )}
            {travel && (() => {
              const from = snap.map.nodes.find(node => node.id === travel.fromId)
              const to = snap.map.nodes.find(node => node.id === travel.toId)
              if (!from || !to) return null
              const a = posViewBox(from)
              const b = posViewBox(to)
              return (
                <circle className="map-screen__travel-dot" r="1.15" cx={a.x} cy={a.y}>
                  <animate
                    attributeName="cx"
                    from={a.x}
                    to={b.x}
                    dur="500ms"
                    fill="freeze"
                  />
                  <animate
                    attributeName="cy"
                    from={a.y}
                    to={b.y}
                    dur="500ms"
                    fill="freeze"
                  />
                </circle>
              )
            })()}
          </svg>

          {snap.map.nodes.map((n) => {
            const { x, y } = posViewBox(n)
            const isCurrent = n.id === snap.run.currentNodeId
            const isVisited = visited.has(n.id)
            const selectable = isSelectable(n)
            const reopen = isCurrentReopenable?.(n) ?? false
            const startEntry = isActStartEntry(n)
            const clickable = selectable || reopen || startEntry
            // 訪れたマス、またはイベントで「？」マスの中身が見えている時は中身を出す。
            const resolvedKind: TileKind | null = isVisited || snap.run.unknownRoomsRevealed
              ? (resolved[n.id] ?? null)
              : null

            const stateClass = isCurrent
              ? 'is-current'
              : isVisited
                ? 'is-past'
                : selectable
                  ? 'is-next'
                  : 'is-far'

            // Why: 通り過ぎたマス / 現在階層と同列または下にあって選択不可な
            // マスは暗色化して誤クリックを防ぐ (ユーザ要望)。現在マス + 次に
            // 行けるマス + 上 (= 未到達 row > current.row) の未選択マスは
            // 暗くしない。
            const isDim =
              !isCurrent && !selectable && !reopen && !startEntry &&
              (isVisited || n.row <= currentNode.row)

            const classes = [
              'map-screen__node',
              stateClass,
              kindClassFor(n.kind, resolvedKind),
              reopen ? 'is-reopen' : '',
              startEntry ? 'is-pulse' : '',
              isDim ? 'is-dim' : '',
            ].filter(Boolean).join(' ')

            const reopenReward = reopen && rewardDismissed
            const label = reopenReward ? '報酬を開く'
              : (isCurrent || selectable) ? nodeLabelFor(n.kind, resolvedKind) : null
            const voters = nodeVotes?.get(n.id) ?? []

            return (
              <button
                key={n.id}
                type="button"
                data-testid={`map-node-${n.id}`}
                data-current={isCurrent ? 'true' : 'false'}
                data-selectable={selectable ? 'true' : 'false'}
                data-visited={isVisited ? 'true' : 'false'}
                data-reopen-reward={reopen ? 'true' : 'false'}
                data-start-entry={startEntry ? 'true' : 'false'}
                aria-current={isCurrent ? 'location' : undefined}
                onClick={() => handleClick(n)}
                disabled={!clickable || penOn}
                className={classes}
                style={{ left: `${x}%`, top: `${y}%`, pointerEvents: penOn ? 'none' : undefined, cursor: dragging ? 'inherit' : clickable ? 'pointer' : 'default' }}
                aria-label={reopenReward ? '現在地の報酬を開く' : `マス ${n.id} (${nodeTooltipFor(n.kind, resolvedKind)})`}
                aria-describedby={selectable && warnBeforeMove ? 'map-reward-warning' : undefined}
                title={penOn ? undefined : reopenReward ? '現在地の報酬を開く' : nodeTooltipFor(n.kind, resolvedKind)}
              >
                {isCurrent && (
                  <span
                    className="map-screen__current-marker"
                    data-testid="map-current-marker"
                    aria-hidden="true"
                  >
                    現在地
                  </span>
                )}
                <span aria-hidden="true">{iconFor(n.kind, resolvedKind)}</span>
                {label && <span className="map-screen__node-label">{label}</span>}
                {voters.length > 0 && (
                  <span className="map-screen__votes" aria-label={`票: ${voters.map(nameOfSeat).join('・')}`}>
                    {voters.map(memberId => (
                      <span
                        key={memberId}
                        className="map-screen__vote"
                        style={{ borderColor: colorOfSeat(memberId) }}
                        aria-hidden="true"
                      >
                        <SeatFace characterId={characterOfSeat(memberId)} />
                      </span>
                    ))}
                  </span>
                )}
              </button>
            )
          })}
          <MapDrawings strokes={strokes} act={rawSnap.run.currentAct} colorOf={colorOfSeat} zoom={zoom} />
          {roomRun && (
            <TapPins
              screen="map"
              frameScale={zoom}
              obstacleSelector=".map-screen__node"
              layoutKey={`${rawSnap.run.currentAct}:${snap.map.nodes.length}`}
              pins={roomHub.pins}
              nameOf={nameOfSeat}
              colorOf={colorOfSeat}
              characterOf={characterOfSeat}
            />
          )}
        </div>

        <div className="map-screen__key" role="group" aria-label="マップ凡例">
          <div className="map-screen__key-title">マップ凡例</div>
          {legendKinds.map(kind => <LegendRow key={kind} kind={kind} />)}
        </div>
        {busyLabel && (
          <div className="map-screen__travel-status" role="status" aria-live="polite">
            <span aria-hidden="true">◆</span> {busyLabel}
          </div>
        )}
      </div>
      {actBanner !== null && (
        <div className="map-screen__act-banner" role="status" aria-live="polite">
          <span className="map-screen__act-banner-text">ACT {actBanner} START</span>
        </div>
      )}
    </>
  )
}
