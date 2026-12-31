import { BackpackWindow } from '../components/Backpack'
import type { PackEdit } from '../api/types'
import { GoodsPage } from '../v2/screens/codex/GoodsPage'
import { ActorStage } from './ActorStage'
import { InventoryStage } from './InventoryStage'
import type { FrameState } from './Trial'
import { CardsPage } from '../v2/screens/codex/CardsPage'
import { codexCards } from '../v2/screens/codex/codexModel'
import { CardFace } from '../v2/ui/CardFace'
import { BattleView } from '../v2/battle/BattleView'
import { installPixelKit } from '../v2/ui/pixelKit'
import { WorldCanvas } from '../v2/world/WorldCanvas'
import { usePlace } from '../v2/world/world'
import { RougeAd } from '../v2/world/RougeAd'
import { rougeAdOf } from '../v2/world/rougeSpots'
import { WorldMap } from '../v2/run/WorldMap'
import { EventLayer } from '../v2/run/EventLayer'
import { eventVotes, viewerOf } from '../v2/run/party'
import { projectSnapshotToMember } from '../party/partyView'
import { fieldPlace } from '../v2/world/places'
import { fightPlace, mapPlace, runEventPlace } from '../v2/run/scenePlace'
import '../v2/styles/pixel.css'
import '../v2/styles/compact.css'
import '../v2/styles/front.css'
import '../v2/styles/run.css'
import '../v2/styles/codex.css'

installPixelKit()
const noop=()=>{}
export default function GameStage({state,next,pack}:{state:FrameState,next:()=>void,pack:(edit:PackEdit)=>Promise<void>}) {
  const {trial,card}=state
  const item=state.inventory
  const raw=trial?.snapshot.run
  const member=raw ? viewerOf(raw,raw.partyMembers?.[state.member]?.memberId??null) : ''
  const run=trial && projectSnapshotToMember(trial.snapshot,member).run
  const event=run?.activeEvent
  const place = !run ? state.inventory || (state.actor && state.book) ? 'codex' : state.actor ? 'select' : fieldPlace(1)
    : trial?.battle ? fightPlace(trial.tileKind ?? 'Enemy', run, trial.snapshot.map)
    : trial?.mapTarget != null ? mapPlace(run, trial.snapshot.map) : runEventPlace(run, trial?.snapshot.map) ?? fightPlace('Enemy', run, trial?.snapshot.map)
  usePlace(place)
  // 虚飾の廃都の塔の画面（ゲームの画面と同じ物を重ねる。無いと、消えた画面のまま見える）。
  const ad = run && (trial?.battle || trial?.mapTarget != null) ? rougeAdOf(place, run, trial.tileKind ?? 'Enemy') : null
  return <div className="kv-stage"><WorldCanvas/><div className="kv-app" data-kv-screen="run"><div className="kv-app__screen">
    {ad && <RougeAd place={place} spot={ad} dim={0}/>}
    {trial?.battle ? <BattleView accountId="trial" snapshot={trial.snapshot} kind={trial.tileKind??"Enemy"} onReady={noop} onHp={noop} onResolved={noop}/>
      :state.staged ? <InventoryStage key={member} state={state} run={run}/>
      :run && state.storeCard && run.activeReward?.cardStatus==='Pending' && !run.backpack.items.some(i=>i.origin==='RewardCard')
        ? <div style={{display:'grid',placeItems:'center',height:'100%'}}><CardFace cardId={card!} scale={2}/></div>
      :run && (item||state.storeCard) ? <BackpackWindow bag={run.backpack} onEdit={pack} onClose={next}/>
      :trial?.mapTarget!=null ? <WorldMap snapshot={trial.snapshot} locked={false} travelling={false} losesReward={false}
        onMove={id=>{if(id===trial.mapTarget)next()}} onEnterStart={noop} onReopen={noop}
        say={{text:'戦闘マス '+trial.mapTarget+' へ進む'}}/>
      :event && run && raw ? <EventLayer key={member} event={event} leadsToReward={!!run.activeReward} onClose={run.activeReward ? ()=>window.parent.postMessage({type:'reward'},location.origin) : next}
        tools={{accountId:'trial',busy:false,run,map:trial?.snapshot.map,me:member,votes:eventVotes(raw,member,{}),
          perform:async (_,cmd)=>{try {await cmd();return true} catch {return false}}}}/>
      :item && item.kind==='backpacks' ? <BackpackWindow bag={{width:Number(item.document.width),height:Number(item.document.height),items:[]}} onEdit={async()=>{}} onClose={noop}/>
      :item && item.kind==='recipes' ? <main className="kv-screen kv-codex"><h1 className="kv-ribbon kv-codex__title">{String(item.document.name)}</h1>
        <div className="kv-codex__page"><GoodsPage kind="potions" allIds={[...new Set([item.document.first,item.document.second,item.document.result].map(String).filter(id=>id&&id!=='*'))]}
          discovered={state.discovered?[item.document.first,item.document.second,item.document.result].map(String):[]}/></div></main>
      :item ? <main className="kv-screen kv-codex"><h1 className="kv-ribbon kv-codex__title">図鑑</h1>
        <div className="kv-codex__page"><GoodsPage kind={item.kind==='relics'?'relics':'potions'} allIds={[item.id]} discovered={state.discovered?[item.id]:[]}/></div></main>
      :state.actor ? <ActorStage state={state}/>
      :card && state.book ? <CardsPage cards={codexCards([card],state.discovered?[card]:[],state.data.cards,{})} people={[]}/>
      :card && <div style={{display:'flex',justifyContent:'center',alignItems:'center',gap:56,height:'100%'}}>
        <CardFace cardId={card} scale={2.3}/><CardFace cardId={card} upgraded scale={2.3}/>
      </div>}
  </div></div></div>
}
