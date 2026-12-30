import { useState } from 'react'
import type { ReferenceCatalog } from '../screens/dev/StructuredJsonEditor'
import { Pick } from './Fields'
import { title, type Item } from './model'
import { MAX_SCENE_HP, MAX_SCENE_TURN, scenePresets, type SceneJump } from './sceneJump'

const tiers: Record<string, string> = { Early: '通常（前半）', Late: '通常（後半）', Elite: '強敵', Boss: 'ボス' }
const order = Object.keys(tiers)
const acts = [1, 2, 3]
const drawValue = (s: { draw?: SceneJump['draw'], act?: number }) => '@' + s.draw + ':' + s.act

/** 編成の選択肢を、層と区分ごとに並べる（敵の名前で出す）。文書が届いていない時は、名前の一覧だけ。 */
function groups(refs: ReferenceCatalog, docs?: ReadonlyMap<string, Item>) {
  const list = docs ? [...docs.values()].filter(i => i.kind === 'encounters' && !i.successor) : []
  if (!list.length) return [{ label: '編成', items: (refs.encounters ?? []).map(r => ({ id: r.id, name: r.name })) }]
  const found = new Map<string, { act: number, tier: number, items: { id: string, name: string }[] }>()
  for (const i of list) {
    const act = Number(i.document.act) || 1
    const tier = String(i.document.tier)
    const label = '第' + act + '層・' + (tiers[tier] ?? tier)
    const row = found.get(label) ?? { act, tier: order.indexOf(tier) < 0 ? order.length : order.indexOf(tier), items: [] }
    row.items.push({ id: i.id, name: title(i, docs!) + (i.document.eventOnly ? '（イベント限定）' : '') })
    found.set(label, row)
  }
  return [...found].sort(([, a], [, b]) => a.act - b.act || a.tier - b.tier)
    .map(([label, g]) => ({ label, items: g.items.sort((a, b) => a.id.localeCompare(b.id)) }))
}

export function SceneForm({ refs, docs, hero, busy, start }: {
  refs: ReferenceCatalog, docs?: ReadonlyMap<string, Item>, hero: string, busy: boolean, start: (s: SceneJump) => void
}) {
  const [value, set] = useState<SceneJump>({ heroes: [hero], turn: 1, hp: 0, maxHp: 0, enemyGauge: null })
  const number = (text: string, max: number) => Math.max(0, Math.min(max, Math.floor(Number(text) || 0)))
  const picked = value.draw ? drawValue(value) : value.encounter ?? ''
  const name = (id: string) => refs.characters?.find(r => r.id === id)?.name ?? id
  return <details className="scene">
    <summary>場面へ飛ぶ（開発用・保存しない）</summary>
    <div className="form">
      <div className="picked" role="group" aria-label="よく使う場面">
        {scenePresets.map(p => <button key={p.label} disabled={busy} onClick={() => {
          const next = { ...p.scene, heroes: value.heroes }
          set(next)
          start(next)
        }}>{p.label}</button>)}
      </div>
      <label>編成<select value={picked} onChange={e => {
        const v = e.target.value
        const [draw, act] = v.startsWith('@') ? v.slice(1).split(':') : []
        set(draw ? { ...value, encounter: undefined, draw: draw as SceneJump['draw'], act: Number(act) }
          : { ...value, encounter: v || undefined, draw: undefined, act: undefined })
      }}>
        <option value="">選んでください</option>
        <optgroup label="シードの山から引く">
          {acts.flatMap(act => [
            <option key={'e' + act} value={drawValue({ draw: 'Early', act })}>第{act}層 通常の 1〜2 戦目（前半グループ）</option>,
            <option key={'l' + act} value={drawValue({ draw: 'Late', act })}>第{act}層 通常の 3 戦目から（後半グループ）</option>,
          ])}
        </optgroup>
        {groups(refs, docs).map(g => <optgroup key={g.label} label={g.label}>
          {g.items.map(i => <option key={i.id} value={i.id}>{i.name}（{i.id}）</option>)}
        </optgroup>)}
      </select></label>
      <Pick title="主人公" kind="characters" refs={refs} id={value.heroes[0]} optional={false}
        change={id => set({ ...value, heroes: [id, ...value.heroes.slice(1).filter(h => h !== id)] })}/>
      <div className="picked">
        <Pick title="仲間を追加（4 人まで）" kind="characters" refs={refs} change={id => {
          if (id && value.heroes.length < 4 && !value.heroes.includes(id)) set({ ...value, heroes: [...value.heroes, id] })
        }}/>
        {value.heroes.slice(1).map(id => <button key={id} title={'外す（' + id + '）'}
          onClick={() => set({ ...value, heroes: value.heroes.filter(h => h !== id) })}>{name(id)} ×</button>)}
      </div>
      <label>ターン<input type="number" min={1} max={MAX_SCENE_TURN} value={value.turn}
        onChange={e => set({ ...value, turn: Math.max(1, number(e.target.value, MAX_SCENE_TURN)) })}/></label>
      <label>HP（0 で変えない）<input type="number" min={0} max={MAX_SCENE_HP} value={value.hp}
        onChange={e => set({ ...value, hp: number(e.target.value, MAX_SCENE_HP) })}/></label>
      <label>最大 HP（0 で変えない）<input type="number" min={0} max={MAX_SCENE_HP} value={value.maxHp}
        onChange={e => set({ ...value, maxHp: number(e.target.value, MAX_SCENE_HP) })}/></label>
      <label>敵のゲージ（空欄で変えない）<input type="number" min={0} max={10} value={value.enemyGauge ?? ''}
        onChange={e => set({ ...value, enemyGauge: e.target.value === '' ? null : number(e.target.value, 10) })}/></label>
      <button disabled={busy || !picked} onClick={() => start(value)}>この場面から始める</button>
      <small>主人公は何もせずに READY を押し、選んだターンの始まりまで実際に進めます（敵の山札や周期の技は本物のまま）。
        進める間は主人公の HP を毎ターン満タンに戻し、着いたら指定の HP にします。敵のゲージは、そのターンの行動予約の前に入れます（1 ターン目は 2 ターン目の予約から効きます）。
        シード・デッキ・レリックは「試遊条件」の値を使います。開発サーバーだけで使え、ランは保存しません。</small>
    </div>
  </details>
}
