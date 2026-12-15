import { useCallback, useEffect, useState } from 'react'
import { cardArt, cardArtFull, cardOwnerImageId } from '../../presentation/assets'
import actorAssets from '../../presentation/generated/actor-assets.json'
import type { DevContentSummary } from '../../api/devContent'

/** サーバー（開発用）のカードイラスト情報。DevCardArtController と同じ形。 */
type CardArtEntry = {
  name: string
  variant: string | null
  variantName: string | null
  publicUrl: string
  publicPath: string
  sourcePath: string
  hasPublic: boolean
  hasSource: boolean
  note: string | null
}
type CardArtInfo = {
  cardId: string
  entries: CardArtEntry[]
  variantOptions: { id: string; name: string }[]
  spec: string
  buildLog?: string | null
}

const ART_NAMES: string[] = (actorAssets as { cardArt?: string[] }).cardArt ?? []

async function call(method: string, url: string, body?: unknown): Promise<CardArtInfo> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { title?: string } | null
    throw new Error(problem?.title ?? `失敗しました（${response.status}）`)
  }
  return await response.json() as CardArtInfo
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

/** 生成ツールの記録（.json）を短い日本語にする。 */
function describeNote(note: string | null): string | null {
  if (!note) return null
  try {
    const meta = JSON.parse(note) as { kind?: string; actor?: { hero?: string; sheet?: string; frame?: number }; seed?: number }
    const parts: string[] = []
    if (meta.kind) parts.push(`構成: ${meta.kind}`)
    if (meta.actor?.hero) parts.push(`キャラ: ${meta.actor.hero}（${meta.actor.sheet ?? ''} ${meta.actor.frame ?? ''}コマ目）`)
    if (meta.seed !== undefined) parts.push(`seed ${meta.seed}`)
    return parts.join(' / ') || null
  } catch {
    return null
  }
}

/**
 * カードの編集画面に出す「カードイラスト」欄。参照している画像（共通・キャラ別の絵違い）と
 * その保存場所を示し、画像の追加・差し替え・他カードからの流用・削除ができる。
 */
export function CardArtPanel({ cardId, dirty, cards }: {
  cardId: string
  /** 未保存の編集があるか（イラストを変えると画面が読み込み直されるため、先に保存してもらう）。 */
  dirty: boolean
  cards?: DevContentSummary[]
}) {
  const [info, setInfo] = useState<CardArtInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [variant, setVariant] = useState('')
  const [copyFrom, setCopyFrom] = useState('')
  const [nonce, setNonce] = useState(() => Date.now())

  const load = useCallback(async () => {
    setError(null)
    try { setInfo(await call('GET', `/api/dev/card-art/${encodeURIComponent(cardId)}`)) }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }, [cardId])
  useEffect(() => { void load() }, [load])

  async function run(action: () => Promise<CardArtInfo>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const next = await action()
      setInfo(next)
      setNonce(Date.now())
      if (next.buildLog && /規格違反|失敗/.test(next.buildLog)) setError(next.buildLog)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return
    const pngBase64 = await toBase64(file)
    await run(() => call('PUT', `/api/dev/card-art/${encodeURIComponent(cardId)}`, { variant: variant || null, pngBase64 }))
  }

  const cardNames = new Map((cards ?? []).map(card => [card.id, card.name]))
  const artLabel = (name: string) => {
    const [base, hero] = name.split('__')
    const cardName = cardNames.get(base) ?? base
    return hero ? `${cardName}（${hero} 用）` : cardName
  }
  const disabled = busy || dirty
  const full = cardArtFull(cardId)
  const owner = cardOwnerImageId(cardId)
  const ownerArt = owner && cardArt(cardId, null, 'character', owner)

  return (
    <section className="card-art-panel" aria-label="カードイラスト">
      <h3>カードイラスト</h3>
      {full && <figure><img src={full} alt="全面イラスト" /><figcaption>全面イラスト（112×157）</figcaption></figure>}
      {ownerArt && <figure><img src={ownerArt} alt="持ち主専用イラスト" />
        <figcaption>持ち主専用（{owner}）。通常絵を登録するとそちらが優先されます。</figcaption></figure>}
      <p className="card-art-panel__spec">
        ゲームは <code>/assets/cards/art/&lt;カードID&gt;.png</code> を表示し、遊んでいるキャラ用の絵違い
        <code>&lt;カードID&gt;__&lt;キャラID&gt;.png</code> があればそちらを優先します。規格: {info?.spec ?? '106×80'}
      </p>
      {info && !full && !ownerArt && info.entries.length === 0 && <p className="card-art-panel__empty">イラスト未設定（仮の絵で表示されます）。</p>}
      <ul className="card-art-panel__list">
        {info?.entries.map(entry => (
          <li key={entry.name}>
            {entry.hasPublic
              ? <img src={`${entry.publicUrl}?v=${nonce}`} alt="" />
              : <div className="card-art-panel__missing">表示用なし</div>}
            <div className="card-art-panel__meta">
              <strong>{entry.variant ? `${entry.variantName ?? entry.variant} 用の絵違い` : '共通'}</strong>
              <span>表示用: <code>{entry.publicPath}</code>{entry.hasPublic ? '' : '（無し）'}</span>
              <span>元画像: <code>{entry.sourcePath}</code>{entry.hasSource ? '' : '（無し）'}</span>
              {describeNote(entry.note) && <span>生成情報: {describeNote(entry.note)}</span>}
              <button
                type="button"
                className="is-danger"
                disabled={disabled}
                onClick={() => {
                  if (!window.confirm(`${entry.name} のイラストを削除しますか？（元画像も消えます）`)) return
                  const query = entry.variant ? `?variant=${encodeURIComponent(entry.variant)}` : ''
                  void run(() => call('DELETE', `/api/dev/card-art/${encodeURIComponent(cardId)}${query}`))
                }}
              >削除</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="card-art-panel__actions">
        <label>
          <span>対象</span>
          <select value={variant} onChange={event => setVariant(event.target.value)} disabled={disabled}>
            <option value="">共通（全キャラ）</option>
            {info?.variantOptions.map(option => (
              <option value={option.id} key={option.id}>{option.name} 用の絵違い（{option.id}）</option>
            ))}
          </select>
        </label>
        <label className="card-art-panel__file">
          <span>画像を選んで追加・差し替え（PNG）</span>
          <input
            type="file"
            accept="image/png"
            disabled={disabled}
            onChange={event => { void upload(event.target.files?.[0]); event.target.value = '' }}
          />
        </label>
        <label>
          <span>他のカードの絵を流用</span>
          <span className="card-art-panel__copy">
            <select value={copyFrom} onChange={event => setCopyFrom(event.target.value)} disabled={disabled}>
              <option value="">選んでください</option>
              {ART_NAMES.filter(name => name !== cardId).map(name => (
                <option value={name} key={name}>{artLabel(name)}（{name}）</option>
              ))}
            </select>
            <button
              type="button"
              disabled={disabled || !copyFrom}
              onClick={() => void run(() => call('POST', `/api/dev/card-art/${encodeURIComponent(cardId)}/copy`, { fromName: copyFrom, variant: variant || null }))}
            >流用する</button>
          </span>
        </label>
      </div>
      {dirty && <p className="card-art-panel__warn">未保存の変更があります。イラストを変えると画面が読み込み直されるので、先に「保存して反映」してください。</p>}
      {busy && <p className="card-art-panel__status">変換しています…</p>}
      {error && <p className="card-art-panel__error" role="alert">{error}</p>}
    </section>
  )
}
