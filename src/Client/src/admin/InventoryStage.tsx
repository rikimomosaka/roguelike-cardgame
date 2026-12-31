import { useState } from 'react'
import { editBackpack } from '../api/rewards'
import type { RunStateDto } from '../api/types'
import { BackpackWindow } from '../components/Backpack'
import { needsSorting } from '../components/packLayout'
import { GoodsPage } from '../v2/screens/codex/GoodsPage'
import { Sheet } from '../v2/ui/kv'
import { PALM_BOARD, useStageSize } from '../v2/ui/useStageSize'
import { ActStartLayer } from '../v2/run/ActStartLayer'
import { DeckViewer, type BagTab } from '../v2/run/DeckViewer'
import { EventLayer } from '../v2/run/EventLayer'
import { MerchantLayer } from '../v2/run/MerchantLayer'
import { RestLayer } from '../v2/run/RestLayer'
import { RunHeader } from '../v2/run/RunHeader'
import { WorldMap } from '../v2/run/WorldMap'
import type { RunTools } from '../v2/run/runTools'
import type { FrameState } from './Trial'

export function InventoryStage({state,run}:{state:FrameState,run?:RunStateDto}) {
  const {kind,id}=state.inventory!
  const stage=useStageSize()
  const [panel,open]=useState<BagTab|'pack'|'menu'|null>(()=>!run||run.activeMerchant||run.activeActStartRelicChoice||
    run.activeEvent||run.activeRestPending?null:kind==='potions'?'pack':'relics')
  const [busy,wait]=useState(false)
  const [map,showMap]=useState(false)
  if(!run)return kind==='actStartRelicPools'?null:<main className="kv-screen kv-codex">
    <h1 className="kv-ribbon kv-codex__title">図鑑</h1>
    <div className="kv-codex__page">
      <GoodsPage kind={kind==='potions'?'potions':'relics'} allIds={[id]} discovered={state.discovered?[id]:[]}/>
    </div>
  </main>
  const close=()=>open(null)
  const tools:RunTools={accountId:'trial',busy,run,map:state.trial?.snapshot.map,me:run.partyMembers?.[state.member]?.memberId,
    perform:async(_,command)=>{
      wait(true)
      try {await command();return true} catch {return false} finally {wait(false)}
    }}
  const layer=run.activeActStartRelicChoice?'relic':run.activeMerchant?'merchant':run.activeRestPending?'rest':run.activeEvent?'event':undefined
  const peek=()=>showMap(true)
  const back=()=>showMap(false)
  return <main className="kv-screen kv-run" data-layer={layer} data-peek={map||undefined}>
    {state.trial&&<WorldMap snapshot={{...state.trial.snapshot,run}} locked travelling={false} losesReward={false}
      peek={map&&layer?{label:'元の場面に戻る',onBack:back}:undefined}
      onMove={back} onEnterStart={back} onReopen={back}
      say={!layer?{text:'試遊の行から行き先を選べます'}:undefined}/>}
    {run.activeActStartRelicChoice&&<ActStartLayer tools={tools} relicIds={run.activeActStartRelicChoice.relicIds} onClose={peek}/>}
    {run.activeMerchant&&<MerchantLayer tools={tools} inventory={run.activeMerchant} onClose={close}/>}
    {run.activeRestPending&&<RestLayer tools={tools} onClose={peek}/>}
    {run.activeEvent&&<EventLayer event={run.activeEvent} tools={tools} leadsToReward={!!run.activeReward} onClose={peek}/>}
    <RunHeader run={run} onHero={()=>open('hero')} onDeck={()=>open('deck')} onPack={()=>open('pack')} onMenu={()=>open('menu')}
      onMap={layer?()=>showMap(!map):undefined} mapOpen={map}/>
    {panel==='menu'&&<Sheet title="試遊の持ち物" onClose={close}>
      <button className="kv-btn" onClick={()=>open('relics')}>所持レリック</button>
      <button className="kv-btn" onClick={()=>open('pack')}>バックパック</button>
    </Sheet>}
    {panel&&panel!=='menu'&&panel!=='pack'&&<DeckViewer start={panel} run={run} onClose={close}/>}
    {(panel==='pack'||needsSorting(run.backpack))&&<BackpackWindow bag={run.backpack} boardSize={stage.compact?PALM_BOARD.road:undefined}
      onEdit={edit=>editBackpack('trial',edit)} onClose={close}/>}
  </main>
}
