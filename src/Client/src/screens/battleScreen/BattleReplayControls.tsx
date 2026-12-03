import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { BattleReplayEntryDto } from '../../api/types'
import './BattleReplayControls.css'

export type ReplaySpeed = 0.5 | 1 | 2

type Props = {
  subjectName: string
  entries: BattleReplayEntryDto[]
  position: number
  playing: boolean
  loading?: boolean
  /** 閉じる（画面右上の ✕ が呼ぶ。パネルには出さない）。 */
  onBack?: () => void
  /** 最初に戻る（ボタンは出さない。再生し終えた後の「再生」が最初からになる）。 */
  onRestart?: () => void
  onTogglePlaying: () => void
  onStepBack?: () => void
  onStepForward?: () => void
  renderCard?: (entry: BattleReplayEntryDto) => ReactNode
}

/** 内部用の注記（例: "remaining=3"）を読める文に置き換える。 */
function describeEffectNote(kind: string, amount: number | null, description: string): string {
  const remaining = description.match(/^remaining=(-?\d+)$/)
  if (remaining) {
    if (kind === 'ComboGaugeChanged') {
      const delta = amount === null ? '' : amount >= 0 ? `+${amount}` : `${amount}`
      return `コンボゲージ${delta}（合計 ${remaining[1]}）`
    }
    return `残り ${remaining[1]}`
  }
  return description
}

function describeEffect(entry: BattleReplayEntryDto): string[] {
  return entry.effects.map(effect => {
    if (effect.kind === 'EnemyCardAction') {
      return `カード使用: ${effect.card?.displayName ?? effect.cardDefinitionId ?? '不明'}`
    }
    if (effect.description) {
      return describeEffectNote(effect.kind, effect.amount, effect.description)
    }
    const status = effect.statusId ? ` ${effect.statusId}` : ''
    const amount = effect.amount === null ? '' : ` ${effect.amount}`
    return `${effect.kind}${status}${amount}`
  })
}

function describeIntent(entry: BattleReplayEntryDto): string[] {
  return entry.intents.map(intent => {
    const hits = intent.hits > 1 ? `×${intent.hits}` : ''
    const kind = intent.kind === 'attack' ? 'アタック'
      : intent.kind === 'block' ? 'ブロック'
        : intent.kind
    const scope = intent.scope === 'all' ? '全体'
      : intent.scope === 'single' ? '単体'
        : intent.scope === 'random' ? 'ランダム'
          : intent.scope === 'self' ? '自身'
            : intent.scope
    return `${scope}に${kind} ${intent.amount}${hits}`
  })
}

/**
 * 行動の確認（敵・味方がこのターンに行った・行う行動の再生、2026-12-03 作り直し）。
 * 開いた時はカードを使う前（位置 0）で止まっていて、「再生」で順に再生する。再生し終えた後に「再生」を押すと最初から。
 * 下の操作は ひとつ前（控えめ） / 再生・停止（大きく） / ひとつ後（控えめ）。閉じるのは画面右上の ✕。
 * 上に出る使ったカードは、◀ ▶ でほかのカードを見られる（再生の位置は変えない。端・1 枚の時はボタンをグレーアウト）。
 */
export function BattleReplayControls({
  subjectName,
  entries,
  position,
  playing,
  loading,
  onTogglePlaying,
  onStepBack,
  onStepForward,
  renderCard,
}: Props) {
  const clampedPosition = Math.max(0, Math.min(position, entries.length))
  // 上に出すカード: ふだんは直前に再生し終えた行動。◀ ▶ でほかの行動を見ている間はそれ。
  const [browseIndex, setBrowseIndex] = useState<number | null>(null)
  useEffect(() => { setBrowseIndex(null) }, [clampedPosition])
  const followIndex = clampedPosition > 0 ? clampedPosition - 1 : null
  const viewIndex = browseIndex ?? followIndex
  const current = viewIndex !== null ? entries[viewIndex] ?? null : null
  const atEnd = clampedPosition >= entries.length
  const effectLines = current ? describeEffect(current) : []
  const intentLines = current ? describeIntent(current) : []
  const actionDisplayName = current
    ? current.card?.displayName
      ?? current.ability?.displayName
      ?? current.source?.actionDisplayName
      ?? current.kind
    : ''
  const pageTo = (index: number) => setBrowseIndex(Math.max(0, Math.min(entries.length - 1, index)))

  return (
    <section className="battle-replay" aria-label={`${subjectName}の行動再生`}>
      {current ? (
        <div
          className={`battle-replay__entry battle-replay__entry--${current.viewKind}`}
          aria-live="polite"
        >
          <button
            type="button"
            className="battle-replay__page battle-replay__page--prev"
            onClick={() => pageTo((viewIndex ?? 0) - 1)}
            disabled={viewIndex === null || viewIndex <= 0}
            aria-label="前のカードを見る"
          >
            ◀
          </button>
          {current.card && renderCard ? (
            <div className="battle-replay__card" data-replay-view="source-card">
              {renderCard(current)}
            </div>
          ) : null}
          <div className="battle-replay__entry-body">
            <div className="battle-replay__entry-title">
              {current.viewKind === 'externalEffect'
                ? `${actionDisplayName}から受けた効果`
                : current.isResolution
                  ? '行動を解決'
                  : actionDisplayName}
            </div>
            {current.viewKind === 'externalEffect' ? (
              <div className="battle-replay__source">
                発生元: {current.source?.actorDisplayName
                  ?? current.actorInstanceId
                  ?? '不明'}
                {current.source?.actionDisplayName
                  ? `（${current.source.actionDisplayName}）`
                  : null}
              </div>
            ) : null}
            {current.ability?.description ? (
              <div className="battle-replay__effect">{current.ability.description}</div>
            ) : null}
            {effectLines.map((line, index) => (
              <div className="battle-replay__effect" key={`effect-${index}`}>{line}</div>
            ))}
            {intentLines.map((line, index) => (
              <div className="battle-replay__intent" key={`intent-${index}`}>予定: {line}</div>
            ))}
            {current.note ? <div className="battle-replay__note">{current.note}</div> : null}
            <div className="battle-replay__page-label" aria-label={`表示中の行動 ${(viewIndex ?? 0) + 1}/${entries.length}`}>
              {(viewIndex ?? 0) + 1} / {entries.length}
            </div>
          </div>
          <button
            type="button"
            className="battle-replay__page battle-replay__page--next"
            onClick={() => pageTo((viewIndex ?? -1) + 1)}
            disabled={viewIndex === null || viewIndex >= entries.length - 1}
            aria-label="次のカードを見る"
          >
            ▶
          </button>
        </div>
      ) : loading ? (
        <div className="battle-replay__entry battle-replay__entry--empty" aria-live="polite">行動を読み込み中…</div>
      ) : null}

      <div className="battle-replay__toolbar">
        <button
          type="button"
          className="battle-replay__button battle-replay__button--icon"
          onClick={onStepBack}
          disabled={!onStepBack || clampedPosition <= 0}
          aria-label="ひとつ前"
          title="ひとつ前の行動"
        >
          ◀
        </button>
        <button
          type="button"
          className={`battle-replay__button battle-replay__button--play${playing ? ' is-playing' : ''}`}
          onClick={onTogglePlaying}
          disabled={entries.length === 0}
          aria-label={playing ? '停止' : '再生'}
          title={!playing && atEnd ? '最初から再生' : undefined}
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <button
          type="button"
          className="battle-replay__button battle-replay__button--icon"
          onClick={onStepForward}
          disabled={!onStepForward || atEnd}
          aria-label="ひとつ後"
          title="ひとつ後の行動"
        >
          ▶
        </button>
        <span className="battle-replay__progress" aria-label={`再生位置 ${clampedPosition}/${entries.length}`}>
          {clampedPosition}/{entries.length}
        </span>
      </div>
    </section>
  )
}
