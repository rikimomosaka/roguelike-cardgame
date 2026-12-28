// src/Client/src/v2/lesson/LessonScreen.tsx
// チュートリアル。歌言つかさが森の輪に現れ、地図・レリック・戦闘・報酬を、本物の画面で 1 つずつ教える。
// 進行は lesson.ts。ここは、今の場面の画面（ランと同じ部品）を出し、押された物を返すだけ。
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CardArtHeroProvider } from '../../components/CardArtOwner'
import { CardStatProvider } from '../../components/CardStatRefs'
import { useAccount } from '../../context/AccountContext'
import { usePresentationSettings } from '../../presentation'
import { BattleView } from '../battle/BattleView'
import { readyVoice } from '../audio/voice'
import { FxCanvas } from '../fx/FxCanvas'
import { BlockWipe } from '../run/BlockWipe'
import { DeckViewer } from '../run/DeckViewer'
import { RelicChoice } from '../run/RelicChoice'
import { RewardLayer, type RewardDesk } from '../run/RewardLayer'
import { RunHeader } from '../run/RunHeader'
import { layoutMap, mapBox } from '../run/runLogic'
import type { RunTools } from '../run/runTools'
import { Scene } from '../run/Scene'
import type { RunClock } from '../run/useRunClock'
import { useRelicGlory } from '../run/useRelicGlory'
import { WorldMap } from '../run/WorldMap'
import { Sheet } from '../ui/kv'
import { LessonArt } from '../ui/lessonArt'
import { useKvSound } from '../ui/kvHooks'
import { useKit } from '../ui/useKit'
import { stageNow, useStageSize } from '../ui/useStageSize'
import { WindowHostContext } from '../ui/windowHost'
import { actPlace, elitePlace, relicPlace, type PlaceId } from '../world/places'
import { usePlace, world } from '../world/world'
import { preloadFaces } from './faces'
import { bandLow, type Box } from './bandPlace'
import { Figure } from './Figure'
import { Lesson, type LessonView } from './lesson'
import { HELLO } from './lessonScript'
import { LESSON_RELICS } from './practice'
import { Spotlight } from './Spotlight'
import { TalkWindow } from './TalkWindow'
import { TutorBand } from './TutorBand'
import { KEEP_VOICE, useSpokenVoice } from './useSpokenVoice'
import { FIRST_VOICE } from './voiceAhead'
import { voiceSrc } from './voiceLines'
import '../styles/run.css'
import '../styles/lesson.css'

const TUTOR_NAME = '歌言つかさ'

/** 場面ごとの、背景の場所と暗さ（本物のランと同じ。scenePlace.ts）。練習の相手は、第 1 層の強敵。 */
const PLACES: Readonly<Record<LessonView['scene'], { place: PlaceId; dim: number }>> = {
  arrive: { place: 'arrive', dim: 0 }, map: { place: actPlace(1), dim: 0.2 }, relic: { place: relicPlace(1), dim: 0.24 },
  battle: { place: elitePlace(1), dim: 0 }, reward: { place: elitePlace(1), dim: 0.34 }, farewell: { place: 'farewell', dim: 0 },
}

/** 練習では、プレイ時間を数えない。 */
const NO_CLOCK: RunClock = { take: () => 0, close: () => undefined }
const nothing = () => undefined

export function LessonScreen({ onExit }: { onExit: () => void }) {
  const { accountId } = useAccount()
  const { effectiveMotionLevel: motion } = usePresentationSettings()
  const sound = useKvSound()
  const [lesson] = useState(() => new Lesson({ accountId: accountId ?? '', sound, motion, onExit }))
  const { tutor, coach } = lesson
  const view = useSyncExternalStore(lesson.subscribe, lesson.getSnapshot)
  const { line, ask } = useSyncExternalStore(tutor.subscribe, tutor.getSnapshot)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [panel, setPanel] = useState<'skip' | 'hero' | 'deck' | null>(null)
  const [hp, setHp] = useState<{ current: number; max: number } | null>(null)
  /** 案内の帯を、下に出している（押す所が、上の方にある）。 */
  const [low, setLow] = useState(false)
  const placeBand = useCallback((box: Box | null) => setLow(now => bandLow(box, stageNow(), now)), [])
  const { fxRef, taken, glorify } = useRelicGlory()
  const { scene, trip, song, reward, figure, walking, wipe, failed } = view

  useEffect(() => { lesson.configure({ sound, motion, onExit }) }, [lesson, motion, onExit, sound])
  useEffect(() => {
    lesson.attach()
    return () => lesson.detach()
  }, [lesson])
  useEffect(preloadFaces, [])
  // 話している台詞の声（話す窓の行と、案内の帯で返す一言）。話す窓が閉じた・帯が引っこんだら、声も止まる。
  // 一言返した後に帯が元の案内へ戻った所では、止めない（帯は出たままなので、返した一言を言い終わるまで聞ける）。
  // 最初の台詞の声は、練習の用意を待つ間に読んでおく。
  useSpokenVoice(line ?? (ask?.reply ? ask : ask?.afterReply ? KEEP_VOICE : null))
  useEffect(() => {
    const first = voiceSrc(FIRST_VOICE)
    if (first) readyVoice(first)
  }, [])
  useEffect(() => sound.bgm(song, 900), [song, sound])

  useKit(trip?.run.characterId)
  const stage = useStageSize()
  const spot = useMemo(() => trip && (layoutMap(trip.map, mapBox(stage)).get(trip.run.currentNodeId) ?? null), [stage, trip])
  const { place, dim } = PLACES[scene]
  useEffect(() => { if (spot) world.from(spot) }, [place, spot])
  usePlace(place, dim)
  // 景色が組み替わる音（戦いへ入る時は、幕の音がある）。
  const seenPlace = useRef(place)
  useEffect(() => {
    if (seenPlace.current === place) return
    seenPlace.current = place
    if (scene !== 'battle') sound.se('wipe', { volume: 0.6 })
  }, [place, scene, sound])

  // Esc は「とばす」。窓や、相手を選んでいる途中の時は、そちらが使う。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (document.querySelector('.kv-sheet, .kv-overlay, [data-kv-escape]')) return
      setPanel(current => current ?? 'skip')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const askSkip = useCallback(() => setPanel('skip'), [])
  const closePanel = useCallback(() => setPanel(null), [])

  /** 報酬の命令は、サーバーに送らず、この場の旅にだけ起こす。 */
  const desk = useMemo<RewardDesk>(() => ({
    visit: lesson.visit,
    gold: async () => lesson.claim('gold'),
    relic: async () => undefined,
    potion: async () => lesson.claim('potion'),
    summon: async () => lesson.claim('summon'),
    card: async (cardId, where) => {
      if (where === 'deck') {
        lesson.claim({ card: cardId })
        return
      }
      lesson.notNow('toPack')
      throw new Error('not in the practice')
    },
  }), [lesson])

  if (!accountId) return null
  const run = trip?.run
  const tools: RunTools | null = run ? {
    accountId, run, busy: false,
    perform: async (_text, command) => {
      try {
        await command()
        return true
      } catch {
        return false
      }
    },
  } : null
  const onMap = scene === 'map' || scene === 'relic'
  const spotlight = line ?? ask

  return (
    <LessonArt.Provider value>
    <CardArtHeroProvider heroId={run?.characterId ?? null}>
      <CardStatProvider stats={run?.heroStats}>
        <WindowHostContext.Provider value={host}>
          <main ref={setHost} className="kv-screen kv-run kv-lesson" data-scene={scene} data-layer={scene === 'relic' || scene === 'reward' ? scene : undefined}>
            {trip && onMap && (
              <WorldMap snapshot={trip} locked={scene !== 'map' || !ask || walking} travelling={walking} losesReward={false}
                onMove={lesson.move} onEnterStart={lesson.depart} onReopen={nothing} />
            )}
            {scene === 'relic' && (
              <Scene title="はじまりのレリック" kind="relic">
                <RelicChoice relicIds={LESSON_RELICS} busy={taken !== null} confirmLabel="これを持っていく" taken={taken}
                  onChoose={relicId => { if (lesson.takeRelic(relicId)) void glorify(relicId).then(launch => launch('relics')) }} />
                <FxCanvas engineRef={fxRef} />
              </Scene>
            )}
            {trip && scene === 'battle' && (
              <BattleView accountId={accountId} snapshot={trip} kind="Elite" onReady={lesson.battleShown} onHp={setHp} onResolved={nothing} guide={coach} />
            )}
            {tools && scene === 'reward' && (
              <RewardLayer tools={tools} reward={reward} clock={NO_CLOCK} desk={desk} onClose={() => lesson.notNow('leave')}
                onDealt={lesson.cardsDealt} onRevealed={lesson.summonRevealed} onPassed={lesson.summonPassed} />
            )}
            {run && scene !== 'arrive' && scene !== 'farewell' && (
              <RunHeader run={run} hp={scene === 'battle' ? hp : null} inBattle={scene === 'battle'}
                onHero={() => setPanel('hero')} onDeck={() => setPanel('deck')} onPack={() => lesson.notNow('pack')} onMenu={askSkip} />
            )}

            {figure && <Figure pose={figure} face={figure === 'leave' ? 'wink' : HELLO[0].face} />}
            {spotlight?.at && <Spotlight key={`${line ? 'talk' : 'wait'}:${spotlight.at}`} at={spotlight.at} mode={line ? 'talk' : 'wait'} onBox={line ? undefined : placeBand} />}
            {!line && ask && <TutorBand ask={ask} name={TUTOR_NAME} low={low} onRepeat={tutor.repeat} onSkip={askSkip} />}
            {line && (
              <TalkWindow id={line.key} face={line.face} text={line.text} name={TUTOR_NAME} shout={line.shout} high={line.high} standing={figure === 'close'}
                paused={panel === 'skip'} onNext={tutor.next} onSkip={askSkip} />
            )}

            {(panel === 'hero' || panel === 'deck') && run && <DeckViewer key={panel} run={run} start={panel} onClose={closePanel} />}
            {panel === 'skip' && !failed && (
              <Sheet title="チュートリアルをとばす" onClose={closePanel} closeLabel="続ける" className="kv-confirm">
                <p>メニューの「チュートリアル」から、いつでも最初から練習できます。</p>
                <div className="kv-sheet__foot">
                  <button type="button" className="kv-btn kv-btn--key" onClick={lesson.quit}>メニューへ戻る</button>
                </div>
              </Sheet>
            )}
            {failed && (
              <Sheet title="チュートリアルを始められませんでした" modal className="kv-confirm">
                <p>サーバーにつながりませんでした。少し待ってから、もう一度お試しください。</p>
                <div className="kv-sheet__foot">
                  <button type="button" className="kv-btn" onClick={lesson.quit}>メニューへ戻る</button>
                  <button type="button" className="kv-btn kv-btn--key" onClick={lesson.retry}>もう一度</button>
                </div>
              </Sheet>
            )}
            {wipe && <BlockWipe look={wipe.look} phase={wipe.phase} from={spot} />}
          </main>
        </WindowHostContext.Provider>
      </CardStatProvider>
    </CardArtHeroProvider>
    </LessonArt.Provider>
  )
}
