// src/Client/src/v2/screens/codex/FoePage.tsx
// 図鑑・エネミー（2026-12-29 に「モンスター」から変更）: 左に敵タイプごとの棚（層で絞れる）、真ん中に姿、右に能力と行動のカード。
import { useMemo, useState } from 'react'
import type { BestiaryDto, EnemyTier } from '../../../api/types'
import { CardArtOwnerProvider } from '../../../components/CardArtOwner'
import { useCardCatalog } from '../../../hooks/useCardCatalog'
import { useEnemyCatalog } from '../../../hooks/useEnemyCatalog'
import { actorMetrics, actorSheet } from '../../../presentation/assets'
import { CardFace } from '../../ui/CardFace'
import { DeckShelf } from '../../ui/DeckShelf'
import { PixelHero } from '../../ui/PixelHero'
import { StatLine } from '../../ui/StatLine'
import { NO_FIND, TIER_NAME, UNKNOWN_TIER, countCards, deckIds, foeShelves, foeWords, matches, nicheSprite } from './codexModel'
import { Exhibit } from './Exhibit'
import { FOE_LAYERS, layerNames, type FoeLayer } from './foeLayers'
import { Finder, NoneFound, Shelf } from './Shelf'

/** これより幅のある体は、2 倍で出す（隣の窓に掛からないように）。 */
const WIDE = 104

/** 行動のカードの大きさの上限（頁の幅に 5 枚が並ぶので、ふだんはこれより小さい。押すと大きく出る）。 */
const ACT_SCALE = [1.04, 1.5] as const

const WINDOWLIGHT = { from: 1, color: 'rgba(170, 205, 255, 0.95)' } as const

const tierName = (tier: EnemyTier | null) => (tier ? TIER_NAME[tier] : UNKNOWN_TIER)

export function FoePage({ bestiary }: { bestiary: BestiaryDto }) {
  const { catalog } = useEnemyCatalog()
  const { catalog: cards, names } = useCardCatalog()
  const whole = useMemo(() => foeShelves(bestiary.allKnownEnemyIds, bestiary.encounteredEnemyIds, catalog), [bestiary, catalog])
  const [picked, setPicked] = useState<string | null>(null)
  const [find, setFind] = useState(NO_FIND)
  const [layer, setLayer] = useState<FoeLayer | null>(null)
  const everyone = useMemo(() => whole.flatMap(shelf => shelf.foes), [whole])
  // 絞り込みに出すのは、相手のいる層だけ。
  const layers = FOE_LAYERS.filter(({ id }) => everyone.some(foe => foe.layers.includes(id)))
  // 層で絞った後も、棚は敵タイプごと。
  const shelves = useMemo(() => whole
    .map(({ tier, foes }) => ({
      tier,
      foes: foes.filter(foe => (!layer || foe.layers.includes(layer)) && matches({ known: foe.known, search: foe.enemy ? foeWords(foe.enemy, cards, names) : '' }, find)),
    }))
    .filter(shelf => shelf.foes.length > 0), [cards, find, layer, names, whole])
  const met = everyone.filter(foe => foe.known && foe.enemy)
  const selected = met.find(foe => foe.id === picked) ?? met[0] ?? null
  const enemy = selected?.enemy
  const opening = enemy?.openingActions ?? []
  const deck = deckIds(enemy?.deck)

  return (
    <>
      <nav className="kv-win kv-rack" aria-label="エネミー">
        <Finder label="エネミー" find={find} onChange={setFind}>
          {layers.length > 0 && (
            <div className="kv-toggle" role="group" aria-label="層で絞る">
              {layers.map(({ id, label }) => (
                <button key={id} type="button" aria-pressed={layer === id} onClick={() => setLayer(layer === id ? null : id)}>{label}</button>
              ))}
            </div>
          )}
        </Finder>
        <div className="kv-rack__inner kv-scroll">
          {shelves.length === 0 && <NoneFound />}
          {shelves.map(({ tier, foes }) => (
            <section key={tier ?? 'unknown'} aria-label={tierName(tier)}>
              <h2 className="kv-rack__name" data-tier={tier ?? undefined}>{tierName(tier)}<small>{foes.filter(foe => foe.known).length}/{foes.length}</small></h2>
              <div className="kv-rack__row">
                {foes.map(foe => (
                  // まだ出会っていない相手は、同じ絵の黒い影（同じ位置・同じ大きさ）。カタログに無い相手だけ「？」。
                  <Shelf key={foe.id} name={foe.enemy?.name ?? foe.id} known={foe.known && foe.enemy !== null} shadow={foe.enemy !== null} selected={foe.id === selected?.id}
                    tone={foe.enemy?.tier === 'Boss' ? 'boss' : foe.enemy?.tier === 'Elite' ? 'elite' : undefined} onPick={() => setPicked(foe.id)}>
                    <img src={actorSheet('enemies', foe.enemy?.imageId ?? foe.id)} alt="" draggable={false} loading="lazy"
                      style={nicheSprite(actorMetrics('enemies', foe.enemy?.imageId ?? foe.id))} />
                  </Shelf>
                ))}
              </div>
            </section>
          ))}
        </div>
      </nav>
      {enemy ? (
        <>
          <Exhibit id={enemy.id}>
            <PixelHero kind="enemies" id={enemy.imageId ?? enemy.id} scale={(actorMetrics('enemies', enemy.imageId ?? enemy.id)?.footprint ?? 70) > WIDE ? 2 : 3} rim={WINDOWLIGHT} summon />
          </Exhibit>
          <section className="kv-win kv-codexpage kv-foe" aria-live="polite">
            <header className="kv-select__head">
              <h2 className="kv-select__name">{enemy.name}</h2>
              <span className="kv-select__class">{layerNames(selected?.layers ?? [])}</span>
              {enemy.tier && <span className="kv-chip" data-tier={enemy.tier}>{TIER_NAME[enemy.tier]}</span>}
            </header>
            <p className="kv-select__desc">{enemy.description?.trim() || '説明はまだありません。'}</p>
            <StatLine hp={enemy.hp} attack={enemy.attack} defense={enemy.defense} energy={enemy.energyPerTurn} draw={enemy.drawPerTurn} />
            <CardArtOwnerProvider owner={enemy.imageId ? { kind: 'enemies', imageId: enemy.imageId } : null}>
              <div className="kv-foe__acts kv-scroll" key={enemy.id}>
                {opening.length > 0 && (
                  <section aria-label="登場時行動">
                    <h3>登場時行動</h3>
                    <DeckShelf most={ACT_SCALE}>{scale => opening.map((id, index) => <CardFace key={index} cardId={id} scale={scale} />)}</DeckShelf>
                  </section>
                )}
                <section aria-label="行動デッキ">
                  <h3>行動デッキ<small>{deck.length}枚</small></h3>
                  <DeckShelf most={ACT_SCALE}>
                    {scale => countCards(deck).map(({ id, count }) => (
                      <div key={id} className="kv-foe__card">
                        <CardFace cardId={id} scale={scale} />
                        {count > 1 && <b aria-label={`${count}枚`}>×{count}</b>}
                      </div>
                    ))}
                  </DeckShelf>
                </section>
              </div>
            </CardArtOwnerProvider>
          </section>
        </>
      ) : <p className="kv-win kv-codexpage kv-codex__nothing">まだ何にも出会っていません。旅で戦った相手が、ここに記されます。</p>}
    </>
  )
}
