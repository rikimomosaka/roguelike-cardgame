import { useEffect, useRef, useState } from 'react'
import { ActorLog } from './ActorLog'
import { InventoryOps, InventorySummary } from './InventorySummary'
import { CardValuePanel } from '../screens/dev/CardValuePanel'
import type { ReferenceCatalog } from '../screens/dev/StructuredJsonEditor'
import { cardDescPlainText } from '../components/CardDesc'
import type { BattleActionResponseDto, BattleReplayDto, RunSnapshotDto, TileKind } from '../api/types'
import { projectStateForParticipant } from '../screens/battleScreen/partyControl'
import { projectSnapshotToMember } from '../party/partyView'
import { adminRequest } from './api'
import { Conditions, Pick } from './Fields'
import { SceneForm } from './Scene'
import { sceneRequest, type SceneJump } from './sceneJump'
import type { PotionCatalog } from '../api/catalog'
import { inventoryDocument, actorDocument, defaults, key, reason, spec, type Doc, type Item, type Preview, type Setup } from './model'

export type Result = {price?:number|null, timeline?:{kind:string,actor:string|null,label:string,amount:number|null,scope:string|null}[],snapshot:RunSnapshotDto,battle:BattleActionResponseDto|null, replay:BattleReplayDto, actualEncounter?:string, tileKind?:TileKind,
  /** 実画面で試す所持品の記録（商人の価格の倍率を掛けた額と、レリック・消耗品の発動）。前の版のサーバーは返さない。 */
  shopPrices?:number[],inventoryLog?:{definitionId:string,relic:boolean,effectIndex?:number,actorInstanceId:string,targetInstanceId?:string,turn:number,kind:string,amount?:number}[],
  activations:{casterInstanceId:string,note:string,amount:number|null,scope:string|null}[], departed:{actor:string,definition:string|null}[],
  mapTarget?:number|null, firstHands:{actor:string,cards:string[]}[], openings:{casterInstanceId:string,cardId:string}[],display?:Preview}
/** staged は、所持品を実画面（幕開け・商人・工房・休憩所）で試している時。それ以外の所持品は、指定した品の盤面から試す。 */
export type FrameState = {data:Preview, inventory?:Item, staged?:boolean, storeCard?:boolean, actor?:{kind:string,id:string}, trial?:Result, card?:string, hero:string, member:number, serial:number, book:boolean, discovered:boolean}
/** 文書を切り替えても変えない見え方（画面寸法と、v1 で見るか）。 */
export type Screen = {size:number, v1:boolean}
type Props={session:string,item:Item,items:Item[],refs:ReferenceCatalog,preview:Preview,
  /** 入力が未完成の間は試遊の計算を止め、前回の表示を残す。 */
  blocked:boolean,
  /** 今の入力をまだ確かめ終えていない（入力の直後）。確かめ終わるまで試遊の計算を待つ。 */
  pending:boolean,
  /** サーバーが持つ選択肢の表示名（「分類:値」→ 名前）。試遊の記録に、発動タイミングなどを日本語で出す。 */
  labels:Record<string,string>,
  shared:Setup, share:(s:Setup)=>void, screen:Screen, show:(s:Screen)=>void,
  /** 組込と作業中の全文書。「場面へ飛ぶ」の編成を層・区分ごとに並べるのに使う。 */
  docs?:ReadonlyMap<string,Item>}
const actions=['backpack','play-card','resolve-card-choice','use-potion','use-tactical-skill','use-ultimate-skill','set-target',
  'act-choice','buy','discard','leave','heal','upgrade',
  'end-turn','set-controller','advance','set-ready','auto-play','choose','select-cards','choose-relic','battle','reward']
const sizes=[[1280,720],[1680,720],[896,504],[895,503],[812,375],[390,844]]
export function Trial({session,item,items,refs,preview,blocked,pending,labels,shared,share,screen,show,docs}:Props) {
  const frame=useRef<HTMLIFrameElement>(null)
  const box=useRef<HTMLDivElement>(null)
  const [space,setSpace]=useState(430)
  const [tall,setTall]=useState(()=>window.innerHeight)
  const size=screen.size
  const inventory=inventoryDocument(item.kind)
  const [shopping,shop]=useState(false)
  const [storage,store]=useState(false)
  const [w,h]=sizes[size]
  const [full,expand]=useState(false)
  const [actual,zoom]=useState(false)
  const [preset,pick]=useState('')
  // 試遊条件の文書を開いている間は、その文書の今の内容で試す（条件は編集欄で変える）。ほかの文書は、切り替えても同じ条件を使い続ける。
  const own=item.kind==='presets'
  const setup=own?item.document as Setup:shared
  const configure=(next:Setup)=>{if(!own)share(next)}
  const [book,showBook]=useState(false)
  const [upgraded,upgrade]=useState(false)
  const [summonEnemy,setSummonEnemy]=useState(false)
  const [fromMap,setFromMap]=useState(false)
  const [normal,mode]=useState(false)
  const storeCard=storage&&!normal
  const v1=screen.v1&&!actorDocument(item.kind)&&!inventory&&!storeCard
  const [branch,force]=useState<number|null>(null)
  const [member,view]=useState(0)
  const [steps,setSteps]=useState<Doc[]|null>(item.kind==='events'?[]:null)
  // 場面へ飛ぶ（開発用）。始めている間は、開いている文書に関係なく、選んだ編成・ターンの戦闘を試す。
  const [scene,jump]=useState<SceneJump|null>(null)
  const [trial,setTrial]=useState<Result>()
  // 編成の配置は実際の戦闘開始結果を表示する。試遊開始までは入力を受け取らない。
  const [placement,setPlacement]=useState<Result>()
  const [problem,warn]=useState('')
  const [layout,measure]=useState('')
  const [busy,setBusy]=useState(false)
  const [serial,reload]=useState(0)
  const card=item.kind==='cards'?item.id:undefined
  const actor=actorDocument(item.kind)
  const character=item.kind==='characters'?item.id:undefined
  const enemy=item.kind==='enemies'&&!summonEnemy?item.id:undefined
  const encounter=item.kind==='encounters'?item.id:undefined
  const unit=item.kind==='units'||summonEnemy?item.id:undefined
  // 所持品の試し方は 2 つ。レリック・消耗品・開始レリックは、実画面（幕開け・商人・工房・休憩所・戦闘）で試す。
  // 専用薬・調合・盤面と、「商人から購入して試す」を選んだレリック・消耗品は、指定した品の盤面から試す。
  const pool=item.kind==='actStartRelicPools'
  const buying=shopping&&!normal&&(item.kind==='relics'||item.kind==='potions')
  const staged=pool||(item.kind==='relics'||item.kind==='potions')&&!buying
  const relic=staged&&item.kind==='relics'?item.id:undefined
  const potion=staged&&item.kind==='potions'?item.id:undefined
  const startAct=pool?Number(item.document.act):undefined
  const event=item.kind==='events'?item.id:actor||inventory||storeCard?undefined:setup.start||undefined
  const hero=trial?.snapshot.run.characterId??character??setup.hero
  const catalogView=!!(character||enemy||unit||inventory&&!pool)
  const inBook=item.kind==='enemies'||inventory&&!pool||book
  const known=!book&&(actor||inventory)||setup.discovered
  const active=spec(item.document)
  const [ready,connected]=useState(0)
  const failed=useRef(false)
  const pendingStep=useRef<Doc[]|null>(null)
  const reply=useRef<number|null>(null)
  const send=(body:unknown)=>frame.current?.contentWindow?.postMessage(body,location.origin)
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setSpace(entry.contentRect.width))
    observer.observe(box.current!)
    const resize=()=>setTall(window.innerHeight)
    window.addEventListener('resize',resize)
    return ()=>{observer.disconnect();window.removeEventListener('resize',resize)}
  },[])
  useEffect(()=>{
    if(!full)return
    const leave=(e:KeyboardEvent)=>{if(e.key==='Escape')expand(false)}
    window.addEventListener('keydown',leave)
    return ()=>window.removeEventListener('keydown',leave)
  },[full])
  useEffect(()=>{
    function receive(e:MessageEvent) {
      if(e.origin!==location.origin||e.source!==frame.current?.contentWindow)return
      const msg=e.data
      if(msg.type==='ready')connected(n=>n+1)
      if(msg.type==='reward')document.getElementById('trial-reward')?.focus()
      if(msg.type==='layout')measure(msg.text)
      if(msg.type==='command' && actions.includes(msg.action) && steps && !busy && reply.current===null){
        reply.current=msg.id
        setSteps([...steps,{...msg.body,packAction:msg.body?.action,action:msg.action,member}])
      }
    }
    window.addEventListener('message',receive)
    return ()=>window.removeEventListener('message',receive)
  },[steps,busy,member])
  useEffect(()=>{
    // 場面へ飛んでいる間は、文書の種類に合わせた見せ方（所持品の盤面・登場人物の記録など）を使わず、ふつうの戦闘として出す。
    const plain=!!scene
    const state:FrameState={data:trial?.display??preview,inventory:inventory&&!plain?item:undefined,staged:staged&&!plain,storeCard:storeCard&&!plain,
      card:plain?undefined:card,trial:steps?trial:placement,hero,member,serial,book:inBook,
      discovered:known,
      actor:actor&&!plain?{kind:item.kind,id:item.id}:undefined}
    send({type:'display',state})
  },[ready,preview,trial,placement,steps,card,member,serial,hero,inBook,setup.discovered,actor,item,known,inventory,storeCard,staged,scene])
  useEffect(()=>{
    if((!steps&&!encounter&&!pool)||blocked||pending)return
    const abort=new AbortController()
    const timer=setTimeout(()=>{
      setBusy(true)
      // 場面へ飛ぶ時は、試遊条件（シード・デッキ・レリックなど）だけを使い、文書ごとの試し方（カード・イベント・所持品など）は送らない。
      const body=scene&&steps?{items,setup:{...setup,encounter:'',start:''},steps,...sceneRequest(scene)}
        :{items,setup,steps:steps??[],card,event,normal:!!steps&&normal,
        ...(staged?{relic,potion,startAct}:{inventoryKind:inventory?item.kind:undefined,inventoryId:item.id,shopping:buying,storeCard}),
        upgraded,branch,character,enemy,encounter,unit,fromMap:!!steps&&fromMap}
      adminRequest<Result>('trial',session,body,abort.signal).then(result=>{
        if(abort.signal.aborted)return
        if(!steps){setPlacement(result);reload(v=>v+1);warn('');return}
        setTrial(result);if(!failed.current)warn('');failed.current=false
        pendingStep.current=null
        if(reply.current!==null)send({type:'result',id:reply.current,result})
        else reload(v=>v+1)
        reply.current=null
      }).catch(err=>{
        if(abort.signal.aborted)return
        warn(reason(err))
        if(steps && (reply.current!==null || steps===pendingStep.current)){
          if(reply.current!==null)send({type:'result',id:reply.current,error:reason(err)})
          // 失敗した操作を履歴に積まず、直前の画面から再選択できるようにする。
          failed.current=true
          pendingStep.current=null
          setSteps(steps.slice(0,-1))
        }
        reply.current=null
      }).finally(()=>{if(!abort.signal.aborted)setBusy(false)})
    },reply.current===null?200:0)
    // 途中でやめた計算は「計算中」のまま残さない（入力が未完成になると、次の計算は始まらない）。
    return ()=>{abort.abort();clearTimeout(timer);setBusy(false)}
  },[items,session,steps,setup,event,card,normal,upgraded,branch,blocked,pending,character,enemy,encounter,unit,fromMap,inventory,item.id,item.kind,buying,storeCard,staged,relic,potion,startAct,pool,scene])
  // 枠の幅と、画面の高さの両方に収める。等倍の時だけ拡縮しない。
  // ふだんは高さの 6 割まで（低い窓では、下の「試遊を開始」の行が隠れない所まで）。全画面では、下の操作 4 行を残した全部（低い窓では、試遊の行だけ残す）。
  const room=Math.max(140, full ? Math.max(tall-196,Math.min(tall*0.6,tall-104)) : Math.min(tall*0.6,tall-190))
  const scale=actual?1:Math.min(1,space/w,room/h)
  const selected=trial?.snapshot.run.partyMembers?.[member]
  const run=trial && selected ? projectSnapshotToMember(trial.snapshot,selected.memberId).run : trial?.snapshot.run
  const raw=trial?.battle?.state
  const seat=raw?.participants?.find(p=>p.ownerPlayerSlot===member && raw.allies.some(a=>a.instanceId===p.actorInstanceId&&a.definitionId==='hero'))
  const battle=raw&&projectStateForParticipant(raw,seat?.participantId)
  const push=(step:Doc)=>{
    const next=[...(steps??[]),{member,...step,participantId:seat?.participantId}]
    // 所持品の操作は、失敗したら履歴に残さない（下の catch が取り消す）。
    if(inventory)pendingStep.current=next
    setSteps(next)
  }
  const names=Object.fromEntries(Object.entries(preview.cards).map(([id,c])=>[id,c.name]))
  // 盤面から試す時の説明に出す、消耗品・専用薬の今の定義（強化後は薬だけ）。
  const goods=inventory&&!staged?preview.catalogs.potions as PotionCatalog|undefined:undefined
  const entry=goods?.[item.id]
  const plus=entry?.isPotion?goods?.[item.id+'+']:undefined
  const choosing=storeCard && run?.activeReward?.cardStatus==='Pending'
  const pendingReward=run?.backpack.items.find(i=>i.origin==='RewardCard')
  const waiting=!!run?.activeEvent && !run.activeReward && !battle
  // 背景をまだ登録していない作業中のイベントは、絵が欠けていると出すより、何が無いのかを伝える。
  const shown=items.some(i=>i.kind==='events' && i.id===event && !i.art) ? layout.replace(/画像欠損 (?= ／|$)/,'専用背景が未登録') : layout
  return <div className={full?'trial trial-full':'trial'}>
    <div className="trial-bar">
      <h2>プレビュー</h2>
      {/* 図鑑は、発見済みの見え方と、未発見（？）の見え方を、ここで切り替える（試遊条件の「図鑑で発見済みにする」と同じ値）。 */}
      <span className="seg" role="group" aria-label={inventory?'所持品の見せ方':actor?'登場人物の見せ方':'カードの見せ方'}>
        {/* 敵は図鑑の見え方だけ（戦闘での姿は、試遊を始めると出る）。選べない切り替えは並べない。開始レリックは、幕開けの 3 択だけ。 */}
        {pool && <button aria-pressed disabled>幕開け</button>}
        {!inventory && item.kind!=='enemies' && <button aria-pressed={!inBook} disabled={!card&&!character&&item.kind!=='units'||v1||!!steps} onClick={()=>showBook(false)}>{character?'選択':item.kind==='units'?'召喚':encounter?'配置':'カード'}</button>}
        <button aria-pressed={inBook&&known} disabled={!card&&!catalogView||v1||!!steps} onClick={()=>{showBook(true);configure({...setup,discovered:true})}}>図鑑</button>
        <button aria-pressed={inBook&&!known} disabled={!card&&!catalogView||v1||!!steps} title="図鑑でまだ発見していない時の見え方"
          onClick={()=>{showBook(true);configure({...setup,discovered:false})}}>未発見</button>
      </span>
      <span className="seg" role="group" aria-label="画面の種類">
        <button aria-pressed={!v1} onClick={()=>show({size,v1:false})}>v2</button>
        <button disabled={actor||inventory||storeCard} aria-pressed={v1} onClick={()=>show({size,v1:true})}>v1</button>
      </span>
      <select aria-label="画面寸法" value={size} onChange={e=>show({size:Number(e.target.value),v1})}>
        {sizes.map(([x,y],i)=><option key={x} value={i}>{x} × {y}</option>)}
      </select>
      <button aria-pressed={actual} onClick={()=>zoom(!actual)}>等倍</button>
      <button aria-pressed={full} title={full?'Esc でも戻れます':undefined} onClick={()=>expand(!full)}>全画面</button>
    </div>
    <div ref={box} className="trial-view" data-actual={actual||undefined} style={{height:h*scale+(actual?18:0)}}>
      <iframe inert={!!(encounter||pool)&&!steps} ref={frame} title="実画面プレビュー" name="candidate-stage" key={String(v1)} src={v1?'/?ui=v1':'/?ui=v2'}
        style={{width:w,height:h,marginLeft:actual?0:Math.max(0,(space-w*scale)/2),transform:'scale('+scale+')'}}/>
    </div>
    {inventory && !staged && <div className="trial-inventory">
      {item.kind==='relics' && <span>{preview.reserved?.includes(item.id)?'層開始限定':'通常の入手候補'}・使用版 {String(item.document.activeVersion)}{active?.implemented===false?'・効果停止中':''}</span>}
      {entry && <div>{entry.name} {cardDescPlainText(entry.description)}（{entry.usableOutsideBattle?'戦闘外でも使用可':'戦闘限定'}）</div>}
      {plus && <div>{plus.name} {cardDescPlainText(plus.description)}{!(item.document.upgradedEffects as unknown[])?.length?'（通常効果を2回）':''}</div>}
      {item.kind==='recipes' && <span>試遊では材料2個を持って戦闘を始めます。バックパックで先頭の瓶から調合してください。</span>}
      {run && <div>所持レリック {run.relics.map(id=>refs.relics?.find(r=>r.id===id)?.name??id).join('・')||'なし'}</div>}
    </div>}
    <div className="trial-run">
      <button disabled={busy||pending||blocked||!!steps} onClick={()=>{jump(null);view(0);warn('');setSteps([])}}>試遊を開始</button>
      <button disabled={busy||blocked||!steps} onClick={()=>{view(0);warn('');setSteps([])}}>最初から</button>
      <button disabled={busy||!steps?.length} onClick={()=>setSteps(steps!.slice(0,-1))}>1手戻る</button>
      <button disabled={!steps} onClick={()=>{setTrial(undefined);setSteps(null);jump(null);warn('');setBusy(false)}}>試遊を終了</button>
      <small>{w} × {h}・{busy?'試遊を計算中':shown||'表示を確認中'}・{steps?.length??0} 手・{scene?'場面へ飛ぶ（'+scene.turn+' ターン目から）':normal?'通常抽選':unit?'指定試遊（仮の召喚札）':inventory||storeCard?'指定試遊（所持品）':actor?'指定試遊':'指定試遊（手札固定）'}{branch!==null&&!normal?'・分岐指定中':''}</small>
    </div>
    <p className="problem" role="alert">{problem ? '⚠ '+problem : blocked && steps ? '入力が未完成のため、試遊は前回の表示のままです。' : ''}</p>
    {/* 試遊条件は、試遊の途中で増える操作（下の枠）より上に置く。戦闘が始まっても位置が変わらない。 */}
    <details>
      <summary>試遊条件（{refs.characters.find(c=>c.id===hero)?.name??hero}・{character?Number(item.document.startingGold):setup.gold} G・シード {setup.seed}）</summary>
      <div className="form">
        {!own && <>
          <Pick title="保存した条件" kind="presets" refs={refs} id={preset} change={id=>{
            pick(id);configure((items.find(i=>i.kind==='presets'&&i.id===id)?.document as Setup)??defaults)
          }}/>
          <Conditions value={setup} refs={refs} update={configure} subject={inventory?item.kind:summonEnemy?'units':actor?item.kind:undefined}/>
        </>}
        <label className="check"><input type="checkbox" checked={normal} onChange={e=>{mode(e.target.checked);setSummonEnemy(false)}}/>通常の出現条件で試す（反映候補のみ）</label>
        {item.kind==='enemies' && <label className="check"><input type="checkbox" disabled={normal} checked={summonEnemy} onChange={e=>setSummonEnemy(e.target.checked)}/>敵を味方として召喚する</label>}
        {encounter && <label className="check"><input type="checkbox" checked={fromMap} onChange={e=>setFromMap(e.target.checked)}/>地図から開戦</label>}
        {card && !normal && <label className="check"><input type="checkbox" checked={storeCard} onChange={e=>store(e.target.checked)}/>選択報酬として受け取る</label>}
        {(item.kind==='potions'||item.kind==='relics') && !normal && <label className="check"><input type="checkbox" disabled={!!steps} checked={shopping} onChange={e=>shop(e.target.checked)}/>商人から購入して試す</label>}
        {((card&&!storeCard)||potion) && <label className="check"><input type="checkbox" checked={upgraded} disabled={normal} onChange={e=>upgrade(e.target.checked)}/>強化済みで試す</label>}
        {event && !normal && <label>確率分岐（空欄は通常）<input type="number" min={1} value={branch==null?'':branch+1} onChange={e=>force(e.target.value?Number(e.target.value)-1:null)}/></label>}
      </div>
    </details>
    <SceneForm refs={refs} docs={docs} hero={setup.hero} busy={busy||pending||blocked}
      start={next=>{jump(next);view(0);warn('');setTrial(undefined);setSteps([])}}/>
    <div className="trial-ops">
      <span className="trial-state">{run ? <>HP {run.currentHp}/{run.maxHp}・{run.gold} G・デッキ {run.deck.length} 枚{run.pendingBattleEffects?.length ? '・'+run.pendingBattleEffects.join('・') : ''}
        {battle && <>・ターン {battle.turn}・エナジー {battle.energy}{battle.outcome==='Victory'?'・勝利':battle.outcome==='Defeat'?'・敗北':''}</>}</>
        : steps ? '試遊を準備中' : '試遊していません'}</span>
      {trial?.mapTarget!=null && <button disabled={busy} onClick={()=>push({action:'battle'})}>戦闘マスへ進む</button>}
      {run && (run.partyMembers?.length??0)>1 && run.partyMembers!.map((m,i)=><button key={m.memberId} aria-pressed={member===i} title={m.characterId} onClick={()=>view(i)}>
        {refs.characters.find(c=>c.id===m.characterId)?.name??m.characterId}</button>)}
      {staged && !scene && <InventoryOps preview={trial?.display??preview} run={run} battle={battle} member={member} busy={busy||blocked||pending} push={push}/>}
      {run && !battle && !staged && (inventory||storeCard) && <>
        {trial?.price!=null && <>
          <button disabled={busy} onClick={()=>push({action:'buy'})}>購入 {trial.price} G</button>
          <button disabled={busy} onClick={()=>push({action:'cancel'})}>購入をやめる</button>
          {item.kind==='potions' && <button disabled={busy} onClick={()=>push({action:'buy',confirmFull:true})}>満杯でも購入</button>}
        </>}
        {item.kind==='potions' && <button disabled={busy} onClick={()=>push({action:'upgrade'})}>工房で薬をすべて強化</button>}
        {choosing ? pendingReward
          ? <button disabled={busy} onClick={()=>push({action:'backpack',packAction:'reselect',itemId:pendingReward.id})}>受取先を選び直す</button>
          : <><span>報酬の受取先</span>
            <button disabled={busy} onClick={()=>push({action:'reward',rewardId:card,member:0})}>デッキ</button>
            <button disabled={busy} onClick={()=>push({action:'store'})}>バックパック（2×3）</button>
            <button disabled={busy} onClick={()=>push({action:'reward',member:0})}>見送る</button></>
          : <button disabled={busy} onClick={()=>push({action:'battle'})}>戦闘へ進む</button>}
      </>}
      {run?.activeReward && !battle && !storeCard && <span tabIndex={-1} id="trial-reward">イベントの報酬
        {run.activeReward.cardChoices.map(id=><button key={id} disabled={busy}
          onClick={()=>push({action:'reward',rewardId:id,member})}>{preview.cards[id]?.name??id}</button>)}
        <button disabled={busy} onClick={()=>push({action:'reward',member})}>見送る</button>
      </span>}
      {!inventory && (item.kind==='events'||waiting) && <button disabled={busy || !waiting || run!.activeEvent!.chosenIndex==null || !!run!.activeEvent!.pendingCardSelection || !!run!.activeEvent!.pendingRelicSelection}
        onClick={()=>push({action:'battle'})}>次の戦闘へ</button>}
      {/* 枠の中の実画面が小さくて押しにくい時のための操作。カードの名前だけを並べる。 */}
      {battle && <span className="trial-hand" role="group" aria-label="手札を使う">手札
        {battle.hand.map((c,i)=>{
          const title=(trial?.display??preview).cards[c.cardDefinitionId]?.name??(unit && c.cardDefinitionId.startsWith('summon.')?'召喚 '+String(item.document.name):c.cardDefinitionId)
          return <button key={c.instanceId} disabled={busy} aria-label={title+'を使う'} title={title+'を使う'}
            onClick={()=>push({action:'play-card',handIndex:i,cardInstanceId:c.instanceId})}>{title}</button>
        })}
        <button disabled={busy||battle.phase!=='PlayerInput'} onClick={()=>push({action:'end-turn',isReady:!seat?.isReady})}>{seat?.isReady?'準備を取り消す':'ターン終了'}</button>
      </span>}
    </div>
    {staged && !scene && <InventorySummary item={item} preview={trial?.display??preview} run={run} battle={battle}
      trial={trial} member={member} normal={normal} labels={labels}/>}
    {(actor||(inventory||storeCard)&&battle) && !scene && <ActorLog item={item} seat={seat} battle={battle} preview={trial?.display??preview} refs={refs} labels={labels} trial={trial} busy={busy} push={push}/>}
    {run && <details><summary>デッキと補正・操作記録</summary><pre>{JSON.stringify({deck:run.deck,stats:run.heroStats,bonuses:run.statBonuses,steps},null,2)}</pre></details>}
    {card && active && <>
      <p className="trial-card"><code>{preview.cards[card]?.code}</code> {cardDescPlainText(preview.cards[card]?.description??'',names)}</p>
      <CardValuePanel spec={active} poolKinds={item.document.poolKinds} cards={refs.cards}/>
      <details><summary>取得候補の変化</summary>{Object.entries(preview.after).map(([id,n])=>
        <div key={id}>{id} {preview.before[id]} → {n}</div>)}</details>
    </>}
    {preview.art[key(item)] && <img alt="使用素材" src={preview.art[key(item)]}/>}
  </div>
}
