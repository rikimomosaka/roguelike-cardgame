/**
 * 打ち切りの合図で早く終わる待ち。合図が無ければ、ただの待ち。
 * ルームの戦闘で、ほかの人の行動の再生を自分の操作で打ち切る時に、再生の途中の待ちをすぐ終わらせるために使う。
 */
export function sleepUntilAborted(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise(resolve => setTimeout(resolve, ms))
  if (signal.aborted) return Promise.resolve()
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal.addEventListener('abort', finish)
  })
}
