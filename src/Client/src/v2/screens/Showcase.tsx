// src/Client/src/v2/screens/Showcase.tsx
// 実演: 表紙かメニューを触らずに置いておくと、下の画面が消えて始まる。ロゴの後、主人公が 1 人ずつ世界のどこかに現れて技を見せる。
// 題の曲を頭から鳴らし直し、曲の 4 小節を 1 枚にする（場所の組み替わり・名乗り・技が、曲の節目に重なる）。
// 場所から場所へは、カーソルの代わりに召喚師の灯が先を行く。何かに触れば、元の画面へすぐ戻る（触った操作は、下の画面には届かない）。
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'

import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { computeStageLayout, viewportBox } from '../../stage'
import { songOf } from '../audio/songs'
import { FxCanvas } from '../fx/FxCanvas'
import type { PixelFx, Point } from '../fx/pixelFx'
import { useKvSound } from '../ui/kvHooks'
import { CLASS_GEM, CLASS_NAME } from '../ui/labels'
import { heroSheet, standSheet } from '../ui/heroSheets'
import { PixelHero } from '../ui/PixelHero'
import { PixelLogo } from '../ui/PixelLogo'
import { Typed } from '../ui/Typed'
import { useLeftAlone } from '../ui/useLeftAlone'
import { Ground } from '../world/Ground'
import { placeOf } from '../world/places'
import { usePlace, world } from '../world/world'
import { readPlace } from '../world/worldEngine'
import { CAST, castOf, type Feat, type Herald, type Performer } from './showcaseCast'

/** これだけ触られなかったら始める。 */
const ALONE_MS = 30_000
const BEAT_MS = songOf('title').barSeconds * 1000 / 4
/** 1 枚の長さ（拍）。 */
const PAGE_BEATS = 16
/** 技の動きを終えて、立ち姿に戻るまで。 */
const FEAT_MS = 820
/** 誰も見ていないこともあるので、効果音は小さめに。 */
const VOLUME = 0.55
/** これより小さいカーソルの動きは、机が揺れただけとみなす（px）。 */
const STIR = 8

export function Showcase() {
  const { alone, end } = useLeftAlone(ALONE_MS)
  return alone ? <Show onEnd={end} /> : null
}

const stageNow = () => {
  const box = viewportBox()
  return computeStageLayout(box.width, box.height)
}
const footOf = (hero: Performer): Point => {
  const { width, height } = stageNow()
  return { x: width * hero.x, y: height - hero.foot }
}

/** 次に始める時は、前の続きの主人公から。 */
let nextHero = Math.floor(Math.random() * CAST.length)

function Show({ onEnd }: { onEnd: () => void }) {
  const sound = useKvSound()
  const { catalog } = useCharacterCatalog()
  const front = useRef<PixelFx | null>(null)
  const back = useRef<PixelFx | null>(null)
  const began = useRef(0)
  const light = useRef<Point>({ x: -60, y: 420 })
  const [page, setPage] = useState(0)
  const [first] = useState(nextHero)
  const cast = useMemo(() => castOf(catalog), [catalog])
  const turn = page % (cast.length + 1)
  const hero = turn === 0 ? null : cast[(first + turn - 1) % cast.length]
  const next = cast[(first + turn) % cast.length]
  useEndings(onEnd)

  // 曲の頭と、1 枚目の頭をそろえる。
  useEffect(() => {
    const last = light.current
    began.current = performance.now()
    sound.stop(500)
    sound.bgm('title', 0)
    return () => {
      world.lead(null)
      world.from({ ...last })
    }
  }, [sound])

  useEffect(() => {
    const due = began.current + (page + 1) * PAGE_BEATS * BEAT_MS
    const timer = window.setTimeout(() => setPage(page + 1), Math.max(0, due - performance.now()))
    return () => window.clearTimeout(timer)
  }, [page])

  // 場所は、灯のいる所から組み替わる。次の 1 枚の絵は、先に読んでおく。
  useEffect(() => {
    world.from({ ...light.current })
    if (hero) nextHero = (CAST.indexOf(hero) + 1) % CAST.length
    if (!next) return
    readPlace(placeOf(next.place)).catch(() => undefined)
    new Image().src = heroSheet(next.id)?.src ?? standSheet('heroes', next.id)
  }, [hero, next])
  // 終わると、下の画面の場所へ帰る。
  usePlace(hero?.place ?? 'title')

  // 召喚師の灯。今の主役のまわりを、ゆっくり漂う。
  useEffect(() => {
    const timer = window.setInterval(() => {
      const { width, height } = stageNow()
      const foot = hero && footOf(hero)
      const center = foot ? { x: foot.x + (hero.mirrored ? -130 : 130), y: foot.y - 190 } : { x: width / 2, y: height * 0.44 }
      const [wide, tall] = foot ? [240, 120] : [470, 170]
      const t = performance.now() / 1000
      const at = light.current
      at.x += (center.x + Math.cos(t * 0.8) * wide - at.x) * 0.13
      at.y += (center.y + Math.sin(t * 1.3) * tall - at.y) * 0.13
      world.lead({ ...at })
    }, 80)
    return () => window.clearInterval(timer)
  }, [hero])

  return (
    <div className="kv-show" aria-hidden="true" onClick={onEnd}>
      <FxCanvas engineRef={back} grounded />
      {hero
        ? <HeroPage key={`${page}:${hero.id}`} hero={hero} character={catalog?.[hero.id] ?? hero.guest} front={front} back={back} />
        : <LogoPage key={page} />}
      <FxCanvas engineRef={front} grounded />
      <p className="kv-show__bar" data-side="top"><span>何か押すと戻ります</span></p>
      <div className="kv-show__bar" data-side="bottom" />
    </div>
  )
}

/** 何かに触ったら終わる。触った操作は、消えている下の画面には渡さない。 */
function useEndings(onEnd: () => void) {
  useEffect(() => {
    let from: Point | null = null
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const at = { x: event.clientX, y: event.clientY }
      from ??= at
      if (Math.hypot(at.x - from.x, at.y - from.y) >= STIR) onEnd()
    }
    const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation() }
    const onKey = (event: KeyboardEvent) => {
      // 読み直しなどの、ブラウザーの操作は止めない。
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key)) {
        swallow(event)
        // 押したままの間の繰り返しと、離した合図も渡さない。
        const held = (again: KeyboardEvent) => { if (again.repeat) swallow(again) }
        window.addEventListener('keydown', held, { capture: true })
        window.addEventListener('keyup', up => {
          swallow(up)
          window.removeEventListener('keydown', held, { capture: true })
        }, { capture: true, once: true })
      }
      onEnd()
    }
    const onHide = () => { if (document.hidden) onEnd() }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('wheel', onEnd, { passive: true })
    window.addEventListener('keydown', onKey, { capture: true })
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('wheel', onEnd)
      window.removeEventListener('keydown', onKey, { capture: true })
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [onEnd])
}

/** 1 枚目: 表紙の景色の真ん中に、ロゴが集まる。 */
function LogoPage() {
  const [leave, setLeave] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setLeave(true), BEAT_MS * (PAGE_BEATS - 1))
    return () => window.clearTimeout(timer)
  }, [])
  return <div className="kv-show__logo"><PixelLogo width={700} gather leave={leave} /></div>
}

type HeroPageProps = {
  hero: Performer
  character?: Herald
  front: RefObject<PixelFx | null>
  back: RefObject<PixelFx | null>
}

/** 主人公の 1 枚: 灯が着く → ドットが集まって現れる → 名乗る → 技を 2 つ → 散る。 */
function HeroPage({ hero, character, front, back }: HeroPageProps) {
  const sound = useKvSound()
  const [step, setStep] = useState<'away' | 'here' | 'named' | 'gone'>('away')
  const [motion, setMotion] = useState<Feat['motion'] | 'idle'>('idle')

  useEffect(() => {
    const timers: number[] = []
    const after = (ms: number, act: () => void) => { timers.push(window.setTimeout(act, ms)) }
    const side = hero.mirrored ? -1 : 1
    const at = (forward: number, up: number): Point => {
      const foot = footOf(hero)
      return { x: foot.x + forward * side, y: foot.y - up }
    }
    const perform = (feat: Feat) => {
      setMotion(feat.motion)
      after(feat.hit, () => {
        if (front.current && back.current) feat.draw({ front: front.current, back: back.current, at, side })
        world.flash(at(120, 140), feat.light, { power: 1.1, life: 640, r: 320 })
        if (feat.shake) world.shake(feat.shake)
        sound.se(feat.cue, { volume: VOLUME })
      })
      after(FEAT_MS, () => setMotion('idle'))
    }
    const appear = (next: typeof step) => {
      setStep(next)
      world.flash(at(0, 130), hero.light, { power: 1.2, life: 900, r: 300 })
      sound.se('gather', { volume: VOLUME })
    }
    after(BEAT_MS * 2, () => appear('here'))
    after(BEAT_MS * 4, () => setStep('named'))
    after(BEAT_MS * 8, () => perform(hero.feats[0]))
    after(BEAT_MS * 12, () => perform(hero.feats[1]))
    after(BEAT_MS * (PAGE_BEATS - 1), () => appear('gone'))
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [back, front, hero, sound])

  const klass = character?.characterClass ?? 'Striker'
  return (
    <>
      {step !== 'away' && (
        <Ground>
          <PixelHero id={hero.id} scale={3} motion={motion} mirrored={hero.mirrored} rim={hero.rim} summon leave={step === 'gone'}
            className={`kv-show__hero${motion === 'idle' ? '' : ' kv-show__hero--act'}`} style={{ left: `${hero.x * 100}%`, top: `calc(100% - ${hero.foot}px)` }} />
        </Ground>
      )}
      {character && (step === 'named' || step === 'gone') && (
        <div className="kv-show__words" data-leaving={step === 'gone' || undefined}>
          <div>
            <h2 className="kv-show__name">{character.name}</h2>
            <p className="kv-show__class"><i className="kv-gem" data-tone={CLASS_GEM[klass]} />{CLASS_NAME[klass]}</p>
          </div>
          {character.description && <p className="kv-show__say"><Typed text={character.description} silent /></p>}
        </div>
      )}
    </>
  )
}
