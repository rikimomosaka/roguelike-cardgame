// カードを大きく見て探す窓。図鑑と同じカード 1 枚の姿で並べ、絞り込み・並び替えて、押すとそのカードの編集を開く（編集は、いつもの編集欄）。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Card } from '../components/Card'
import { CARD_TYPES, RARITIES } from '../v2/screens/codex/codexModel'
import { CLASSES, NO_FINDER, PAGE, POOLS, SORTS, costsOf, finderCards, findCards, pageOf, type Finder, type FinderCard } from './finderModel'
import { title, type Item, type Preview } from './model'

/** カードの倍率（112×157 の何倍で出すか）。 */
const SCALE = 1.5

/** 絞り込みの欄。空 = すべて。 */
function Choice({ label, value, options, onChange }: {
  label: string, value: string, options: readonly { id: string, label: string }[], onChange: (next: string) => void
}) {
  return <label>{label}<select value={value} data-on={value ? '' : undefined} onChange={e => onChange(e.target.value)}>
    <option value="">すべて</option>
    {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
  </select></label>
}

function Face({ card, chosen, pick }: { card: FinderCard, chosen: boolean, pick: () => void }) {
  const { face } = card
  return <button className="finder-card" aria-pressed={chosen} aria-label={face.name + '（' + (card.code || card.id) + '）を編集'} title={card.id} onClick={pick}>
    <span className="kv-cardslot" style={{ '--kv-card-scale': SCALE } as CSSProperties}>
      <Card name={face.name} cost={face.cost} type={face.type} rarity={face.rarity} poolClass={face.poolClass} cardId={card.id}
        description={face.description} upgradedDescription={face.upgradedDescription} detailsDisabled ariaHidden
        art={card.art ? <img src={card.art} alt="" draggable={false}/> : undefined}/>
    </span>
    <span className="finder-card__foot"><small>{card.code || card.id}</small>
      {card.draft && <span className="tag" data-on="true">作業中</span>}{card.retired && <span className="tag">廃止</span>}</span>
  </button>
}

type Props = {
  docs: ReadonlyMap<string, Item>
  cards: Preview['cards'] | undefined
  /** 作業中（下書き）の文書。 */
  drafts: readonly Item[]
  selected: string
  /** 前に閉じた時の続き。 */
  start: Finder
  /** 窓を閉じる。picked = 編集を開くカード（書かなければ、閉じるだけ）。 */
  leave: (finder: Finder, picked?: string) => void
}

export function CardFinder({ docs, cards, drafts, selected, start, leave }: Props) {
  // 絞り込みはこの窓だけで持つ（1 字打つたびに、後ろの管理画面ごと描き直さない）。閉じる時に渡して、次に開いた時の続きにする。
  const [finder, change] = useState(start)
  const all = useMemo(() => finderCards(docs, cards, drafts), [docs, cards, drafts])
  const found = useMemo(() => findCards(all, finder), [all, finder])
  const { shown, page, pages } = pageOf(found, finder.page)
  const people = useMemo(() => [...docs.values()].filter(item => item.kind === 'characters' && !item.successor).map(item => ({ id: item.id, label: title(item, docs) })), [docs])
  const costs = useMemo(() => costsOf(all).map(id => ({ id, label: id === 'X' ? 'なし（X）' : id })), [all])
  // 絞り込み・並びを変えたら、最初の頁から見せる。
  const set = (part: Partial<Finder>) => change({ ...finder, page: 0, ...part })
  const box = useRef<HTMLDivElement>(null)
  // 頁・絞り込みを替えたら上から見せる。選んでいるカードがその頁にある時（編集から戻った時など）は、そこまで送る。
  useEffect(() => {
    const el = box.current
    if (!el) return
    const chosen = el.querySelector<HTMLElement>('[aria-pressed=true]')
    el.scrollTop = chosen ? Math.max(0, chosen.offsetTop - (el.clientHeight - chosen.offsetHeight) / 2) : 0
  }, [finder])
  return <div className="finder" role="dialog" aria-modal="true" aria-label="カードを探す"
    onKeyDown={e => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) leave(finder) }}>
    <header className="bar">
      <strong>カードを探す</strong>
      <span className="chip" aria-live="polite">{found.length} / {all.length} 枚</span>
      <span className="grow"/>
      <span className="finder-pages" role="group" aria-label="頁">
        <button disabled={page === 0} onClick={() => change({ ...finder, page: page - 1 })}>← 前の {PAGE} 枚</button>
        <span>{page + 1} / {pages} 頁</span>
        <button disabled={page >= pages - 1} onClick={() => change({ ...finder, page: page + 1 })}>次の {PAGE} 枚 →</button>
      </span>
      <button title="Esc でも戻れます" onClick={() => leave(finder)}>閉じる</button>
    </header>
    <div className="finder-filter">
      <label>名前・ID・番号<input autoFocus type="search" value={finder.name} onChange={e => set({ name: e.target.value })}/></label>
      <label>キーワード・効果文<input type="search" placeholder="例: 終撃 アタック" title="空白で区切ると、全部を含むカードを探します" value={finder.text} onChange={e => set({ text: e.target.value })}/></label>
      <Choice label="クラス" value={finder.klass} options={CLASSES} onChange={klass => set({ klass })}/>
      <Choice label="キャラ" value={finder.hero} options={people} onChange={hero => set({ hero })}/>
      <Choice label="プール" value={finder.pool} options={POOLS} onChange={pool => set({ pool: pool as Finder['pool'] })}/>
      <Choice label="レアリティ" value={finder.rarity} options={RARITIES} onChange={rarity => set({ rarity: rarity as Finder['rarity'] })}/>
      <Choice label="タイプ" value={finder.type} options={CARD_TYPES} onChange={type => set({ type: type as Finder['type'] })}/>
      <Choice label="コスト" value={finder.cost} options={costs} onChange={cost => set({ cost })}/>
      <div className="finder-sort">
        <label>並び順<select value={finder.sort} onChange={e => set({ sort: e.target.value as Finder['sort'] })}>
          {SORTS.map(sort => <option key={sort.id} value={sort.id}>{sort.label}</option>)}
        </select></label>
        <button aria-pressed={finder.down} onClick={() => set({ down: !finder.down })}>逆順</button>
      </div>
      <button onClick={() => change({ ...NO_FINDER, sort: finder.sort, down: finder.down })}>絞り込みを解除</button>
    </div>
    <div ref={box} className="finder-cards">
      {shown.map(card => <Face key={card.key} card={card} chosen={card.key === selected} pick={() => leave(finder, card.key)}/>)}
      {found.length === 0 && <p className="empty">当てはまるカードはありません。</p>}
    </div>
  </div>
}
