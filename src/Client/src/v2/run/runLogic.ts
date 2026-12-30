// src/Client/src/v2/run/runLogic.ts
// ランの画面の決まり（どの窓を出すか・どこへ進めるか・地図の並べ方）。画面を持たない純粋関数だけを置く。
// 決まりそのもの（進める条件・報酬の失い方など）は v1 の MapScreen と同じ。
import type { MapDto, MapNodeDto, RunPartyMemberStateDto, RunResultDto, RunSnapshotDto, RunStateDto, TileKind } from '../../api/types'

/** マスに着いた時に開く窓。戦闘は別の画面なので含めない。 */
export type LayerKind = 'relic' | 'event' | 'reward' | 'merchant' | 'rest'
/** 一度閉じた窓（今のマスの印を押せば、また開く）。 */
export type Dismissed = Readonly<Partial<Record<LayerKind, boolean>>>

/** イベントで、カードやレリックを選び終えていない（選ぶまで閉じられない）。 */
export function eventSelectionPending(run: RunStateDto): boolean {
  return !!(run.activeEvent?.pendingCardSelection || run.activeEvent?.pendingRelicSelection)
}

/** 今開く窓。無ければ地図を見ている。 */
export function activeLayer(run: RunStateDto, dismissed: Dismissed): LayerKind | null {
  if (run.activeBattle) return null
  if (run.activeActStartRelicChoice) return dismissed.relic ? null : 'relic'
  const selecting = eventSelectionPending(run)
  if (run.activeEvent && (selecting || !dismissed.event)) return 'event'
  if (run.activeReward && !dismissed.reward) return 'reward'
  if (run.activeMerchant && !dismissed.merchant) return 'merchant'
  if (run.activeRestPending && !dismissed.rest) return 'rest'
  return null
}

/** 今のマスに、開き直せる窓が残っているか。 */
export function canReopenHere(run: RunStateDto | RunPartyMemberStateDto): boolean {
  return !!(run.activeActStartRelicChoice || run.activeEvent || run.activeReward || run.activeMerchant || run.activeRestPending)
}

/** 選び終えるまで先へ進めない物が残っているか。 */
export function requiredChoicePending(run: RunStateDto): boolean {
  return (!!run.activeEvent && run.activeEvent.chosenIndex === null)
    || eventSelectionPending(run)
    || (run.activeRestPending && !run.activeRestCompleted)
    || !!run.activeActStartRelicChoice
}

export function currentNode(snapshot: RunSnapshotDto): MapNodeDto | undefined {
  return snapshot.map.nodes.find(node => node.id === snapshot.run.currentNodeId)
}

/** 層の始まりで、まだ出発点の印に触れていない（触れるとレリックを選べる）。 */
export function canEnterStart(snapshot: RunSnapshotDto): boolean {
  const { run } = snapshot
  const node = currentNode(snapshot)
  return !!node && node.kind === 'Start' && run.progress === 'InProgress'
    && !run.visitedNodeIds.includes(node.id) && !run.activeActStartRelicChoice
}

/** 今のマスから進めるマス。進めない時は空。 */
export function reachableNodeIds(snapshot: RunSnapshotDto): readonly number[] {
  const { run } = snapshot
  const node = currentNode(snapshot)
  if (!node || run.progress !== 'InProgress' || run.activeBattle) return []
  if (!run.visitedNodeIds.includes(node.id) || requiredChoicePending(run)) return []
  return node.outgoingNodeIds
}

/** 地図に出す種類。「？」は、訪れた後か、中身が見えている時だけ本当の種類にする。 */
export function shownKind(node: MapNodeDto, run: RunStateDto): TileKind {
  const resolved = run.unknownResolutions?.[node.id]
  return resolved && (run.visitedNodeIds.includes(node.id) || run.unknownRoomsRevealed) ? resolved : node.kind
}

export function edgeKey(from: number, to: number): string {
  return `${from}>${to}`
}

/** 歩いた道（金の石で描く）。 */
export function travelledEdges(snapshot: RunSnapshotDto): ReadonlySet<string> {
  const visited = new Set(snapshot.run.visitedNodeIds)
  const edges = new Set<string>()
  for (const node of snapshot.map.nodes) {
    if (!visited.has(node.id)) continue
    for (const next of node.outgoingNodeIds) if (visited.has(next)) edges.add(edgeKey(node.id, next))
  }
  return edges
}

// ---------------------------------------------------------------- 地図の並べ方

export type MapPoint = { x: number; y: number }
export type MapBox = { left: number; top: number; width: number; height: number }

/** 地図の列の数。 */
export const MAP_COLUMNS = 5

/**
 * 舞台の中で、地図のマスを並べる範囲（上の帯と、下に並ぶ見出し・凡例を避ける）。
 * 何人かの旅では、いちばん上の段に立つ主人公の頭が、左上の隊の札の下に収まり、出発点で後ろに並ぶ人が、左の端からはみ出さないようにする。
 */
export function mapBox(stage: { width: number; height: number }, party = false): MapBox {
  const [left, top] = party ? [152, 226] : [104, 146]
  return { left, top, width: stage.width - left - 104, height: stage.height - top - 150 }
}

/** マスごとに決まった、小さなずれ（-1〜1）。同じ地図ならいつも同じ。 */
export function nodeJitter(id: number, salt: number): number {
  let h = Math.imul(id + 1, 374761393) ^ Math.imul(salt + 11, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return ((h >>> 0) % 2001) / 1000 - 1
}

/**
 * 左から右へ進む並び。段（row）が横、列（column）が縦になる。
 * ずれも間隔に比例させるので、舞台の大きさが変わっても、どのマスも並べる範囲（box）の同じ割合の所にある（引いた線とずれない。penLines.ts）。
 */
export function layoutMap(map: MapDto, box: MapBox): ReadonlyMap<number, MapPoint> {
  const lastRow = Math.max(1, ...map.nodes.map(node => node.row))
  const stepX = box.width / lastRow
  const stepY = box.height / (MAP_COLUMNS - 1)
  const points = new Map<number, MapPoint>()
  for (const node of map.nodes) {
    const fixed = node.id === map.startNodeId || node.id === map.bossNodeId
    const middle = box.top + box.height / 2
    points.set(node.id, {
      x: Math.round(box.left + (node.row + (fixed ? 0 : nodeJitter(node.id, 1) * 0.12)) * stepX),
      y: Math.round(fixed ? middle : box.top + (node.column + nodeJitter(node.id, 2) * 0.15) * stepY),
    })
  }
  return points
}

// ---------------------------------------------------------------- 応答の見分け

/** 報酬のカードを横 1 列に並べる大きさ。枚数が増えたら、並びが窓からはみ出さない所まで縮める。 */
export function rewardFan(count: number, width = 620, most = 1.66): { scale: number; gap: number } {
  const gap = count > 3 ? 14 : 26
  const fit = (width - gap * Math.max(0, count - 1)) / (Math.max(1, count) * 112)
  return { scale: Math.min(most, Math.floor(fit * 100) / 100), gap }
}

/** 上の帯のレリック 1 個分の幅（32 px + 間 3 px）と、「＋N」のために空ける幅（小さい画面の、2 けたの時）。 */
const RELIC_STEP = 35
const MORE_WIDTH = 68

/** 幅 width の所に、count 個のうち何個を並べるか。並びきらない時は、残りの数を出す「＋N」の場所を空ける。 */
export function relicsShown(count: number, width: number): number {
  const fit = Math.max(1, Math.floor((width + 3) / RELIC_STEP))
  return count <= fit ? count : Math.max(0, Math.floor((width - MORE_WIDTH + 3) / RELIC_STEP))
}

/**
 * 戦闘中、上の帯の真ん中に「TURN N」を出している間の、レリックの並び。字の左に入る分を並べ、残りは字をまたいで右に続ける。
 * row = レリックの並びの左の端と幅、hole = 字が使う幅（左の端・右の端。帯の左の端から）。null なら、字は無い。
 * shown = 出す数（残りは「+N」）、before = 字の左に並べる数、gap = その後ろに空ける幅（字をまたぐ分。0 = またがない）。
 */
export function relicsAround(count: number, row: { left: number; width: number }, hole: { left: number; right: number } | null): { shown: number; before: number; gap: number } {
  const plain = { shown: relicsShown(count, row.width), before: count, gap: 0 }
  if (!hole || row.left + row.width <= hole.left) return plain
  const before = Math.max(0, Math.floor((hole.left - row.left + 3) / RELIC_STEP))
  if (count <= before) return { shown: count, before: count, gap: 0 }
  const gap = Math.max(0, hole.right - (row.left + before * RELIC_STEP))
  const after = relicsShown(count - before, row.left + row.width - hole.right)
  return { shown: before + after, before, gap }
}

export function isRunResult(value: RunSnapshotDto | RunResultDto): value is RunResultDto {
  return 'outcome' in value
}
