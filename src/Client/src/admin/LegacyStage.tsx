import type { FrameState } from './Trial'
import { chooseEvent, chooseEventRelic, selectEventCards } from '../api/event'
import { EventScreen } from '../screens/EventScreen'
import { projectSnapshotToMember } from '../party/partyView'
import { Card } from '../components/Card'
import { cardDisplay } from '../components/cardDisplay'
import '../index.css'
import '../styles/pixel-frames.css'
import '../App.css'
import '../styles/Gilded.css'

export default function LegacyStage({state,next}:{state:FrameState,next:()=>void,pack?:(edit:import('../api/types').PackEdit)=>Promise<void>}) {
  const {card,trial}=state
  const member=trial?.snapshot.run.partyMembers?.[state.member]
  const event=(member&&trial ? projectSnapshotToMember(trial.snapshot,member.memberId).run : trial?.snapshot.run)?.activeEvent
  if(event&&!trial?.battle)return <div className="app-stage"><EventScreen event={event} onClose={next}
    onChoose={async index=>{await chooseEvent('trial',index)}}
    onSelectCards={async indices=>{await selectEventCards('trial',indices)}}
    onChooseRelic={async id=>{await chooseEventRelic('trial',id)}}/></div>
  const cards=trial?.battle?.state.hand.map(c=>({id:c.cardDefinitionId,upgraded:c.isUpgraded})) ??
    (card?[{id:card,upgraded:false},{id:card,upgraded:true}]:[])
  return <div className="app-stage" style={{display:'flex',alignItems:'center',justifyContent:'center',gap:16}}>
    {cards.map(({id,upgraded},i)=><Card key={i} cardId={id} {...cardDisplay(id,state.data.cards)} upgraded={upgraded}/>)}
  </div>
}
