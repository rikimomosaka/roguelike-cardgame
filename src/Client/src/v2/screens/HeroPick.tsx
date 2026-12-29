// src/Client/src/v2/screens/HeroPick.tsx
// キャラクター選択の部品: 左の棚（全員の顔）・真ん中の妖精の輪・右の窓・初期デッキ。ルームの待合（LobbyScreen.tsx）も同じ物を使う。
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { FitText } from '../../components/FitText'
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
        ) : hero ? <HeroPage key={hero.id} hero={hero} names={roster.names} onDeck={onDeck} onGuide={tip ? () => setTipFor(hero.id) : undefined} />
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
export function HeroPage({ hero, names, onDeck, onGuide }: { hero: Hero; names: Roster['names']; onDeck?: () => void; onGuide?: () => void }) {
  const tactical = hero.skills?.find(skill => skill.id === 'tactical')
  const ultimate = hero.skills?.find(skill => skill.id === 'ultimate')
  const klass = classOf(hero)
  const locked = hero.playable === false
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
      <div className="kv-select__abilities kv-scroll">
        {(hero.traitName || hero.traitEffects || hero.traitDescription) && (
          <Ability kind="特性" name={hero.traitName ?? '特性'} text={hero.traitEffects ?? hero.traitDescription ?? ''} cardNames={names} />
        )}
        {hero.classTraitName && <Ability kind="クラス特性" name={hero.classTraitName} text={hero.classTraitEffects ?? ''} cardNames={names} />}
        {tactical && <Ability kind="戦技" name={tactical.name} cost={skillCost(tactical)} text={skillText(tactical)} cardNames={names} />}
        {ultimate && <Ability kind="奥義" name={ultimate.name} cost={skillCost(ultimate)} text={skillText(ultimate)} cardNames={names} />}
      </div>
    </div>
  )
}

/** 初期デッキの窓（キャラクター選択・ルームの待合・図鑑の人物）。 */
export function StartDeck({ hero, onClose }: { hero: { id: string; name: string; deck?: readonly string[] | null }; onClose: () => void }) {
  const deck = hero.deck ?? []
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
