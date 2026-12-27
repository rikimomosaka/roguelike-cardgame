// src/Client/src/v2/screens/SoundTest.tsx
// 設定の「曲を聴く」。場面の名前を押すと、その曲が頭から鳴る。戦闘の曲は、場面で変わる様子（audio/mood.ts）も選べる。
// 後ろの炉の火も、選んだ曲に合わせて燃える（world/worldEngine.ts）。設定を閉じると、V2App がメニューの曲へ戻す。
import { useEffect, useState } from 'react'
import { USUAL, setMood } from '../audio/mood'
import type { KvTrack } from '../audio/songs'
import { useKvSound, useSongAudible } from '../ui/kvHooks'

const SONGS: ReadonlyArray<readonly [KvTrack, string]> = [
  ['title', '表紙・メニュー'], ['map', '地図'], ['event', 'イベント'],
  ['battle', '戦闘'], ['elite', '強敵'], ['boss', 'ボス'],
  ['shop', '商人'], ['rest', '休憩所'], ['result', '旅の結果'],
]
/** 戦闘の曲だけで選べる、場面の様子（audio/mood.ts）。 */
const MOODS = [
  { key: 'acting', name: '戦闘の様子', choices: [[false, '考え中'], [true, '行動中']] },
  { key: 'danger', name: 'HP の残り', choices: [[false, '十分'], [true, 'わずか']] },
] as const
const FIGHTS: ReadonlySet<KvTrack> = new Set(['battle', 'elite', 'boss'])

export function SoundTest() {
  const sound = useKvSound()
  const audible = useSongAudible()
  const [song, setSong] = useState<KvTrack>('title')
  const [mood, setScene] = useState(USUAL)
  const fight = FIGHTS.has(song)
  useEffect(() => { setMood(mood) }, [mood])
  useEffect(() => () => setMood(USUAL), [])

  function play(next: KvTrack) {
    // 同じ曲をもう一度押した時も、頭から鳴らし直す。
    sound.stop(120)
    sound.bgm(next, 200)
    setSong(next)
  }

  return (
    <section className="kv-win kv-songs kv-scroll" aria-labelledby="kv-songs-title" data-kv-sound="off">
      <h2 id="kv-songs-title"><i className="kv-gem" data-tone="violet" aria-hidden="true" />曲を聴く</h2>
      <div className="kv-toggle kv-songs__list" role="group" aria-label="聴く曲">
        {SONGS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={audible && song === id} disabled={!audible} onClick={() => play(id)}>{name}</button>
        ))}
      </div>
      {MOODS.map(({ key, name, choices }) => (
        <div key={key} className="kv-settings__row kv-songs__mood">
          <span>{name}</span>
          <div className="kv-toggle" role="group" aria-label={name}>
            {choices.map(([on, label]) => (
              <button key={label} type="button" aria-pressed={audible && fight && mood[key] === on} disabled={!audible || !fight}
                onClick={() => setScene(now => ({ ...now, [key]: on }))}>{label}</button>
            ))}
          </div>
        </div>
      ))}
      {/* 曲や楽器の説明は出さない（2026-12-27〜）。押せない時の理由だけ、書いておく。 */}
      {!audible && <p className="kv-settings__note">「音を鳴らす」をオンにすると聴けます。</p>}
    </section>
  )
}
