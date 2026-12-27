import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PotionCatalog } from '../api/catalog'
import type { DevContentEnums } from '../api/devContent'
import { Fields } from './Fields'
import { blank, brewables, index, references, rename, summaries, type Doc, type Item } from './model'

/**
 * 効果「調合する」（brewItem、2026-12-27〜）を、管理画面のカードの編集で設定する道筋。
 * 候補は、管理画面が読み込んだ文書（消耗品 = potions、専用薬 = medicines）から作る。
 * 文（「再生ポーション」を1つ調合する。）はサーバーが作るので、ここでは候補・参照・保存する JSON の形を確かめる。
 */
const meta: DevContentEnums = {
  cardTypes: ['Attack', 'Skill', 'Power'],
  characterClasses: ['Striker', 'Guardian', 'Tactician', 'Enhancer'],
  cardPoolClasses: ['Universal', 'Striker', 'Guardian', 'Tactician', 'Enhancer'],
  cardPoolKinds: ['Basic', 'Reward'],
  cardAbilities: ['finisher', 'reprise', 'contingency'],
  contingencyTriggerTimings: ['TurnStart'],
  characterTraitTriggers: ['OnTurnStart'],
  rarities: [0, 1, 2, 3, 4, 5],
  scopes: ['self', 'single', 'random', 'all'],
  sides: ['enemy', 'ally'],
  selects: ['random', 'choose', 'all'],
  piles: ['hand', 'draw', 'discard', 'exhaust'],
  tiers: ['Weak', 'Strong', 'Elite', 'Boss'],
  triggers: ['OnPlayCard', 'Passive'],
  actions: ['attack', 'block', 'addCard', 'brewItem'],
  amountSources: ['handCount'],
  eventEffectTypes: ['heal'],
  eventConditionTypes: ['minGold'],
  eventRarities: ['common'],
  tileKinds: ['Enemy', 'Rest', 'Event'],
  optionLabels: {
    'actions:attack': '攻撃', 'actions:block': 'ブロック', 'actions:addCard': 'カード追加',
    'actions:brewItem': '指定した薬を調合',
    'rarities:1': 'コモン', 'rarities:5': 'トークン',
    'scopes:self': '自身', 'scopes:single': '単体',
    'cardTypes:Attack': '攻撃', 'cardTypes:Skill': 'スキル',
    'cardPoolClasses:Universal': 'ユニバーサル', 'cardPoolClasses:Tactician': 'タクティシャン',
  },
  statuses: [
    { id: 'strength', name: '攻勢', description: '説明', kind: 'Buff', isPermanent: true, tickDirection: 'None' },
  ],
  keywords: [],
}

const stored = (kind: string, id: string, document: Doc, extra: Partial<Item> = {}): Item =>
  ({ kind, id, document: { id, ...document }, new: false, publish: false, ...extra })

const regeneration = stored('potions', 'regeneration_potion', { name: '再生ポーション', rarity: 1, shape: '#/#', effects: [] })
/** 薬ではない消耗品（isPotion = false）。調合する品には選べない。 */
const smoke = stored('potions', 'smoke_bomb', { name: '煙玉', rarity: 1, isPotion: false, shape: '#', effects: [] })
/** 後継を指定して廃止した品。 */
const retired = stored('potions', 'old_tonic', { name: '旧い薬', rarity: 1, shape: '#', effects: [] }, { successor: 'regeneration_potion' })
const spark = stored('medicines', 'arle_spark', { name: '火花の試薬', rarity: 5, isPotion: true, shape: '#', effects: [] })
const frost = stored('medicines', 'arle_frost', { name: '霜花の試薬', rarity: 5, isPotion: true, shape: '##', effects: [] })

const brew = (cardRefId: string, amount = 1) => ({ action: 'brewItem', scope: 'self', amount, cardRefId })
const cardWith = (id: string, name: string, effects: Doc[]) => stored('cards', id, {
  name, poolKinds: [], poolClass: 'Tactician', eligibleCharacterIds: [], activeVersion: 'v1',
  versions: [{ version: 'v1', createdAt: '2026-12-27T00:00:00.000Z', label: '', spec: { rarity: 1, cardType: 'Skill', cost: 1, effects } }],
})
const brewCard = cardWith('brew_regeneration', '再生の調合', [brew('regeneration_potion')])

const items = [brewCard, regeneration, smoke, retired, spark, frost]
const catalog: PotionCatalog = {
  regeneration_potion: {
    id: 'regeneration_potion', name: '再生ポーション', rarity: 1, usableOutsideBattle: true, shape: '#/#', isPotion: true,
    description: 'HPを[N:10]回復する。\\n戦闘中のみ使用できる。',
  },
}
const firstEffect = (item: Item) => (item.document.versions as { spec: { effects: unknown[] } }[])[0].spec.effects[0]

describe('効果「調合する」で選べる品（brewables）', () => {
  it('薬に分類される消耗品と、専用薬の両方が入る。薬ではない消耗品・廃止した品・カードは入らない', () => {
    const rows = brewables(items)
    expect(rows.map(row => [row.group, row.id])).toEqual([
      ['potions', 'regeneration_potion'],
      ['medicines', 'arle_spark'],
      ['medicines', 'arle_frost'],
    ])
    expect(rows[0]).toEqual({
      id: 'regeneration_potion', name: '再生ポーション', hasBase: true, hasOverride: false, revision: '',
      rarity: 1, group: 'potions', shape: '#/#', effect: null,
    })
    expect(rows[1]).toMatchObject({ name: '火花の試薬', rarity: 5, shape: '#', effect: null })
  })

  it('サーバーの表示内容（プレビューの catalogs.potions）が届いていれば、効果の文を付ける', () => {
    const rows = brewables(items, catalog)
    // 印（[N:..]）は見えている字に直し、改行は空白でつなぐ（選択欄の下に 1 行で出すため）。
    expect(rows[0].effect).toBe('HPを10回復する。 戦闘中のみ使用できる。')
    // 表示内容がまだ無い品は、効果の文だけ無い。
    expect(rows[1]).toMatchObject({ id: 'arle_spark', effect: null })
  })

  it('新しく作った薬（まだ公開していない下書き）も候補に入る', () => {
    const draft = blank('potions', 'potion_0001')
    const rows = brewables([...items, draft])
    expect(rows.at(-1)).toMatchObject({ id: 'potion_0001', group: 'potions', hasBase: false, shape: '#/#', rarity: 1 })
  })
})

describe('「調合する」効果の参照先（cardRefId は薬を指す）', () => {
  const docs = index(items)

  it('参照の一覧では、カードではなく消耗品・専用薬への参照として出る', () => {
    expect(references(brewCard, docs)).toContainEqual(
      { path: '$.versions[0].spec.effects[0].cardRefId', target: 'potions/regeneration_potion' })
    expect(references(cardWith('brew_spark', '火花の調合', [brew('arle_spark', 2)]), docs)).toContainEqual(
      { path: '$.versions[0].spec.effects[0].cardRefId', target: 'medicines/arle_spark' })
    // カードを加える効果の参照先は、今までどおりカード。
    expect(references(cardWith('adder', '複写', [{ action: 'addCard', scope: 'self', cardRefId: 'brew_regeneration', amount: 1, pile: 'hand' }]), docs))
      .toContainEqual({ path: '$.versions[0].spec.effects[0].cardRefId', target: 'cards/brew_regeneration' })
  })

  it('薬の ID を付け替えると、調合する品の ID も付いてくる', () => {
    const renamed = rename(items, regeneration, 'renewal_potion')
    expect(firstEffect(renamed[0])).toEqual(brew('renewal_potion'))
    expect(renamed[1].id).toBe('renewal_potion')

    const withSpark = [cardWith('brew_spark', '火花の調合', [brew('arle_spark', 2)]), ...items]
    expect(firstEffect(rename(withSpark, spark, 'arle_flash')[0])).toEqual(brew('arle_flash', 2))
  })

  it('同じ ID のカードを付け替えても、調合する品の ID は変えない（カードを加える効果の方だけ変わる）', () => {
    const twin = cardWith('regeneration_potion', '同じ ID のカード', [])
    const adder = cardWith('adder', '複写', [{ action: 'addCard', scope: 'self', cardRefId: 'regeneration_potion', amount: 1, pile: 'hand' }])
    const renamed = rename([brewCard, adder, twin, regeneration], twin, 'renamed_card')
    expect(firstEffect(renamed[0])).toEqual(brew('regeneration_potion'))
    expect(firstEffect(renamed[1])).toMatchObject({ action: 'addCard', cardRefId: 'renamed_card' })
    expect(renamed[3].id).toBe('regeneration_potion')
  })
})

describe('管理画面のカードの編集で brewItem を設定する', () => {
  const refs = { ...summaries(items), brewables: brewables(items, catalog) }

  it('効果を足して brewItem を選び、品と個数を変えて、保存用の JSON を読み直しても残る', () => {
    const change = vi.fn()
    const latest = () => change.mock.calls.at(-1)![0] as Item
    const form = render(<Fields item={blank('cards', 'card_0001')} refs={refs} meta={meta} change={change}/>)
    const show = (item: Item) => form.rerender(<Fields item={item} refs={refs} meta={meta} change={change}/>)

    // 効果を 1 つ足す → 効果種別を「指定した薬を調合」にする。
    fireEvent.click(form.container.querySelector('[data-path="$.versions[0].spec.effects"] > .content-json-add')!)
    show(latest())
    fireEvent.change(form.getByLabelText('効果種別'), { target: { value: 'brewItem' } })
    expect(firstEffect(latest())).toEqual(brew('regeneration_potion'))

    // 調合する品（専用薬）と個数を選ぶ。
    show(latest())
    const picker = form.getByLabelText('調合する品') as HTMLSelectElement
    expect([...picker.querySelectorAll('optgroup')].map(group => group.label)).toEqual(['消耗品（薬）・1件', '専用薬・2件'])
    expect(form.container.querySelector('.content-json-brew__detail')!.textContent).toContain('効果: HPを10回復する。 戦闘中のみ使用できる。')
    fireEvent.change(picker, { target: { value: 'arle_spark' } })
    show(latest())
    fireEvent.change(form.getByLabelText('調合する個数'), { target: { value: '2' } })
    expect(firstEffect(latest())).toEqual(brew('arle_spark', 2))

    // 保存する形（JSON）にして読み直す。品の ID と個数が、そのまま残る。
    const saved = JSON.stringify(latest())
    expect(saved).toContain('{"action":"brewItem","scope":"self","amount":2,"cardRefId":"arle_spark"}')
    form.unmount()
    const reloaded = JSON.parse(saved) as Item
    expect(firstEffect(reloaded)).toEqual(brew('arle_spark', 2))

    // 読み直した文書を開くと、同じ品・同じ個数が入力欄に出る。
    const again = render(<Fields item={reloaded} refs={refs} meta={meta} change={() => {}}/>)
    expect(again.getByLabelText('効果種別')).toHaveDisplayValue('指定した薬を調合（brewItem）')
    expect(again.getByLabelText('調合する品')).toHaveValue('arle_spark')
    expect(again.getByLabelText('調合する個数')).toHaveValue(2)
    expect(references(reloaded, index([...items, reloaded]))).toContainEqual(
      { path: '$.versions[0].spec.effects[0].cardRefId', target: 'medicines/arle_spark' })
  })

  it('既にある brewItem のカードを開くと、選んである品の名前が出る', () => {
    const form = render(<Fields item={brewCard} refs={refs} meta={meta} change={() => {}}/>)
    const picker = form.getByLabelText('調合する品') as HTMLSelectElement
    expect(picker).toHaveValue('regeneration_potion')
    expect(picker.selectedOptions[0].textContent).toBe('再生ポーション（regeneration_potion）・コモン・横1×縦2（2マス）')
  })
})
