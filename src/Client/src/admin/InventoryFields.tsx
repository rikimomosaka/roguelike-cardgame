import { useState } from 'react'
import type { ReferenceCatalog } from '../screens/dev/StructuredJsonEditor'
import { differences, spec, type Doc, type Item } from './model'

function Shape({shape,change}:{shape:string,change:(shape:string,isPotion?:boolean)=>void}) {
  const rows=shape.split('/').slice(0,9)
  const width=Math.max(1,...rows.map(row=>Math.min(9,row.length)))
  const height=rows.length
  const draw=(w:number,h:number,x?:number,y?:number)=>change(
    Array.from({length:h},(_,j)=>Array.from({length:w},(_,i)=>{
      const occupied=rows[j]?.[i]==='#'
      return (i===x&&j===y?!occupied:occupied)?'#':'.'
    }).join('')).join('/'))
  return <>
    <div className="picked">
      <button onClick={()=>change('#/#',true)}>縦の薬</button>
      <button onClick={()=>change('#',false)}>1マス品</button>
      <button onClick={()=>change('##/#.')}>L字</button>
      <span>{shape.split('#').length-1} マス占有</span>
    </div>
    {['列','行'].map((name,i)=><label key={name}>形状の{name}数<select value={i?height:width}
      onChange={e=>i?draw(width,Number(e.target.value)):draw(Number(e.target.value),height)}>
      {Array.from({length:9},(_,n)=><option key={n}>{n+1}</option>)}
    </select></label>)}
    <div className="pack-shape" role="group" aria-label="形状を描く" style={{gridTemplateColumns:'repeat('+width+', minmax(18px, 30px))'}}>
      {rows.map((row,y)=>Array.from({length:width},(_,x)=><button key={x}
        aria-label={'左から'+(x+1)+'列・上から'+(y+1)+'行'} aria-pressed={row[x]==='#'}
        onClick={()=>draw(width,height,x,y)}>{row[x]==='#'?'■':'·'}</button>))}
    </div>
    <small>上下左右でつなぎ、四辺に余白を残さず描きます。配置の原点は左下、回転はなし。</small>
  </>
}

export function InventoryFields({item,patch}:{item:Item,patch:(fields:Doc)=>void}) {
  const doc=item.document
  const [compare,setCompare]=useState('')
  if(item.kind==='potions')return <div className="form helpers">
    <Shape shape={String(doc.shape??'#')} change={(shape,isPotion)=>patch(isPotion==null?{shape}:{shape,isPotion})}/>
    <div className="picked">
      <button onClick={()=>patch({effects:[...doc.effects as Doc[]??[],{action:'block',amount:6,scope:'single',side:'ally',battleOnly:true}]})}>味方単体にブロックを追加</button>
      <button onClick={()=>patch({effects:[...doc.effects as Doc[]??[],{action:'heal',amount:10,scope:'single',side:'ally',battleOnly:false}]})}>戦闘外でも使える回復を追加</button>
    </div>
  </div>
  const versions=doc.versions as {version:string,label:string,spec:Doc}[]??[]
  const active=spec(doc)
  const other=versions.filter(v=>v.version!==doc.activeVersion)
  const selected=other.find(v=>v.version===compare)??other[0]
  function append(effect:Doc) {
    patch({versions:versions.map(v=>v.spec!==active?v:{...v,spec:{...v.spec,effects:[...v.spec.effects as Doc[]??[],effect]}})})
  }
  return <div className="form helpers">
    <div className="picked">
      <button disabled={!active} onClick={()=>append({action:'block',scope:'self',amount:5,trigger:'OnBattleStart'})}>戦闘開始時のブロックを追加</button>
      <button disabled={!active} onClick={()=>append({action:'gainMaxHp',scope:'self',amount:4,trigger:'OnPickup'})}>取得時の最大HPを追加</button>
      <button disabled={!active} onClick={()=>append({action:'shopPriceMultiplier',scope:'self',amount:-15,trigger:'Passive'})}>常時の商店割引を追加</button>
    </div>
    {selected&&active&&<details><summary>使用中の版と比較</summary>
      <label>比較する版<select value={selected.version} onChange={e=>setCompare(e.target.value)}>
        {other.map(v=><option key={v.version} value={v.version}>{v.version} {v.label}</option>)}
      </select></label>
      <pre>{differences(selected.spec,active).join('\n')||'効果・設定は同じです'}</pre>
      <button onClick={()=>patch({activeVersion:selected.version})}>この版を使用する</button>
    </details>}
  </div>
}

export function PoolFields({item,refs,docs,original,change}:{item:Item,refs:ReferenceCatalog,
  docs?:ReadonlyMap<string,Item>,original?:Item,change:(item:Item)=>void}) {
  const [query,search]=useState('')
  const ids=item.document.relicIds as string[]??[]
  const set=(relicIds:string[])=>change({...item,document:{act:item.document.act,relicIds}})
  const move=(i:number,j:number)=>{
    const next=ids.slice()
    next.splice(j,0,...next.splice(i,1))
    set(next)
  }
  return <div className="form helpers">
    <div className="picked">
      <button disabled={!original} onClick={()=>original&&change({...original,publish:false})}>基準版に戻す</button>
      <select aria-label="別の層から候補を複製" value="" onChange={e=>{
        const other=docs?.get('actStartRelicPools/'+e.target.value)
        if(other)change({...item,publish:false,document:{act:item.document.act,relicIds:structuredClone(other.document.relicIds)}})
      }}>
        <option value="" disabled>別の層から複製</option>
        {refs.actStartRelicPools?.filter(p=>p.id!==item.id).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </div>
    <h3>候補 {ids.length} 種から3択</h3>
    {ids.map((id,i)=><div key={i} className="pool-row">
      <span>{i+1}. {refs.relics?.find(r=>r.id===id)?.name??id}{ids.indexOf(id)!==i?'（重複）':''}</span>
      <button disabled={!i} aria-label={i+1+'番を上へ'} onClick={()=>move(i,i-1)}>↑</button>
      <button disabled={i===ids.length-1} aria-label={i+1+'番を下へ'} onClick={()=>move(i,i+1)}>↓</button>
      <button onClick={()=>set(ids.filter((_,n)=>n!==i))}>外す</button>
    </div>)}
    <label>候補を検索<input type="search" value={query} onChange={e=>search(e.target.value)}/></label>
    <label>レリックを追加<select value="" onChange={e=>set([...ids,e.target.value])}>
      <option value="" disabled>候補を選ぶ</option>
      {refs.relics?.filter(r=>!ids.includes(r.id)&&(r.name+r.id).toLowerCase().includes(query.toLowerCase()))
        .map(r=><option key={r.id} value={r.id}>{r.name}（{r.id}）</option>)}
    </select></label>
    <small>候補は3種以上。登録した品はすべての層で通常入手から外れます。</small>
  </div>
}
