import type { DevContentMeta, DevContentSummary } from '../api/devContent'
import type { CardCatalog, PotionCatalog } from '../api/catalog'
import { cardDescPlainText } from '../components/CardDesc'
import type { BrewableSummary } from '../screens/dev/StructuredJsonEditor'

export const kinds = { cards: 'カード', events: 'イベント', assets: '素材', presets: '試遊条件',
  characters: 'キャラ', enemies: '敵', encounters: '敵編成', units: '召喚',
  relics: 'レリック', potions: '消耗品', actStartRelicPools: '開始レリック', medicines: '専用薬', recipes: '調合', backpacks: '盤面' }
export const inventoryDocument = (kind:string) => ['relics','potions','actStartRelicPools','medicines','recipes','backpacks'].includes(kind)
export const actorKinds = ['characters','enemies','encounters','units']
export const actorDocument = (kind:string) => actorKinds.includes(kind)
export type Kind = keyof typeof kinds
export type Doc = Record<string, unknown>
export type Item = {
  kind: string, id: string, document: Doc, new: boolean, publish: boolean,
  variants?: Record<string,string>|null, successor?: string | null, art?: string | null, owner?: string | null, group?: string | null
}
export type Version = { number: number, reason: string, at: string, items: Item[] }
export type Work = {
  revision: string, sourceChanged?:boolean, originals: Item[], draft: Item[], history: Version[], overrides: number, environment: string
}
export type Loaded = { work: Work, meta: DevContentMeta }
declare global { interface Window { developmentArt?: Record<string,string> } }
export type Preview = { inventory?:string[], reserved?:string[], startingPools?:Record<string,string[]>, ordinaryRelics?:string[], bestiary:import('../api/types').BestiaryDto, selectable:string[], catalogs:Record<string,unknown>, cards: CardCatalog, art: Record<string,string>, before: Record<string,number>, after: Record<string,number> }
export const key = (item: Item) => item.kind + '/' + item.id
export const name = (item: Item) => String(item.document.name || item.id)
/**
 * 一覧・見出しに出す名前。名前を付けていない敵編成は、ID の代わりに敵の名前を並べる（同じ敵は「×2」）。
 * 組込の編成には名前が無いので、ID のままだと一覧が見分けられない。
 */
export function title(item: Item, docs: ReadonlyMap<string, Item>) {
  if(item.kind==='actStartRelicPools')return '第'+item.document.act+'層の開始レリック'
  const ids = item.kind === 'encounters' && !item.document.name ? item.document.enemyIds : null
  if (!Array.isArray(ids) || !ids.length) return name(item)
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(String(id), (counts.get(String(id)) ?? 0) + 1)
  return [...counts].map(([id, n]) => {
    const enemy = docs.get('enemies/' + id)
    return (enemy ? name(enemy) : id) + (n > 1 ? ' ×' + n : '')
  }).join('・')
}
/**
 * プレビューの枠に出せるか。入力が未完成の間は、サーバーが返す候補にその文書がまだ入っていない（枠に出しても何も映らない）。
 * 登場人物の表示は、サーバーが返す図鑑の内容（bestiary）を使う。段階 4 より前のサーバーは返さないので、その間は出さない。
 */
export function previewable(item: Item, preview: Preview) {
  if (item.kind === 'assets') return false
  if (item.kind === 'cards') return !!preview.cards[item.id]
  if(inventoryDocument(item.kind))return preview.inventory?.includes(key(item)) ?? false
  if (!actorDocument(item.kind)) return true
  if (!preview.bestiary) return false
  const listed = item.kind === 'encounters' ? undefined : preview.catalogs[item.kind] as Record<string, unknown> | undefined
  return !listed || item.id in listed
}
/** 失敗の理由を、そのまま画面に出せる文にする（"Error: " を付けない）。 */
export const reason = (e: unknown) => e instanceof Error ? e.message : String(e)
const mention = /(cards|events|assets|presets|characters|enemies|encounters|units|relics|potions|actStartRelicPools|medicines|recipes|backpacks)\/[a-z][a-z0-9_-]*/g
/**
 * 登場人物を空から作った直後に出る検査の文（項目の内部名で書いてある）を、編集欄の項目名と、次にする操作の文にする。
 * ここに無い文は、そのまま出す。
 */
const hints: [RegExp, (...found: string[]) => string][] = [
  [/usesPerTurn must be (?:an integer|>= 0)/, () => 'ターン中の使用回数は0以上の整数を入力してください。'],
  [/deck must not be empty \(id=[^)]*\)/, () => '初期デッキが空です。「初期デッキに追加」でカードを入れてください。'],
  [/deck が空です \((?:enemy|unit) id=[^)]*\)。?/, () => '行動デッキが空です。「行動デッキに追加」でカードを入れてください。'],
  [/enemyIds が空 \(id=[^)]*\)/, () => '敵がいません。「敵を追加」で敵を入れてください。'],
  [/trait '[^']*' (clause )?effects must not be empty \(character id=[^)]*\)/,
    (_, clause) => '特性の' + (clause ? '追加の発動タイミングの' : '') + '効果が空です。「効果」に 1 つ以上足してください。'],
  [/skill '([^']*)' effects must not be empty \(character id=[^)]*\)/,
    (_, id) => (id === 'tactical' ? '戦技' : id === 'ultimate' ? '奥義' : '技「' + id + '」') + 'の効果が空です。「効果」に 1 つ以上足してください。'],
  [/effects must not be empty/, () => '効果を1つ以上追加してください。'],
  // レリックの検査（Core の英語の文）。効果の番号は、編集欄の「#1」と同じ数え方に直す。
  [/Embedded relic '[^']*' is marked implemented but has no effects\./, () => 'の効果が空です。「効果」に 1 つ以上足すか、「実装済み」を無効にしてください。'],
  [/Embedded relic '[^']*' effects\[(\d+)\]: trigger is required for every implemented relic effect\./, (_, n) => `の効果 #${Number(n) + 1} の「発動タイミング」を選んでください。`],
  [/Embedded relic '[^']*' effects\[(\d+)\]: action is required\./, (_, n) => `の効果 #${Number(n) + 1} の「効果種別」を選んでください。`],
  [/Embedded relic '[^']*' effects\[(\d+)\]: action '([^']*)' is not supported for trigger '([^']*)' by the current Core\./,
    (_, n, action, trigger) => `の効果 #${Number(n) + 1}: 効果種別「${action}」は、発動タイミング「${trigger}」では使えません。どちらかを選び直してください。`],
  [/Embedded relic '[^']*' effects\[(\d+)\]: trigger '([^']*)' is not supported by the current Core\./,
    (_, n, trigger) => `の効果 #${Number(n) + 1}: 発動タイミング「${trigger}」は、まだ使えません。別の発動タイミングを選んでください。`],
  [/Embedded relic '[^']*' effects\[(\d+)\]: /, (_, n) => `の効果 #${Number(n) + 1}: `],
]
/** 文の中の「分類/ID」を「カード「名前」」に読み替える。名前がまだ無い文書は ID を出す。 */
export function readable(text: string, docs: Map<string, Item>) {
  const named = text.replace(mention, (found, kind: Kind) => {
    const item = docs.get(found)
    return kinds[kind] + '「' + (item ? title(item, docs) : found.slice(kind.length + 1)) + '」'
  })
  return hints.reduce((said, [pattern, say]) => said.replace(pattern, say), named)
}
/** 文の中に出てくる文書のうち、開ける物（最初の 1 件）。 */
export const mentioned = (text: string, docs: Map<string, Item>) => text.match(mention)?.find(k => docs.has(k))
export const index = (items: Item[]) => new Map(items.map(i => [key(i), i]))
export function allocate(prefix: string, items: Item[]) {
  const ids = new Set(items.map(i => i.id.toLowerCase()))
  for (let n = 1; ; n++) {
    const id = prefix + '_' + String(n).padStart(4, '0')
    if (!ids.has(id)) return id
  }
}
export const blankSpec = () => ({ rarity: 1, cardType: 'Attack', cost: 1, effects: [] })
export function blank(kind: Kind, id: string): Item {
  const actor = { imageId:id, hp:30, heightTier:5, attack:5, defense:4, initialEnergy:1, energyPerTurn:1,
    drawPerTurn:1, handLimit:5, aiProfileId:'low_cost_combo', deck:[], openingActions:[] }
  const fields: Record<Kind, Doc> = {
    cards: { poolKinds: [], poolClass: id.startsWith('enemy_') ? 'Enemy' : 'Universal', eligibleCharacterIds: [],
      activeVersion: 'v1', versions: [{ version: 'v1', createdAt: new Date().toISOString(), label: '', spec: blankSpec() }] },
    events: { tiers: [], firstActPool:'wa-forest-shrine', rarity: 'common', startMessage: '', choices: [] },
    relics: {activeVersion:'v1',versions:[{version:'v1',createdAt:new Date().toISOString(),label:'',spec:{rarity:1,description:'',implemented:true,usesPerTurn:0,effects:[]}}]},
    potions: {rarity:1,isPotion:true,shape:'#/#',usesPerTurn:0,effects:[]},
    actStartRelicPools: {act:Number(id.slice(3)),relicIds:[]},
    medicines: {rarity:5,isPotion:true,shape:'#/#',reagentWeight:0,randomChance:-1,effects:[]},
    recipes: {first:'',second:'*',method:'mix',result:'',priority:1},
    backpacks: {width:3,height:3,alchemist:'tactician_arle',drawName:'ポーション'},
    assets: { category: 'cards', variant: '', frames: 1, durationMs: 100 },
    presets: structuredClone(defaults),
    characters: { characterClass:'Striker', cardCodeNumber:4, releaseWave:1, hidden:false, preparing:false,
      description:'', maxHp:80, heightTier:5, attack:5, defense:4, energyPerTurn:3, drawPerTurn:5, startingGold:1000,
      potionSlotCount:3, deck:[], openingActions:[], skills:[] },
    enemies: { act:1, tier:'Normal', description:'', ...actor, initialEnergy:0 },
    encounters: { act:1, firstActPool:'wa-forest-shrine', tier:'Early', eventOnly:false, enemyIds:[] },
    units: { ...actor, traitDescription:'', skills:[], ownedRelicIds:[], potions:[] },
  }
  if(kind==='actStartRelicPools')return {kind,id,document:fields[kind],new:true,publish:false}
  return { kind, id, document: { id, name: '', ...fields[kind] }, new: true, publish: false }
}
export const defaults = { hero: 'default', seed: 1, gold: 1000, hp: 0, party: 1, act: 1, encounter: '', deck: [] as string[],
  hand: [] as string[], relics: [] as string[], potions: [] as string[], storedCards: [] as string[], discoveredPotions: [] as string[], discovered: false, start: '',
  packWidth: 0, packHeight: 0 }
export type Setup = typeof defaults

// EventInstance.Create が生成時に差し替える「数値 ゴールド」に合わせ、元の説明や賞金は残す。
export function paymentLabel(label: string, previous: number, amount: number) {
  const base = label.replace(/（\d+ (?:G|ゴールド) 支払う）$/, '')
  const cost = new RegExp('(?<!\\d)' + previous + ' ?ゴールド')
  if (previous > 0 && cost.test(base)) {
    if (amount) return base.replace(cost, amount + ' ゴールド')
    return base.replace(new RegExp(cost.source + '(?:支払う|支払い|賭ける)?[、・]?'), '')
      .replace('（）', '').replace('()', '')
  }
  return amount ? base + '（' + amount + ' ゴールド 支払う）' : base
}

export function spec(doc: Doc) {
  return (doc.versions as {version:string,spec:Doc}[] | undefined)?.find(v => v.version === doc.activeVersion)?.spec
}
export function summaries(items: Item[]): Record<string, DevContentSummary[]> {
  const result: Record<string,DevContentSummary[]> = {}
  const docs = index(items)
  for (const i of items) {
    if (i.successor) continue
    const active = spec(i.document)
    ;(result[i.kind] ??= []).push({ id:i.id, name:title(i,docs), hasBase:!i.new, hasOverride:false, revision:'',
      cardType:active?.cardType as string, rarity:(active?.rarity??i.document.rarity) as number })
  }
  return result
}
/**
 * 効果「調合する」（brewItem）で選べる品: 薬に分類される消耗品（isPotion が false でない物）と、専用薬。
 * 後継を指定して廃止した品は出さない。強化後の品（ID の末尾が +）は文書に無いので、ここにも出ない。
 * catalog は、サーバーが返す消耗品の表示内容（プレビューの catalogs.potions）。届いていれば、効果の文を付ける。
 */
export function brewables(items: Item[], catalog?: PotionCatalog): BrewableSummary[] {
  const docs = index(items)
  return items.filter(i => !i.successor && (i.kind==='medicines' || i.kind==='potions' && i.document.isPotion!==false)).map(i => {
    const shown = catalog?.[i.id]
    const rarity = Number(i.document.rarity ?? shown?.rarity)
    return { id:i.id, name:title(i,docs), hasBase:!i.new, hasOverride:false, revision:'',
      rarity:Number.isFinite(rarity) ? rarity : null, group:i.kind==='medicines' ? 'medicines' : 'potions',
      shape:typeof i.document.shape==='string' ? i.document.shape : shown?.shape ?? null,
      effect:shown ? cardDescPlainText(shown.description).split('\n').filter(Boolean).join(' ') : null }
  })
}
/** 「調合する」効果の参照先（cardRefId）か。この時の ID は、カードではなく薬（消耗品か専用薬）を指す。 */
const brews = (field: string, owner?: Doc) => field==='cardRefId' && owner?.action==='brewItem'
const targets: Record<string,string> = { storedCards:'cards', packedCards:'cards', discoveredPotions:'potions', alchemist:'characters', first:'medicines',second:'medicines',result:'medicines',cardId:'cards', cardRefId:'cards', eligibleCharacterIds:'characters', deck:'cards',
  hand:'cards', openingActions:'cards', relicId:'relics', relicIds:'relics', potionId:'potions', unitId:'units',
  enemyIds:'enemies', ownedRelicIds:'relics', encounterId:'encounters', characterIds:'characters', hero:'characters', start:'events', encounter:'encounters', relics:'relics', potions:'potions' }
export function references(item: Item, docs?:ReadonlyMap<string,Item>) {
  const actorKind = (id:string) => docs?.has('enemies/'+id) ? 'enemies' : docs?.has('units/'+id) ? 'units' : 'characters'
  const result: {path:string, target:string}[] = []
  function walk(node: unknown, path: string, field: string, owner?: Doc) {
    if (Array.isArray(node)) node.forEach((v,i) => walk(v, path+'['+i+']', field, owner))
    else if (node && typeof node === 'object') Object.entries(node).forEach(([k,v]) => walk(v, path+'.'+k, k, node as Doc))
    else if (typeof node === 'string' && node && targets[field]) {
      if(field==='second' && node==='*')return
      const kind = brews(field,owner) ? (docs?.has('medicines/'+node) ? 'medicines' : 'potions') : field==='potions' && docs?.has('medicines/'+node) ? 'medicines' : field==='second' && docs?.has('potions/'+node) ? 'potions' : field==='unitId' && docs?.has('enemies/'+node) ? 'enemies' : targets[field]
      result.push({path, target:kind+'/'+(kind==='potions'?node.replace(/\+$/,''):node)})
    }
  }
  walk(item.document, '$', '')
  for (const [hero,asset] of Object.entries(item.variants??{})) result.push({path:'絵違い '+hero,target:'assets/'+asset})
  for (const hero of Object.keys(item.variants??{})) result.push({path:'絵違いのキャラ '+hero,target:'characters/'+hero})
  if (item.group) result.push({path:'共有元',target:'characters/'+item.group})
  if (item.owner) result.push({path:'持ち主',target:actorKind(item.owner)+'/'+item.owner})
  if (item.art) result.push({path:'素材',target:'assets/'+item.art})
  return result
}
export function rename(items: Item[], source: Item, id: string): Item[] {
  function walk(node: unknown, field: string, owner?: Doc): unknown {
    if (Array.isArray(node)) return node.map(v => walk(v,field,owner))
    if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k,v])=>[k, walk(v,k,node as Doc)]))
    // 「調合する」効果の参照先は薬。同じ ID のカードを付け替えても、ここは変えない。
    if (brews(field,owner)) return (source.kind==='potions' || source.kind==='medicines') && node===source.id ? id : node
    if (source.kind==='potions' && (targets[field]==='potions' || field==='second') && node===source.id+'+') return id+'+'
    return (targets[field] === source.kind || field==='potions' && source.kind==='medicines' || field==='second' && source.kind==='potions' || field==='unitId' && source.kind==='enemies') && node === source.id ? id : node
  }
  return items.map(i => {
    const doc = walk(i.document, '') as Doc
    const self = key(i) === key(source)
    if (self) {
      doc.id = id
      if (doc.imageId===source.id) doc.imageId=id
    }
    const variants = i.variants && Object.fromEntries(Object.entries(i.variants).map(([hero,asset])=>[
      source.kind==='characters' && hero===source.id?id:hero,source.kind==='assets' && asset===source.id?id:asset]))
    return { ...i, variants, id:self ? id : i.id, document:doc,
      owner:actorDocument(source.kind) && source.kind!=='encounters' && i.owner===source.id ? id : i.owner,
      group:source.kind==='characters' && i.group===source.id ? id : i.group,
      art:source.kind === 'assets' && source.id === i.art ? id : i.art,
      successor:source.kind === i.kind && source.id === i.successor ? id : i.successor }
  })
}
export function differences(a: unknown,b: unknown,path = '$'): string[] {
  if (a === b) return []
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b))
    return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k =>
      differences((a as Doc)[k],(b as Doc)[k],path + (Array.isArray(a) ? '['+k+']' : '.'+k)))
  const label = (v: unknown) => v === undefined ? '未指定' : JSON.stringify(v).slice(0,140)
  return [path+'　'+label(a)+' → '+label(b)]
}

export async function imageData(file: File) {
  const bytes = new Uint8Array(await file.slice(0,8).arrayBuffer())
  if (bytes.join() !== '137,80,78,71,13,10,26,10' || file.size > 6_000_000) throw Error('PNG ファイルを指定してください')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  if (canvas.width > 2048 || canvas.height > 2048) throw Error('各辺 2048px 以内の画像を指定してください')
  canvas.getContext('2d')!.drawImage(bitmap,0,0)
  bitmap.close()
  return { png:canvas.toDataURL('image/png'), width:canvas.width, height:canvas.height }
}
