import { useState } from 'react'
import './DialogueLabScreen.css'

/**
 * 会話ウインドウの配置イメージ（開発用 ?dev=dialogue、2026-12-01）。
 * 掛け合い・ストーリー語り・チュートリアルで使う会話ウインドウの見た目だけを確かめる画面。
 * 本実装（どの画面からでも呼び出せる会話レイヤー・台本データ・送り/早送り/スキップ/ログの動作）は、配置が決まってから行う。
 * 立ち絵は原画から作った全身のドット絵（assets/standing、200×290）を 2 倍で使う。
 */
type Layout = 'single' | 'duo' | 'tutorial' | 'log'

type Line = { speaker: string; side: 'left' | 'right' | 'center'; text: string }

const LOG_LINES: Line[] = [
  { speaker: 'セラ', side: 'left', text: 'ここが噂の森……空気が重いね。' },
  { speaker: 'シオン', side: 'right', text: '静かすぎる。何かが息を潜めている。' },
  { speaker: 'セラ', side: 'left', text: 'だったら、先に見つけて斬るだけ。' },
  { speaker: 'シオン', side: 'right', text: '……相変わらずだな。背中は任せろ。' },
  { speaker: 'セラ', side: 'left', text: 'うん、行こう！' },
]

/**
 * 立ち絵の持ち上げ量（px）。会話では顔の高さがそろって見えるように、キャラごとに上下をずらす
 * （シオンは腰を落とした構えなので、足元でそろえると頭が下がりすぎる）。
 */
const ACTOR_LIFT: Record<string, number> = { default: 0, striker_shion: 84 }
const liftStyle = (id: string) => ({ bottom: `${-190 + (ACTOR_LIFT[id] ?? 0)}px` })

/** チュートリアル役・歌言つかさの表情差分（assets/standing/tsukasa_<表情>.png）と、確認用の台詞。 */
const TSUKASA_EXPRESSIONS: { id: string; label: string; text: string }[] = [
  { id: 'normal', label: '通常', text: 'はじめまして！ 案内役の歌言つかさだよ。\nいっしょに戦い方を覚えていこうね！' },
  { id: 'smile', label: 'にっこり', text: 'その調子！ 上手上手〜♪' },
  { id: 'gentle', label: '微笑み', text: 'カードを選んで、敵に使ってみよう。\n使えるカードは手札の中で光っているよ。' },
  { id: 'surprise', label: '驚き', text: 'えっ、もう倒しちゃったの！？' },
  { id: 'trouble', label: '困り', text: 'うーん……エナジーが足りないみたい。' },
  { id: 'angry', label: 'ぷんすか', text: 'もうっ、ちゃんと説明を聞いてよね！' },
  { id: 'wink', label: 'ウインク', text: 'ここだけの話、強いカードは早めに集めるのがコツだよ☆' },
]

const LAYOUTS: { id: Layout; label: string }[] = [
  { id: 'single', label: '1人（左）' },
  { id: 'duo', label: '掛け合い（左右）' },
  { id: 'tutorial', label: 'チュートリアル（中央）' },
  { id: 'log', label: 'ログを開いた状態' },
]

export function DialogueLabScreen({ onBack }: { onBack: () => void }) {
  const [layout, setLayout] = useState<Layout>('duo')
  const [expression, setExpression] = useState('normal')
  const showLog = layout === 'log'
  const scene: Layout = showLog ? 'duo' : layout
  const tsukasa = TSUKASA_EXPRESSIONS.find(item => item.id === expression) ?? TSUKASA_EXPRESSIONS[0]

  // 場面ごとの立ち絵と、今話している人。
  const left = scene === 'tutorial' ? null : { id: 'default', name: 'セラ' }
  const right = scene === 'duo' ? { id: 'striker_shion', name: 'シオン' } : null
  const center = scene === 'tutorial' ? { id: `tsukasa_${tsukasa.id}`, name: 'つかさ' } : null
  const speaking: Line = scene === 'duo'
    ? LOG_LINES[1]
    : scene === 'tutorial'
      ? { speaker: 'つかさ', side: 'center', text: tsukasa.text }
      : { speaker: 'セラ', side: 'left', text: '光を刻む剣、ちゃんと受け継いだよ。……見ててね、師匠。' }

  return (
    <div className="dlg-lab">
      {/* 後ろのゲーム画面（どの画面の上にも出せる想定。ここでは戦闘の背景で代用）。 */}
      <div className="dlg-lab__game" aria-hidden="true">
        <div className="dlg-lab__fake-topbar">HP 80/80 ・ 99 GOLD ・ （ほかのメニュー）</div>
        <div className="dlg-lab__fake-hand">手札・READY など（会話中は触れない）</div>
      </div>

      {/* 会話レイヤー: 画面全体を覆い、下の操作を止める。 */}
      <div className="dlg" role="dialog" aria-label="会話">
        <div className="dlg__dim" />

        {/* 左上: ログ */}
        <div className="dlg__corner dlg__corner--left">
          <button type="button" className={`dlg__btn${showLog ? ' is-on' : ''}`}>LOG</button>
        </div>
        {/* 右上: 早送り・スキップ */}
        <div className="dlg__corner dlg__corner--right">
          <button type="button" className="dlg__btn">▶▶ 早送り</button>
          <button type="button" className="dlg__btn">SKIP ▶|</button>
        </div>

        {/* 立ち絵: 左（右向き）・右（左右反転で左向き）・中央（正面の描きおろし） */}
        {left && (
          <div className={`dlg__actor dlg__actor--left${speaking.side !== 'left' && right ? ' is-listening' : ''}`} style={liftStyle(left.id)}>
            <img src={`/assets/standing/${left.id}.png`} alt="" draggable={false} />
          </div>
        )}
        {right && (
          <div className={`dlg__actor dlg__actor--right${speaking.side !== 'right' ? ' is-listening' : ''}`} style={liftStyle(right.id)}>
            <img src={`/assets/standing/${right.id}.png`} alt="" draggable={false} />
          </div>
        )}
        {center && (
          <div className="dlg__actor dlg__actor--center" style={liftStyle(center.id)}>
            <img src={`/assets/standing/${center.id}.png`} alt="" draggable={false} />
          </div>
        )}

        {/* 会話ウインドウ */}
        <div className={`dlg__window dlg__window--${speaking.side}`}>
          <div className="dlg__name">{speaking.speaker}</div>
          <p className="dlg__text">{speaking.text}</p>
          <span className="dlg__next" aria-hidden="true">▼</span>
        </div>

        {/* ログ（左上の LOG で開く。これまでの台詞をさかのぼって読める） */}
        {showLog && (
          <div className="dlg__log">
            <div className="dlg__log-head">
              <span>LOG</span>
              <button type="button" className="dlg__btn">閉じる ×</button>
            </div>
            <ol className="dlg__log-list">
              {LOG_LINES.map((line, index) => (
                <li key={index} className={`dlg__log-line dlg__log-line--${line.side}`}>
                  <b>{line.speaker}</b>
                  <span>{line.text}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      {/* 開発用: 配置の切り替え（本番には出ない） */}
      <div className="dlg-lab__switch">
        {LAYOUTS.map(item => (
          <button
            key={item.id}
            type="button"
            className={item.id === layout ? 'is-on' : ''}
            onClick={() => setLayout(item.id)}
          >
            {item.label}
          </button>
        ))}
        {layout === 'tutorial' && TSUKASA_EXPRESSIONS.map(item => (
          <button
            key={item.id}
            type="button"
            className={item.id === expression ? 'is-on' : ''}
            onClick={() => setExpression(item.id)}
          >
            {item.label}
          </button>
        ))}
        <button type="button" onClick={onBack}>戻る</button>
      </div>
    </div>
  )
}
