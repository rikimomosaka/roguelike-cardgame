import { useState } from 'react'
import { StructuredJsonEditor, type ReferenceCatalog } from '../screens/dev/StructuredJsonEditor'
import type { DevContentEnums } from '../api/devContent'
import { actorMetrics } from '../presentation/assets'
import { InventoryFields, PoolFields } from './InventoryFields'
import { actorDocument, imageData, paymentLabel, reason, type Doc, type Item, type Setup } from './model'

export function Pick({title, kind, refs, id, change, optional = true}: {
  title: string, kind: string, refs:ReferenceCatalog, id?:string|null, change:(value:string)=>void, optional?:boolean
}) {
  return <label>{title}<select value={id ?? ''} onChange={e=>change(e.target.value)}>
    {optional && <option value="">指定なし</option>}
    {refs[kind]?.map(i=><option key={i.id} value={i.id}>{i.name}（{i.id}）</option>)}
  </select></label>
}

export function Conditions({value, refs, update, subject}: {subject?:string, value:Setup, refs:ReferenceCatalog, update:(s:Setup)=>void}) {
  return <>
    {subject==='recipes'||subject==='medicines'?<small>盤面で指定した調合キャラを使用します。</small>:subject!=='characters' && <Pick title="主人公" kind="characters" id={value.hero} refs={refs} optional={false} change={hero=>update({...value,hero})}/>}
    {subject!=='enemies' && subject!=='encounters' && <Pick title="次の編成" kind="encounters" id={value.encounter} refs={refs} change={encounter=>update({...value,encounter})}/>}
    {!subject && <Pick title="開始イベント" kind="events" id={value.start} refs={refs} change={start=>update({...value,start})}/>}
    {([['seed','シード'],['party','人数'],['gold','所持金 G'],['hp','HP（0で全快）'],['act','出現層']] as const).filter(([k])=>
      !(k==='gold' && subject==='characters' || k==='act' && (subject==='enemies'||subject==='encounters'||subject==='actStartRelicPools'))).map(([k,label])=>
      <label key={k}>{label}<input type="number" step={k==='gold'?10:1} value={value[k]} onChange={e=>update({...value,[k]:Number(e.target.value)})}/></label>)}
    {(['packWidth','packHeight'] as const).map(k=><label key={k}>{k==='packWidth'?'鞄の列数':'鞄の行数'}（拡張前）
      <select value={value[k]??0} onChange={e=>update({...value,[k]:Number(e.target.value)})}>
        <option value={0}>標準の盤面</option>
        {[3,4,5,6,7,8,9].map(n=><option key={n} value={n}>{n}</option>)}
      </select></label>)}
    {([['deck','デッキ','cards'],['hand','指定手札','cards'],['relics','レリック','relics'],['potions','消耗品','supplies'],['storedCards','収納札','cards'],['discoveredPotions','発見済み薬','potions']] as const).filter(([k])=>k!=='deck'||subject!=='characters').map(([k,label,kind])=>
      <div key={k} className="picked"><Pick title={label+'に追加'} refs={refs} kind={kind} change={id=>id && update({...value,[k]:[...(value[k]??[]),id]})}/>
        {/* 選んだ物は名前で出す（ID はボタンの title）。 */}
        {(value[k]??[]).map((v,n)=><button key={n} title={'外す（'+v+'）'} onClick={()=>update({...value,[k]:value[k].filter((_,i)=>i!==n)})}>{refs[kind]?.find(r=>r.id===v)?.name??v} ×</button>)}</div>)}
    <label className="check"><input type="checkbox" checked={value.discovered} onChange={e=>update({...value,discovered:e.target.checked})}/>図鑑で発見済みにする</label>
  </>
}

/** 「内容」の欄。カード・イベントは項目ごとの入力、素材・試遊条件は専用の入力。 */
export function Fields({item, refs, meta, change, docs, original}: {item:Item, refs:ReferenceCatalog, meta:DevContentEnums, change:(item:Item)=>void, docs?:ReadonlyMap<string,Item>, original?:Item}) {
  const [error,setError] = useState('')
  const doc = item.document
  const patch = (fields:Doc) => change({...item,document:{...doc,...fields}})
  if(item.kind==='actStartRelicPools')return <PoolFields key={item.id} item={item} refs={refs} docs={docs} original={original} change={change}/>
  if (item.kind === 'assets' || item.kind === 'presets') return <div className="form">
    <label>名前<input value={String(doc.name)} onChange={e=>patch({name:e.target.value})}/></label>
    {item.kind === 'assets' ? <>
      <label>分類<select value={String(doc.category)} onChange={e=>patch({category:e.target.value})}>
        <option value="cards">カード</option><option value="events">イベント背景</option><option value="actors">登場人物</option><option value="sheet">シート</option>
        <option value="relics">レリック</option><option value="potions">消耗品</option><option value="items">所持品</option>
      </select></label>
      <label>絵違い・動作<input value={String(doc.variant)} onChange={e=>patch({variant:e.target.value})}/></label>
      <label>コマ数<input type="number" min={1} value={Number(doc.frames)} onChange={e=>patch({frames:Number(e.target.value)})}/></label>
      <label>1コマ ms<input type="number" min={1} value={Number(doc.durationMs)} onChange={e=>patch({durationMs:Number(e.target.value)})}/></label>
      <label>PNG<input type="file" accept="image/png" onChange={async e=>{
        const file=e.target.files?.[0]
        if (file) try {patch(await imageData(file)); setError('')} catch (err){setError(reason(err))}
      }}/></label>
      <p className="problem" role="alert">{error && '⚠ '+error}</p>
      {typeof doc.png === 'string' && <figure><img src={doc.png} alt="登録画像"/><figcaption>{String(doc.width)} × {String(doc.height)} px</figcaption></figure>}
    </> : <Conditions refs={refs} value={doc as Setup} update={patch}/>}
  </div>
  if(item.kind==='backpacks'||item.kind==='recipes')return <div className="form">
    <label>名前<input value={String(doc.name)} onChange={e=>patch({name:e.target.value})}/></label>
    {item.kind==='backpacks'?<>
      {(['width','height'] as const).map(k=><label key={k}>{k==='width'?'横のマス数':'縦のマス数'}
        <input type="number" min="1" max="9" value={Number(doc[k])} onChange={e=>patch({[k]:Number(e.target.value)})}/></label>)}
      <Pick title="調合するキャラ" kind="characters" refs={refs} id={String(doc.alchemist)} optional={false} change={alchemist=>patch({alchemist})}/>
      <label>発見済みの瓶から抽選する名前（部分一致）<input value={String(doc.drawName)} onChange={e=>patch({drawName:e.target.value})}/></label>
      <small>開始時の盤面は全員共通です。複数の設定を同時に反映するときは旧設定に後継を指定します。</small>
    </>:<>
      <Pick title="最初の専用薬" kind="medicines" refs={refs} id={String(doc.first)} change={first=>patch({first})}/>
      <label>次の瓶<select value={String(doc.second)} onChange={e=>patch({second:e.target.value})}>
        <option value="*">通常の瓶すべて（強化版を含む）</option>
        {refs.supplies?.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>調合方法<select value={String(doc.method)} onChange={e=>patch({method:e.target.value,result:''})}>
        <option value="mix">合成</option><option value="copyFirst">最初の瓶を複製</option><option value="copySecond">次の瓶を複製</option>
        <option value="draw">発見済みの通常薬を2回抽選</option></select></label>
      {doc.method==='mix' && <Pick title="完成品" kind="medicines" refs={refs} id={String(doc.result)} change={result=>patch({result})}/>}
      <label>優先順位（大きいほど優先）<input type="number" value={Number(doc.priority)} onChange={e=>patch({priority:Number(e.target.value)})}/></label>
      <small>材料の順番を区別します。同じ優先順位では個別指定を優先し、次に ID 順で選びます。</small>
    </>}
  </div>
  const choices=(doc.choices as Doc[]|undefined)??[]
  return <>
    {(item.kind==='relics'||item.kind==='potions') && <InventoryFields key={item.kind+item.id} item={item} patch={patch}/>}
    {actorDocument(item.kind) && <div className="form helpers">
      {item.kind==='encounters' && <small>編成の層・区分で抽選します。敵ごとの層・強さは敵の定義で設定します。</small>}
      {item.kind==='encounters' ? <Pick title="敵を追加" kind="enemies" refs={refs}
        change={id=>id && patch({enemyIds:[...(doc.enemyIds as string[]??[]),id]})}/>
      : <>
        {!doc.moves && <Pick title={item.kind==='characters'?'初期デッキに追加':'行動デッキに追加'} kind="cards" refs={refs}
          change={id=>{
            if(!id)return
            const rows=doc.deck as Doc[]??[]
            const match=rows.find(r=>r.cardId===id&&!r.upgraded)
            patch({deck:item.kind==='characters'?[...rows,id]:match
              ? rows.map(r=>r===match?{...r,count:Number(r.count??1)+1}:r)
              : [...rows,{cardId:id,count:1,upgraded:false,priority:0}]})
          }}/>}
        <Pick title="登場時行動に追加" kind="cards" refs={refs}
          change={id=>id && patch({openingActions:[...(doc.openingActions as string[]??[]),id]})}/>
        {item.kind==='enemies' && <label>行動方式<select value={doc.moves?'move':'deck'} onChange={e=>{
          const document={...doc}
          if(e.target.value==='move'){
            delete document.deck
            delete document.aiProfileId
            document.initialMoveId='new_move'
            document.moves=[]
          }else{
            delete document.initialMoveId
            delete document.moves
            document.deck=[]
            document.aiProfileId='low_cost_combo'
          }
          change({...item,document})
        }}><option value="deck">行動デッキ</option><option value="move">旧 Move（互換）</option></select></label>}
      </>}
    </div>}
    {item.kind==='events' && <div className="form helpers">
      <Pick title="札を渡す選択肢を追加" kind="cards" refs={refs} change={id=>{
        if(!id)return
        const card=refs.cards.find(c=>c.id===id)
        patch({choices:[...choices,{
          label:'受け取る',effects:[{type:'gainCard',cardId:id}],resultMessage:(card?.name||id)+'を手に入れた。'
        }]})
      }}/>
      {choices.length>0 && <div className="pay" title="支払額は10G単位です。支払額を入れると、選べる条件・支払い・選択肢の表示にまとめて反映します。条件が複数ある選択肢は下の欄で編集します。">
        <span>選択肢の支払額 G</span>
        {choices.map((row,index)=>{
          const effects=(row.effects??[]) as Doc[]
          const payments=effects.filter(e=>e.type==='payGold')
          const condition=row.condition as Doc|undefined
          if(payments.length>1 || (condition && condition.type!=='minGold'))return null
          return <label key={index}>{index+1}
            <input type="number" min={0} step={10} aria-label={'選択肢 '+(index+1)+' の支払額 G'} value={String(payments[0]?.amount??'')} onChange={e=>{
              const amount=Number(e.target.value)
              const updated={...row}
              updated.label=paymentLabel(String(row.label??''),Number(payments[0]?.amount),amount)
              updated.effects=[...(amount?[{type:'payGold',amount}]:[]), ...effects.filter(f=>f.type!=='payGold')]
              if(amount)updated.condition={type:'minGold',amount}
              else delete updated.condition
              patch({choices:choices.map((v,i)=>i===index ? updated : v)})
            }}/>
          </label>
        })}
      </div>}
    </div>}
    <StructuredJsonEditor value={doc} onChange={value=>change({...item,document:{...value as Doc,id:item.id}})}
      meta={meta} contentKind={item.kind} references={refs}/>
  </>
}

/** 「登場・絵」の欄のうち、絵と、カードの持ち主・共有元。 */
export function Placement({item, refs, docs, change}: {item:Item, refs:ReferenceCatalog, docs:ReadonlyMap<string,Item>, change:(item:Item)=>void}) {
  const [variantHero,setVariantHero] = useState('')
  if(['potions','relics','medicines'].includes(item.kind))return <div className="form">
    <Pick title="アイコン" kind="assets" refs={refs} id={item.art} change={art=>change({...item,art:art||null})}/>
  </div>
  if (actorDocument(item.kind) && item.kind!=='encounters') {
    // 敵・召喚は、同じ分類の組込の絵を借りられる（画像 ID を、その文書と同じにする）。登録した素材（表示画像）を割り当てていれば、そちらが出る。
    const sprites = item.kind==='characters' ? null : item.kind==='units' ? 'units' : 'enemies'
    const image = (d:Item) => String(d.document.imageId||d.id)
    const lenders = sprites ? [...docs.values()].filter(d=>d.kind===item.kind && d.id!==item.id && !d.successor && actorMetrics(sprites,image(d))) : []
    return <>
      <Pick title="表示画像" kind="assets" refs={refs} id={item.art} change={art=>change({...item,art:art||null})}/>
      {sprites && <Pick title="組込の絵を借りる" kind="lenders" refs={{lenders:(refs[item.kind]??[]).filter(r=>lenders.some(d=>d.id===r.id))}}
        id={lenders.find(d=>image(d)===item.document.imageId)?.id}
        change={id=>{
          const from=lenders.find(d=>d.id===id)
          change({...item,document:{...item.document,imageId:from?image(from):item.id}})
        }}/>}
    </>
  }
  if (item.kind !== 'cards' && item.kind !== 'events') return null
  return <>
    <Pick title={item.kind==='events'?'専用背景':'カード絵'} kind="assets" refs={refs} id={item.art} change={art=>change({...item,art:art||null})}/>
    {item.kind==='cards' && <>
      <Pick title="行動・初期デッキに追加" kind="actors" refs={{...refs,actors:[...refs.characters,...refs.enemies,...refs.units]}} id={item.owner}
        change={owner=>change({...item,owner:owner||null})}/>
      <Pick title="共有元" kind="characters" refs={refs} id={item.group} change={group=>change({...item,group:group||null})}/>
      <details open={Object.keys(item.variants??{}).length>0}><summary>キャラ別の絵違い（{Object.keys(item.variants??{}).length}）</summary>
        <Pick title="絵違いのキャラ" kind="characters" refs={refs} id={variantHero} change={setVariantHero}/>
        {variantHero && <Pick title="絵違いの素材" kind="assets" refs={refs} id={item.variants?.[variantHero]} change={art=>{
          const variants={...item.variants}
          if(art)variants[variantHero]=art
          else delete variants[variantHero]
          change({...item,variants})
        }}/>}
        <div className="picked">{Object.entries(item.variants??{}).map(([hero,asset])=><button key={hero} onClick={()=>setVariantHero(hero)}>{hero} → {asset}</button>)}</div>
      </details>
    </>}
  </>
}
