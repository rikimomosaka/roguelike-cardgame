import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import { isCompact } from '../v2/ui/useStageSize'
import { readUiSkin } from '../uiSkin'
import { computeStageLayout, setStageLayout } from '../stage'
import { TooltipHost } from '../components/Tooltip'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { PresentationProvider } from '../presentation'
import { refreshCardCatalog, resetActorCatalogCaches } from '../api/catalog'
import { setPreviewTransportForFrame } from '../api/client'
import type { FrameState,Result } from './Trial'
import '../styles/fonts.css'
import '../styles/tokens.css'

const v1=readUiSkin()==='v1'
// iframe 専用の起動ファイル。外部にコンポーネントを公開しない。
// eslint-disable-next-line react-refresh/only-export-components
const Screen=lazy(()=>v1?import('./LegacyStage'):import('./GameStage'))
const root=createRoot(document.getElementById('root')!)
const send=(data:unknown)=>window.parent.postMessage(data,location.origin)
let state:FrameState
let sequence=0
let previewSerial=0
const waiters=new Map<number,{resolve:(r:Result)=>void,reject:(e:Error)=>void}>()
function command(action:string,body?:unknown):Promise<Result>{
  return new Promise((resolve,reject)=>{
    const id=++sequence
    waiters.set(id,{resolve,reject})
    send({type:'command',action,body,id})
    setTimeout(()=>{if(waiters.delete(id))reject(Error('試遊が切断されました'))},15000)
  })
}
// この文書の通信は候補 DTO と親の手順だけ。通常 API へフォールバックしない。
setPreviewTransportForFrame(async(method,path,body)=>{
  if(path==='/catalog/cards')return state.data.cards
  if(path.startsWith('/catalog/'))return state.data.catalogs[path.slice(9)]
  if(path.startsWith('/runs/current/battle/replay') && state.trial){
    const query=new URL(path,location.origin).searchParams
    const replay=state.trial.replay
    const actor=query.get('actorInstanceId')
    const participant=query.get('participantId')
    const turn=Number(query.get('turn'))||null
    const entries=replay.entries.filter(e=>(!actor||actor===e.actorInstanceId)&&(!participant||participant===e.participantId)
      &&(!turn||turn===e.turn)&&e.sequence>Number(query.get('afterSequence'))
      &&(!query.has('throughSequence')||e.sequence<=Number(query.get('throughSequence'))))
    return {...replay,entries,actorInstanceId:actor,participantId:participant,turn}
  }
  if(path==='/runs/current/battle/start')return state.trial?.battle
  if(path==='/runs/current/battle')return state.trial?.battle?.state
  if(path==='/runs/current/battle/finalize'||path==='/runs/current')return state.trial?.snapshot
  if(method==='POST' && (path==='/runs/current/backpack'||path==='/runs/current/battle/backpack')){
    const edit=body as import('../api/types').PackEdit
    const result=await command('backpack',{...edit,packAction:edit.action,id:edit.action==='chooseCard'?edit.cardId:undefined})
    return path.includes('/battle/')?result.battle:result.snapshot
  }
  if(method==='POST' && (path==='/act-start/choose'||path.startsWith('/merchant/')||path.startsWith('/rest/'))){
    const action=path==='/act-start/choose'?'act-choice':path.split('/').at(-1)!
    return (await command(action,body)).snapshot
  }
  if(method==='POST' && (path.startsWith('/event/')||path.startsWith('/runs/current/battle/'))){
    const action=path.split('/').at(-1)!
    const result=await command(action,body)
    return path.startsWith('/event/')?result.snapshot:action==='set-target'?result.battle?.state:result.battle
  }
  throw Error('隔離試遊では使えない操作です')
})
function layout(){
  const stage=computeStageLayout(innerWidth,innerHeight)
  setStageLayout(stage)
  const el=document.documentElement
  el.style.setProperty('--stage-width',stage.width+'px')
  el.style.setProperty('--stage-height',stage.height+'px')
  el.style.setProperty('--app-scale',String(stage.scale))
  el.style.setProperty('--stage-aspect',String(stage.width/stage.height))
  el.toggleAttribute('data-compact',isCompact(stage.scale))
}
layout()
window.addEventListener('resize',layout)
let check=0
let round=0
function inspect(){
  clearTimeout(check)
  const mine=++round
  check=window.setTimeout(async()=>{
    await document.fonts.ready
    // 出入りの動きの途中で測ると、動いている間だけの超過が、動きが終わった後も残る。終わるのを待ってから測る（繰り返す動きは待たない。長くても 2 秒）。
    const moving=(document.getAnimations?.()??[]).filter(a=>a.playState==='running'&&a.effect?.getComputedTiming().iterations!==Infinity)
    if(moving.length)await Promise.race([Promise.allSettled(moving.map(a=>a.finished)),new Promise(done=>setTimeout(done,2000))])
    if(mine!==round)return
    const warnings:string[]=[]
    // 字の無い部品（絵だけのボタンなど）は、読み上げ用の名前か、部品の種類で伝える（何がはみ出したのか分かるように）。
    const what=(el:HTMLElement)=>(el.innerText||el.getAttribute('aria-label')||el.getAttribute('alt')||el.title||'').trim().replace(/\s+/g,' ').slice(0,24)
      ||'（'+(typeof el.className==='string'&&el.className ? el.className.split(' ')[0] : el.tagName.toLowerCase())+'）'
    for(const el of document.querySelectorAll<HTMLElement>('button, .kv-choice__label, .kv-saybox__text, img')){
      // 手札の扇と地図は、作りとして表示域の外へ出る物がある（書いた内容の超過ではない）。
      if(!el.offsetWidth||el.closest('.kv-hand, .kv-map'))continue
      const r=el.getBoundingClientRect()
      if(el instanceof HTMLImageElement && el.complete && !el.naturalWidth)warnings.push('画像欠損 '+el.alt)
      if(r.right>innerWidth+1||r.bottom>innerHeight+1||r.left< -1||r.top< -1)warnings.push('表示域外 '+what(el))
      // 横の超過は、字が収まらない時の物。絵だけの部品は見ない（ますの中のドット絵は、シートの透明な余白が外へ出るので、いつも超過と数えてしまう）。
      if(el.innerText.trim() && el.scrollWidth>el.clientWidth+2)warnings.push('横に'+(el.scrollWidth-el.clientWidth)+'px 超過 '+what(el))
    }
    send({type:'layout',text:warnings.slice(0,5).join(' ／ ')||'表示枠の超過検出なし'})
  },450)
}
new MutationObserver(inspect).observe(document.body,{childList:true,subtree:true})
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==window.parent)return
  const msg=e.data
  if(msg.type==='result'){
    const w=waiters.get(msg.id)
    waiters.delete(msg.id)
    if(msg.error)w?.reject(Error(msg.error))
    else w?.resolve(msg.result)
  }
  if(msg.type!=='display')return
  const changed=!state || !msg.state.trial || msg.state.serial!==state.serial
  state=msg.state
  window.developmentArt=Object.fromEntries(Object.entries(state.data.art).map(([key,src])=>
    [key,!src && /^(relics|medicines|potions)\//.test(key)?'/assets/icons/map/unknown.png':src]))
  if(changed){
    resetActorCatalogCaches()
    void refreshCardCatalog()
  }
  root.render(<PresentationProvider><TooltipHost><CardArtHeroProvider heroId={state.hero}>
    <Suspense fallback={null}><Screen key={state.trial?'trial-'+state.serial:'preview-'+(++previewSerial)} state={state} pack={async edit=>{await command('backpack',edit)}} next={()=>void command('battle').catch(()=>{})}/></Suspense>
  </CardArtHeroProvider></TooltipHost></PresentationProvider>)
  inspect()
})
send({type:'ready'})
