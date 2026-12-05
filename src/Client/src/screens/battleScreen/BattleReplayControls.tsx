import { useState } from 'react'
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
  // 再生の位置が進んだら、見ていた行動は忘れて直前の行動に戻る（どの位置で選んだかを一緒に覚えておく）。
  const [browse, setBrowse] = useState<{ position: number; index: number } | null>(null)
  const browseIndex = browse !== null && browse.position === clampedPosition ? browse.index : null
  const setBrowseIndex = (index: number) => setBrowse({ position: clampedPosition, index })
  const followIndex = clampedPosition > 0 ? clampedPosition - 1 : null
  const viewIndex = browseIndex ?? followIndex
  const current = viewIndex !== null ? entries[viewIndex] ?? null : null
  const atEnd = clampedPosition >= entries.length
  const actionDisplayName = current
    ? current.card?.displayName
      ?? current.ability?.displayName
      ?? current.source?.actionDisplayName
      ?? current.kind
    : ''
  const pageTo = (index: number) => setBrowseIndex(Math.max(0, Math.min(entries.length - 1, index)))

  return (
    <section className="battle-replay" aria-label={`${subjectName}の行動再生`}>
      {/* カードの場所は高さ固定。カードの有無・再生の開始で再生ボタンの位置が動かないようにする。
          ページ数は画面に出さない（2026-12-03〜。読み上げ用のラベルだけ残す）。 */}
      <div className="battle-replay__stage">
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
          <div
            className="battle-replay__shown"
            aria-label={`表示中の行動 ${(viewIndex ?? 0) + 1}/${entries.length}`}
          >
            {current.card && renderCard ? (
              <div className="battle-replay__card" data-replay-view="source-card">
                {renderCard(current)}
              </div>
            ) : (
              // カードの無い行動（技・受けた効果など）は名前だけ。
              <div className="battle-replay__entry-title">
                {current.viewKind === 'externalEffect'
                  ? `${actionDisplayName}から受けた効果`
                  : current.isResolution
                    ? '行動を解決'
                    : actionDisplayName}
              </div>
            )}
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
      </div>

      <div className="battle-replay__toolbar" aria-label={`再生位置 ${clampedPosition}/${entries.length}`}>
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
          <span aria-hidden="true" className={`battle-replay__glyph battle-replay__glyph--${playing ? 'pause' : 'play'}`} />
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
      </div>
    </section>
  )
}
