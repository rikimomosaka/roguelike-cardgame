// 画面を切り替えても、実戦の席や状態は変えない。開いた時点の記録を Projector にだけ渡す。
import { useCallback, useEffect, useRef, useState } from 'react'
import { getBattleReplay } from '../../api/battle'
import type { BattleDirector } from './director'
import type { Projector } from './projector'
import { stepsOf, watchableOf, type Watched, type WatchStep } from './takeover'

export type Watch = Watched & {
  id: number
  turn: number
  steps: readonly WatchStep[]
  status: 'loading' | 'lost' | 'loaded'
  /** 完了した手数。0 は最初の行動の前。 */
  at: number
  running: boolean
}

export function useTakeover(accountId: string, director: BattleDirector, projector: Projector, mine: string | null) {
  const [watch, setWatch] = useState<Watch | null>(null)
  // 解除・開き直し・画面を離れた後に、前の通信の返事を映さない。
  const serial = useRef(0)
  useEffect(() => () => { serial.current++ }, [])

  const read = useCallback(async (current: Watch) => {
    const { id, turn, participantId, actorId } = current
    try {
      const feed = await getBattleReplay(accountId, { participantId, actorInstanceId: actorId, turn })
      if (serial.current !== id) return
      const steps = stepsOf(feed.entries, current, turn)
      if (steps.length) projector.still(steps[0].stateBefore)
      setWatch({ ...current, steps, status: 'loaded' })
    } catch {
      if (serial.current === id) setWatch({ ...current, status: 'lost' })
    }
  }, [accountId, projector])

  const open = useCallback((actorId: string) => {
    const state = director.latest
    const who = state && watchableOf(state, actorId, mine)
    if (!state || !who) return
    const current: Watch = { ...who, id: ++serial.current, turn: state.turn, status: 'loading', steps: [], at: 0, running: false }
    // 読み込み中と、まだ行動していない時は、今の画面で止めておく。
    projector.sitAt(who, mine)
    projector.still(state)
    setWatch(current)
    void read(current)
  }, [director, mine, projector, read])

  const close = useCallback(() => {
    serial.current++
    projector.clear()
    projector.sitAs(null)
    setWatch(null)
  }, [projector])

  function retry() {
    if (watch?.status !== 'lost') return
    const next = { ...watch, status: 'loading' as const }
    setWatch(next)
    void read(next)
  }

  async function play(one: boolean) {
    if (!watch || watch.running || !watch.steps.length) return
    const { id, steps } = watch
    const start = watch.at === steps.length ? 0 : watch.at
    if (start === 0) projector.still(steps[0].stateBefore)
    setWatch({ ...watch, at: start, running: true })
    for (let at = start; at < steps.length; at++) {
      // 静止・解除したら run は false。続きや遅れて届いた完了で画面を上書きしない。
      if (!await projector.run([steps[at]]) || serial.current !== id) return
      const more = !one && at + 1 < steps.length
      setWatch({ ...watch, at: at + 1, running: more })
      if (!more) return
    }
  }

  /** 一時停止は、再生途中の 1 手の開始位置に戻す。 */
  function stopAt(at: number) {
    if (!watch?.steps.length) return
    const to = Math.max(0, Math.min(at, watch.steps.length))
    projector.still(to === 0 ? watch.steps[0].stateBefore : watch.steps[to - 1].stateAfter)
    setWatch({ ...watch, at: to, running: false })
  }

  return {
    watch, open, close, retry,
    toggle: () => watch?.running ? stopAt(watch.at) : void play(false),
    restart: () => stopAt(0),
    back: () => stopAt((watch?.at ?? 0) - 1),
    forward: () => void play(true),
  }
}
