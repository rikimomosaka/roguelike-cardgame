import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as api from './api'
import { Trial } from './Trial'
import { blank, defaults, summaries, type Doc, type Preview } from './model'

afterEach(()=>{
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('消耗品の試遊は実物の個体番号と対象を送り、失敗した操作だけを取り消す',async()=>{
  vi.stubGlobal('ResizeObserver',class { observe(){} disconnect(){} })
  const item=blank('potions','trial_potion')
  const base={id:item.id,name:'試作薬',shape:'##/#.',isPotion:true,targetSide:'Ally',description:'ブロック'}
  const plus={...base,id:item.id+'+',name:'試作薬+'}
  const catalogs={potions:{[base.id]:base,[plus.id]:plus},relics:[],characters:{},enemies:{},units:{}}
  const preview={cards:{},art:{},catalogs} as unknown as Preview
  const backpack={width:3,height:3,items:[{id:8,definitionId:plus.id,shape:plus.shape,origin:'Stored',position:{x:0,y:0}}]}
  const run={backpack,gold:1000,currentHp:40,maxHp:80,deck:[],relics:[]}
  const actor={side:'Ally',slotIndex:0,definitionId:'hero',instanceId:'owner',currentHp:40,maxHp:80,
    attackAllDisplay:0,attackSingleDisplay:0,attackRandomDisplay:0,statuses:{strength:2},blockDisplay:0}
  const battle={state:{allies:[actor],enemies:[],participants:[],backpack,hand:[],phase:'PlayerInput',turn:1}}
  const calls:Doc[][]=[]
  let reject=true
  vi.spyOn(api,'adminRequest').mockImplementation(async(route,_,body)=>{
    expect(route).toBe('trial')
    const {steps,potion,upgraded}=body as {steps:Doc[],potion:string,upgraded:boolean}
    expect(potion).toBe(item.id)
    expect(upgraded).toBe(true)
    calls.push(steps)
    if(steps.length===2&&reject){reject=false;throw Error('対象がいません')}
    const after=steps.length===2?{state:{...battle.state,backpack:{...backpack,items:[]}}}:battle
    return {snapshot:{run},battle:steps.length?after:null,inventoryLog:[],shopPrices:[1000],
      firstHands:[],replay:{entries:[]},activations:[],openings:[],departed:[]}
  })
  render(<Trial item={item} items={[item]} session="trial" blocked={false} pending={false}
    preview={preview} refs={{...summaries([item]),characters:[]}} labels={{'statuses:strength':'攻勢'}}
    shared={defaults} share={()=>{}} screen={{size:0,v1:false}} show={()=>{}}/>)
  expect(screen.getByText(/通常を2回/)).toBeVisible()
  fireEvent.click(screen.getByLabelText('強化済みで試す'))
  fireEvent.click(screen.getByRole('button',{name:'試遊を開始'}))
  expect(await screen.findByText(/3\/9 マス/)).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'次の戦闘へ'}))
  fireEvent.click(await screen.findByRole('button',{name:'味方1に使用'}))
  expect(await screen.findByText(/対象がいません/)).toBeVisible()
  await waitFor(()=>expect(calls.map(c=>c.length)).toEqual([0,1,2,1]))
  expect(screen.getByText(/攻勢 2/)).toBeVisible()
  fireEvent.click(screen.getByRole('button',{name:'味方1に使用'}))
  expect(await screen.findByText(/0\/9 マス/)).toBeVisible()
  expect(calls.at(-1)?.[1]).toMatchObject({action:'use-potion',itemId:8,potionId:plus.id,targetAllyIndex:0})
  expect(calls.at(-1)?.[1]).not.toHaveProperty('targetEnemyIndex')
})
