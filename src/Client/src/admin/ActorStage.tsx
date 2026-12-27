import { useState } from 'react'
import type { CharacterCatalog } from '../api/catalog'
import type { SummonCardCatalog } from '../api/summonCards'
import { cardNames, charactersForPick } from '../screens/characterPickCatalog'
import { SummonReveal } from '../v2/run/SummonReveal'
import { HeroRing, HeroShelf, HeroWindow, StartDeck } from '../v2/screens/HeroPick'
import { FoePage } from '../v2/screens/codex/FoePage'
import { PeoplePage } from '../v2/screens/codex/PeoplePage'
import { CLASS_ORDER } from '../v2/ui/labels'
import type { FrameState } from './Trial'

/** 候補だけを読む iframe。キャラ選択から通常ランを開始するボタンは置かない。 */
export function ActorStage({state}:{state:FrameState}) {
  const {data,actor,book,discovered} = state
  const [deck,open] = useState(false)
  const [picked,pick] = useState<string>()
  if (!actor) return null
  const {id,kind} = actor
  const bestiary=data.bestiary
  if (kind==='characters' && !book) {
    const heroes=charactersForPick(data.catalogs.characters as CharacterCatalog,data.cards)
    const hero=heroes[picked??id]??heroes[id]
    if (!hero) return null
    const groups=CLASS_ORDER.map(klass=>({klass,members:Object.values(heroes).filter(h=>
      h.characterClass===klass && (!h.hidden || h.id===id))})).filter(g=>g.members.length)
    return <main className="kv-screen kv-select">
      <header className="kv-select__top"><h1 className="kv-ribbon kv-select__title">キャラクター選択</h1></header>
      <HeroShelf groups={groups} shown={hero.id} disabled={false} onPick={pick}/>
      <HeroRing id={hero.id}/>
      <HeroWindow roster={{heroes,groups,names:cardNames(data.cards),first:id,failed:false,retry:()=>{}}}
        hero={hero} onDeck={()=>open(true)}>{null}</HeroWindow>
      {deck && <StartDeck hero={hero} onClose={()=>open(false)}/>}
    </main>
  }
  if (kind==='units' && !book) {
    const meta=data.catalogs['summon-cards'] as SummonCardCatalog
    return meta.sources[id] && <SummonReveal cardId={'summon.'+id+'.r1.c0.hf'} meta={meta} revealed busy
      onRevealed={()=>{}} onTake={()=>{}} onClose={()=>{}}/>
  }
  if (kind==='encounters') return null
  return <main className="kv-screen kv-codex">
    <h1 className="kv-ribbon kv-codex__title">図鑑</h1>
    <div className="kv-codex__page">
      {kind==='enemies'
        ? <FoePage bestiary={{...bestiary,allKnownEnemyIds:[id],encounteredEnemyIds:discovered?[id]:[]}}/>
        : <PeoplePage people={(kind==='units'?bestiary.allyCharacters:bestiary.playerCharacters)
          .filter(p=>p.id===id).map(p=>({...p,isDiscovered:discovered}))}/>}
    </div>
  </main>
}
