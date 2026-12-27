import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { InventoryFields, PoolFields } from './InventoryFields'
import { blank, index, references, rename, spec, summaries, type Item } from './model'
import { pictureOf } from './pictures'

function Editor({start,others=[]}:{start:Item,others?:Item[]}) {
  const [item,change]=useState(start)
  return <>
    {item.kind==='actStartRelicPools'
      ? <PoolFields item={item} change={change} refs={summaries(others)} docs={index(others)}/>
      : <InventoryFields item={item} patch={patch=>change({...item,document:{...item.document,...patch}})}/>}
    <pre data-testid="item">{JSON.stringify(item)}</pre>
  </>
}
const current=():Item=>JSON.parse(screen.getByTestId('item').textContent!)
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))

describe('所持品を空から作る',()=>{
  it('有効な版に取得・常時・戦闘の効果を足し、素材なしでも試遊用に保持する',()=>{
    render(<Editor start={blank('relics','ring')}/>)
    click('取得時の最大HPを追加')
    click('常時の商店割引を追加')
    click('戦闘開始時のブロックを追加')
    const item=current()
    expect(item.publish).toBe(false)
    expect(pictureOf(item,index([item]))).toBeNull()
    expect(spec(item.document)?.effects).toEqual([
      expect.objectContaining({trigger:'OnPickup',action:'gainMaxHp'}),
      expect.objectContaining({trigger:'Passive',amount:-15}),
      expect.objectContaining({trigger:'OnBattleStart',amount:5}),
    ])
  })

  it('形状を上から描き、戦闘中だけの効果と戦闘外回復を混ぜられる',()=>{
    render(<Editor start={blank('potions','dew')}/>)
    click('1マス品')
    expect(current().document).toMatchObject({shape:'#',isPotion:false})
    click('縦の薬')
    expect(current().document).toMatchObject({shape:'#/#',isPotion:true})
    click('L字')
    click('左から2列・上から2行')
    expect(current().document.shape).toBe('##/##')
    fireEvent.change(screen.getByLabelText('形状の列数'),{target:{value:'3'}})
    click('左から3列・上から2行')
    click('戦闘外でも使える回復を追加')
    click('味方単体にブロックを追加')
    expect(current()).toMatchObject({publish:false,document:{
      shape:'##./###',effects:[{action:'heal',battleOnly:false},{action:'block',side:'ally',battleOnly:true}],
    }})
  })

  it('候補を検索・追加・移動でき、先頭のアイコンと候補の参照が追従する',()=>{
    const others=['ring','amulet','stone'].map(id=>({...blank('relics',id),new:false}))
    render(<Editor start={blank('actStartRelicPools','act2')} others={others}/>)
    const query=screen.getByLabelText('候補を検索')
    fireEvent.change(query,{target:{value:'amu'}})
    expect(screen.queryByRole('option',{name:/ring/})).toBeNull()
    fireEvent.change(query,{target:{value:''}})
    for(const {id} of others)fireEvent.change(screen.getByLabelText('レリックを追加'),{target:{value:id}})
    expect(screen.queryByRole('option',{name:/ring/})).toBeNull()
    click('2番を上へ')
    expect(current().document).toEqual({act:2,relicIds:['amulet','ring','stone']})
    expect(pictureOf(current(),index(others))?.src).toContain('relics/amulet.png')
    expect(references(rename([current()],others[1],'charm')[0])[0].target).toBe('relics/charm')
  })

  it('試遊条件の強化形態は原本と同じ文書を引き、改名後も + を保つ',()=>{
    const item=blank('potions','dew')
    const preset=blank('presets','sample')
    preset.document.potions=['dew+']
    expect(references(preset)).toContainEqual({path:'$.potions[0]',target:'potions/dew'})
    expect(rename([preset],item,'rain')[0].document.potions).toEqual(['rain+'])
  })
})
