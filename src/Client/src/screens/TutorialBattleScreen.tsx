import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAudio } from '../audio'
import { selectSe } from '../audio/audioManifest'
import { setBattleRunSlot } from '../api/client'
import { finishTutorial, startTutorial } from '../api/tutorial'
import type { BattleStateDto, RunSnapshotDto } from '../api/types'
import {
  BATTLE_SHUTTER_CLOSE_MS,
  BATTLE_SHUTTER_HOLD_MS,
  BATTLE_SHUTTER_OPEN_MS,
  BattleStartShutter,
} from '../components/BattleStartShutter'
import { CardArtHeroProvider } from '../components/CardArtOwner'
import { useDialogue, type DialogueScene } from '../dialogue'
import {
  TSUKASA,
  TUTORIAL_BATTLE_ROWS,
  TUTORIAL_SKIP_CONFIRM,
  tutorialReaction,
  tutorialSegments,
  usedLaterInScript,
  type TutorialRow,
  type TutorialWait,
} from '../dialogue/scripts/tutorialBattle'
import { BattleScreen } from './BattleScreen'
import type { BattleTutorialControl, TutorialBattleAction } from './battleScreen/tutorialControl'
import { TutorialGuide } from './tutorial/TutorialGuide'
import { focusSelector } from './tutorial/tutorialFocus'
import type { ArtTheme } from '../presentation/presentationSettings'
import { usePresentationSettings } from '../presentation/PresentationContext'
import { standingImage, type TSUKASA_EXPRESSIONS } from '../presentation/assets'
import './TutorialBattleScreen.css'

/**
 * バトルのチュートリアル（docs/proposed-tutorial-script.md、2026-12-01）。
 * 通常のランとは別の保存先で戦闘を用意し（/tutorial/start）、戦闘画面をチュートリアルとして動かす。
 * 説明はつかさの会話（中央の大きな立ち絵）で行い、操作を待つ間は立ち絵を消して画面中央の帯で案内する。
 * 指示以外の操作は使わせず、帯の文を一言の反応に替える。終わったら（SKIP でも）片付けてメインメニューへ戻る。
 */

/** 反応の台詞を帯に出しておく時間（ms）。 */
const REACTION_MS = 2600
/** 始めた時、背景が暗がりから浮かび上がってからつかさが登場するまで（ms。CSS の tutorial-backdrop-in と合わせる）。 */
const BACKDROP_FADE_MS = 520
/** 戦闘画面の上に開く一覧などのウインドウ（会話の層は除く）。開いている間は帯と注目表示を隠す。 */
const LIST_WINDOW_SELECTOR = '[role="dialog"]:not(.dlg), .tutorial-battle .battle-replay'
const sleep = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms))

type Props = {
  accountId: string
  onExit: () => void
}

type Waiting = {
  /** 帯のある台本の行（この行の後で操作を待つ）。 */
  rowId: string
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
  if (wait.kind === 'play-card') return action.kind === 'play-card' && action.cardId === wait.cardId
  if (wait.kind === 'potion') return action.kind === 'potion' && action.potionId === wait.potionId
  return true
}

class TutorialAborted extends Error {}

export function TutorialBattleScreen({ accountId, onExit }: Props) {
  const dialogue = useDialogue()
  const { playSe } = useAudio()
  const [snapshot, setSnapshot] = useState<RunSnapshotDto | null>(null)
  const [guide, setGuide] = useState<{ rewards: boolean; next: () => void } | null>(null)
  const victoryRef = useRef<BattleStateDto | null>(null)
  const rememberVictory = useCallback((state: BattleStateDto | null) => {
    if (state?.outcome === 'Victory') victoryRef.current = state
  }, [])
  const [reviewRows, setReviewRows] = useState<TutorialRow[] | null>(null)
  const [battleShown, setBattleShown] = useState(false)
  const [focus, setFocus] = useState<{ selector: string; mode: 'talk' | 'wait' } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shutter, setShutter] = useState<'closing' | 'opening' | null>(null)
  // 画面転換から最初の説明が出るまでは、戦闘画面にカーソルを当てても説明（能力など）を出さない。
  const [inputBlocked, setInputBlocked] = useState(false)
  const [listWindowOpen, setListWindowOpen] = useState(false)

  const waitingRef = useRef<Waiting | null>(null)
  const lastIdleRef = useRef<BattleStateDto | null>(null)
  const idleWaitersRef = useRef<IdleWaiter[]>([])
  const outcomeRef = useRef<{ promise: Promise<'Victory' | 'Defeat'>; resolve: (o: 'Victory' | 'Defeat') => void } | null>(null)
  const reactionTimerRef = useRef<number | null>(null)
  /** チュートリアル全体で指示以外の操作をした回数（5 回目から大きな「こら～！！！」が混ざる）。 */
  const mistakesTotalRef = useRef(0)
  const discardAttemptsRef = useRef(0)
  /** 今出したい帯（一覧のウインドウが開いている間は隠し、閉じたら戻す）。 */
  const bandRef = useRef<{ text: string; shout?: boolean } | null>(null)
  const listWindowOpenRef = useRef(false)
  const exitedRef = useRef(false)
  if (outcomeRef.current === null) {
    let resolve: (o: 'Victory' | 'Defeat') => void = () => undefined
    const promise = new Promise<'Victory' | 'Defeat'>(r => { resolve = r })
    outcomeRef.current = { promise, resolve }
  }

  const setBand = useCallback((text: string | null, options?: { shout?: boolean }) => {
    bandRef.current = text === null ? null : { text, shout: options?.shout }
    if (!listWindowOpenRef.current) dialogue.showBand(text, options)
  }, [dialogue])

  // デッキの一覧などのウインドウが開いたら、帯と注目表示を隠す（ウインドウが手前に見えるように）。閉じたら戻す。
  useEffect(() => {
    const timer = window.setInterval(() => {
      const open = document.querySelector(LIST_WINDOW_SELECTOR) !== null
      if (open === listWindowOpenRef.current) return
      listWindowOpenRef.current = open
      setListWindowOpen(open)
      const band = bandRef.current
      if (open) dialogue.showBand(null)
      else if (band) dialogue.showBand(band.text, { shout: band.shout })
    }, 120)
    return () => window.clearInterval(timer)
  }, [dialogue])

  // completed: 最後まで終えた（勝って、おわりの会話まで見た）。サーバーが済みとして記録する。
  const exit = useCallback(async (completed = false) => {
    if (exitedRef.current) return
    exitedRef.current = true
    setBand(null)
    try { await finishTutorial(accountId, completed) } catch { /* 片付けに失敗しても戻る（次の開始で作り直す） */ }
    setBattleRunSlot(null)
    onExit()
  }, [accountId, onExit, setBand])

  // 戦闘の操作待ちを待つ（accept を満たす状態が来るまで）。
  const waitIdle = useCallback((accept: (state: BattleStateDto) => boolean) =>
    new Promise<BattleStateDto>(resolve => {
      const last = lastIdleRef.current
      if (last && accept(last)) resolve(last)
      else idleWaitersRef.current.push({ accept, resolve })
    }), [])

  const control = useMemo<BattleTutorialControl>(() => ({
    allow: (action, preview = false) => {
      const waiting = waitingRef.current
      // 説明の途中・演出の途中は何もしない（会話の層が操作を止めているので、普通はここに来ない）。
      if (!waiting || waiting.acted) return false
      if (matches(waiting.wait, action)) {
        if (preview) return true
        waiting.acted = true
        setReviewRows(null)
        waiting.revision = lastIdleRef.current?.actionRevision ?? -1
        if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
        setBand(null)
        setFocus(null)
        waiting.resolve()
        return true
      }
      // 指示以外の操作: 使わせずに一言返す（帯の文を一時的に替える）。
      const attempted = action.kind === 'play-card' ? 'card' : action.kind
      const reaction = tutorialReaction(waiting.wait, attempted, {
        discardAttempts: discardAttemptsRef.current,
        mistakesHere: waiting.mistakes,
        mistakesTotal: mistakesTotalRef.current,
        skillLater: attempted === 'tactical' || attempted === 'ultimate'
          ? usedLaterInScript(waiting.rowId, attempted)
          : false,
      })
      if (attempted === 'card') waiting.mistakes += 1
      // ポーションを捨てようとした回数は、ほかの間違いとは別に数える（専用の台詞を順番に出すため）。
      if (attempted === 'discard-potion') discardAttemptsRef.current += 1
      else mistakesTotalRef.current += 1
      setBand(reaction.shout ? reaction.text : `${TSUKASA.name}：${reaction.text}`, { shout: reaction.shout })
      if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
      reactionTimerRef.current = window.setTimeout(() => {
        reactionTimerRef.current = null
        if (waitingRef.current === waiting && !waiting.acted) setBand(waiting.band)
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
  }), [setBand])

  const { settings: { artTheme } } = usePresentationSettings()
  // 台本の行をシーンにして出す（行ごとに注目する部品を替える）。SKIP されたら中断する。
  const talk = useCallback(async (rows: TutorialRow[], options: { entrance?: boolean } = {}) => {
    const scene: DialogueScene = {
      id: `tutorial-${rows[0].id}`,
      cast: { center: TSUKASA },
      skipConfirm: TUTORIAL_SKIP_CONFIRM,
      entrance: options.entrance,
      lines: rows.map(row => ({ side: 'center' as const, expression: faceFor(row, artTheme), text: row.text, shout: row.shout })),
      onLineStart: (index) => {
        const selector = focusSelector(rows[index]?.focus ?? null)
        setFocus(selector ? { selector, mode: 'talk' } : null)
      },
    }
    const result = await dialogue.play(scene)
    setFocus(null)
    if (result.status === 'skipped') throw new TutorialAborted()
  }, [dialogue, artTheme])

  // 帯で操作を待つ。指示どおりの操作が始まったら解決する。
  const awaitAction = useCallback((rowId: string, wait: TutorialWait, band: string, focusName: string | null) =>
    new Promise<number>(resolve => {
      const waiting: Waiting = {
        rowId, wait, band, acted: false, revision: -1, mistakes: 0,
        resolve: () => resolve(waiting.revision),
      }
      waitingRef.current = waiting
      setBand(band)
      const selector = focusSelector(focusName)
      setFocus(selector ? { selector, mode: 'wait' } : null)
    }), [setBand])

  // 復習では直前の説明だけを流す。カードの使用や待っている操作は進めない。
  async function review() {
    const waiting = waitingRef.current
    if (!reviewRows || !waiting || waiting.acted) return
    waitingRef.current = null
    if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current)
    setBand(null)
    try {
      await talk(reviewRows)
      waitingRef.current = waiting
      setBand(waiting.band)
      const selector = focusSelector(reviewRows[reviewRows.length - 1].focus)
      setFocus(selector ? { selector, mode: 'wait' } : null)
    } catch (e) {
      if (e instanceof TutorialAborted) void exit()
      else setError((e as Error).message)
    }
  }

  // 台本の進行。
  useEffect(() => {
    let cancelled = false
    const showGuide = (rewards: boolean) => new Promise<void>(resolve => {
      if (rewards) void playSe(selectSe('reward', 'tutorial-reward'))
      setGuide({ rewards, next: () => { setGuide(null); resolve() } })
    })
    const run = async () => {
      // 登場の演出で出す立ち絵（きれいな絵は大きい）を、背景が出ている間に読み込んでおく。
      for (const expression of new Set(TUTORIAL_BATTLE_ROWS.map(row => faceFor(row, artTheme)))) {
        new Image().src = standingImage('tsukasa', expression, artTheme).src
      }
      setBattleRunSlot('tutorial')
      const started = await startTutorial(accountId)
      if (cancelled) return
      setSnapshot(started)
      // 背景が暗がりから浮かび上がるのを待ってから、つかさが光と一緒に登場する。
      await sleep(BACKDROP_FADE_MS)
      if (cancelled) return
      void playSe(selectSe('gauge', 'tutorial-entrance'))
      await talk(tutorialRows('0-1', '0-3'), { entrance: true })
      if (cancelled) return
      await showGuide(false)
      if (cancelled) return
      await talk(tutorialRows('0-4', '0-4'))
      // 画面転換: シャッターを閉じ、裏で戦闘画面に切り替えてから開く。
      setInputBlocked(true)
      setShutter('closing')
      await sleep(BATTLE_SHUTTER_CLOSE_MS)
      setBattleShown(true)
      await sleep(BATTLE_SHUTTER_HOLD_MS)
      setShutter('opening')
      await sleep(BATTLE_SHUTTER_OPEN_MS)
      setShutter(null)
      await waitIdle(() => true)
      setInputBlocked(false)
      for (const segment of tutorialSegments('1-1', '3-7')) {
        if (cancelled) return
        // 奥義の後は同じ操作待ち・演出完了通知を使い、会話を開かずに次を案内する。
        const lines = segment.rows.filter(row => !row.reviewOnly)
        if (lines.length) await talk(lines)
        if (!segment.wait || !segment.band) continue
        const last = segment.rows[segment.rows.length - 1]
        setReviewRows(segment.rows)
        const before = await awaitAction(last.id, segment.wait, segment.band, last.focus)
        waitingRef.current = null
        // 操作の処理と演出が終わるまで待つ（最後の READY は決着で終わる）。
        await Promise.race([
          waitIdle(state => state.actionRevision !== undefined && state.actionRevision > before),
          outcomeRef.current!.promise,
        ])
      }
      const outcome = await outcomeRef.current!.promise
      if (cancelled) return
      if (outcome !== 'Victory') return exit()
      await talk(tutorialRows('4-1', '4-2a'))
      if (cancelled) return
      setBattleShown(false)
      // 報酬の練習では、戦闘後のHPとポーションを引き継ぐ。通常ランの確定処理は呼ばない。
      const victory = victoryRef.current
      if (victory) {
        const hero = victory.allies.find(actor => actor.definitionId === 'hero')
        setSnapshot({ ...started, run: {
          ...started.run, currentHp: hero?.currentHp ?? started.run.currentHp, backpack: victory.backpack,
        } })
      }
      await showGuide(true)
      if (cancelled) return
      await talk(tutorialRows('4-4', '4-5'))
      await exit(true)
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
    <div className="tutorial-battle" data-finale={reviewRows?.[0]?.reviewOnly || undefined}>
      {snapshot && battleShown ? (
        <CardArtHeroProvider heroId={snapshot.run.characterId}>
          <BattleScreen
            accountId={accountId}
            snapshot={snapshot}
            onBattleResolved={() => undefined}
            onBattleStateChange={rememberVictory}
            tutorial={control}
          />
        </CardArtHeroProvider>
      ) : (
        <div className="tutorial-battle__backdrop" aria-hidden="true" />
      )}
      {guide && snapshot && (
        <TutorialGuide snapshot={snapshot} accountId={accountId} rewards={guide.rewards}
          onContinue={guide.next} onExit={() => void exit()} />
      )}
      {reviewRows && focus?.mode === 'wait' && !listWindowOpen && (
        <button type="button" className="lesson-review" onClick={review}>説明を見直す・スキップ</button>
      )}
      {inputBlocked && <div className="tutorial-battle__blocker" aria-hidden="true" data-testid="tutorial-blocker" />}
      {shutter && <BattleStartShutter phase={shutter} />}
      {focus && !listWindowOpen && <TutorialSpotlight selector={focus.selector} mode={focus.mode} />}
    </div>
  )
}

// 表情だけ行に合わせて変える。従来版は元の台本の表情を使う。
const faces: Readonly<Partial<Record<string, keyof typeof TSUKASA_EXPRESSIONS>>> = {
  '0-2': 'talk', '0-4': 'cheer', '1-3': 'serious', '1-5': 'talk', '1-9': 'sparkle',
  '1-11': 'proud', '1-14': 'serious', '1-17': 'beam', '2-1': 'talk', '2-2': 'panic',
  '2-3': 'cheer', '2-6': 'proud', '2-10': 'thinking', '2-13': 'sparkle', '2-16': 'squeeze',
  '2-18': 'pout', '3-2': 'relieved', '3-6': 'cheer', '4-1': 'beam', '4-2a': 'sparkle',
  '4-4': 'calm', '4-5': 'cheer',
}

function faceFor(row: TutorialRow, theme: ArtTheme) {
  return theme === 'character' ? faces[row.id] ?? row.expression : row.expression
}

function tutorialRows(fromId: string, toId: string): TutorialRow[] {
  return tutorialSegments(fromId, toId).flatMap(segment => segment.rows)
}

/** 注目の要素を探す。手札は最初の 1 枚だけ、それ以外は当てはまる要素をすべて囲む（敵の体＋頭上の予告など）。 */
function findTargets(selector: string): HTMLElement[] {
  if (selector.startsWith('.hand ')) {
    const first = document.querySelector<HTMLElement>(selector)
    return first ? [first] : []
  }
  return Array.from(document.querySelectorAll<HTMLElement>(selector))
}

/**
 * 注目表示。要素は動く（手札の扇・演出）ので、表示中は位置を測り直し続ける。
 * - 説明中（talk）: 位置を会話の層へ渡し、会話の層が暗さに穴を開けて枠を出す（立ち絵・ウインドウより奥）。
 * - 操作待ち（wait）: 押してほしい要素に data-tutorial-pulse を付け、その縁に沿って光を脈打たせる（CSS）。
 */
function TutorialSpotlight({ selector, mode }: { selector: string; mode: 'talk' | 'wait' }) {
  const dialogue = useDialogue()
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  // 押してほしい物（手札のカード・戦技・奥義・READY）は、四角い枠と暗さの代わりに、その縁に沿って光を脈打たせる。
  const pulse = mode === 'wait'
  const stage = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.app-stage') : null

  useEffect(() => {
    if (!stage) return
    let frame = 0
    let pulsed: HTMLElement | null = null
    const measure = () => {
      const targets = findTargets(selector)
      if (pulse) {
        // カードやボタンは描き直しで要素が替わるので、毎回付け直す。
        const next = targets[0] ?? null
        if (pulsed !== next) {
          pulsed?.removeAttribute('data-tutorial-pulse')
          next?.setAttribute('data-tutorial-pulse', '')
          pulsed = next
        }
      }
      if (targets.length === 0) {
        setRect(null)
      } else {
        const stageRect = stage.getBoundingClientRect()
        const scale = stage.offsetWidth > 0 ? stageRect.width / stage.offsetWidth : 1
        const rects = targets.map(target => target.getBoundingClientRect())
        const left = Math.min(...rects.map(r => r.left))
        const top = Math.min(...rects.map(r => r.top))
        const right = Math.max(...rects.map(r => r.right))
        const bottom = Math.max(...rects.map(r => r.bottom))
        const next = {
          x: Math.round((left - stageRect.left) / scale),
          y: Math.round((top - stageRect.top) / scale),
          w: Math.round((right - left) / scale),
          h: Math.round((bottom - top) / scale),
        }
        setRect(prev => prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h ? prev : next)
      }
      frame = window.requestAnimationFrame(measure)
    }
    measure()
    return () => {
      window.cancelAnimationFrame(frame)
      pulsed?.removeAttribute('data-tutorial-pulse')
    }
  }, [selector, stage, pulse])

  const pad = 6
  const box = rect ? { left: rect.x - pad, top: rect.y - pad, width: rect.w + pad * 2, height: rect.h + pad * 2 } : null

  // 説明中は会話の層に注目の位置を渡す。
  const talkBox = mode === 'talk' ? box : null
  useEffect(() => {
    dialogue.setFocus(talkBox)
  }, [dialogue, talkBox?.left, talkBox?.top, talkBox?.width, talkBox?.height]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => dialogue.setFocus(null), [dialogue])

  return null
}
