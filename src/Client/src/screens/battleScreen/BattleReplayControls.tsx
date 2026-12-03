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
  onBack: () => void
  onRestart: () => void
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
 * 開いた時はカードを使う前（位置 0）で止まっていて、「再生」で順に再生する。
 * 操作は 最初に戻る / ひとつ前 / 再生・停止 / ひとつ後 の 4 つだけ。
 * ひとつ前・後は止まったまま 1 行動ずつ動かす（再生中に押したら止めてから動かす）。
 */
export function BattleReplayControls({
  subjectName,
  entries,
  position,
  playing,
  loading,
  onBack,
  onRestart,
  onTogglePlaying,
  onStepBack,
  onStepForward,
  renderCard,
}: Props) {
  const clampedPosition = Math.max(0, Math.min(position, entries.length))
  // 表示するのは、直前に再生し終えた行動（位置 0 はカードを使う前）。
  const current = clampedPosition > 0 ? entries[clampedPosition - 1] ?? null : null
  const atEnd = clampedPosition >= entries.length
  const effectLines = current ? describeEffect(current) : []
  const intentLines = current ? describeIntent(current) : []
  const actionDisplayName = current
    ? current.card?.displayName
      ?? current.ability?.displayName
      ?? current.source?.actionDisplayName
      ?? current.kind
    : ''

  return (
    <section className="battle-replay" aria-label={`${subjectName}の行動再生`}>
      {current ? (
        <div
          className={`battle-replay__entry battle-replay__entry--${current.viewKind}`}
          aria-live="polite"
        >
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
          </div>
        </div>
      ) : (
        <div className="battle-replay__entry battle-replay__entry--empty" aria-live="polite">
          {loading
            ? '行動を読み込み中…'
            : entries.length === 0
              ? 'このターンの行動はまだありません。'
              : 'カードを使う前の状態です。「再生」で行動を順に再生します。'}
        </div>
      )}

      <div className="battle-replay__toolbar">
        <button
          type="button"
          className="battle-replay__button battle-replay__button--icon"
          onClick={onRestart}
          disabled={entries.length === 0 || (clampedPosition === 0 && !playing)}
          aria-label="最初に戻る"
          title="最初に戻る"
        >
          ⏮
        </button>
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
          className="battle-replay__button battle-replay__button--play"
          onClick={onTogglePlaying}
          disabled={entries.length === 0 || (atEnd && !playing)}
          aria-label={playing ? '停止' : '再生'}
        >
          {playing ? '❚❚ 停止' : '▶ 再生'}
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
        <button type="button" className="battle-replay__button battle-replay__back" onClick={onBack}>戻る</button>
      </div>
    </section>
  )
}
