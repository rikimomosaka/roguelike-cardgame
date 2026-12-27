// 一覧の枠の部品: 見せ方の切り替えと、文書の並び（画像つきのタイル／名前だけの行）。
import { useEffect, useRef, useState } from 'react'
import { key, kinds, title, type Item, type Kind } from './model'
import { pictureOf, type Picture } from './pictures'
import { setListView, useListView } from './listView'

type Docs = ReadonlyMap<string, Item>

/** 見せ方の切り替え。一覧の見出しの右に、いつも出す。 */
export function ViewSwitch() {
  const view = useListView()
  return <span className="seg view" role="group" aria-label="一覧の見せ方">
    <button aria-pressed={view === 'image'} title="ゲームに出る絵と名前で並べます" onClick={() => setListView('image')}>画像</button>
    <button aria-pressed={view === 'names'} title="名前だけを 1 行ずつ並べます" onClick={() => setListView('names')}>名前</button>
  </span>
}

/** 絵 1 枚。絵が無い・読めない時は、仮の表示（「画像なし」）にする。 */
function Thumb({ picture }: { picture: Picture | null }) {
  const [failed, setFailed] = useState<string>()
  if (!picture || failed === picture.src) return <span className="thumb" data-empty="" title="画像なし">画像なし</span>
  return <span className="thumb">
    <img src={picture.src} alt="" loading="lazy" decoding="async" draggable={false} data-fit={picture.fit} data-smooth={picture.smooth || undefined}
      style={picture.at ? { objectPosition: picture.at } : undefined} onError={() => setFailed(picture.src)}/>
  </span>
}

type Props = {
  items: Item[]
  selected: string
  docs: Docs
  /** 全分類から探している（分類の名前を添える）。 */
  mixed: boolean
  /** 名前の下・横に小さく出す字（管理番号か ID）。 */
  sub: (item: Item) => string
  open: (key: string) => void
}

/** 文書の並び。押すと、その文書を選ぶ。 */
export function Rows({ items, selected, docs, mixed, sub, open }: Props) {
  const view = useListView()
  const box = useRef<HTMLDivElement>(null)
  // 見せ方を替えると高さが変わるので、選んでいる文書が見える所へ送る（箱の中だけを動かす）。
  useEffect(() => {
    const el = box.current, chosen = el?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (!el || !chosen) return
    if (chosen.offsetTop < el.scrollTop || chosen.offsetTop + chosen.offsetHeight > el.scrollTop + el.clientHeight)
      el.scrollTop = chosen.offsetTop - (el.clientHeight - chosen.offsetHeight) / 2
  }, [view])
  return <div ref={box} className="rows" data-view={view}>
    {items.map(i => {
      const k = key(i), label = (mixed ? kinds[i.kind as Kind] + ' ' : '') + sub(i), shown = title(i, docs)
      return view === 'image'
        ? <button className="tile" key={k} title={shown + '（' + i.id + '）'} aria-pressed={selected === k} onClick={() => open(k)}>
          <Thumb picture={pictureOf(i, docs)}/>
          {i.successor && <span className="tag">廃止</span>}<span className="name">{shown}</span>
          <small>{label}</small></button>
        : <button className="row" key={k} title={i.id} aria-pressed={selected === k} onClick={() => open(k)}>
          {i.successor && <span className="tag">廃止</span>}<span className="name">{shown}</span>
          <small>{label}</small></button>
    })}
  </div>
}
