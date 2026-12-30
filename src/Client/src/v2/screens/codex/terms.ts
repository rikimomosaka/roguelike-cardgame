// src/Client/src/v2/screens/codex/terms.ts
// 図鑑・用語の中身（純粋関数）。カードや印の横に出る用語の説明と同じ表（components/CardDesc.tsx の KEYWORD_DEFS・PHASE_DEFS・STATUS_DEFS）から作る。
// 用語の名前と文は、ここには 1 つも書かない（説明のポップと、文が食い違わないように）。
import { cardDescPlainText, FIELD_DEFS, KEYWORD_DEFS, PHASE_DEFS, STATUS_DEFS, type CardDescTerm } from '../../../components/CardDesc'

export type TermGroupId = 'keyword' | 'phase' | 'status' | 'field'
export type TermGroup = { id: TermGroupId; label: string; /** 見出しの下の一言。 */ note: string; terms: CardDescTerm[] }

const GROUPS: readonly { id: TermGroupId; label: string; note: string }[] = [
  { id: 'keyword', label: 'キーワード', note: 'カードや消耗品に付く能力。' },
  { id: 'phase', label: '位相', note: 'キャラクターが取る構え。静と動のどちらか 1 つ。' },
  { id: 'status', label: '状態', note: 'キャラクターに付くバフとデバフ。X は、付いている数。' },
  { id: 'field', label: '場', note: '戦闘の間、その場所でずっと続く決まり。' },
]

/** 用語の全部（表に書いてある順）。位相の ID は、説明のポップと同じ「phase:calm」の形。場は「field:<ID>」で、札に出す文の後ろに、詳しい説明を続ける。 */
export function glossary(): TermGroup[] {
  const terms: Record<TermGroupId, CardDescTerm[]> = {
    keyword: Object.entries(KEYWORD_DEFS).map(([id, { name, desc }]) => ({ kind: 'keyword', id, name, desc })),
    phase: Object.entries(PHASE_DEFS).map(([id, { name, desc }]) => ({ kind: 'keyword', id: `phase:${id}`, name, desc })),
    status: Object.entries(STATUS_DEFS).map(([id, { name, desc }]) => ({ kind: 'status', id, name, desc })),
    field: Object.entries(FIELD_DEFS).map(([id, { name, desc, detail }]) => ({ kind: 'keyword', id: `field:${id}`, name, desc: `${desc}\n${detail}` })),
  }
  return GROUPS.map(group => ({ ...group, terms: terms[group.id] }))
}

export const termCount = (groups: readonly TermGroup[]): number => groups.reduce((sum, group) => sum + group.terms.length, 0)

/** 名前か、見えている文に、探す字を含む用語だけ（英字は小文字にそろえる）。空の種類は出さない。 */
export function findTerms(groups: readonly TermGroup[], query: string): TermGroup[] {
  const words = query.trim().toLocaleLowerCase('ja')
  if (!words) return [...groups]
  return groups
    .map(group => ({ ...group, terms: group.terms.filter(term => `${term.name} ${cardDescPlainText(term.desc)}`.toLocaleLowerCase('ja').includes(words)) }))
    .filter(group => group.terms.length > 0)
}
