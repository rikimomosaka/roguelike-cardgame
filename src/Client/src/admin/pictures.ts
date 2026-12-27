// 一覧に出す絵。分類ごとの絵の引き方を、ここ 1 か所に集める。
// 分類を足す時は、下の pictures に 1 行足す（例: 敵なら actorSheet('enemies', id)、レリックなら relicIcon(id)）。一覧の側は直さない。
// 絵は、ゲームが実際に出す絵と同じ決まり（presentation/assets・v2/world/places）で引く。
import { relicIcon, potionIcon, actorMetrics, actorSheet, pickPortrait, cardArt, cardArtFull, cardOwnerImageId, portrait } from '../presentation/assets'
import { eventPlace, placeOf } from '../v2/world/places'
import { key, type Item } from './model'

/** 一覧のタイルの絵の枠（px）。カードの絵と同じ大きさ。 */
export const PICTURE_BOX = { width: 106, height: 80 } as const

export type Picture = {
  src: string
  /** cover = 枠いっぱいに出す（はみ出す所は切る）。contain = 全体を収める。 */
  fit: 'cover' | 'contain'
  /** 枠より大きい絵を縮めて出す（にじませて縮める）。false はドット絵のまま出す。 */
  smooth: boolean
  /** 切る時に残す所（CSS の object-position）。書かなければ中央。 */
  at?: string
}
type Docs = ReadonlyMap<string, Item>
type Source = (item: Item, docs: Docs) => Picture | null

const text = (value: unknown) => typeof value === 'string' && value ? value : null
/** 「登場・絵」で割り当てた素材。 */
const asset = (item: Item, docs: Docs) => item.art ? docs.get('assets/' + item.art) : undefined
/** 登録した PNG が、枠の 2 倍より大きいか（大きい絵をドット絵のまま縮めると、ざらつく）。 */
const large = (image?: Item) => Number(image?.document.width) > PICTURE_BOX.width * 2 || Number(image?.document.height) > PICTURE_BOX.height * 2

/**
 * ゲームの絵の決まりを、今の候補（下書きを重ねた状態）の割り当てで引く。
 * ゲームの側は、管理画面で割り当てた絵を window.developmentArt から読む（枠の中の実画面 frame.tsx も、候補の割り当てをそこへ置く）。
 * このページの値は「反映済みの開発版」の割り当てなので、引く間だけ候補の値に替えて、すぐ戻す。
 */
function inCandidate<T>(item: Item, docs: Docs, read: () => T): T {
  const page = window.developmentArt
  const own = text(asset(item, docs)?.document.png)
  window.developmentArt = own ? { [key(item)]: own } : {}
  try { return read() } finally { window.developmentArt = page }
}

const actor:Source = (item, docs) => {
  const own = asset(item, docs)
  const png = text(own?.document.png)
  if (png) return {src:png, fit:'contain', smooth:large(own)}
  const kind = item.kind==='characters'?'heroes':item.kind==='units'?'units':'enemies'
  const id = kind==='heroes'?item.id:text(item.document.imageId)
  if (!id || !actorMetrics(kind,id)) return null
  return inCandidate(item,docs,()=>{
    if (kind==='heroes') {
      const face = pickPortrait(id)
      return {src:face.src,fit:'cover',at:'top',smooth:face.hd}
    }
    return {src:actorSheet(kind,id),fit:'contain',smooth:false}
  })
}

const inventory:Source=(item,docs)=>{
  if(item.new && !asset(item,docs)?.document.png)return null
  return {src:inCandidate(item,docs,()=>item.kind==='relics'?relicIcon(item.id):potionIcon(item.id)),fit:'contain',smooth:large(asset(item,docs))}
}
export const pictures: Record<string, Source> = {
  potions:inventory, medicines:inventory, relics:inventory,
  backpacks:()=>({src:relicIcon('wide_backpack'),fit:'contain',smooth:false}),
  recipes:(item,docs)=>{
    const result=docs.get('medicines/'+(item.document.result||item.document.first))
    return result?inventory(result,docs):null
  },
  actStartRelicPools:(item,docs)=>{
    const first=docs.get('relics/'+(item.document.relicIds as string[]|undefined)?.[0])
    return first?inventory(first,docs):null
  },
  characters:actor, enemies:actor, units:actor,
  encounters:(item,docs)=>{
    const first=docs.get('enemies/'+(item.document.enemyIds as string[]|undefined)?.[0])
    return first?actor(first,docs):null
  },
  // カード: 全面の絵（レジェンダリー）→ 割り当てた絵 → カードの絵 → 持ち主の敵の絵。どれも無ければ「画像なし」。
  cards: (item, docs) => {
    const full = cardArtFull(item.id)
    if (full) return { src: full, fit: 'cover', smooth: false, at: '50% 30%' }
    const src = inCandidate(item, docs, () => cardArt(item.id, null, 'character', cardOwnerImageId(item.id)))
    return src ? { src, fit: 'cover', smooth: large(asset(item, docs)) } : null
  },
  // イベント: 場面の背景（割り当てた専用背景 → この画面だけの絵 → 借りている背景 → 同じ名前の背景）。
  events: (item, docs) => {
    const borrowed = text(item.document.backgroundId)
    // 新しいイベントで、専用背景も借りる背景も無ければ、まだ絵は無い（無いファイルを取りに行かない）。
    if (item.new && !item.art && !borrowed) return null
    return { src: inCandidate(item, docs, () => placeOf(eventPlace(item.id, borrowed)).art), fit: 'cover', smooth: true }
  },
  // 素材: 登録した PNG そのもの。
  assets: item => {
    const png = text(item.document.png)
    return png ? { src: png, fit: 'contain', smooth: large(item) } : null
  },
  // 試遊条件: ゲームに出る絵は無いので、試す主人公の顔絵で見分ける。
  presets: item => ({ src: portrait(text(item.document.hero)), fit: 'cover', smooth: false, at: 'top' }),
}

/** 一覧に出す絵。絵の無い文書・引き方を決めていない分類は null（一覧は「画像なし」を出す）。 */
export const pictureOf = (item: Item, docs: Docs): Picture | null => pictures[item.kind]?.(item, docs) ?? null
