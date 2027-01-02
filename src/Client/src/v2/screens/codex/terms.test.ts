// 図鑑・用語: 中身は、説明のポップと同じ表だけから作る（用語の文を、別に持たない）。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractCardDescRefs, FIELD_DEFS, KEYWORD_DEFS, PHASE_DEFS, STATUS_DEFS } from '../../../components/CardDesc'
import { findTerms, glossary, termCount } from './terms'

describe('用語の一覧', () => {
  it('キーワード・位相・状態の全部が、表と同じ名前と文で並ぶ', () => {
    const groups = glossary()
    expect(groups.map(group => group.label)).toEqual(['キーワード', '位相', '状態', '場'])
    expect(termCount(groups)).toBe(Object.keys(KEYWORD_DEFS).length + Object.keys(PHASE_DEFS).length + Object.keys(STATUS_DEFS).length + Object.keys(FIELD_DEFS).length)
    const names = groups.flatMap(group => group.terms.map(term => term.name))
    for (const name of ['薬の本数', '占有マス数', '空きマス数', '次のアタックへの備え', '帯電', '蓄電', '放電', '条件', '標的', '亀裂', '全解除', '雷雨', 'サーチライト']) expect(names, name).toContain(name)
    // 帯電は、バフでもデバフでもない（状態の表に入れない）。
    expect(Object.values(STATUS_DEFS).map(def => def.name)).not.toContain('帯電')
    const [keywords, phases, statuses] = groups
    for (const term of keywords.terms) expect(term).toEqual({ kind: 'keyword', id: term.id, ...KEYWORD_DEFS[term.id] })
    for (const term of statuses.terms) expect(term).toEqual({ kind: 'status', id: term.id, ...STATUS_DEFS[term.id] })
    expect(phases.terms).toEqual([{ kind: 'keyword', id: 'phase:calm', ...PHASE_DEFS.calm }, { kind: 'keyword', id: 'phase:motion', ...PHASE_DEFS.motion }])
  })

  it('説明のポップが出す文と、同じ文になる（数の付く用語は、数を X のまま出す）', () => {
    const all = glossary().flatMap(group => group.terms)
    const weak = extractCardDescRefs('[S:weak]').find(ref => ref.id === 'weak')
    expect(all.find(term => term.id === 'weak')).toEqual(weak)
    const calm = extractCardDescRefs('[P:calm]').find(ref => ref.id === 'phase:calm')
    expect(all.find(term => term.id === 'phase:calm')).toEqual(calm)
    expect(all.find(term => term.id === 'sacrifice')?.desc).toBe(KEYWORD_DEFS.sacrifice.desc)
  })

  it('名前でも、説明の文でも探せる。当てはまらない種類は出さない', () => {
    const groups = glossary()
    expect(findTerms(groups, '  ').length).toBe(4)
    const byName = findTerms(groups, '手薄')
    expect(byName.flatMap(group => group.terms.map(term => term.name))).toContain('手薄')
    // 「位相が静の時…」と書いてある双究は、「静」で見つかる（印 [P:calm] ではなく、見えている字で探す）。
    expect(findTerms(groups, '静').flatMap(group => group.terms.map(term => term.id))).toEqual(expect.arrayContaining(['bipolar', 'phase:calm']))
    expect(findTerms(groups, 'どこにも無い言葉')).toEqual([])
  })

  it('用語の名前と文を、用語の頁の側に書いていない', () => {
    const lf = (file: string) => readFileSync(resolve(process.cwd(), 'src/v2/screens/codex', file), 'utf8').replace(/\r\n/g, '\n')
    const source = lf('terms.ts') + lf('TermsPage.tsx')
    const names = [...Object.values(KEYWORD_DEFS), ...Object.values(STATUS_DEFS)].map(def => def.name).filter(name => name.length > 1 && !['戦闘中', '消耗'].includes(name))
    for (const name of names) expect(source.includes(name), name).toBe(false)
  })
})
