import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { setBattleRunSlot } from '../api/client'
import { finishTutorial, startTutorial } from '../api/tutorial'
import type { BattleStateDto, RunSnapshotDto } from '../api/types'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { useDialogue, type DialogueScene } from '../dialogue'
import {
  TSUKASA,
  TUTORIAL_SKIP_CONFIRM,
  tutorialReaction,
  tutorialSegments,
  type TutorialRow,
  type TutorialWait,
} from '../dialogue/scripts/tutorialBattle'
import { BattleScreen } from './BattleScreen'
import type { BattleTutorialControl, TutorialBattleAction } from './battleScreen/tutorialControl'
import { focusSelector } from './tutorial/tutorialFocus'
import './TutorialBattleScreen.css'

/**
 * バトルのチュートリアル（docs/proposed-tutorial-script.md、2026-12-01）。
 * 通常のランとは別の保存先で戦闘を用意し（/tutorial/start）、戦闘画面をチュートリアルとして動かす。
 * 説明はつかさの会話（中央の大きな立ち絵）で行い、操作を待つ間は立ち絵を消して画面中央の帯で案内する。
 * 指示以外の操作は使わせず、帯の文を一言の反応に替える。終わったら（SKIP でも）片付けてメインメニューへ戻る。
 */

/** 反応の台詞を帯に出しておく時間（ms）。 */
const REACTION_MS = 2600

type Props = {
  accountId: string
  onExit: () => void
}

type Waiting = {
  wait: TutorialWait
  band: string
  acted: boolean
  revision: number
  mistakes: number
  resolve: () => void
}

type IdleWaiter = { accept: (state: BattleStateDto) => boolean; resolve: (state: BattleStateDto) => void }

function matches(wait: TutorialWait, action: TutorialBattleAction): boolean {
  if (wait.kind !== action.kind) return false
  return wait.kind !== 'play-card' || (action.kind === 'play-card' && action.cardId === wait.cardId)
}

class TutorialAborted extends Error {}

export function TutorialBattleScreen({ accountId, onExit }: Props) {
  const dialogue = useDialogue()
  const [snapshot, setSnapshot] = useState<RunSnapshotDto | null>(null)
  const [battleShown, setBattleShown] = useState(false)
  const [focus, setFocus] = useState<{ selector: string; mode: 'talk' | 'wait' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const waitingRef = useRef<Waiting | null>(null)
  const lastIdleRef = useRef<BattleStateDto | null>(null)
  const idleWaitersRef = useRef<IdleWaiter[]>([])
  const outcomeRef = useRef<{ promise: Promise<'Victory' | 'Defeat'>; resolve: (o: 'Victory' | 'Defeat') => void } | null>(null)
  const reactionTimerRef = useRef<number | null>(null)
  const exitedRef = useRef(false)
  if (outcomeRef.current === null) {
    let resolve: (o: 'Victory' | 'Defeat') => void = () => undefined
    const promise = new Promise<'Victory' | 'Defeat'>(r => { resolve = r })
    outcomeRef.current = { promise, resolve }
  }

  const exit = useCallback(async () => {
    if (exitedRef.current) return
    exitedRef.current = true
    dialogue.showBand(null)
    try { await finishTutorial(accountId) } catch { /* 片付けに失敗しても戻る（次の開始で作り直す） */ }
    setBattleRunSlot(null)
    onExit()
  }, [accountId, dialogue, onExit])

  // 戦闘の操作待ちを待つ（accept を満たす状態が来るまで）。
  const waitIdle = useCallback((accept: (state: BattleStateDto) => boolean) =>
    new Promise<BattleStateDto>(resolve => {
      const last = lastIdleRef.current
      if (last && accept(last)) resolve(last)
      else idleWaitersRef.current.push({ accept, resolve })
    }), [])

  const control = useMemo<BattleTutorialControl>(() => ({
    allow: (action) => {
      const waiting = waitingRef.current
      // 説明の途中・演出の途中は何もしない（会話の層が操作を止めているので、普通はここに来ない）。
      if (!waiting || waiting.acted) return false
      if (matches(waiting.wait, action)) {
        waiting.acted = true
        waiting.revision = lastIdleRef.current?.actionRevision ?? -1
        if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
        dialogue.showBand(null)
        setFocus(null)
        waiting.resolve()
        return true
      }
      // 指示以外の操作: 使わせずに一言返す（帯の文を一時的に替える）。
      const attempted = action.kind === 'play-card' ? 'card' : action.kind === 'ready' ? 'ready' : 'skill'
      const text = tutorialReaction(waiting.wait, attempted, attempted === 'card' && waiting.mistakes > 0)
      if (attempted === 'card') waiting.mistakes += 1
      dialogue.showBand(`つかさ：${text}`)
      if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
      reactionTimerRef.current = window.setTimeout(() => {
        reactionTimerRef.current = null
        if (waitingRef.current === waiting && !waiting.acted) dialogue.showBand(waiting.band)
      }, REACTION_MS)
      return false
    },
    onIdle: (state) => {
      lastIdleRef.current = state
      const pending = idleWaitersRef.current
      idleWaitersRef.current = []
      for (const waiter of pending) {
        if (waiter.accept(state)) waiter.resolve(state)
        else idleWaitersRef.current.push(waiter)
      }
    },
    onOutcome: (outcome) => outcomeRef.current?.resolve(outcome),
  }), [dialogue])

  // 台本の行をシーンにして出す（行ごとに注目する部品を替える）。SKIP されたら中断する。
  const talk = useCallback(async (rows: TutorialRow[]) => {
    const scene: DialogueScene = {
      id: `tutorial-${rows[0].id}`,
      cast: { center: TSUKASA },
      skipConfirm: TUTORIAL_SKIP_CONFIRM,
      lines: rows.map(row => ({ side: 'center' as const, expression: row.expression, text: row.text })),
      onLineStart: (index) => {
        const selector = focusSelector(rows[index]?.focus ?? null)
        setFocus(selector ? { selector, mode: 'talk' } : null)
      },
    }
    const result = await dialogue.play(scene)
    setFocus(null)
    if (result.status === 'skipped') throw new TutorialAborted()
  }, [dialogue])

  // 帯で操作を待つ。指示どおりの操作が始まったら解決する。
  const awaitAction = useCallback((wait: TutorialWait, band: string, focusName: string | null) =>
    new Promise<number>(resolve => {
      const waiting: Waiting = {
        wait, band, acted: false, revision: -1, mistakes: 0,
        resolve: () => resolve(waiting.revision),
      }
      waitingRef.current = waiting
      dialogue.showBand(band)
      const selector = focusSelector(focusName)
      setFocus(selector ? { selector, mode: 'wait' } : null)
    }), [dialogue])

  // 台本の進行。
  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setBattleRunSlot('tutorial')
      const started = await startTutorial(accountId)
      if (cancelled) return
      setSnapshot(started)
      await talk(tutorialRows('0-1', '0-3'))
      setBattleShown(true)
      await waitIdle(() => true)
      for (const segment of tutorialSegments('1-1', '3-7')) {
        if (cancelled) return
        await talk(segment.rows)
        if (!segment.wait || !segment.band) continue
        const before = await awaitAction(segment.wait, segment.band, segment.rows[segment.rows.length - 1].focus)
        waitingRef.current = null
        // 操作の処理と演出が終わるまで待つ（最後の READY は決着で終わる）。
        await Promise.race([
          waitIdle(state => state.actionRevision !== undefined && state.actionRevision > before),
          outcomeRef.current!.promise,
        ])
      }
      await outcomeRef.current!.promise
      if (cancelled) return
      await talk(tutorialRows('4-1', '4-4'))
      await exit()
    }
    run().catch(e => {
      if (cancelled) return
      if (e instanceof TutorialAborted) void exit()
      else setError((e as Error).message)
    })
    return () => {
      cancelled = true
      if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
      dialogue.showBand(null)
      setBattleRunSlot(null)
    }
    // 進行は画面を開いた時に一度だけ始める。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error) {
    return (
      <div className="tutorial-battle tutorial-battle--error">
        <p>チュートリアルを始められませんでした。</p>
        <p className="tutorial-battle__detail">{error}</p>
        <button type="button" onClick={() => void exit()}>メインメニューへ戻る</button>
      </div>
    )
  }

  return (
    <div className="tutorial-battle">
      {snapshot && battleShown ? (
        <CardArtHeroProvider heroId={snapshot.run.characterId}>
          <BattleScreen
            accountId={accountId}
            snapshot={snapshot}
            onBattleResolved={() => undefined}
            tutorial={control}
          />
        </CardArtHeroProvider>
      ) : (
        <div className="tutorial-battle__backdrop" aria-hidden="true" />
      )}
      {focus && <TutorialSpotlight selector={focus.selector} mode={focus.mode} />}
    </div>
  )
}

function tutorialRows(fromId: string, toId: string): TutorialRow[] {
  return tutorialSegments(fromId, toId).flatMap(segment => segment.rows)
}

/**
 * 注目表示。指定した要素を枠で囲む。操作待ちの間は周りを暗くする（クリックは素通り）。
 * 要素は動く（手札の扇・演出）ので、表示中は位置を測り直し続ける。
 */
function TutorialSpotlight({ selector, mode }: { selector: string; mode: 'talk' | 'wait' }) {
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const stage = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.app-stage') : null

  useEffect(() => {
    if (!stage) return
    let frame = 0
    const measure = () => {
      const target = document.querySelector<HTMLElement>(selector)
      if (!target) {
        setRect(null)
      } else {
        const stageRect = stage.getBoundingClientRect()
        const scale = stage.offsetWidth > 0 ? stageRect.width / stage.offsetWidth : 1
        const r = target.getBoundingClientRect()
        const next = {
          x: Math.round((r.left - stageRect.left) / scale),
          y: Math.round((r.top - stageRect.top) / scale),
          w: Math.round(r.width / scale),
          h: Math.round(r.height / scale),
        }
        setRect(prev => prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h ? prev : next)
      }
      frame = window.requestAnimationFrame(measure)
    }
    measure()
    return () => window.cancelAnimationFrame(frame)
  }, [selector, stage])

  if (!stage || !rect) return null
  const pad = 6
  const box = { left: rect.x - pad, top: rect.y - pad, width: rect.w + pad * 2, height: rect.h + pad * 2 }
  const stageW = stage.offsetWidth
  const stageH = stage.offsetHeight
  return createPortal(
    <>
      {/* 操作待ちの間は、枠の外を 4 枚の板で暗くする（クリックは素通り）。 */}
      {mode === 'wait' && (
        <div className="tutorial-spotlight-dim" aria-hidden="true">
          <div style={{ left: 0, top: 0, width: stageW, height: Math.max(0, box.top) }} />
          <div style={{ left: 0, top: box.top + box.height, width: stageW, height: Math.max(0, stageH - box.top - box.height) }} />
          <div style={{ left: 0, top: box.top, width: Math.max(0, box.left), height: box.height }} />
          <div style={{ left: box.left + box.width, top: box.top, width: Math.max(0, stageW - box.left - box.width), height: box.height }} />
        </div>
      )}
      <div
        className={`tutorial-spotlight tutorial-spotlight--${mode}`}
        data-testid="tutorial-spotlight"
        style={box}
        aria-hidden="true"
      />
    </>,
    stage,
  )
}
