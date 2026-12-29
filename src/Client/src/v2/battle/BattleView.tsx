// src/Client/src/v2/battle/BattleView.tsx
// 戦闘の画面。進行役（director）が決めた「今見せる状態」を、世界の景色（WorldCanvas）の手前に並べる。
import { showAuto } from '../../publicPlay'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { refreshCardCatalogIfMissing } from '../../api/catalog'
import type { ActorSide, BattleStateDto, CombatActorDto, PackItem, RunResultDto, RunSnapshotDto, TileKind } from '../../api/types'
import { BackpackWindow } from '../../components/Backpack'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { needsSorting } from '../../components/packLayout'
import { useCardCatalog, usePotionCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useUnitCatalog } from '../../hooks/useUnitCatalog'
import { usePresentationSettings } from '../../presentation'
import { toCharacterDemo } from '../../screens/battleScreen/dtoAdapter'
import { findParticipantForActor, findPrimaryParticipant } from '../../screens/battleScreen/participantPresentation'
import { isCpuOnlyBattle, unreadyControllable } from '../../screens/battleScreen/partyControl'
import { USUAL, moodNow, setMood } from '../audio/mood'
import { FxCanvas } from '../fx/FxCanvas'
import type { PixelFx } from '../fx/pixelFx'
import { themeOf } from '../ui/heroThemes'
import { Toast } from '../ui/kv'
import { useLessonArt } from '../ui/lessonArt'
import { useKvSound, usePressQuietTip } from '../ui/kvHooks'
import { PartyStrip, PartyWait } from '../ui/PartyStrip'
import { PixelNumber } from '../ui/PixelNumber'
import { wakeRelic } from '../ui/relicWake'
import { preloadCloseups } from '../ui/standing'
import { PALM_BOARD, useStageSize } from '../ui/useStageSize'
import { windowOpen as somethingOpen } from '../ui/windowHost'
import { ground, standOnGround } from '../world/drift'
import { LIGHTS, world } from '../world/world'
import { ActionLog } from './ActionLog'
import { Actor } from './Actor'
import { ActorCheck } from './ActorCheck'
import { comboView, hasPlayableCard, heroOf, skillViews, ultimateNews, type SkillId } from './battleModel'
import type { Cause, Topic } from './chronicle'
import { ComboBadge } from './Combo'
import { cloneSpot } from './clone'
import { breakCombo, burstCombo, comboSpot } from './comboLook'
import { coverBadges, coverLinks, type CoverLink } from './cover'
import { Pile, PowerConsole, TurnControls } from './Controls'
import { TacticalCutin, UltimateCutin } from './Cutins'
import { BattleDirector, handInView, ULTIMATE_RELEASE_AT, type DirectorDeps, type LiveFloat, type StageFx } from './director'
import { EchoClone } from './EchoClone'
import { Flights } from './Flights'
import { FloatMark } from './FloatMark'
import type { Lane } from './floats'
import { foeSkillsOf, type FoeSkill } from './foeSkills'
import type { BattleGuide, GuideAction } from './guide'
import { Hand, type HandGuest } from './Hand'
import { hudSpot } from './hudSpots'
import { KeepStacks } from './KeepStacks'
import { keepAt, savedKeeps, savedRecord } from './keeps'
import { BannerLayer, ChoiceLayer, LegendCutin, PileViewer, type PileTab } from './layers'
import { centerPose, fieldLayout, metricsOf, type Point, type Pose } from './layout'
import { PackShelf } from './PackShelf'
import { foeOutlooksOf, outlookOf } from './outlook'
import { packRow, type PackDrop } from './packRow'
import { actorAt, bodyOf, comboRoom, numberY, oddLineup, placeActors, type ActorView, type Place } from './places'
import { Projector } from './projector'
import { RecordWindow } from './RecordWindow'
import { battleSeats, characterOf, heroNameOf, waitingFor, type BattleCompany } from './seats'
import { createStageFx } from './stageEffects'
import '../styles/battle.css'
import '../styles/check.css'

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
}

const NO_USES: Record<string, number> = {}
const NO_FLOATS: readonly LiveFloat[] = []
const NO_LINKS: readonly CoverLink[] = []
const NO_SKILLS: ReadonlyMap<string, readonly FoeSkill[]> = new Map()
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
const RECORD_TIP = { name: '前のターンの記録', desc: '押すと、直前のターンに起きた事を、元から順にたどれる。' }
const LOG_TIP = { name: '行動の記録', desc: '味方と敵が使ったカード・ポーション・戦技・奥義を、ターンごとに見られる。選ぶと、戦場でもう一度見せる。' }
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

export function BattleView({ accountId, snapshot, kind, onReady, onHp, onResolved, guide, company }: Props) {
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
  const onSettled = guide?.onSettled
  const room = company?.room ?? null
  const tie = useMemo(() => room && { me: room.me, nameOf: room.nameOf }, [room])
  /** 人の呼び方を決める材料（行動の記録・行動確認）。 */
  const who = useMemo(() => ({ accountId, characters: characterNames, room }), [accountId, characterNames, room])
  const onControl = company?.onControl
  const onGone = room?.onGone
  const [director] = useState(() => new BattleDirector({
    accountId, sound, motion, cardInfo, fx: null, room: tie, first: company?.first, onControl, onHp, onReady, onResolved, onGone, onSettled,
  }))
  const snap = useSyncExternalStore(director.subscribe, director.getSnapshot)
  const { state, playing } = snap
  // 行動の記録を見せ直している間は、戦場にはそちらを映す（手元の札や操作は、今の戦いのまま）。
  const [projector] = useState(() => new Projector({ accountId, sound, motion, cardInfo }))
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
    director.configure({ accountId, sound, motion, cardInfo, room: tie, onControl, onHp, onReady, onResolved, onGone, onSettled })
    projector.configure({ accountId, sound, motion, cardInfo })
  }, [accountId, cardInfo, director, motion, onControl, onGone, onHp, onReady, onResolved, onSettled, projector, sound, tie])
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
  /** 行動確認の画面で、見ている人（null = 開いていない）。 */
  const [checking, setChecking] = useState<string | null>(null)

  // 勝った時: 金の光が弾けて、しばらく瞬く。
  const won = snap.banner?.kind === 'victory' ? snap.banner.key : null
  useEffect(() => {
    if (won === null || motion !== 'full') return
    const center = centerPose(stage)
    const at = { x: center.x, y: center.y + 20 }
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
  const myTurn = !!state && state.phase === 'PlayerInput' && state.outcome === 'Pending' && !showing
  const open = myTurn && !ready && !cpu && !choosing && !fallen
  // かばう（ガーディアンのクラス特性）: かばう相手は、ガーディアンを動かす人が選択状態にしている味方（専用のボタンは無い。決まりは cover.ts）。
  // 見せている状態（ターンの解決を流している間・行動の記録を見せ直している間は、その時の状態）から読むので、どの人の画面にも同じ印が出る。
  const covers = useMemo(() => scene ? coverLinks(scene, characters) : NO_LINKS, [characters, scene])
  // 記録は、自分の番で、ほかの事をしていない時だけ見られる（始まったら閉じる）。
  const loggable = myTurn && !choosing && !guide && !vial && !aim && snap.trouble === null
  const traceable = loggable && snap.record !== 'first'
  if (topic && !traceable) setTopic(null)
  if (doer !== null && !loggable) setDoer(null)
  // 行動確認も同じ。ルームで、見ている間にターンが解決したら、閉じて戦場へ戻る。
  if (checking !== null && (!loggable || snap.called)) setChecking(null)
  // 行動の記録・行動確認を見ている間は、ほかの人の行動を流さずに待つ。
  const watching = doer !== null
  const away = watching || checking !== null
  useEffect(() => {
    if (!away) return
    director.lookAway()
    return director.lookBack
  }, [away, director])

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
    if (!state) return
    refreshCardCatalogIfMissing(cards, [...state.hand, ...state.drawPile, ...state.discardPile, ...state.exhaustPile].map(card => card.cardDefinitionId))
  }, [cards, state])

  // ------------------------------------------------------------ キャラ

  const views = useMemo<ActorView[]>(() => {
    if (!scene) return []
    const names = { accountId, characters: characterNames, room }
    const view = (actor: CombatActorDto, side: 'Ally' | 'Enemy'): ActorView => ({
      id: actor.instanceId, side, slot: actor.slotIndex, dead: actor.currentHp <= 0, hero: side === 'Ally' && actor.definitionId === 'hero',
      demo: toCharacterDemo(actor, { enemies, units, characters }, heroNameOf(scene, actor.instanceId, names), characterOf(scene, actor.instanceId) ?? characterId, resourcesOf(scene, actor)),
    })
    // 奥の人から描く: 呼んだ仲間、外側の主人公、敵に近い主人公の順。
    const depth = (actor: ActorView) => (actor.hero ? 100 : 0) - actor.slot
    return [...scene.allies.map(actor => view(actor, 'Ally')).sort((a, b) => depth(a) - depth(b)), ...scene.enemies.map(actor => view(actor, 'Enemy'))]
  }, [accountId, characterId, characterNames, characters, enemies, room, scene, units])
  const seats = useMemo(() => state
    ? battleSeats(state, { accountId, characters: characterNames, room, controlled: seat, locked: !myTurn || choosing }) : [],
  [accountId, characterNames, choosing, myTurn, room, seat, state])
  const places = useMemo(() => placeActors(views, stage), [stage, views])
  const badges = useMemo(() => coverBadges(covers, views, characters), [characters, covers, views])
  // 判断支援（案 7）: 操作している主人公が受けるアタックの見立てと、敵の印（予約したアタックで減る HP・予告の増減）。見せている状態に付いている、サーバーの見立てを読むだけ（outlook.ts）。
  const outlook = useMemo(() => scene ? outlookOf(scene) : null, [scene])
  // 予約したアタックで減る HP は、予約している間だけ出す（ターンの解決を流している間・前の行動の記録を見ている間は、もう減り始めているので出さない）。
  const reserving = !film.state && playing !== 'turn'
  const foeMarks = useMemo(() => scene ? foeOutlooksOf(scene, reserving) : null, [reserving, scene])
  // 敵の戦技・奥義（サーバーが送って来た時だけ。主人公の分は、左下のゲージと戦技・奥義のボタンが出す）。
  const foeSkills = useMemo(() => {
    if (!scene) return NO_SKILLS
    const lists = [...scene.enemies, ...scene.allies.filter(actor => actor.definitionId !== 'hero')]
      .map(actor => [actor.instanceId, foeSkillsOf(actor, scene.turn)] as const).filter(([, list]) => list.length > 0)
    return lists.length > 0 ? new Map(lists) : NO_SKILLS
  }, [scene])

  // コンボがつながるたびに光が弾け、3 つ以上から切れると、数字が砕ける。動かす人を替えて数が変わった時は、何もしない。
  const comboSpace = useMemo(() => comboRoom(views, places, stage), [places, stage, views])
  const comboCount = state?.comboCount ?? null
  const comboBefore = useRef({ seat, count: comboCount })
  useEffect(() => {
    const { seat: sat, count: before } = comboBefore.current
    comboBefore.current = { seat, count: comboCount }
    const engine = fx.current
    if (sat !== seat || before === null || comboCount === null || before === comboCount || !engine || motion !== 'full') return
    const { combo, tag } = metricsOf(stage)
    const at = (count: number) => ground.under({ x: comboSpot(count, comboSpace, stage).x, y: stage.height - combo - COMBO_MIDDLE * tag })
    if (comboCount > before) burstCombo({ fx: engine, at: at(comboCount), mark: theme.mark, star: theme.star, shake }, comboCount, before)
    else if (before >= 3) breakCombo({ fx: engine, at: at(before) }, before)
  }, [comboCount, comboSpace, motion, seat, stage, theme])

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
    if (guide && !guide.allow(action)) return false
    run()
    // 始まらなかった時（使えない札など）は、同じ操作をもう一度待ってもらう。
    const now = director.getSnapshot()
    if (guide && now.state && !now.busy) guide.onIdle(now.state)
    return true
  }, [director, guide])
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
    if (vial) {
      act({ kind: 'potion', potionId: vial.definitionId }, () => director.potion(vial.id, id))
      setVial(null)
    } else director.target(id)
  }, [act, director, vial])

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
  const lockedReason = showing ? '今は操作できません' : fallen ? '倒れている間は操作できません' : ready ? 'READY を解除してから操作してください'
    : cpu ? 'CPU が操作しています' : !myTurn ? '今は操作できません' : null

  const castSkill = useCallback((id: SkillId) => {
    const skill = skills.find(entry => entry.id === id)
    if (!skill || (guide && !guide.allow({ kind: id }, true))) return
    if (skill.reason) {
      refuse(skill.reason)
      return
    }
    setVial(null)
    act({ kind: id }, () =>
      director.skill(id, now => skillViews(now, characters?.[characterId]?.skills ?? [], { busy: false, ready: false }).find(entry => entry.id === id)?.reason ?? null))
  }, [act, characterId, characters, director, guide, refuse, skills])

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
    setVial(null)
    if (advancing) director.advance()
    else act({ kind: 'ready' }, () => director.toggleReady())
  }, [act, advancing, director])
  const readyAll = useCallback(() => {
    setVial(null)
    director.readyAll()
  }, [director])
  const onInspect = room?.onInspect
  const pressSeat = useCallback((id: string) => {
    if (onInspect) onInspect(id, seats.find(one => one.id === id)?.hp)
    else {
      setVial(null)
      director.control(id)
    }
  }, [director, onInspect, seats])
  const pressAuto = useCallback(() => {
    setVial(null)
    act({ kind: 'auto' }, () => director.auto())
  }, [act, director])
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
  // ボタンが引っ込む間は、出したままの説明も消す。
  const recordTip = usePressQuietTip(traceable ? RECORD_TIP : null)
  const logTip = usePressQuietTip(loggable ? LOG_TIP : null)
  const closeLog = useCallback(() => setDoer(null), [])
  const openCheck = useCallback((actorId: string) => {
    setVial(null)
    setChecking(actorId)
  }, [])
  const closeCheck = useCallback(() => setChecking(null), [])
  /** 行動確認から、その人の行動の記録へ移る（戦場で見直す）。 */
  const replayFromCheck = useCallback((actorId: string) => {
    setChecking(null)
    setDoer(actorId)
  }, [])

  const cancelVial = useCallback(() => setVial(null), [])
  const openPile = useCallback((id: PileTab) => setPile(id), [])

  // 1〜9・0: 手札、E: READY、Q: 戦技、W: 奥義、A: AUTO。Esc: 狙うのをやめる。
  const windowOpen = !!pack || !!pile || !!topic || away || choosing || (!!state && needsSorting(state.backpack)) || snap.trouble !== null
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (event.key === 'Escape' && vial) {
        event.preventDefault()
        setVial(null)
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
  }, [accountId, castSkill, playCard, pressAuto, pressReady, state, vial, windowOpen])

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

  const filming = film.state !== null
  const heroHit = hero ? snap.cues[hero.instanceId]?.hit : null
  const targetEnemy = filming || state.targetEnemyIndex === null ? undefined : state.enemies[state.targetEnemyIndex]?.instanceId
  const targetAlly = filming || state.targetAllyIndex === null ? undefined : state.allies[state.targetAllyIndex]?.instanceId
  const alliesAlive = state.allies.filter(actor => actor.currentHp > 0).length
  // 「行動確認」は、選んでいる敵と、選んでいる味方（味方が 1 人なら、その人）の頭上に出す。記録を見られる時だけ（自分の番で、ほかの事をしていない時）。
  const checkable = loggable && !topic && !away
  const chosenAlly = targetAlly ?? (alliesAlive === 1 ? state.allies.find(actor => actor.currentHp > 0)?.instanceId : undefined)
  /**
   * 足元に魔法陣が出る人。1 つの側に 1 人だけで、選んでいる相手を表す。カードを構えて誰かを指している間は、その人へ移る。
   * 瓶を使う相手を押して選ぶ間だけは、選べる人みんなに出す。
   */
  const circled = ({ id, side }: ActorView) => {
    if (vialSide === side) return true
    const pointed = aim && views.find(view => view.id === aim.hot && view.side === side)
    return id === (pointed?.id ?? (side === 'Enemy' ? targetEnemy : alliesAlive > 1 ? targetAlly : undefined))
  }
  const hand = handInView(state, snap)
  const flying = new Set(snap.flights.flatMap(flight => flight.packItem ?? []))
  const casting = snap.beat?.skill ? skills.find(skill => skill.id === snap.beat?.skill) : undefined
  const legend = snap.beat?.kind === 'legend' && snap.beat.cardId ? snap.beat : null
  // 自分の技の名前は、名乗り（Cutins）が出す。頭上に出すのは、敵が使っているカードと、ほかの人が使った技の名前だけ。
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
  const waiting = room && (room.notice ?? waitingFor(state, { playing, ready, fallen, host: room.host }))

  return (
    <CardArtHeroProvider heroId={characterId}>
      <section className="kv-battle" aria-label="戦闘" data-kind={kind} data-turn={showing ? 'show' : open ? 'mine' : 'wait'} data-over={state.outcome !== 'Pending' ? 'true' : undefined} data-reading={topic || watching ? 'true' : undefined} data-film={filming ? 'true' : undefined} data-kv-escape={vial ? 'true' : undefined} style={{ '--kv-ui': ui, '--kv-tag': tag, '--kv-record-top': `${recordTop}px` } as CSSProperties}
        onContextMenu={(event) => {
          if (!vial) return
          event.preventDefault()
          setVial(null)
        }}>
        {/* 人と、その足元や体に掛かる光・数字は、景色と一緒に動く（world/drift.ts）。操作の道具は、画面に固定する。 */}
        <div className="kv-arena" ref={standOnGround}>
          <FxCanvas engineRef={behind} />
          <div className="kv-arena__actors" data-kv-sound="off">
            {views.map(view => {
              const place = places.get(view.id)
              if (!place) return null
              const selectable = vial ? vialSide === view.side : aim ? aim.side === 'both' || aim.side === view.side : false
              const cue = shown.cues[view.id]
              // 残光を分身に任せている間、本人は動かない。
              const resting = clone?.actorId === view.id && !clone.leaving
              const member = room && view.hero ? findParticipantForActor(scene, view.id)?.participantId : undefined
              return (
                <Actor key={view.id} id={view.id} demo={view.demo} side={view.side} slot={view.slot} place={place} dead={view.dead} skipped={shown.skipped}
                  targeted={view.side === 'Enemy' ? view.id === targetEnemy : alliesAlive > 1 && view.id === targetAlly} circled={circled(view)}
                  aim={view.dead || !selectable ? null : aim?.hot === view.id ? 'hot' : 'valid'}
                  plate={view.side === 'Enemy' || member ? view.demo.name : null} tint={member && room ? room.colorOf(member) : undefined} led={seats.length > 0 && view.id === hero?.instanceId}
                  act={resting ? null : cue?.act ?? null} hit={cue?.hit ?? null} resting={resting}
                  dashTo={!resting && cue?.act?.echo && cue.act.aimId ? places.get(cue.act.aimId)?.bodyX ?? null : null}
                  action={shown.action?.actorId === view.id ? actionText : null} words={floatsOf(view.id, 'head')}
                  cover={badges.get(view.id) ?? null} coverQuiet={!!vial || !!aim} outlook={outlook?.heroId === view.id ? outlook : null} foe={view.side === 'Enemy' ? foeMarks?.get(view.id) ?? null : null}
                  onPick={vial ? (selectable ? pick : null) : open && (view.side === 'Enemy' || alliesAlive > 1) ? pick : null}
                  onTrace={traceable ? traceActor : null} skills={foeSkills.get(view.id) ?? null}
                  onCheck={checkable && view.id === (view.side === 'Enemy' ? targetEnemy : chosenAlly) ? openCheck : null} />
              )
            })}
            {clone && cloned && home && (
              <EchoClone key={clone.key} demo={cloned.demo} slot={cloned.slot} act={shown.cues[cloned.id]?.act ?? null} leaving={clone.leaving}
                {...cloneSpot(home, places.get(clone.aimId ?? ''))} fromX={clone.fromId === null ? home.x : cloneSpot(home, places.get(clone.fromId)).x} />
            )}
            {heroPlace && <KeepStacks place={heroPlace} record={savedRecord(scene)} saved={savedKeeps(scene, shown.step)} traps={shown.traps} names={names} onOpen={openPile} />}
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

        <ComboBadge state={state} combo={comboView(state)} room={comboSpace} stage={stage} />
        <PowerConsole state={state} skills={skills} stage={stage} theme={theme} onSkill={castSkill} onTrace={traceable ? () => setTopic('gauge') : null} />
        <Pile id="draw" count={state.drawPile.length} stage={stage} onOpen={openPile} />
        <Pile id="exhaust" count={state.exhaustPile.length} stage={stage} onOpen={openPile} />
        <Pile id="discard" count={state.discardPile.length} stage={stage} onOpen={openPile} />
        <TurnControls stage={stage} ready={ready} playing={showing} disabled={!myTurn || choosing || cpu || fallen}
          calling={open && !hasPlayableCard(state)} autoReserved={snap.autoReserved} autoRunning={playing === 'auto'}
          advance={advance} onReady={pressReady} onAuto={showAuto(accountId) ? pressAuto : undefined} onSkip={director.skip} />
        <Hand cards={hand} guest={guest} energy={state.energy} stage={stage} arrivals={snap.arrivals} locked={!open} onPlay={playCard} targetAt={targetAt} onAim={aimCard} />
        <Flights flights={shown.flights} state={scene} legend={legend !== null} />

        <PackShelf bag={state.backpack} uses={state.potionUsesThisTurn ?? NO_USES} energy={state.energy} stage={stage} locked={lockedReason} activeId={vial?.id ?? null} flying={flying}
          onOpen={openPack} onUse={drinkVial} mayGrab={mayGrab} actorAt={whoIsAt} onAim={takeAim} onGuest={setGuest} onDrop={dropItem} />
        <div className="kv-turnbar">
          {traceable && <button type="button" className="kv-btn kv-btn--small" {...recordTip} onClick={() => setTopic('all')}>前のターン</button>}
          {loggable && hero && <button type="button" className="kv-btn kv-btn--small" aria-label="行動の記録" {...logTip} onClick={() => setDoer(hero.instanceId)}><span>行動<span>の記録</span></span></button>}
          <p className="kv-turnmark" aria-label={filming ? `ターン ${scene.turn} の行動を見ています` : `ターン ${state.turn}`}><span aria-hidden="true">{filming && <em>再生中</em>}ターン<PixelNumber key={scene.turn} value={scene.turn} /></span></p>
        </div>
        {cpu && participant?.pendingControllerKind !== 'Human' && !showing && !fallen && (
          <button type="button" className="kv-btn kv-btn--key kv-takeback" onClick={() => { if (room) room.onTakeBack(); else director.takeBack() }}>手動に戻す</button>
        )}
        {seats.length > 0 && (
          <PartyStrip seats={seats} onPress={pressSeat} tail={waiting ? <PartyWait trouble={!!room?.notice}>{waiting}</PartyWait> : !room && open && unreadyControllable(state).length > 1 && (
            <button type="button" className="kv-btn kv-btn--small" onClick={readyAll}>全員 READY</button>
          )}>
            {snap.received.length > 0 && (
              <div className="kv-received" role="status">{snap.received.map(item => <p key={item.key} className="kv-thin">{item.text}</p>)}</div>
            )}
          </PartyStrip>
        )}
        {vial && (
          <div className="kv-aimnote kv-thin" role="status">
            <span><b>{vialName}</b>を使う{vialSide === 'Enemy' ? '敵' : '味方'}を選んでください。</span>
            <button type="button" className="kv-btn kv-btn--small" onClick={cancelVial}>やめる</button>
          </div>
        )}

        {flashesEnabled && heroHit?.kind === 'hurt' && <span key={heroHit.key} className="kv-hurt" data-heavy={heroHit.heavy ? 'true' : undefined} aria-hidden="true" />}
        {casting && snap.beat && (casting.id === 'tactical'
          ? <TacticalCutin key={snap.beat.id} characterId={characterId} theme={theme} name={casting.name} stage={stage} ms={snap.beat.realMs} />
          : <UltimateCutin key={snap.beat.id} characterId={characterId} theme={theme} name={casting.name} stage={stage} from={heroPlace ? bodyOf(heroPlace) : null}
              ms={snap.beat.realMs * ULTIMATE_RELEASE_AT / snap.beat.ms} />)}
        {legend?.cardId && <LegendCutin key={legend.id} cardId={legend.cardId} stage={stage} ms={legend.realMs} />}
        <BannerLayer banner={snap.banner} kind={kind} foes={foes.map(view => view.demo.name)} stage={stage} theme={theme} />

        {pile && <PileViewer state={state} tab={pile} onTab={setPile} onClose={() => setPile(null)} />}
        {topic && (
          <RecordWindow record={snap.record} topic={topic} onTopic={setTopic} onClose={closeRecord} state={state} accountId={accountId} stage={stage}
            top={recordTop} whoIsAt={point => whoIsAt(point, 'both')} onTrace={traceLight} />
        )}
        {doer !== null && (
          <ActionLog state={state} scene={scene} names={who} doerId={doer} seat={seat} onDoer={setDoer} onClose={closeLog} projector={projector} stage={stage}
            top={recordTop} whoIsAt={point => whoIsAt(point, 'both')} subscribe={subscribe} called={snap.called} />
        )}
        {checking !== null && (
          <ActorCheck state={state} actorId={checking} names={who} onActor={setChecking} onClose={closeCheck} onReplay={replayFromCheck} subscribe={subscribe} />
        )}
        {(pack || (needsSorting(state.backpack) && myTurn && !snap.busy)) && !vial && (
          <BackpackWindow bag={state.backpack} battle boardSize={stage.compact ? PALM_BOARD.battle : undefined} potionUsesThisTurn={state.potionUsesThisTurn} initialId={pack?.initialId} locked={lockedReason ?? undefined}
            onEdit={director.editPack} onUse={(id) => { const item = state.backpack.items.find(entry => entry.id === id); if (item) drinkVial(item) }}
            onClose={() => setPack(null)} />
        )}
        {choosing && !snap.busy && (
          <ChoiceLayer key={`${state.pendingCardPlay?.cardInstanceId}:${state.pendingCardPlay?.effectIndex}`} state={state} busy={snap.busy}
            onConfirm={ids => director.choose(ids)} />
        )}
        {trouble}
        <Toast key={snap.notice?.key} message={snap.notice?.text ?? null} onDone={director.clearNotice} ms={2200} />
      </section>
    </CardArtHeroProvider>
  )
}
