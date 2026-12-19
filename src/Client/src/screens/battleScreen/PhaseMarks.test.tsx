import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { actorStatLines, PhaseAura, phaseRingStyle, sleepZzzStyle, slotTooltipContent } from './PhaseMarks'

describe('PhaseMarks', () => {
  it('shows a calm aura ring for 静 and a motion ring for 動', () => {
    const calm = render(<PhaseAura phase="calm" />)
    expect(calm.container.querySelector('.slot-phase-aura--calm')).toBeInTheDocument()
    const motion = render(<PhaseAura phase="motion" />)
    expect(motion.container.querySelector('.slot-phase-aura--motion')).toBeInTheDocument()
  })

  it('renders nothing without a phase', () => {
    const { container } = render(<PhaseAura />)
    expect(container.innerHTML).toBe('')
  })
})

describe('phaseRingStyle', () => {
  it('sits on the bottom edge of the dots and matches their width', () => {
    // キャンバス下端 198px、足元の下に 4 ドット（8px）の隙間 → ドットの下端は 190px。
    const style = phaseRingStyle({ bodyWidth: 90, footGap: 8 })
    expect(style.width).toBe('90px')
    const height = parseFloat(String(style.height))
    const top = parseFloat(String(style.top))
    expect(top + height).toBeLessThanOrEqual(194)
    expect(top + height).toBeGreaterThanOrEqual(190)
  })

  it('moves up with a floating actor', () => {
    const grounded = parseFloat(String(phaseRingStyle({ bodyWidth: 90, footGap: 8 }).top))
    const floating = parseFloat(String(phaseRingStyle({ bodyWidth: 90, footGap: 48 }).top))
    expect(grounded - floating).toBe(40)
  })
})

describe('sleepZzzStyle', () => {
  const upright = { bodyWidth: 100, displayHeight: 256, headTop: 40 }

  it('rises from just above the top of an upright actor, right of centre', () => {
    const style = sleepZzzStyle(upright)
    expect(style.left).toBe('calc(50% + 22px)')
    // 頭頂（キャンバス上端から 40px）の 6px 上。
    const canvasTop = parseInt(String(sleepZzzStyle({ ...upright, headTop: 0 }).top), 10) + 6
    expect(style.top).toBe(`${canvasTop + 40 - 6}px`)
  })

  it('rises from the marked head when the head is not at the top of the art', () => {
    // 伏せて寝ている竜: 頭はキャンバスの左下（表示上 x=92, y=184）。
    const canvasTop = parseInt(String(sleepZzzStyle({ ...upright, headTop: 0 }).top), 10) + 6
    const style = sleepZzzStyle({ ...upright, headAnchor: { x: 92, y: 184 } })
    expect(style.left).toBe('calc(50% + -36px)')
    expect(style.top).toBe(`${canvasTop + 184}px`)
  })
})

describe('slotTooltipContent', () => {
  const base = { name: 'phasetest1', charName: '作戦参謀ユノ', hpCur: 74, hpMax: 74 }

  it('個人特性の下にクラス特性の名前と書式付き説明を残す', () => {
    const tip = slotTooltipContent({
      ...base, traitName: '策応', traitDescription: 'エナジー+[N:1]。',
      classTraitName: '号令', classTraitEffects: 'タクティシャン以外の味方全体に[S:insight][N:1]を付与。',
    })
    expect(tip.desc).toBe('エナジー+[N:1]。\n\nクラス特性：号令\nタクティシャン以外の味方全体に[S:insight][N:1]を付与。')
  })

  it('titles the tooltip with the character name and controlling account', () => {
    expect(slotTooltipContent({ ...base, controllerLabel: 'phasetest1' }).name).toBe('作戦参謀ユノ(phasetest1)')
    expect(slotTooltipContent({ ...base, charName: undefined, name: 'ダイア・ウルフ' }).name).toBe('ダイア・ウルフ')
  })

  it('lists max HP, attack/defense and draw/energy-per-turn with highlighted numbers', () => {
    expect(actorStatLines({
      hpMax: 74,
      stats: { attack: 6, defense: 5, drawPerTurn: 5, energyPerTurn: 3 },
    })).toEqual([
      'HP [N:74]',
      '攻撃力 [N:6] / 守備力 [N:5]',
      'ドロー [N:5] / エナジー [N:3]',
    ])
    // 分からない行は省き、片方だけ分からない値は「—」。
    expect(actorStatLines({ hpMax: 40, stats: { attack: 6 } }))
      .toEqual(['HP [N:40]', '攻撃力 [N:6] / 守備力 —'])
  })

  it('shows the trait name as a heading above the trait effect, then the phase', () => {
    const tip = slotTooltipContent({
      ...base,
      stats: { attack: 6, defense: 5, drawPerTurn: 5, energyPerTurn: 3 },
      traitName: '策応',
      traitDescription: '特性の説明。',
      phase: 'calm',
    })
    const status = render(<>{tip.statusLine}</>).container
    expect(status.querySelector('.tip-actor-stats')?.textContent).toContain('HP 74')
    expect(status.querySelector('.tip__name.tip-actor-trait')?.textContent).toBe('特性：策応')
    const lines = tip.desc.split('\n')
    expect(lines.slice(0, 3)).toEqual(['特性の説明。', '', '位相：[P:calm]'])
    expect(lines.slice(3).join('\n')).toContain('自身のアタックが0.5倍、ブロックが1.5倍になる。')
    expect(lines.slice(3).join('\n')).not.toContain('受けるダメージ')
  })

  it('lists opening actions after the trait so they can be checked later', () => {
    const tip = slotTooltipContent({
      ...base,
      traitDescription: '特性の説明。',
      openingActions: [
        { name: '詠唱', description: '自身に[S:strength][N:2]を付与。' },
        { name: '強防御', description: '' },
      ],
    })
    expect(tip.desc.split('\n')).toEqual([
      '特性の説明。', '', '登場時行動：詠唱', '自身に[S:strength][N:2]を付与。', '', '登場時行動：強防御',
    ])
  })

  it('lists continuous power effects that are not buffs or debuffs', () => {
    const tip = slotTooltipContent({
      ...base,
      powers: [{ name: '闘気循環', description: 'ターン開始時に自身に[N:4]ブロック。' }],
    })
    expect(tip.desc.split('\n')).toEqual(['持続効果：闘気循環', 'ターン開始時に自身に[N:4]ブロック。'])
  })

  it('has an empty body without a trait or phase', () => {
    const tip = slotTooltipContent({ ...base, stats: { attack: 6, defense: 5 } })
    expect(tip.desc).toBe('')
    expect(render(<>{tip.statusLine}</>).container.querySelector('.tip-actor-trait')).toBeNull()
  })
})
