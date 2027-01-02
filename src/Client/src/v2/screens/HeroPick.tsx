// src/Client/src/v2/screens/HeroPick.tsx
// キャラクター選択の部品: 左の棚（全員の顔）・真ん中の妖精の輪・右の窓・初期デッキ。ルームの待合（LobbyScreen.tsx）も同じ物を使う。
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { FitText } from '../../components/FitText'
import { orderStarterDeck } from '../../components/starterDeck'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { GLOW } from '../fx/glow'
import { Ability } from '../ui/Ability'
import { CardFace } from '../ui/CardFace'
import { FitName } from '../ui/FitName'
import { DeckShelf } from '../ui/DeckShelf'
import { HeroIcon } from '../ui/HeroIcon'
import { Sheet } from '../ui/kv'
import { CLASS_GEM, CLASS_NAME, skillCost, skillText } from '../ui/labels'
import { OrderFlag } from '../ui/OrderFlag'
import { StandingHero } from '../ui/StandingHero'
import { StatLine } from '../ui/StatLine'
import { stageRect } from '../ui/stageRect'
import { heightUnder, heightWithin } from '../ui/standing'
import { useKit, useKitWarmup } from '../ui/useKit'
import { useStageSize } from '../ui/useStageSize'
import { Ground } from '../world/Ground'
import { world } from '../world/world'
import { playTipOf } from './playTips'
import { classOf, type Hero, type HeroGroup, type Roster } from './useRoster'

/** 光る茸の輪の光。 */
const RINGLIGHT = { from: 1, color: 'rgba(168, 196, 255, 0.95)' } as const

/** 棚の顔に付ける印。 */
export type TileTag = {
  /** 読み上げ（「1人目」「○○ が選択中」など）。 */
  label: string
  /** チームの何人目か。 */
  order?: number
  /** 顔の下に出す字。 */
  note?: string
  /** ほかの人が選んでいて、選べない。 */
  taken?: boolean
}

/** 左の棚。押すと、その人を見る。 */
export function HeroShelf({ groups, shown, onPick, disabled, tagOf }: {
  groups: readonly HeroGroup[]
  shown: string | null
  onPick: (id: string) => void
  disabled?: boolean
  tagOf?: (id: string) => TileTag | undefined
}) {
  // 並んでいる人の窓・ボタンの絵を、先に打っておく（初めて選んだ人の所で、一瞬止まらないように）。
  useKitWarmup(groups.flatMap(group => group.members.map(member => member.id)))
  return (
    <nav className="kv-win kv-select__roster" aria-label="キャラクター">
      {groups.map(({ klass, members }) => (
        <div key={klass} className="kv-roster" role="group" aria-label={CLASS_NAME[klass]}>
          <span className="kv-roster__class"><i className="kv-gem" data-tone={CLASS_GEM[klass]} aria-hidden="true" />{CLASS_NAME[klass]}</span>
          <div className="kv-roster__row">
            {members.map(({ id, name, playable }) => {
              const tag: TileTag | undefined = playable === false ? { label: '準備中', note: '準備中', taken: true } : tagOf?.(id)
              return (
                <button key={id} type="button" className="kv-tile" aria-pressed={id === shown} aria-label={tag ? `${name}（${tag.label}）` : name}
                  data-locked={tag?.taken ? 'true' : undefined} disabled={disabled} onClick={() => onPick(id)}>
                  <HeroIcon characterId={id} />
                  {tag?.order && <OrderFlag order={tag.order} />}
                  {tag?.note && <FitText className="kv-tile__lock">{tag.note}</FitText>}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )
}

/**
 * 輪の上に立つ姿の場所（舞台の px）。高さ 610 = 足元（舞台の下から 100px）から、舞台の上の端まで。
 * 幅 396 = 左の棚と右の窓の間（320）に、片側 40px ほど窓の後ろへ入ってよい分を足した幅。いちばん幅を取る人（カイン）の外套と鎌の端だけが、窓の後ろへ入る。
 */
const RING_ROOM = { tall: 610, wide: 396 } as const

/**
 * 真ん中に立つ主人公。替わるたびに、画面の姿がその人の物に替わり、足元がその人の色に光って呼び出す。
 * height = 比が 1 の人の絵の高さ（人ごとの比は、ui/standing.ts の背の段階から出る）。いちばん大きい人（カイン）の絵が、左右の窓の間にほぼ収まる高さまで縮める。
 * ceiling（舞台の px）を渡すと、だれの絵の上の端もそれより下に来るまで縮める（上にある窓で、頭を切らない）。
 */
export function HeroRing({ id, height: wish = 440, ceiling }: { id: string | null; height?: number; ceiling?: number }) {
  const height = heightWithin(wish, RING_ROOM.tall, RING_ROOM.wide)
  const ring = useRef<HTMLDivElement>(null)
  /** 足元の高さ（舞台の px。ceiling を渡された時だけ測る）。 */
  const [feet, setFeet] = useState<number | null>(null)
  const { tone } = useKit(id)
  useEffect(() => {
    if (!id || !ring.current) return
    const at = stageRect(ring.current)
    world.flash({ x: at.left, y: at.top - 30 }, GLOW[tone], { power: 1.1, life: 900, r: 260 })
  }, [id, tone])
  useLayoutEffect(() => {
    const node = ring.current
    if (ceiling === undefined || !node) return
    const measure = () => setFeet(node.offsetTop || null)
    measure()
  }, [ceiling])
  const tall = ceiling !== undefined && feet !== null ? heightUnder(height, feet, ceiling) : height
  return (
    <Ground>
      <div className="kv-select__ring" ref={ring} aria-hidden="true">
        {id && <StandingHero id={id} height={tall} rim={RINGLIGHT} summon />}
      </div>
    </Ground>
  )
}

/**
 * 右の窓: 説明と能力。children は、下の段（始めるボタンなど）。
 * guide = 「初期デッキ」のすぐ左に「遊び方」のボタンを出す（キャラクター選択と、ルームの待合）。押すと、その人の遊び方の窓が、画面の上に開く。
 * 閉じても、見ている人・チーム・頁の中の送り位置は、そのまま（窓は頁の外に重ねるだけで、頁は描き直さない）。
 */
export function HeroWindow({ roster, hero, onDeck, guide, children }: { roster: Roster; hero: Hero | null; onDeck: () => void; guide?: boolean; children: ReactNode }) {
  /** 遊び方の窓を開いている人（見ている人が替わったら、閉じた扱い）。 */
  const [tipFor, setTipFor] = useState<string | null>(null)
  const tip = guide && hero ? playTipOf(hero.id) : null
  return (
    <>
      <section className="kv-win kv-select__detail" aria-live="polite">
        {roster.failed ? (
          <div className="kv-select__trouble">
            <p className="kv-alert" role="alert">キャラクターデータを読み込めませんでした。</p>
            <button type="button" className="kv-btn" onClick={roster.retry}>もう一度読み込む</button>
          </div>
        ) : hero ? <HeroPage key={hero.id} hero={hero} names={roster.names} onDeck={onDeck} onGuide={tip ? () => setTipFor(hero.id) : undefined} fit />
          : <p className="kv-muted">キャラクターを読み込んでいます…</p>}
        {children}
      </section>
      {hero && tip && tipFor === hero.id && (
        <Sheet title={`${hero.name}の遊び方`} onClose={() => setTipFor(null)} className="kv-playtip">
          <ol className="kv-playtip__lines">{tip.map((line, index) => <li key={index}>{line}</li>)}</ol>
        </Sheet>
      )}
    </>
  )
}

/**
 * 1 人分の頁（名前・説明・能力値・特性・戦技・奥義）。onDeck = 右上に、初期デッキを見るボタンを出す（準備中の人は非公開）。
 * onGuide = 「初期デッキ」のすぐ左に「遊び方」のボタンを出す（押した時に呼ぶ。遊び方の窓は HeroWindow が開く。文の無いキャラには渡さない）。
 * 遊び方を頁の中に欄として置かないのは、特性・戦技・奥義を、だれの頁でも画面の中に収めるため（2026-12-29）。
 * 名前とクラス名は、だれの頁でも同じ場所。名前は決まった幅の枠に入れ、長い名前は字の間を詰める（ui/FitName.tsx）。
 */
export function HeroPage({ hero, names, onDeck, onGuide, fit = false }: { hero: Hero; names: Roster['names']; onDeck?: () => void; onGuide?: () => void; fit?: boolean }) {
  const tactical = hero.skills?.find(skill => skill.id === 'tactical')
  const ultimate = hero.skills?.find(skill => skill.id === 'ultimate')
  const klass = classOf(hero)
  const locked = hero.playable === false
  const traits = (
    <>
      {(hero.traitName || hero.traitEffects || hero.traitDescription) && (
        <Ability kind="特性" name={hero.traitName ?? '特性'} text={hero.traitEffects ?? hero.traitDescription ?? ''} cardNames={names} />
      )}
      {hero.classTraitName && <Ability kind="クラス特性" name={hero.classTraitName} text={hero.classTraitEffects ?? ''} cardNames={names} />}
    </>
  )
  const skills = (
    <>
      {tactical && <Ability kind="戦技" name={tactical.name} cost={skillCost(tactical)} text={skillText(tactical)} cardNames={names} />}
      {ultimate && <Ability kind="奥義" name={ultimate.name} cost={skillCost(ultimate)} text={skillText(ultimate)} cardNames={names} />}
    </>
  )
  const canSplit = fit && Boolean(hero.traitName || hero.traitEffects || hero.traitDescription || hero.classTraitName) && Boolean(tactical || ultimate)
  return (
    <div className="kv-select__page">
      <header className="kv-select__head kv-herohead">
        <h2 className="kv-select__name"><FitName>{hero.name}</FitName></h2>
        <span className="kv-select__class"><i className="kv-gem" data-tone={CLASS_GEM[klass]} aria-hidden="true" />{CLASS_NAME[klass]}</span>
        {(onGuide || locked || onDeck) && (
          <div className="kv-select__corner">
            {onGuide && <button type="button" className="kv-btn" aria-haspopup="dialog" onClick={onGuide}>遊び方</button>}
            {locked ? <span className="kv-chip">準備中</span> : onDeck && (
              <button type="button" className="kv-btn" onClick={onDeck} disabled={!hero.deck?.length}>
                初期デッキ{hero.deck?.length ? <span>{hero.deck.length}</span> : null}
              </button>
            )}
          </div>
        )}
      </header>
      <p className="kv-select__desc">{hero.description?.trim() || 'キャラクター説明は未設定です。'}</p>
      <StatLine hp={hero.maxHp} attack={hero.attack} defense={hero.defense} energy={hero.energyPerTurn} draw={hero.drawPerTurn} />
      {canSplit ? <AbilityTabs traits={traits} skills={skills} />
        : <div className="kv-select__abilities kv-scroll">{traits}{skills}</div>}
    </div>
  )
}

type AbilityTab = 'trait' | 'skill'
const ABILITY_TABS: readonly { id: AbilityTab; label: string }[] = [{ id: 'trait', label: '特性' }, { id: 'skill', label: '戦技・奥義' }]

/**
 * キャラクター選択の窓の、特性・戦技・奥義（2026-12-30〜）。ふだんは 4 つの欄を全部並べる。
 * 舞台の中で、窓の頁が低くて欄の中を巻かないと見えない時（16:9 の小さいスマホで、字を大きくした並び）だけ、
 * 「特性」と「戦技・奥義」の 2 つのタブに分ける（字を小さくしない）。低いかどうかは、画面の幅ではなく、欄そのものの大きさで決める:
 * 全部並べた時に、欄の中身が欄の高さを超えたら分ける。舞台の大きさが変わったら、もう一度全部並べて測り直す。
 */
function AbilityTabs({ traits, skills }: { traits: ReactNode; skills: ReactNode }) {
  const stage = useStageSize()
  const stageKey = `${stage.width}x${stage.height}${stage.compact ? ':compact' : ''}`
  const list = useRef<HTMLDivElement>(null)
  /** 分けると決めた時の舞台（舞台が替われば、分けない所から測り直す）。 */
  const [shortFor, setShortFor] = useState<string | null>(null)
  const [tab, setTab] = useState<AbilityTab>('trait')
  const tabbed = shortFor === stageKey
  const id = useId()
  const tabs = useRef<Record<AbilityTab, HTMLButtonElement | null>>({ trait: null, skill: null })
  useLayoutEffect(() => {
    const node = list.current
    if (tabbed || !node) return
    const over = () => node.scrollHeight - node.clientHeight > 1
    // 頁を開いた直後は、字幅の詰め（FitText・FitName）や下の段の中身が決まる前で、一瞬だけ高く測れることがある。
    // 大きい画面でタブに切り替わらないよう、2 コマ待って、まだ入りきらない時だけ分ける。
    let frame = 0
    const check = () => {
      if (!over()) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { if (over()) setShortFor(stageKey) }) })
    }
    check()
    // 字の読み込み・字幅の詰めで、後から高さが変わることがある。全部並べている間だけ見張る。
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    watch?.observe(node)
    for (const child of node.children) watch?.observe(child)
    return () => { cancelAnimationFrame(frame); watch?.disconnect() }
  }, [tabbed, stageKey])
  if (!tabbed) return <div className="kv-select__abilities kv-scroll" ref={list}>{traits}{skills}</div>
  const choose = (next: AbilityTab) => {
    setTab(next)
    tabs.current[next]?.focus()
  }
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = ABILITY_TABS.findIndex(each => each.id === tab)
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step !== 0) choose(ABILITY_TABS[(at + step + ABILITY_TABS.length) % ABILITY_TABS.length].id)
    else if (event.key === 'Home') choose(ABILITY_TABS[0].id)
    else if (event.key === 'End') choose(ABILITY_TABS[ABILITY_TABS.length - 1].id)
    else return
    event.preventDefault()
  }
  return (
    <div className="kv-select__split" data-tab={tab}>
      <div className="kv-toggle kv-select__tabs" role="tablist" aria-label="特性・戦技・奥義" onKeyDown={onKey}>
        {ABILITY_TABS.map(each => (
          <button key={each.id} type="button" role="tab" id={`${id}-${each.id}`} aria-selected={each.id === tab} aria-controls={`${id}-panel`}
            tabIndex={each.id === tab ? 0 : -1} ref={node => { tabs.current[each.id] = node }} onClick={() => setTab(each.id)}>
            {each.label}
          </button>
        ))}
      </div>
      <div className="kv-select__abilities kv-scroll" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
        {tab === 'trait' ? traits : skills}
      </div>
    </div>
  )
}

/** 初期デッキの窓（キャラクター選択・ルームの待合・図鑑の人物）。札はコストの低い順（components/starterDeck.ts）。 */
export function StartDeck({ hero, onClose }: { hero: { id: string; name: string; deck?: readonly string[] | null }; onClose: () => void }) {
  const { catalog } = useCardCatalog()
  const deck = orderStarterDeck(hero.deck ?? [], catalog)
  return (
    <CardArtHeroProvider heroId={hero.id}>
      <Sheet title={`${hero.name}の初期デッキ（${deck.length}枚）`} onClose={onClose} className="kv-startdeck">
        <DeckShelf most={[1.6, 1.72]} count={deck.length} className="kv-scroll">
          {scale => deck.map((cardId, index) => <CardFace key={`${cardId}:${index}`} cardId={cardId} scale={scale} />)}
        </DeckShelf>
      </Sheet>
    </CardArtHeroProvider>
  )
}
