import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchCharacterCatalog, getCardCatalog } from '../api/catalog'
import type { CardCatalog, CharacterCatalog, CharacterClass } from '../api/catalog'
import { startNewRun } from '../api/runs'
import { fetchPartyLimit } from '../api/party'
import type { RunSnapshotDto } from '../api/types'
import { Button } from '../components/Button'
import { DeckListModal } from '../components/DeckListModal'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import {
  DEFAULT_CHARACTER_PORTRAIT,
  resolveCharacterPortrait,
} from '../presentation/playableCharacterVisuals'
import { portraitHd } from '../presentation/assets'
import { CharacterTile } from './AchievementsScreen'
import type { BestiaryCharacterDto } from '../api/types'
import './AchievementsScreen.css'
import './CharacterPickScreen.css'

const CHARACTER_CLASSES: Array<{ id: CharacterClass; label: string }> = [
  { id: 'Striker', label: 'ストライカー' },
  { id: 'Guardian', label: 'ガーディアン' },
  { id: 'Tactician', label: 'タクティシャン' },
  { id: 'Enhancer', label: 'エンハンサー' },
]

type Props = {
  tutorial?: never
  accountId: string
  force: boolean
  /** 選べる人数（1〜4）。渡さない時はサーバーの設定を聞く（聞けるまでは 1 人）。 */
  selectionLimit?: number
  onStarted: (snapshot: RunSnapshotDto) => void
  onBack: () => void
} | {
  tutorial: { heroId: string; onSelect: () => void; onStart: () => void; onSkip: () => void }
  onBack: () => void
}

export function CharacterPickScreen(props: Props) {
  const { tutorial, onBack } = props
  const selectionLimitProp = tutorial ? 1 : props.selectionLimit
  const practiceId = tutorial?.heroId
  const [characters, setCharacters] = useState<CharacterCatalog | null>(null)
  const [cards, setCards] = useState<CardCatalog | null>(null)
  const [activeClass, setActiveClass] = useState<CharacterClass>('Striker')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [starting, setStarting] = useState(false)
  const [deckPreviewCharacterId, setDeckPreviewCharacterId] = useState<string | null>(null)
  const startingRef = useRef(false)
  const [serverLimit, setServerLimit] = useState(1)
  const selectionLimit = selectionLimitProp ?? serverLimit

  useEffect(() => {
    if (selectionLimitProp !== undefined) return
    let cancelled = false
    void fetchPartyLimit().then(limit => { if (!cancelled) setServerLimit(limit) })
    return () => { cancelled = true }
  }, [selectionLimitProp])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    Promise.all([fetchCharacterCatalog(), getCardCatalog()])
      .then(([characterCatalog, cardCatalog]) => {
        if (cancelled) return
        // 共通キャッシュは書き換えず、練習の一覧だけ先頭につかさを出す。
        if (practiceId) {
          const hero = characterCatalog[practiceId]
          if (!hero) throw new Error()
          setCharacters({ ...characterCatalog, [practiceId]: { ...hero, hidden: false, releaseWave: 0 } })
        } else setCharacters(characterCatalog)
        setCards(cardCatalog)
      })
      .catch(() => {
        if (cancelled) return
        setLoadError('キャラクターデータを読み込めませんでした。')
      })
    return () => { cancelled = true }
  }, [reloadKey, practiceId])

  const visibleCharacters = useMemo(() => Object.values(characters ?? {})
    .filter(character => !character.hidden && (character.characterClass ?? 'Striker') === activeClass)
    // 並びは実装の陣の順（同じ陣の中はサーバーが返す順 = ID 順）。2026-12-04〜。
    .sort((left, right) => (left.releaseWave ?? 1) - (right.releaseWave ?? 1)),
  [activeClass, characters])

  const ready = tutorial ? selectedIds[0] === practiceId : selectedIds.length > 0

  function toggleCharacter(id: string) {
    if (startingRef.current) return
    if (characters?.[id]?.playable === false) return
    if (tutorial && id === practiceId && !ready) tutorial.onSelect()
    setStartError(null)
    setSelectedIds(previous => {
      if (previous.includes(id)) return previous.filter(selectedId => selectedId !== id)
      if (selectionLimit === 1) return [id]
      if (previous.length >= selectionLimit) return previous
      return [...previous, id]
    })
  }

  async function handleStart() {
    if (startingRef.current || !ready) return
    if (tutorial) return tutorial.onStart()
    startingRef.current = true
    setStarting(true)
    setStartError(null)
    try {
      const snapshot = await startNewRun(props.accountId, props.force, selectedIds)
      props.onStarted(snapshot)
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'ランを開始できませんでした。')
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  return (
    <main className="character-pick">
      <div className="character-pick__pattern" aria-hidden="true" />
      <header className="character-pick__header">
        <div>
          <p className="character-pick__eyebrow">PARTY FORMATION</p>
          <h1>キャラクター選択</h1>
          <p className="character-pick__lead" aria-live={tutorial ? 'polite' : undefined}>
            {tutorial
              ? ready ? '「このキャラクターで開始」を押して、マップへ進もう。'
                : '「ストライカー」の「歌言つかさ」を選ぼう。ほかのキャラクターの特徴や初期デッキも確認できるよ。'
              : '今回の冒険に参加するキャラクターを選択してください。'}
          </p>
        </div>
        <div className="character-pick__header-actions">
          {!tutorial && props.force && <span className="character-pick__overwrite">進行中のランを上書き</span>}
          {tutorial && <Button variant="secondary" disabled={!ready} onClick={tutorial.onSkip}>戦闘までスキップ</Button>}
          <Button variant="secondary" onClick={onBack} disabled={starting}>{tutorial ? '終了' : '戻る'}</Button>
        </div>
      </header>

      <nav className="character-pick__tabs" aria-label="クラス" role="tablist">
        {CHARACTER_CLASSES.map(characterClass => (
          <button
            key={characterClass.id}
            type="button"
            role="tab"
            aria-selected={activeClass === characterClass.id}
            className={`character-pick__tab character-pick__tab--${characterClass.id.toLowerCase()}`}
            onClick={() => setActiveClass(characterClass.id)}
            disabled={starting}
          >
            {characterClass.label}
            <span>{Object.values(characters ?? {}).filter(character =>
              !character.hidden && (character.characterClass ?? 'Striker') === characterClass.id).length}</span>
          </button>
        ))}
      </nav>

      <section className="character-pick__body" aria-live="polite">
        {loadError ? (
          <div className="character-pick__state" role="alert">
            <p>{loadError}</p>
            <Button onClick={() => {
              setCharacters(null)
              setCards(null)
              setReloadKey(value => value + 1)
            }}>再試行</Button>
          </div>
        ) : characters === null || cards === null ? (
          <div className="character-pick__state">
            <span className="character-pick__loading-mark" aria-hidden="true">◆</span>
            <p>キャラクターを読み込み中…</p>
          </div>
        ) : visibleCharacters.length === 0 ? (
          <div className="character-pick__state character-pick__state--empty">
            <strong>{classLabel(activeClass)}</strong>
            <p>このクラスのキャラクターはまだ実装されていません。</p>
          </div>
        ) : (
          // 表示はアーカイブ（実績画面）のキャラクター枠と同じ。枠を押すと選択、もう一度で解除。
          <div className="achievements__scroll character-pick__scroll">
            <div className="achievements__character-grid">
              {visibleCharacters.map(character => {
                const order = selectedIds.indexOf(character.id)
                const selected = order >= 0
                // 準備中のキャラ（まだ遊べないクラス）: 見せるだけで、選べない。
                const playable = character.playable !== false
                if (!playable) {
                  return (
                    <div
                      key={character.id}
                      className="character-pick__tile is-unavailable"
                      aria-disabled="true"
                      aria-label={`${character.name}（準備中・選択できません）`}
                    >
                      <CharacterTile
                        character={toArchiveCharacter(character)}
                        cardNames={cardNames(cards)}
                        onOpenDeck={() => {}}
                      />
                      <span className="character-pick__tile-mark" aria-hidden="true">準備中</span>
                    </div>
                  )
                }
                return (
                  <div
                    key={character.id}
                    role="button"
                    tabIndex={0}
                    data-practice={character.id === practiceId || undefined}
                    data-audio-ui={character.id === practiceId && !selected ? 'off' : undefined}
                    aria-pressed={selected}
                    aria-label={`${character.name}を${selected ? '選択解除' : '選択'}`}
                    className={`character-pick__tile${selected ? ' is-selected' : ''}`}
                    onClick={(event) => {
                      // 枠の中のボタン（初期デッキの確認など）は、それぞれの操作に任せる。
                      if ((event.target as HTMLElement).closest('button')) return
                      if (!starting) toggleCharacter(character.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        if (!starting) toggleCharacter(character.id)
                      }
                    }}
                  >
                    <CharacterTile
                      character={toArchiveCharacter(character)}
                      cardNames={cardNames(cards)}
                      onOpenDeck={() => setDeckPreviewCharacterId(character.id)}
                    />
                    <span className="character-pick__tile-mark" aria-hidden="true">{selected ? (selectionLimit > 1 ? `${order + 1} 人目` : '選択中') : '選択する'}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>

      <footer className="character-pick__footer">
        <div>
          <span>選択人数</span>
          <strong>{selectedIds.length}/{selectionLimit}</strong>
          {selectedIds.length > 0 && characters && (
            <span className="character-pick__party-preview">
              {selectedIds.map(id => (
                <span key={id} className="character-pick__party-member">
                  <img
                    src={portraitHd(id).src}
                    data-hd={portraitHd(id).hd ? '' : undefined}
                    alt=""
                    draggable={false}
                    onError={(event) => {
                      event.currentTarget.onerror = null
                      event.currentTarget.removeAttribute('data-hd')
                      event.currentTarget.src = resolveCharacterPortrait(id) ?? DEFAULT_CHARACTER_PORTRAIT
                    }}
                  />
                  {characters[id]?.name ?? id}
                </span>
              ))}
            </span>
          )}
        </div>
        <div className="character-pick__start-area">
          {startError && <p role="alert">{startError}</p>}
          <Button
            data-audio-ui={tutorial ? 'off' : undefined}
            onClick={() => void handleStart()}
            disabled={!ready || starting}
          >
            {starting ? '冒険を準備中…' : selectedIds.length > 1 ? `この ${selectedIds.length} 人で開始` : 'このキャラクターで開始'}
          </Button>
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

/** キャラクターの定義を、アーカイブのキャラクター枠と同じ形にする（選択画面では全員表示する）。 */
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

function classLabel(characterClass: CharacterClass): string {
  return CHARACTER_CLASSES.find(entry => entry.id === characterClass)?.label ?? characterClass
}

