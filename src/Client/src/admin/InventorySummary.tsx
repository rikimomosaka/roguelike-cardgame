import { Fragment } from 'react'
import type { BattleStateDto, RunStateDto } from '../api/types'
import type { PotionCatalog, RelicCatalogEntry } from '../api/catalog'
import { cardDescPlainText } from '../components/CardDesc'
import { needsSorting, occupiedCellCount } from '../components/packLayout'
import { spec, type Doc, type Item, type Preview } from './model'
import type { Result } from './Trial'

type Props={item:Item,preview:Preview,run?:RunStateDto,battle?:BattleStateDto,trial?:Result,member:number,
  busy:boolean,push:(step:Doc)=>void,normal:boolean,labels:Record<string,string>}

const events:Record<string,string>={
  UsePotion:'使用',GainAttack:'アタック予約',GainBlock:'ブロック',Heal:'回復',ApplyStatus:'状態変化',
  DrawCard:'ドロー',GainEnergy:'エナジー',Damage:'ダメージ',Summon:'召喚',DiscardCard:'捨札',ExhaustCard:'除外',
}
const potionsOf=(preview:Preview)=>(preview.catalogs.potions??{}) as PotionCatalog
const relicsOf=(preview:Preview)=>(preview.catalogs.relics??[]) as RelicCatalogEntry[]
/** 形状の文字（##/#.）を、読める大きさの文にする。 */
const shapeText=(shape:string)=>{
  const rows=shape.split('/')
  return Math.max(...rows.map(r=>r.length))+'列×'+rows.length+'行・'+(shape.split('#').length-1)+'マス'
}
/** 枠の中の場面（幕開け・商人・休憩所・イベント・報酬・バックパックの整理）が終わっていて、次の行き先を選べる。 */
const settled=(run:RunStateDto)=>!run.activeActStartRelicChoice&&!run.activeMerchant&&!run.activeRestPending&&
  (!run.activeEvent||run.activeEvent.chosenIndex!=null&&!run.activeEvent.pendingCardSelection&&
    !run.activeEvent.pendingRelicSelection)&&!run.activeReward&&!needsSorting(run.backpack)

/** 実画面で試す所持品の操作。枠のすぐ下の操作の行に並べる（下の説明を読むために、行き先のボタンを探して送らなくて済むように）。 */
export function InventoryOps({preview,run,battle,member,busy,push}:Pick<Props,'preview'|'run'|'battle'|'member'|'busy'|'push'>) {
  if(!run)return null
  const potions=potionsOf(preview)
  const relics=relicsOf(preview)
  const relicName=(id:string)=>relics.find(r=>r.id===id)?.name??id
  const pack=battle?.backpack??run.backpack
  const choice=run.activeActStartRelicChoice
  return <>
    {choice && <span className="trial-hand" role="group" aria-label="開始レリックを選ぶ">幕開け
      {choice.relicIds.map(id=><button key={id} disabled={busy} onClick={()=>push({action:'act-choice',relicId:id,member})}>{relicName(id)}を取得</button>)}
    </span>}
    {!battle && !choice && (settled(run)
      ? <span className="trial-hand" role="group" aria-label="次の行き先">行き先
        <button disabled={busy} onClick={()=>push({action:'battle'})}>次の戦闘へ</button>
        <button disabled={busy} onClick={()=>push({action:'workshop'})}>工房へ</button>
        <button disabled={busy} onClick={()=>push({action:'shop'})}>商人へ</button>
        <button disabled={busy} onClick={()=>push({action:'rest'})}>休憩所へ</button>
      </span>
      : <small className="trial-hint">枠の中の場面を終えると（選ぶ・立ち去る・バックパックを整理する）、次の行き先を選べます。</small>)}
    {/* 戦闘では、バックパックを開かなくても、持っている消耗品を対象を決めて使える。 */}
    {battle && pack.items.map(i=>{
      const p=i.card?undefined:potions[i.definitionId]
      if(!p||!i.position)return null
      const enemy=p.targetSide==='Enemy'
      const blocked=pack.restrictions?.[i.id]
      return <span key={i.id} className="trial-hand" role="group" aria-label={p.name+'を使う'} title={blocked??undefined}>{p.name}
        {(enemy?battle.enemies:battle.allies).map((a,n)=>
          <button key={a.instanceId} disabled={busy||!!blocked||a.currentHp<=0||battle.phase!=='PlayerInput'}
            title={blocked??p.name} onClick={()=>push({action:'use-potion',itemId:i.id,potionId:p.id,
              [enemy?'targetEnemyIndex':'targetAllyIndex']:n})}>{enemy?'敵':'味方'}{a.slotIndex+1}に使用</button>)}
      </span>
    })}
  </>
}

/** 実画面で試す所持品の説明と、今の所持の状態（価格・バックパック・状態異常・発動の記録）。 */
export function InventorySummary({item,preview,run,battle,trial,member,normal,labels}:Omit<Props,'busy'|'push'>) {
  const potions=potionsOf(preview)
  const relics=relicsOf(preview)
  const relicName=(id:string)=>relics.find(r=>r.id===id)?.name??id
  const names=Object.fromEntries(Object.entries(preview.cards).map(([id,c])=>[id,c.name]))
  const text=(s:string)=>cardDescPlainText(s,names)
  const potion=item.kind==='potions'?potions[item.id]:null
  const plus=potions[item.id+'+']
  const relic=item.kind==='relics'?relics.find(r=>r.id===item.id):null
  const pool=item.kind==='actStartRelicPools'?(item.document.relicIds as string[]|undefined)??[]:null
  const acts=Object.entries(preview.startingPools??{}).filter(([,ids])=>ids.includes(item.id)).map(([act])=>act)
  const pack=battle?.backpack??run?.backpack
  const actors=battle?[...battle.allies,...battle.enemies]:[]
  const actor=(id:string)=>{
    const a=actors.find(a=>a.instanceId===id)
    return a?(a.side==='Ally'?'味方':'敵')+(a.slotIndex+1):id
  }
  const price=trial?.shopPrices?.[member]
  return <div className="inventory-summary">
    {potion&&plus&&<>
      <h3>{potion.name}<small>{potion.isPotion?'薬':'薬以外'}{potion.shape?'・'+shapeText(potion.shape):''}</small></h3>
      {[potion,plus].map((p,i)=><p key={p.id}><b>{i?'強化後':'通常'} </b>
        {p.targetSide==='Ally'?'味方':'敵'}単体・{p.usableOutsideBattle?'戦闘外でも使用可':'戦闘中のみ'}
        {i===1&&!(item.document.upgradedEffects as Doc[]|undefined)?.length?'（通常を2回）':''}
        <br/>{text(p.description)}</p>)}
      {!potion.isPotion&&<small>工房の薬の抽選・強化・売却から外れます。</small>}
    </>}
    {relic&&<>
      <h3>{relic.name}<small>{spec(item.document)?.implemented===false?'未実装（効果は発動しません）'
        :preview.ordinaryRelics?.includes(item.id)?'通常の入手候補':acts.length?'第'+acts.join('・')+'層の開始限定':'入手先なし'}</small></h3>
      <p>{text(relic.effectText)}</p>
    </>}
    {pool&&<>
      <h3>第{String(item.document.act)}層の開始レリック<small>候補 {pool.length} 種から 3 択</small></h3>
      {/* 枠の中に出るのは 3 択だけなので、候補の全部と効果はここで見比べる。 */}
      {pool.length ? <details open={!run}><summary>候補の効果を見比べる</summary><dl>{pool.map((id,i)=>{
        const r=relics.find(r=>r.id===id)
        return <Fragment key={i}><dt>{r?.name??id}</dt><dd>{r?text(r.effectText):'（候補にないレリック）'}</dd></Fragment>
      })}</dl></details> : <p>候補がありません。</p>}
      {!run&&<small>「試遊を開始」で、この層の幕開けから選べます。選んだ後は、商人・工房・休憩所・戦闘へ進めます。</small>}
    </>}
    {run&&trial&&pack&&<>
      <dl>
        <dt>所持レリック</dt><dd>{run.relics.map(relicName).join('・')||'なし'}</dd>
        {/* 商人の価格は、所持レリックの割引を確かめるための目安。割引が無い消耗品の試遊では出さない。 */}
        {price!=null&&(!potion||price!==1000)&&<><dt>商人の価格</dt><dd>1000 G の品 → {price} G（価格の抽選前）</dd></>}
        <dt>バックパック</dt><dd>{occupiedCellCount(pack)}/{pack.width*pack.height} マス（{pack.width}列 × {pack.height}行）</dd>
        {pack.items.map(i=>{
          const p=i.card?undefined:potions[i.definitionId]
          const blocked=pack.restrictions?.[i.id]
          return <dd key={i.id} className="held">#{i.id} {p?.name??names[i.definitionId]??i.definitionId}
            <small>{i.position?'左から'+(i.position.x+1)+'列・下から'+(i.position.y+1)+'行':'廃棄ゾーン'}{blocked?'・'+blocked:''}</small></dd>
        })}
      </dl>
      {!battle&&potion&&!normal&&<small>指定試遊では、{potion.isPotion?'工房で手に入る薬がこの薬に固定され、':''}価格表にある品は商人の棚にも並びます。買った後に捨てても代金は戻りません。</small>}
      {actors.map(a=>Object.keys(a.statuses).length>0&&<div key={a.instanceId}>{actor(a.instanceId)} {
        Object.entries(a.statuses).map(([id,n])=>(labels['statuses:'+id]??id)+' '+n).join('・')
      }</div>)}
      {!!trial.inventoryLog?.length&&<details open><summary>所持品の発動記録</summary>
        {trial.inventoryLog.map((e,i)=><div key={i}>ターン {e.turn}・{e.relic?relicName(e.definitionId):potions[e.definitionId]?.name}
          {e.effectIndex!=null?' 効果'+(e.effectIndex+1):''} {actor(e.actorInstanceId)}{e.targetInstanceId?' → '+actor(e.targetInstanceId):''}
          {' '}{events[e.kind]??e.kind} {e.kind==='UsePotion'?'':e.amount}</div>)}
      </details>}
    </>}
  </div>
}
