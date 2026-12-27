import { fireEvent, render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Fields, Placement } from './Fields'
import { blank, index, previewable, readable, references, rename, summaries, title, type Item, type Preview } from './model'
import { pictureOf } from './pictures'
import type { DevContentEnums } from '../api/devContent'

const meta:DevContentEnums = {
  characterClasses:['Striker','Guardian'], characterTraitTriggers:['OnTurnStart','OnBattleStart','OnComboReached'],
  traitPassiveActions:['modifyCardCost'], actions:['block','attack','modifyCardCost'], scopes:['self','single'],
  sides:['ally','enemy'], tiers:['Weak','Strong','Elite','Boss'], effectConditionTypes:['comboAtMost'],
  optionLabels:{}, cardTypes:[], cardPoolClasses:[], cardPoolKinds:[], cardAbilities:[], contingencyTriggerTimings:[],
  rarities:[], selects:[], piles:[], triggers:[], amountSources:[], eventEffectTypes:[], eventConditionTypes:[],
  eventRarities:[], tileKinds:[], statuses:[], keywords:[],
}
function form(item:Item) {
  const refs=summaries([blank('cards','strike'),blank('enemies','beast')])
  const fields=()=><Fields item={item} refs={refs} meta={meta} change={next=>{item=next;view.rerender(fields())}}/>
  const view=render(fields())
  const node=(path:string,child:string)=>view.container.querySelector('[data-path="'+path+'"] '+child)!
  const select=(el:Element,value:string)=>fireEvent.change(el,{target:{value}})
  const add=(path:string)=>fireEvent.click(node(path,'> .content-json-add'))
  const option=(path:string,key:string)=>select(node(path,'> .content-json-known-property select'),key)
  return {doc:()=>item.document,add,option,node,select,field:(name:string,value:string)=>select(view.getByLabelText(name),value)}
}
it('空のキャラに初期札、登場時行動、特性、常時効果、追加条件、戦技と奥義を設定する',()=>{
  const hero=blank('characters','new_hero')
  expect(hero.publish).toBe(false)
  const {field,add,option,doc,node,select}=form(hero)
  field('名前','試作剣士')
  field('初期デッキに追加','strike')
  field('登場時行動に追加','strike')
  option('$','trait')
  select(node('$.trait','select'),'OnBattleStart')
  add('$.trait.effects')
  option('$.trait','clauses')
  add('$.trait.clauses')
  select(node('$.trait.clauses[0]','select'),'OnComboReached')
  add('$.trait.clauses[0].effects')
  option('$.trait','passives')
  add('$.trait.passives')
  option('$.trait.passives[0]','condition')
  add('$.skills')
  add('$.skills[0].effects')
  option('$.skills[0]','phaseEffects')
  add('$.skills[0].phaseEffects.calm')
  add('$.skills')
  expect(node('$.skills','> .content-json-add')).toBeDisabled()
  expect(doc()).toMatchObject({name:'試作剣士',deck:['strike'],openingActions:['strike'],
    trait:{trigger:'OnBattleStart',effects:[{action:'block'}],clauses:[{trigger:'OnComboReached',threshold:1}],
      passives:[{action:'modifyCardCost',condition:{type:'comboAtMost'}}]},
    skills:[{id:'tactical',phaseEffects:{calm:[{action:'block'}]}},{id:'ultimate'}]})
})
it.each(['units','enemies'] as const)('%s に同じ行動を2枚設定し、登場時の札は別に保つ',kind=>{
  const {field,add,doc}=form(blank(kind,'new_actor'))
  field('行動デッキに追加','strike')
  field('行動デッキに追加','strike')
  field('登場時行動に追加','strike')
  expect(doc()).toMatchObject({deck:[{cardId:'strike',count:2,priority:0,upgraded:false}],openingActions:['strike']})
  if(kind==='units'){
    add('$.skills')
    add('$.skills[0].effects')
    expect(doc().skills).toMatchObject([{id:'skill_1',effects:[{action:'block'}]}])
  }else{
    field('行動方式','move')
    add('$.moves')
    add('$.moves[0].effects')
    expect(doc().deck).toBeUndefined()
    expect(doc().moves).toMatchObject([{id:'new_move',nextMoveId:'new_move',effects:[{action:'block'}]}])
  }
})
it('同種複数の編成と敵由来の召喚・持ち主をまとめて改名し、説明と別種のIDは変えない',()=>{
  const {field,doc}=form(blank('encounters','pair'))
  field('敵を追加','beast')
  field('敵を追加','beast')
  const foe=blank('enemies','beast')
  const batch=[foe,{...blank('encounters','pair'),document:doc()},
    {...blank('cards','call'),owner:'beast',document:{name:'beast',unitId:'beast',cardId:'beast'}}]
  const next=rename(batch,foe,'new_beast')
  expect(next[1].document.enemyIds).toEqual(['new_beast','new_beast'])
  expect(next[2]).toMatchObject({owner:'new_beast',document:{name:'beast',unitId:'new_beast',cardId:'beast'}})
  expect(references(next[2],index(next)).map(r=>r.target)).toEqual(['enemies/new_beast','cards/beast','enemies/new_beast'])
})
it('名前の無い敵編成は敵の名前で出し、空から作った直後の検査の文は次の操作の文にする',()=>{
  const beast=blank('enemies','beast')
  beast.document.name='獣'
  const pair=blank('encounters','pair')
  pair.document.enemyIds=['beast','beast','wolf']
  const docs=index([beast,pair,blank('characters','hero_0001')])
  expect(title(pair,docs)).toBe('獣 ×2・wolf')
  expect(summaries([beast,pair]).encounters[0].name).toBe('獣 ×2・wolf')
  expect(title({...pair,document:{...pair.document,name:'群れ'}},docs)).toBe('群れ')
  expect(title(blank('encounters','empty'),docs)).toBe('empty')
  expect(readable('characters/hero_0001　deck must not be empty (id=hero_0001)',docs))
    .toBe('キャラ「hero_0001」　初期デッキが空です。「初期デッキに追加」でカードを入れてください。')
  expect(readable('enemies/beast　deck が空です (enemy id=beast)。',docs)).toBe('敵「獣」　行動デッキが空です。「行動デッキに追加」でカードを入れてください。')
  expect(readable('encounters/pair　enemyIds が空 (id=pair)',docs)).toBe('敵編成「獣 ×2・wolf」　敵がいません。「敵を追加」で敵を入れてください。')
  expect(readable("skill 'ultimate' effects must not be empty (character id=hero_0001)",docs)).toBe('奥義の効果が空です。「効果」に 1 つ以上足してください。')
  expect(readable("trait 't' clause effects must not be empty (character id=hero_0001)",docs)).toBe('特性の追加の発動条件の効果が空です。「効果」に 1 つ以上足してください。')
  expect(readable('知らない検査の文 (id=x)',docs)).toBe('知らない検査の文 (id=x)')
})
it('敵は、同じ分類の組込の絵を借りられる（画像 ID をそろえる）。キャラには出さない',()=>{
  const worm=blank('enemies','jaw_worm')
  let foe=blank('enemies','foe_0001')
  const hero=blank('characters','hero_0001')
  const place=(item:Item)=><Placement item={item} refs={summaries([worm,foe,hero])} docs={index([worm,foe,hero])} change={next=>{foe=next}}/>
  const view=render(place(foe))
  // 絵のシートがある文書だけが相手になる（作ったばかりの敵・自分自身は並ばない）。
  expect([...view.getByLabelText('組込の絵を借りる').querySelectorAll('option')].map(o=>o.value)).toEqual(['','jaw_worm'])
  fireEvent.change(view.getByLabelText('組込の絵を借りる'),{target:{value:'jaw_worm'}})
  expect(foe.document.imageId).toBe('jaw_worm')
  view.rerender(place(foe))
  expect(view.getByLabelText('組込の絵を借りる')).toHaveValue('jaw_worm')
  fireEvent.change(view.getByLabelText('組込の絵を借りる'),{target:{value:''}})
  expect(foe.document.imageId).toBe('foe_0001')
  view.rerender(place(hero))
  expect(view.queryByLabelText('組込の絵を借りる')).toBeNull()
  expect(view.getByLabelText('表示画像')).toBeInTheDocument()
})
it('プレビューの枠は、サーバーの候補に入っている文書だけに出す',()=>{
  const preview={cards:{strike:{}},bestiary:{},catalogs:{characters:{hero_0001:{}},enemies:{},units:{}}} as unknown as Preview
  expect(previewable(blank('characters','hero_0001'),preview)).toBe(true)
  expect(previewable(blank('enemies','beast'),preview)).toBe(false)
  expect(previewable(blank('encounters','pair'),preview)).toBe(true)
  expect(previewable(blank('cards','strike'),preview)).toBe(true)
  expect(previewable(blank('cards','draft'),preview)).toBe(false)
  expect(previewable(blank('events','event_0001'),preview)).toBe(true)
  expect(previewable(blank('assets','art_0001'),preview)).toBe(false)
  // 段階 4 より前のサーバーは、図鑑の内容を返さない。
  expect(previewable(blank('characters','hero_0001'),{...preview,bestiary:undefined} as unknown as Preview)).toBe(false)
})
it('ゲームの顔絵とシートを一覧に使い、候補の素材は反映版から隔離する',()=>{
  const page=window.developmentArt
  const hero=blank('characters','default')
  const foe=blank('enemies','jaw_worm')
  const unit=blank('units','new_summon')
  const image=blank('assets','test_image')
  image.document.png='data:image/png;base64,example'
  const docs=index([hero,foe,unit,image])
  expect(pictureOf(hero,docs)?.src).toContain('default')
  expect(pictureOf(foe,docs)?.src).toContain('jaw_worm')
  expect(pictureOf(unit,docs)).toBeNull()
  expect(pictureOf({...unit,art:image.id},docs)?.src).toBe(image.document.png)
  expect(window.developmentArt).toBe(page)
})
