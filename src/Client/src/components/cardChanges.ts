import type { CardInstanceDto } from '../api/types'

/**
 * マップ側（イベント・休憩所・商人）でデッキのカードに起きた変更。画面中央の演出（CardChangeReveal）で見せる。
 * 刻印は戦闘と同じ演出が別にあるので、ここでは扱わない。
 */
export type CardChangeKind = 'transform' | 'upgrade' | 'remove' | 'duplicate' | 'gain'

export type CardChange = {
  /** 並べた時の key（デッキの位置など）。 */
  key: string
  /** 変更前のカード（削除・複製では対象のカード）。 */
  before: CardInstanceDto
  /** 変更後のカード（変化先・強化後・複製したカード）。削除では無し。 */
  after: CardInstanceDto | null
}

export type CardChangeSet = { kind: CardChangeKind; changes: CardChange[] }

/**
 * 操作の種類と選んだデッキの位置が分かっている時（イベントのカード選択・休憩所の強化・商人の削除）の変更。
 * 変化・強化は同じ位置が差し替わる。削除は選んだ位置のカードが消える。複製は選んだカードの写しが末尾に付く。
 * 実際に変わらなかった所（強化できない等）は含めない。
 */
export function cardChangesForOperation(
  kind: CardChangeKind,
  deckIndices: readonly number[],
  before: readonly CardInstanceDto[],
  after: readonly CardInstanceDto[],
): CardChangeSet | null {
  const changes: CardChange[] = []
  const sorted = [...deckIndices].sort((a, b) => a - b)
  for (const index of sorted) {
    const card = before[index]
    if (!card) continue
    if (kind === 'transform' || kind === 'upgrade') {
      const next = after.length === before.length ? after[index] : undefined
      if (!next) continue
      const changed = kind === 'transform'
        ? next.id !== card.id
        : next.id === card.id && next.upgraded && !card.upgraded
      if (changed) changes.push({ key: String(index), before: card, after: next })
    } else if (kind === 'remove') {
      if (after.length < before.length) changes.push({ key: String(index), before: card, after: null })
    } else {
      if (after.length > before.length) changes.push({ key: String(index), before: card, after: card })
    }
  }
  return changes.length > 0 ? { kind, changes } : null
}

/**
 * 操作が分からない時（選択肢を選んだだけで起きた変更）に、前後のデッキを比べて変更を推し量る。
 * 枚数が同じ: 種類が替わった所は変化、強化された所は強化（変化があれば変化を優先して見せる）。
 * 枚数が減った: 消えたカードを削除として見せる。
 * 枚数が増えた: 増えたカードを「得た」として見せる（画面中央に現れてデッキへ飛ぶ。複製は選んで行うので cardChangesForOperation で扱う）。
 */
export function inferCardChanges(
  before: readonly CardInstanceDto[],
  after: readonly CardInstanceDto[],
): CardChangeSet | null {
  if (before.length === after.length) {
    const transformed: CardChange[] = []
    const upgraded: CardChange[] = []
    for (let i = 0; i < before.length; i++) {
      if (before[i].id !== after[i].id) {
        transformed.push({ key: String(i), before: before[i], after: after[i] })
      } else if (after[i].upgraded && !before[i].upgraded) {
        upgraded.push({ key: String(i), before: before[i], after: after[i] })
      }
    }
    if (transformed.length > 0) return { kind: 'transform', changes: transformed }
    if (upgraded.length > 0) return { kind: 'upgrade', changes: upgraded }
    return null
  }
  if (after.length < before.length) {
    // 後のデッキに残っている分を差し引いて、消えたカードを順に拾う。
    const remaining = new Map<string, number>()
    for (const card of after) {
      const k = `${card.id}|${card.upgraded ? 1 : 0}`
      remaining.set(k, (remaining.get(k) ?? 0) + 1)
    }
    const removed: CardChange[] = []
    before.forEach((card, i) => {
      const k = `${card.id}|${card.upgraded ? 1 : 0}`
      const left = remaining.get(k) ?? 0
      if (left > 0) remaining.set(k, left - 1)
      else removed.push({ key: String(i), before: card, after: null })
    })
    return removed.length > 0 ? { kind: 'remove', changes: removed } : null
  }
  // 前のデッキにあった分を差し引いて、増えたカードを順に拾う。
  const had = new Map<string, number>()
  for (const card of before) {
    const k = `${card.id}|${card.upgraded ? 1 : 0}`
    had.set(k, (had.get(k) ?? 0) + 1)
  }
  const gained: CardChange[] = []
  after.forEach((card, i) => {
    const k = `${card.id}|${card.upgraded ? 1 : 0}`
    const left = had.get(k) ?? 0
    if (left > 0) had.set(k, left - 1)
    else gained.push({ key: String(i), before: card, after: card })
  })
  return gained.length > 0 ? { kind: 'gain', changes: gained } : null
}
