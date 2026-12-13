import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchCharacterCatalog, getCardCatalog } from '../api/catalog'
import type { CardCatalog, CharacterCatalog } from '../api/catalog'
import { leaveRoom, setRoomCharacter, setRoomReady, startRoom } from '../api/rooms'
import type { BestiaryCharacterDto, RoomDto } from '../api/types'
import { Button } from '../components/Button'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { DeckListModal } from '../components/DeckListModal'
import { useRoom } from '../room/RoomContext'
import { CharacterTile } from './AchievementsScreen'
import './AchievementsScreen.css'
import './CharacterPickScreen.css'
import './RoomLobbyScreen.css'

/**
 * ルームのロビー: 番号を伝えて集まり、各自が自分のキャラを 1 人選んで「準備できた」を押す。
 * ホストが「開始」を押すと、全員のランが始まる（2 人以上で全員が準備できた時だけ）。
 * 席の状態は RoomContext が持つ（サーバーの知らせで取り直す）。
 */

type Props = {
  accountId: string
  /** ランが始まった（自分が開始した・ホストが開始した）。 */
  onStarted: () => void
  /** 自分でルームを出た。 */
  onLeft: () => void
}

export function RoomLobbyScreen({ accountId, onStarted, onLeft }: Props) {
  const { room, setRoom, connectionState } = useRoom()
  const [characters, setCharacters] = useState<CharacterCatalog | null>(null)
  const [cards, setCards] = useState<CardCatalog | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copyHint, setCopyHint] = useState('')
  const copyTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copyTimer.current), [])
  const [deckPreviewCharacterId, setDeckPreviewCharacterId] = useState<string | null>(null)
  const startedRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchCharacterCatalog(), getCardCatalog()])
      .then(([characterCatalog, cardCatalog]) => {
        if (cancelled) return
        setCharacters(characterCatalog)
        setCards(cardCatalog)
      })
      .catch(() => { if (!cancelled) setLoadError('キャラクターデータを読み込めませんでした。') })
    return () => { cancelled = true }
  }, [])

  // ランが始まったら（ホストが開始した知らせで取り直した時も）ランの画面へ。
  useEffect(() => {
    if (room?.phase !== 'InRun' || startedRef.current) return
    startedRef.current = true
    onStarted()
  }, [onStarted, room?.phase])

  const mySeat = room?.seats.find(seat => seat.memberId === room.myMemberId) ?? null
  const isHost = !!room && room.hostAccountId.toLowerCase() === (mySeat?.accountId ?? accountId).toLowerCase()
  const everyoneReady = !!room && room.seats.every(seat => seat.ready && seat.characterId)
  const canStart = isHost && !!room && room.seats.length >= 2 && everyoneReady

  function readyHint() {
    if (!room || !mySeat) return '席を確認しています。'
    if (!mySeat.characterId) return '自分のキャラクターを選んでください。'
    if (!mySeat.ready) return '選択を終えたら「準備できた」を押してください。'
    if (room.seats.length < 2) return '2 人以上で開始できます。'
    const offline = room.seats.filter(seat => !seat.connected).length
    if (offline > 0) return `切断中の参加者が ${offline} 人います。`
    const choosing = room.seats.filter(seat => !seat.characterId).length
    if (choosing > 0) return `あと ${choosing} 人がキャラクターを選択中です。`
    if (!everyoneReady) return `あと ${room.seats.filter(seat => !seat.ready).length} 人の準備を待っています。`
    return isHost ? '全員の準備ができました。開始できます。' : 'ホストの開始を待っています。'
  }

  const pickable = useMemo(() => Object.values(characters ?? {})
    .filter(character => !character.hidden && character.playable !== false)
    .sort((left, right) => (left.releaseWave ?? 1) - (right.releaseWave ?? 1)),
  [characters])

  async function run(action: () => Promise<RoomDto | void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const updated = await action()
      if (updated) setRoom(updated)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '操作できませんでした。')
    } finally {
      setBusy(false)
    }
  }

  function toggleCharacter(id: string) {
    if (!mySeat || mySeat.ready) return
    void run(() => setRoomCharacter(accountId, mySeat.characterId === id ? null : id))
  }

  async function copyCode() {
    if (!room) return
    try {
      await navigator.clipboard.writeText(room.code)
      setCopyHint('コピーしました')
    } catch {
      setCopyHint('コピーできません。番号を直接伝えてください。')
    }
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopyHint(''), 3000)
  }

  async function leave() {
    if (busy) return
    setBusy(true)
    try {
      await leaveRoom(accountId)
    } catch {
      // 出られなくても（もう席が無い等）、メニューへ戻す。
    } finally {
      setBusy(false)
    }
    onLeft()
  }

  return (
    <main className="character-pick room-lobby">
      <div className="character-pick__pattern" aria-hidden="true" />
      <header className="character-pick__header">
        <div>
          <p className="character-pick__eyebrow">ROOM LOBBY</p>
          <h1>ルーム</h1>
          <p className="character-pick__lead">
            番号を伝えて集まり、自分のキャラクターを 1 人選んで「準備できた」を押してください。
          </p>
        </div>
        <div className="character-pick__header-actions">
          {connectionState !== 'connected' && (
            <span className="room-lobby__connection" role="status">
              {connectionState === 'connecting' ? '接続中…' : '再接続中…'}
            </span>
          )}
          {isHost && <span className="room-lobby__leave-note">出るとルームは解散します。</span>}
          <Button variant="secondary" onClick={() => void leave()} disabled={busy}>出る</Button>
        </div>
      </header>

      <section className="room-lobby__body">
        <aside className="room-lobby__side">
          <div className="room-lobby__code-box">
            <span className="room-lobby__code-label">ルーム番号</span>
            <button
              type="button"
              className="room-lobby__code"
              onClick={() => void copyCode()}
              aria-label={room ? `ルーム番号 ${room.code} をコピー` : 'ルーム番号'}
              title="押すとコピー"
            >
              {room?.code ?? '------'}
            </button>
            <span className="room-lobby__code-hint" aria-live="polite">
              {copyHint || '押すとコピー'}
            </span>
          </div>

          <ul className="room-lobby__seats" aria-label="席">
            {(room?.seats ?? []).map(seat => {
              const host = !!room && seat.accountId.toLowerCase() === room.hostAccountId.toLowerCase()
              const mine = seat.memberId === room?.myMemberId
              return (
                <li key={seat.memberId} className={`room-lobby__seat${mine ? ' is-mine' : ''}`}>
                  <span className="room-lobby__seat-name">
                    <strong>{seat.accountId}</strong>
                    {host && <span className="room-lobby__badge room-lobby__badge--host">ホスト</span>}
                    {mine && <span className="room-lobby__badge">あなた</span>}
                    {!seat.connected && <span className="room-lobby__badge room-lobby__badge--away">切断中</span>}
                  </span>
                  <span className="room-lobby__seat-character">
                    {seat.characterId ? (characters?.[seat.characterId]?.name ?? '…') : 'キャラ未選択'}
                  </span>
                  <span className={`room-lobby__seat-ready${seat.ready ? ' is-ready' : ''}`}>
                    {seat.ready ? '準備OK' : '準備中'}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="room-lobby__count">{room?.seats.length ?? 0} / 4 人</p>
        </aside>

        <div className="room-lobby__characters" aria-live="polite">
          {loadError ? (
            <div className="character-pick__state" role="alert"><p>{loadError}</p></div>
          ) : characters === null || cards === null ? (
            <div className="character-pick__state"><p>キャラクターを読み込み中…</p></div>
          ) : (
            <div className="achievements__scroll character-pick__scroll">
              <div className="achievements__character-grid">
                {pickable.map(character => {
                  const owner = room?.seats.find(seat =>
                    seat.characterId === character.id && seat.memberId !== room.myMemberId)
                  const selected = mySeat?.characterId === character.id
                  const tile = (
                    <CharacterTile
                      character={toArchiveCharacter(character)}
                      cardNames={cardNames(cards)}
                      onOpenDeck={() => setDeckPreviewCharacterId(character.id)}
                    />
                  )
                  if (owner) {
                    return (
                      <div
                        key={character.id}
                        className="character-pick__tile is-unavailable"
                        aria-disabled="true"
                        aria-label={`${character.name}（${owner.accountId} が選択中）`}
                      >
                        {tile}
                        <span className="character-pick__tile-mark" aria-hidden="true">{owner.accountId} が選択中</span>
                      </div>
                    )
                  }
                  const locked = busy || !!mySeat?.ready
                  return (
                    <div
                      key={character.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected}
                      aria-disabled={locked || undefined}
                      aria-label={`${character.name}を${selected ? '選択解除' : '選択'}`}
                      className={`character-pick__tile${selected ? ' is-selected' : ''}`}
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('button')) return
                        if (!locked) toggleCharacter(character.id)
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          if (!locked) toggleCharacter(character.id)
                        }
                      }}
                    >
                      {tile}
                      <span className="character-pick__tile-mark" aria-hidden="true">{selected ? '選択中' : '選択する'}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      <footer className="character-pick__footer">
        <div>
          {error && <p className="room-lobby__error" role="alert">{error}</p>}
          {!error && <span role="status">{readyHint()}</span>}
        </div>
        <div className="character-pick__start-area">
          <Button
            variant={mySeat?.ready ? 'secondary' : undefined}
            onClick={() => void run(() => setRoomReady(accountId, !mySeat?.ready))}
            disabled={busy || !mySeat?.characterId}
          >
            {mySeat?.ready ? '準備を取り消す' : '準備できた'}
          </Button>
          {isHost && (
            <Button onClick={() => void run(() => startRoom(accountId))} disabled={busy || !canStart}>
              開始
            </Button>
          )}
        </div>
      </footer>

      {deckPreviewCharacterId && characters?.[deckPreviewCharacterId] && cards ? (
        <CardArtHeroProvider heroId={deckPreviewCharacterId}>
          <DeckListModal
            title={`${characters[deckPreviewCharacterId].name}の初期デッキ (${characters[deckPreviewCharacterId].deck?.length ?? 0}枚)`}
            cardIds={characters[deckPreviewCharacterId].deck ?? []}
            catalog={cards}
            onClose={() => setDeckPreviewCharacterId(null)}
          />
        </CardArtHeroProvider>
      ) : null}
    </main>
  )
}

/** キャラクターの定義を、アーカイブのキャラクター枠と同じ形にする。 */
function toArchiveCharacter(character: CharacterCatalog[string]): BestiaryCharacterDto {
  const skills = character.skills ?? []
  const actions = [
    ...skills.filter(skill => skill.id === 'tactical').map(skill => ({ ...skill, category: '戦技' })),
    ...skills.filter(skill => skill.id === 'ultimate').map(skill => ({ ...skill, category: '奥義' })),
  ].map(skill => ({
    category: skill.category,
    name: skill.name,
    description: skill.description,
    energyCost: skill.energyCost,
    comboGaugeCost: skill.comboGaugeCost,
  }))
  return {
    id: character.id,
    name: character.name,
    kind: 'player',
    maxHp: character.maxHp,
    imageId: null,
    heightTier: 0,
    lifetimeTurns: null,
    isDiscovered: true,
    description: character.description?.trim() || 'キャラクター説明は未設定です。',
    traitDescription: character.traitDescription ?? '',
    traitName: character.traitName ?? null,
    traitEffects: character.traitEffects ?? null,
    actions,
    summonCards: [],
    characterClass: character.characterClass ?? 'Striker',
    deck: character.deck ?? [],
    energyPerTurn: character.energyPerTurn,
    drawPerTurn: character.drawPerTurn,
    attack: character.attack,
    defense: character.defense,
    playable: character.playable !== false,
  }
}

function cardNames(catalog: CardCatalog): Record<string, string> {
  return Object.fromEntries(Object.entries(catalog).map(([id, entry]) => [id, entry.displayName ?? entry.name]))
}
