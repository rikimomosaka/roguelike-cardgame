// src/Client/src/v2/screens/SelectScreen.tsx
// 主人公を選ぶ。左に全員の顔絵、真ん中の妖精の輪に選んだ主人公が現れ、右の窓に説明と能力。
// 何人かで行けるサーバーでは、下に隊の札が出る（加えた順に並ぶ。加えなければ、見ている 1 人で行く）。
import { useEffect, useRef, useState } from 'react'
import { fetchPartyLimit } from '../../api/party'
import { startNewRun } from '../../api/runs'
import type { RunSnapshotDto } from '../../api/types'
import { useAccount } from '../../context/AccountContext'
import { SeatFace } from '../ui/SeatFace'
import { useBackKey } from '../ui/useBackKey'
import { usePlace } from '../world/world'
import { HeroRing, HeroShelf, HeroWindow, StartDeck } from './HeroPick'
import { useRoster } from './useRoster'

type Props = {
  force: boolean
  onStarted: (snapshot: RunSnapshotDto) => void
  onBack: () => void
}

export function SelectScreen({ force, onStarted, onBack }: Props) {
  const { accountId } = useAccount()
  const roster = useRoster()
  const [picked, setPicked] = useState<string | null>(null)
  /** 1 つの旅に、いっしょに行ける人数（サーバーの設定）と、隊に加えた人（加えた順）。 */
  const [limit, setLimit] = useState(1)
  const [band, setBand] = useState<readonly string[]>([])
  const [deckOpen, setDeckOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const startingRef = useRef(false)
  usePlace('select')
  useBackKey(starting ? null : onBack)
  useEffect(() => {
    let cancelled = false
    void fetchPartyLimit().then(value => { if (!cancelled) setLimit(value) })
    return () => { cancelled = true }
  }, [])

  const shown = picked ?? roster.first
  const hero = (shown && roster.heroes?.[shown]) || null
  const playable = hero !== null && hero.playable !== false
  const joined = shown !== null && band.includes(shown)
  const nameOf = (id: string) => roster.heroes?.[id]?.name ?? id

  async function start() {
    if (!accountId || !hero || (!playable && band.length === 0) || startingRef.current) return
    startingRef.current = true
    setStarting(true)
    setError(null)
    try {
      onStarted(await startNewRun(accountId, force, band.length > 0 ? [...band] : [hero.id]))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ランを開始できませんでした。')
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }
  function look(id: string) {
    setPicked(id)
    setError(null)
  }

  return (
    <main className="kv-screen kv-select">
      <h1 className="kv-ribbon kv-select__title">主人公を選ぶ</h1>
      <HeroShelf groups={roster.groups} shown={shown} onPick={look} disabled={starting}
        tagOf={id => band.includes(id) ? { label: `${band.indexOf(id) + 1}人目`, order: band.indexOf(id) + 1 } : undefined} />
      <button type="button" className="kv-btn kv-select__back" onClick={onBack} disabled={starting}>戻る</button>
      <HeroRing id={hero?.id ?? null} />

      {limit > 1 && (
        <section className="kv-win kv-select__band" aria-label={`いっしょに行く主人公（${limit}人まで）`}>
          <ol>
            {Array.from({ length: limit }, (_, index) => {
              const id = band[index]
              return (
                <li key={index}>
                  {id === undefined ? <i className="kv-bandslot" aria-hidden="true" /> : (
                    <button type="button" className="kv-bandslot" aria-pressed={id === shown} aria-label={`${index + 1}人目 ${nameOf(id)}`} onClick={() => look(id)}><SeatFace characterId={id} /></button>
                  )}
                </li>
              )
            })}
          </ol>
          <button type="button" className="kv-btn" disabled={starting || !shown || !playable || (!joined && band.length >= limit)}
            onClick={() => shown && setBand(current => current.includes(shown) ? current.filter(id => id !== shown) : [...current, shown])}>
            {joined ? '隊から外す' : '隊に加える'}
          </button>
        </section>
      )}

      <HeroWindow roster={roster} hero={hero} note={playable ? undefined : '準備中'}>
        <footer className="kv-select__go">
          <div className="kv-select__say">
            {error ? <p className="kv-alert" role="alert">{error}</p>
              : force ? <p className="kv-select__overwrite">進行中のランを上書きします</p> : null}
          </div>
          <button type="button" className="kv-btn" onClick={() => setDeckOpen(true)} disabled={!playable || !hero.deck?.length}>
            初期デッキ{playable && hero.deck?.length ? <span>{hero.deck.length}</span> : null}
          </button>
          <button type="button" className="kv-btn kv-btn--key kv-btn--large" onClick={() => void start()} disabled={(!playable && band.length === 0) || starting}>
            {starting ? '支度をしています…' : band.length > 0 ? `${band.length}人で出立` : 'この主人公で出立'}
          </button>
        </footer>
      </HeroWindow>

      {deckOpen && hero && <StartDeck hero={hero} onClose={() => setDeckOpen(false)} />}
    </main>
  )
}
