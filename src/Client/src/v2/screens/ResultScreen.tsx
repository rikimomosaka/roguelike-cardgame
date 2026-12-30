// src/Client/src/v2/screens/ResultScreen.tsx
// 旅の終わり。踏破は雲の上の島、帰還は風車の丘に、主人公と、持ち帰ったサモンカードの仲間が並ぶ（run/company.ts）。
// 倒れた旅・あきらめた旅は、嵐の草原に主人公だけが横たわる（場所は world/places.ts）。右の窓に旅の記録と、歩いた道（曲に合わせて灯る）。
import { useMemo } from 'react'
import type { RunResultDto } from '../../api/types'
import { useCharacterCatalog } from '../../hooks/useCharacterCatalog'
import { useEnemyCatalog } from '../../hooks/useEnemyCatalog'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { companionsOf, fallenLine, homeLine } from '../run/company'
import { LineUp } from '../run/LineUp'
import { CardFace } from '../ui/CardFace'
import { DeckShelf } from '../ui/DeckShelf'
import { FeedbackButton } from '../ui/FeedbackSheet'
import { PotionBadge, RelicBadge } from '../ui/items'
import { useSongAudible } from '../ui/kvHooks'
import { VERDICT, formatPlayTime } from '../ui/labels'
import { PixelNumber } from '../ui/PixelNumber'
import { useBackKey } from '../ui/useBackKey'
import { useKit } from '../ui/useKit'
import { useStageSize } from '../ui/useStageSize'
import { Ground } from '../world/Ground'
import type { PlaceId } from '../world/places'
import { usePlace } from '../world/world'
import { Journey } from './Journey'
import { defeatedFoeName, recapOf, type Recap as RecapFacts } from './recap'
import { useRoadSong } from './useRoadSong'

type Ending = { place: PlaceId; light: string }
/** 旅の終わり方ごとの、場所と、姿の縁に当たる光。 */
const ENDINGS: Readonly<Record<string, Ending>> = {
  Cleared: { place: 'cleared', light: 'rgba(255, 255, 255, 0.95)' },
  Returned: { place: 'returned', light: 'rgba(255, 236, 170, 0.95)' },
}
const FALLEN: Ending = { place: 'fallen', light: 'rgba(196, 160, 255, 0.85)' }
/** カードの大きさの上限（窓の幅に 5 枚が並ぶので、ふだんはこれより小さい）。 */
const CARD_SCALE = [1.2, 1.6] as const

/** 途中で終わった旅の、最後にいたマスの呼び方。 */
const LAST_LABEL: Readonly<Record<string, string>> = { GameOver: '倒れた所', Abandoned: '引き返した所' }

/**
 * 旅の振り返り（screens/recap.ts）。踏んだマスの内訳と、出会った敵・手に入れたレリック・強化したカードの数。
 * 途中で終わった旅は、最後にいたマスも。記録に載っている物を数えるだけで、点数は出さない。
 */
function Recap({ recap, outcome, foe }: { recap: RecapFacts; outcome: string; foe: string | null }) {
  if (recap.tiles.length === 0 && recap.foes === 0) return null
  return (
    <section className="kv-recap" aria-label="旅の振り返り">
      {recap.last && (
        <p className="kv-recap__last">
          <span>{LAST_LABEL[outcome] ?? '最後のマス'}</span>第{recap.last.act}層・{recap.last.name}{foe && `（${foe}）`}
        </p>
      )}
      {recap.tiles.length > 0 && (
        <p className="kv-recap__tiles">
          {recap.tiles.map(tile => <span key={tile.kind} className="kv-recap__fact">{tile.name}<b>{tile.count}</b></span>)}
        </p>
      )}
      <p className="kv-recap__facts">
        <span className="kv-recap__fact">出会った敵<b>{recap.foes}</b><small>種</small></span>
        <span className="kv-recap__fact">手に入れたレリック<b>{recap.relics}</b><small>個</small></span>
        <span className="kv-recap__fact">強化したカード<b>{recap.upgraded}</b><small>枚</small></span>
      </p>
    </section>
  )
}

type Props = {
  result: RunResultDto
  /** いっしょに旅をした主人公たち（先頭が、見ている人）。省けば、記録の 1 人。 */
  heroes?: readonly string[]
  /** 図鑑の「旅の記録」から開いた、昔の旅。 */
  past?: boolean
  onBack: () => void
}

export function ResultScreen({ result, heroes, past = false, onBack }: Props) {
  const { names } = useCharacterCatalog()
  const { sources } = useSummonCardCatalog()
  const stage = useStageSize()
  const verdict = VERDICT[result.outcome] ?? VERDICT.Abandoned
  useKit(result.characterId)
  const ending = ENDINGS[result.outcome] ?? FALLEN
  usePlace(ending.place)
  useBackKey(onBack)
  const audible = useSongAudible()
  const song = useRoadSong(result, past)
  const walked = song.times.length > 0
  // 持ち帰れるのは、越えた旅と、途中で帰った旅だけ。
  const recap = useMemo(() => recapOf(result), [result])
  // 倒れた旅の相手（倒れた遭遇の敵の名前）。引けない古い記録・データでは出さない。
  const { catalog: enemies } = useEnemyCatalog()
  const foe = useMemo(() => recap.last && result.outcome === 'GameOver' ? defeatedFoeName(result.defeatedEncounterId, enemies) : null, [enemies, recap, result])
  const brought = useMemo(() => verdict.dark ? [] : result.broughtBackSummonCardIds ?? [], [result, verdict])
  const band = useMemo(() => heroes ?? [result.characterId], [heroes, result])
  const line = useMemo(
    () => verdict.dark ? fallenLine(stage, band) : homeLine(stage, band, companionsOf(brought, sources, `home:${result.runId}`)),
    [band, brought, result, sources, stage, verdict],
  )

  return (
    <main className="kv-screen kv-result" data-dark={verdict.dark ? 'true' : undefined}>
      <header className="kv-result__verdict">
        <h1>{verdict.title}</h1>
        <p>{verdict.line}</p>
      </header>
      <Ground><LineUp figures={line} light={ending.light} lying={verdict.dark} gather={!verdict.dark} /></Ground>
      <p className="kv-thin kv-result__name" data-band={band.length > 1 ? 'true' : undefined}>
        {band.map((id, index) => <span key={index}>{names[id] ?? id}</span>)}
      </p>

      <section className="kv-win kv-result__body">
        <dl className="kv-result__stats">
          <div><dt>到達</dt><dd>第{result.actReached}層</dd></div>
          <div><dt>踏んだマス</dt><dd><PixelNumber value={result.nodesVisited} /></dd></div>
          <div><dt>時間</dt><dd>{formatPlayTime(result.playSeconds)}</dd></div>
          <div><dt>最後のHP</dt><dd><PixelNumber value={result.finalHp} tone={verdict.dark ? 'ruby' : 'leaf'} /><small>/{result.finalMaxHp}</small></dd></div>
          <div><dt>ゴールド</dt><dd><PixelNumber value={result.finalGold} tone="gold" /></dd></div>
          <div><dt>デッキ</dt><dd><PixelNumber value={result.finalDeck.length} /><small>枚</small></dd></div>
        </dl>
        {walked && <Journey log={result.journeyLog} fallen={verdict.dark} song={song} whole={past} onEnd={song.stop} />}
        <div className="kv-result__deck kv-scroll">
          <Recap recap={recap} outcome={result.outcome} foe={foe} />
          <div className="kv-result__items">
            {result.finalRelics.length > 0 && (
              <>
                <span aria-hidden="true">レリック</span>
                <div className="kv-relicrow" role="group" aria-label={`レリック ${result.finalRelics.length}個`}>
                  {result.finalRelics.map((id, index) => <RelicBadge key={`${id}:${index}`} relicId={id} size={32} />)}
                </div>
              </>
            )}
            {result.acquiredPotionIds.length > 0 && (
              <>
                <span aria-hidden="true">手に入れたポーション</span>
                <div className="kv-relicrow" role="group" aria-label={`手に入れたポーション ${result.acquiredPotionIds.length}種`}>
                  {result.acquiredPotionIds.map((id, index) => <PotionBadge key={`${id}:${index}`} potionId={id} size={32} />)}
                </div>
              </>
            )}
          </div>
          {brought.length > 0 && (
            <>
              <h2>持ち帰ったサモンカード</h2>
              <DeckShelf most={CARD_SCALE}>
                {scale => brought.map((id, index) => <CardFace key={`${id}:${index}`} cardId={id} scale={scale} />)}
              </DeckShelf>
              <h2>デッキ</h2>
            </>
          )}
          <DeckShelf most={CARD_SCALE}>
            {scale => result.finalDeck.map((card, index) => (
              <CardFace key={`${card.id}:${index}`} cardId={card.id} upgraded={card.upgraded} scale={scale} />
            ))}
          </DeckShelf>
        </div>
        <div className="kv-result__actions">
          {past && walked && (
            <button type="button" className="kv-btn kv-btn--large kv-result__listen" data-kv-sound="off" onClick={song.phase === 'playing' ? song.stop : song.play}>
              {song.phase === 'playing' ? '止める' : `${song.take > 0 ? 'もう一度' : '歩いた道を'}${audible ? '聴く' : 'たどる'}`}
            </button>
          )}
          {/* 旅を終えたばかりの時だけ（図鑑で開いた昔の旅には出さない）。旅の番号は、サーバーが今終わった旅の物を記録する。 */}
          {!past && <FeedbackButton where="result" />}
          <button type="button" className="kv-btn kv-btn--key kv-btn--large" onClick={onBack}>{past ? '図鑑に戻る' : 'メニューへ戻る'}</button>
        </div>
      </section>
    </main>
  )
}
