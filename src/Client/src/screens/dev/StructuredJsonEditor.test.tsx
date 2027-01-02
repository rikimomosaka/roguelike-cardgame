import { fireEvent, render, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DevContentEnums } from '../../api/devContent'
import { Fields } from '../../admin/Fields'
import { blank } from '../../admin/model'
import { StructuredJsonEditor } from './StructuredJsonEditor'

const meta: DevContentEnums = {
  cardTypes: ['Attack', 'Skill', 'Power'],
  characterClasses: ['Striker', 'Guardian', 'Tactician', 'Enhancer'],
  cardPoolClasses: ['Universal', 'Striker', 'Guardian', 'Tactician', 'Enhancer'],
  cardPoolKinds: ['Basic', 'Reward'],
  cardAbilities: ['finisher', 'reprise', 'contingency'],
  contingencyTriggerTimings: ['TurnStart', 'BeforeEnemyAttack', 'ComboReached'],
  characterTraitTriggers: [
    'OnTurnStart', 'OnComboReached', 'OnContingencyTriggered', 'OnResonanceConsumed',
  ],
  rarities: [0, 1, 2, 3, 4, 5],
  scopes: ['self', 'single', 'random', 'all'],
  sides: ['enemy', 'ally'],
  selects: ['random', 'choose', 'all'],
  piles: ['hand', 'draw', 'discard', 'exhaust'],
  tiers: ['Normal', 'Elite', 'Boss'],
  triggers: ['OnPlayCard', 'Passive'],
  actions: [
    'attack', 'block', 'buff', 'debuff', 'draw', 'gainEnergy', 'gainComboGauge',
    'gainMaxEnergy', 'recoverFromDiscard', 'modifyCardCost', 'unknownTileWeightDelta',
  ],
  amountSources: ['handCount', 'maxComboThisTurn', 'currentCost'],
  eventEffectTypes: ['heal', 'gainGold', 'gainCard'],
  eventConditionTypes: ['minGold', 'minHp'],
  eventRarities: ['common', 'uncommon', 'rare'],
  tileKinds: ['Enemy', 'Rest', 'Event'],
  optionLabels: {
    'tiers:Normal': '通常', 'tiers:Elite': '強敵', 'tiers:Boss': 'ボス',
    'actions:attack': '攻撃', 'actions:block': 'ブロック', 'actions:buff': 'バフ', 'actions:debuff': 'デバフ',
    'actions:draw': 'ドロー', 'actions:gainEnergy': 'エナジー獲得',
    'actions:gainComboGauge': 'ゲージ獲得',
    'actions:gainMaxEnergy': 'エナジー回復量増加', 'actions:modifyCardCost': 'カードコスト変更',
    'actions:recoverFromDiscard': '捨札回収',
    'actions:unknownTileWeightDelta': '不明マス重み補正',
    'cardTypes:Attack': '攻撃', 'cardTypes:Skill': 'スキル', 'cardTypes:Power': 'アーツ',
    'characterClasses:Striker': 'ストライカー', 'characterClasses:Guardian': 'ガーディアン',
    'cardPoolClasses:Universal': 'ユニバーサル', 'cardPoolClasses:Striker': 'ストライカー',
    'cardPoolKinds:Basic': '基本カード', 'cardPoolKinds:Reward': '報酬カード',
    'cardAbilities:finisher': '終撃', 'cardAbilities:reprise': '再演',
    'cardAbilities:contingency': '伏策',
    'contingencyTriggers:TurnStart': 'ターン開始時',
    'contingencyTriggers:BeforeEnemyAttack': '相手のアタック時',
    'contingencyTriggers:ComboReached': 'コンボ達成時',
    'characterTraitTriggers:OnTurnStart': 'ターン開始時',
    'characterTraitTriggers:OnComboReached': '最大コンボ達成時',
    'characterTraitTriggers:OnContingencyTriggered': '伏策発動後',
    'characterTraitTriggers:OnResonanceConsumed': '共鳴発動後',
    'eventEffectTypes:gainCard': '指定カード獲得',
    'rarities:0': '基本', 'rarities:1': 'コモン', 'scopes:self': '自身', 'scopes:single': '単体',
    'scopes:random': 'ランダム', 'scopes:all': '全体', 'sides:enemy': '敵',
    'sides:ally': '味方', 'statuses:strength': '攻勢', 'statuses:weak': '萎縮',
    'selects:random': 'ランダム', 'selects:choose': '選択', 'selects:all': '全て',
    'piles:hand': '手札', 'piles:draw': '山札', 'piles:discard': '捨札', 'piles:exhaust': '除外',
    'amountSources:handCount': '手札枚数',
    'amountSources:maxComboThisTurn': 'このターンの最大コンボ',
    'amountSources:currentCost': '対象カードの現在コスト',
  },
  statuses: [
    { id: 'strength', name: '攻勢', description: '説明', kind: 'Buff', isPermanent: true, tickDirection: 'None' },
    { id: 'afterimage', name: '残光', description: '説明', kind: 'Buff', isPermanent: false, tickDirection: 'None' },
    { id: 'weak', name: '萎縮', description: '説明', kind: 'Debuff', isPermanent: false, tickDirection: 'Down' },
  ],
  keywords: [{ id: 'wild', name: 'ワイルド', description: 'combo' }],
}

describe('段階5の所持品',()=>{
  it('空の消耗品に形状と戦闘用効果を設定する',()=>{
    const item=blank('potions','sample')
    const change=vi.fn()
    const form=render(<Fields item={item} refs={{}} meta={meta} change={change}/>)
    fireEvent.change(form.getByLabelText('形状の列数'),{target:{value:'2'}})
    expect(change.mock.calls[0][0].document.shape).toBe('#./#.')
    form.rerender(<Fields item={change.mock.calls[0][0]} refs={{}} meta={meta} change={change}/>)
    fireEvent.click(form.getByRole('button',{name:'左から2列・上から1行'}))
    expect(change.mock.calls[1][0].document.shape).toBe('##/#.')
    fireEvent.click(form.container.querySelector('[data-path="$.effects"] > .content-json-add')!)
    expect(change.mock.calls[2][0].document.effects[0]).toMatchObject({battleOnly:true,side:'ally',scope:'single'})
  })
  it('レリックの空の版を作っても旧版を維持する',()=>{
    const change=vi.fn()
    const form=render(<Fields item={blank('relics','relic')} refs={{}} meta={meta} change={change}/>)
    fireEvent.click(form.getByRole('button',{name:'空の版を追加'}))
    expect(change.mock.calls[0][0].document).toMatchObject({activeVersion:'v1',versions:[{version:'v1'},{version:'v2',spec:{effects:[]}}]})
  })
})

describe('StructuredJsonEditor', () => {
  it.each([
    ['enemies', 'Weak', 'Normal', ['Normal', 'Elite', 'Boss']],
    ['enemies', 'Strong', 'Normal', ['Normal', 'Elite', 'Boss']],
    ['encounters', 'Weak', 'Early', ['Early', 'Late', 'Elite', 'Boss']],
    ['encounters', 'Strong', 'Late', ['Early', 'Late', 'Elite', 'Boss']],
  ] as const)('%s の旧区分 %s を読み替え、新しい選択肢だけ表示する', (contentKind, tier, current, options) => {
    const view = render(
      <StructuredJsonEditor contentKind={contentKind} meta={meta} value={{ tier }} onChange={vi.fn()} references={{}} />,
    )
    const select = within(view.container).getByRole('option', { name: /強敵/ }).closest('select')!
    expect(select.value).toBe(current)
    expect(Array.from(select.options, option => option.value)).toEqual(options)
    if (contentKind === 'encounters') {
      expect(Array.from(select.options, option => option.label)).toEqual(['序盤グループ', '後半グループ', '強敵', 'ボス'])
    }
  })

  it('starts a potion with a target and copies the base effects into an independent upgrade', () => {
    const onChange = vi.fn()
    const props = { meta, references: {}, contentKind: 'potions', onChange }
    const view = render(<StructuredJsonEditor {...props} value={{ effects: [] }} />)
    fireEvent.click(view.container.querySelector('[data-path="$.effects"] .content-json-add')!)
    const base = onChange.mock.calls[0][0]
    expect(base.effects).toEqual([{action:'block',scope:'single',side:'ally',amount:1,battleOnly:true}])
    view.rerender(<StructuredJsonEditor {...props} value={base} />)
    fireEvent.click(view.getByRole('button', { name: /通常効果を複製して強化後を作成/ }))
    const copy = onChange.mock.calls[1][0]
    expect(copy.upgradedEffects).toEqual(base.effects)
    expect(copy.upgradedEffects[0]).not.toBe(base.effects[0])
  })

  it.each([
    ['block', 'OnBattleStart'],
    ['gainMaxHp', 'OnPickup'],
    ['shopPriceMultiplier', 'Passive'],
  ])('レリックの %s に発動タイミングを戻す候補は1つだけ出す', (action, trigger) => {
    const onChange = vi.fn()
    const value = { effects: [{ action, scope: 'self', amount: 5 }] }
    const view = render(
      <StructuredJsonEditor contentKind="relics" meta={meta} value={value} onChange={onChange} references={{}} />,
    )
    const option = view.getByRole('option', { name: 'trigger(発動タイミング)' })
    fireEvent.change(option.closest('select')!, { target: { value: 'trigger' } })
    expect(onChange.mock.calls[0][0].effects[0]).toEqual({ ...value.effects[0], trigger })
  })

  it('keeps passive actions out of potion effects and assigns the passive trigger on relics', () => {
    const onChange = vi.fn()
    const props = { meta, references: {}, value:{ effects:[{action:'block',scope:'self',amount:5}] }, onChange }
    const view = render(<StructuredJsonEditor {...props} contentKind="potions" />)
    expect(view.queryByRole('option',{name:'不明マス重み補正'})).toBeNull()
    view.rerender(<StructuredJsonEditor {...props} contentKind="relics" />)
    fireEvent.change(view.getByLabelText('効果種別'),{ target:{value:'unknownTileWeightDelta'} })
    expect(onChange.mock.calls[0][0].effects[0]).toMatchObject({action:'unknownTileWeightDelta',trigger:'Passive'})
  })

  it('adds an event effect template rather than a battle CardEffect', () => {
    const onChange = vi.fn()
    const { container } = render(
      <StructuredJsonEditor
        value={{ choices: [{ label: '選択', effects: [], resultMessage: '' }] }}
        onChange={onChange}
        meta={meta}
        references={{}}
      />,
    )

    const add = container.querySelector<HTMLButtonElement>(
      '[data-path="$.choices[0].effects"] > .content-json-add',
    )
    expect(add).not.toBeNull()
    fireEvent.click(add!)

    expect(onChange).toHaveBeenCalledWith({
      choices: [{ label: '選択', effects: [{ type: 'heal', amount: 1 }], resultMessage: '' }],
    })
  })

  it('replaces event effect inputs with a labeled card selector for gainCard', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ choices: [{ label: '選択', effects: [{ type: 'heal', amount: 5 }], resultMessage: '' }] }}
        onChange={onChange}
        meta={meta}
        references={{ cards: [{
          id: 'strike', name: 'ストライク', hasBase: true, hasOverride: false, revision: 'r1',
        }] }}
        contentKind="events"
      />,
    )

    fireEvent.change(view.getByLabelText('イベント処理'), { target: { value: 'gainCard' } })
    expect(onChange).toHaveBeenCalledWith({
      choices: [{
        label: '選択',
        effects: [{ type: 'gainCard', cardId: 'strike' }],
        resultMessage: '',
      }],
    })
  })

  it('fills the inputs of the new event effects and drops fields the new type does not use', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ choices: [{ label: '選択', effects: [{ type: 'heal', amount: 5 }], resultMessage: '' }] }}
        onChange={onChange}
        meta={{ ...meta, eventEffectTypes: ['heal', 'removeCard', 'modifyStat'] }}
        references={{}}
        contentKind="events"
      />,
    )
    fireEvent.change(view.getByLabelText('イベント処理'), { target: { value: 'removeCard' } })
    expect(onChange).toHaveBeenLastCalledWith({
      choices: [{ label: '選択', effects: [{ type: 'removeCard', mode: 'choose', count: 1 }], resultMessage: '' }],
    })
    fireEvent.change(view.getByLabelText('イベント処理'), { target: { value: 'modifyStat' } })
    expect(onChange).toHaveBeenLastCalledWith({
      choices: [{ label: '選択', effects: [{ type: 'modifyStat', stat: 'attack', amount: 5 }], resultMessage: '' }],
    })
  })

  it('rebuilds an event condition when its type changes', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ choices: [{ label: '選択', condition: { type: 'minGold', amount: 50 }, effects: [], resultMessage: '' }] }}
        onChange={onChange}
        meta={{ ...meta, eventConditionTypes: ['minGold', 'hasRelic'] }}
        references={{ relics: [{ id: 'ring', name: '指輪', hasBase: true, hasOverride: false, revision: 'r1' }] }}
        contentKind="events"
      />,
    )
    fireEvent.change(view.getByLabelText('イベント処理'), { target: { value: 'hasRelic' } })
    expect(onChange).toHaveBeenLastCalledWith({
      choices: [{ label: '選択', condition: { type: 'hasRelic', relicId: 'ring' }, effects: [], resultMessage: '' }],
    })
  })

  it('lets a card effect condition switch between status and count types', () => {
    const onChange = vi.fn()
    const effect = { action: 'draw', scope: 'self', amount: 1, condition: { type: 'targetHasStatus', name: 'weak' } }
    const view = render(
      <StructuredJsonEditor
        value={{ effects: [effect] }}
        onChange={onChange}
        meta={{
          ...meta,
          effectConditionTypes: ['targetHasStatus', 'handAtMost', 'targetHpAtMost'],
          optionLabels: { ...meta.optionLabels, 'effectConditionTypes:handAtMost': 'ほかの手札が◯枚以下' },
        }}
        references={{}}
        contentKind="cards"
      />,
    )

    const typeSelect = view.getByLabelText('条件の種類') as HTMLSelectElement
    expect([...typeSelect.options].map(option => option.value)).toEqual(['targetHasStatus', 'handAtMost', 'targetHpAtMost'])
    expect(view.getByLabelText('状態異常')).toBeTruthy()

    fireEvent.change(typeSelect, { target: { value: 'handAtMost' } })
    expect(onChange).toHaveBeenLastCalledWith({
      effects: [{ action: 'draw', scope: 'self', amount: 1, condition: { type: 'handAtMost', value: 0 } }],
    })
  })

  it('lets a character skill effect carry a condition, including the per-phase effects', () => {
    const onChange = vi.fn()
    const value = {
      id: 'hero', name: '冒険者', description: '人物', maxHp: 80, deck: ['strike'],
      skills: [{
        id: 'tactical', name: '技', comboGaugeCost: 1, usesPerTurn: 1,
        effects: [{ action: 'draw', scope: 'self', amount: 1, condition: { type: 'targetHasStatus', name: 'weak' } }],
        phaseEffects: { calm: [{ action: 'draw', scope: 'self', amount: 2 }] },
      }],
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={{ ...meta, effectConditionTypes: ['targetHasStatus', 'handAtMost'] }}
        references={{}}
        contentKind="characters"
      />,
    )

    const typeSelect = view.getByLabelText('条件の種類') as HTMLSelectElement
    expect([...typeSelect.options].map(option => option.value)).toEqual(['targetHasStatus', 'handAtMost'])
    fireEvent.change(typeSelect, { target: { value: 'handAtMost' } })
    expect(onChange).toHaveBeenLastCalledWith({
      ...value,
      skills: [{
        ...value.skills[0],
        effects: [{ action: 'draw', scope: 'self', amount: 1, condition: { type: 'handAtMost', value: 0 } }],
      }],
    })
    // 条件の無い効果（共通の効果は付いているので、位相ごとの効果の分）にも「条件」を足せる。
    expect(view.getAllByRole('option', { name: /^condition\(/ })).toHaveLength(1)
  })

  it('offers no hand-written description for a trait or a skill, and offers passives', () => {
    const view = render(
      <StructuredJsonEditor
        value={{
          id: 'hero', name: '冒険者', description: '人物', maxHp: 80, deck: ['strike'],
          trait: { id: 't', name: '特性', trigger: 'OnTurnStart', effects: [] },
          skills: [{ id: 'tactical', name: '技', comboGaugeCost: 1, effects: [] }],
        }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="characters"
      />,
    )

    expect(view.queryByRole('option', { name: /^description\(/ })).toBeNull()
    expect(view.getByRole('option', { name: 'passives(常時の効果（条件を満たす間ずっと効く）)' })).toBeTruthy()
    expect(view.queryByRole('option', { name: /^zeroComboCostReduction/ })).toBeNull()
  })

  it('edits a trait passive with only the passive actions, a card type filter and a condition', () => {
    const view = render(
      <StructuredJsonEditor
        value={{
          id: 'hero', name: '冒険者', description: '人物', maxHp: 80, deck: ['strike'],
          trait: {
            id: 't', name: '特性', trigger: 'OnTurnStart', effects: [],
            passives: [{ action: 'modifyCardCost', scope: 'self', amount: -1 }],
          },
        }}
        onChange={() => {}}
        meta={{
          ...meta,
          traitPassiveActions: ['modifyCardCost'],
          effectConditionTypes: ['comboAtMost'],
          optionLabels: { ...meta.optionLabels, 'traitPassiveActions:modifyCardCost': '手札のカードのコスト増減' },
        }}
        references={{}}
        contentKind="characters"
      />,
    )

    // 常時の効果の種類は、常時として計算できるものだけ。
    expect(view.getByRole('option', { name: '手札のカードのコスト増減（modifyCardCost）' })).toBeTruthy()
    expect(view.getByRole('option', { name: /^cardTypeFilter\(/ })).toBeTruthy()
    expect(view.getByRole('option', { name: /^condition\(/ })).toBeTruthy()
    // 発動する効果の項目（選ぶ山・期間）は出さない。
    expect(view.queryByRole('option', { name: /^costDuration\(/ })).toBeNull()
    expect(view.queryByRole('option', { name: /^pile\(/ })).toBeNull()
  })

  it('preserves unknown sibling fields when a known value changes', () => {
    const onChange = vi.fn()
    const { getByDisplayValue } = render(
      <StructuredJsonEditor
        value={{ name: '旧名', futureExtension: { enabled: true } }}
        onChange={onChange}
        meta={meta}
        references={{}}
      />,
    )

    fireEvent.change(getByDisplayValue('旧名'), { target: { value: '新名' } })

    expect(onChange).toHaveBeenCalledWith({
      name: '新名',
      futureExtension: { enabled: true },
    })
  })

  it('creates upgraded card effects by cloning the normal effects', () => {
    const onChange = vi.fn()
    const value = {
      activeVersion: 'v1',
      versions: [{
        version: 'v1',
        spec: { effects: [{ action: 'attack', scope: 'single', amount: 5 }] },
      }],
    }
    const { getByRole } = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.click(getByRole('button', { name: '＋ 通常効果を複製して強化後を作成' }))

    expect(onChange).toHaveBeenCalledWith({
      activeVersion: 'v1',
      versions: [{
        version: 'v1',
        spec: {
          effects: [{ action: 'attack', scope: 'single', amount: 5 }],
          upgradedEffects: [{ action: 'attack', scope: 'single', amount: 5 }],
        },
      }],
    })
  })

  it('adds a complete effect to upgraded effects, not an empty string', () => {
    const onChange = vi.fn()
    const spec = {
      cardType: 'Skill',
      effects: [{ action: 'block', scope: 'self', amount: 6 }],
      upgradedEffects: [{ action: 'block', scope: 'self', amount: 10 }],
    }
    const view = render(
      <StructuredJsonEditor value={{ activeVersion: 'v1', versions: [{ version: 'v1', spec }] }}
        onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )
    const upgraded = view.container.querySelector('[data-path="$.versions[0].spec.upgradedEffects"]') as HTMLElement
    fireEvent.click(within(upgraded).getAllByRole('button', { name: '＋ 項目を追加' }).at(-1)!)

    const saved = onChange.mock.calls.at(-1)![0].versions[0].spec
    expect(saved.upgradedEffects[1]).toEqual({ action: 'block', scope: 'self', amount: 1 })
  })

  it('sets one use per turn when a skill effect becomes a draw', () => {
    const onChange = vi.fn()
    const spec = {
      cardType: 'Skill',
      effects: [{ action: 'block', scope: 'self', amount: 6 }],
      upgradedEffects: [{ action: 'block', scope: 'self', amount: 10 }],
    }
    const view = render(
      <StructuredJsonEditor value={{ activeVersion: 'v1', versions: [{ version: 'v1', spec }] }}
        onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )
    const normal = view.container.querySelector('[data-path="$.versions[0].spec.effects[0]"]') as HTMLElement
    fireEvent.change(within(normal).getByLabelText('効果種別'), { target: { value: 'draw' } })

    const saved = onChange.mock.calls.at(-1)![0].versions[0].spec
    expect(saved.effects[0].action).toBe('draw')
    expect(saved.usesPerTurn).toBe(1)
    // 強化後の効果はブロックのままなので、強化版の回数は付けない。
    expect(saved.upgradedUsesPerTurn).toBeUndefined()
  })

  it('explains null as an unset optional value before selecting its input format', () => {
    const onChange = vi.fn()
    const { getByText, getByRole } = render(
      <StructuredJsonEditor value={{ label: null }} onChange={onChange} meta={meta} references={{}} />,
    )

    expect(getByText('未設定（null）')).toBeTruthy()
    expect(getByText('値を設定する場合は、入力形式を選んでください。')).toBeTruthy()
    fireEvent.click(getByRole('button', { name: '文字を設定' }))
    expect(onChange).toHaveBeenCalledWith({ label: '' })
  })

  it('shows stable IDs together with Japanese names in selection controls', () => {
    const { getByLabelText, getByRole } = render(
      <StructuredJsonEditor
        value={{ action: 'attack', scope: 'single', amount: 5 }}
        onChange={() => {}}
        meta={meta}
        references={{}}
      />,
    )

    expect(getByLabelText('効果種別')).toHaveDisplayValue('攻撃（attack）')
    expect(getByRole('option', { name: 'ブロック（block）' })).toBeTruthy()
    expect(getByLabelText('範囲')).toHaveDisplayValue('単体（single）')
  })

  it('adds the complete action-specific inputs when the effect action changes', () => {
    const onChange = vi.fn()
    const value = { action: 'attack', scope: 'single', side: 'enemy', amount: 5 }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('効果種別'), { target: { value: 'debuff' } })
    const debuff = {
      action: 'debuff',
      scope: 'single',
      side: 'enemy',
      statusChanges: [{ name: 'weak', amount: 1 }],
    }
    expect(onChange).toHaveBeenCalledWith(debuff)

    view.rerender(
      <StructuredJsonEditor
        value={debuff}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(view.getByLabelText('ステータス')).toHaveDisplayValue('萎縮（weak）')
    expect(view.getByLabelText('数値')).toHaveValue(1)
    expect(view.getByLabelText('対象側')).toHaveDisplayValue('敵（enemy）')
  })

  it('状態変化を 1 つだけ持つ古い書き方のバフも一覧で出て、同じ効果に 2 つ目を足せる', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'buff', scope: 'self', name: 'strength', amount: 15 }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    // name + amount の形でも、ステータスと数値の一覧として見える。
    expect(view.getByLabelText('数値')).toHaveValue(15)
    fireEvent.click(view.getByRole('button', { name: '＋ 状態変化を追加（同じ効果にまとめる）' }))

    const next = onChange.mock.calls.at(-1)![0] as { name?: string; amount?: number; statusChanges: { name: string; amount: number }[] }
    expect(next.name).toBeUndefined()
    expect(next.amount).toBeUndefined()
    expect(next.statusChanges).toHaveLength(2)
    expect(next.statusChanges[0]).toEqual({ name: 'strength', amount: 15 })
  })

  it('opens only the active version initially and lets older versions expand on demand', () => {
    const value = {
      id: 'versioned_card',
      activeVersion: 'v3',
      versions: [
        { version: 'v1', label: 'old', spec: { description: '旧版1' } },
        { version: 'v2', label: 'old', spec: { description: '旧版2' } },
        { version: 'v3', label: 'active', spec: { description: '使用中' } },
      ],
    }
    const view = render(
      <StructuredJsonEditor value={value} onChange={() => {}} meta={meta} references={{}} contentKind="cards" />,
    )

    expect(view.getByRole('button', { name: 'v1 old' })).toHaveAttribute('aria-expanded', 'false')
    expect(view.getByRole('button', { name: 'v2 old' })).toHaveAttribute('aria-expanded', 'false')
    expect(view.getByRole('button', { name: 'v3（使用中） active' })).toHaveAttribute('aria-expanded', 'true')
    expect(view.queryByDisplayValue('旧版1')).toBeNull()
    expect(view.getByDisplayValue('使用中')).toBeTruthy()

    fireEvent.click(view.getByRole('button', { name: 'v1 old' }))
    expect(view.getByDisplayValue('旧版1')).toBeTruthy()
  })

  it('creates a complete editable card spec when the first version is added', () => {
    const onChange = vi.fn()
    const value = { id: 'new_card', activeVersion: 'v1', versions: [] }
    const view = render(
      <StructuredJsonEditor value={value} onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )

    fireEvent.click(view.getByRole('button', { name: '＋ バージョンを追加' }))

    expect(onChange).toHaveBeenCalledWith({
      ...value,
      versions: [{
        version: 'v1',
        spec: {
          rarity: 1,
          cardType: 'Skill',
          cost: 1,
          effects: [],
          upgradedEffects: [],
          keywords: [],
          upgradedKeywords: [],
        },
      }],
    })
  })

  it('clones the active spec and allocates the next version number', () => {
    const onChange = vi.fn()
    const spec = { rarity: 2, cardType: 'Attack', cost: 3, effects: [] }
    const value = {
      id: 'existing_card', activeVersion: 'v2',
      versions: [{ version: 'v2', spec }],
    }
    const view = render(
      <StructuredJsonEditor value={value} onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )

    fireEvent.click(view.getByRole('button', { name: '＋ バージョンを追加' }))

    expect(onChange).toHaveBeenCalledWith({
      ...value,
      versions: [...value.versions, { version: 'v3', spec }],
    })
  })

  it('creates independent normal and upgraded keyword fields without copying either side', () => {
    const onChange = vi.fn()
    const value = { rarity: 1, cardType: 'Attack', cost: 1, effects: [] }
    const { getByRole, rerender } = render(
      <StructuredJsonEditor value={value} onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )

    fireEvent.click(getByRole('button', { name: '＋ 通常版キーワード欄を追加' }))
    expect(onChange).toHaveBeenCalledWith({ ...value, keywords: [] })
    fireEvent.click(getByRole('button', { name: '＋ 強化後キーワード欄を追加' }))
    expect(onChange).toHaveBeenCalledWith({ ...value, upgradedKeywords: [] })

    rerender(
      <StructuredJsonEditor
        value={{ ...value, keywords: ['wild'] }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(getByRole('option', { name: 'ワイルド（wild）' })).toBeTruthy()
  })

  it('adds known optional fields without asking for a raw JSON property name', () => {
    const onChange = vi.fn()
    const value = { rarity: 1, cardType: 'Attack', cost: 2, effects: [] }
    const { getByLabelText } = render(
      <StructuredJsonEditor value={value} onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )

    fireEvent.change(getByLabelText('追加できる既知の設定'), { target: { value: 'upgradedCost' } })
    expect(onChange).toHaveBeenCalledWith({ ...value, upgradedCost: 2 })
  })

  it('authors typed card abilities from schema-backed choices', () => {
    const onChange = vi.fn()
    const value = { rarity: 1, cardType: 'Skill', cost: 1, effects: [], abilities: [] }
    const view = render(
      <StructuredJsonEditor value={value} onChange={onChange} meta={meta} references={{}} contentKind="cards" />,
    )

    const add = view.container.querySelector<HTMLButtonElement>(
      '[data-path="$.abilities"] > .content-json-add',
    )
    expect(add).not.toBeNull()
    fireEvent.click(add!)
    expect(onChange).toHaveBeenCalledWith({ ...value, abilities: [{ type: 'finisher' }] })

    view.rerender(
      <StructuredJsonEditor
        value={{ ...value, abilities: [{ type: 'contingency', trigger: { timing: 'ComboReached', comboThreshold: 3 } }] }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(view.getByRole('option', { name: '再演（reprise）' })).toBeTruthy()
    expect(view.getByRole('option', { name: 'コンボ達成時（ComboReached）' })).toBeTruthy()
  })

  it('prevents duplicate and incompatible typed abilities', () => {
    const onChange = vi.fn()
    const value = {
      rarity: 1, cardType: 'Skill', cost: 1, effects: [],
      abilities: [{ type: 'finisher' }],
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    const add = view.container.querySelector<HTMLButtonElement>(
      '[data-path="$.abilities"] > .content-json-add',
    )
    fireEvent.click(add!)
    expect(onChange).toHaveBeenCalledWith({
      ...value,
      abilities: [{
        type: 'finisher',
      }, {
        type: 'reprise', filter: { cardTypes: ['Skill'], maxOriginalCost: 3 },
      }],
    })

    view.rerender(
      <StructuredJsonEditor
        value={{ ...value, abilities: [{ type: 'finisher' }, { type: 'reprise', filter: {} }] }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(add).toBeDisabled()

    const typeSelectors = view.getAllByLabelText('固有能力')
    expect(within(typeSelectors[0]).queryByRole('option', { name: '再演（reprise）' })).toBeNull()
    expect(within(typeSelectors[0]).queryByRole('option', { name: '伏策（contingency）' })).toBeNull()
  })

  it('keeps typed abilities limited to Attack and Skill cards', () => {
    const power = render(
      <StructuredJsonEditor
        value={{ rarity: 1, cardType: 'Power', cost: 1, effects: [], abilities: [] }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    const add = power.container.querySelector<HTMLButtonElement>(
      '[data-path="$.abilities"] > .content-json-add',
    )
    expect(add).toBeDisabled()
    expect(add).toHaveAttribute('title', '固有能力はアタックまたはスキルにのみ設定できます。')
    power.unmount()

    const configured = render(
      <StructuredJsonEditor
        value={{
          rarity: 1, cardType: 'Attack', cost: 1, effects: [],
          abilities: [{ type: 'finisher' }],
        }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(configured.queryByRole('option', { name: 'アーツ（Power）' })).toBeNull()
  })

  it('offers usage limits on the card itself and not on an individual effect', () => {
    const value = { rarity: 1, cardType: 'Skill', cost: 1, effects: [] }
    const root = render(
      <StructuredJsonEditor value={value} onChange={() => {}} meta={meta} references={{}} contentKind="cards" />,
    )
    expect(root.getByRole('option', { name: 'usesPerTurn(本体の1ターン使用回数)' })).toBeTruthy()
    expect(root.getByRole('option', { name: 'upgradedUsesPerTurn(強化版本体の1ターン使用回数)' })).toBeTruthy()
    root.unmount()

    const effect = render(
      <StructuredJsonEditor
        value={{ action: 'draw', scope: 'self', amount: 1 }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(effect.queryByRole('option', { name: /usesPerTurn/ })).toBeNull()
  })

  it.each(['draw', 'gainEnergy', 'gainMaxEnergy'])(
    'allows %s to target another allied participant',
    (action) => {
      const onChange = vi.fn()
      const view = render(
        <StructuredJsonEditor
          value={{ action, scope: 'self', amount: 1 }}
          onChange={onChange}
          meta={meta}
          references={{}}
          contentKind="cards"
        />,
      )

      fireEvent.change(view.getByLabelText('範囲'), { target: { value: 'all' } })
      expect(onChange).toHaveBeenCalledWith({
        action,
        scope: 'all',
        side: 'ally',
        amount: 1,
      })
    },
  )

  it('changes non-self card-cost selection from choose to all', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{
          action: 'modifyCardCost', scope: 'self', amount: -1,
          pile: 'hand', select: 'choose', cardCount: 1,
          costDuration: 'untilPlayed',
        }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('範囲'), { target: { value: 'single' } })
    expect(onChange).toHaveBeenCalledWith({
      action: 'modifyCardCost', scope: 'single', side: 'ally', amount: -1,
      pile: 'hand', select: 'all', costDuration: 'untilPlayed',
    })
  })

  it('offers every card-controlled unit setting without reintroducing lifetime', () => {
    const onChange = vi.fn()
    const value = { id: 'new_unit', name: '新召喚', imageId: 'new_unit', hp: 20 }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="units"
      />,
    )

    const addable = view.getByLabelText('追加できる既知の設定')
    expect(view.getByRole('option', { name: 'deck(初期デッキ)' })).toBeTruthy()
    expect(view.getByRole('option', { name: 'initialEnergy(初期エナジー)' })).toBeTruthy()
    expect(view.getByRole('option', { name: 'energyPerTurn(ターン開始時エナジー回復量)' })).toBeTruthy()
    expect(view.getByRole('option', { name: 'aiProfileId(CPU行動方針)' })).toBeTruthy()
    expect(view.queryByRole('option', { name: /lifetimeTurns/ })).toBeNull()

    fireEvent.change(addable, { target: { value: 'deck' } })
    expect(onChange).toHaveBeenCalledWith({ ...value, deck: [] })
  })

  it('edits card pool metadata with labeled choices and character references', () => {
    const onChange = vi.fn()
    const value = {
      id: 'new_card', name: '新カード', poolKinds: ['Reward'], poolClass: 'Striker',
      eligibleCharacterIds: ['default'], activeVersion: 'v1', versions: [],
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{ characters: [{
          id: 'default', name: '見習い冒険者', hasBase: true, hasOverride: false, revision: 'r1',
        }] }}
        contentKind="cards"
      />,
    )

    expect(view.getByLabelText('所属（枠の種類）')).toHaveDisplayValue('ストライカー（Striker）')
    expect(view.getByDisplayValue('報酬カード（Reward）')).toBeTruthy()
    expect(view.getByDisplayValue('見習い冒険者（default）')).toBeTruthy()
  })

  it('removes the card acquisition group as an explicit empty pool', () => {
    const onChange = vi.fn()
    const value = {
      id: 'new_card', name: 'new card', poolKinds: ['Reward'], poolClass: 'Striker',
      eligibleCharacterIds: ['default'], activeVersion: 'v1', versions: [],
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.click(view.getByRole('button', { name: /poolKinds/ }))

    expect(onChange).toHaveBeenCalledWith({
      id: 'new_card',
      name: 'new card',
      poolKinds: [],
      // 所属（枠の種類）は用途と独立なので残る。
      poolClass: 'Striker',
      activeVersion: 'v1',
      versions: [],
    })
  })

  it('offers character class and card pool fields as known root settings', () => {
    const card = render(
      <StructuredJsonEditor
        value={{ id: 'card', name: 'カード', activeVersion: 'v1', versions: [] }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(card.getByRole('option', { name: 'poolKinds(用途（入手プール）)' })).toBeTruthy()
    expect(card.getByRole('option', { name: 'poolClass(所属（枠の種類）)' })).toBeTruthy()
    expect(card.getByRole('option', { name: 'eligibleCharacterIds(取得可能キャラクター)' })).toBeTruthy()
    card.unmount()

    const character = render(
      <StructuredJsonEditor
        value={{ id: 'hero', name: '冒険者', maxHp: 80, deck: ['strike'] }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="characters"
      />,
    )
    expect(character.getByRole('option', { name: 'characterClass(キャラクタークラス)' })).toBeTruthy()
    expect(character.getByRole('option', { name: 'energyPerTurn(ターン開始時エナジー回復量)' })).toBeTruthy()
    expect(character.getByRole('option', { name: 'drawPerTurn(ターン開始時ドロー枚数)' })).toBeTruthy()
    expect(character.getByRole('option', { name: 'trait(特性)' })).toBeTruthy()
  })

  it('edits a character trait with its own trigger choices and conditional threshold', () => {
    const onChange = vi.fn()
    const value = {
      id: 'hero', name: '冒険者', maxHp: 80, deck: ['strike'],
      trait: {
        id: 'combo_trait', name: '連閃', trigger: 'OnComboReached', threshold: 4,
        usesPerTurn: 1, description: '最大コンボで発動する。', effects: [],
      },
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="characters"
      />,
    )

    expect(view.getByLabelText('発動タイミング')).toHaveDisplayValue('最大コンボ達成時（OnComboReached）')
    expect(view.getByLabelText('発動しきい値')).toHaveValue(4)
    expect(view.getByLabelText('特性の1ターン発動回数（0は無制限）')).toHaveValue(1)

    fireEvent.change(view.getByLabelText('発動タイミング'), { target: { value: 'OnTurnStart' } })
    expect(onChange).toHaveBeenCalledWith({
      ...value,
      trait: {
        id: 'combo_trait', name: '連閃', trigger: 'OnTurnStart', usesPerTurn: 1,
        description: '最大コンボで発動する。', effects: [],
      },
    })
  })

  it('uses the canonical status name even when the duplicated option label is absent', () => {
    const view = render(
      <StructuredJsonEditor
        value={{
          action: 'buff', scope: 'self',
          statusChanges: [{ name: 'afterimage', amount: 1 }],
        }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    expect(view.getByLabelText('ステータス')).toHaveDisplayValue('残光（afterimage）')
    expect(view.queryByText(/表示名未登録/)).toBeNull()
  })

  it('builds all required fields for gainComboGauge', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'attack', scope: 'single', side: 'enemy', amount: 5 }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('効果種別'), { target: { value: 'gainComboGauge' } })
    expect(onChange).toHaveBeenCalledWith({
      action: 'gainComboGauge', scope: 'self', amount: 5,
    })
  })

  it('uses currentCost only for modifyCardCost and normalizes its amount', () => {
    const onChange = vi.fn()
    const effect = {
      action: 'modifyCardCost', scope: 'self', amount: -1, amountSource: null,
      pile: 'hand', select: 'all', costDuration: 'untilPlayed',
    }
    const view = render(
      <StructuredJsonEditor
        value={effect}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('参照する変数'), { target: { value: 'currentCost' } })
    expect(onChange).toHaveBeenCalledWith({
      ...effect, amount: 0, amountSource: 'currentCost',
    })

    view.rerender(
      <StructuredJsonEditor
        value={{ action: 'attack', scope: 'single', side: 'enemy', amount: 5, amountSource: null }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(view.queryByRole('option', { name: '対象カードの現在コスト（currentCost）' })).toBeNull()
  })

  it('drops currentCost when changing to a different action', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{
          action: 'modifyCardCost', scope: 'self', amount: 0, amountSource: 'currentCost',
          pile: 'hand', select: 'all', costDuration: 'untilPlayed',
        }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('効果種別'), { target: { value: 'draw' } })
    expect(onChange).toHaveBeenCalledWith({ action: 'draw', scope: 'self', amount: 1 })
  })

  it('restores a valid literal when currentCost is removed directly', () => {
    const onChange = vi.fn()
    const value = {
      action: 'modifyCardCost', scope: 'self', amount: 0, amountSource: 'currentCost',
      pile: 'hand', select: 'all', costDuration: 'untilPlayed',
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.click(view.getByRole('button', { name: 'amountSourceを削除' }))
    expect(onChange).toHaveBeenCalledWith({
      action: 'modifyCardCost', scope: 'self', amount: -1,
      pile: 'hand', select: 'all', costDuration: 'untilPlayed',
    })
  })

  it('coerces choose to all when a card-cost modifier gains a trigger', () => {
    const onChange = vi.fn()
    const value = {
      action: 'modifyCardCost', scope: 'self', amount: -1,
      pile: 'hand', select: 'choose', cardCount: 1,
      costDuration: 'untilPlayed', trigger: null,
    }
    const view = render(
      <StructuredJsonEditor
        value={value}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    fireEvent.change(view.getByLabelText('発動タイミング'), { target: { value: 'OnPlayCard' } })
    expect(onChange).toHaveBeenCalledWith({
      action: 'modifyCardCost', scope: 'self', amount: -1,
      pile: 'hand', select: 'all', costDuration: 'untilPlayed', trigger: 'OnPlayCard',
    })

    view.rerender(
      <StructuredJsonEditor
        value={{ ...value, select: 'all', trigger: 'OnPlayCard' }}
        onChange={onChange}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )
    expect(view.queryByRole('option', { name: '選択（choose）' })).toBeNull()
  })

  it('restricts piles to destinations supported by the selected action', () => {
    const view = render(
      <StructuredJsonEditor
        value={{
          action: 'recoverFromDiscard', scope: 'self', amount: 1,
          pile: 'hand', select: 'choose',
        }}
        onChange={() => {}}
        meta={meta}
        references={{}}
        contentKind="cards"
      />,
    )

    const pile = view.getByLabelText('対象領域')
    expect(within(pile).getByRole('option', { name: '手札（hand）' })).toBeTruthy()
    expect(within(pile).getByRole('option', { name: '除外（exhaust）' })).toBeTruthy()
    expect(within(pile).queryByRole('option', { name: '山札（draw）' })).toBeNull()
    expect(within(pile).queryByRole('option', { name: '捨札（discard）' })).toBeNull()
  })

  describe('刻印（augmentCards）の設定', () => {
    const keywordMeta: DevContentEnums = {
      ...meta,
      keywords: [
        { id: 'bipolar', name: '双究', description: '' },
        { id: 'keigyo', name: '軽業', description: '' },
        { id: 'exhaust', name: '喪失', description: '' },
        { id: 'momentum', name: '乗勢', description: '' },
        { id: 'reprise', name: '再演', description: '' },
        { id: 'contingency', name: '伏策', description: '' },
      ],
    }
    const keywordEngrave = { action: 'augmentCards', scope: 'self', name: 'exhaust', amount: 1, pile: 'hand', select: 'choose' }

    it('offers only keywords that work when engraved, without a count', () => {
      const view = render(
        <StructuredJsonEditor value={keywordEngrave} onChange={() => {}} meta={keywordMeta} references={{}} contentKind="cards" />,
      )
      const keyword = view.getByLabelText('刻むキーワード')
      expect(within(keyword).getByRole('option', { name: '喪失（exhaust）' })).toBeTruthy()
      expect(within(keyword).getByRole('option', { name: '双究（bipolar）' })).toBeTruthy()
      expect(within(keyword).getByRole('option', { name: '軽業（keigyo）' })).toBeTruthy()
      // 乗勢・再演・伏策はカードの固有能力なので、キーワードとしては刻めない。
      expect(within(keyword).queryByRole('option', { name: '乗勢（momentum）' })).toBeNull()
      expect(within(keyword).queryByRole('option', { name: '再演（reprise）' })).toBeNull()
      expect(within(keyword).queryByRole('option', { name: '伏策（contingency）' })).toBeNull()
      // 「喪失3」のような数は付けない。
      expect(view.queryByLabelText('刻む数（同じ効果を何回分）')).toBeNull()
    })

    it('switches to engraving an ordinary effect and adds a momentum condition to it', () => {
      const onChange = vi.fn()
      const view = render(
        <StructuredJsonEditor value={keywordEngrave} onChange={onChange} meta={keywordMeta} references={{}} contentKind="cards" />,
      )
      fireEvent.click(view.getByLabelText(/効果（アタック/))
      const switched = onChange.mock.calls.at(-1)![0]
      expect(switched.name).toBeUndefined()
      expect(switched.effect).toEqual({ action: 'attack', scope: 'single', side: 'enemy', amount: 6 })

      const withEffect = render(
        <StructuredJsonEditor value={switched} onChange={onChange} meta={keywordMeta} references={{}} contentKind="cards" />,
      )
      fireEvent.click(within(withEffect.container).getByRole('checkbox'))
      expect(onChange.mock.calls.at(-1)![0].effect).toMatchObject({ action: 'attack', maxComboMin: 3 })
    })
  })

  it('gives phase changes the amount the card loader requires, without showing it', () => {
    const onChange = vi.fn()
    const view = render(
      <StructuredJsonEditor
        value={{ action: 'attack', scope: 'single', side: 'enemy', amount: 6 }}
        onChange={onChange}
        meta={{ ...meta, actions: [...meta.actions, 'setPhase', 'invertPhase'] }}
        references={{}}
        contentKind="cards"
      />,
    )
    fireEvent.change(view.getByLabelText('効果種別'), { target: { value: 'setPhase' } })
    const phase = onChange.mock.calls.at(-1)![0]
    // amount が無いとカードの読み込みに失敗して、保存しても反映されなかった（2026-12-02）。
    expect(phase).toMatchObject({ action: 'setPhase', scope: 'self', name: 'calm', amount: 0 })

    const shown = render(
      <StructuredJsonEditor value={phase} onChange={() => {}} meta={meta} references={{}} contentKind="cards" />,
    )
    expect(shown.container.querySelector('[data-path$=".amount"]')).toBeNull()
  })

  it('moves reprise chosen as a keyword into the card abilities so its conditions can be entered', () => {
    const onChange = vi.fn()
    const spec = { rarity: 1, cardType: 'Skill', cost: 1, effects: [], keywords: ['wild'] }
    const view = render(
      <StructuredJsonEditor
        value={spec}
        onChange={onChange}
        meta={{ ...meta, keywords: [...meta.keywords, { id: 'reprise', name: '再演', description: '' }] }}
        references={{}}
        contentKind="cards"
      />,
    )
    const select = view.container.querySelector<HTMLSelectElement>('[data-path="$.keywords"] select')
    expect(select).not.toBeNull()
    fireEvent.change(select!, { target: { value: 'reprise' } })
    expect(onChange).toHaveBeenLastCalledWith({
      ...spec,
      keywords: [],
      abilities: [{ type: 'reprise', filter: { cardTypes: ['Skill'], maxOriginalCost: 3 } }],
    })
  })
})
