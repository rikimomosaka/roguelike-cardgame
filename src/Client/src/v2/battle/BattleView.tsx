// src/Client/src/v2/battle/BattleView.tsx
// 戦闘の画面。進行役（director）が決めた「今見せる状態」を、世界の景色（WorldCanvas）の手前に並べる。
import { showAuto } from '../../publicPlay'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { refreshCardCatalogIfMissing } from '../../api/catalog'
import type { ActorSide, BattleStateDto, CombatActorDto, PackItem, RunResultDto, RunSnapshotDto, TileKind } from '../../api/types'
import { BackpackWindow } from '../../components/Backpack'
import { CardArtHeroProvider, CardArtOwnerProvider } from '../../components/CardArtOwner'
import { needsSorting } from '../../components/packLayout'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { usePresentationSettings } from '../../presentation'
import { cardArtOwnerOf, toCharacterDemo } from '../../screens/battleScreen/dtoAdapter'
import { findParticipantForActor, findPrimaryParticipant } from '../../screens/battleScreen/participantPresentation'
import { isCpuOnlyBattle, unreadyControllable } from '../../screens/battleScreen/partyControl'
import { findCaster, isHeroActor } from '../../screens/battleScreen/skillCaster'
import { SHOW_SKIP_BUTTON } from '../../screens/battleScreen/skipButton'
import { USUAL, moodNow, setMood } from '../audio/mood'
import { FxCanvas } from '../fx/FxCanvas'
import type { PixelFx } from '../fx/pixelFx'
import { themeOf } from '../ui/heroThemes'
import { useKitOver } from '../ui/useKit'
import { Toast } from '../ui/kv'
import { useLessonArt } from '../ui/lessonArt'
import { useKvSound } from '../ui/kvHooks'
import { PartyStrip, PartyWait } from '../ui/PartyStrip'
import { wakeRelic } from '../ui/relicWake'
import { preloadCloseups } from '../ui/standing'
import { PALM_BOARD, useStageSize } from '../ui/useStageSize'
import { windowOpen as somethingOpen } from '../ui/windowHost'
import { ground, standOnGround } from '../world/drift'
import { LIGHTS, world } from '../world/world'
import { ActionLog } from './ActionLog'
import { Actor } from './Actor'
import type { Face } from './ActorFace'
import { fieldView, markedIds } from './battleField'
import { comboView, hasPlayableCard, heroOf, skillViews, ultimateNews, type BattleTurn, type SkillId } from './battleModel'
import { checkBoardOf } from './checkBoard'
import { chargeTags, strikeWarning } from './charge'
import type { Cause, Topic } from './chronicle'
import { ComboBadge } from './Combo'
import { cloneSpot } from './clone'
import { breakCombo, burstCombo, comboSpot } from './comboLook'
import { coverBadges, coverLinks, type CoverLink } from './cover'
import { Pile, PowerConsole, TurnControls } from './Controls'
import { TacticalCutin, UltimateCutin } from './Cutins'
import { BattleDirector, handInView, ULTIMATE_RELEASE_AT, type DirectorDeps, type LiveFloat, type StageFx } from './director'
import { EchoClone } from './EchoClone'
import { FieldCard, FieldWeather } from './FieldWeather'
import { Flights } from './Flights'
import { FloatMark } from './FloatMark'
import type { Lane } from './floats'
import { CheckBoard } from './FoeSkillBoard'
import type { BattleGuide, GuideAction } from './guide'
import { Hand, type HandGuest } from './Hand'
import { hudSpot } from './hudSpots'
import { KeepStacks } from './KeepStacks'
import { keepAt, savedKeeps, savedRecord } from './keeps'
import { BannerLayer, ChoiceLayer, LegendCutin, PileViewer, type PileTab } from './layers'
import { fieldLayout, metricsOf, victorySpot, type Point, type Pose } from './layout'
import { PackShelf } from './PackShelf'
import { foeOutlooksOf, outlookOf } from './outlook'
import { packRow, type PackDrop } from './packRow'
import { actorAt, bodyOf, checkCeiling, comboRoom, numberY, oddLineup, placeActors, type ActorView, type Place } from './places'
import { findActor } from './playback'
import { Projector } from './projector'
import { RecordWindow } from './RecordWindow'
import { Searchlights } from './Searchlights'
import { battleSeats, characterOf, heroNameOf, waitingFor, type BattleCompany } from './seats'
import { createStageFx } from './stageEffects'
import { StatusList } from './StatusList'
import { deskLookOf, usesGauge, WATCH_LOCK, watchableOf, watchedSkills } from './takeover'
import { TakeoverBar } from './TakeoverBar'
import { useTakeover } from './useTakeover'
import '../styles/battle.css'
import '../styles/check.css'
import '../styles/field.css'

type Props = {
  accountId: string
  snapshot: RunSnapshotDto
  kind: TileKind
  /** 戦場が見せられる状態になった（場面転換のブロックを引いてよい）。 */
  onReady: () => void
  onHp: (hp: { current: number; max: number } | null) => void
  onResolved: (value: RunSnapshotDto | RunResultDto) => void
  /** 練習の案内役（チュートリアル）。付いている間は、操作の前に必ず聞く。結果は受け取らない（onResolved は呼ばない）。 */
  guide?: BattleGuide
  /** 何人かで戦う時の、旅の画面とのつなぎ。 */
  company?: BattleCompany
  /** 今見せているターン（上の帯の真ん中の「TURN N」。旅の帯が出す）。戦闘を離れたら null。 */
  onTurn?: (turn: BattleTurn | null) => void
}

const NO_USES: Record<string, number> = {}
const NO_FLOATS: readonly LiveFloat[] = []
const NO_LINKS: readonly CoverLink[] = []
/** HP がこの割合を下回ると、曲に鼓動が入って、速くなる。 */
const DANGER = 0.3
/** 手が止まってから、曲が静まるまで（続けてカードを使っている間は、鳴り続ける）。 */
const SETTLE_MS = 1200
/** コンボの数字の下端から、真ん中まで。 */
const COMBO_MIDDLE = 48
const SORT_FIRST = '外の品を片付けてください'
/** 足元から体力の棒の下までと、記録の窓までの間。 */
const LIFE_END = 34
const RECORD_GAP = 6
/** ほかの人が使った札を出す高さ: 頭の上へこれだけ。ただし、上に並ぶ隊の札には掛けない。 */
const ASIDE_RISE = 104
const ASIDE_TOP = 176

/** つかんでいる札・品が、狙える側と、今その上にいる相手。 */
type Aim = { side: ActorSide | 'both'; hot: string | null }

/** 景色が揺れると、地面に立っている人も同じだけ揺れる（world/drift.ts）。設定で止めている時は、どちらも揺れない。 */
const shake = (px: number) => world.shake(px, 90 + px * 22)
/** 画面に固定した物の位置を、地面に描く光の座標に直す。 */
const onGround = (at: Point | null) => at && ground.under(at)

/** 参加者（味方・敵）から分かる、ターンごとの資源。 */
function resourcesOf(state: BattleStateDto, actor: CombatActorDto) {
  const owner = findParticipantForActor(state, actor.instanceId)
  if (owner) return { handCount: owner.hand.length, energy: owner.energy, energyPerTurn: owner.energyPerTurn, drawPerTurn: owner.drawPerTurn }
  const enemy = state.enemyParticipants?.find(participant => participant.actorInstanceId === actor.instanceId)
  return enemy && { handCount: enemy.handCount, energy: enemy.energy, energyPerTurn: enemy.energyPerTurn, drawPerTurn: enemy.drawPerTurn }
}

export function BattleView({ accountId, snapshot, kind, onReady, onHp, onResolved, guide, company, onTurn }: Props) {
  const stage = useStageSize()
  const sound = useKvSound()
  const { effectiveMotionLevel: motion, flashesEnabled } = usePresentationSettings()
  const { catalog: cards, names } = useCardCatalog()
  const { catalog: potions } = usePotionCatalog()
  const { catalog: enemies } = useEnemyCatalog()
  const { catalog: units } = useUnitCatalog()
  const { catalog: characters, names: characterNames } = useCharacterCatalog()
  // 演出の canvas は 3 枚: 体の後ろ・体の手前（体力や予告より奥）・操作の道具より手前。
  const behind = useRef<PixelFx | null>(null)
  const near = useRef<PixelFx | null>(null)
  const fx = useRef<PixelFx | null>(null)
  const placed = useRef<ReadonlyMap<string, Place>>(new Map())
  const effects = useRef<StageFx | null>(null)

  const cardInfo = useCallback((id: string) => {
    const entry = cards?.[id]
    return entry && { type: entry.cardType.toLowerCase(), legendary: entry.rarity === 4 }
  }, [cards])
  const skillName = useCallback((definitionId: string, skill: SkillId) => units?.[definitionId]?.skills?.find(entry => entry.id === skill)?.name, [units])
  const onSettled = guide?.onSettled
  const room = company?.room ?? null
  const tie = useMemo(() => room && { me: room.me, nameOf: room.nameOf }, [room])
  /** 人の呼び方を決める材料（行動の記録）。 */
  const who = useMemo(() => ({ accountId, characters: characterNames, room }), [accountId, characterNames, room])
  const onControl = company?.onControl
  const onGone = room?.onGone
  const [director] = useState(() => new BattleDirector({
    accountId, sound, motion, cardInfo, skillName, fx: null, room: tie, first: company?.first, onControl, onHp, onReady, onResolved, onGone, onSettled,
  }))
  const snap = useSyncExternalStore(director.subscribe, director.getSnapshot)
  const { state, playing } = snap
  // 行動の記録を見せ直している間は、戦場にはそちらを映す（手元の札や操作は、今の戦いのまま）。
  const [projector] = useState(() => new Projector({ accountId, sound, motion, cardInfo, skillName }))
  const film = useSyncExternalStore(projector.subscribe, projector.getSnapshot)
  const shown = film.state ? film : snap
  const scene = shown.state
  useEffect(() => projector.mount(), [projector])
  const participant = state ? findPrimaryParticipant(state) : null
  const characterId = participant?.characterId ?? snapshot.run.characterId
  const theme = themeOf(characterId)
  // 戦技と奥義の名乗りに出る大写しの絵は、戦いの始めに、味方の主人公の全員分を読んでおく。
  const cast = scene?.allies.filter(actor => actor.definitionId === 'hero').map(actor => characterOf(scene, actor.instanceId) ?? characterId).join('|') ?? ''
  const lessonArt = useLessonArt()
  useEffect(() => preloadCloseups(cast.split('|'), lessonArt), [cast, lessonArt])
  useEffect(() => {
    director.configure({ accountId, sound, motion, cardInfo, skillName, room: tie, onControl, onHp, onReady, onResolved, onGone, onSettled })
    projector.configure({ accountId, sound, motion, cardInfo, skillName })
  }, [accountId, cardInfo, director, motion, onControl, onGone, onHp, onReady, onResolved, onSettled, projector, skillName, sound, tie])
  // ルーム: ほかの人が何かした時・つなぎ直した時・ほかの人が結果を受け取った時に、サーバーの状態へ合わせる。
  const subscribe = room?.subscribe
  useEffect(() => subscribe?.(director.signal), [director, subscribe])
  const linked = room?.linked ?? true
  const over = room?.over ?? false
  const tied = useRef({ linked, over })
  useEffect(() => {
    const before = tied.current
    tied.current = { linked, over }
    if ((linked && !before.linked) || (over && !before.over)) director.signal()
  }, [director, linked, over])
  useEffect(() => {
    /** 戦場に映している状態。 */
    const now = () => projector.getSnapshot().state ?? director.getSnapshot().state
    effects.current = createStageFx({
      layers: () => behind.current && near.current && fx.current ? { behind: behind.current, near: near.current, front: fx.current } : null,
      placeOf: id => placed.current.get(id), motion, shake,
      theme: (id) => {
        const state = now()
        const owner = id !== undefined && state ? characterOf(state, id) : null
        return owner === null ? theme : themeOf(owner)
      },
      mine: (id) => {
        const state = now()
        return !state || heroOf(state)?.instanceId === id
      },
      wake: id => onGround(wakeRelic(id, motion, flashesEnabled)),
      hud: (part) => {
        const spot = hudSpot(part, motion, flashesEnabled)
        if (!spot) return null
        const { x: left, y: top } = ground.under({ x: spot.left, y: spot.top })
        return { ...spot, left, top }
      },
    })
    const field: Pick<DirectorDeps, 'fx' | 'whereIs' | 'overHead'> = {
      fx: effects.current,
      whereIs: (id, step) => {
        const place = placed.current.get(id)
        const state = now()
        // 残光の札は、主人公の横に残してある印の所から出る。
        const kept = step && state && heroOf(state)?.instanceId === id ? savedRecord(state)?.cards.length ?? 0 : 0
        return !place ? null : step && kept > 0 ? keepAt(place, (step.at - 1) % kept, kept) : bodyOf(place)
      },
      overHead: (id) => {
        const place = placed.current.get(id)
        return place ? { x: place.headX, y: Math.max(ASIDE_TOP, place.headY - ASIDE_RISE) } : null
      },
    }
    director.configure(field)
    projector.configure(field)
  }, [director, flashesEnabled, motion, projector, theme])
  useEffect(() => {
    director.attach()
    return () => director.detach()
  }, [director])

  const [aim, setAim] = useState<Aim | null>(null)
  const [guest, setGuest] = useState<HandGuest | null>(null)
  /** 対象を選んでいるポーション。 */
  const [vial, setVial] = useState<PackItem | null>(null)
  const [pack, setPack] = useState<{ initialId?: number } | null>(null)
  const [pile, setPile] = useState<PileTab | null>(null)
  /** 前のターンの記録で、見ている話（null = 開いていない）。 */
  const [topic, setTopic] = useState<Topic | null>(null)
  /** 行動の記録で、見ている人（null = 開いていない）。 */
  const [doer, setDoer] = useState<string | null>(null)
  /** 状態の一覧（「etc…」を押した人。null = 開いていない）。 */
  const [listed, setListed] = useState<string | null>(null)
  const openStatuses = useCallback((id: string) => setListed(id), [])
  const closeStatuses = useCallback(() => setListed(null), [])

  // 勝った時: 金の光が弾けて、しばらく瞬く。
  const won = snap.banner?.kind === 'victory' ? snap.banner.key : null
  useEffect(() => {
    if (won === null || motion !== 'full') return
    const at = victorySpot(stage)
    world.flash(at, LIGHTS.gold, { power: 2.4, life: 1900, r: 420 })
    fx.current?.bloom(at, { tone: 'gold', radius: 260, life: 520, delay: 80 })
    fx.current?.sparks(at, { tone: 'gold', count: 44, speed: 520, gravity: 260, size: 3, life: 1100, delay: 90 })
    for (let i = 0; i < 6; i++) fx.current?.marks(at, { mark: 'twinkle', tone: 'gold', count: 7, spreadX: 330, spreadY: 130, travel: -24, life: 620, delay: 200 + i * 230, scale: 2 })
  }, [motion, stage, won])

  const seat = participant?.participantId ?? null
  const hero = state ? heroOf(state) : null
  /** 倒れている（何人かで戦っていて、仲間がまだ戦っている）。 */
  const fallen = !!hero && hero.currentHp <= 0
  const ready = participant?.isReady === true
  const cpu = participant?.controllerKind === 'Cpu'
  const showing = playing === 'turn' || playing === 'auto' || playing === 'start'
  const choosing = !!state?.pendingCardPlay
  // 状態の一覧は、ターンの解決が始まったら閉じる（解決は、戦場で見せる）。
  if (listed !== null && showing) setListed(null)
  const myTurn = !!state && state.phase === 'PlayerInput' && state.outcome === 'Pending' && !showing
  const open = myTurn && !ready && !cpu && !choosing && !fallen
  // かばう（ガーディアンのクラス特性）: かばう相手は、ガーディアンを動かす人が選択状態にしている味方（専用のボタンは無い。決まりは cover.ts）。
  // 見せている状態（ターンの解決を流している間・行動の記録を見せ直している間は、その時の状態）から読むので、どの人の画面にも同じ印が出る。
  const covers = useMemo(() => scene ? coverLinks(scene, characters) : NO_LINKS, [characters, scene])
  // 行動確認: 操作していない人の画面を、戦場ごと、その人の目線で見る（useTakeover.ts）。見ている間、手元の道具（手札・エナジー・ゲージ・山・バックパック）に映すのは、その人の物。
  const take = useTakeover(accountId, director, projector, seat)
  const { watch, close: closeTake } = take
  const taking = watch !== null
  const board = taking && film.state ? film.state : state
  const desk = taking && film.state ? film : snap
  // 記録は、自分の番で、ほかの事をしていない時だけ見られる（始まったら閉じる）。
  const calm = myTurn && !choosing && !guide && snap.trouble === null
  const loggable = calm && !vial && !aim && !taking
  const traceable = loggable && snap.record !== 'first'
  if (topic && !traceable) setTopic(null)
  if (doer !== null && !loggable) setDoer(null)
  // 行動確認も、自分の番の間だけ。ターンの解決が始まったら（ルームでは、ほかの人の READY でも始まる）、解除して、解決は元の画面で見せる。
  const leaving = taking && (!calm || snap.called || watch.turn !== state?.turn)
  useEffect(() => { if (leaving) closeTake() }, [closeTake, leaving])
  // その人の山を開いていたら、一緒に閉じる（自分の画面に残さない）。
  if (leaving && pile) setPile(null)
  // 行動の記録・行動確認を見ている間は、ほかの人の行動を流さずに待つ。
  const watching = doer !== null
  const away = watching || taking
  useEffect(() => {
    if (!away) return
    director.lookAway()
    return director.lookBack
  }, [away, director])
  // 上の帯の真ん中の「TURN N」（旅の帯が出す）。行動の記録を見せ直している間は、そのターン。行動確認の間は、旅の帯の代わりに出る帯（TakeoverBar）が出す。
  const turnShown = scene?.turn ?? null
  const turnFilm = film.state !== null && !taking
  useEffect(() => { onTurn?.(turnShown === null ? null : { turn: turnShown, film: turnFilm }) }, [onTurn, turnFilm, turnShown])
  useEffect(() => () => onTurn?.(null), [onTurn])

  // 曲の様子: 自分の番で手が止まると静まり、カードを使うと全部が鳴る。
  const danger = !!hero && hero.currentHp > 0 && hero.currentHp / hero.maxHp <= DANGER
  const acting = !myTurn || ready || cpu || fallen || snap.busy || playing !== null
  useEffect(() => {
    setMood({ acting: acting || moodNow().acting, danger })
    if (acting) return
    const settle = setTimeout(() => setMood({ acting: false, danger }), SETTLE_MS)
    return () => clearTimeout(settle)
  }, [acting, danger])
  useEffect(() => () => setMood(USUAL), [])

  useEffect(() => {
    if (!board) return
    refreshCardCatalogIfMissing(cards, [...board.hand, ...board.drawPile, ...board.discardPile, ...board.exhaustPile].map(card => card.cardDefinitionId))
  }, [board, cards])

  // ------------------------------------------------------------ キャラ

  const views = useMemo<ActorView[]>(() => {
    if (!scene) return []
    const names = { accountId, characters: characterNames, room }
    // 標的の予告（「標的→名前」）の相手名。主人公は席の名前、ほかはカタログの名前。
    const nameOf = (id: string): string | undefined => {
      const actor = [...scene.allies, ...scene.enemies].find(one => one.instanceId === id)
      if (!actor) return undefined
      return actor.definitionId === 'hero' ? heroNameOf(scene, id, names)
        : enemies?.[actor.definitionId]?.name ?? units?.[actor.definitionId]?.name ?? actor.definitionId
    }
    const view = (actor: CombatActorDto, side: 'Ally' | 'Enemy'): ActorView => ({
      id: actor.instanceId, side, slot: actor.slotIndex, dead: actor.currentHp <= 0, hero: side === 'Ally' && actor.definitionId === 'hero',
      demo: toCharacterDemo(actor, { enemies, units, characters }, heroNameOf(scene, actor.instanceId, names), characterOf(scene, actor.instanceId) ?? characterId, resourcesOf(scene, actor), nameOf),
    })
    // 奥の人から描く: 呼んだ仲間、外側の主人公、敵に近い主人公の順。
    const depth = (actor: ActorView) => (actor.hero ? 100 : 0) - actor.slot
    return [...scene.allies.map(actor => view(actor, 'Ally')).sort((a, b) => depth(a) - depth(b)), ...scene.enemies.map(actor => view(actor, 'Enemy'))]
  }, [accountId, characterId, characterNames, characters, enemies, room, scene, units])
  const seats = useMemo(() => {
    if (!board) return []
    const list = battleSeats(board, { accountId, characters: characterNames, room, controlled: watch?.participantId ?? seat, locked: !myTurn || choosing })
    return taking ? list.map(chip => ({ ...chip, disabled: true })) : list
  }, [accountId, board, characterNames, choosing, myTurn, room, seat, taking, watch?.participantId])
  const places = useMemo(() => placeActors(views, stage), [stage, views])
  const badges = useMemo(() => coverBadges(covers, views, characters), [characters, covers, views])
  // 判断支援（案 7）: 操作している主人公が受けるアタックの見立てと、敵の印（予約したアタックで減る HP・予告の増減）。見せている状態に付いている、サーバーの見立てを読むだけ（outlook.ts）。
  const outlook = useMemo(() => scene ? outlookOf(scene) : null, [scene])
  // 予約したアタックで減る HP は、予約している間だけ出す（ターンの解決を流している間・前の行動の記録を見ている間は、もう減り始めているので出さない）。
  const reserving = !film.state && playing !== 'turn'
  const foeMarks = useMemo(() => scene ? foeOutlooksOf(scene, reserving) : null, [reserving, scene])
  // 帯電の札と、落雷の見込み（charge.ts）。場（雷雨・サーチライト）は battleField.ts。どれも、見せている状態から読む。無いサーバーでは、何も出さない。
  const charges = useMemo(() => scene ? chargeTags(scene, reserving) : null, [reserving, scene])
  const field = useMemo(() => fieldView(scene?.fieldId, scene?.fieldDescription), [scene?.fieldId, scene?.fieldDescription])
  // 標的の付いた人は、場・ターンに関わらず照らす（Searchlights.tsx）。光のドットが集まって現れる間は、まだ照らさない。
  const marked = useMemo(() => scene ? markedIds(scene) : [], [scene])
  const lit = useMemo(() => new Set(marked.filter(id => shown.cues[id]?.hit?.kind !== 'arrive')), [marked, shown.cues])
  // 行動確認で見ている人（戦場に映している状態の中の、その人）と、その人が主人公なら、そのキャラ。
  const watchedActor = watch && scene ? findActor(scene, watch.actorId) : undefined
  const watchedHero = watch && board ? characterOf(board, watch.actorId) : null
  // 手元の道具の姿（エナジーの器・戦技と奥義の札・ゲージ・山・窓の枠と色）は、見ている人の物にする: 主人公はそのキャラの物、敵と味方にした敵は敵向けの物、
  // 呼んだ仲間は、だれの物でもない元の物（takeover.ts の deskLookOf）。見ている間だけ、画面全体に着せ替える（解除で、自分の主人公の物へ戻る）。
  const watchedSide = watch?.side
  const watchedDefinition = watchedActor?.definitionId ?? ''
  const deskLook = useMemo(
    () => watchedSide ? deskLookOf({ side: watchedSide, definitionId: watchedDefinition }, watchedHero, units) : null,
    [units, watchedDefinition, watchedHero, watchedSide])
  const deskTheme = deskLook?.theme ?? theme
  useKitOver(deskLook?.theme ?? null)

  // コンボがつながるたびに光が弾け、3 つ以上から切れると、数字が砕ける。動かす人を替えて数が変わった時は、何もしない。
  // 行動確認の間は、見ている人のコンボ。流している間だけ弾ける（止めて前後へ移った時は、何もしない）。
  const comboSpace = useMemo(() => comboRoom(views, places, stage), [places, stage, views])
  const comboSeat = watch ? watch.participantId : seat
  const comboCount = board?.comboCount ?? null
  const comboStill = watch !== null && !watch.running
  const comboBefore = useRef({ seat: comboSeat, count: comboCount })
  useEffect(() => {
    const { seat: sat, count: before } = comboBefore.current
    comboBefore.current = { seat: comboSeat, count: comboCount }
    const engine = fx.current
    if (sat !== comboSeat || comboStill || before === null || comboCount === null || before === comboCount || !engine || motion !== 'full') return
    const { combo, tag } = metricsOf(stage)
    const at = (count: number) => ground.under({ x: comboSpot(count, comboSpace, stage).x, y: stage.height - combo - COMBO_MIDDLE * tag })
    if (comboCount > before) burstCombo({ fx: engine, at: at(comboCount), mark: deskTheme.mark, star: deskTheme.star, shake }, comboCount, before)
    else if (before >= 3) breakCombo({ fx: engine, at: at(before) }, before)
  }, [comboCount, comboSeat, comboSpace, comboStill, deskTheme, motion, stage])

  // 決まりと違う並びが届いた時は、そのまま遊べるように出したうえで、調べられるように書き残す。
  const odd = useMemo(() => oddLineup(views), [views])
  useEffect(() => { if (odd) console.warn(`味方の並びが決まりと違います: ${odd}`) }, [odd])
  useEffect(() => { placed.current = places }, [places])

  /** 頭の上の字は Actor が、体の上の数と増えた予約は、光より手前の層が出す。 */
  const floatsOf = useMemo(() => {
    const groups = new Map<string, LiveFloat[]>()
    const add = (key: string, item: LiveFloat) => { groups.set(key, [...groups.get(key) ?? [], item]) }
    for (const item of shown.floats) add(`${item.actorId}:${item.lane === 'head' ? 'head' : 'body'}`, item)
    return (id: string, lane: Exclude<Lane, 'plan'>): readonly LiveFloat[] => groups.get(`${id}:${lane}`) ?? NO_FLOATS
  }, [shown.floats])

  /** 操作する。案内役が付いている時は、先に聞く（止めた時の一言は、案内役が言う）。止められたら false。 */
  const act = useCallback((action: GuideAction, run: () => void): boolean => {
    if (taking) return false
    if (guide && !guide.allow(action)) return false
    run()
    // 始まらなかった時（使えない札など）は、同じ操作をもう一度待ってもらう。
    const now = director.getSnapshot()
    if (guide && now.state && !now.busy) guide.onIdle(now.state)
    return true
  }, [director, guide, taking])
  /** できない理由を、音と一緒に出す。 */
  const refuse = useCallback((reason: string) => {
    sound.se('error')
    director.say(reason)
  }, [director, sound])
  // 操作を待つ所へ戻るたびに、案内役に知らせる。
  const idle = !snap.busy && playing === null && state?.phase === 'PlayerInput' && state.outcome === 'Pending'
  useEffect(() => { if (guide && idle && state) guide.onIdle(state) }, [guide, idle, state])

  const vialSide = vial && state ? state.backpack.targets?.[vial.id] ?? null : null
  const pick = useCallback((id: string) => {
    if (taking) return
    if (vial) {
      act({ kind: 'potion', potionId: vial.definitionId }, () => director.potion(vial.id, id))
      setVial(null)
    } else director.target(id)
  }, [act, director, taking, vial])

  const whoIsAt = useCallback((point: Point, side: ActorSide | 'both' | null) => {
    const candidates = views.filter(view => !view.dead && (side === 'both' || view.side === side)).map(view => view.id)
    return actorAt(ground.under(point), places, candidates)
  }, [places, views])
  const targetAt = useCallback((point: Point, attack: boolean) => whoIsAt(point, attack ? 'Enemy' : 'both'), [whoIsAt])
  const takeAim = useCallback((next: Aim | null) => setAim(current =>
    current?.side === next?.side && current?.hot === next?.hot ? current : next), [])
  const aimCard = useCallback((next: { attack: boolean; hot: string | null } | null) =>
    takeAim(next && { side: next.attack ? 'Enemy' : 'both', hot: next.hot }), [takeAim])
  // 相手の上に来たら、合った音を小さく鳴らす。
  const hot = aim?.hot ?? null
  useEffect(() => { if (hot !== null || guest === 'over') sound.se('target', { volume: 0.55 }) }, [guest, hot, sound])

  // ------------------------------------------------------------ 操作

  const skills = useMemo(() => state
    ? skillViews(state, characters?.[characterId]?.skills ?? [], { busy: showing, ready: ready || cpu }) : [],
  [characterId, characters, cpu, ready, showing, state])
  // 奥義が使えるようになった瞬間に、1 度だけ知らせる（動かす人を替えた時は、その人の分を見直すだけ）。
  const told = useRef<{ seat: string | null; told: boolean | null }>({ seat: null, told: null })
  useEffect(() => {
    const ultimate = skills.find(skill => skill.id === 'ultimate')
    if (!ultimate) return
    const news = ultimateNews(told.current.seat === seat ? told.current.told : null, ultimate)
    told.current = { seat, told: news.told }
    if (!news.now) return
    effects.current?.charged?.()
    sound.se('charge')
  }, [seat, skills, sound])
  // 行動確認の間は、ゲームの状態を変える操作を、どの入口でも受け付けない（カード・戦技と奥義・品・READY・AUTO・対象・席の切り替え）。
  const lockedReason = taking ? WATCH_LOCK : showing ? '今は操作できません' : fallen ? '倒れている間は操作できません' : ready ? 'READY を解除してから操作してください'
    : cpu ? 'CPU が操作しています' : !myTurn ? '今は操作できません' : null
  /** 行動確認で見ている人の戦技・奥義（押しても使えない）。 */
  const watchedDefs = watchedHero ? characters?.[watchedHero]?.skills : watchedActor ? units?.[watchedActor.definitionId]?.skills : undefined
  const deskSkills = useMemo(() => taking && board ? watchedSkills(board, watchedActor, watchedDefs) : skills, [board, skills, taking, watchedActor, watchedDefs])
  /** 見ている人の、帯電・ゲージと、戦技・奥義・札の一覧（右下。checkBoard.ts）。敵の手札は届かないので、図鑑の行動デッキから出す。 */
  const checkBoard = useMemo(() => taking && board && watchedActor ? checkBoardOf({
    desk: board, actor: watchedActor, defs: watchedDefs, views: deskSkills, cards, deck: watchedActor.side === 'Enemy' ? enemies?.[watchedActor.definitionId]?.deck : null,
  }) : null, [board, cards, deskSkills, enemies, taking, watchedActor, watchedDefs])

  const castSkill = useCallback((id: SkillId) => {
    if (taking) return
    const skill = skills.find(entry => entry.id === id)
    if (!skill || (guide && !guide.allow({ kind: id }, true))) return
    if (skill.reason) {
      refuse(skill.reason)
      return
    }
    setVial(null)
    act({ kind: id }, () =>
      director.skill(id, now => skillViews(now, characters?.[characterId]?.skills ?? [], { busy: false, ready: false }).find(entry => entry.id === id)?.reason ?? null))
  }, [act, characterId, characters, director, guide, refuse, skills, taking])

  const playCard = useCallback((id: string, options: Parameters<BattleDirector['play']>[1]) => {
    if (lockedReason) {
      refuse(lockedReason)
      return
    }
    const cardId = director.getSnapshot().state?.hand.find(card => card.instanceId === id)?.cardDefinitionId
    if (!cardId) return
    setVial(null)
    act({ kind: 'play-card', cardId }, () => director.play(id, options))
  }, [act, director, lockedReason, refuse])

  const drinkVial = useCallback((item: PackItem) => {
    const action = { kind: 'potion', potionId: item.definitionId } as const
    if (!state || (guide && !guide.allow(action, true))) return
    const reason = lockedReason ?? (needsSorting(state.backpack) ? SORT_FIRST : state.backpack.restrictions?.[item.id])
    if (reason) {
      refuse(reason)
      return
    }
    setPack(null)
    if (vial?.id === item.id) setVial(null)
    else if (state.backpack.targets?.[item.id]) setVial(item)
    else act(action, () => director.potion(item.id))
  }, [act, director, guide, lockedReason, refuse, state, vial])

  // バックパックの隣に並ぶ品を、つかんで動かす（窓を開かずに、使う・調合する・手札に加える）。
  const mayGrab = useCallback((item: PackItem): boolean => {
    if (guide && !guide.allow(item.card ? { kind: 'pack' } : { kind: 'potion', potionId: item.definitionId }, true)) return false
    const reason = lockedReason ?? (state && needsSorting(state.backpack) ? SORT_FIRST : null)
    if (reason) {
      refuse(reason)
      return false
    }
    setVial(null)
    return true
  }, [guide, lockedReason, refuse, state])
  const dropItem = useCallback((item: PackItem, drop: PackDrop, from: Pose): boolean => {
    const bag = director.getSnapshot().state?.backpack
    const reason = drop.kind === 'refused' ? drop.reason : drop.kind === 'mix' ? null : bag?.restrictions?.[item.id]
    if (!bag || drop.kind === 'refused' || reason) {
      if (reason) refuse(reason)
      return false
    }
    if (drop.kind === 'hand') return act({ kind: 'pack' }, () => director.takeCard(item.id, from))
    if (drop.kind === 'mix') {
      return act({ kind: 'pack' }, () => director.mix(drop.baseId, drop.secondId, () => {
        // できあがった品（1 本目のあった場所に入る）から、泡と光が弾ける。
        const now = director.getSnapshot().state
        const at = now && packRow(now.backpack, stage).slots.find(slot => slot.item.id === drop.baseId)
        if (!at || motion !== 'full') return
        fx.current?.bubbles(at, { tone: 'leaf', count: 12, spreadX: 22, spreadY: 12, rise: 90 })
        fx.current?.hit(at, { tone: 'gold', size: 76, arms: 8, life: 320 })
        fx.current?.ring(at, { tone: 'leaf', from: 10, radius: 74, flat: 1 })
        fx.current?.sparks(at, { tone: 'gold', count: 18, speed: 260, size: 2, life: 680 })
        world.flash(at, LIGHTS.leaf, { power: 1.1, life: 520, r: 170 })
      }))
    }
    return act({ kind: 'potion', potionId: item.definitionId }, () => director.potion(item.id, drop.kind === 'actor' ? drop.actorId : null, from))
  }, [act, director, motion, refuse, stage])
  const openPack = useCallback((initialId?: number) => { act({ kind: 'pack' }, () => setPack(initialId === undefined ? {} : { initialId })) }, [act])

  // 残った主人公が全員 CPU の時は、READY の代わりに「進める」（ルームでは、ホストだけ）。
  const drifting = !!state && isCpuOnlyBattle(state)
  const advance = drifting && (!room || room.host) ? { now: myTurn } : null
  const advancing = advance !== null
  const pressReady = useCallback(() => {
    if (taking) return
    setVial(null)
    if (advancing) director.advance()
    else act({ kind: 'ready' }, () => director.toggleReady())
  }, [act, advancing, director, taking])
  const readyAll = useCallback(() => {
    if (taking) return
    setVial(null)
    director.readyAll()
  }, [director, taking])
  const onInspect = room?.onInspect
  const pressSeat = useCallback((id: string) => {
    if (taking) return
    if (onInspect) onInspect(id, seats.find(one => one.id === id)?.hp)
    else {
      setVial(null)
      director.control(id)
    }
  }, [director, onInspect, seats, taking])
  const pressAuto = useCallback(() => {
    if (taking) return
    setVial(null)
    act({ kind: 'auto' }, () => director.auto())
  }, [act, director, taking])
  const traceActor = useCallback((actorId: string) => setTopic({ actorId }), [])
  const closeRecord = useCallback(() => setTopic(null), [])
  /** 記録で選んだ物へ、元から光を走らせる（元が戦場に無ければ、使った本人から）。 */
  const traceLight = useCallback((from: Cause | null, to: string | null) => {
    if (motion !== 'full') return
    const relic = from?.kind === 'relic' ? onGround(wakeRelic(from.id, motion, flashesEnabled)) : null
    const user = from?.actorId ? placed.current.get(from.actorId) : undefined
    const target = to ? placed.current.get(to) : undefined
    const start = relic ?? (user && bodyOf(user))
    if (!start || !target || (user === target && !relic)) return
    fx.current?.comet(start, bodyOf(target), { tone: 'gold', life: 380, arc: -60 })
    fx.current?.ring(bodyOf(target), { tone: 'gold', from: 12, radius: 70, delay: 360 })
  }, [flashesEnabled, motion])
  const closeLog = useCallback(() => setDoer(null), [])
  /** LOG から「前のターン」の記録（何が何を起こしたか）へ移る。 */
  const logToRecord = useCallback(() => {
    setDoer(null)
    setTopic('all')
  }, [])
  /** 解除する。山の窓を開いていたら、一緒に閉じる（その人の山を、自分の画面に残さない）。 */
  const closeCheck = useCallback(() => {
    setPile(null)
    closeTake()
  }, [closeTake])

  const cancelVial = useCallback(() => setVial(null), [])
  const openPile = useCallback((id: PileTab) => setPile(id), [])

  // 1〜9・0: 手札、E: READY、Q: 戦技、W: 奥義、A: AUTO。Esc: 狙うのをやめる。
  const windowOpen = !!pack || !!pile || !!topic || listed !== null || away || choosing || (!!state && needsSorting(state.backpack)) || snap.trouble !== null
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (event.key === 'Escape' && vial) {
        event.preventDefault()
        setVial(null)
        return
      }
      // 行動確認は、Esc で解除する（山の窓・状態の一覧を開いている間は、先にその窓が閉じる）。
      if (event.key === 'Escape' && taking && !pile && listed === null) {
        event.preventDefault()
        closeCheck()
        return
      }
      // 窓や、途中で開いた地図を見ている間は、戦いの操作をしない。
      if (windowOpen || somethingOpen()) return
      if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return
      const key = event.key.toLowerCase()
      if (key >= '0' && key <= '9' && key.length === 1) {
        const card = state?.hand[(Number(key) + 9) % 10]
        if (card) playCard(card.instanceId, {})
      } else if (key === 'e') pressReady()
      else if (key === 'a' && showAuto(accountId)) pressAuto()
      else if (key === 'q') castSkill('tactical')
      else if (key === 'w') castSkill('ultimate')
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [accountId, castSkill, closeCheck, listed, pile, playCard, pressAuto, pressReady, state, taking, vial, windowOpen])

  // ------------------------------------------------------------ 描く

  const trouble = snap.trouble && (
    <div className="kv-scrim" data-kv-escape>
      <section className="kv-sheet kv-win kv-confirm" role="alertdialog" aria-label="つながりません">
        <h2 className="kv-sheet__title">つながりません</h2>
        <p>{snap.trouble === 'load' ? '戦闘を読み込めませんでした。' : '戦闘の結果を受け取れませんでした。'}通信を確かめて、もう一度お試しください。</p>
        <div className="kv-confirm__foot"><button type="button" className="kv-btn kv-btn--key" disabled={snap.busy} onClick={director.retry}>もう一度</button></div>
      </section>
    </div>
  )
  if (!state || !scene) return <section className="kv-battle" aria-label="戦闘" aria-busy="true"><span className="kv-dusk" aria-hidden="true" />{trouble}</section>

  /** 手元の道具（手札・エナジー・ゲージ・山・バックパック）に映す状態。行動確認の間は、見ている人の物。 */
  const table = board ?? state
  /** 行動の記録を、戦場だけで見せ直している（手元は、今の戦いのまま）。 */
  const filming = film.state !== null && !taking
  const heroHit = hero ? snap.cues[hero.instanceId]?.hit : null
  // 選んでいる相手。行動確認の間は、見ている味方が選んでいる相手（敵の席には、選んでいる相手が無い）。
  const aiming = !filming && watch?.side !== 'Enemy'
  const targetEnemy = !aiming || table.targetEnemyIndex === null ? undefined : table.enemies[table.targetEnemyIndex]?.instanceId
  const targetAlly = !aiming || table.targetAllyIndex === null ? undefined : table.allies[table.targetAllyIndex]?.instanceId
  const alliesAlive = table.allies.filter(actor => actor.currentHp > 0).length
  // 「行動確認」は、選んでいる敵と、選んでいる味方の頭上に出す。操作しているキャラには出さない（自分の画面で全部見える）。席（カードの記録）を持たない人にも出さない（takeover.ts）。
  // 出すのは、記録を見られる時だけ（自分の番で、ほかの事をしていない時）。行動確認の間は、見ている人の頭上に「解除」を出す。
  const checkable = loggable && !topic && !away && !pack && !pile && listed === null && !snap.busy && !snap.autoReserved && playing === null && !needsSorting(state.backpack)
  const checkOf = (view: ActorView) => {
    if (watch) return view.id === watch.actorId ? closeCheck : null
    if (!checkable || view.id !== (view.side === 'Enemy' ? targetEnemy : targetAlly)) return null
    return watchableOf(state, view.id, seat) ? take.open : null
  }
  const watchedView = watch ? views.find(view => view.id === watch.actorId) : undefined
  const watchFace: Face | null = watchedView ? { name: watchedView.demo.charName ?? watchedView.demo.name, demo: watchedView.demo, heroId: watchedHero, down: watchedView.dead } : null
  const watchName = !watchedView ? '見ている相手' : room && watchedHero ? watchedView.demo.name : watchedView.demo.charName ?? watchedView.demo.name
  // 敵の手札の中身は、行動の記録の前後にしか載らない。行動が無い間は、枚数だけ分かる。
  const counts = watch?.side === 'Enemy' && !findParticipantForActor(table, watch.actorId)
    ? table.enemyParticipants?.find(one => one.participantId === watch.participantId) : undefined
  /**
   * 足元に魔法陣が出る人。1 つの側に 1 人だけで、選んでいる相手を表す。カードを構えて誰かを指している間は、その人へ移る。
   * 瓶を使う相手を押して選ぶ間だけは、選べる人みんなに出す。
   */
  const circled = ({ id, side }: ActorView) => {
    if (vialSide === 'Either' || vialSide === side) return true
    const pointed = aim && views.find(view => view.id === aim.hot && view.side === side)
    return id === (pointed?.id ?? (side === 'Enemy' ? targetEnemy : alliesAlive > 1 ? targetAlly : undefined))
  }
  const hand = handInView(table, desk)
  const flying = new Set(desk.flights.flatMap(flight => flight.packItem ?? []))
  // 名乗り（画面いっぱいの絵）は、技を使った主人公の物を出す。操作している人の物で代用しない（敵・呼んだ仲間の技は、playback.ts が頭上の名前だけにする）。
  const caster = snap.beat?.skill ? findCaster(snap.beat.casterId, state) : undefined
  const castId = caster && isHeroActor(caster) ? characterOf(state, caster.instanceId) ?? characterId : null
  const casting = castId === null ? undefined : characters?.[castId]?.skills?.find(skill => skill.id === snap.beat?.skill)
  const castPlace = caster && caster.currentHp > 0 ? places.get(caster.instanceId) : undefined
  const legend = snap.beat?.kind === 'legend' && snap.beat.cardId ? snap.beat : null
  // 主人公の技の名前は、名乗り（Cutins）が出す。頭上に出すのは、敵が使っているカードと、敵・呼んだ仲間・ルームのほかの人が使った技の名前だけ。
  const { ui, tag } = metricsOf(stage)
  const actionText = shown.action?.text ?? (shown.action?.cardId ? names[shown.action.cardId] ?? shown.action.cardId : null)
  const vialName = vial && (potions?.[vial.definitionId]?.name ?? vial.definitionId)
  const foes = views.filter(view => view.side === 'Enemy')
  const { clone } = shown
  const cloned = clone && views.find(view => view.id === clone.actorId && !view.dead)
  const home = cloned && places.get(cloned.id)
  const lead = heroOf(scene)
  const heroPlace = lead && lead.currentHp > 0 ? places.get(lead.instanceId) : undefined
  /** 記録の窓の上の端。 */
  const recordTop = Math.round(fieldLayout(stage).ground + 10 + (LIFE_END - 10) * tag + RECORD_GAP)
  const nameOf = (id: string) => {
    const demo = views.find(view => view.id === id)?.demo
    return demo?.charName ?? demo?.name ?? id
  }
  const warning = open && charges && !taking ? strikeWarning(scene, charges, hero?.instanceId, nameOf) : null
  const waiting = room && (room.notice ?? waitingFor(state, { playing, ready, fallen, host: room.host }))
  /** 状態の一覧を開いている人（倒れた・いなくなった時は、閉じる）。 */
  const listedView = listed !== null ? views.find(view => view.id === listed && !view.dead && view.demo.buffs.length > 0) : undefined

  return (
    // 「攻撃の基本」などの絵違いは、今見ている人の物で出す: ふだんは操作しているキャラ、行動確認の間は、見ている主人公。敵と、敵を呼んだ仲間の札は、その敵のドット絵で出す。
    <CardArtHeroProvider heroId={watchedHero ?? characterId}>
    <CardArtOwnerProvider owner={taking ? cardArtOwnerOf(watchedActor, { enemies, units }) : null}>
      <section className="kv-battle" aria-label="戦闘" data-kind={kind} data-turn={showing ? 'show' : taking ? 'watch' : open ? 'mine' : 'wait'} data-over={state.outcome !== 'Pending' ? 'true' : undefined} data-reading={topic || watching ? 'true' : undefined} data-film={filming ? 'true' : undefined} data-take={watch ? watch.side === 'Enemy' ? 'enemy' : 'ally' : undefined} data-desk={deskLook?.kind} data-kv-escape={vial || taking ? 'true' : undefined} style={{ '--kv-ui': ui, '--kv-tag': tag, '--kv-record-top': `${recordTop}px` } as CSSProperties}
        onContextMenu={(event) => {
          if (!vial) return
          event.preventDefault()
          setVial(null)
        }}>
        {/* 人と、その足元や体に掛かる光・数字は、景色と一緒に動く（world/drift.ts）。操作の道具は、画面に固定する。 */}
        <div className="kv-arena" ref={standOnGround}>
          {field && <FieldWeather field={field} stage={stage} sky={behind} />}
          <Searchlights lit={lit} places={places} stage={stage} />
          <FxCanvas engineRef={behind} />
          <div className="kv-arena__actors" data-kv-sound="off">
            {views.map(view => {
              const place = places.get(view.id)
              if (!place) return null
              const selectable = vial ? vialSide === 'Either' || vialSide === view.side : aim ? aim.side === 'both' || aim.side === view.side : false
              const cue = shown.cues[view.id]
              // 残光を分身に任せている間、本人は動かない。
              const resting = clone?.actorId === view.id && !clone.leaving
              const member = room && view.hero ? findParticipantForActor(scene, view.id)?.participantId : undefined
              return (
                <Actor key={view.id} id={view.id} demo={view.demo} side={view.side} slot={view.slot} place={place} dead={view.dead} skipped={shown.skipped}
                  targeted={view.side === 'Enemy' ? view.id === targetEnemy : alliesAlive > 1 && view.id === targetAlly} circled={circled(view)}
                  aim={view.dead || !selectable ? null : aim?.hot === view.id ? 'hot' : 'valid'}
                  plate={view.side === 'Enemy' || member ? view.demo.name : null} tint={member && room ? room.colorOf(member) : undefined}
                  led={watch ? view.id === watch.actorId : seats.length > 0 && view.id === hero?.instanceId} marked={lit.has(view.id)}
                  act={resting ? null : cue?.act ?? null} hit={cue?.hit ?? null} resting={resting}
                  dashTo={!resting && cue?.act?.echo && cue.act.aimId ? places.get(cue.act.aimId)?.bodyX ?? null : null}
                  action={shown.action?.actorId === view.id ? actionText : null} words={floatsOf(view.id, 'head')}
                  cover={badges.get(view.id) ?? null} coverQuiet={!!vial || !!aim} outlook={outlook?.heroId === view.id && (!watch || watchedHero) ? outlook : null} charge={charges?.get(view.id) ?? null} foe={view.side === 'Enemy' ? foeMarks?.get(view.id) ?? null : null}
                  onPick={taking ? null : vial ? (selectable ? pick : null) : open && (view.side === 'Enemy' || alliesAlive > 1) ? pick : null}
                  onTrace={traceable ? traceActor : null}
                  onCheck={checkOf(view)} ceiling={checkCeiling(place)} watched={watch?.actorId === view.id} onStatuses={openStatuses} />
              )
            })}
            {clone && cloned && home && (
              <EchoClone key={clone.key} demo={cloned.demo} slot={cloned.slot} act={shown.cues[cloned.id]?.act ?? null} leaving={clone.leaving}
                {...cloneSpot(home, places.get(clone.aimId ?? ''))} fromX={clone.fromId === null ? home.x : cloneSpot(home, places.get(clone.fromId)).x} />
            )}
            {/* 残光の印と伏策は、主人公の横に出す物。行動確認で、主人公でない人（呼んだ仲間・敵）を見ている間は、出さない。 */}
            {heroPlace && (!taking || watchedHero) && <KeepStacks place={heroPlace} record={savedRecord(scene)} saved={savedKeeps(scene, shown.step)} traps={shown.traps} names={names} onOpen={openPile} />}
          </div>
          <FxCanvas engineRef={near} className="kv-fx kv-arena__near" />
        </div>
        <span className="kv-dusk" aria-hidden="true" />
        <FxCanvas engineRef={fx} className="kv-fx kv-battle__fx" grounded />
        {/* 数字は、光に隠れないように、効果の canvas より手前に出す。 */}
        <div className="kv-floats" ref={standOnGround} aria-hidden="true">
          {views.map(view => {
            const place = places.get(view.id)
            const floats = floatsOf(view.id, 'body')
            if (!place || floats.length === 0) return null
            const top = numberY(place)
            return (
              <div key={view.id} className="kv-floats__at"
                style={{ left: place.bodyX, top, '--kv-over-x': `${(place.headX - place.bodyX) / tag}px`, '--kv-over-y': `${(place.headY - top) / tag}px` } as CSSProperties}>
                {floats.map(item => <FloatMark key={item.key} item={item} hurt={view.side === 'Ally'} />)}
              </div>
            )
          })}
        </div>

        {field && <FieldCard field={field} call={snap.fieldCall} stage={stage} charge={(taking ? watchedActor : hero)?.charge ?? null} />}
        {/* ここから下の手元の道具は、行動確認の間、見ている人の物を映す（table）。読めるが、使えない（lockedReason・各操作の入口）。 */}
        <ComboBadge state={table} combo={comboView(table, taking ? watchedActor : undefined)} room={comboSpace} stage={stage} />
        <PowerConsole state={table} skills={deskSkills} stage={stage} theme={deskTheme} onSkill={castSkill} onTrace={traceable ? () => setTopic('gauge') : null} owner={taking ? watchedActor : undefined}
          noGauge={taking && !watchedHero && !usesGauge(deskSkills)}
          onLog={guide || taking ? undefined : loggable && hero ? () => setDoer(hero.instanceId) : null} />
        <Pile id="draw" count={counts?.drawPileCount ?? table.drawPile.length} stage={stage} onOpen={counts ? undefined : openPile} />
        <Pile id="exhaust" count={counts?.exhaustPileCount ?? table.exhaustPile.length} stage={stage} onOpen={counts ? undefined : openPile} />
        <Pile id="discard" count={counts?.discardPileCount ?? table.discardPile.length} stage={stage} onOpen={counts ? undefined : openPile} />
        {/* READY・AUTO は、行動確認の間は出さない（代わりに、上の帯で再生と解除）。 */}
        {!taking && (
          <TurnControls stage={stage} ready={ready} playing={showing} disabled={!myTurn || choosing || cpu || fallen}
            calling={open && !hasPlayableCard(state)} autoReserved={snap.autoReserved} autoRunning={playing === 'auto'}
            advance={advance} warning={warning} onReady={pressReady} onAuto={showAuto(accountId) ? pressAuto : undefined} onSkip={SHOW_SKIP_BUTTON ? director.skip : undefined} />
        )}
        <Hand cards={hand} guest={taking ? null : guest} energy={table.energy} charge={(taking ? watchedActor : hero)?.charge ?? null} sparks={desk.sparks} stage={stage} arrivals={desk.arrivals} locked={!open || taking} onPlay={playCard} targetAt={targetAt} onAim={aimCard} />
        <Flights flights={shown.flights} state={scene} legend={legend !== null} />

        {/* バックパックは主人公の持ち物。行動確認で、敵・呼んだ仲間を見ている間は、出さない。 */}
        {(!taking || watchedHero) && (
          <PackShelf bag={table.backpack} uses={table.potionUsesThisTurn ?? NO_USES} energy={table.energy} stage={stage} locked={lockedReason} activeId={vial?.id ?? null} flying={flying}
            onOpen={taking ? undefined : openPack} onUse={drinkVial} mayGrab={mayGrab} actorAt={whoIsAt} onAim={takeAim} onGuest={setGuest} onDrop={dropItem} />
        )}
        {/* 見ている人の帯電・ゲージ・戦技・奥義などは、READY の場所に並べる（頭上・足元には出さない。あと何ターンかは、その人の画面で分かる）。 */}
        {checkBoard && <CheckBoard view={checkBoard} stage={stage} />}
        {watch && deskLook && (
          <TakeoverBar watch={watch} name={watchName} face={watchFace} desk={deskLook.kind} hiddenHand={counts?.handCount ?? 0} onToggle={take.toggle} onRestart={take.restart} onBack={take.back} onForward={take.forward}
            onRetry={take.retry} onClose={closeCheck} />
        )}
        {cpu && participant?.pendingControllerKind !== 'Human' && !showing && !fallen && !taking && (
          <button type="button" className="kv-btn kv-btn--key kv-takeback" onClick={() => { if (room) room.onTakeBack(); else director.takeBack() }}>手動に戻す</button>
        )}
        {seats.length > 0 && (
          <PartyStrip seats={seats} onPress={pressSeat} tail={waiting ? <PartyWait trouble={!!room?.notice}>{waiting}</PartyWait> : !room && open && !taking && unreadyControllable(state).length > 1 && (
            <button type="button" className="kv-btn kv-btn--small" onClick={readyAll}>全員 READY</button>
          )}>
            {!taking && snap.received.length > 0 && (
              <div className="kv-received" role="status">{snap.received.map(item => <p key={item.key} className="kv-thin">{item.text}</p>)}</div>
            )}
          </PartyStrip>
        )}
        {vial && (
          <div className="kv-aimnote kv-thin" role="status">
            <span><b>{vialName}</b>を使う{vialSide === 'Either' ? '味方か敵' : vialSide === 'Enemy' ? '敵' : '味方'}を選んでください。</span>
            <button type="button" className="kv-btn kv-btn--small" onClick={cancelVial}>やめる</button>
          </div>
        )}

        {flashesEnabled && heroHit?.kind === 'hurt' && <span key={heroHit.key} className="kv-hurt" data-heavy={heroHit.heavy ? 'true' : undefined} aria-hidden="true" />}
        {casting && castId !== null && snap.beat && (casting.id === 'tactical'
          ? <TacticalCutin key={snap.beat.id} characterId={castId} theme={themeOf(castId)} name={casting.name} stage={stage} ms={snap.beat.realMs} />
          : <UltimateCutin key={snap.beat.id} characterId={castId} theme={themeOf(castId)} name={casting.name} stage={stage} from={castPlace ? bodyOf(castPlace) : null}
              ms={snap.beat.realMs * ULTIMATE_RELEASE_AT / snap.beat.ms} />)}
        {legend?.cardId && <LegendCutin key={legend.id} cardId={legend.cardId} stage={stage} ms={legend.realMs} />}
        <BannerLayer banner={snap.banner} kind={kind} foes={foes.map(view => view.demo.name)} stage={stage} theme={theme} />

        {pile && <PileViewer state={table} tab={pile} onTab={setPile} onClose={() => setPile(null)} />}
        {topic && (
          <RecordWindow record={snap.record} topic={topic} onTopic={setTopic} onClose={closeRecord} state={state} accountId={accountId} stage={stage}
            top={recordTop} whoIsAt={point => whoIsAt(point, 'both')} onTrace={traceLight} />
        )}
        {doer !== null && (
          <ActionLog state={state} scene={scene} names={who} doerId={doer} seat={seat} onDoer={setDoer} onClose={closeLog} projector={projector} stage={stage}
            top={recordTop} whoIsAt={point => whoIsAt(point, 'both')} subscribe={subscribe} called={snap.called} onTrace={traceable ? logToRecord : null} />
        )}
        {listedView && <StatusList name={listedView.demo.charName ?? listedView.demo.name} buffs={listedView.demo.buffs} onClose={closeStatuses} />}
        {(pack || (needsSorting(state.backpack) && myTurn && !snap.busy)) && !vial && !taking && (
          <BackpackWindow bag={state.backpack} battle detail boardSize={stage.compact ? PALM_BOARD.battle : undefined} potionUsesThisTurn={state.potionUsesThisTurn} initialId={pack?.initialId} locked={lockedReason ?? undefined}
            onEdit={director.editPack} onUse={(id) => { const item = state.backpack.items.find(entry => entry.id === id); if (item) drinkVial(item) }}
            onClose={() => setPack(null)} />
        )}
        {choosing && !snap.busy && !taking && (
          <ChoiceLayer key={`${state.pendingCardPlay?.cardInstanceId}:${state.pendingCardPlay?.effectIndex}`} state={state} busy={snap.busy}
            onConfirm={ids => director.choose(ids)} />
        )}
        {trouble}
        <Toast key={snap.notice?.key} message={snap.notice?.text ?? null} onDone={director.clearNotice} ms={2200} />
      </section>
    </CardArtOwnerProvider>
    </CardArtHeroProvider>
  )
}
