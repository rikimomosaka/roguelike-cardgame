// src/Client/src/v2/ui/kvHooks.ts
// ドットファンタジー（v2）の共通の hook（音・説明・数字の数え上げ）。
import { useEffect, useMemo, useState, type FocusEvent } from 'react'
import { useAudio } from '../../audio'
import { useSoundEnabled } from '../../audio/soundSwitch'
import { useTooltipTarget, type TooltipContent } from '../../components/Tooltip'
import { kvCue, type KvCue } from '../audio/cues'
import { kvTrack, type SongId } from '../audio/songs'

export type KvSound = {
  /** lift = 高さを何半音上げるか（金貨・槌だけ）。 */
  se: (cue: KvCue, options?: { volume?: number; pan?: number; lift?: number }) => void
  bgm: (song: SongId, fadeMs?: number) => void
  stop: (fadeMs?: number) => void
  duck: (multiplier: number, rampMs?: number) => void
  combo: (combo: number) => void
}

export function useKvSound(): KvSound {
  const { playSe, playBgm, stopBgm, setBgmDuck, playComboTone } = useAudio()
  return useMemo<KvSound>(() => ({
    se: (cue, { lift, ...options } = {}) => { void playSe(kvCue(cue, lift ? { ...options, detuneCents: lift * 100 } : options)) },
    bgm: (song, fadeMs) => playBgm(kvTrack(song), { fadeMs }),
    stop: (fadeMs) => stopBgm({ fadeMs }),
    duck: (multiplier, rampMs) => setBgmDuck(multiplier, rampMs),
    combo: (combo) => { playComboTone(combo) },
  }), [playBgm, playComboTone, playSe, setBgmDuck, stopBgm])
}

/** 曲が聞こえる設定か（音のスイッチ・全体の音量・曲の音量）。 */
export function useSongAudible(): boolean {
  const { settings } = useAudio()
  return useSoundEnabled() && settings.master > 0 && settings.bgm > 0
}

/**
 * 押すと何かが始まる物（READY・AUTO・戦技など）の説明。押した後は、カーソルが離れるまで出さない
 * （置いたままのカーソルの説明が、続く演出や次の手札に重ならないように）。
 */
export function usePressQuietTip(content: TooltipContent | null) {
  const [pressed, setPressed] = useState(false)
  const tip = useTooltipTarget(pressed ? null : content)
  return {
    ...tip,
    onClickCapture: () => setPressed(true),
    onMouseLeave: () => { tip.onMouseLeave(); setPressed(false) },
    onBlur: (event: FocusEvent<HTMLElement>) => { tip.onBlur(event); setPressed(false) },
  }
}

/** 数の変化を短く数え上げる（金・HP など）。動きを止めている時は即座に変わる。wait = 増えた時に、数え始めるまで待つ長さ。 */
export function useCountUp(value: number, ms = 420, wait = 0): number {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (shown === value || typeof window === 'undefined' || !window.requestAnimationFrame) return
    const from = shown
    const start = performance.now() + (value > from ? wait : 0)
    let frame = 0
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / ms))
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(from + (value - from) * eased))
      if (t < 1) frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
    // shown は数え始めの値としてだけ使う。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ms, wait])
  return shown
}
