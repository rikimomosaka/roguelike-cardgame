import { useLayoutEffect, useRef, useState } from 'react'
import { usePresentationSettings } from '../../presentation'
import type { HeroAtlas } from '../../presentation/assets'
import { scaledOneShotMotionDuration } from './motionPresentation'

type Props = {
  src: string
  alt: string
  atlas: HeroAtlas
  displayHeight: number
  durationMs: number
  loop: boolean
  idlePhase?: number
  playbackSpeed: number
  onError: () => void
}

function position({ columns, size }: HeroAtlas, index: number) {
  return `${-(index % columns) * size}px ${-Math.floor(index / columns) * size}px`
}

/** 同じ絵は複数の動きから参照する。座標を補間せず、指定時間ごとにセルを切り替える。 */
export function HeroAtlasImage({
  src, alt, atlas, displayHeight, durationMs, loop, idlePhase = 0, playbackSpeed, onError,
}: Props) {
  const ref = useRef<HTMLImageElement>(null)
  // 動作が切り替わるたびに親の key で作り直す。被弾フラッシュが先に終わり、
  // 枠の速度指定が外れても、途中のダウンを先頭から再生し直さない。
  const [startSpeed] = useState(playbackSpeed)
  const { effectiveMotionLevel } = usePresentationSettings()
  useLayoutEffect(() => {
    const image = ref.current
    const { indices, frameMs } = atlas
    if (!image?.animate || effectiveMotionLevel === 'off' || indices.length < 2) return
    const reduced = effectiveMotionLevel === 'reduced'
    // まばたきまでに複数回揺れる待機も、演出軽減時は同じ比率でゆっくり再生する。
    const duration = loop
      ? durationMs * (reduced ? 2 : 1)
      : scaledOneShotMotionDuration(durationMs * (reduced ? 0.48 : 1), startSpeed)
    let elapsed = 0
    const frames: Keyframe[] = indices.map((cell, i) => {
      const offset = frameMs ? elapsed / durationMs : i / indices.length
      elapsed += frameMs?.[i] ?? 0
      return { objectPosition: position(atlas, cell), offset, easing: 'step-end' }
    })
    frames.push({ objectPosition: position(atlas, indices[indices.length - 1]), offset: 1 })
    const animation = image.animate(frames, {
      duration,
      delay: loop ? -idlePhase * duration : 0,
      iterations: loop ? Infinity : 1,
      fill: 'both',
    })
    return () => animation.cancel()
  }, [atlas, durationMs, effectiveMotionLevel, idlePhase, loop, startSpeed])

  // モーション無効時もダウンの最終姿勢と閉眼を表示する。
  const fallback = loop ? atlas.indices[0] : atlas.indices[atlas.indices.length - 1]
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      draggable={false}
      decoding="sync"
      onError={onError}
      style={{
        width: atlas.size, height: atlas.size, maxWidth: 'none', filter: 'none',
        objectFit: 'none', objectPosition: position(atlas, fallback),
        transformOrigin: '0 0', transform: `scale(${displayHeight / atlas.size})`,
      }}
    />
  )
}
