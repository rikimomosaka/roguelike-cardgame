import { useState } from 'react'
import { useAudio } from '../../audio'
import { selectSe } from '../../audio/audioManifest'
import { mapIcon } from '../../presentation/assets'
import { resolveCharacterPortrait } from '../../presentation/playableCharacterVisuals'
import { SummonCardIcon } from '../../components/SummonCardIcon'
import { useSummonCardCatalog } from '../../hooks/useSummonCardCatalog'
import { SummonRevealModal } from '../SummonRevealModal'

const strikers = [
  ['tutorial_tsukasa', '歌言つかさ', '練習専用の案内人。わたしと一緒に、カードの使い方を覚えよう！'],
  ['default', '残光剣士セラ', '連撃を重ねて、残光でさらに攻める剣士。'],
  ['striker_shion', '転相拳士シオン', '静と動の位相を切り替え、守りと攻めを使い分ける拳士。'],
  ['striker_cain', '断絶鎌魔カイン', 'カースを利用し、重い一撃を繰り出す使い手。'],
] as const

const tiles = [
  ['start', '開始', '層の出発点。最初にレリックを選ぼう。'],
  ['enemy', '敵', '戦闘に勝つと、ゴールドやカードなどの報酬を受け取れるよ。'],
  ['elite', '強敵', '手ごわい敵との戦闘。残りHPと手札に加えたいカードを考えて挑もう。'],
  ['rest', '休憩', 'HPを回復するか、カードを強化するかを選ぼう。'],
  ['merchant', '商店', 'ゴールドでカードやレリックなどを購入できるよ。'],
  ['treasure', '宝箱', 'レリックを手に入れるチャンス！'],
  ['event', 'イベント', '選択肢によって結果が変わるよ。代わりに失うものにも注目してね。'],
  ['unknown', '不明', '入るまで何が起こるか分からないマス。'],
  ['boss', 'ボス', '層の最後の戦い。最終層のボスを倒せばクリア！'],
] as const

type Props = { rewards: boolean; onContinue: () => void; onExit: () => void }

export function TutorialGuide({ rewards, onContinue, onExit }: Props) {
  const { playSe } = useAudio()
  const [map, setMap] = useState(false)
  const [hero, setHero] = useState<number | null>(null)
  const chosen = hero === null ? null : strikers[hero]
  const ready = rewards || map || chosen?.[0] === 'tutorial_tsukasa'
  const [tile, setTile] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const title = rewards ? '戦闘後の報酬' : map ? 'マップの読み方' : 'ストライカーを選ぼう'
  const step = rewards ? 5 : map ? 3 : 2
  return (
    <section className="lesson" data-step={step} aria-label="冒険の手引き">
      <div key={step} className="lesson__frame">
        <header>
          {['目的', 'キャラクター選択', 'マップ', '戦闘', '報酬'].map((label, i) =>
            <span key={label} aria-current={step === i + 1 ? 'step' : undefined}>{label}</span>)}
        </header>
        <h1 aria-live="polite">{title}</h1>
        {rewards ? <RewardLesson /> : map ? (
          <>
            <p>開始マスから線でつながった先へ進もう。下のマスを押すと説明が出るよ。</p>
            <div className="lesson__tiles">
              {tiles.map(([id, name], i) => (
                <button key={id} type="button" aria-pressed={tile === i} onClick={() => setTile(i)}>
                  <img src={mapIcon(id)} alt="" />{name}
                </button>
              ))}
            </div>
            <p className="lesson__note" aria-live="polite"><b>{tiles[tile][1]}</b>{tiles[tile][2]}</p>
            <p>ルームでは同じ行き先に投票しよう。今回は「強敵」のホブゴブリンと戦うよ。</p>
          </>
        ) : (
          <>
            <p>本番では「キャラクター選択」で「ストライカー」を選び、「このキャラクターで開始」で決定するよ。</p>
            <div className="lesson__heroes">
              {strikers.map(([id, name], i) => (
                <button key={id} type="button" aria-pressed={hero === i}
                  data-audio-ui={id === 'tutorial_tsukasa' ? 'off' : undefined}
                  onClick={() => {
                    if (id === 'tutorial_tsukasa' && hero !== i) void playSe(selectSe('uiConfirm', id))
                    setHero(i)
                  }}>
                  <img src={resolveCharacterPortrait(id)} alt="" />{name}
                  {id === 'tutorial_tsukasa' && <small>今回の練習用</small>}
                </button>
              ))}
            </div>
            <p className="lesson__note" aria-live="polite">
              {chosen && <><b>{chosen[1]}</b>{chosen[2]}<br /></>}
              {ready ? '選べたね！「マップへ」を押して進もう。' : '今回は「歌言つかさ」を押して選んでね。他の３人の特徴も見られるよ。'}
            </p>
          </>
        )}
        <footer>
          {confirm ? (
            <>
              <span role="alert">練習を終了してメインメニューに戻る？</span>
              <button type="button" onClick={() => setConfirm(false)}>続ける</button>
              <button type="button" onClick={onExit}>終了する</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setConfirm(true)}>終了</button>
              {!rewards && (map
                ? <button type="button" onClick={() => setMap(false)}>選び直す</button>
                : <button type="button" disabled={!ready} onClick={onContinue}>戦闘までスキップ</button>)}
              <button type="button" className="lesson__next" disabled={!ready}
                data-audio-ui={rewards || map ? undefined : 'off'}
                onClick={rewards || map ? onContinue : () => {
                  void playSe(selectSe('move', 'tutorial-map'))
                  setMap(true)
                }}>
                {rewards ? '練習を終える' : map ? '戦闘へ' : 'マップへ'}
              </button>
            </>
          )}
        </footer>
      </div>
    </section>
  )
}

// 練習用の固定例。通常の報酬確定・デッキ追加・履歴保存には接続しない。
function RewardLesson() {
  const { playSe } = useAudio()
  const meta = useSummonCardCatalog()
  const [open, setOpen] = useState(false)
  const [known, setKnown] = useState(false)
  const [taken, setTaken] = useState(false)
  return (
    <>
      <p>報酬は移動前に受け取ろう。ここでは一例を体験できるよ。練習の結果は保存されないよ。</p>
      <div className="lesson__rewards">
        <p><b>カード報酬</b>「賢者のレンズ」で通常の候補が３枚から４枚に。選べるのは１枚だよ。</p>
        <p><b>サモンカード</b>倒した敵ごとに抽選し、当選した中から最大１枚が落ちるよ。</p>
        <p>「表示」で敵、レアリティ、コスト、追加効果の順に判明。入手して使うと味方として召喚できるよ。</p>
        <button type="button" onClick={() => setOpen(true)}>
          <SummonCardIcon /> {known ? 'サモンカード：ホブゴブリン' : 'サモンカード'}　表示
        </button>
      </div>
      <p className="lesson__note" data-summon-taken={taken || undefined} role="status">{taken ? '入手の練習ができたね！ 本番ではデッキに加わるよ。'
        : known ? '見送っても、移動前なら「表示」で同じ結果を見直せるよ。'
          : '「表示」を押してみよう。抽選結果を見てから入手するか選べるよ。'}</p>
      {open && !meta.sources.hobgoblin && (
        <p role="status">カードの情報を読み込めない場合も、このまま練習を終えられるよ。今回の例はホブゴブリン、レア、コスト３、追加効果なし。</p>
      )}
      {open && meta.sources.hobgoblin && <SummonRevealModal
        cardId="summon.hobgoblin.r2.c3.hf" meta={meta} revealed={known} claimed={taken} pending={false}
        onRevealed={() => setKnown(true)}
        onTake={() => {
          setTaken(true)
          setOpen(false)
          void playSe(selectSe('reward', 'tutorial-summon-claim'))
        }}
        onClose={() => setOpen(false)}
      />}
    </>
  )
}
