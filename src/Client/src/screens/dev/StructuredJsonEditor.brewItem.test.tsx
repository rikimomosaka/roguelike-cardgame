import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DevContentEnums } from '../../api/devContent'
import { StructuredJsonEditor, type BrewableSummary, type ReferenceCatalog } from './StructuredJsonEditor'

/**
 * 効果「調合する」（brewItem、2026-12-27〜）の編集欄。
 * 効果の一覧（meta.actions）と表示名（optionLabels の actions:brewItem）はサーバーから届く。
 * 文（「再生ポーション」を1つ調合する。）はサーバーが作るので、ここでは入力欄と、保存する JSON の形だけを確かめる。
 */
function metaWith(actions: string[], labels: Record<string, string> = {}): DevContentEnums {
  return {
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
    actions,
    amountSources: ['handCount'],
    eventEffectTypes: ['heal'],
    eventConditionTypes: ['minGold'],
    eventRarities: ['common'],
    tileKinds: ['Enemy', 'Rest', 'Event'],
    optionLabels: {
      'actions:attack': '攻撃', 'actions:block': 'ブロック',
      'rarities:1': 'コモン', 'rarities:2': 'レア', 'rarities:5': 'トークン',
      'scopes:self': '自身', 'scopes:single': '単体', 'scopes:random': 'ランダム', 'scopes:all': '全体',
      'sides:enemy': '敵', 'sides:ally': '味方',
      ...labels,
    },
    statuses: [
      { id: 'strength', name: '攻勢', description: '説明', kind: 'Buff', isPermanent: true, tickDirection: 'None' },
      { id: 'weak', name: '萎縮', description: '説明', kind: 'Debuff', isPermanent: false, tickDirection: 'Down' },
    ],
    keywords: [],
  }
}

/** 統合後のサーバー: 効果の一覧に brewItem があり、表示名も届く。 */
const meta = metaWith(['attack', 'block', 'brewItem'], { 'actions:brewItem': '指定した薬を調合' })
/** 統合前のサーバー: 効果の一覧に brewItem がまだ無い。 */
const metaBefore = metaWith(['attack', 'block'])

const row = (id: string, name: string, rarity: number) =>
  ({ id, name, hasBase: true, hasOverride: false, revision: '', rarity })

/** 管理画面が渡す候補（admin/model.ts の brewables の形）。 */
const brewables: BrewableSummary[] = [
  { ...row('regeneration_potion', '再生ポーション', 1), group: 'potions', shape: '#/#', effect: 'HPを10回復する。' },
  { ...row('fire_potion', '火炎ポーション', 2), group: 'potions', shape: '#', effect: '敵全体に20ダメージ。' },
  { ...row('arle_spark', '火花の試薬', 5), group: 'medicines', shape: '#', effect: '敵単体に6ダメージ。' },
  { ...row('arle_frost', '霜花の試薬', 5), group: 'medicines', shape: '##', effect: null },
]
const references: ReferenceCatalog = {
  cards: [row('strike', 'ストライク', 1)],
  brewables,
}

const brewEffect = { action: 'brewItem', scope: 'self', amount: 1, cardRefId: 'regeneration_potion' }

describe('効果「調合する」（brewItem）の編集欄', () => {
  it('効果種別で brewItem を選ぶと、共通契約の形（scope=self・amount=1・cardRefId=薬の ID）で作る', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'attack', scope: 'single', side: 'enemy', amount: 5 }}
        onChange={onChange}
        meta={meta}
        references={references}
        contentKind="cards"
      />,
    )

    expect(view.getByRole('option', { name: '指定した薬を調合（brewItem）' })).toBeTruthy()
    fireEvent.change(view.getByLabelText('効果種別'), { target: { value: 'brewItem' } })

    // 個数は 1 から（アタックの 5 を個数として引き継がない）。品は候補の先頭（カードの ID ではない）。対象側（side）は持たない。
    expect(onChange).toHaveBeenCalledTimes(1)
    const built = onChange.mock.calls[0][0]
    expect(built).toEqual(brewEffect)
    // 保存する JSON の並びも契約どおり（action → scope → amount → cardRefId）。
    expect(JSON.stringify(built)).toBe('{"action":"brewItem","scope":"self","amount":1,"cardRefId":"regeneration_potion"}')
  })

  it('候補を渡さない呼び出し元でも、消耗品と専用薬の一覧から最初の品を入れる（強化後の品は入れない）', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'block', scope: 'self', amount: 8 }}
        onChange={onChange}
        meta={meta}
        references={{
          cards: [row('strike', 'ストライク', 1)],
          potions: [row('regeneration_potion+', '再生ポーション+', 1), row('regeneration_potion', '再生ポーション', 1)],
          medicines: [row('arle_spark', '火花の試薬', 5)],
        }}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('効果種別'), { target: { value: 'brewItem' } })
    expect(onChange).toHaveBeenCalledWith(brewEffect)
  })

  it('調合する品は、消耗品（薬）と専用薬の両方から選べる。名前・ID・レアリティ・形を並べる', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor value={brewEffect} onChange={onChange} meta={meta} references={references} contentKind="cards" />,
    )

    const picker = view.getByLabelText('調合する品') as HTMLSelectElement
    expect(picker.tagName).toBe('SELECT')
    expect(picker).toHaveValue('regeneration_potion')
    const groups = [...picker.querySelectorAll('optgroup')]
    expect(groups.map(group => group.label)).toEqual(['消耗品（薬）・2件', '専用薬・2件'])
    expect([...groups[0].querySelectorAll('option')].map(option => option.value))
      .toEqual(['regeneration_potion', 'fire_potion'])
    expect([...groups[1].querySelectorAll('option')].map(option => option.value))
      .toEqual(['arle_spark', 'arle_frost'])
    expect(groups[0].querySelector('option')!.textContent).toBe('再生ポーション（regeneration_potion）・コモン・横1×縦2（2マス）')
    expect(groups[1].querySelector('option')!.textContent).toBe('火花の試薬（arle_spark）・トークン・横1×縦1（1マス）')
    // カードは候補に出さない（参照先の欄だが、カードではなく薬を選ぶ）。
    expect(picker.querySelector('option[value="strike"]')).toBeNull()

    // 選んでいる品の種類・レアリティ・形・効果を下に出す。
    const detail = view.container.querySelector('.content-json-brew__detail')!
    expect(detail.getAttribute('data-state')).toBe('ok')
    expect(detail.textContent).toBe('消耗品（薬） ／ コモン ／ 横1×縦2（2マス） ／ 形状 #/# ／ 効果: HPを10回復する。')

    // 専用薬を選ぶと、その ID だけが替わる。
    fireEvent.change(picker, { target: { value: 'arle_spark' } })
    expect(onChange).toHaveBeenCalledWith({ ...brewEffect, cardRefId: 'arle_spark' })
  })

  it('名前・ID・効果の字で絞り込める。選んでいる品は、絞り込みに合わなくても残す', () => {
    const view = render(
      <StructuredJsonEditor value={brewEffect} onChange={() => {}} meta={meta} references={references} contentKind="cards" />,
    )
    const picker = view.getByLabelText('調合する品') as HTMLSelectElement
    const values = () => [...picker.querySelectorAll('optgroup option')].map(option => (option as HTMLOptionElement).value)
    const filter = view.getByLabelText('調合する品を絞り込む')

    fireEvent.change(filter, { target: { value: 'arle_' } })
    expect(values()).toEqual(['regeneration_potion', 'arle_spark', 'arle_frost'])
    fireEvent.change(filter, { target: { value: '試薬' } })
    expect(values()).toEqual(['regeneration_potion', 'arle_spark', 'arle_frost'])
    fireEvent.change(filter, { target: { value: '20ダメージ' } })
    expect(values()).toEqual(['regeneration_potion', 'fire_potion'])
    fireEvent.change(filter, { target: { value: '' } })
    expect(values()).toEqual(['regeneration_potion', 'fire_potion', 'arle_spark', 'arle_frost'])
    // 絞り込んでも、選んでいる品は変わらない。
    expect(picker).toHaveValue('regeneration_potion')
  })

  it('調合する個数は 1 以上の整数にそろえる', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor value={brewEffect} onChange={onChange} meta={meta} references={references} contentKind="cards" />,
    )
    const count = view.getByLabelText('調合する個数') as HTMLInputElement
    expect(count).toHaveValue(1)
    expect(count.min).toBe('1')

    fireEvent.change(count, { target: { value: '3' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...brewEffect, amount: 3 })
    fireEvent.change(count, { target: { value: '0' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...brewEffect, amount: 1 })
    fireEvent.change(count, { target: { value: '-2' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...brewEffect, amount: 1 })
  })

  it('対象は自身だけ（scope は self に固定）', () => {
    const view = render(
      <StructuredJsonEditor value={brewEffect} onChange={() => {}} meta={meta} references={references} contentKind="cards" />,
    )
    const scope = view.getByLabelText('範囲') as HTMLSelectElement
    expect([...scope.options].map(option => option.value)).toEqual(['self'])
    expect(scope).toHaveDisplayValue('自身（self）')
    expect(view.queryByLabelText('対象側')).toBeNull()
  })

  it('候補に無い ID が入っている時は、その ID を選んだままにして知らせる（勝手に書き換えない）', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ ...brewEffect, cardRefId: 'removed_potion' }}
        onChange={onChange}
        meta={meta}
        references={references}
        contentKind="cards"
      />,
    )
    const picker = view.getByLabelText('調合する品') as HTMLSelectElement
    expect(picker).toHaveValue('removed_potion')
    expect(picker.options[0].textContent).toBe('removed_potion（候補にない ID）')
    const detail = view.container.querySelector('.content-json-brew__detail')!
    expect(detail.getAttribute('data-state')).toBe('missing')
    expect(detail.textContent).toContain('候補にありません')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('候補が 1 つも無い呼び出し元では、ID をそのまま入力できる', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor value={brewEffect} onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )
    const input = view.getByLabelText('調合する品') as HTMLInputElement
    expect(input.tagName).toBe('INPUT')
    expect(input).toHaveValue('regeneration_potion')
    fireEvent.change(input, { target: { value: 'arle_spark' } })
    expect(onChange).toHaveBeenCalledWith({ ...brewEffect, cardRefId: 'arle_spark' })
  })

  it('アタックなど、ほかの効果の参照先・数値の欄は変えない', () => {
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'attack', scope: 'single', side: 'enemy', amount: 5 }}
        onChange={() => {}}
        meta={meta}
        references={references}
        contentKind="cards"
      />,
    )
    expect(view.getByLabelText('数値')).toHaveValue(5)
    expect(view.queryByLabelText('調合する個数')).toBeNull()
    expect(view.queryByLabelText('調合する品')).toBeNull()
  })

  it('統合前（サーバーの効果一覧に brewItem が無い）でも、保存済みの brewItem を壊さずに開ける', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor value={brewEffect} onChange={onChange} meta={metaBefore} references={references} contentKind="cards" />,
    )

    // 効果種別は、一覧に無い値をそのまま出す（ほかの効果へ勝手に替えない）。
    const action = view.getByLabelText('効果種別') as HTMLSelectElement
    expect(action).toHaveValue('brewItem')
    expect(action).toHaveDisplayValue('brewItem(表示名未登録)')
    // 品と個数の欄は、統合前でも同じように使える。
    expect(view.getByLabelText('調合する品')).toHaveValue('regeneration_potion')
    fireEvent.change(view.getByLabelText('調合する個数'), { target: { value: '2' } })
    expect(onChange).toHaveBeenCalledWith({ ...brewEffect, amount: 2 })
  })

  it('統合前は、効果種別の候補に brewItem を出さない（サーバーが受け付けない効果を選ばせない）', () => {
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'block', scope: 'self', amount: 8 }}
        onChange={() => {}}
        meta={metaBefore}
        references={references}
        contentKind="cards"
      />,
    )
    const action = view.getByLabelText('効果種別') as HTMLSelectElement
    expect([...action.options].map(option => option.value)).toEqual(['attack', 'block'])
  })
})
