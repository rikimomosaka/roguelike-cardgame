import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import * as api from './api'
import { Trial } from './Trial'
import { blank, defaults, index, summaries, type Doc, type Item, type Preview } from './model'

afterEach(()=>{
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const doc=(kind:string,id:string,document:Doc):Item=>({kind,id,document:{id,...document},new:false,publish:true})
const docs=index([
  doc('enemies','act3_boss',{name:'終焉の王'}),
  doc('enemies','vow_lion',{name:'三誓の輪獅子'}),
  doc('encounters','enc_b_act3_boss',{act:3,tier:'Boss',enemyIds:['act3_boss']}),
  doc('encounters','enc_b_oaths',{act:1,tier:'Boss',enemyIds:['vow_lion']}),
  doc('encounters','enc_s_crystal',{act:1,tier:'Late',enemyIds:['vow_lion','vow_lion']}),
  doc('characters','default',{name:'見習い'}),
  doc('characters','striker_sera',{name:'セラ'}),
])

function show() {
  vi.stubGlobal('ResizeObserver',class { observe(){} disconnect(){} })
  const item=blank('presets','preset_0001')
  const bodies:Doc[]=[]
  vi.spyOn(api,'adminRequest').mockImplementation(async(route,_,body)=>{
    expect(route).toBe('trial')
    bodies.push(body as Doc)
    return {snapshot:{run:{currentHp:99999,maxHp:99999,gold:1000,deck:[],relics:[],backpack:{width:3,height:3,items:[]}}},
      battle:{state:{allies:[],enemies:[],participants:[],hand:[],phase:'PlayerInput',turn:9,energy:3}},
      replay:{entries:[]},firstHands:[],activations:[],openings:[],departed:[]}
  })
  render(<Trial item={item} items={[item]} session="trial" blocked={false} pending={false}
    preview={{cards:{},art:{},catalogs:{}} as unknown as Preview} refs={summaries([...docs.values()])} labels={{}}
    shared={defaults} share={()=>{}} screen={{size:0,v1:false}} show={()=>{}} docs={docs}/>)
  const form=within(screen.getByText(/場面へ飛ぶ（開発用/).closest('details')!)
  return {bodies,form}
}

it('よく使う場面は、押すとすぐその編成・ターン・HP で始まる',async()=>{
  const {bodies,form}=show()
  fireEvent.click(form.getByRole('button',{name:'終焉の王 9 ターン目'}))
  await waitFor(()=>expect(bodies).toHaveLength(1))
  expect(bodies[0]).toMatchObject({steps:[],encounter:'enc_b_act3_boss',
    scene:{turn:9,hp:99999,maxHp:0,heroes:['default']},setup:{encounter:'',start:''}})
  expect(bodies[0]).not.toHaveProperty('card')
  expect(bodies[0]).not.toHaveProperty('event')
  expect(await screen.findByText(/ターン 9/)).toBeVisible()
  expect(screen.getByText(/場面へ飛ぶ（9 ターン目から）/)).toBeVisible()

  fireEvent.click(form.getByRole('button',{name:'三誓の輪獅子 ゲージ 8（2 ターン目）'}))
  await waitFor(()=>expect(bodies).toHaveLength(2))
  expect(bodies[1]).toMatchObject({encounter:'enc_b_oaths',scene:{turn:2,enemyGauge:8}})

  fireEvent.click(form.getByRole('button',{name:'第1層 通常の 3 戦目（後半グループ）'}))
  await waitFor(()=>expect(bodies).toHaveLength(3))
  expect(bodies[2]).toMatchObject({scene:{draw:'Late',act:1,turn:1}})
  expect(bodies[2].encounter).toBeUndefined()
})

it('入力した編成・主人公・ターン・HP・敵のゲージを、そのまま送る',async()=>{
  const {bodies,form}=show()
  const encounter=form.getByLabelText(/^編成/) as HTMLSelectElement
  // 編成は層・区分ごとにまとめ、名前の無い編成は敵の名前で出す。
  expect([...encounter.querySelectorAll('optgroup')].map(g=>g.label)).toEqual(['シードの山から引く','第1層・通常（後半）','第1層・ボス','第3層・ボス'])
  expect(within(encounter).getByRole('option',{name:'三誓の輪獅子 ×2（enc_s_crystal）'})).toBeTruthy()
  const start=form.getByRole('button',{name:'この場面から始める'})
  expect(start).toBeDisabled()
  fireEvent.change(encounter,{target:{value:'enc_b_oaths'}})
  fireEvent.change(form.getByLabelText(/^仲間を追加/),{target:{value:'striker_sera'}})
  fireEvent.change(form.getByRole('spinbutton',{name:'ターン'}),{target:{value:'3'}})
  fireEvent.change(form.getByRole('spinbutton',{name:'HP（0 で変えない）'}),{target:{value:'5000'}})
  fireEvent.change(form.getByRole('spinbutton',{name:'最大 HP（0 で変えない）'}),{target:{value:'9000'}})
  fireEvent.change(form.getByRole('spinbutton',{name:'敵のゲージ（空欄で変えない）'}),{target:{value:'4'}})
  fireEvent.click(start)
  await waitFor(()=>expect(bodies).toHaveLength(1))
  expect(bodies[0]).toMatchObject({encounter:'enc_b_oaths',
    scene:{turn:3,hp:5000,maxHp:9000,enemyGauge:4,heroes:['default','striker_sera']}})
  // ターンは 30 まで。
  fireEvent.change(form.getByRole('spinbutton',{name:'ターン'}),{target:{value:'99'}})
  expect(form.getByRole('spinbutton',{name:'ターン'})).toHaveValue(30)
  // 試遊を終了すると、場面から抜ける。
  fireEvent.click(screen.getByRole('button',{name:'試遊を終了'}))
  expect(screen.queryByText(/場面へ飛ぶ（3 ターン目から）/)).toBeNull()
})
