// 旅の帯: 戦闘中は、帯の真ん中に「TURN N」を出す。HP の棒の左のハートは無い。
import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RunStateDto } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { RunHeader } from './RunHeader'

vi.mock('../../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: {}, catalog: null }) }))
vi.mock('../../hooks/useRelicCatalog', () => ({ useRelicCatalog: () => ({ names: {}, catalog: null }) }))

const RUN = {
  characterId: 'default', currentHp: 61, maxHp: 80, gold: 120, relics: ['a', 'b', 'c'], deck: [], currentAct: 1, playSeconds: 10,
  backpack: { width: 4, height: 3, items: [], placements: [] },
} as unknown as RunStateDto
const nothing = () => {}
const open = (props: Partial<Parameters<typeof RunHeader>[0]> = {}) => render(
  <TooltipHost>
    <div className="kv-stage kv-app"><RunHeader run={RUN} onHero={nothing} onDeck={nothing} onPack={nothing} onMenu={nothing} {...props} /></div>
  </TooltipHost>,
).container
afterEach(cleanup)

describe('上の帯の「TURN N」', () => {
  it('戦闘中は、帯の中に「TURN 1」の形で出す。ターンが進めば、数が替わる', () => {
    const box = open({ inBattle: true, hp: { current: 50, max: 80 }, turn: { turn: 1, film: false } })
    const mark = box.querySelector<HTMLElement>('.kv-head > .kv-head__turn')!
    expect(mark.getAttribute('aria-label')).toBe('ターン 1')
    expect([...mark.querySelectorAll('.kv-digits')].map(node => node.getAttribute('aria-label'))).toEqual(['TURN', '1'])
    cleanup()
    const later = open({ inBattle: true, turn: { turn: 12, film: false } })
    expect([...later.querySelectorAll('.kv-head__turn .kv-digits')].map(node => node.getAttribute('aria-label'))).toEqual(['TURN', '12'])
  })

  it('行動の記録を見せ直している間は、そのターンと「再生中」', () => {
    const mark = open({ inBattle: true, turn: { turn: 2, film: true } }).querySelector<HTMLElement>('.kv-head__turn')!
    expect(mark.getAttribute('aria-label')).toBe('ターン 2 の行動を見ています')
    expect(mark.textContent).toContain('再生中')
    expect(mark.dataset.film).toBe('true')
  })

  it('戦闘の外（地図・商人・休憩所など）では、出さない', () => {
    expect(open().querySelector('.kv-head__turn')).toBeNull()
    cleanup()
    expect(open({ inBattle: false, turn: null }).querySelector('.kv-head__turn')).toBeNull()
  })

  it('帯の真ん中に置き、下の物（レリックの説明）を押す邪魔をしない', () => {
    const css = readFileSync('src/v2/styles/run.css', 'utf8').replaceAll('\r\n', '\n')
    const rule = css.split('\n').find(line => line.startsWith('.kv-head__turn {')) ?? ''
    expect(rule).toContain('left: 50%')
    expect(rule).toContain('translate: -50% -50%')
    expect(rule).toContain('pointer-events: none')
  })
})

describe('HP の棒', () => {
  it('左のハートは無い。棒と数は、そのまま', () => {
    const box = open({ inBattle: true, hp: { current: 50, max: 80 }, turn: { turn: 1, film: false } })
    expect(box.querySelector('.kv-head__heart')).toBeNull()
    const hp = screen.getByRole('group', { name: 'HP 50/80' })
    expect(hp.querySelector('.kv-hp')).toBeTruthy()
    expect(hp.querySelector('.kv-head__hpnum')?.textContent).toContain('/80')
    expect([...hp.children].map(node => node.className)).toEqual(['kv-head__life'])
    const css = readFileSync('src/v2/styles/run.css', 'utf8')
    expect(css).not.toContain('kv-head__heart')
  })
})
