// src/Client/src/v2/screens/SelectScreen.tsx
// キャラクター選択。左に全員の顔絵、真ん中の妖精の輪に選んだ人が現れ、右の窓に説明と能力。
// 何人かで行けるサーバーでは、下にチームの札が出る（右の端が先頭。加えなければ、見ている 1 人で行く）。
import { useEffect, useRef, useState } from 'react'
import { fetchPartyLimit } from '../../api/party'
import { startNewRun } from '../../api/runs'
import { canCarry, isCarryConflict, startRunCarrying } from '../../api/summonCarry'
import type { RunSnapshotDto } from '../../api/types'
import { useAccount } from '../../context/AccountContext'
import { useBackKey } from '../ui/useBackKey'
import { usePlace } from '../world/world'
import { CarrySheet, CarrySlot } from './CarrySlot'
import { HeroRing, HeroShelf, HeroWindow, StartDeck } from './HeroPick'
import { TeamRow } from './TeamRow'
import { useRoster } from './useRoster'
import { useSummonCarry } from './useSummonCarry'

type Props = {
  force: boolean
  onStarted: (snapshot: RunSnapshotDto) => void
  onBack: () => void
}

export function SelectScreen({ force, onStarted, onBack }: Props) {
  const { accountId } = useAccount()
  const roster = useRoster()
  const [picked, setPicked] = useState<string | null>(null)
  /** 1 つの旅に、いっしょに行ける人数（サーバーの設定）と、チームの並び（先頭から）。 */
  const [limit, setLimit] = useState(1)
  const [team, setTeam] = useState<readonly string[]>([])
  const [deckOpen, setDeckOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const startingRef = useRef(false)
  /** 持ち込むサモンカード（1 枚まで。api/summonCarry.ts。サーバーの合図が無い間は、開発サーバーでだけ画面が出る）。 */
  const { offer: carry, refresh: refreshCarry } = useSummonCarry(accountId)
  const [carried, setCarried] = useState<string | null>(null)
  const [carryOpen, setCarryOpen] = useState(false)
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
  const joined = shown !== null && team.includes(shown)

  async function start() {
    if (!accountId || !hero || (!playable && team.length === 0) || startingRef.current) return
    startingRef.current = true
    setStarting(true)
    setError(null)
    try {
      const members = team.length > 0 ? [...team] : [hero.id]
      // 持ち込む 1 枚を送るのは、サーバーが受け付ける時だけ（選んでいなければ、今までどおりの頼み方）。
      onStarted(carry?.link === 'connected' && carried
        ? await startRunCarrying(accountId, force, members, carried)
        : await startNewRun(accountId, force, members))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ランを開始できませんでした。')
      // 「もう持っていない・使った後」と断られたら、一覧を取り直す。選んでいた札がもう持ち込めなければ、外す（サーバーの文は出したまま）。
      if (isCarryConflict(caught)) {
        const latest = await refreshCarry()
        if (latest !== undefined) setCarried(current => current && canCarry(latest, current) ? current : null)
      }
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
      {/* 左上に「戻る」と題を並べる。下の段は、チームの札が左の端から使う。 */}
      <header className="kv-select__top">
        <button type="button" className="kv-btn kv-select__back" onClick={onBack} disabled={starting}>戻る</button>
        <h1 className="kv-ribbon kv-select__title">キャラクター選択</h1>
      </header>
      <HeroShelf groups={roster.groups} shown={shown} onPick={look} disabled={starting}
        tagOf={id => team.includes(id) ? { label: `${team.indexOf(id) + 1}人目`, order: team.indexOf(id) + 1 } : undefined} />
      <HeroRing id={hero?.id ?? null} />

      {limit > 1 && (
        <section className="kv-win kv-select__band" aria-label={`チーム（${limit}人まで）`}>
          <button type="button" className="kv-btn" disabled={starting || !shown || !playable || (!joined && team.length >= limit)}
            onClick={() => shown && setTeam(current => current.includes(shown) ? current.filter(id => id !== shown) : [...current, shown])}>
            {joined ? 'チームから外す' : 'チームに加える'}
          </button>
          <TeamRow limit={limit} team={team} shown={shown} disabled={starting} nameOf={id => roster.heroes?.[id]?.name ?? id} onLook={look} onArrange={setTeam} />
        </section>
      )}

      <HeroWindow roster={roster} hero={hero} onDeck={() => setDeckOpen(true)} guide>
        <footer className="kv-select__go">
          <div className="kv-select__say">
            {error ? <p className="kv-alert" role="alert">{error}</p>
              : force ? <p className="kv-select__overwrite">進行中のランを上書きします</p> : null}
            <CarrySlot offer={carry} picked={carried} onOpen={() => setCarryOpen(true)} disabled={starting} quiet={error !== null || force} />
          </div>
          <button type="button" className="kv-btn kv-btn--key kv-btn--large" onClick={() => void start()} disabled={(!playable && team.length === 0) || starting}>
            {starting ? '開始しています…' : 'ゲームを開始する'}
          </button>
        </footer>
      </HeroWindow>

      {deckOpen && hero && <StartDeck hero={hero} onClose={() => setDeckOpen(false)} />}
      {carryOpen && carry && (
        <CarrySheet offer={carry} picked={carried} extra={team.length > 1 ? '札は、先頭のキャラクターのデッキに入ります。' : null}
          onClose={() => setCarryOpen(false)} onPick={(cardId) => { setCarried(cardId); setCarryOpen(false) }} />
      )}
    </main>
  )
}
