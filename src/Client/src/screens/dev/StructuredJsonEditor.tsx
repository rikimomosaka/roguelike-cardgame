import { useState } from 'react'
import {
  EVENT_ASSIGNABLE_ROOM_KINDS, EVENT_CARD_FILTER_FIELDS, EVENT_CARD_POOLS, EVENT_CONDITION_SCHEMAS,
  EVENT_EFFECT_SCHEMAS, EVENT_MODES_BY_TYPE, EVENT_STATS, buildEventEntryForType, labeledChoices,
  optionalEventFields,
} from './eventSchemas'
import type { DevContentEnums, DevContentSummary } from '../../api/devContent'

export type ReferenceCatalog = Record<string, DevContentSummary[]>

/**
 * 効果「調合する」（brewItem）で選べる品。管理画面が references.brewables に入れて渡す（admin/model.ts の brewables）。
 * 薬に分類される消耗品と、専用薬。強化後の品（ID の末尾が +）は入れない。
 */
export type BrewableSummary = DevContentSummary & {
  /** potions = 消耗品（薬）、medicines = 専用薬。 */
  group: 'potions' | 'medicines'
  /** 形状（# は占有、. は空き、/ で改行）。 */
  shape?: string | null
  /** 効果の文（サーバーが作った説明を、字だけにした物）。まだ届いていなければ無い。 */
  effect?: string | null
}

type Props = {
  value: unknown
  onChange: (value: unknown) => void
  meta: DevContentEnums
  references: ReferenceCatalog
  contentKind?: string
  path?: string
  propertyName?: string
  context?: Record<string, unknown>
  depth?: number
}

export function StructuredJsonEditor({
  value: rawValue,
  onChange,
  meta,
  references,
  contentKind,
  path = '$',
  propertyName = '',
  context,
  depth = 0,
}: Props) {
  // 状態変化を 1 つだけ持つ古い書き方（name + amount）は、一覧の形で見せる。
  // こうすると、同じ効果の中に 2 つ目以降を足せる（文は「堅牢15・耐性1を付与」のようにまとまる）。
  const value = groupSingleStatus(rawValue)
  if (Array.isArray(value)) {
    if (propertyName === 'versions') {
      return (
        <VersionArrayEditor
          value={value}
          onChange={onChange}
          meta={meta}
          references={references}
          contentKind={contentKind}
          path={path}
          context={context}
          depth={depth}
        />
      )
    }
    const isCardAbilityArray = contentKind === 'cards'
      && (propertyName === 'abilities' || propertyName === 'upgradedAbilities')
    const cardTypePreventsAbility = isCardAbilityArray
      && context?.cardType !== 'Attack' && context?.cardType !== 'Skill'
    const nextAbilityType = isCardAbilityArray
      ? availableCardAbilityTypes(meta.cardAbilities, value)[0]
      : null
    const slots = ['tactical','ultimate']
    const nextSkill = slots.find(slot => !value.some(v => isObject(v) && v.id === slot))
    const heroSkills = propertyName === 'skills' && contentKind === 'characters'
    const cardAbilityAdditionDisabled = heroSkills && !nextSkill || cardTypePreventsAbility
      || (isCardAbilityArray && nextAbilityType === undefined)
    return (
      <div className="content-json-array" data-path={path}>
        {value.map((item, index) => (
          <div className="content-json-array__item" key={`${path}:${index}`}>
            <div className="content-json-array__tools">
              <span>#{index + 1}</span>
              {propertyName === 'outcomes' && isObject(item) && <span>
                {(100 * Number(item.weight) / (value.reduce<number>((sum,row) => sum + (isObject(row) ? Number(row.weight) : 0),0) || 1)).toFixed(1)}%
              </span>}
              <button type="button" disabled={index === 0} onClick={() => onChange(move(value, index, index - 1))}>↑</button>
              <button type="button" disabled={index === value.length - 1} onClick={() => onChange(move(value, index, index + 1))}>↓</button>
              <button type="button" disabled={isCardAbilityArray || (heroSkills && !nextSkill)} onClick={() => {
                const copy=structuredClone(item)
                if (heroSkills && isObject(copy)) copy.id=nextSkill
                onChange([...value.slice(0,index+1),copy,...value.slice(index+1)])
              }}>行を複製</button>
              <button type="button" className="is-danger" onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}>削除</button>
            </div>
            <StructuredJsonEditor
              value={item}
              onChange={(next) => onChange(value.map((entry, itemIndex) => itemIndex === index ? next : entry))}
              meta={meta}
              references={references}
              contentKind={contentKind}
              path={`${path}[${index}]`}
              propertyName={propertyName}
              context={isCardAbilityArray
                ? { ...context, __abilitySiblings: value, __abilityIndex: index }
                : context}
              depth={depth + 1}
            />
          </div>
        ))}
        <button
          type="button"
          className="content-json-add"
          disabled={cardAbilityAdditionDisabled}
          title={cardTypePreventsAbility
            ? '固有能力はアタックまたはスキルにのみ設定できます。'
            : isCardAbilityArray && nextAbilityType === undefined
              ? '追加できる固有能力はありません。'
              : undefined}
          onClick={() => onChange([
            ...value,
            isCardAbilityArray && nextAbilityType
              ? buildCardAbilityForType(nextAbilityType)
              : propertyName === 'skills'
                ? {id:heroSkills ? nextSkill : 'skill_'+(value.length+1), name:'', energyCost:0, comboGaugeCost:0, usesPerTurn:1, effects:[]}
                : newArrayItem(propertyName, path, meta, references, context, contentKind),
          ])}
        >
          {propertyName === 'statusChanges' ? '＋ 状態変化を追加（同じ効果にまとめる）' : '＋ 項目を追加'}
        </button>
      </div>
    )
  }

  if (isObject(value)) {
    const addableProperties = knownPropertiesFor(contentKind, value, path, meta, references)
      // 刻印のキーワード / 効果は、刻印の設定欄で切り替える（両方を持たせない）。
      .filter(property => !(isEffectObject(value) && value.action === 'augmentCards' && (property.key === 'name' || property.key === 'effect')))
    const childContext = propertyName === 'statusChanges' && typeof context?.action === 'string'
      ? { ...value, action: context.action }
      : (propertyName === 'abilities' || propertyName === 'upgradedAbilities')
          && Array.isArray(context?.__abilitySiblings)
        ? {
            ...value,
            __abilitySiblings: context.__abilitySiblings,
            __abilityIndex: context.__abilityIndex,
          }
        : value
    const augment = isEffectObject(value) && value.action === 'augmentCards'
    const augmentByEffect = augment && isObject(value.effect)
    return (
      <div className={`content-json-object depth-${Math.min(depth, 4)}`} data-path={path}>
        {augment && <AugmentPanel value={value} onChange={onChange} />}
        {Object.entries(value)
          .filter(([key]) => !(contentKind === 'characters' && key === 'potionSlotCount'))
          // キーワードの刻印では数を出さない（キーワードは 1 つ付くだけ）。位相の変更なども数値を使わない。
          .filter(([key]) => !(key === 'amount'
            && ((augment && !augmentByEffect) || (isEffectObject(value) && AMOUNTLESS_ACTIONS.has(String(value.action))))))
          .map(([key, child]) => (
          <div className="content-json-field" key={`${path}.${key}`}>
            <div className="content-json-field__label">
              <label htmlFor={fieldId(`${path}.${key}`, key)}>{contextualFieldLabel(key, childContext, meta, contentKind)}</label>
              {key !== 'id' && key !== 'code' && (
                <button
                  type="button"
                  className="content-json-field__remove"
                  aria-label={`${key}を削除`}
                  onClick={() => {
                    const next = { ...value }
                    if (contentKind === 'cards' && path === '$' && key === 'poolKinds') {
                      // Keep an explicit acquisition-group marker in an override. An empty
                      // array means that the card belongs to no normal acquisition pool.
                      // 所属（枠の種類）は用途と独立なので残す。
                      next.poolKinds = []
                      delete next.eligibleCharacterIds
                    } else if (key === 'amountSource' && isEffectObject(value)
                      && value.amountSource === 'currentCost') {
                      delete next.amountSource
                      if (next.amount === 0) next.amount = -1
                    } else {
                      delete next[key]
                    }
                    onChange(next)
                  }}
                >×</button>
              )}
            </div>
            <StructuredJsonEditor
              value={child}
              onChange={(nextChild) => {
                if (key === 'action' && typeof nextChild === 'string' && isTraitPassivePath(path)) {
                  // 常時の効果は、発動する効果と項目が違う（選ぶ対象・期間などを持たない）ので作り直さない。
                  onChange({ ...value, action: nextChild })
                  return
                }
                if (key === 'action' && typeof nextChild === 'string' && isEffectObject(value)) {
                  onChange(buildEffectForAction(value, nextChild, meta, references,
                    path.endsWith('.effect') ? 'cards' : contentKind))
                  return
                }
                if (key === 'amountSource' && isEffectObject(value)) {
                  const next: Record<string, unknown> = { ...value, amountSource: nextChild }
                  if (nextChild === 'currentCost' && value.action === 'modifyCardCost') {
                    next.amount = 0
                  } else if (value.amountSource === 'currentCost' && value.amount === 0) {
                    next.amount = -1
                  }
                  onChange(next)
                  return
                }
                if (key === 'scope' && typeof nextChild === 'string' && isEffectObject(value)) {
                  onChange(normalizeEffectSelection(
                    normalizeEffectScope({ ...value, scope: nextChild }, meta),
                  ))
                  return
                }
                if (key === 'trigger' && isEffectObject(value)) {
                  onChange(normalizeEffectSelection(
                    normalizeEffectTrigger({ ...value, trigger: nextChild }),
                  ))
                  return
                }
                if (key === 'trigger' && contentKind === 'characters'
                  && (path === '$.trait' || /^\$\.trait\.clauses\[\d+\]$/.test(path))
                  && typeof nextChild === 'string') {
                  const next: Record<string, unknown> = { ...value, trigger: nextChild }
                  if (nextChild === 'OnComboReached') {
                    if (typeof next.threshold !== 'number') next.threshold = 1
                  } else {
                    delete next.threshold
                  }
                  onChange(next)
                  return
                }
                if (key === 'select' && typeof nextChild === 'string' && isEffectObject(value)) {
                  onChange(normalizeEffectSelection({ ...value, select: nextChild }))
                  return
                }
                if (key === 'type' && typeof nextChild === 'string'
                  && contentKind === 'events' && /\.effects\[\d+\]$/.test(path)) {
                  onChange(buildEventEffectForType(value, nextChild, references))
                  return
                }
                if (key === 'type' && typeof nextChild === 'string'
                  && contentKind === 'events' && isEventConditionPath(path)) {
                  onChange(buildEventEntryForType(EVENT_CONDITION_SCHEMAS, value, nextChild, references))
                  return
                }
                if (key === 'type' && typeof nextChild === 'string'
                  && supportsEffectCondition(contentKind) && isCardEffectConditionPath(path)) {
                  onChange(buildEffectConditionForType(value, nextChild, meta))
                  return
                }
                if (key === 'type' && typeof nextChild === 'string'
                  && contentKind === 'cards' && /\.(?:upgradedA|a)bilities\[\d+\]$/.test(path)) {
                  onChange(buildCardAbilityForType(nextChild))
                  return
                }
                if (key === 'timing' && typeof nextChild === 'string'
                  && /\.(?:upgradedA|a)bilities\[\d+\]\.trigger$/.test(path)) {
                  const next: Record<string, unknown> = { ...value, timing: nextChild }
                  if (nextChild === 'ComboReached') next.comboThreshold = 1
                  else delete next.comboThreshold
                  onChange(next)
                  return
                }
                if (key === 'poolKinds' && contentKind === 'cards' && path === '$'
                  && Array.isArray(nextChild) && nextChild.length === 0) {
                  const next: Record<string, unknown> = { ...value, poolKinds: [] }
                  delete next.eligibleCharacterIds
                  onChange(next)
                  return
                }
                if (contentKind === 'cards' && isCardSpec(value, path)
                  && (key === 'keywords' || key === 'upgradedKeywords') && Array.isArray(nextChild)) {
                  onChange(moveAbilityKeywords(value, key, nextChild))
                  return
                }
                if (contentKind === 'cards' && isCardSpec(value, path)
                  && (key === 'effects' || key === 'upgradedEffects')) {
                  onChange(ensureDrawUsesPerTurn({ ...value, [key]: nextChild }))
                  return
                }
                onChange({ ...value, [key]: nextChild })
              }}
              meta={meta}
              references={references}
              contentKind={contentKind}
              path={`${path}.${key}`}
              propertyName={key}
              context={childContext}
              depth={depth + 1}
            />
          </div>
        ))}
        {(contentKind === 'cards' || contentKind === 'potions') && isCardSpec(value, path) && !Object.hasOwn(value, 'upgradedEffects') && (
          <div className="content-json-upgrade-helper">
            <span>{contentKind==='potions'?'未指定なら通常の効果を2回実行します。':'このカードには強化後の効果がまだありません。'}</span>
            <button
              type="button"
              onClick={() => onChange({
                ...value,
                upgradedEffects: structuredClone(value.effects),
              })}
            >
              ＋ 通常効果を複製して強化後を作成
            </button>
          </div>
        )}
        {contentKind === 'cards' && isCardSpec(value, path) && !Object.hasOwn(value, 'keywords') && (
          <div className="content-json-upgrade-helper">
            <span>カードへキーワード能力を設定できます。</span>
            <button
              type="button"
              onClick={() => onChange({ ...value, keywords: [] })}
            >
              ＋ 通常版キーワード欄を追加
            </button>
          </div>
        )}
        {contentKind === 'cards' && isCardSpec(value, path)
          && !Object.hasOwn(value, 'upgradedKeywords') && (
          <div className="content-json-upgrade-helper">
            <span>強化後のキーワードは通常版とは独立して設定します。</span>
            <button
              type="button"
              onClick={() => onChange({ ...value, upgradedKeywords: [] })}
            >
              ＋ 強化後キーワード欄を追加
            </button>
          </div>
        )}
        {addableProperties.length > 0 && (
          <label className="content-json-known-property">
            <span>追加できる既知の設定</span>
            <select
              value=""
              onChange={(event) => {
                const selected = addableProperties.find(property => property.key === event.target.value)
                if (!selected) return
                const next: Record<string, unknown> = { ...value, [selected.key]: structuredClone(selected.value) }
                // 刻印はキーワードか効果のどちらか一方。効果を足したらキーワードを外す。
                if (selected.key === 'effect' && value.action === 'augmentCards') delete next.name
                const isCardSpecValue = contentKind === 'cards' && isCardSpec(value, path)
                onChange(isCardSpecValue ? ensureDrawUsesPerTurn(next) : next)
              }}
            >
              <option value="">設定を選んで追加…</option>
              {addableProperties.map(property => (
                <option value={property.key} key={property.key}>
                  {property.key}({(value.action === BREW_ITEM_ACTION ? brewItemFieldLabel(property.key) : null) ?? fieldLabel(property.key)})
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="content-json-advanced">
          <button
            type="button"
            className="content-json-add content-json-add--advanced"
            onClick={() => {
              const key = window.prompt('追加するJSONプロパティ名')?.trim()
              if (!key || Object.hasOwn(value, key)) return
              onChange({ ...value, [key]: '' })
            }}
          >
            ＋ 高度なJSON項目を手動追加
          </button>
          <small>一覧にない将来の拡張項目専用です。通常の編集では上の既知設定を使用します。</small>
        </div>
      </div>
    )
  }

  // 効果「調合する」の参照先は、カードではなく薬（消耗品・専用薬）。専用の選択欄で選ぶ。
  if (propertyName === 'cardRefId' && context?.action === BREW_ITEM_ACTION && (value === null || typeof value === 'string')) {
    return (
      <BrewItemPicker id={fieldId(path, propertyName)} value={value ?? ''} items={brewablesOf(references)}
        meta={meta} onChange={onChange} />
    )
  }

  if (value === null) {
    const options = optionsFor(propertyName, context, path, meta, references, contentKind)
    if (options) {
      return (
        <select
          id={fieldId(path, propertyName)}
          value=""
          onChange={(event) => {
            if (event.target.value === '') { onChange(null); return }
            const selected = options.find(option => String(option.value) === event.target.value)
            onChange(selected?.value ?? event.target.value)
          }}
        >
          <option value="">(なし)</option>
          {options.map(option => <option value={option.value} key={String(option.value)}>{option.label}</option>)}
        </select>
      )
    }
    return (
      <div className="content-json-null">
        <span className="content-json-null__status">未設定（null）</span>
        <small>値を設定する場合は、入力形式を選んでください。</small>
        <div className="content-json-null__choices">
          <button type="button" title="文章やIDを入力します" onClick={() => onChange('')}>文字を設定</button>
          <button type="button" title="コストや効果量などの数値を入力します" onClick={() => onChange(0)}>数字を設定</button>
          <button type="button" title="有効・無効を選択します" onClick={() => onChange(false)}>ON/OFFを設定</button>
          <button type="button" title="複数の項目を並べる一覧を作ります" onClick={() => onChange([])}>一覧を設定</button>
          <button type="button" title="複数の名前付き項目を持つ詳細設定を作ります" onClick={() => onChange({})}>詳細項目を設定</button>
        </div>
      </div>
    )
  }

  if (typeof value === 'boolean') {
    return (
      <select id={fieldId(path, propertyName)} value={value ? 'true' : 'false'} onChange={(event) => onChange(event.target.value === 'true')}>
        <option value="true">有効</option>
        <option value="false">無効</option>
      </select>
    )
  }

  if (typeof value === 'number') {
    const options = optionsFor(propertyName, context, path, meta, references, contentKind)
    if (options && options.every(option => typeof option.value === 'number')) {
      return (
        <select id={fieldId(path, propertyName)} value={value} onChange={(event) => onChange(Number(event.target.value))}>
          {options.map(option => <option value={option.value} key={String(option.value)}>{option.label}</option>)}
        </select>
      )
    }
    // 調合する個数は 1 以上の整数。
    const countsBrewedItems = propertyName === 'amount' && context?.action === BREW_ITEM_ACTION
    return (
      <input
        id={fieldId(path, propertyName)}
        type="number"
        min={countsBrewedItems ? 1 : undefined}
        step={propertyName === 'amount' && (contentKind === 'events'
          && ['minGold', 'payGold', 'gainGold'].includes(String(context?.type)) ||
          contentKind==='relics' && context?.action==='gainGold') ? 10 : 1}
        value={Number.isFinite(value) ? value : 0}
        disabled={propertyName === 'amount' && context?.amountSource === 'currentCost'}
        onChange={(event) => onChange(countsBrewedItems ? brewCount(event.target.value) : Number(event.target.value))}
      />
    )
  }

  const stringValue = propertyName === 'tier' && (value === 'Weak' || value === 'Strong')
    ? contentKind === 'encounters' ? (value === 'Weak' ? 'Early' : 'Late') : 'Normal' : typeof value === 'string' ? value : String(value ?? '')
  const options = optionsFor(propertyName, context, path, meta, references, contentKind)
  if (options) {
    return (
      <select id={fieldId(path, propertyName)} value={stringValue} onChange={(event) => onChange(event.target.value)}>
        {!options.some(option => String(option.value) === stringValue) && (
          <option value={stringValue}>{stringValue}(表示名未登録)</option>
        )}
        {options.map(option => <option value={option.value} key={String(option.value)}>{option.label}</option>)}
      </select>
    )
  }

  if (path==='$.id' || path==='$.code')
    return <input readOnly id={fieldId(path,propertyName)} value={stringValue}/>
  const referenceOptions = referencesFor(propertyName, references)
  const isLong = /(description|message|flavor|text)$/i.test(propertyName) || stringValue.length > 80
  if (isLong) {
    return <textarea id={fieldId(path, propertyName)} value={stringValue} rows={3} onChange={(event) => onChange(event.target.value)} />
  }
  return (
    <>
      <input
        id={fieldId(path, propertyName)}
        type="text"
        value={stringValue}
        list={referenceOptions ? `refs-${propertyName}` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {referenceOptions && (
        <datalist id={`refs-${propertyName}`}>
          {referenceOptions.map(option => (
            <option value={option.id} label={`${option.id}(${option.name})`} key={option.id} />
          ))}
        </datalist>
      )}
    </>
  )
}

type VersionArrayEditorProps = {
  value: unknown[]
  onChange: (value: unknown) => void
  meta: DevContentEnums
  references: ReferenceCatalog
  contentKind?: string
  path: string
  context?: Record<string, unknown>
  depth: number
}

function VersionArrayEditor({
  value,
  onChange,
  meta,
  references,
  contentKind,
  path,
  context,
  depth,
}: VersionArrayEditorProps) {
  const activeVersion = typeof context?.activeVersion === 'string' ? context.activeVersion : ''
  const documentKey = `${String(context?.id ?? '')}:${activeVersion}`
  const [expansion, setExpansion] = useState<{ key: string; versions: Set<string> }>(
    () => ({ key: documentKey, versions: new Set(activeVersion ? [activeVersion] : []) }),
  )
  const expanded = expansion.key === documentKey
    ? expansion.versions
    : new Set(activeVersion ? [activeVersion] : [])

  return (
    <div className="content-json-array content-json-versions" data-path={path}>
      {value.map((item, index) => {
        const version = isObject(item) && typeof item.version === 'string'
          ? item.version
          : `#${index + 1}`
        const label = isObject(item) && typeof item.label === 'string' ? item.label : ''
        const isActive = version === activeVersion
        const isExpanded = expanded.has(version)
        return (
          <section
            className={`content-json-version${isActive ? ' is-active' : ''}`}
            data-version={version}
            key={`${path}:${version}:${index}`}
          >
            <div className="content-json-version__header">
              <button
                type="button"
                className="content-json-version__toggle"
                aria-expanded={isExpanded}
                aria-label={`${version}${isActive ? '（使用中）' : ''}${label ? ` ${label}` : ''}`}
                onClick={() => setExpansion(previous => {
                  const base = previous.key === documentKey
                    ? previous.versions
                    : new Set(activeVersion ? [activeVersion] : [])
                  const next = new Set(base)
                  if (next.has(version)) next.delete(version)
                  else next.add(version)
                  return { key: documentKey, versions: next }
                })}
              >
                <span aria-hidden="true">{isExpanded ? '▼' : '▶'}</span>
                <strong>{version}</strong>
                {isActive && <em>使用中</em>}
                {label && <small>{label}</small>}
              </button>
              <div className="content-json-array__tools">
                <button type="button" disabled={index === 0} onClick={() => onChange(move(value, index, index - 1))}>↑</button>
                <button type="button" disabled={index === value.length - 1} onClick={() => onChange(move(value, index, index + 1))}>↓</button>
                <button type="button" disabled={isActive} className="is-danger" onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}>削除</button>
              </div>
            </div>
            {isExpanded && (
              <div className="content-json-version__body">
                <StructuredJsonEditor
                  value={item}
                  onChange={(next) => onChange(value.map((entry, itemIndex) => itemIndex === index ? next : entry))}
                  meta={meta}
                  references={references}
                  contentKind={contentKind}
                  path={`${path}[${index}]`}
                  propertyName="versions"
                  depth={depth + 1}
                />
              </div>
            )}
          </section>
        )
      })}
      {(contentKind === 'cards' || contentKind === 'relics') && <button type="button" onClick={() => onChange([...value, newVersionItem(contentKind, value, undefined)])}>空の版を追加</button>}
      <button
        type="button"
        className="content-json-add"
        onClick={() => onChange([...value, newVersionItem(contentKind, value, context)])}
      >
        ＋ バージョンを追加
      </button>
    </div>
  )
}

type EffectField =
  | 'scope' | 'side' | 'amount' | 'name' | 'unitId' | 'comboMin' | 'maxComboMin' | 'pile'
  | 'battleOnly' | 'cardRefId' | 'select' | 'amountSource' | 'trigger'
  | 'chancePercent' | 'costDuration' | 'cardCount' | 'statusChanges'
  | 'amountScalePercent' | 'cardTypeFilter' | 'effect'

type EffectSchema = {
  required: EffectField[]
  optional?: EffectField[]
}

const commonBattleOptions: EffectField[] = [
  'amountSource', 'amountScalePercent', 'comboMin', 'maxComboMin', 'trigger', 'chancePercent', 'battleOnly',
]

const effectSchemas: Record<string, EffectSchema> = {
  attack: { required: ['scope', 'side', 'amount'], optional: commonBattleOptions },
  block: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  buff: { required: ['scope', 'statusChanges'], optional: ['side', 'comboMin', 'maxComboMin', 'trigger', 'chancePercent', 'battleOnly'] },
  debuff: { required: ['scope', 'side', 'statusChanges'], optional: ['comboMin', 'maxComboMin', 'trigger', 'chancePercent', 'battleOnly'] },
  heal: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  draw: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  drawCards: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  discard: { required: ['scope', 'amount', 'select'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  gainEnergy: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  gainComboGauge: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  gainMaxEnergy: { required: ['scope', 'amount'], optional: ['side', ...commonBattleOptions] },
  exhaustCard: { required: ['scope', 'amount', 'pile', 'select'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  upgrade: { required: ['scope', 'amount', 'pile', 'select'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  summon: { required: ['scope', 'unitId', 'amount'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  selfDamage: { required: ['scope', 'amount'], optional: commonBattleOptions },
  addCard: { required: ['scope', 'cardRefId', 'amount', 'pile'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  recoverFromDiscard: { required: ['scope', 'amount', 'pile', 'select'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  recoverFromExhaust: { required: ['scope', 'amount', 'pile', 'select'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  modifyCardCost: {
    required: ['scope', 'amount', 'pile', 'select', 'cardCount', 'costDuration'],
    optional: ['side', 'amountSource', 'comboMin', 'maxComboMin', 'trigger', 'battleOnly'],
  },
  expandBackpackUp: { required: ['scope', 'amount', 'trigger'] },
  expandBackpackRight: { required: ['scope', 'amount', 'trigger'] },
  gainMaxHp: { required: ['scope', 'amount', 'trigger'] },
  gainGold: { required: ['scope', 'amount', 'trigger'] },
  healHp: { required: ['scope', 'amount', 'trigger'] },
  energyPerTurnBonus: { required: ['scope', 'amount', 'trigger'] },
  attackPowerBonus: { required: ['scope', 'amount', 'trigger'] },
  defensePowerBonus: { required: ['scope', 'amount', 'trigger'] },
  cardsDrawnPerTurnBonus: { required: ['scope', 'amount', 'trigger'] },
  goldRewardMultiplier: { required: ['scope', 'amount', 'trigger'] },
  shopPriceMultiplier: { required: ['scope', 'amount', 'trigger'] },
  rewardCardChoicesBonus: { required: ['scope', 'amount', 'trigger'] },
  rewardRerollAvailable: { required: ['scope', 'amount', 'trigger'] },
  unknownTileWeightDelta: { required: ['scope', 'name', 'amount', 'trigger'] },
  restHealBonus: { required: ['scope', 'amount', 'trigger'] },
  // 位相（静・動）・カードへの刻印・終撃のコンボ保存（2026-11-26〜29）。
  setPhase: { required: ['scope', 'name', 'amount'], optional: ['side', 'comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  invertPhase: { required: ['scope', 'amount'], optional: ['side', 'comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
  // 刻印: キーワード（name）か効果（effect）のどちらか。effect を足すと name は外れる（2026-11-30〜）。
  augmentCards: { required: ['scope', 'name', 'amount', 'pile', 'select'], optional: ['effect', 'cardCount', 'cardTypeFilter', 'comboMin', 'maxComboMin', 'trigger'] },
  // 残光で再実行するカードを、このコンボ中のカードから保存する。枚数（新しい方から。無ければ全部）と種類（無ければアタック）を選べる（2026-12-09〜）。
  saveComboAttacks: { required: ['scope', 'amount'], optional: ['cardCount', 'cardTypeFilter'] },
  // 現在コンボを 0 に戻す（カース「断絶」、2026-12-06〜）。
  resetCombo: { required: ['scope', 'amount'] },
  // 調合する（2026-12-27〜）: 指定した薬（cardRefId = 消耗品か専用薬の ID）を amount 個作って、バックパックへ入れる。できた品には「調合品」が付く。
  brewItem: { required: ['scope', 'amount', 'cardRefId'], optional: ['comboMin', 'maxComboMin', 'trigger', 'battleOnly'] },
}

const knownEffectFields = new Set<EffectField>([
  'scope', 'side', 'amount', 'name', 'unitId', 'comboMin', 'maxComboMin', 'pile', 'battleOnly',
  'cardRefId', 'select', 'amountSource', 'trigger', 'chancePercent',
  'costDuration', 'cardCount', 'statusChanges', 'amountScalePercent', 'cardTypeFilter', 'effect',
])

const passiveActions = new Set([
  'energyPerTurnBonus', 'cardsDrawnPerTurnBonus', 'attackPowerBonus', 'defensePowerBonus', 'goldRewardMultiplier',
  'shopPriceMultiplier', 'rewardCardChoicesBonus', 'rewardRerollAvailable',
  'unknownTileWeightDelta', 'restHealBonus',
])

const nonBattleActions = new Set(['expandBackpackRight', 'expandBackpackUp', 'gainMaxHp', 'gainGold', 'healHp'])
const runTriggers = ['OnPickup','OnMapTileResolved','OnEnterShop','OnEnterRestSite','OnRest','OnRewardGenerated','OnCardAddedToDeck']
const battleTriggers = ['OnBattleStart','OnTurnStart','OnTurnEnd','OnPlayCard','OnCardDiscarded','OnCardExhausted','OnEnemyDeath','OnHit']
function relicTriggers(action:string) {
  return passiveActions.has(action)?['Passive']:nonBattleActions.has(action)?runTriggers:battleTriggers
}

const selfOnlyActions = new Set([
  'exhaustCard', 'upgrade', 'summon', 'selfDamage', 'addCard', 'recoverFromDiscard', 'recoverFromExhaust',
  'augmentCards', 'saveComboAttacks', 'resetCombo', 'brewItem',
  ...nonBattleActions,
  ...passiveActions,
])

const participantResourceActions = new Set([
  'draw', 'drawCards', 'gainEnergy', 'gainComboGauge', 'gainMaxEnergy', 'modifyCardCost',
])

const pilesByAction: Record<string, readonly string[]> = {
  exhaustCard: ['hand', 'draw', 'discard'],
  recoverFromDiscard: ['hand', 'exhaust'],
  recoverFromExhaust: ['hand', 'draw', 'discard'],
  upgrade: ['hand', 'draw', 'discard', 'exhaust'],
  addCard: ['hand', 'draw', 'discard', 'exhaust'],
  modifyCardCost: ['hand', 'draw', 'discard', 'exhaust'],
  augmentCards: ['hand', 'draw', 'discard', 'exhaust', 'self'],
}

/**
 * 刻印（augmentCards）で刻めるキーワード。カードに付いているだけで働くものに限る。
 * 乗勢は効果ごとの条件、終撃・再演・伏策はカードの固有能力（abilities）なので、キーワードとしては刻めない。
 * 召喚・刻印・固着・登場時行動は説明文用の語なので刻んでも働かない。
 */
const ENGRAVABLE_KEYWORDS = new Set(['wild', 'superwild', 'wait', 'exhaust', 'bipolar', 'keigyo', 'invert'])

/**
 * 刻印の設定欄: 何を刻むか（キーワード / 効果）の切り替えと、刻む効果に付ける乗勢の条件。
 * 切り替えると、使わない方の項目は外す（エンジンはどちらか一方だけを受け付ける）。
 */
function AugmentPanel({ value, onChange }: { value: Record<string, unknown>; onChange: (next: Record<string, unknown>) => void }) {
  const byEffect = isObject(value.effect)
  const engraved = byEffect ? value.effect as Record<string, unknown> : null
  const momentum = typeof engraved?.maxComboMin === 'number' ? engraved.maxComboMin : null
  const switchTo = (mode: 'keyword' | 'effect') => {
    const next: Record<string, unknown> = { ...value }
    if (mode === 'keyword') {
      delete next.effect
      next.name = typeof value.name === 'string' && ENGRAVABLE_KEYWORDS.has(value.name) ? value.name : 'bipolar'
      next.amount = 1
    } else {
      delete next.name
      next.effect = { action: 'attack', scope: 'single', side: 'enemy', amount: 6 }
      next.amount = 1
    }
    onChange(next)
  }
  const setMomentum = (min: number | null) => {
    if (!engraved) return
    const effect: Record<string, unknown> = { ...engraved }
    if (min === null) delete effect.maxComboMin
    else effect.maxComboMin = min
    onChange({ ...value, effect })
  }
  return (
    <div className="content-json-augment" role="group" aria-label="刻印の設定">
      <div className="content-json-augment__modes">
        <span>刻むもの</span>
        <label><input type="radio" checked={!byEffect} onChange={() => switchTo('keyword')} /> キーワード（双究・喪失など）</label>
        <label><input type="radio" checked={byEffect} onChange={() => switchTo('effect')} /> 効果（アタック・ブロック・ドローなど）</label>
      </div>
      {byEffect && (
        <label className="content-json-augment__momentum">
          <input
            type="checkbox"
            checked={momentum !== null}
            onChange={event => setMomentum(event.target.checked ? 3 : null)}
          />
          乗勢（このターンの最大コンボが
          <input
            type="number"
            min={1}
            value={momentum ?? 3}
            disabled={momentum === null}
            aria-label="乗勢の数"
            onChange={event => setMomentum(Math.max(1, Number(event.target.value) || 1))}
          />
          以上の時だけ、刻んだ効果を発動）
        </label>
      )}
      <small>
        {byEffect
          ? '下の「刻む効果」で効果の種類・対象・数値を選びます。刻んだ効果は、そのカードの効果の後に実行して消えます。'
          : '刻んだキーワードは、そのカードを使うと消えます。乗勢・終撃・再演・伏策はカードの固有能力なので、刻印では付けられません（乗勢の効果を刻む時は「効果」を選び、乗勢にチェック）。'}
      </small>
    </div>
  )
}

// ---------------------------------------------------------------- 効果「調合する」（brewItem、2026-12-27〜）

/** 指定した薬を作る効果。数値（amount）= 個数、参照先（cardRefId）= 薬の ID（消耗品か専用薬）。対象はいつも自分（scope = self）。 */
const BREW_ITEM_ACTION = 'brewItem'
const BREW_GROUPS = [['potions', '消耗品（薬）'], ['medicines', '専用薬']] as const

/** 「調合する」効果の項目名（参照先の欄に薬の ID、数値の欄に個数が入る）。ほかの項目は、ふつうの名前のまま。 */
function brewItemFieldLabel(key: string): string | null {
  return key === 'cardRefId' ? '調合する品' : key === 'amount' ? '調合する個数' : null
}

/** 調合する個数。1 以上の整数にそろえる。 */
function brewCount(value: unknown): number {
  const count = Math.trunc(Number(value))
  return Number.isFinite(count) && count >= 1 ? count : 1
}

/**
 * 「調合する」効果で選べる品。管理画面が作った一覧（references.brewables）があればそれを使う。
 * 無い呼び出し元では、消耗品と専用薬の一覧から作る（強化後の品 = ID の末尾が + は、調合する品に選べない）。
 */
function brewablesOf(references: ReferenceCatalog): BrewableSummary[] {
  if (references.brewables) return references.brewables as BrewableSummary[]
  const grouped = (group: BrewableSummary['group']) => (item: DevContentSummary): BrewableSummary => ({ ...item, group })
  return [
    ...(references.potions ?? []).filter(item => !item.id.endsWith('+')).map(grouped('potions')),
    ...(references.medicines ?? []).map(grouped('medicines')),
  ]
}

/** 形状の読み方: 「横1×縦2（2マス）」。 */
function shapeSummary(shape: string): string {
  const rows = shape.split('/')
  const cells = shape.split('').filter(cell => cell === '#').length
  return `横${Math.max(...rows.map(row => row.length))}×縦${rows.length}（${cells}マス）`
}

/** 品を見分けるための短い情報（レアリティ・形）。 */
function brewableFacts(item: BrewableSummary, meta: DevContentEnums): string[] {
  const rarity = typeof item.rarity === 'number'
    ? meta.optionLabels[`rarities:${item.rarity}`] ?? `レアリティ${item.rarity}`
    : null
  return [rarity, item.shape ? shapeSummary(item.shape) : null].filter((fact): fact is string => !!fact)
}

/**
 * 調合する品の選択欄。名前・ID・効果の字で絞り込み、消耗品（薬）と専用薬に分けて並べる。選んだ品の種類・レアリティ・形・効果を下に出す。
 * 候補に無い ID（消した品・手で書いた ID）が入っている時は、その ID を選んだままにして知らせる（保存できるかはサーバーが検査する）。
 */
function BrewItemPicker({ id, value, items, meta, onChange }: {
  id: string
  value: string
  items: BrewableSummary[]
  meta: DevContentEnums
  onChange: (value: unknown) => void
}) {
  const [query, setQuery] = useState('')
  // 候補を渡さない呼び出し元では、ID をそのまま入力する（欄が空のまま選べなくならないように）。
  if (items.length === 0) {
    return (
      <input id={id} type="text" value={value} placeholder="薬の ID（例: regeneration_potion）"
        onChange={event => onChange(event.target.value)} />
    )
  }
  const needle = query.trim().toLowerCase()
  const current = items.find(item => item.id === value)
  // 選んでいる品は、絞り込みに合わなくても残す（選択が勝手に変わって見えないように）。
  const shown = items.filter(item => !needle || item.id === value
    || [item.name, item.id, item.effect ?? ''].some(text => text.toLowerCase().includes(needle)))
  const detail = current && [
    BREW_GROUPS.find(([group]) => group === current.group)?.[1],
    ...brewableFacts(current, meta),
    current.shape ? `形状 ${current.shape}` : null,
    current.effect ? `効果: ${current.effect}` : null,
  ].filter(Boolean).join(' ／ ')
  return (
    <div className="content-json-brew" role="group" aria-label="調合する品の選択">
      <input type="search" value={query} placeholder="名前・ID・効果で絞り込み" aria-label="調合する品を絞り込む"
        onChange={event => setQuery(event.target.value)} />
      <select id={id} value={value} onChange={event => onChange(event.target.value)}>
        {!current && <option value={value}>{value ? `${value}（候補にない ID）` : '（未選択）'}</option>}
        {BREW_GROUPS.map(([group, label]) => {
          const rows = shown.filter(item => item.group === group)
          return rows.length > 0 && (
            <optgroup key={group} label={`${label}・${rows.length}件`}>
              {rows.map(item => (
                <option key={item.id} value={item.id}>
                  {[`${item.name}（${item.id}）`, ...brewableFacts(item, meta)].join('・')}
                </option>
              ))}
            </optgroup>
          )
        })}
      </select>
      <small className="content-json-brew__detail" data-state={current ? 'ok' : 'missing'}>
        {detail || (value ? 'この ID は、薬（消耗品・専用薬）の候補にありません。選び直してください。' : '調合する品を選んでください。')}
      </small>
      <small>候補は、薬に分類される消耗品と専用薬です（強化後の品は選べません）。調合した品には「調合品」が付き、戦闘終了後に消滅します。</small>
    </div>
  )
}

/** 状態変化を name + amount で 1 つだけ持つバフ・デバフを、一覧（statusChanges）の形にする。それ以外はそのまま返す。 */
function groupSingleStatus(value: unknown): unknown {
  if (!isObject(value)) return value
  if (value.action !== 'buff' && value.action !== 'debuff') return value
  if (Array.isArray(value.statusChanges)) return value
  if (typeof value.name !== 'string' || typeof value.amount !== 'number' || value.amountSource != null) return value
  const { name, amount, ...rest } = value
  return { ...rest, statusChanges: [{ name, amount }] }
}

function isEffectObject(value: Record<string, unknown>): boolean {
  return typeof value.action === 'string'
}

function buildEffectForAction(
  current: Record<string, unknown>,
  action: string,
  meta: DevContentEnums,
  references: ReferenceCatalog,
  contentKind?: string,
): Record<string, unknown> {
  const schema = effectSchemas[action] ?? { required: ['scope', 'amount'], optional: commonBattleOptions }
  const required = contentKind === 'relics' && !schema.required.includes('trigger')
    ? [...schema.required, 'trigger' as EffectField]
    : schema.required
  const next: Record<string, unknown> = { action }

  for (const field of required) {
    next[field] = defaultEffectField(field, action, current, meta, references, contentKind)
  }
  for (const field of schema.optional ?? []) {
    if (Object.hasOwn(current, field)) next[field] = current[field]
  }
  for (const [key, fieldValue] of Object.entries(current)) {
    if (key === 'action' || knownEffectFields.has(key as EffectField)) continue
    next[key] = fieldValue
  }
  if (action !== 'modifyCardCost' && next.amountSource === 'currentCost') {
    delete next.amountSource
    if (next.amount === 0) next.amount = 1
  }
  if(contentKind==='relics'){
    const allowed=relicTriggers(action)
    next.trigger=allowed.includes(String(current.trigger))?current.trigger:allowed[0]
    if(allowed!==battleTriggers)delete next.condition
    delete next.battleOnly
  }
  if(contentKind==='potions'){
    if(participantResourceActions.has(action)||['buff','block','heal','stealBuff','setPhase','invertPhase'].includes(action))
      next.scope='single'
    if(action==='stealBuff')next.side='enemy'
    next.battleOnly=action!=='heal'||!!current.battleOnly
    delete next.trigger
  }
  if(action==='dispelBuff') Object.assign(next, {scope:'all',side:'enemy',amount:1})
  if((contentKind==='relics'||contentKind==='potions')&&next.select==='choose')next.select='random'

  return normalizeEffectSelection(normalizeEffectTrigger(normalizeEffectScope(next, meta)))
}

function defaultEffectField(
  field: EffectField,
  action: string,
  current: Record<string, unknown>,
  meta: DevContentEnums,
  references: ReferenceCatalog,
  contentKind?: string,
): unknown {
  switch (field) {
    case 'scope':
      if (action === 'attack' || action === 'debuff') return 'single'
      if (action === 'discard') return 'random'
      return 'self'
    case 'side': return action === 'attack' || action === 'debuff' ? 'enemy' : 'ally'
    case 'amount':
      if (action === 'gainGold' && current.action !== action) return 10
      if (action === 'modifyCardCost') return -1
      if (AMOUNTLESS_ACTIONS.has(action)) return 0
      // 調合する個数は 1 から。ほかの効果の数値（ブロック 8 など）を、個数として引き継がない。
      if (action === BREW_ITEM_ACTION) return current.action === action ? brewCount(current.amount) : 1
      return typeof current.amount === 'number' ? current.amount : 1
    case 'name':
      if (action === 'unknownTileWeightDelta') return 'enemy'
      if (action === 'setPhase') return 'calm'
      if (action === 'augmentCards') return 'bipolar'
      return firstStatusId(meta, action === 'debuff' ? 'Debuff' : 'Buff')
    case 'statusChanges': return [{
      name: firstStatusId(meta, action === 'debuff' ? 'Debuff' : 'Buff'),
      amount: 1,
    }]
    case 'unitId': return references.units?.[0]?.id ?? ''
    case 'cardRefId':
      // 調合する品は、カードではなく薬（消耗品か専用薬）から選ぶ。
      if (action === BREW_ITEM_ACTION) return brewablesOf(references)[0]?.id ?? ''
      return references.cards?.[0]?.id ?? ''
    case 'pile':
      if (action === 'recoverFromDiscard') return 'hand'
      return 'hand'
    case 'select': return action === 'discard' ? 'random' : 'choose'
    case 'cardCount': return 1
    case 'costDuration': return 'untilPlayed'
    case 'trigger':
      if (passiveActions.has(action)) return 'Passive'
      if (nonBattleActions.has(action)) return 'OnPickup'
      if (contentKind === 'relics') return 'OnBattleStart'
      return typeof current.trigger === 'string' ? current.trigger : null
    case 'amountSource': return null
    case 'comboMin': return 1
    case 'maxComboMin': return 1
    case 'chancePercent': return 100
    case 'battleOnly': return false
    case 'amountScalePercent': return 150
    case 'cardTypeFilter': return 'Attack'
    case 'effect': return { action: 'draw', scope: 'self', amount: 1 }
  }
}

function firstStatusId(meta: DevContentEnums, kind: 'Buff' | 'Debuff'): string {
  return meta.statuses.find(status => status.kind.toLowerCase() === kind.toLowerCase())?.id ?? ''
}

function normalizeEffectScope(
  effect: Record<string, unknown>,
  meta: DevContentEnums,
): Record<string, unknown> {
  const action = typeof effect.action === 'string' ? effect.action : ''
  const next = { ...effect }
  if (action === 'attack' && next.scope === 'self') next.scope = 'single'
  if (action === 'discard' && next.scope !== 'random' && next.scope !== 'all') next.scope = 'random'
  if (next.scope === 'self' || action === 'discard') {
    delete next.side
  } else if (action === 'attack') {
    next.side = 'enemy'
  } else if (action === 'heal' || participantResourceActions.has(action)) {
    next.side = 'ally'
  } else if (typeof next.side !== 'string') {
    next.side = action === 'debuff' ? 'enemy' : 'ally'
  }
  if ((action === 'buff' || action === 'debuff') && !Array.isArray(next.statusChanges)) {
    next.statusChanges = [{
      name: typeof next.name === 'string'
        ? next.name
        : firstStatusId(meta, action === 'debuff' ? 'Debuff' : 'Buff'),
      amount: typeof next.amount === 'number' ? next.amount : 1,
    }]
    delete next.name
    delete next.amount
    delete next.amountSource
  }
  return next
}

function normalizeEffectTrigger(effect: Record<string, unknown>): Record<string, unknown> {
  const next = { ...effect }
  if (next.trigger === 'OnHit') {
    if (typeof next.chancePercent !== 'number') next.chancePercent = 100
  } else {
    delete next.chancePercent
  }
  return next
}

function normalizeEffectSelection(effect: Record<string, unknown>): Record<string, unknown> {
  const next = { ...effect }
  if (next.action === 'modifyCardCost') {
    const isTriggered = typeof next.trigger === 'string' && next.trigger.length > 0
    if ((next.scope !== 'self' || isTriggered) && next.select === 'choose') next.select = 'all'
    if (next.select === 'all') delete next.cardCount
    else if (typeof next.cardCount !== 'number') next.cardCount = 1
  }
  return next
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCardSpec(value: Record<string, unknown>, path: string): value is Record<string, unknown> & { effects: unknown[] } {
  if (!Array.isArray(value.effects)) return false
  return path === '$' || /\.versions\[\d+\]\.spec$/.test(path)
}

function move<T>(values: T[], from: number, to: number): T[] {
  const result = [...values]
  const [item] = result.splice(from, 1)
  result.splice(to, 0, item)
  return result
}

/**
 * ドロー効果のあるアタック・スキルは 1 ターン 1 回が必須（CardContentPolicyValidator）。
 * 効果をドローにした時点で、未設定の使用回数を 1 にしておく（保存時に検証エラーにならないように）。
 */
function ensureDrawUsesPerTurn(spec: Record<string, unknown>): Record<string, unknown> {
  if (spec.cardType !== 'Attack' && spec.cardType !== 'Skill') return spec
  const isDraw = (effect: unknown) => isObject(effect) && (effect.action === 'draw' || effect.action === 'drawCards')
  // ドローを刻印するカードも 1 ターン 1 回（刻印されたカードの側は制限しない）。
  const hasDraw = (effects: unknown) => Array.isArray(effects)
    && effects.some(effect => isDraw(effect) || (isObject(effect) && isDraw(effect.effect)))
  const next = { ...spec }
  if (hasDraw(spec.effects) && next.usesPerTurn !== 1) next.usesPerTurn = 1
  const upgradedDraws = Array.isArray(spec.upgradedEffects) ? hasDraw(spec.upgradedEffects) : hasDraw(spec.effects)
  if (upgradedDraws && next.upgradedUsesPerTurn !== 1) next.upgradedUsesPerTurn = 1
  return next
}

function newArrayItem(
  propertyName: string,
  path: string,
  meta: DevContentEnums,
  references: ReferenceCatalog,
  context?: Record<string, unknown>,
  contentKind?: string,
): unknown {
  if(propertyName==='effects' || propertyName==='upgradedEffects'){
    if(contentKind==='relics')return {action:'block',scope:'self',amount:1,trigger:'OnBattleStart'}
    if(contentKind==='potions')return {action:'block',scope:'single',side:'ally',amount:1,battleOnly:true}
  }
  switch (propertyName) {
    case 'effects':
      if(contentKind==='relics')return {action:'block',scope:'self',amount:1,trigger:'OnBattleStart'}
      if(contentKind==='potions'||contentKind==='medicines')return {action:'block',scope:'single',side:'ally',amount:1,battleOnly:true}
      return path.includes('.choices[')
      ? { type: 'heal', amount: 1 }
      : { action: 'block', scope: 'self', amount: 1 }
    // 強化後の効果も通常の効果と同じ形で足す（以前は空文字が入り、中身のない項目になっていた）。
    case 'upgradedEffects': return contentKind==='potions'?{action:'block',scope:'single',side:'ally',amount:2,battleOnly:true}:{ action: 'block', scope: 'self', amount: 1 }
    case 'abilities': case 'upgradedAbilities': return { type: 'finisher' }
    case 'moves': return { id: 'new_move', kind: 'Attack', nextMoveId: 'new_move', effects: [] }
    case 'choices': return { label: '新しい選択肢', effects: [], resultMessage: '' }
    case 'outcomes': return { weight: 1, effects: [], resultMessage: '' }
    case 'conditions': return { type: 'minGold', amount: 500 }
    case 'characterIds': return references.characters?.[0]?.id ?? 'default'
    case 'relicIds': return references.relics?.[0]?.id ?? ''
    case 'enemyIds': return references.enemies?.[0]?.id ?? ''
    case 'deck': return contentKind === 'units' || contentKind === 'enemies'
      ? { cardId: references.cards?.[0]?.id ?? '', count: 1, upgraded: false, priority: 0 }
      : references.cards?.[0]?.id ?? ''
    case 'openingActions': return references.cards?.[0]?.id ?? ''
    case 'clauses': return { trigger: meta.characterTraitTriggers[0] ?? 'OnTurnStart', effects: [] }
    // 特性の常時の効果（条件を満たしている間ずっと効く）。
    case 'passives': return { action: meta.traitPassiveActions?.[0] ?? 'modifyCardCost', scope: 'self', amount: -1 }
    case 'none': case 'calm': case 'motion': return { action: 'block', scope: 'self', amount: 1 }
    case 'poolKinds': return meta.cardPoolKinds[0] ?? 'Reward'
    case 'eligibleCharacterIds': return references.characters?.[0]?.id ?? ''
    case 'ownedRelicIds': return references.relics?.[0]?.id ?? ''
    case 'potions': return references.potions?.[0]?.id ?? ''
    case 'fixedRows': return { row: 1, kind: 'Rest' }
    case 'rowKindExclusions': return { row: 1, excludedKind: 'Rest' }
    case 'forbiddenConsecutive': return { first: 'Rest', second: 'Rest' }
    case 'tiers': return 1
    case 'keywords': case 'upgradedKeywords': return meta.keywords[0]?.id ?? ''
    case 'cardTypes': return meta.cardTypes.find(type => type === 'Skill' || type === 'Attack') ?? 'Skill'
    case 'requiredKeywords': return meta.keywords[0]?.id ?? ''
    case 'statusChanges': return {
      name: firstStatusId(meta, context?.action === 'debuff' ? 'Debuff' : 'Buff'),
      amount: 1,
    }
    default: return ''
  }
}

function newVersionItem(
  contentKind: string | undefined,
  versions: unknown[],
  document: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const version = nextVersionId(versions)
  const activeVersion = typeof document?.activeVersion === 'string' ? document.activeVersion : ''
  const active = versions.find(entry => isObject(entry) && entry.version === activeVersion)
  const activeSpec = isObject(active) && isObject(active.spec) ? active.spec : null
  return {
    version,
    spec: activeSpec ? structuredClone(activeSpec) : defaultVersionSpec(contentKind),
  }
}

function nextVersionId(versions: unknown[]): string {
  const largest = versions.reduce<number>((max, entry) => {
    if (!isObject(entry) || typeof entry.version !== 'string') return max
    const match = /^v(\d+)$/.exec(entry.version)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `v${largest + 1}`
}

function defaultVersionSpec(contentKind: string | undefined): Record<string, unknown> {
  if (contentKind === 'cards') {
    return {
      rarity: 1,
      cardType: 'Skill',
      cost: 1,
      effects: [],
      upgradedEffects: [],
      keywords: [],
      upgradedKeywords: [],
    }
  }
  if (contentKind === 'relics') {
    return {
      rarity: 1,
      description: '',
      effects: [],
      implemented: true,
    }
  }
  return { effects: [] }
}

type KnownProperty = { key: string; value: unknown }

function knownPropertiesFor(
  contentKind: string | undefined,
  value: Record<string, unknown>,
  path: string,
  meta: DevContentEnums,
  references: ReferenceCatalog,
): KnownProperty[] {
  const candidates: KnownProperty[] = []
  const add = (key: string, propertyValue: unknown) => candidates.push({ key, value: propertyValue })

  if (contentKind === 'cards' && isCardSpec(value, path)) {
    // コストの無いカード（使用できないカースなど）にも、後からコストを付けて使用可能にできる。
    if (!('cost' in value)) add('cost', 1)
    if (typeof value.cost === 'number') add('upgradedCost', value.cost)
    add('description', '')
    add('upgradedDescription', '')
    add('comboGaugeCost', 0)
    add('usesPerTurn', 1)
    add('upgradedUsesPerTurn', 1)
    add('abilities', [])
    add('upgradedAbilities', [])
  }

  if (contentKind === 'cards' && /\.(?:upgradedA|a)bilities\[\d+\]$/.test(path)) {
    if (value.type === 'reprise') add('filter', {})
    if (value.type === 'contingency') add('trigger', { timing: 'TurnStart' })
  }
  if (contentKind === 'cards' && /\.(?:upgradedA|a)bilities\[\d+\]\.filter$/.test(path)) {
    add('cardTypes', [])
    add('minOriginalCost', 0)
    add('maxOriginalCost', 3)
    add('minPaidCost', 0)
    add('maxPaidCost', 3)
    add('requiredKeywords', [])
  }
  if (contentKind === 'cards' && /\.(?:upgradedA|a)bilities\[\d+\]\.trigger$/.test(path)
    && value.timing === 'ComboReached') add('comboThreshold', 1)

  if (typeof value.action === 'string' && isTraitPassivePath(path)) {
    // 常時の効果に足せるのは、カードの種類の絞り込みと条件だけ。
    add('cardTypeFilter', 'Attack')
    add('condition', buildEffectConditionForType({}, 'comboAtMost', meta))
  } else if (typeof value.action === 'string') {
    const schema = effectSchemas[value.action]
      ?? { required: ['scope', 'amount'] as EffectField[], optional: commonBattleOptions }
    for (const field of [...schema.required, ...(schema.optional ?? [])]) {
      if (field === 'side' && value.scope === 'self') continue
      // レリックの発動タイミングは下で効果種別に合わせて一度だけ追加する。
      if (field === 'trigger' && (contentKind === 'potions' || contentKind === 'relics' || path.endsWith('.effect'))) continue
      if (field === 'battleOnly' && contentKind==='relics') continue
      if (field === 'chancePercent' && value.trigger !== 'OnHit') continue
      if (field === 'cardCount' && value.select === 'all') continue
      add(field, defaultEffectField(field, value.action, value, meta, references, contentKind))
    }
    if (contentKind==='relics' && !path.endsWith('.effect'))
      add('trigger', relicTriggers(value.action)[0])
    // 効果の条件（満たした時だけ実行する）。
    if (supportsEffectCondition(contentKind) && isEffectEntryPath(path) &&
      (contentKind!=='relics' || path.endsWith('.effect') || (relicTriggers(value.action)===battleTriggers && value.trigger!=='OnHit')))
      add('condition', buildEffectConditionForType({}, 'targetHasStatus', meta))
  }

  if (contentKind === 'potions' && path === '$') {
    add('usesPerTurn', 1)
    add('upgradedEffects', [])
    add('effects', [])
    add('shape', '#')
    add('isPotion', true)
  }

  if ((contentKind === 'characters' || contentKind === 'units') && /\.skills\[\d+\]$/.test(path)) {
    add('name', '')
    add('energyCost', 0)
    add('comboGaugeCost', 0)
    add('effects', [])
    add('oncePerTurn', false)
    add('usesPerTurn', 1)
    // 説明は効果から自動で作るので、手書きの項目は出さない（2026-12-09〜）。
    add('requiresCardsInHand', false)
    add('requiresPhase', false)
    add('phaseEffects', { calm: [], motion: [] })
    add('keywords', [])
  }
  if ((contentKind === 'characters' || contentKind === 'units') && /\.skills\[\d+\]\.phaseEffects$/.test(path)) {
    add('none', [])
    add('calm', [])
    add('motion', [])
  }
  if (contentKind === 'characters' && /\.trait\.clauses\[\d+\]$/.test(path)) {
    if (value.trigger === 'OnComboReached') add('threshold', 1)
    add('usesPerTurn', 0)
    add('trigger', 'OnTurnStart')
    add('effects', [])
  }
  if (contentKind === 'enemies' && /^\$\.moves\[\d+\]$/.test(path)) {
    add('kind', 'Attack')
    add('nextMoveId', value.id)
    add('effects', [])
  }

  if (path === '$' && (contentKind === 'characters' || contentKind === 'enemies' || contentKind === 'units')) add('name','')
  if (contentKind === 'characters' && path === '$') {
    add('hidden', false)
    add('preparing', false)
    add('description', '')
    add('cardCodeNumber', 1)
    add('maxHp', 80)
    add('deck', [])
    add('startingGold', 1000)
    // 旧ポーション枠数は読み込み互換用。新規キャラには既定値を保持。
    add('characterClass', meta.characterClasses[0] ?? 'Striker')
    add('releaseWave', 1)
    add('heightTier', 5)
    add('energyPerTurn', 3)
    add('drawPerTurn', 5)
    add('trait', {
      id: 'new_trait',
      name: '新しい特性',
      trigger: 'OnTurnStart',
      usesPerTurn: 1,
      effects: [],
    })
    add('skills', [])
    add('attack', 6)
    add('defense', 5)
    add('openingActions', [])
  }
  if (contentKind === 'characters' && path === '$.trait') {
    add('id', 'new_trait')
    add('name', '新しい特性')
    add('trigger', meta.characterTraitTriggers[0] ?? 'OnTurnStart')
    if (value.trigger === 'OnComboReached') add('threshold', 1)
    add('usesPerTurn', 1)
    add('effects', [])
    add('clauses', [])
    // 常時の効果（条件を満たしている間ずっと効く。例: 現在コンボが 0 なら、手札のカードのコスト −1）。
    add('passives', [])
  }
  if ((contentKind === 'units' || contentKind === 'enemies') && /\.deck\[\d+\]$/.test(path)) {
    add('count', 1)
    add('upgraded', false)
    add('priority', 0)
    add('cardId', references.cards?.[0]?.id ?? '')
  }
  if (contentKind === 'encounters' && path === '$') {
    add('name', '')
    add('act', 1)
    add('tier', 'Early')
    add('enemyIds', [])
    add('eventOnly', false)
    add('firstActPool', 'wa-forest-shrine')
  }
  if (contentKind === 'enemies' && path === '$') {
    add('hp', 30)
    add('imageId', value.id)
    add('summonDropPercent', 0)
    add('initialEnergy', 0)
    add('handLimit', 5)
    if (value.moves) add('initialMoveId', 'new_move')
    else add('aiProfileId', 'low_cost_combo')
    add('heightTier', 5)
    add('attack', 5)
    add('defense', 5)
    add('act', 1)
    add('tier', 'Normal')
    add('description', '')
    add('energyPerTurn', 1)
    add('drawPerTurn', 1)
    if (!value.moves) add('deck', [])
    add('openingActions', [])
  }
  if (contentKind === 'units' && path === '$') {
    add('hp', 30)
    add('imageId', value.id)
    add('attack', 5)
    add('defense', 4)
    add('openingActions', [])
    add('heightTier', 5)
    add('initialEnergy', 1)
    add('energyPerTurn', 1)
    add('drawPerTurn', 3)
    add('handLimit', 5)
    add('aiProfileId', 'low_cost_combo')
    add('traitDescription', '')
    add('deck', [])
    add('skills', [])
    add('ownedRelicIds', [])
    add('potions', [])
  }
  if (contentKind === 'relics' && (/\.spec$/.test(path) || path === '$')) {
    if (/\.spec$/.test(path)) {
      add('usesPerTurn', 1)
      add('effects', [])
    }
    add('description', '')
    add('implemented', true)
  }
  if (contentKind === 'events' && /\.choices\[\d+\]$/.test(path)) {
    add('condition', { type: 'minGold', amount: 10 })
    add('hideWhenUnmet', true)
    add('resultMessage', '')
  }
  if (contentKind === 'events' && path === '$') {
    add('condition', { type: 'minGold', amount: 10 })
    add('firstActPool', 'wa-forest-shrine')
    add('backgroundId', references.events?.[0]?.id ?? '')
  }
  if (contentKind === 'events' && isEventConditionPath(path))
    for (const field of optionalEventFields(EVENT_CONDITION_SCHEMAS, value, references)) add(field.key, field.value)
  if (contentKind === 'events' && /\.effects\[\d+\]$/.test(path))
    for (const field of optionalEventFields(EVENT_EFFECT_SCHEMAS, value, references)) add(field.key, field.value)
  if (contentKind === 'events' && /\.filter$/.test(path))
    for (const [key, field] of Object.entries(EVENT_CARD_FILTER_FIELDS)) add(key, field)
  if (contentKind === 'events' && /\.(?:self|enemy)Statuses$/.test(path)) {
    const kind = path.endsWith('.selfStatuses') ? 'buff' : 'debuff'
    for (const status of meta.statuses.filter(candidate => candidate.kind.toLowerCase() === kind)) add(status.id, 1)
  }
  if (contentKind === 'events' && /\.outcomes\[\d+\]$/.test(path)) add('resultMessage', '')

  if ((contentKind === 'cards' || contentKind === 'relics') && path === '$') add('displayName', null)
  if (contentKind === 'cards' && path === '$') {
    add('poolKinds', ['Reward'])
    add('poolClass', 'Striker')
    add('eligibleCharacterIds', [])
  }
  if ((contentKind === 'cards' || contentKind === 'relics') && /\.versions\[\d+\]$/.test(path)) {
    add('createdAt', null)
    add('label', 'edited')
  }

  return candidates.filter(property => !Object.hasOwn(value, property.key))
}

function optionsFor(
  propertyName: string,
  context: Record<string, unknown> | undefined,
  path: string,
  meta: DevContentEnums,
  references: ReferenceCatalog,
  contentKind?: string,
): Array<{ value: string | number; label: string }> | null {
  const choices = (category: string, values: Array<string | number>) =>
    values.map(value => ({ value, label: optionLabel(meta, category, value) }))
  switch (propertyName) {
    case 'id': return contentKind==='characters' && /^\$\.skills\[\d+\]\.id$/.test(path)
      ? [{value:'tactical',label:'戦技'}, {value:'ultimate',label:'奥義'}] : null
    case 'action': return isTraitPassivePath(path.replace(/\.action$/, ''))
      ? choices('traitPassiveActions', meta.traitPassiveActions ?? ['modifyCardCost'])
      : choices('actions', meta.actions.filter(action=>{
          if (contentKind!=='potions' && contentKind!=='relics')return true
          // HP を減らした量が渡されるのはキャラの「アタックでHPを減らした時」だけ。
          if (action==='healAttackDamagePercent')return false
          return contentKind==='relics' && !path.endsWith('.effect.action') || relicTriggers(action)===battleTriggers
        }))
    case 'scope': {
      // 常時の効果は持ち主自身に掛かる。
      if (isTraitPassivePath(path.replace(/\.scope$/, ''))) return choices('scopes', ['self'])
      const action = typeof context?.action === 'string' ? context.action : ''
      if (action === 'attack') return choices('scopes', meta.scopes.filter(scope => scope !== 'self'))
      if (action === 'discard') return choices('scopes', meta.scopes.filter(scope => scope === 'random' || scope === 'all'))
      if (selfOnlyActions.has(action)) return choices('scopes', ['self'])
      return choices('scopes', meta.scopes)
    }
    case 'side': {
      const action = typeof context?.action === 'string' ? context.action : ''
      if (action === 'attack') return choices('sides', ['enemy'])
      if (action === 'heal' || participantResourceActions.has(action)) return choices('sides', ['ally'])
      return choices('sides', meta.sides)
    }
    case 'select': {
      const isRestrictedCardCostChoice = context?.action === 'modifyCardCost'
        && (context.scope !== 'self'
          || (typeof context.trigger === 'string' && context.trigger.length > 0))
      return choices('selects', meta.selects.filter(select =>
        select !== 'choose' || !isRestrictedCardCostChoice && contentKind!=='potions' && contentKind!=='relics',
      ))
    }
    case 'pile': {
      const action = typeof context?.action === 'string' ? context.action : ''
      const allowed = pilesByAction[action]
      return choices('piles', allowed
        ? meta.piles.filter(pile => allowed.includes(pile))
        : meta.piles)
    }
    case 'trigger':
      if (contentKind==='relics')return choices('triggers',relicTriggers(String(context?.action)))
      if (path === '$.trait.trigger' || /\.trait\.clauses\[\d+\]\.trigger$/.test(path))
        return choices('characterTraitTriggers', meta.characterTraitTriggers)
      return choices('triggers', meta.triggers)
    case 'amountSource': {
      const action = typeof context?.action === 'string' ? context.action : ''
      return choices('amountSources', meta.amountSources.filter(source =>
        source !== 'currentCost' || action === 'modifyCardCost',
      ))
    }
    case 'cardType': {
      const hasTypedAbilities = (Array.isArray(context?.abilities) && context.abilities.length > 0)
        || (Array.isArray(context?.upgradedAbilities) && context.upgradedAbilities.length > 0)
      return choices('cardTypes', hasTypedAbilities
        ? meta.cardTypes.filter(cardType => cardType === 'Attack' || cardType === 'Skill')
        : meta.cardTypes)
    }
    case 'characterClass': return choices('characterClasses', meta.characterClasses)
    case 'poolClass': return choices('cardPoolClasses', meta.cardPoolClasses)
    case 'poolKinds': return choices('cardPoolKinds', meta.cardPoolKinds)
    case 'rarity': return typeof context?.rarity === 'number'
      ? choices('rarities', meta.rarities)
      : choices('eventRarities', meta.eventRarities)
    case 'act': case 'tiers': return choices('acts', [1, 2, 3])
    case 'tier': return contentKind === 'encounters' ? [
      { value: 'Early', label: '序盤グループ' }, { value: 'Late', label: '後半グループ' },
      { value: 'Elite', label: '強敵' }, { value: 'Boss', label: 'ボス' },
    ] : choices('tiers', meta.tiers)
    case 'firstActPool': return [
      { value: 'wa-forest-shrine', label: '森の祠' },
      { value: 'legacy', label: '従来' },
      ...(contentKind === 'events' ? [{ value: 'common', label: '共通' }] : []),
    ]
    case 'costDuration': return choices('costDurations', ['untilPlayed', 'untilTurnEnd'])
    case 'aiProfileId': return [{
      value: 'low_cost_combo',
      label: 'low_cost_combo(低コスト・コンボ優先)',
    }]
    case 'activeVersion': {
      if (!Array.isArray(context?.versions)) return null
      return context.versions.flatMap(version => {
        if (!isObject(version) || typeof version.version !== 'string') return []
        const suffix = typeof version.label === 'string' && version.label.length > 0
          ? `(${version.label})`
          : ''
        return [{ value: version.version, label: `${version.version}${suffix}` }]
      })
    }
    case 'stat': return labeledChoices(meta, 'eventStats', EVENT_STATS)
    case 'pool': return labeledChoices(meta, 'eventCardPools', EVENT_CARD_POOLS)
    case 'mode': {
      const type = typeof context?.type === 'string' ? context.type : ''
      return labeledChoices(meta, 'eventPickModes', EVENT_MODES_BY_TYPE[type] ?? ['random', 'choose', 'specific', 'all'])
    }
    case 'keyword':
      return meta.keywords.map(keyword => ({ value: keyword.id, label: `${keyword.name}（${keyword.id}）` }))
    case 'encounterId': return referenceSelect(references.encounters)
    case 'potionId': return referenceSelect(references.potions)
    case 'characterIds': return referenceSelect(references.characters)
    case 'kind': if (context?.type === 'setUnknownRooms')
      return choices('tileKinds', EVENT_ASSIGNABLE_ROOM_KINDS)
    return 'row' in (context ?? {})
      ? choices('tileKinds', meta.tileKinds)
      : choices('moveKinds', ['Attack', 'Defend', 'Buff', 'Debuff', 'Heal', 'Multi', 'Unknown'])
    case 'excludedKind': case 'first': case 'second': return choices('tileKinds', meta.tileKinds)
    case 'type':
      if (/\.(?:upgradedA|a)bilities\[\d+\]\.type$/.test(path)) {
        const siblings = Array.isArray(context?.__abilitySiblings)
          ? context.__abilitySiblings
          : []
        const currentIndex = typeof context?.__abilityIndex === 'number'
          ? context.__abilityIndex
          : -1
        return choices(
          'cardAbilities',
          availableCardAbilityTypes(meta.cardAbilities, siblings, currentIndex),
        )
      }
      if (supportsEffectCondition(contentKind) && EFFECT_CONDITION_TYPE_PATTERN.test(path))
        return choices('effectConditionTypes', meta.effectConditionTypes ?? [])
      return path.includes('.condition')
        ? choices('eventConditionTypes', meta.eventConditionTypes)
        : choices('eventEffectTypes', meta.eventEffectTypes)
    case 'timing': return choices('contingencyTriggers', meta.contingencyTriggerTimings)
    case 'cardTypes': case 'cardTypeFilter': return choices('cardTypes', meta.cardTypes)
    case 'openingActions': return referenceSelect(references.cards)
    case 'requiredKeywords':
      return meta.keywords.map(keyword => ({ value: keyword.id, label: `${keyword.name}（${keyword.id}）` }))
    case 'keywords': case 'upgradedKeywords':
      return meta.keywords.map(keyword => ({ value: keyword.id, label: `${keyword.name}（${keyword.id}）` }))
    case 'name':
      // 効果の条件（対象・自身が状態異常を持つなら）。バフ・デバフのどちらも選べる。
      if (typeof context?.type === 'string' && STATUS_EFFECT_CONDITIONS.has(context.type))
        return meta.statuses.map(status => ({ value: status.id, label: `${status.name}（${status.id}）` }))
      if (context?.action === 'setPhase') return [
        { value: 'calm', label: '静' }, { value: 'motion', label: '動' }, { value: 'none', label: '位相なし（解除）' },
      ]
      if (context?.action === 'augmentCards')
        return meta.keywords
          .filter(keyword => ENGRAVABLE_KEYWORDS.has(keyword.id))
          .map(keyword => ({ value: keyword.id, label: `${keyword.name}（${keyword.id}）` }))
      if (context?.action === 'unknownTileWeightDelta') {
        return meta.tileKinds
          .filter(kind => ['Enemy', 'Elite', 'Merchant', 'Rest', 'Treasure', 'Event'].includes(kind))
          .map(kind => ({ value: kind.toLowerCase(), label: optionLabel(meta, 'tileKinds', kind) }))
      }
      return context?.action === 'buff' || context?.action === 'debuff'
        ? meta.statuses
            .filter(status => status.kind.toLowerCase() === String(context.action).toLowerCase())
            .map(status => ({ value: status.id, label: `${status.name}（${status.id}）` }))
        : null
    case 'cardRefId':
      // 「調合する」効果は専用の選択欄（BrewItemPicker）で選ぶ。ここへ来た時も、カードではなく薬を並べる。
      if (context?.action === BREW_ITEM_ACTION)
        return brewablesOf(references).map(item => ({ value: item.id, label: `${item.name}（${item.id}）` }))
      return referenceSelect(references.cards)
    case 'cardId': return referenceSelect(references.cards)
    case 'deck': return referenceSelect(references.cards)
    case 'eligibleCharacterIds': return referenceSelect(references.characters)
    case 'unitId': return referenceSelect([...(references.units??[]),...(references.enemies??[])])
    case 'enemyId': case 'enemyIds': return referenceSelect(references.enemies)
    case 'relicId': case 'relicIds': case 'ownedRelicIds': return referenceSelect(references.relics)
    case 'potions': return referenceSelect(references.potions)
    default: return null
  }
}

function availableCardAbilityTypes(
  allTypes: string[],
  abilities: unknown[],
  currentIndex = -1,
): string[] {
  const currentType = currentIndex >= 0 && isObject(abilities[currentIndex])
    && typeof abilities[currentIndex].type === 'string'
    ? abilities[currentIndex].type
    : null
  const configured = new Set(abilities.flatMap((ability, index) =>
    index !== currentIndex && isObject(ability) && typeof ability.type === 'string'
      ? [ability.type]
      : [],
  ))
  return allTypes.filter(type => {
    if (type === currentType) return true
    if (configured.has(type)) return false
    if (type === 'reprise' && configured.has('contingency')) return false
    if (type === 'contingency' && configured.has('reprise')) return false
    return true
  })
}

function referenceSelect(items?: DevContentSummary[]): Array<{ value: string; label: string }> | null {
  return items?.map(item => ({ value: item.id, label: `${item.name}（${item.id}）` })) ?? null
}

function buildEventEffectForType(
  current: Record<string, unknown>,
  type: string,
  references: ReferenceCatalog,
): Record<string, unknown> {
  return buildEventEntryForType(EVENT_EFFECT_SCHEMAS, current, type, references)
}

/** イベントの条件の位置（選択肢・イベント全体の条件と、組み合わせ条件の中身）。 */
function isEventConditionPath(path: string): boolean {
  return /(?:\.condition|\.conditions\[\d+\])$/.test(path)
}

/** カードの効果の条件（effects[n].condition。刻印する効果の中も含む）。 */
/** 効果 1 つの場所（effects の要素・刻む効果・戦技や奥義の位相ごとの効果の要素）。 */
const EFFECT_ENTRY_PATH = String.raw`(?:ffects\[\d+\](?:\.effect)?|\.phaseEffects\.(?:none|calm|motion)\[\d+\]|\.trait\.passives\[\d+\])`
const EFFECT_ENTRY_PATTERN = new RegExp(`${EFFECT_ENTRY_PATH}$`)
const EFFECT_CONDITION_PATTERN = new RegExp(String.raw`${EFFECT_ENTRY_PATH}\.condition$`)
const EFFECT_CONDITION_TYPE_PATTERN = new RegExp(String.raw`${EFFECT_ENTRY_PATH}\.condition\.type$`)

/** 発動時に戦闘条件を判定する文書。レリックは戦闘中の発動タイミングに限る。 */
function supportsEffectCondition(contentKind: string | undefined): boolean {
  return contentKind === 'cards' || contentKind === 'characters' || contentKind === 'units' || contentKind === 'enemies'
    || contentKind === 'relics' || contentKind === 'potions'
}

/** 特性の常時の効果 1 つの場所（trait.passives の要素）。 */
function isTraitPassivePath(path: string): boolean {
  return /\.trait\.passives\[\d+\]$/.test(path)
}

function isEffectEntryPath(path: string): boolean {
  return EFFECT_ENTRY_PATTERN.test(path)
}

function isCardEffectConditionPath(path: string): boolean {
  return EFFECT_CONDITION_PATTERN.test(path)
}

/** 状態異常の ID（name）で書く条件。ほかは数（value）で書く。 */
const STATUS_EFFECT_CONDITIONS = new Set(['targetHasStatus', 'selfHasStatus'])
const PERCENT_EFFECT_CONDITIONS = new Set(['targetHpAtMost', 'selfHpAtMost'])

/** 条件の種類を変えた時、その種類に要る項目（name か value）だけにする。 */
function buildEffectConditionForType(
  current: Record<string, unknown>,
  type: string,
  meta: DevContentEnums,
): Record<string, unknown> {
  if (STATUS_EFFECT_CONDITIONS.has(type)) {
    return {
      type,
      name: typeof current.name === 'string'
        ? current.name
        : firstStatusId(meta, type === 'targetHasStatus' ? 'Debuff' : 'Buff'),
    }
  }
  const fallback = PERCENT_EFFECT_CONDITIONS.has(type) ? 50 : (type === 'handAtMost' || type === 'comboAtMost') ? 0 : 2
  const wasPercent = typeof current.type === 'string' && PERCENT_EFFECT_CONDITIONS.has(current.type)
  return {
    type,
    value: typeof current.value === 'number' && wasPercent === PERCENT_EFFECT_CONDITIONS.has(type)
      ? current.value
      : fallback,
  }
}

/** 数値（amount）を使わない効果。読み込みのために amount: 0 を入れておく。 */
const AMOUNTLESS_ACTIONS = new Set(['setPhase', 'invertPhase', 'saveComboAttacks', 'resetCombo'])

/** キーワード欄で選ばれても、実際はカードの固有能力（abilities）として書くもの。 */
const ABILITY_KEYWORDS = new Set(['finisher', 'reprise', 'contingency'])

/**
 * キーワード欄に 終撃・再演・伏策 が入ったら、キーワードからは外し、同じ版（通常 / 強化後）の固有能力の欄に足す。
 * 固有能力の欄では、再演なら再演条件（カードの種類・元のコスト）、伏策なら伏策条件（発動のタイミング）を入力できる。
 * キーワードのままだと説明に名前が出るだけで、能力は働かない。
 */
function moveAbilityKeywords(
  spec: Record<string, unknown>,
  key: 'keywords' | 'upgradedKeywords',
  keywords: unknown[],
): Record<string, unknown> {
  const abilityTypes = keywords.filter((id): id is string => typeof id === 'string' && ABILITY_KEYWORDS.has(id))
  if (abilityTypes.length === 0) return { ...spec, [key]: keywords }
  const abilitiesKey = key === 'keywords' ? 'abilities' : 'upgradedAbilities'
  const current = Array.isArray(spec[abilitiesKey]) ? [...spec[abilitiesKey] as unknown[]] : []
  for (const type of abilityTypes) {
    if (current.some(ability => isObject(ability) && ability.type === type)) continue
    current.push(buildCardAbilityForType(type))
  }
  return {
    ...spec,
    [key]: keywords.filter(id => !(typeof id === 'string' && ABILITY_KEYWORDS.has(id))),
    [abilitiesKey]: current,
  }
}

function buildCardAbilityForType(type: string): Record<string, unknown> {
  if (type === 'reprise') return { type, filter: { cardTypes: ['Skill'], maxOriginalCost: 3 } }
  if (type === 'contingency') return { type, trigger: { timing: 'TurnStart' } }
  return { type: 'finisher' }
}

function optionLabel(meta: DevContentEnums, category: string, value: string | number): string {
  const id = String(value)
  const name = meta.optionLabels[`${category}:${id}`]
  return name ? `${name}（${id}）` : `${id}（表示名未登録）`
}

function referencesFor(propertyName: string, references: ReferenceCatalog): DevContentSummary[] | null {
  if (propertyName === 'cardRefId' || propertyName === 'cardId' || propertyName === 'deck' || propertyName === 'openingActions') return references.cards ?? null
  if (propertyName === 'unitId') return references.units ?? null
  if (propertyName === 'enemyId' || propertyName === 'enemyIds') return references.enemies ?? null
  if (propertyName === 'relicId' || propertyName === 'relicIds' || propertyName === 'ownedRelicIds') return references.relics ?? null
  if (propertyName === 'potions') return references.potions ?? null
  if (propertyName === 'backgroundId') return references.events ?? null
  return null
}

function fieldId(path: string, key: string): string {
  return `json-${path}-${key}`.replace(/[^a-zA-Z0-9_-]/g, '-')
}

const LABELS: Record<string, string> = {
  id: 'ID', code: '管理番号', name: '名前', displayName: '表示名', description: '説明', flavor: 'フレーバー',
  rarity: 'レアリティ', cardType: 'カード種別', cost: 'コスト', effects: '効果', upgradedEffects: '強化後の効果',
  upgradedCost: '強化後コスト', upgradedDescription: '強化後説明', versions: 'バージョン', activeVersion: '使用中バージョン',
  hidden:'教材専用（非表示）', preparing:'準備中', cardCodeNumber:'クラス内の管理番号', eventOnly:'イベント限定', firstActPool:'第1層での出現先',
  summonDropPercent:'サモンのドロップ率（%）',
  hp: 'HP', maxHp: '最大HP', act: '層', tier: '区分', moves: '行動', initialMoveId: '最初の行動',
  deck: '初期デッキ', cardId: 'カードID', count: '枚数', upgraded: '強化済み', priority: 'CPU優先度',
  characterClass: 'キャラクタークラス', poolKinds: '用途（入手プール）', poolClass: '所属（枠の種類）',
  eligibleCharacterIds: '取得可能キャラクター',
  trait: '特性', threshold: '発動しきい値', passives: '常時の効果（条件を満たす間ずっと効く）',
  skills: '固有スキル', choices: '選択肢', pools: 'プール', relicIds: 'レリックID', ownedRelicIds: '所持レリック', potions: '所持消耗品', enemyIds: '敵ID',
  action: '効果種別', scope: '範囲', side: '対象側', amount: '数値', trigger: '発動タイミング', usesPerTurn: '本体の1ターン使用回数', upgradedUsesPerTurn: '強化版本体の1ターン使用回数',
  amountSource: '参照する変数', type: 'イベント処理', cardRefId: '参照カード', unitId: '召喚キャラクター',
  select: '選択方法', pile: '対象領域', cardCount: '対象カード枚数', costDuration: 'コスト変更期限',
  statusChanges: '付与する状態変化',
  keywords: 'キーワード', upgradedKeywords: '強化後キーワード', nextMoveId: '次の行動',
  tiers: '対象の層', startMessage: '開始メッセージ', resultMessage: '結果メッセージ',
  comboMin: '必要コンボ数', battleOnly: '戦闘中のみ', chancePercent: '発動確率（%）',
  maxComboMin: '乗勢（最大コンボ最小値）', abilities: '型付きカード能力', upgradedAbilities: '強化後の型付きカード能力',
  filter: '再演条件', cardTypes: '対象カード種別', minOriginalCost: '元コスト下限', maxOriginalCost: '元コスト上限',
  minPaidCost: '支払コスト下限', maxPaidCost: '支払コスト上限', requiredKeywords: '必須キーワード',
  timing: '伏策発動タイミング', comboThreshold: '達成コンボ数',
  energyCost: 'エナジー消費', comboGaugeCost: 'ゲージ消費', oncePerTurn: '1ターン1回（旧互換）',
  requiresCardsInHand: '手札必須', heightTier: '表示サイズ段階', lifetimeTurns: '生存ターン数（旧互換・戦闘では未使用）',
  initialEnergy: '初期エナジー', energyPerTurn: 'ターン開始時エナジー回復量', drawPerTurn: 'ターン開始時ドロー枚数', handLimit: '手札上限',
  aiProfileId: 'CPU行動方針', traitDescription: '特性説明',
  implemented: '実装済み', condition: '選択条件', imageId: '画像ID', startingGold: '初期ゴールド',
  potionSlotCount: '旧ポーション枠数（未使用）', releaseWave: '実装の陣（表示順の指定がない場合）', createdAt: '作成日時', version: 'バージョンID', label: '管理ラベル',
  attack: '攻撃力', defense: '守備力', openingActions: '登場時行動', clauses: '追加の発動タイミング',
  // イベント
  percent: '割合（%）', stat: '能力値', mode: '選び方',
  pool: 'カードの種類（共通・自クラス）', keyword: 'キーワード', basic: '基本カード',
  reagentWeight:'試薬の抽選の重み（0で生成しない）', randomChance:'1効果を抽選する確率（%・−1ですべて発動）',
  shape: '形状（# は占有、. は空き、/ で改行）', isPotion: '薬（工房で強化・売却可能）',
  potionId: '消耗品', battles: '何回の戦闘まで', selfStatuses: '自分に付ける状態（戦闘開始時）',
  enemyStatuses: '敵に付ける状態（戦闘開始時）', enemyHpPercent: '敵のHP（%）', outcomes: '結果の候補',
  message: '本文', encounterId: '敵編成', conditions: '条件の一覧',
  characterIds: 'キャラクター', hideWhenUnmet: '条件を満たさない時は選択肢を隠す',
  relicId: 'レリック', draw: 'ドロー',
  requiresPhase: '位相が必要（位相なしでは使えない）', phaseEffects: '位相ごとの効果（使用時の位相で選ぶ）',
  none: '位相なしの時', calm: '静の時', motion: '動の時',
  amountScalePercent: '倍率（%、参照値に掛ける）', cardTypeFilter: '対象カード種別（絞り込み）',
  heal: '回復', block: 'ブロック', energy: 'エナジー', gold: 'ゴールド',
  backgroundId: '背景', text: '本文', title: 'タイトル', weight: '出現の重み',
  // バージョン・レリック
  spec: '内容', original: '元の値', target: '対象',
  // 報酬プール
  act1: '第1層', act2: '第2層', act3: '第3層', elite: '強敵', boss: 'ボス',
  nonBattle: '戦闘以外', event: 'イベント', treasure: '宝箱',
  potionBase: '消耗品が出る基本確率', rarityDist: 'レア度の出方', common: 'コモン', rare: 'レア', epic: 'エピック',
  potionDynamic: '消耗品の出やすさの変動', initialPercent: '初期値（%）', step: '1回ごとの増減',
  min: '最小', max: '最大', epicChance: 'エピックの確率', initialBonus: '初期ボーナス',
  perBattleIncrement: '戦闘ごとの増加',
  // 商店
  cards: 'カード', relics: 'レリック', Common: 'コモン', Rare: 'レア', Epic: 'エピック', Legendary: 'レジェンダリー',
  discardSlotPrice: 'カード削除の価格',
  // マップ生成
  rowCount: '階数', columnCount: '列数', rowNodeCountMin: '1階あたりの部屋数（最小）', rowNodeCountMax: '1階あたりの部屋数（最大）',
  edgeWeights: '次の階への道の本数の重み', weight1: '1本', weight2: '2本', weight3: '3本',
  tileDistribution: '部屋の種類の配分', baseWeights: '基本の重み', minPerMap: '1マップの最小数', maxPerMap: '1マップの最大数',
  fixedRows: '種類を固定する階', row: '階', kind: '種類', rowKindExclusions: '階ごとに出さない種類', excludedKind: '出さない種類',
  pathConstraints: '道ごとの制約', perPathCount: '1本の道あたりの数', minEliteRow: '強敵が出始める階',
  forbiddenConsecutive: '続けて出さない組み合わせ', first: '前の部屋', second: '次の部屋',
  maxRegenerationAttempts: '作り直しの最大回数', unknownResolutionWeights: '「？」の部屋の中身の重み',
  // 状態変化
  isPermanent: '永続', tickDirection: 'ターン経過での増減', note: 'メモ',
}

function fieldLabel(key: string): string {
  return LABELS[key] ?? key
}

function contextualFieldLabel(
  key: string,
  parent: Record<string, unknown>,
  meta?: DevContentEnums,
  contentKind?: string,
): string {
  // 参照用の一覧（状態変化・効果）は ID が見出しになるので、それぞれの日本語名を出す。
  if (contentKind === 'statusDefinitions' && meta) {
    const status = meta.statuses.find(candidate => candidate.id === key)
    if (status) return `${status.name}（${key}）`
  }
  if (contentKind === 'effectDefinitions' && meta) {
    const name = meta.optionLabels[`actions:${key}`]
    if (name) return `${name}（${key}）`
  }
  // マップの部屋の種類（重みの表など）。
  if (meta && meta.tileKinds.includes(key)) {
    const name = meta.optionLabels[`tileKinds:${key}`]
    if (name) return name
  }
  if (('elite' in parent || 'boss' in parent) && ['early', 'late', 'weak', 'strong'].includes(key))
    return key === 'early' || key === 'weak' ? '序盤グループ' : '後半グループ'
  if (key === 'name' && (parent.action === 'buff' || parent.action === 'debuff'))
    return 'ステータス'
  if (key === 'name' && parent.action === 'setPhase') return '位相'
  if (parent.action === BREW_ITEM_ACTION) {
    const label = brewItemFieldLabel(key)
    if (label) return label
  }
  // 効果の条件（満たした時だけ実行する）。
  if (supportsEffectCondition(contentKind)) {
    if (key === 'condition' && typeof parent.action === 'string') return '条件（満たした時だけ実行）'
    const conditionType = typeof parent.type === 'string' && !('action' in parent) ? parent.type : ''
    if (key === 'type' && (meta?.effectConditionTypes ?? []).includes(conditionType)) return '条件の種類'
    if (key === 'name' && STATUS_EFFECT_CONDITIONS.has(conditionType)) return '状態異常'
    if (key === 'value' && (meta?.effectConditionTypes ?? []).includes(conditionType))
      return PERCENT_EFFECT_CONDITIONS.has(conditionType) ? '%（最大HPに対して）'
        : conditionType.startsWith('cardsPlayed') ? '何枚目' : '枚数'
  }
  // カードの固有能力（終撃・再演・伏策）の種類。
  if (key === 'type' && contentKind === 'cards' && typeof parent.type === 'string' && ABILITY_KEYWORDS.has(parent.type)) return '固有能力'
  if (key === 'name' && parent.action === 'augmentCards') return '刻むキーワード'
  if (key==='usesPerTurn' && contentKind==='relics')return '戦闘効果ごとの1ターン発動回数（0で無制限）'
  if (key==='usesPerTurn' && contentKind==='potions')return '同じ品を1ターンに使える回数（0で無制限）'
  if (key === 'effect' && parent.action === 'augmentCards') return '刻む効果'
  if (key === 'amount' && parent.action === 'augmentCards') return '刻む数（同じ効果を何回分）'
  if (key === 'maxComboMin' && parent.action === 'augmentCards') return 'この刻印を行う条件: 乗勢（最大コンボ）'
  if (key === 'keyword' && parent.type === 'engraveCard') return '刻むキーワード'
  if (key === 'effect' && parent.type === 'engraveCard') return '刻む効果（キーワードの代わり）'
  // 敵の行動デッキは「初期デッキ」ではない。
  if (key === 'act' && contentKind==='encounters') return '抽選する層'
  if (key === 'tier' && contentKind==='encounters') return '抽選区分'
  if (key === 'id' && contentKind==='characters' && 'effects' in parent && !('trigger' in parent)) return '技の枠'
  if (key === 'deck' && (contentKind==='units' || typeof parent.tier === 'string')) return '行動デッキ'
  if (key === 'act' && typeof parent.tier === 'string') return '生息地（層）'
  if (key === 'tier') return contentKind==='enemies' ? '敵の分類' : 'ポジション'
  if (contentKind === 'events') {
    if (key === 'weight' && Array.isArray(parent.effects) && !('label' in parent)) return '重み（大きいほど出やすい）'
    if (key === 'count' && parent.type === 'gainRelic') return '選択肢の数（選ぶ時）'
    if (key === 'count' && typeof parent.type === 'string' && /Card$/.test(parent.type)) return '枚数'
    if (key === 'count' && (parent.type === 'gainPotion')) return '個数'
    if (key === 'amount' && parent.type === 'modifyStat') return '増減（マイナスで減る）'
    if (key === 'min' && parent.type === 'deckCount') return '最小枚数'
    if (key === 'max' && parent.type === 'deckCount') return '最大枚数'
    if (key === 'min' && parent.type === 'act') return '最初の層'
    if (key === 'max' && parent.type === 'act') return '最後の層'
    if (key === 'kind' && parent.type === 'setUnknownRooms') return '部屋の種類'
    if (key === 'filter') return '対象カードの絞り込み'
    if (key === 'label' && Array.isArray(parent.effects)) return '選択肢の文'
    if (key === 'relicIds' && parent.type === 'gainRelic') return '候補のレリック（空なら通常の入手候補）'
    if (key === 'message' && parent.type === 'continue') return '次の場面の本文'
    if (key === 'choices' && parent.type === 'continue') return '次の場面の選択肢'
    if (key === 'rarity' && typeof parent.rarity === 'number') return 'レア度'
    if (meta) {
      const status = meta.statuses.find(candidate => candidate.id === key)
      if (status && !('type' in parent)) return `${status.name}（${key}）`
    }
  }
  if (key === 'usesPerTurn' && (contentKind === 'characters' || contentKind === 'units') && !parent.trigger) return '1ターンの使用回数'
  if (key === 'name' && parent.action === 'unknownTileWeightDelta')
    return 'タイル種別'
  if (key === 'usesPerTurn' && typeof parent.trigger === 'string'
    && typeof parent.id === 'string' && Array.isArray(parent.effects))
    return '特性の1ターン発動回数（0は無制限）'
  return fieldLabel(key)
}
