// src/Client/src/v2/screens/codex/TermsPage.tsx
// 図鑑・用語: キーワード・位相・状態の説明を、種類ごとに全部並べる。中身は、カードや印の横に出る説明と同じ表から作る（codex/terms.ts）。
// 説明の描き方も、カードの添え書きと同じ部品（ui/CardFace.tsx の CardTerms）。
import { useMemo, useState } from 'react'
import { CardTerms } from '../../ui/CardFace'
import { NoneFound } from './Shelf'
import { findTerms, glossary } from './terms'

export function TermsPage() {
  const [query, setQuery] = useState('')
  const all = useMemo(() => glossary(), [])
  const groups = useMemo(() => findTerms(all, query), [all, query])
  return (
    <section className="kv-win kv-wholepage kv-termsbook" aria-label="用語の一覧">
      <div className="kv-termsbook__find" role="search" aria-label="用語">
        <input type="search" className="kv-input" value={query} placeholder="名前や説明" aria-label="用語を探す" onChange={event => setQuery(event.target.value)} />
      </div>
      <div className="kv-termsbook__list kv-scroll">
        {groups.length === 0 && <NoneFound />}
        {groups.map(group => (
          <section key={group.id} aria-label={group.label}>
            <h2 className="kv-rack__name">{group.label}<small>{group.terms.length}</small><small>{group.note}</small></h2>
            <CardTerms refs={group.terms} />
          </section>
        ))}
      </div>
    </section>
  )
}
