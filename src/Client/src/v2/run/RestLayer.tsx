// src/Client/src/v2/run/RestLayer.tsx
// 休憩所。野営地の火のそばで、休む（HP の回復）か、鍛える（カードの強化）かを選ぶ。
// 火のまわりには、いっしょに旅をしている主人公たちと、サモンカードで呼べる仲間がいる（run/company.ts）。
// 休むと火が大きく燃えて、光が、休んだ主人公に集まる。
// 窓の上には、自分の主人公と、持っているサモンカードの HP が並ぶ。「休む」にカーソルを合わせると（指で押す端末では、いつも）、
// 休んだ後の HP を先に見せる: 戻る分を棒の先に青く出し、数を「70→90」にする。休んだ後の HP は、サーバーの予告（restHealPreview）をそのまま使う。
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { restHeal, restUpgrade } from '../../api/rest'
import { OwnerCardArt, type SummonArtTone } from '../../components/CardArtOwner'
import { rarityCodeFromNumber } from '../../components/rarity'
import { useCardCatalog } from '../../hooks/useCardCatalog'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { usePresentationSettings } from '../../presentation'
import { systemIcon } from '../../presentation/assets'
import { FxCanvas } from '../fx/FxCanvas'
import type { PixelFx } from '../fx/pixelFx'
import { DeckSelectSheet } from '../ui/DeckSelectSheet'
import { useCountUp, useKvSound } from '../ui/kvHooks'
import { PixelNumber } from '../ui/PixelNumber'
import { SeatFace } from '../ui/SeatFace'
import { useStageSize } from '../ui/useStageSize'
import { Ground } from '../world/Ground'
import { LIGHTS, world } from '../world/world'
import { campBand, campLine, companionsOf } from './company'
import { LineUp } from './LineUp'
import type { RunTools } from './runTools'
import { Scene } from './Scene'

const FIRELIGHT = 'rgba(255, 176, 84, 0.95)'
/** サモンカードがこれより多い時は、2 列に並べる（styles/run.css の .kv-rest__lives[data-many]）。 */
const ONE_COLUMN = 4
/** サモンカードの絵の背景（カードの絵と同じ。レアリティごと）。 */
const SUMMON_TONES: Readonly<Record<string, SummonArtTone>> = { c: 'summon-c', r: 'summon-r', e: 'summon-e', l: 'summon-l' }

/** カーソルを合わせられない端末（指で押すスマホ）か。 */
const noHover = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches

/** HP の 1 行（主人公か、サモンカード 1 枚）。after = 休んだ後の HP（サーバーの予告。分からなければ null）。 */
type Life = { key: string; name: string; icon: ReactNode; now: number; max: number; after: number | null }

/** peek = 休んだ後の HP を先に見せる。onBar = 数を棒の上に重ねている（2 列の時のサモンカード）。 */
function LifeRow({ life: { name, icon, now, max, after }, peek, onBar }: { life: Life; peek: boolean; onBar: boolean }) {
  const shown = useCountUp(now, 900)
  const full = Math.max(1, max)
  const ratio = Math.max(0, Math.min(1, now / full))
  const to = peek ? after : null
  return (
    <li className="kv-rest__hp" role="group" aria-label={to === null ? `${name} HP ${now}/${max}` : `${name} HP ${now}→${to}`}>
      {icon}
      <span className="kv-rest__gauge">
        <span className="kv-hp" aria-hidden="true" data-low={ratio <= 0.3 ? 'true' : undefined}
          style={{ '--kv-hp-ratio': ratio, '--kv-hp-after': to === null ? ratio : Math.max(ratio, Math.min(1, to / full)) } as CSSProperties} />
        <span className="kv-rest__num" aria-hidden="true">
          <PixelNumber value={shown} />
          {to === null
            ? <small className="kv-num">/{max}</small>
            : <><i>→</i><PixelNumber value={to} tone={onBar ? 'white' : 'crystal'} /></>}
        </span>
      </span>
    </li>
  )
}

export function RestLayer({ tools, onClose }: { tools: RunTools; onClose: () => void }) {
  const { accountId, busy, perform, run } = tools
  const { catalog } = useCardCatalog()
  const { names: heroNames } = useCharacterCatalog()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const fxRef = useRef<PixelFx | null>(null)
  const { sources } = useSummonCardCatalog()
  const stage = useStageSize()
  // 1 人で何人も動かす旅では、見る人が替わっても、みんなは座ったまま。ルームでは、自分の主人公が窓のそばの席に着く。
  const { line, self } = useMemo(() => {
    const { ids, heroes, cards } = campBand(run, tools.room && tools.me)
    const figures = campLine(stage, heroes, companionsOf(cards, sources, `rest:${run.currentAct}:${run.currentNodeId}`))
    return { line: figures, self: figures[Math.max(0, ids.indexOf(tools.me ?? ids[0]))] }
  }, [run, sources, stage, tools.me, tools.room])
  const [forging, setForging] = useState(false)
  /** 休んで戻った HP（休んだ後だけ入る）。 */
  const [healed, setHealed] = useState<number | null>(null)
  /** 「休む」にカーソルが乗っている・キーで選んでいる。 */
  const [peek, setPeek] = useState(false)
  const [fingers] = useState(noHover)
  const done = run.activeRestCompleted
  const preview = done ? null : run.restHealPreview
  // 鍛える窓には、デッキの全部をデッキの順に並べる（デッキの釣り合いを見ながら選ぶ）。強化できないカード（強化済み・強化の無いカード）は、暗く出て選べない。
  const choices = run.deck.map((card, deckIndex) => ({
    deckIndex, cardId: card.id, upgraded: card.upgraded, instance: card, locked: card.upgraded || !catalog?.[card.id]?.upgradable,
  }))
  const forgeable = choices.filter(choice => !choice.locked).length

  const hero: Life = {
    key: 'hero', name: heroNames[run.characterId] ?? '主人公', icon: <SeatFace characterId={run.characterId} />,
    now: run.currentHp, max: run.maxHp, after: preview ? preview.currentHpAfter : null,
  }
  // サモンカードは、デッキの並び順に 1 枚 1 行。絵は、カードの絵の窓に出している物と同じ。
  const summons = run.deck.flatMap((card, deckIndex): Life[] => {
    const entry = catalog?.[card.id]
    const info = entry?.summon
    if (!entry || !info) return []
    return [{
      key: `summon:${deckIndex}`, name: entry.displayName ?? entry.name, now: info.hp, max: info.maxHp,
      after: preview?.summonCards?.find(one => one.deckIndex === deckIndex)?.hpAfter ?? null,
      icon: (
        <span className="kv-rest__art card-owner-art-host" aria-hidden="true">
          <OwnerCardArt owner={{ kind: info.isEnemy ? 'enemies' : 'units', imageId: info.imageId }}
            tone={SUMMON_TONES[rarityCodeFromNumber(entry.rarity)] ?? 'summon-c'} mirrored={info.isEnemy} />
        </span>
      ),
    }]
  })
  const many = summons.length > ONE_COLUMN
  const showing = !done && (peek || fingers)

  async function heal() {
    const before = run.currentHp
    if (!await perform('休めませんでした。もう一度お試しください。', () => restHeal(accountId))) return
    setHealed(Math.max(0, (preview?.currentHpAfter ?? before) - before))
    sound.se('heal')
    if (motion === 'off') return
    const at = { x: self.x, y: self.y }
    world.flash({ x: at.x - 120, y: at.y - 20 }, LIGHTS.fire, { power: 1.6, life: 1500, r: 260 })
    world.flash({ x: at.x, y: at.y - 60 }, LIGHTS.leaf, { power: 1, life: 1300, r: 170 })
    const fx = fxRef.current
    fx?.circle(at, { tone: 'leaf', radius: 96, life: 1500 })
    if (motion !== 'full') return
    fx?.pillar(at, { tone: 'leaf', width: 96, height: 300, life: 900, delay: 160 })
    fx?.marks({ x: at.x, y: at.y - 40 }, { mark: 'plus', tone: 'leaf', count: 12, spreadX: 74, spreadY: 40, travel: -120, life: 1300, delay: 220 })
  }

  async function forge(indices: number[]) {
    const ok = await perform('カードを強化できませんでした。もう一度お試しください。',
      () => restUpgrade(accountId, indices[0]), { change: { kind: 'upgrade', indices } })
    if (ok) setForging(false)
  }

  return (
    <Scene title="休憩所" kind="rest">
      <Ground>
        <LineUp figures={line} light={FIRELIGHT} />
        {healed !== null && healed > 0 && (
          <span className="kv-rest__gain" style={{ left: self.x, top: self.y - 284 }} aria-hidden="true"><PixelNumber value={`+${healed}`} dot={4} tone="leaf" /></span>
        )}
        <FxCanvas engineRef={fxRef} />
      </Ground>
      <div className="kv-rest__menu kv-win">
        <ul className="kv-rest__lives" aria-label="HP" data-many={many ? 'true' : undefined}>
          <LifeRow life={hero} peek={showing} onBar={false} />
          {summons.map(life => <LifeRow key={life.key} life={life} peek={showing} onBar={many} />)}
        </ul>
        {done ? (
          <div className="kv-rest__after">
            <p role="status">{healed !== null ? '火のそばで、ぐっすり眠った。' : '火のそばで、ひと息ついた。'}</p>
            <button type="button" className="kv-btn kv-btn--key kv-btn--large" disabled={busy} onClick={onClose}>地図に戻る</button>
          </div>
        ) : (
          <>
            <button type="button" className="kv-command kv-rest__way" disabled={busy} onClick={() => void heal()}
              onMouseEnter={() => setPeek(true)} onMouseLeave={() => setPeek(false)} onFocus={() => setPeek(true)} onBlur={() => setPeek(false)}>
              <b>休む</b>
              <small>{preview ? `最大HPの${preview.basePercent}％を回復する。` : 'HPを回復する。'}</small>
              <img className="kv-icon" src={systemIcon('rest')} alt="" draggable={false} />
            </button>
            <button type="button" className="kv-command kv-rest__way" disabled={busy || forgeable === 0} onClick={() => setForging(true)}>
              <b>鍛える</b>
              <small>{forgeable === 0 ?'強化できるカードがありません。' : 'デッキのカードを1枚選んで強化する。'}</small>
              <img className="kv-icon" src={systemIcon('upgrade')} alt="" draggable={false} />
            </button>
            <button type="button" className="kv-btn kv-btn--ghost kv-btn--small kv-rest__map" disabled={busy} onClick={onClose}>地図を見る</button>
          </>
        )}
      </div>
      {forging && !done && (
        <DeckSelectSheet title="鍛える" hint={forgeable < choices.length ? '強化するカードを1枚選びます。暗いカードは、強化できません。' : '強化するカードを1枚選びます。'} choices={choices} count={1} confirmLabel="強化する" showUpgrade
          busy={busy} onConfirm={(indices) => void forge(indices)} onClose={() => setForging(false)} />
      )}
    </Scene>
  )
}
