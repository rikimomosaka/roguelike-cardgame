// src/Client/src/v2/screens/SoundTest.tsx
// 設定の「曲を聴く」。場面の名前を押すと、その曲が頭から鳴る。戦闘の曲は、場面で変わる様子（audio/mood.ts）も選べる。
// 後ろの炉の火も、選んだ曲に合わせて燃える（world/worldEngine.ts）。設定を閉じると、V2App がメニューの曲へ戻す。
import { useEffect, useState } from 'react'
import { setMood, type Mood } from '../audio/mood'
import type { KvTrack } from '../audio/songs'
import { useKvSound, useSongAudible } from '../ui/kvHooks'

const SONGS: ReadonlyArray<readonly [KvTrack, string]> = [
  ['title', '表紙・メニュー'], ['map', '地図'], ['event', 'イベント'],
  ['battle', '戦闘'], ['elite', '強敵'], ['boss', 'ボス'],
  ['shop', '商人'], ['rest', '休憩所'], ['result', '旅の結果'],
]
const MOODS: ReadonlyArray<readonly [Mood, string]> = [['calm', '考え中'], ['action', '行動中'], ['danger', 'HP わずか']]
const FIGHTS: ReadonlySet<KvTrack> = new Set(['battle', 'elite', 'boss'])

export function SoundTest() {
  const sound = useKvSound()
  const audible = useSongAudible()
  const [song, setSong] = useState<KvTrack>('title')
  const [mood, setScene] = useState<Mood>('action')
  const fight = FIGHTS.has(song)
  useEffect(() => { setMood(mood) }, [mood])
  useEffect(() => () => setMood('action'), [])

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
      <div className="kv-settings__row kv-songs__mood">
        <span>戦闘の様子</span>
        <div className="kv-toggle" role="group" aria-label="戦闘の様子">
          {MOODS.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={audible && fight && mood === id} disabled={!audible || !fight} onClick={() => setScene(id)}>{name}</button>
          ))}
        </div>
      </div>
      <p className="kv-settings__note">
        {!audible ? '「音を鳴らす」をオンにすると聴けます。'
          : fight ? '戦闘の曲は、考えている間は太鼓が静まり、HP が残り少なくなると鼓動が加わります。'
            : '押した曲が、頭から鳴ります。設定を閉じると、メニューの曲に戻ります。'}
      </p>
    </section>
  )
}
