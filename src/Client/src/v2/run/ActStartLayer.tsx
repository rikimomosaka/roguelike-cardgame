// src/Client/src/v2/run/ActStartLayer.tsx
// 層の始まり: 力の宿る場所で、レリックを 1 つ選んで旅に出る。
// 決めた物の足元から光が立ち、選ばなかった物はドットに崩れる。それを見せてから、上の帯へ飛ばして地図へ移る。
import { chooseActStartRelic } from '../../api/actStart'
import { FxCanvas } from '../fx/FxCanvas'
import type { Launch } from '../ui/flight'
import { useKvSound } from '../ui/kvHooks'
import { RelicChoice } from './RelicChoice'
import type { RunTools } from './runTools'
import { Scene } from './Scene'
import { useRelicGlory } from './useRelicGlory'

export function ActStartLayer({ tools, relicIds, onClose }: { tools: RunTools; relicIds: readonly string[]; onClose: () => void }) {
  const sound = useKvSound()
  const { fxRef, taken, glorify, release } = useRelicGlory()
  const { accountId, busy, perform, run } = tools

  async function take(relicId: string) {
    sound.se('relic')
    const glory = glorify(relicId)
    const ready: { launch?: Launch } = {}
    const ok = await perform('レリックを選べませんでした。もう一度お試しください。', async () => {
      const [value, launch] = await Promise.all([chooseActStartRelic(accountId, relicId), glory])
      ready.launch = launch
      return value
    })
    if (ok) ready.launch?.('relics')
    else release()
  }

  return (
    <Scene title="はじまりのレリック" kind="relic" foot={
      <button type="button" className="kv-btn kv-btn--ghost" disabled={busy} onClick={onClose}>地図を見る</button>
    }>
      <p className="kv-scene__lead">第{run.currentAct}層へ持っていくレリックを、1つ選びます。</p>
      <RelicChoice relicIds={relicIds} busy={busy} confirmLabel="これを持っていく" taken={taken} onChoose={relicId => void take(relicId)} />
      <FxCanvas engineRef={fxRef} />
    </Scene>
  )
}
