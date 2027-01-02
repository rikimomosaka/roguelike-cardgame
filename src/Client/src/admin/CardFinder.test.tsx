// カードを大きく見て探す窓（絞り込み・並び替え・頁分け・編集への入口）と、「空から作る」の開閉。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CardCatalogEntry } from '../api/catalog'
import type { DevContentEnums } from '../api/devContent'
import { CardFinder } from './CardFinder'
import { NO_FINDER, PAGE, costsOf, finderCards, findCards, pageOf, type Finder } from './finderModel'
import { blank, index, type Item, type Loaded } from './model'
import Workspace from './Workspace'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('./api', () => ({ adminRequest: request, AdminError: class extends Error { status = 0 } }))

const doc = (id: string, over: Partial<CardCatalogEntry> & { successor?: string } = {}): Item => {
  const { successor, name = id, rarity = 1, cardType = 'Attack', poolKinds = ['Reward'], poolClass = 'Striker', eligibleCharacterIds = [], code = null } = over
  const cost = 'cost' in over ? over.cost : 1
  return { kind: 'cards', id, new: false, publish: false, successor, document: { id, name, poolKinds, poolClass, eligibleCharacterIds, code,
    activeVersion: 'v1', versions: [{ version: 'v1', spec: { rarity, cardType, cost, effects: [] } }] } }
}
const entry = (item: Item, over: Partial<CardCatalogEntry>): CardCatalogEntry => {
  const [face] = finderCards(index([item]), undefined, [])
  const now = (item.document.versions as { spec: { rarity: number; cardType: string; cost: number | null } }[])[0].spec
  return { id: item.id, name: face.face.name, displayName: null, rarity: now.rarity, cardType: now.cardType, cost: now.cost ?? null, upgradedCost: null, upgradable: true,
    description: '', upgradedDescription: null, poolKinds: item.document.poolKinds as CardCatalogEntry['poolKinds'], poolClass: item.document.poolClass as CardCatalogEntry['poolClass'],
    eligibleCharacterIds: item.document.eligibleCharacterIds as string[], code: item.document.code as string | null, ...over }
}
const person = (id: string, characterClass: string, deck: string[] = []): Item => ({ ...blank('characters', id), new: false, document: { ...blank('characters', id).document, name: id, characterClass, deck } })

const slash = doc('striker_slash', { name: '居合', code: 'SXWCA01' })
const kin = doc('striker_kin', { name: '月影', code: 'S1KRS01', rarity: 2, cardType: 'Skill', cost: 2 })
const own = doc('striker_own', { name: '乱れ咲き', code: 'S1PEA01', rarity: 3, cost: 3, eligibleCharacterIds: ['sera'] })
const start = doc('sera_start', { name: '構え', code: 'S1DCS01', cardType: 'Skill', poolKinds: ['Basic'], cost: 0, eligibleCharacterIds: ['sera'] })
const legend = doc('striker_legend', { name: '緋天一閃', code: 'SXVLA01', rarity: 4, poolKinds: ['Legend'], cost: 10 })
const shield = doc('guardian_wall', { name: '城壁', code: 'GXWCS01', poolClass: 'Guardian', cardType: 'Skill' })
const common = doc('universal_step', { name: '足運び', code: 'UXWCS01', poolClass: 'Universal', cardType: 'Skill' })
const curse = doc('curse_sever', { name: '断絶', rarity: 5, cardType: 'Curse', poolKinds: [], poolClass: null, cost: null })
const claw = doc('enemy_claw', { name: '爪', poolKinds: [], poolClass: 'Enemy' })
const sera = person('sera', 'Striker', ['sera_start', 'sera_start'])
const shion = person('shion', 'Striker')
const wall = person('boran', 'Guardian')
const items = [slash, kin, own, start, legend, shield, common, curse, claw, sera, shion, wall]
const docs = index(items)
const catalog = {
  striker_slash: entry(slash, { description: '[K:finisher]\n敵単体に[N:7]アタック。', upgradedDescription: '敵全体に[N:9]アタック。' }),
  striker_kin: entry(kin, { description: '[C:curse_sever]を1枚手札に加える。' }),
}
const all = finderCards(docs, catalog, [kin])
const ids = (over: Partial<Finder>) => findCards(all, { ...NO_FINDER, ...over }).map(card => card.id)

describe('絞り込みと並び替え', () => {
  it('カードの文書だけを並べる。プールは、報酬の汎用・共有・専用と、ボス報酬・初期デッキ・敵の行動・プール外に分ける', () => {
    expect(Object.fromEntries(all.map(card => [card.id, card.pool]))).toEqual({
      striker_slash: 'whole', striker_kin: 'kin', striker_own: 'personal', sera_start: 'basic', striker_legend: 'legend',
      guardian_wall: 'whole', universal_step: 'whole', curse_sever: 'none', enemy_claw: 'enemy',
    })
    expect(all.filter(card => card.draft).map(card => card.id)).toEqual(['striker_kin'])
  })

  it('クラス・プール・レアリティ・タイプ・コストで絞れて、重ねると全部に当てはまる物だけになる', () => {
    expect(ids({ klass: 'Guardian' })).toEqual(['guardian_wall'])
    expect(ids({ klass: 'Enemy' })).toEqual(['enemy_claw'])
    expect(ids({ klass: 'none' })).toEqual(['curse_sever'])
    expect(ids({ pool: 'legend' })).toEqual(['striker_legend'])
    expect(ids({ rarity: 'r' })).toEqual(['striker_kin'])
    expect(ids({ type: 'curse' })).toEqual(['curse_sever'])
    expect(ids({ cost: 'X' })).toEqual(['curse_sever'])
    // 「0」は、絞らないのとは違う。
    expect(ids({ cost: '0' })).toEqual(['sera_start'])
    expect(ids({ klass: 'Striker', type: 'skill' })).toEqual(['sera_start', 'striker_kin'])
    expect(ids({ klass: 'Guardian', type: 'attack' })).toEqual([])
    expect(costsOf(all)).toEqual(['0', '1', '2', '3', '10', 'X'])
  })

  it('キャラで絞ると、その人の旅で出るカードと、初めから持つカードになる（ほかの人の専用・ほかのクラス・敵の行動は出ない）', () => {
    expect(ids({ hero: 'sera', sort: 'id' })).toEqual(['sera_start', 'striker_kin', 'striker_legend', 'striker_own', 'striker_slash', 'universal_step'])
    expect(ids({ hero: 'shion', sort: 'id' })).toEqual(['striker_kin', 'striker_legend', 'striker_slash', 'universal_step'])
    expect(ids({ hero: 'boran', sort: 'id' })).toEqual(['guardian_wall', 'universal_step'])
  })

  it('名前の欄は名前・ID・番号、効果文の欄は面の文（強化後と、キーワード・カードの名前も）から探す。空白で区切ると全部を含む物', () => {
    expect(ids({ name: '居合' })).toEqual(['striker_slash'])
    expect(ids({ name: 's1ke' })).toEqual([])
    expect(ids({ name: 's1kr' })).toEqual(['striker_kin'])
    expect(ids({ name: 'GUARDIAN_' })).toEqual(['guardian_wall'])
    expect(ids({ text: '敵単体' })).toEqual(['striker_slash'])
    expect(ids({ text: ' 敵全体　アタック ' })).toEqual(['striker_slash'])
    expect(ids({ text: '断絶' })).toEqual(['striker_kin'])
    expect(ids({ text: '居合' })).toEqual([])
    expect(ids({ name: '   ' })).toHaveLength(all.length)
  })

  it('管理番号・名前・コスト・レアリティ・ID で並べ、逆順にもできる。番号・コストの無いカードは、いつも最後', () => {
    expect(ids({}).slice(-2)).toEqual(['curse_sever', 'enemy_claw'])
    expect(ids({ down: true }).slice(-2)).toEqual(['curse_sever', 'enemy_claw'])
    expect(ids({ down: true })[0]).toBe('universal_step')
    // コストは字ではなく数で比べる（10 は 3 の後）。同じコストは ID の順。
    expect(ids({ sort: 'cost' })).toEqual(['sera_start', 'enemy_claw', 'guardian_wall', 'striker_slash', 'universal_step', 'striker_kin', 'striker_own', 'striker_legend', 'curse_sever'])
    expect(ids({ sort: 'cost', down: true }).slice(0, 2)).toEqual(['striker_legend', 'striker_own'])
    expect(ids({ sort: 'cost', down: true }).at(-1)).toBe('curse_sever')
    expect(ids({ sort: 'rarity', down: true }).slice(0, 2)).toEqual(['curse_sever', 'striker_legend'])
    expect(ids({ sort: 'id' })).toEqual([...all.map(card => card.id)].sort())
  })

  it('一度に描くのは 1 頁分だけ。絞り込みで頁が減ったら、最後の頁に収まる', () => {
    const many = Array.from({ length: PAGE * 2 + 5 }, (_, i) => i)
    expect(pageOf(many, 0)).toMatchObject({ page: 0, pages: 3 })
    expect(pageOf(many, 0).shown).toHaveLength(PAGE)
    expect(pageOf(many, 9)).toEqual({ shown: many.slice(PAGE * 2), page: 2, pages: 3 })
    expect(pageOf([], 4)).toEqual({ shown: [], page: 0, pages: 1 })
  })
})

beforeEach(() => vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('通信なし')))))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); request.mockReset() })

describe('カードを探す窓', () => {
  const faces = () => [...document.querySelectorAll<HTMLElement>('.finder-card')].map(el => el.title)

  it('カード 1 枚の姿で並べ、絞ると最初の頁に戻る。押すと、絞り込みの続きと、選んだカードを渡す', () => {
    const leave = vi.fn()
    const many = index(Array.from({ length: PAGE + 3 }, (_, i) => doc('card_' + String(i).padStart(3, '0'), { name: '札' + i })))
    render(<CardFinder docs={many} cards={undefined} drafts={[]} selected="" start={{ ...NO_FINDER, sort: 'id' }} leave={leave}/>)
    expect(document.querySelectorAll('.finder-card .card')).toHaveLength(PAGE)
    fireEvent.click(screen.getByRole('button', { name: /次の/ }))
    expect(faces()).toEqual(['card_048', 'card_049', 'card_050'])
    expect(screen.getByRole('button', { name: /次の/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('名前・ID・番号'), { target: { value: 'card_01' } })
    expect(faces()).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: '札12（card_012）を編集' }))
    expect(leave).toHaveBeenCalledWith(expect.objectContaining({ name: 'card_01', page: 0, sort: 'id' }), 'cards/card_012')
  })

  it('当てはまる物が無ければ、そう伝える。「絞り込みを解除」は並び順を残す。Esc と「閉じる」は、選ばずに閉じる', () => {
    const leave = vi.fn()
    render(<CardFinder docs={docs} cards={catalog} drafts={[kin]} selected="cards/striker_kin" start={{ ...NO_FINDER, name: 'どこにもない', sort: 'cost', down: true }} leave={leave}/>)
    expect(screen.getByText('当てはまるカードはありません。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '絞り込みを解除' }))
    expect(faces()).toHaveLength(all.length)
    expect(faces()[0]).toBe('striker_legend')
    const chosen = screen.getByRole('button', { pressed: true, name: /月影/ })
    expect(chosen).toHaveTextContent('作業中')
    fireEvent.keyDown(chosen, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(leave.mock.calls).toEqual([[expect.objectContaining({ sort: 'cost', down: true, name: '' })], [expect.objectContaining({ sort: 'cost', down: true, name: '' })]])
  })
})

const enums: DevContentEnums = {
  characterClasses: [], characterTraitTriggers: [], traitPassiveActions: [], actions: ['attack'], scopes: ['single'], sides: ['enemy'], tiers: [], effectConditionTypes: [],
  optionLabels: {}, cardTypes: ['Attack', 'Skill'], cardPoolClasses: ['Guardian', 'Enemy'], cardPoolKinds: ['Reward'], cardAbilities: [], contingencyTriggerTimings: [],
  rarities: [], selects: [], piles: [], triggers: [], amountSources: [], eventEffectTypes: [], eventConditionTypes: [], eventRarities: [], tileKinds: [], statuses: [], keywords: [],
}

describe('管理画面の一覧の枠', () => {
  const open = async () => {
    const loaded = { work: { revision: 'r', originals: items, draft: [], history: [], overrides: 0, environment: 'Development' }, meta: { enums } } as unknown as Loaded
    // 検証（preview）は返さない。届く前でも、窓は開けて探せる。
    request.mockImplementation((route: string) => route === 'work' ? Promise.resolve(loaded) : new Promise(() => {}))
    render(<Workspace session="s" close={vi.fn()}/>)
    await waitFor(() => expect(document.querySelector('.pane.list')).not.toBeNull())
  }

  it('「空から作る」は、開いた時は畳んである。見出しの横のボタンで開閉し、作っても勝手に閉じない', async () => {
    await open()
    expect(screen.queryByRole('button', { name: 'カードを空から作る' })).toBeNull()
    expect(document.querySelector('.create')).not.toBeVisible()
    const fold = screen.getByRole('button', { name: '作る物の一覧を開く' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(fold)
    expect(within(document.querySelector<HTMLElement>('.create')!).getAllByRole('button')).toHaveLength(14)
    expect(screen.getByLabelText('開始レリックの層を選ぶ')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '敵札を空から作る' }))
    expect(document.querySelector('.pane.edit code')).toHaveTextContent('enemy_0001')
    fireEvent.click(screen.getByRole('button', { name: '作る物の一覧を閉じる' }))
    expect(screen.queryByRole('button', { name: 'カードを空から作る' })).toBeNull()
  })

  it('窓でカードを押すと、いつもの編集欄で開く。もう一度開くと、絞り込みの続きから見られる', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'カードを大きく見て探す' }))
    const finder = screen.getByRole('dialog', { name: 'カードを探す' })
    fireEvent.change(within(finder).getByLabelText('クラス'), { target: { value: 'Guardian' } })
    fireEvent.click(within(finder).getByRole('button', { name: '城壁（GXWCS01）を編集' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.pane.edit h2')).toHaveTextContent('カード「城壁」')
    fireEvent.click(screen.getByRole('button', { name: 'カードを大きく見て探す' }))
    expect(within(screen.getByRole('dialog', { name: 'カードを探す' })).getByLabelText('クラス')).toHaveValue('Guardian')
    expect([...document.querySelectorAll('.finder-card')].map(el => el.getAttribute('aria-pressed'))).toEqual(['true'])
  })
})
