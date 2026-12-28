// src/Client/src/v2/screens/codex/Shelf.tsx
// 図鑑の棚の部品: 1 ます（出会っていない物は「？」のまま）と、棚の上で探す・絞る所。
import type { ReactNode } from 'react'
import type { Find, Met } from './codexModel'

type Props = {
  name: string
  known: boolean
  selected: boolean
  /** 縁の色（ボスは赤、強敵は金）。 */
  tone?: 'boss' | 'elite'
  /** レアリティ（レリック・消耗品）。ますの地の色になる。 */
  rarity?: string
  /** まだ出会っていない時に、「？」ではなく、絵の黒い影を出す（エネミーの棚。影は、出会った後の絵と同じ位置・同じ大きさ）。 */
  shadow?: boolean
  onPick: () => void
  children: ReactNode
}

export function Shelf({ name, known, selected, tone, rarity, shadow = false, onPick, children }: Props) {
  return (
    <button type="button" className="kv-niche" aria-pressed={selected} aria-label={known ? name : 'まだ出会っていない'} title={known ? name : undefined}
      data-known={known ? 'true' : undefined} data-unmet={!known && shadow ? 'true' : undefined} data-tone={tone} data-rarity={rarity} disabled={!known} onClick={onPick}>
      {known || shadow ? children : <span aria-hidden="true">？</span>}
    </button>
  )
}

/** 出会った物だけ・まだの物だけ（もう一度押すと、両方）。 */
export function MetToggle({ met, onChange }: { met: Met | null; onChange: (next: Met | null) => void }) {
  return (
    <div className="kv-toggle" role="group" aria-label="出会ったかで絞る">
      <button type="button" aria-pressed={met === 'met'} onClick={() => onChange(met === 'met' ? null : 'met')}>出会った</button>
      <button type="button" aria-pressed={met === 'unmet'} onClick={() => onChange(met === 'unmet' ? null : 'unmet')}>まだ</button>
    </div>
  )
}

/**
 * 棚の上の、探す欄。children は、その棚だけの絞り方。
 * metToggle = 「出会った」「まだ」で絞るボタンを出すか。ユニットの棚では出さない（出会っていないユニットは、黒い影で並ぶ。2026-12-27〜）。
 */
export function Finder({ label, find, onChange, metToggle = true, children }: { label: string; find: Find; onChange: (next: Find) => void; metToggle?: boolean; children?: ReactNode }) {
  return (
    <div className="kv-finder" role="search" aria-label={label}>
      <input type="search" className="kv-input" value={find.query} placeholder="名前や効果" aria-label={`${label}を探す`}
        onChange={event => onChange({ ...find, query: event.target.value })} />
      {metToggle && <MetToggle met={find.met} onChange={met => onChange({ ...find, met })} />}
      {children}
    </div>
  )
}

export const NoneFound = () => <p className="kv-rack__none">当てはまる物はありません。</p>
