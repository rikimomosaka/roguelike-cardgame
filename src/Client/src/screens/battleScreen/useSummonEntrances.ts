import { useEffect, useState } from 'react'

/** 召喚の演出を付けておく時間（CSS の動きはこの中に収める）。 */
export const SUMMON_ENTRANCE_MS = 1300

const NONE: ReadonlySet<string> = new Set()

/**
 * 戦闘の途中で新しく場に出た人（呼んだユニット・敵の増援）を見つけて、少しの間だけ返す。
 * 戦闘の最初から場にいる人には付けない。一度出た人が画面から消えて戻っても（行動の再生など）、もう一度は付けない。
 * @param ids 今、場に出ている人の ID（味方と敵）
 */
export function useSummonEntrances(ids: readonly string[]): ReadonlySet<string> {
  // 最初の人たち: 戦闘の状態が届く前（誰もいない）は数えず、届いた時の人たちを「最初からいた」とする。
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(() => ids.length > 0 ? new Set(ids) : null)
  const [entering, setEntering] = useState<ReadonlySet<string>>(NONE)
  if (seen === null) {
    if (ids.length > 0) setSeen(new Set(ids))
  } else {
    const fresh = ids.filter(id => !seen.has(id))
    if (fresh.length > 0) {
      setSeen(new Set([...seen, ...fresh]))
      setEntering(new Set([...entering, ...fresh]))
    }
  }
  useEffect(() => {
    if (entering.size === 0) return
    const timer = window.setTimeout(() => setEntering(NONE), SUMMON_ENTRANCE_MS)
    return () => window.clearTimeout(timer)
  }, [entering])
  return entering
}
