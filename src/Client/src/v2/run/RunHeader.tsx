// src/Client/src/v2/run/RunHeader.tsx
// 旅の間いつも上に出る帯: 主人公・HP・ゴールド・レリック・層・時間・デッキ・バックパック・メニュー。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { RunStateDto } from '../../api/types'
import { needsSorting, occupiedCellCount } from '../../components/packLayout'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { relicIcon, systemIcon } from '../../presentation/assets'
import { slotTooltipContent } from '../../screens/battleScreen/PhaseMarks'
import { useCountUp, usePressQuietTip } from '../ui/kvHooks'
import { RelicBadge } from '../ui/items'
import { formatPlayTime } from '../ui/labels'
import { PixelNumber } from '../ui/PixelNumber'
import { SeatFace } from '../ui/SeatFace'
import { useDocked } from '../ui/useDocked'
import { useStageSize } from '../ui/useStageSize'
import type { BattleTurn } from '../battle/battleModel'
import { relicsAround } from './runLogic'

/** レリックの並びに使える幅と、帯の中での左の端。ほかの物の残りなので、数字の桁や、押せる物の数で変わる。実際の幅を測る（測れるまでは、おおよその幅）。 */
function useRelicRoom(estimate: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ left: 0, width: estimate })
  useEffect(() => {
    const row = ref.current
    if (!row || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(([entry]) => {
      const next = { left: row.offsetLeft, width: entry.contentRect.width }
      setRoom(before => before.left === next.left && before.width === next.width ? before : next)
    })
    watch.observe(row)
    return () => watch.disconnect()
  }, [])
  return { ref, room }
}

/** 真ん中の「TURN N」が使う幅の半分（左右の空きも入れる）。見せ直している間は、「再生中」の分だけ広い。 */
const TURN_HALF = { plain: 66, film: 104 } as const

/** 自分で 1 秒ずつ進む時計。base（サーバーが数えた秒）が変わったら key で作り直す。 */
function PlayClock({ base }: { base: number }) {
  const [ticks, setTicks] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setTicks(value => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <span className="kv-head__clock kv-num" role="timer" aria-label="プレイ時間">
      <img src={systemIcon('time')} alt="" draggable={false} width={16} height={16} />{formatPlayTime(base + ticks)}
    </span>
  )
}

/** 増えた・減った分を、数のそばに少しだけ出す。 */
function Delta({ value }: { value: number }) {
  const [last, setLast] = useState(value)
  const [delta, setDelta] = useState<{ id: number; by: number } | null>(null)
  if (value !== last) {
    setLast(value)
    setDelta({ id: (delta?.id ?? 0) + 1, by: value - last })
  }
  if (!delta) return null
  return (
    <span key={delta.id} className="kv-head__delta" data-down={delta.by < 0 ? 'true' : undefined} aria-hidden="true">
      <PixelNumber value={delta.by > 0 ? `+${delta.by}` : delta.by} tone={delta.by > 0 ? 'leaf' : 'ruby'} />
    </span>
  )
}

/** 今の主人公の顔。重ねると（指では長押しで）能力値と特性が、押すと技まで書いた頁が開く。能力値は、レリックやイベントの分も入った今の値。 */
function HeroFace({ run, onOpen }: { run: RunStateDto; onOpen: () => void }) {
  const { catalog } = useCharacterCatalog()
  const hero = catalog?.[run.characterId]
  const tip = usePressQuietTip(useMemo(() => hero ? slotTooltipContent({
    name: hero.name, hpMax: run.maxHp,
    stats: {
      attack: run.heroStats?.attack ?? hero.attack, defense: run.heroStats?.defense ?? hero.defense,
      drawPerTurn: run.heroStats?.drawPerTurn ?? hero.drawPerTurn, energyPerTurn: run.heroStats?.energyPerTurn ?? hero.energyPerTurn,
    },
    traitName: hero.traitName ?? undefined, traitDescription: hero.traitEffects?.trim() || hero.traitDescription?.trim() || undefined,
    classTraitName: hero.classTraitName ?? undefined, classTraitEffects: hero.classTraitEffects ?? undefined,
  }) : null, [hero, run.heroStats, run.maxHp]))
  return (
    <button type="button" className="kv-head__face" onClick={onOpen} aria-label={`${hero?.name ?? '主人公'}の様子を見る`} {...tip}>
      <SeatFace characterId={run.characterId} />
    </button>
  )
}

type Props = {
  run: RunStateDto
  /** 戦闘中は、戦っている主人公の今の HP。 */
  hp?: { current: number; max: number } | null
  inBattle?: boolean
  /** 戦闘中: 帯の真ん中に「TURN N」を出す（今見せているターン。battle/BattleView.tsx が知らせる）。戦闘の外では出さない。 */
  turn?: BattleTurn | null
  /** 並びの最後の、まだ出さないレリックの数（画面の中央で見せている途中の物）。 */
  heldRelics?: number
  /** デッキ・バックパックに入る物を、画面の中央で見せている途中（飛び立つまで、数を増やさない）。 */
  heldDeck?: boolean
  heldPack?: boolean
  onHero: () => void
  onDeck: () => void
  onPack: () => void
  onMenu: () => void
  /** 戦い・場面の途中で、地図を見る（もう一度押すと戻る）。地図が見えている時は無い。 */
  onMap?: () => void
  mapOpen?: boolean
}

export function RunHeader({ run, hp, inBattle, turn = null, heldRelics = 0, heldDeck, heldPack, onHero, onDeck, onPack, onMenu, onMap, mapOpen = false }: Props) {
  const stage = useStageSize()
  const current = hp?.current ?? run.currentHp
  const max = hp?.max ?? run.maxHp
  const shownHp = useCountUp(current)
  // 金貨が飛んで来るのに合わせて数える。
  const gold = useCountUp(run.gold, 620, 400)
  const low = current > 0 && current / Math.max(1, max) <= 0.3
  const { ref: relicRow, room: relicRoom } = useRelicRoom(stage.width - (inBattle ? 760 : 850))
  const owned = heldRelics ? run.relics.slice(0, -heldRelics) : run.relics
  // 真ん中に「TURN N」がある間は、レリックを、その左に入る分と、右へ続く分に分ける（字に重ねない）。
  const half = turn ? turn.film ? TURN_HALF.film : TURN_HALF.plain : 0
  const around = relicsAround(owned.length, relicRoom, turn ? { left: stage.width / 2 - half, right: stage.width / 2 + half } : null)
  const relics = owned.slice(0, around.shown)
  /** 開いた時からある物は、飛んで来たようには見せない。 */
  const [settled] = useState(run.relics.length)
  const hidden = owned.length - relics.length
  const packCells = run.backpack.width * run.backpack.height
  const packed = occupiedCellCount(run.backpack)
  const deckCount = useDocked('deck', run.deck.length, heldDeck)
  const packCount = useDocked('pack', packed, heldPack)
  return (
    <header className="kv-head">
      <HeroFace run={run} onOpen={onHero} />
      <div className="kv-head__hp" role="group" aria-label={`HP ${current}/${max}`} data-low={low ? 'true' : undefined}>
        <span className="kv-head__life" aria-hidden="true">
          <span className="kv-hp" data-low={low ? 'true' : undefined} style={{ '--kv-hp-ratio': Math.max(0, Math.min(1, current / Math.max(1, max))) } as CSSProperties} />
          <span className="kv-head__hpnum"><PixelNumber value={shownHp} dot={stage.compact ? 3 : 2} tone={low ? 'ruby' : 'white'} /><small className="kv-num">/{max}</small></span>
        </span>
        {!inBattle && <Delta value={run.currentHp} />}
      </div>
      <div className="kv-head__gold" role="group" aria-label={`ゴールド ${run.gold}`}>
        <img className="kv-icon" data-kv-dock="gold" src={systemIcon('gold')} alt="" draggable={false} />
        <span className="kv-head__goldnum" aria-hidden="true"><PixelNumber value={gold} tone="gold" /></span>
        <Delta value={run.gold} />
      </div>
      <div ref={relicRow} className="kv-head__relics" role="group" aria-label="レリック">
        {relics.slice(0, around.before).map((id, index) => <RelicBadge key={`${id}:${index}`} relicId={id} size={32} className={index < settled ? 'kv-relic--settled' : undefined} />)}
        {/* 真ん中の「TURN N」をまたぐ空き（並びの間の 3px を引いた幅）。 */}
        {around.gap > 0 && <span className="kv-head__gap" style={{ width: Math.max(0, around.gap - 3) }} aria-hidden="true" />}
        {relics.slice(around.before).map((id, at) => {
          const index = around.before + at
          return <RelicBadge key={`${id}:${index}`} relicId={id} size={32} className={index < settled ? 'kv-relic--settled' : undefined} />
        })}
        <span className="kv-head__dock" data-kv-dock="relics" aria-hidden="true" />
        {hidden > 0 && (
          <button type="button" className="kv-head__more" onClick={onDeck} aria-label={`ほかのレリック ${hidden} 個を見る`}>+{hidden}</button>
        )}
      </div>
      {turn && (
        <p className="kv-head__turn" data-film={turn.film ? 'true' : undefined} aria-label={turn.film ? `ターン ${turn.turn} の行動を見ています` : `ターン ${turn.turn}`}>
          <span aria-hidden="true">{turn.film && <em>再生中</em>}<PixelNumber value="TURN" tone="gold" /><PixelNumber key={turn.turn} value={turn.turn} /></span>
        </p>
      )}
      {onMap
        ? (
          <button type="button" className="kv-head__btn kv-head__act" onClick={onMap} aria-pressed={mapOpen} aria-keyshortcuts="M" aria-label={`地図（第${run.currentAct}層）`}>
            {/* デッキ・バッグと同じく、印と数だけ（「地図」の字は印で分かる。2026-12-25〜）。 */}
            <img className="kv-icon" src={systemIcon('map')} alt="" draggable={false} />
            <b aria-hidden="true">第{run.currentAct}層</b>
          </button>
        )
        : <span className="kv-head__act">第{run.currentAct}層</span>}
      <PlayClock key={run.playSeconds} base={run.playSeconds} />
      <nav className="kv-head__nav" aria-label="持ち物とメニュー">
        <button type="button" className="kv-head__btn" onClick={onDeck} aria-label={`デッキ ${run.deck.length}枚`}>
          <i className="kv-backs" data-kv-dock="deck" aria-hidden="true" />
          <b key={deckCount.rose} className="kv-num" data-rose={deckCount.rose ? 'true' : undefined} aria-hidden="true">{deckCount.shown}</b>
        </button>
        {!inBattle && (
          <button type="button" className="kv-head__btn" onClick={onPack} data-alert={needsSorting(run.backpack) ? 'true' : undefined}
            aria-label={`バックパック ${packed}/${packCells}マス`}>
            <img data-kv-dock="pack" src={relicIcon('wide_backpack')} alt="" draggable={false} width={32} height={32} />
            <b key={packCount.rose} className="kv-num" data-rose={packCount.rose ? 'true' : undefined} aria-hidden="true">{packCount.shown}/{packCells}</b>
          </button>
        )}
        <button type="button" className="kv-head__btn" onClick={onMenu} aria-label="メニュー">
          <img className="kv-icon" src={systemIcon('settings')} alt="" draggable={false} />
        </button>
      </nav>
    </header>
  )
}
