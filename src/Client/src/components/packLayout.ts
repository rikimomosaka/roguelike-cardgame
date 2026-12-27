import type { BackpackDto, PackItem, PackPosition } from '../api/types'

export const emptyPack: BackpackDto = { width: 3, height: 3, items: [] }

export function needsSorting(bag?: BackpackDto) {
  return bag?.items.some(i => !i.position || i.origin !== 'Stored') ?? false
}

export function cells(item: Pick<PackItem, 'shape'>, pos: PackPosition) {
  return item.shape.split('/').reverse().flatMap((row, dy) =>
    [...row].flatMap((v, dx) => v === '#' ? [{ x: pos.x + dx, y: pos.y + dy }] : []))
}

export function occupiedCellCount(bag: BackpackDto) {
  return bag.items.reduce((n, i) =>
    n + (i.position ? cells(i, i.position).length : 0), 0)
}

export function fits(bag: BackpackDto, item: Pick<PackItem, 'id' | 'shape'>, pos: PackPosition) {
  const other = bag.items.flatMap(i => i.position && i.id !== item.id ? cells(i, i.position) : [])
  return cells(item, pos).every(p => p.x >= 0 && p.y >= 0 && p.x < bag.width && p.y < bag.height
    && !other.some(c => c.x === p.x && c.y === p.y))
}

export function canFit(bag: BackpackDto, shape: string) {
  for (let y = 0; y < bag.height; y++) {
    for (let x = 0; x < bag.width; x++) {
      if (fits(bag, { id: -1, shape }, { x, y })) return true
    }
  }
  return false
}

export const canFitBottle = (bag: BackpackDto) => canFit(bag, '#/#')
