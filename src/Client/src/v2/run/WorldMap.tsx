// src/Client/src/v2/run/WorldMap.tsx
// 層の地図。その層の風景の上を、左から右へ旅をする。1 層がまるごと 1 画面に入る（スクロールしない）。
// 次に行ける印だけが大きく、主人公は今のマスに立っている。歩く時は、飛び石の道をなぞって進む。
// 層の始まりでは、主人公は出発点の少し左で待ち、出発点を押すと、そこへ歩いてから旅が始まる。
// 何人かの旅では、見ている人を先頭に、列になって歩く。ルームでは、行き先の票・押した位置のピン・みんなの線が重なる。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { MapNodeDto, RunSnapshotDto, TileKind } from '../../api/types'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { usePresentationSettings } from '../../presentation'
import { mapIcon } from '../../presentation/assets'
import { actScenery } from '../../presentation/actScenery'
import { inKyoshoku } from '../../presentation/kyoshokuScene'
import { fieldIcon, fieldView } from '../battle/battleField'
import { toStage } from '../battle/grip'
import { NODE_ICON, NODE_NAME } from '../ui/labels'
import { Pins, type Pin } from '../ui/Pins'
import { PixelHero } from '../ui/PixelHero'
import { stageNow, useStageSize } from '../ui/useStageSize'
import { MapRoads } from './MapRoads'
import type { Voter } from './party'
import { PenLayer } from './PenLayer'
import { chartOf, type PenDesk } from './penLines'
import { roadAt, WALK_MS, type Road, type RoadState } from './roads'
import { canEnterStart, canReopenHere, currentNode, edgeKey, layoutMap, mapBox, reachableNodeIds, shownKind, travelledEdges, type MapPoint } from './runLogic'
import { Voters } from './Voters'

const LEGEND: Readonly<Record<string, string>> = {
  Start: '各層の出発点です。最初にレリックを選びます。',
  Enemy: '戦闘に勝利すると、ゴールドやカードなどの報酬を獲得できます。',
  Elite: '通常よりも手ごわい敵と戦います。残りHPとデッキを確認して挑みましょう。',
  Rest: 'HPを回復するか、カードを強化するかを選べます。',
  Merchant: 'ゴールドでカードやレリックなどを購入できます。',
  Treasure: '宝箱を開けてレリックを入手できます。',
  Event: '選択肢によって結果が変わります。得られるものと失うものを確認しましょう。',
  Unknown: '通常は移動するまで何が起こるか分からないマスです。',
  Boss: '層の最後に待ち受ける敵です。最終層のボスを倒して帰還するとクリアです。',
}
const LEGEND_ORDER: readonly TileKind[] = ['Enemy', 'Elite', 'Rest', 'Merchant', 'Treasure', 'Event', 'Unknown', 'Boss']

type NodeState = 'here' | 'next' | 'past' | 'missed' | 'ahead'

const STATE_LABEL: Readonly<Record<NodeState, string>> = {
  here: '今いる場所', next: '進める', past: '通った', missed: '通り過ぎた', ahead: 'この先',
}

/** 印の半径（道の端を空ける長さ）。 */
const GAP: Readonly<Record<NodeState, number>> = { here: 26, next: 36, past: 20, missed: 18, ahead: 20 }
const BOSS_GAP = 40
const START_GAP = 38
/** 票を入れた印のまわりでは、その人のピンを出さない（同じ顔が 2 つ並ぶ）。 */
const PIN_CLEAR = 60

type NodeProps = {
  node: MapNodeDto
  kind: TileKind
  name: string
  state: NodeState
  at: MapPoint
  boss: boolean
  /** まだ触れていない出発点（次に押す所）。 */
  start: boolean
  active: boolean
  /** ここへ行く票を入れた人（ルーム）。 */
  voters?: readonly Voter[]
  /** 歩いている間・ペンを持っている間は、説明を出さない。 */
  quiet: boolean
  onPress: () => void
  onHover: (id: number | null) => void
}

function MapNode({ node, kind, name, state, at, boss, start, active, voters, quiet, onPress, onHover }: NodeProps) {
  const label = start ? 'ここから出発' : STATE_LABEL[state]
  // 戦いの場（雷雨など）が、入る前に分かるマス。もう通ったマスには出さない。
  const field = useMemo(() => node.fieldId && (state === 'next' || state === 'ahead') ? fieldView(node.fieldId) : null, [node.fieldId, state])
  const mark = field && fieldIcon(field.known)
  const content = useMemo<TooltipContent>(() => ({
    name, statusLine: label, desc: [LEGEND[kind], field && `場「${field.name}」:\n${field.desc}`].filter(Boolean).join('\n'),
  }), [field, kind, label, name])
  const tip = useTooltipTarget(quiet ? null : content)
  const votes = voters?.length ? `・票 ${voters.map(voter => voter.name).join('、')}` : ''
  return (
    <button
      type="button"
      className="kv-node"
      data-kind={kind}
      data-state={state}
      data-boss={boss ? 'true' : undefined}
      data-start={start ? 'true' : undefined}
      data-node-id={node.id}
      aria-disabled={active ? undefined : true}
      aria-current={state === 'here' ? 'location' : undefined}
      aria-label={`${name}（${node.row + 1}段目・${label}${field ? `・${field.name}` : ''}${votes}）`}
      tabIndex={active ? 0 : -1}
      style={{ left: at.x, top: at.y }}
      {...tip}
      onPointerEnter={() => onHover(node.id)}
      onPointerLeave={() => onHover(null)}
      onClick={() => { if (active) onPress() }}
    >
      <span className="kv-node__glow" aria-hidden="true" />
      <img src={mapIcon(NODE_ICON[kind] ?? 'unknown')} alt="" draggable={false} />
      {mark && <span className="kv-node__field" data-field={field?.known} aria-hidden="true"><img src={mark} alt="" draggable={false} /></span>}
      <Voters who={voters} />
    </button>
  )
}

/** 列の、1 人ずつのずれ（後ろの人ほど、左へ・少し奥へ）と、歩き出しの遅れ。 */
const APART = { x: 30, y: 3, ms: 70 } as const
/** 出発の前に待つ所: 出発点の印から左へこれだけ。edge = 列のいちばん後ろの人が、舞台の左の端から離れる長さ。 */
const ASIDE = { x: 58, edge: 32 } as const
/** 出発点へ歩く長さ（ms）と、始められなかった時に、元の所へ戻るまでの間。 */
export const STEP_IN_MS = 460
const STEP_BACK_MS = 400

/** 地図の上の主人公。マスが変わったら、道をなぞって歩く。order = 列の何番目か（0 = 先頭）。aside = 出発点の少し左で待つ。 */
function Traveller({ heroId, order, count, nodeId, points, aside }: { heroId: string; order: number; count: number; nodeId: number; points: ReadonlyMap<number, MapPoint>; aside: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const lastRef = useRef({ nodeId, aside })
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const standing = (id: number, waits: boolean) => {
    const at = points.get(id)
    return at && { x: at.x - (waits ? ASIDE.x : 0), y: at.y }
  }
  const at = standing(nodeId, aside)
  useLayoutEffect(() => {
    const before = lastRef.current
    lastRef.current = { nodeId, aside }
    const from = standing(before.nodeId, before.aside)
    const to = standing(nodeId, aside)
    const travels = before.nodeId !== nodeId
    if ((!travels && before.aside === aside) || !from || !to || level === 'off' || !ref.current?.animate) return
    // 1 マスを 3 歩で跳ねて進む。出発点へは 2 歩。
    const [paces, ms] = travels ? [3, WALK_MS - 20] : [2, STEP_IN_MS - 40]
    const steps = 16
    const frames = Array.from({ length: steps + 1 }, (_, i) => {
      const u = i / steps
      const spot = travels ? roadAt(from, to, before.nodeId * 31 + nodeId, u) : { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u }
      const hop = level === 'full' ? Math.abs(Math.sin(u * Math.PI * paces)) * 9 : 0
      return { transform: `translate(${Math.round(spot.x)}px, ${Math.round(spot.y - hop)}px)` }
    })
    const delay = order * APART.ms
    const walk = ref.current.animate(frames, { duration: Math.max(120, ms - delay), delay, easing: 'linear', fill: 'backwards' })
    return () => walk.cancel()
    // 歩いている間に列の順が替わっても、歩き直さない。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aside, level, nodeId, points])
  if (!at) return null
  // 左の端に近い所では、列を詰める。
  const apart = Math.min(APART.x, Math.max(12, (at.x - ASIDE.edge) / Math.max(1, count - 1)))
  return (
    <div ref={ref} className="kv-marker" style={{ transform: `translate(${at.x}px, ${at.y}px)`, zIndex: -order }} aria-hidden="true">
      <PixelHero id={heroId} scale={1} style={{ left: Math.round(-order * apart), top: 14 - order * APART.y }} />
    </div>
  )
}

type Props = {
  snapshot: RunSnapshotDto
  /** 命令の返事を待っている・窓を開いている間は押せない。 */
  locked: boolean
  /** 着いた印へ歩いている間。 */
  travelling: boolean
  /** 受け取っていない報酬がある（行き先を選ぶと失う）。 */
  losesReward: boolean
  onMove: (nodeId: number) => void
  onEnterStart: () => void
  onReopen: () => void
  /** 戦い・場面の途中で、眺めるためだけに開いた地図（この先の道だけを光らせ、下に戻るボタンを出す）。 */
  peek?: { label: string; onBack: () => void }
  /** 線を引けるペン（チュートリアルの地図には無い）。 */
  pen?: PenDesk
  /** 何人かの旅: 列になって歩く人たち（見ている人が先頭）。 */
  band?: readonly { id: string; characterId: string }[]
  /** まだ選び終えていない人がいて、行き先を選べない。 */
  held?: boolean
  /** 行き先のほかに言うこと（無ければ、決まった案内を出す）。 */
  say?: { text: string; warn?: boolean } | null
  /** ルーム: マス → 票を入れた人。 */
  voters?: ReadonlyMap<number, readonly Voter[]>
  /** ルーム: みんなが押した位置（座標は penLines.ts の chartOf）と、押した時の知らせ。 */
  pins?: readonly Pin[]
  onPin?: (x: number, y: number) => void
}

export function WorldMap({ snapshot, locked, travelling, losesReward, onMove, onEnterStart, onReopen, peek, pen, band, held = false, say = null, voters, pins, onPin }: Props) {
  const { run, map } = snapshot
  const scenery = actScenery(run)
  const nodeName = (kind: TileKind) => scenery?.labels[kind] ?? NODE_NAME[kind] ?? kind
  const size = useStageSize()
  const [hovered, setHovered] = useState<number | null>(null)
  const party = (band?.length ?? 1) > 1
  const box = useMemo(() => mapBox(size, party), [party, size])
  const points = useMemo(() => layoutMap(map, box), [box, map])
  const chart = useMemo(() => chartOf(map, box), [box, map])
  const peeking = !!peek
  /** ペンを持っている（マスは選べない）。途中で開いた地図を閉じたら、置いたことにする。 */
  const [writing, setWriting] = useState(false)
  const [side, setSide] = useState(peeking)
  if (side !== peeking) {
    setSide(peeking)
    setWriting(false)
  }
  const reachable = useMemo(
    () => new Set(peeking ? currentNode(snapshot)?.outgoingNodeIds : held ? [] : reachableNodeIds(snapshot)), [held, peeking, snapshot],
  )
  const here = currentNode(snapshot)
  const enterStart = canEnterStart(snapshot)
  const reopen = canReopenHere(run)
  /** 出発点を押した後: 歩いている（walk）・着いて、旅が始まるのを待っている（there）。 */
  const [setting, setSetting] = useState<'walk' | 'there' | null>(null)
  if (setting !== null && !enterStart) setSetting(null)
  const { effectiveMotionLevel: level } = usePresentationSettings()
  const enterRef = useRef(onEnterStart)
  useEffect(() => { enterRef.current = onEnterStart })
  useEffect(() => {
    if (setting !== 'walk') return
    const timer = window.setTimeout(() => {
      setSetting('there')
      enterRef.current()
    }, level === 'off' ? 0 : STEP_IN_MS)
    return () => window.clearTimeout(timer)
  }, [level, setting])
  // 始められなかった時（通信の失敗など）は、元の所へ戻って、もう一度押せるようにする。
  useEffect(() => {
    if (setting !== 'there' || locked) return
    const timer = window.setTimeout(() => setSetting(null), STEP_BACK_MS)
    return () => window.clearTimeout(timer)
  }, [locked, setting])
  const currentRow = here?.row ?? 0
  const bossRow = map.nodes.find(node => node.id === map.bossNodeId)?.row ?? currentRow

  const states = useMemo(() => {
    const visited = new Set(run.visitedNodeIds)
    return new Map(map.nodes.map((node): [number, NodeState] => [node.id,
      node.id === run.currentNodeId ? 'here' : reachable.has(node.id) ? 'next' : visited.has(node.id) ? 'past' : node.row <= currentRow ? 'missed' : 'ahead',
    ]))
  }, [currentRow, map.nodes, reachable, run.currentNodeId, run.visitedNodeIds])

  const roads = useMemo<Road[]>(() => {
    const walked = travelledEdges(snapshot)
    return map.nodes.flatMap(node => node.outgoingNodeIds.flatMap(next => {
      const from = points.get(node.id)
      const to = points.get(next)
      if (!from || !to) return []
      const key = edgeKey(node.id, next)
      const open = node.id === run.currentNodeId && reachable.has(next)
      const lost = node.row < currentRow || (node.row === currentRow && node.id !== run.currentNodeId)
      const state: RoadState = walked.has(key) ? 'walked' : open ? (hovered === next ? 'hot' : 'open') : lost ? 'lost' : 'ahead'
      const gap = (id: number) => id === map.bossNodeId ? BOSS_GAP : enterStart && id === run.currentNodeId ? START_GAP : GAP[states.get(id) ?? 'ahead']
      return [{ key, from, to, gaps: [gap(node.id), gap(next)] as const, seed: node.id * 31 + next, state }]
    }))
  }, [currentRow, enterStart, hovered, map.bossNodeId, map.nodes, points, reachable, run.currentNodeId, snapshot, states])

  // 行けなくなった印の上にカーソルが残っていても、道を光らせない。
  useEffect(() => () => setHovered(null), [run.currentNodeId])

  const hint = writing ? { text: 'もう一度「ペン」を押すと、マスを選べます' }
    : enterStart ? { text: `光っている${nodeName('Start')}を選ぶと、旅が始まります` }
      : (reachable.size > 0 || held) && say ? say
        : reachable.size > 0 ? losesReward ? { text: '行き先を選ぶと、未受取の報酬を失います。', warn: true } : { text: '次の行き先を選びます' }
          : { text: reopen ? '今いる場所を選ぶと、もう一度開けます' : '' }
  const left = bossRow - currentRow

  const shownPins = useMemo(() => pins?.map(pin => ({ ...pin, ...chart.read(pin.x, pin.y) }))
    .filter(pin => ![...voters ?? []].some(([id, who]) => {
      const spot = points.get(id)
      return spot && who.some(voter => voter.id === pin.id) && Math.hypot(spot.x - pin.x, spot.y - pin.y) < PIN_CLEAR
    })), [chart, pins, points, voters])
  function pointOut(event: ReactPointerEvent<HTMLDivElement>) {
    if (!onPin || event.button !== 0 || writing || !(event.target instanceof Element) || event.target.closest('.kv-pen, .kv-map__foot button')) return
    onPin(...chart.write(toStage(event, event.currentTarget, stageNow())))
  }

  return (
    <div className="kv-map" data-act={run.currentAct} data-map={inKyoshoku(run, map) ? 'neon_capital' : scenery?.map} data-locked={locked ? 'true' : undefined} data-writing={writing ? 'true' : undefined} onPointerDownCapture={pointOut}>
      <MapRoads roads={roads} />
      {map.nodes.map(node => {
        const at = points.get(node.id)
        const kind = shownKind(node, run)
        if (!at) return null
        const state = states.get(node.id) ?? 'ahead'
        const active = !locked && !writing && setting === null && (state === 'next' || (state === 'here' && (enterStart || reopen)))
        return (
          <MapNode key={node.id} node={node} kind={kind} name={nodeName(kind)} state={state} at={at}
            boss={node.id === map.bossNodeId} start={enterStart && state === 'here' && !peeking} active={active} voters={voters?.get(node.id)} quiet={travelling || writing || setting !== null}
            onHover={setHovered}
            onPress={() => {
              if (state === 'next') onMove(node.id)
              else if (enterStart) setSetting('walk')
              else onReopen()
            }} />
        )
      })}
      {here && (
        <div className="kv-walkers">
          {(band ?? [{ id: 'me', characterId: run.characterId }]).map((walker, order, { length }) => (
            <Traveller key={walker.id} heroId={walker.characterId} order={order} count={length} nodeId={here.id} points={points} aside={enterStart && setting === null} />
          ))}
        </div>
      )}
      {shownPins && <Pins pins={shownPins} />}
      <header className="kv-map__where">
        <h1 className="kv-ribbon">第{run.currentAct}層{scenery && <>&#x3000;{run.firstAct?.name}</>}</h1>
        <p>{left > 0 ? <>ボスまで あと <b className="kv-num">{left}</b> マス</> : 'ここがボスの間'}</p>
      </header>
      <footer className="kv-map__foot">
        {peek
          ? <button type="button" className="kv-btn kv-btn--key kv-map__back" onClick={peek.onBack}>{peek.label}</button>
          : <p className="kv-map__hint" data-warn={hint.warn && !locked ? 'true' : undefined} role="status">{locked ? '' : hint.text}</p>}
        <ul className="kv-map__legend" aria-label="印の意味">
          {LEGEND_ORDER.map(kind => (
            <li key={kind}><img src={mapIcon(NODE_ICON[kind])} alt="" draggable={false} width={32} height={32} />{nodeName(kind)}</li>
          ))}
        </ul>
      </footer>
      {!!run.pendingBattleEffects?.length && (
        <p className="kv-map__omen kv-thin"><i className="kv-gem" data-tone="ruby" />次の戦闘：{run.pendingBattleEffects.join('、')}</p>
      )}
      {pen && <PenLayer desk={pen} map={map} box={box} act={run.currentAct} writing={writing} onWriting={setWriting} onLeave={peek?.onBack} />}
    </div>
  )
}
