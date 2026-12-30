import type { CombatActorDto, BattleStateDto, BattleParticipantDto } from '../api/types'
import { skillViews } from '../v2/battle/battleModel'
import type { CharacterCatalog, EnemyCatalog, UnitCatalog } from '../api/catalog'
import type { ReferenceCatalog } from '../screens/dev/StructuredJsonEditor'
import type { Doc, Item, Preview } from './model'
import type { Result } from './Trial'

type Props = {item:Item, preview:Preview, refs:ReferenceCatalog,
  /** サーバーが持つ選択肢の表示名（「分類:値」→ 名前）。特性の発動タイミングを日本語で出す。 */
  labels:Record<string,string>,
  trial?:Result, battle?:BattleStateDto, seat?:BattleParticipantDto, busy:boolean, push:(step:Doc)=>void}

/**
 * 登場人物の試遊の記録。上から、文書の状態・操作（対象と技）・戦況（今の数字）・記録。
 * 発生順の記録と、今のターンの CPU の予定を分けて出す。
 */
export function ActorLog({item,preview,refs,labels,trial,battle,seat,busy,push}:Props) {
  const heroes=preview.catalogs.characters as CharacterCatalog
  const enemies=preview.catalogs.enemies as EnemyCatalog
  const units=preview.catalogs.units as UnitCatalog
  const skills=seat?heroes[seat.characterId]?.skills:undefined
  const reward=trial?.snapshot.run.activeReward
  const hero=heroes[item.id]
  const unit=units[item.id]
  const card=(id:string)=>preview.cards[id]?.name??id
  const actors=[...battle?.allies??[],...battle?.enemies??[]]
  const actorName=(instance:string)=>{
    const a=actors.find(a=>a.instanceId===instance)
    if(!a){
      const id=trial?.departed.find(d=>d.actor===instance)?.definition
      return id?(units[id]??enemies[id])?.name??instance:instance
    }
    const owner=battle?.participants?.find(p=>p.actorInstanceId===instance)
    const name=(a.definitionId==='hero'?heroes[owner?.characterId??'default']:units[a.definitionId]??enemies[a.definitionId])?.name
    return (a.side==='Enemy'?'敵':'味方')+(a.slotIndex+1)+' '+(name??a.definitionId)
  }
  // 編成は名前で出す（名前の無い編成は、敵の名前を並べた物）。
  const encounter=(id?:string)=>!id?'':id==='trial:enemy'?'単体':refs.encounters?.find(e=>e.id===id)?.name??id
  // 特性は、編集中のキャラの物なら名前で出す（ほかのキャラ・クラスの特性は ID のまま）。
  const trait=item.document.trait as Doc|undefined
  const traitName=(id:string)=>trait && trait.id===id && trait.name ? String(trait.name) : id
  const when=(trigger:string|null)=>trigger ? labels['characterTraitTriggers:'+trigger]??labels['triggers:'+trigger]??trigger : ''
  // 予告は、ある物だけを出す（0 を並べない）。
  const intent=(a:CombatActorDto)=>{
    const i=a.intent
    if(!i)return 'なし'
    const parts=[(i.attackSingle??0)>0 && '単体 '+i.attackSingle, (i.attackAll??0)>0 && '全体 '+i.attackAll, (i.attackRandom??0)>0 && 'ランダム '+i.attackRandom,
      (i.block??0)>0 && 'ブロック '+i.block, i.hasBuff && '強化', i.hasDebuff && '弱体', i.hasHeal && '回復'].filter(Boolean)
    return parts.length?parts.join('・'):'なし'
  }
  const plays=trial?.replay.entries.filter(e=>e.actorInstanceId&&(e.card||e.ability))??[]
  return <div className="actor-log">
    {hero && <p className="facts">
      <span className="chip" title="通常のキャラ選択で選べるかどうか。サーバーの設定（Characters:PlayableClasses・PlayableIds）で決まります">
        {hero.hidden?'教材専用':hero.playable===false?'準備中':preview.selectable.includes(item.id)?'選択許可あり':'選択許可が必要'}</span>
      <span className="chip">初期ゴールド {hero.startingGold} G</span></p>}
    {unit && <p className="facts"><span className="chip">レリック {unit.ownedRelicIds?.join('・')||'なし'}</span><span className="chip">消耗品 {unit.potions?.join('・')||'なし'}</span></p>}
    {battle && trial && <>
      <div className="picked"><span>対象</span>
        {battle.enemies.map((e,i)=><button key={e.instanceId} disabled={busy||e.currentHp<=0||battle.phase!=='PlayerInput'}
          aria-pressed={battle.targetEnemyIndex===i} onClick={()=>push({action:'set-target',side:'Enemy',slotIndex:i})}>{actorName(e.instanceId)}</button>)}
        <button disabled={busy||battle.phase!=='PlayerInput'||seat?.isReady} title="このターンの残りを CPU に任せます" onClick={()=>push({action:'auto-play'})}>AUTO</button>
      </div>
      {!!skills?.length && <div className="picked"><span>技</span>
        {skillViews(battle,skills,{busy,ready:seat?.isReady??false}).map(s=>
          <button key={s.id} disabled={!!s.reason} onClick={()=>push({action:'use-'+s.id+'-skill'})}>
            {s.kind} {s.name}{s.reason && '（'+s.reason+'）'}
          </button>)}
      </div>}
      <h3>戦況 <small>編成 {encounter(trial.actualEncounter)}・ゲージ {battle.comboGauge}</small></h3>
      <table><tbody>
        {actors.map(a=><tr key={a.instanceId} data-side={a.side} data-down={a.currentHp<=0||undefined} title={a.instanceId}>
          <th scope="row">{actorName(a.instanceId)}</th>
          <td>HP {a.currentHp}/{a.maxHp}</td>
          <td>ブロック {a.blockDisplay}</td>
          <td>{a.side==='Ally' ? '予約 '+(a.attackSingleDisplay+a.attackAllDisplay+a.attackRandomDisplay) : '予告 '+intent(a)}
            {a.currentMoveId && '・行動 '+a.currentMoveId}</td>
        </tr>)}
      </tbody></table>
      <h3>記録</h3>
      <ul className="events">
        {trial.timeline ? trial.timeline.map((e,i)=><li key={i}>
          <span className="tag">{({OpeningAction:'登場時',CharacterTraitTriggered:'特性',ActorDeath:'退場',UsePotion:'使用',UseCharacterSkill:'技',
            PlayCard:'行動',EnemyCardAction:'行動'} as Record<string,string>)[e.kind]??'発動'}</span>
          {e.actor && actorName(e.actor)}「{e.label}」{e.kind==='CharacterTraitTriggered' && <small>{when(e.scope)} {e.amount} 回目</small>}
        </li>):<>
        {trial.openings.map((o,i)=><li key={'o'+i}><span className="tag">登場時</span>{actorName(o.casterInstanceId)}「{card(o.cardId)}」</li>)}
        {trial.activations.map((e,i)=><li key={'a'+i}><span className="tag">特性</span>{actorName(e.casterInstanceId)}「{traitName(e.note)}」
          <small>{[when(e.scope),e.amount!=null && e.amount+' 回目'].filter(Boolean).join('・')}</small></li>)}
        {plays.map(e=><li key={e.sequence}><span className="tag">行動</span>{actorName(e.actorInstanceId!)}「{e.card?.displayName??e.ability?.displayName}」
          {e.targetActorInstanceIds.length>0 && <small>→ {e.targetActorInstanceIds.map(actorName).join('・')}</small>}</li>)}
        {trial.departed.map((d,i)=><li key={'d'+i}><span className="tag" data-on="true">退場</span>{actorName(d.actor)}</li>)}
        </>}
        {reward && <li><span className="tag" data-on="true">報酬</span>{reward.gold} G {reward.potionId} {reward.cardChoices.map(card).join('・')}</li>}
      </ul>
      {trial.timeline && plays.length>0 && <details><summary>今のターンの CPU の札と技</summary>
        {plays.map(e=><p key={e.sequence}>{actorName(e.actorInstanceId!)}「{e.card?.displayName??e.ability?.displayName}」</p>)}
      </details>}
      <details><summary>初手・現在の手札</summary>
        {trial.firstHands.map(p=><p key={p.actor}>初手 {actorName(p.actor)} {p.cards.map(card).join('・')}</p>)}
        {battle.participants?.map(p=><p key={p.actorInstanceId}>現在 {actorName(p.actorInstanceId)} {p.hand.map(c=>card(c.cardDefinitionId)).join('・')}</p>)}
      </details>
    </>}
  </div>
}
