// src/Client/src/v2/battle/layers.tsx
// 戦場に重ねる物: カードを選ぶ窓・山の一覧・幕（戦いの始まり、ターンの切り替わり、勝ち負け）・レジェンダリーの名乗り。
// 戦技と奥義の名乗りは Cutins.tsx。
import { useMemo, useState, type CSSProperties } from 'react'
import type { BattleStateDto, TileKind } from '../../api/types'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { cardDisplay } from '../../components/cardDisplay'
import { usePresentationSettings } from '../../presentation'
import type { HandCardDemo } from '../../screens/BattleScreen'
import { toHandCardDemo, toReplayCardDemo } from '../../screens/battleScreen/dtoAdapter'
import { findPrimaryParticipant } from '../../screens/battleScreen/participantPresentation'
import { paintBand, paintRays, type Band } from '../fx/bandPaint'
import { MagicCircle } from '../fx/MagicCircle'
import { PaintLoop, type Painter } from '../fx/PaintLoop'
import { SpeedBand } from '../fx/SpeedBand'
import { DeckShelf } from '../ui/DeckShelf'
import type { HeroTheme } from '../ui/heroThemes'
import { Sheet } from '../ui/kv'
import { Typed } from '../ui/Typed'
import { BattleCardFace } from './BattleCardFace'
import { choiceCards, choiceTitle, choiceWord, encounterLine, foeBands, toggleChoice, type FoeBand } from './battleModel'
import type { Banner } from './director'
import { plannedText, savedRecord, savedText } from './keeps'
import { centerPose, VICTORY_RADIUS, victorySpot, type Size } from './layout'

// ---------------------------------------------------------------- カードを選ぶ窓

/** 効果で選ぶカードを決める。選び終えるまで閉じられない（戦場を見るために、一時だけ隠せる）。 */
export function ChoiceLayer({ state, busy, onConfirm }: { state: BattleStateDto; busy: boolean; onConfirm: (ids: string[]) => void }) {
  const { catalog } = useCardCatalog()
  const [selected, setSelected] = useState<string[]>([])
  const [peeking, setPeeking] = useState(false)
  const pending = state.pendingCardPlay
  if (!pending) return null
  const { choice } = pending
  if (peeking) {
    return <button type="button" className="kv-btn kv-btn--key kv-peekback" onClick={() => setPeeking(false)}>カードを選ぶ画面に戻る</button>
  }
  const cards = choiceCards(state, findPrimaryParticipant(state))
  return (
    <Sheet title={choiceTitle(choice)} modal className="kv-choose">
      <button type="button" className="kv-btn kv-btn--small kv-btn--ghost kv-sheet__close" onClick={() => setPeeking(true)}>戦場を見る</button>
      <DeckShelf most={[1.5, 1.5]} count={cards.length} className="kv-scroll kv-choose__grid">
        {scale => cards.map(({ card, selectable }) => {
          const demo = toHandCardDemo(card, catalog, Number.MAX_SAFE_INTEGER)
          return (
            <BattleCardFace key={card.instanceId} demo={demo} scale={scale} instanceId={card.instanceId} disabled={!selectable}
              pressed={selected.includes(card.instanceId)}
              onPick={() => { if (!busy) setSelected(current => toggleChoice(current, card.instanceId, choice.count)) }} />
          )
        })}
      </DeckShelf>
      <div className="kv-choose__foot">
        <span className="kv-muted">{choice.count}枚選んでください。</span>
        <span className="kv-num">{selected.length}／{choice.count} 枚</span>
        <button type="button" className="kv-btn kv-btn--key" disabled={busy || selected.length !== choice.count} onClick={() => onConfirm(selected)}>
          {choiceWord(choice)}
        </button>
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- 山の一覧

export type PileTab = 'draw' | 'discard' | 'exhaust' | 'powers' | 'history' | 'saved'

const TABS: readonly { id: PileTab; label: string; empty: string; note?: string }[] = [
  { id: 'draw', label: '山札', empty: '山札にカードはありません。', note: '並びは名前の順です。引く順番は分かりません。' },
  { id: 'discard', label: '捨札', empty: '捨札にカードはありません。' },
  { id: 'exhaust', label: '除外', empty: '除外されたカードはありません。' },
  { id: 'powers', label: 'アーツ', empty: '効果が続いているアーツはありません。' },
  { id: 'history', label: '使用履歴', empty: 'このターンは、まだカードを使っていません。', note: 'このターンに使った順に並んでいます。' },
  { id: 'saved', label: '保存', empty: '保存した攻撃はありません。' },
]

export function PileViewer({ state, tab, onTab, onClose }: { state: BattleStateDto; tab: PileTab; onTab: (tab: PileTab) => void; onClose: () => void }) {
  const { catalog } = useCardCatalog()
  const record = savedRecord(state)
  const cards = useMemo<{ key: string; demo: HandCardDemo }[]>(() => {
    if (tab === 'history' || tab === 'saved') {
      const played = tab === 'history' ? state.playHistoryThisTurn : savedRecord(state)?.cards
      return (played ?? []).map(entry => ({ key: String(entry.playSequence), demo: toReplayCardDemo(entry.card, catalog) }))
    }
    const source = tab === 'draw' ? state.drawPile : tab === 'discard' ? state.discardPile : tab === 'exhaust' ? state.exhaustPile : state.powerCards
    const list = source.map((card, index) => ({ key: `${card.instanceId}:${index}`, demo: toHandCardDemo(card, catalog, Number.MAX_SAFE_INTEGER) }))
    // 山札の順番は隠された情報なので、名前の順に並べ替えて見せる。
    return tab === 'draw' ? list.sort((a, b) => a.demo.name.localeCompare(b.demo.name, 'ja')) : list
  }, [catalog, state, tab])
  const counts: Readonly<Record<PileTab, number>> = {
    draw: state.drawPile.length, discard: state.discardPile.length, exhaust: state.exhaustPile.length,
    powers: state.powerCards.length, history: state.playHistoryThisTurn?.length ?? 0, saved: record?.cards.length ?? 0,
  }
  const current = TABS.find(entry => entry.id === tab) ?? TABS[0]
  const note = tab !== 'saved' ? current.note : record && <>{savedText(record)}<br />{plannedText(record)}</>
  return (
    <Sheet title={current.label} onClose={onClose} className="kv-bag">
      <div className="kv-bag__bar">
        <div className="kv-toggle" role="tablist" aria-label="カードの置き場">
          {TABS.filter(entry => entry.id !== 'saved' || record || tab === 'saved').map(entry => (
            <button key={entry.id} type="button" role="tab" aria-selected={entry.id === tab} onClick={() => onTab(entry.id)}>{entry.label} {counts[entry.id]}</button>
          ))}
        </div>
        {note && counts[tab] > 0 && <span className="kv-muted kv-bag__note">{note}</span>}
      </div>
      <DeckShelf most={[1.54, 1.9]} className="kv-scroll">
        {scale => cards.length === 0 ? <p className="kv-muted">{current.empty}</p> : cards.map(({ key, demo }) => <BattleCardFace key={key} demo={demo} scale={scale} />)}
      </DeckShelf>
    </Sheet>
  )
}

// ---------------------------------------------------------------- 幕

/** 帯の 1 ドット（舞台の px）。勢いを出すため、ほかの絵より荒く打つ。 */
const BAND_DOT = 4
const RANK: Readonly<Partial<Record<TileKind, { label: string; tone: 'gold' | 'ruby' }>>> = {
  Elite: { label: '強敵', tone: 'gold' }, Boss: { label: 'ボス', tone: 'ruby' },
}

/** 字の後ろの、筋を暗くする所（字の真ん中と幅。舞台の px）。 */
const behind = (x: number, width: number) => ({ at: Math.round(x / BAND_DOT), half: Math.round(width / 2 / BAND_DOT) + 3 })

type BannerProps = {
  banner: Banner | null
  kind: TileKind
  /** 戦う相手の名前（戦いの始まりの一言に使う）。 */
  foes: readonly string[]
  stage: Size
  /** 自分のターンの帯は、主人公の色。 */
  theme: HeroTheme
}

/** 強敵・ボスの名乗りの長さと、下の帯ほど遅れて開く間（全体の進みの割合）。閉じるのは、全部の帯が同時。 */
const RANK_MS = 1350
const ROW_LATE = 0.045

/** 強敵・ボスの名乗り。敵 1 体に 1 本ずつの帯を、縦に並べる（1 体の時は、今までと同じ 1 本の帯に、位と名前）。 */
function RankBanner({ banner, rank, bands, stage }: { banner: Banner; rank: { label: string; tone: 'gold' | 'ruby' }; bands: readonly FoeBand[]; stage: Size }) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { tone } = rank
  const paint = useMemo<Painter>(() => {
    const rows = bands.map(({ name, y, thick, font }): Band => ({ y: Math.round(y / BAND_DOT), half: Math.round(thick / 2 / BAND_DOT), slant: 0, calm: behind(stage.width / 2, name.length * font) }))
    return (field, t, ms) => rows.forEach((band, index) => {
      const late = Math.min(0.4, index * ROW_LATE)
      // 筋の流れは、帯ごとにずらす（同じ模様が縦に並ばないように）。
      if (t >= late) paintBand(field, band, { tone, t: (t - late) / (1 - late), ms: ms + index * 173 })
    })
  }, [bands, stage.width, tone])
  const single = bands.length === 1
  return (
    <div key={banner.key} className="kv-banner" data-kind="start" data-rank={tone} data-rows={single ? undefined : bands.length} role="status">
      <PaintLoop className="kv-banner__canvas" width={Math.ceil(stage.width / BAND_DOT)} height={Math.ceil(stage.height / BAND_DOT)} dot={BAND_DOT} ms={RANK_MS} paint={paint} still={motion !== 'full'} />
      {single ? (
        <div className="kv-banner__title" style={{ top: bands[0].y }}>
          <span className="kv-ribbon" data-tone="gold">{rank.label}</span>
          <strong style={{ fontSize: bands[0].font }}>{bands[0].name}</strong>
        </div>
      ) : (
        <>
          {/* 位（強敵・ボス）は 1 度だけ、いちばん上の帯の上の縁に掛ける。 */}
          <span className="kv-ribbon kv-banner__rank" data-tone="gold" style={{ top: bands[0].y - bands[0].thick / 2 }}>{rank.label}</span>
          {bands.map((band, index) => (
            <div key={index} className="kv-banner__title" style={{ top: band.y, '--kv-row': index } as CSSProperties}>
              <strong style={{ fontSize: band.font }}>{band.name}</strong>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export function BannerLayer({ banner, kind, foes, stage, theme }: BannerProps) {
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const rank = RANK[kind]
  // 名前の並びは描くたびに作り直されるので、中身で比べる（帯を、途中で最初から打ち直さない）。
  const names = foes.join('\n')
  const { width, height } = stage
  const bands = useMemo(() => foeBands(names === '' ? [] : names.split('\n'), { width, height }), [names, width, height])
  if (!banner) return null
  const center = centerPose(stage)
  if (banner.kind === 'start' && rank) return <RankBanner key={banner.key} banner={banner} rank={rank} bands={bands} stage={stage} />
  if (banner.kind === 'start') {
    return (
      <div key={banner.key} className="kv-banner" data-kind="start" role="status">
        <p className="kv-win kv-banner__say"><Typed text={encounterLine(foes)} /></p>
      </div>
    )
  }
  if (banner.kind === 'victory') {
    // 舞台の真ん中に出す（上の帯に掛からない。layout.ts の victorySpot）。
    const spot = victorySpot(stage)
    return (
      <div key={banner.key} className="kv-banner" data-kind="victory" role="status">
        <MagicCircle className="kv-banner__circle" tone="gold" radius={VICTORY_RADIUS} spin={0.7} style={{ left: spot.x, top: spot.y }} />
        <span className="kv-banner__word" style={{ top: spot.y }} aria-label="勝利"><b>勝</b><b>利</b></span>
      </div>
    )
  }
  if (banner.kind === 'defeat') {
    return (
      <div key={banner.key} className="kv-banner" data-kind="defeat" role="status">
        <span className="kv-banner__word" style={{ top: center.y + 20 }}>敗北</span>
      </div>
    )
  }
  // ターンの切り替わりは、キャラの頭より上の空いた所に出す。
  const mine = banner.kind === 'player'
  // 赤い主人公の帯は、敵の番の帯と見分けられるように、差し色にする。
  const own = theme.kit.aim ? theme.accent : theme.tone
  const call = mine ? '自分のターン' : '敵のターン'
  const band: Band = { y: Math.round((stage.height - 720) * 0.3 / BAND_DOT) + 39, half: 12, slant: 0, calm: behind(stage.width / 2, call.length * 48) }
  return (
    <div key={banner.key} className="kv-banner" data-kind={banner.kind} role="status">
      <SpeedBand className="kv-banner__canvas" width={Math.ceil(stage.width / BAND_DOT)} height={Math.ceil(stage.height / BAND_DOT)} dot={BAND_DOT} band={band}
        tone={mine ? own : 'ruby'} ms={1030} still={motion !== 'full'} />
      <div className="kv-banner__call" style={{ top: band.y * BAND_DOT }}>
        <strong>{call}</strong>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- レジェンダリーの名乗り

/** 暗くした戦場の真ん中で、札（Flights）の後ろに金の魔法陣と光の筋。札の下に名前。 */
export function LegendCutin({ cardId, stage, ms }: { cardId: string; stage: Size; ms: number }) {
  const { catalog } = useCardCatalog()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const { name } = cardDisplay(cardId, catalog)
  const { x, y } = centerPose(stage)
  const rays = useMemo<Painter>(() => (field, t, now) => paintRays(field, x / BAND_DOT, y / BAND_DOT, 170, { tone: 'gold', t, ms: now }), [x, y])
  return (
    <div className="kv-legend" style={{ '--kv-cutin-ms': `${Math.round(ms)}ms` } as CSSProperties} role="status" aria-label={`レジェンダリー「${name}」`}>
      <PaintLoop className="kv-legend__rays" width={Math.ceil(stage.width / BAND_DOT)} height={Math.ceil(stage.height / BAND_DOT)} dot={BAND_DOT} ms={ms} paint={rays} still={motion !== 'full'} />
      <MagicCircle tone="gold" radius={248} spin={1.5} style={{ left: x, top: y }} />
      <div className="kv-legend__plate" style={{ top: y + 184 }} aria-hidden="true">
        <span className="kv-ribbon" data-tone="gold">レジェンダリー</span>
        <strong data-long={name.length > 9 ? 'true' : undefined}>{name}</strong>
      </div>
    </div>
  )
}
