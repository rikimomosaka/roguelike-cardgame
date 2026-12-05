// Phase 10.5.I: Dev cards read-only viewer.
// Phase 10.5.J: Editor (label + textarea + Save / Set active / Promote / Delete) を追加。
// Phase 10.5.K: "+ New Card" モーダルから override 層にゼロから新規カードを作成可能。
// Phase 10.5.M: textarea 撤去 → CardSpecForm (構造化フォーム + ライブテキスト + ライブビジュアル
//               プレビュー)。Delete Card ボタンで override only / alsoBase 削除可能。

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DevCardDto, DevMeta } from '../api/dev'
import {
  createNewCard,
  deleteCard as deleteCardApi,
  deleteCardVersion,
  fetchDevCards,
  fetchDevMeta,
  promoteCardVersion,
  saveCardVersion,
  switchActiveVersion,
} from '../api/dev'
import { useCardCatalog } from '../hooks/useCardCatalog'
import { useTooltipTarget } from '../components/Tooltip'
import type { TooltipContent } from '../components/Tooltip'
import { CardSpecForm } from './dev/CardSpecForm'
import type { CardSpec } from './dev/DevSpecTypes'
import { parseSpec, specToJsonObject } from './dev/DevSpecTypes'
import './DevCardsScreen.css'
import './dev/CardSpecForm.css'

type Props = {
  /** ?dev (home) へ戻る用。省略可 (テスト用)。 */
  onBack?: () => void
}

export function DevCardsScreen({ onBack }: Props = {}) {
  const [cards, setCards] = useState<DevCardDto[] | null>(null)
  const [meta, setMeta] = useState<DevMeta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedVer, setSelectedVer] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [newCardOpen, setNewCardOpen] = useState(false)
  const pendingSelectIdRef = useRef<string | null>(null)

  // 1) cards を fetch
  useEffect(() => {
    let cancelled = false
    fetchDevCards()
      .then((list) => {
        if (cancelled) return
        setCards(list)
        if (list.length > 0) {
          setSelectedId((prevId) => {
            let id: string
            const pendingSelectId = pendingSelectIdRef.current
            if (pendingSelectId && list.some((c) => c.id === pendingSelectId)) {
              id = pendingSelectId
            } else {
              id = prevId && list.some((c) => c.id === prevId) ? prevId : list[0].id
            }
            const card = list.find((c) => c.id === id) ?? list[0]
            setSelectedVer(card.activeVersion ?? null)
            return id
          })
          pendingSelectIdRef.current = null
        } else {
          setSelectedId(null)
          setSelectedVer(null)
        }
      })
      .catch((e) => {
        if (!cancelled) setError(String(e))
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  // 2) meta を 1 回だけ fetch
  useEffect(() => {
    let cancelled = false
    fetchDevMeta()
      .then((m) => {
        if (!cancelled) setMeta(m)
      })
      .catch((e) => {
        if (!cancelled) setError(String(e))
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (error) return <div className="dev-error">エラー: {error}</div>
  if (!cards || !meta) return <div className="dev-loading">読込中...</div>

  const selected = cards.find((c) => c.id === selectedId) ?? null
  const selectedVersionId = selected
    ? (selectedVer ?? selected.activeVersion)
    : null
  const selectedVersionSpec = selected?.versions.find(
    (version) => version.version === selectedVersionId,
  )?.spec
  const detailKey = selected
    ? `${selected.id}:${selectedVersionId}:${JSON.stringify(selectedVersionSpec)}`
    : ''
  const allCardIds = cards.map((c) => c.id)
  const cardNames: Record<string, string> = {}
  for (const c of cards) {
    cardNames[c.id] = c.displayName ?? c.name
  }
  // Phase 10.6.B follow-up: catalog から description を取得して list hover で in-game tooltip を表示

  return (
    <div className="dev-cards">
      <aside className="dev-cards__list">
        <h2>カード一覧 ({cards.length})</h2>
        <button
          type="button"
          className="dev-new-card-btn"
          onClick={() => setNewCardOpen(true)}
        >
          + 新規カード
        </button>
        <ul>
          {cards.map((c) => (
            <CardListItem
              key={c.id}
              card={c}
              isActive={c.id === selectedId}
              onClick={() => {
                setSelectedId(c.id)
                setSelectedVer(c.activeVersion)
              }}
            />
          ))}
        </ul>
      </aside>
      <main className="dev-cards__detail">
        {onBack ? (
          <div className="dev-cards__close">
            <button type="button" onClick={onBack}>
              ← 開発者メニューへ
            </button>
          </div>
        ) : null}
        {selected ? (
          <DevCardDetail
            key={detailKey}
            card={selected}
            versionId={selectedVersionId!}
            meta={meta}
            allCardIds={allCardIds}
            cardNames={cardNames}
            onSelectVersion={setSelectedVer}
            onAfterMutation={() => setReloadKey((k) => k + 1)}
            onAfterDelete={() => {
              setSelectedId(null)
              setSelectedVer(null)
              setReloadKey((k) => k + 1)
            }}
          />
        ) : (
          <p>カードを選択してください。</p>
        )}
      </main>
      {newCardOpen && (
        <NewCardModal
          existingIds={cards.map((c) => c.id)}
          onClose={() => setNewCardOpen(false)}
          onCreated={(id) => {
            setNewCardOpen(false)
            pendingSelectIdRef.current = id
            setReloadKey((k) => k + 1)
          }}
        />
      )}
    </div>
  )
}

// ---- Phase 10.6.B follow-up: list 行 hover で in-game tooltip を出す ----

type CardListItemProps = {
  card: DevCardDto
  isActive: boolean
  onClick: () => void
}

function CardListItem({ card, isActive, onClick }: CardListItemProps) {
  const { catalog } = useCardCatalog()
  const tooltipContent = useMemo<TooltipContent | null>(() => {
    const entry = catalog?.[card.id]
    if (!entry) return null
    return {
      name: entry.displayName ?? entry.name,
      desc: entry.description,
    }
  }, [catalog, card.id])
  const tip = useTooltipTarget(tooltipContent)
  const displayName = card.displayName ?? card.name
  return (
    <li
      className={isActive ? 'is-active' : ''}
      onClick={onClick}
      onMouseEnter={tip.onMouseEnter}
      onMouseMove={tip.onMouseMove}
      onMouseLeave={tip.onMouseLeave}
      onTouchStart={tip.onTouchStart}
      onTouchMove={tip.onTouchMove}
      onTouchEnd={tip.onTouchEnd}
      onTouchCancel={tip.onTouchCancel}
    >
      <span className="dev-cards__list-name">{displayName}</span>
      <span className="dev-cards__list-id">({card.id})</span>
      <span className="dev-cards__active-tag">({card.activeVersion})</span>
    </li>
  )
}

// ---- Phase 10.5.K: New Card modal ----

type NewCardModalProps = {
  existingIds: string[]
  onClose: () => void
  onCreated: (id: string) => void
}

function NewCardModal({ existingIds, onClose, onCreated }: NewCardModalProps) {
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    setError(null)
    if (!/^[a-z][a-z0-9_]*$/.test(id)) {
      setError('ID は半角英小文字 + 数字 + アンダースコアのみ (例: my_card)')
      return
    }
    if (!name) {
      setError('名前は必須です')
      return
    }
    if (existingIds.includes(id)) {
      setError(`ID '${id}' は既に存在します`)
      return
    }
    setSubmitting(true)
    try {
      await createNewCard(id, name, displayName || null, templateId || null)
      onCreated(id)
    } catch (e) {
      setError(String(e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="dev-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="dev-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="New Card"
      >
        <h3>新規カード</h3>
        <label>
          ID
          <input
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="lowercase_id"
            aria-label="new card id"
          />
        </label>
        <label>
          名前
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="表示名"
            aria-label="new card name"
          />
        </label>
        <label>
          表示名 (任意)
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="(任意、name と異なる時のみ)"
            aria-label="new card display name"
          />
        </label>
        <label>
          テンプレートカード ID (任意)
          <input
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            placeholder="(任意、例: strike をクローン)"
            aria-label="new card template id"
          />
        </label>
        {error && <div className="dev-error">{error}</div>}
        <div className="dev-modal__actions">
          <button type="button" onClick={onClose} disabled={false}>
            キャンセル
          </button>
          <button type="button" onClick={submit} disabled={submitting}>
            作成
          </button>
        </div>
      </div>
    </div>
  )
}

// ---- Phase 10.5.M: Delete Card modal ----

type DeleteModalProps = {
  cardId: string
  onClose: () => void
  onConfirm: (alsoBase: boolean) => Promise<void>
}

function DeleteCardModal({ cardId, onClose, onConfirm }: DeleteModalProps) {
  const [alsoBase, setAlsoBase] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const handle = async () => {
    setSubmitting(true)
    setErr(null)
    try {
      await onConfirm(alsoBase)
    } catch (e) {
      setErr(String(e))
      setSubmitting(false)
    }
  }

  return (
    <div className="dev-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="dev-modal dev-delete-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Delete Card"
      >
        <h3>カードを削除</h3>
        <p>
          <code>{cardId}</code> を削除しますか?
        </p>
        <label>
          <input
            type="checkbox"
            checked={alsoBase}
            onChange={(e) => setAlsoBase(e.target.checked)}
            aria-label="also delete base file"
          />
          ソース (src/Core/Data/Cards/) からも削除する。バックアップは
          data-local/backups/ に保存されます。
        </label>
        {alsoBase && (
          <div className="dev-delete-modal__warning">
            ⚠ ソースファイル (src/Core/Data/Cards/{cardId}.json) が削除されます。
          </div>
        )}
        {err && <div className="dev-error">{err}</div>}
        <div className="dev-modal__actions">
          <button type="button" onClick={onClose} disabled={submitting}>
            キャンセル
          </button>
          <button type="button" onClick={handle} disabled={submitting}>
            {submitting ? '削除中...' : '削除を確定'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---- Card detail panel ----

type DetailProps = {
  card: DevCardDto
  versionId: string
  meta: DevMeta
  allCardIds: string[]
  cardNames: Record<string, string>
  onSelectVersion: (v: string) => void
  onAfterMutation: () => void
  onAfterDelete: () => void
}

function DevCardDetail({
  card,
  versionId,
  meta,
  allCardIds,
  cardNames,
  onSelectVersion,
  onAfterMutation,
  onAfterDelete,
}: DetailProps) {
  const ver = card.versions.find((v) => v.version === versionId)

  // ---- editor state (Phase 10.5.J → M) ----
  const [draft, setDraft] = useState<CardSpec>(() =>
    ver ? parseSpec(ver.spec) : parseSpec('{}'),
  )
  const [label, setLabel] = useState<string>('')
  const [editError, setEditError] = useState<string | null>(null)
  const [saving, setSaving] = useState<boolean>(false)
  const [deleteOpen, setDeleteOpen] = useState<boolean>(false)
  const nextVerN = computeNextVerN(card)

  const saveAsNew = async () => {
    setEditError(null)
    setSaving(true)
    try {
      const obj = specToJsonObject(draft)
      await saveCardVersion(card.id, label || null, obj)
      onAfterMutation()
    } catch (e) {
      setEditError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const setActive = async () => {
    setEditError(null)
    setSaving(true)
    try {
      await switchActiveVersion(card.id, versionId)
      onAfterMutation()
    } catch (e) {
      setEditError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const promote = async () => {
    if (!confirm(`${versionId} をソース (base JSON) に昇格しますか?`)) {
      return
    }
    setEditError(null)
    setSaving(true)
    try {
      await promoteCardVersion(card.id, versionId)
      onAfterMutation()
    } catch (e) {
      setEditError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const removeVersion = async () => {
    if (!confirm(`バージョン ${versionId} を削除しますか?`)) {
      return
    }
    setEditError(null)
    setSaving(true)
    try {
      await deleteCardVersion(card.id, versionId)
      onAfterMutation()
    } catch (e) {
      setEditError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCard = async (alsoBase: boolean) => {
    await deleteCardApi(card.id, alsoBase)
    setDeleteOpen(false)
    onAfterDelete()
  }

  const isActive = versionId === card.activeVersion

  return (
    <div className="dev-card-detail">
      <header>
        <h2>{card.name}</h2>
        <code>{card.id}</code>
        {card.displayName ? <small>(表示名: {card.displayName})</small> : null}
        <button
          type="button"
          className="dev-card-detail__delete"
          onClick={() => setDeleteOpen(true)}
          disabled={saving}
          aria-label="delete card"
        >
          🗑 カード削除
        </button>
      </header>
      <section className="dev-card-detail__versions">
        <h3>バージョン</h3>
        <div className="dev-card-detail__version-tabs">
          {card.versions.map((v) => {
            const cls = ['dev-card-detail__ver-btn']
            if (v.version === versionId) cls.push('is-selected')
            if (v.version === card.activeVersion) cls.push('is-active')
            return (
              <button
                key={v.version}
                type="button"
                className={cls.join(' ')}
                onClick={() => onSelectVersion(v.version)}
              >
                {v.version}
                {v.version === card.activeVersion ? ' ✓' : ''}
                {v.label ? ` (${v.label})` : ''}
              </button>
            )
          })}
        </div>
      </section>
      <section className="dev-card-detail__form">
        <h3>スペック編集 (選択中: {versionId})</h3>
        <CardSpecForm
          spec={draft}
          meta={meta}
          allCardIds={allCardIds}
          cardNames={cardNames}
          cardName={card.name}
          displayName={card.displayName}
          poolClass={card.poolClass}
          onChange={setDraft}
        />
      </section>
      <section className="dev-card-detail__editor-actions">
        <input
          type="text"
          className="dev-card-detail__label-input"
          placeholder="ラベル (任意)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          disabled={saving}
          aria-label="version label"
        />
        <div className="dev-card-detail__actions">
          <button type="button" onClick={saveAsNew} disabled={saving}>
            v{nextVerN} として保存
          </button>
          <button type="button" onClick={setActive} disabled={saving || isActive}>
            このバージョンを有効化
          </button>
          <button type="button" onClick={promote} disabled={saving}>
            ソースに昇格
          </button>
          <button type="button" onClick={removeVersion} disabled={saving || isActive}>
            このバージョンを削除
          </button>
        </div>
        {editError ? <div className="dev-error">{editError}</div> : null}
      </section>
      {deleteOpen && (
        <DeleteCardModal
          cardId={card.id}
          onClose={() => setDeleteOpen(false)}
          onConfirm={handleDeleteCard}
        />
      )}
    </div>
  )
}

/** base + override の versions[] から v\d+ パターンの最大番号を見て次を返す。 */
function computeNextVerN(card: DevCardDto): number {
  let max = 0
  for (const v of card.versions) {
    const m = /^v(\d+)$/.exec(v.version)
    if (m) {
      const n = parseInt(m[1], 10)
      if (n > max) max = n
    }
  }
  return max + 1
}
