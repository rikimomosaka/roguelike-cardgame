import { useState } from 'react'
import { useDialogue, type DialogueScene } from '../dialogue'
import { TUTORIAL_BATTLE_ROWS, TUTORIAL_OFFER_SCENE, TSUKASA, tutorialScene } from '../dialogue/scripts/tutorialBattle'
import { TSUKASA_EXPRESSIONS } from '../presentation/assets'
import { usePresentationSettings } from '../presentation/PresentationContext'
import './DialogueLabScreen.css'

/**
 * 会話ウインドウの確認画面（開発用 ?dev=dialogue）。
 * 本物の会話レイヤー（dialogue/、どの画面からでも useDialogue().play で呼べる）を、場面ごとに出して確かめる。
 */
const SERA = { id: 'default', name: 'セラ' }
const SHION = { id: 'striker_shion', name: 'シオン' }

const SINGLE: DialogueScene = {
  id: 'lab-single',
  cast: { left: SERA },
  lines: [
    { side: 'left', text: '光を刻む剣、ちゃんと受け継いだよ。……見ててね、師匠。' },
    { side: 'left', text: '行こう。この先に、まだ見ぬ敵が待ってる。' },
  ],
}

const DUO: DialogueScene = {
  id: 'lab-duo',
  cast: { left: SERA, right: SHION },
  lines: [
    { side: 'left', text: 'ここが噂の森……空気が重いね。' },
    { side: 'right', text: '静かすぎる。何かが息を潜めている。' },
    { side: 'left', text: 'だったら、先に見つけて斬るだけ。' },
    { side: 'right', text: '……相変わらずだな。背中は任せろ。' },
    { side: 'left', text: 'うん、行こう！' },
  ],
}

/** 従来の表情は7種類。 */
const EXPRESSIONS: DialogueScene = {
  id: 'lab-expressions',
  cast: { center: TSUKASA },
  lines: [
    ['normal', '通常'], ['smile', 'にっこり'], ['gentle', '微笑み'], ['surprise', '驚き'],
    ['trouble', '困り'], ['angry', 'ぷんすか'], ['wink', 'ウインク'],
  ].map(([expression, label]) => ({ side: 'center' as const, expression, text: `表情：${label}` })),
}

const faces = Object.entries(TSUKASA_EXPRESSIONS)
const CHARACTER_EXPRESSIONS: DialogueScene = {
  ...EXPRESSIONS,
  lines: faces.map(([expression, label], i) => ({
    side: 'center', expression, text: `${i + 1} / ${faces.length}\u3000${label}`,
  })),
}

const SCENES: { label: string; scene: () => DialogueScene }[] = [
  { label: '1人（左）', scene: () => SINGLE },
  { label: '掛け合い（左右）', scene: () => DUO },
  { label: 'チュートリアル はじまり', scene: () => tutorialScene('0-1', '0-4') },
  { label: 'チュートリアル 1ターン目', scene: () => tutorialScene('1-1', '1-5') },
  { label: 'チュートリアル おわり', scene: () => tutorialScene('4-1', '4-5') },
  { label: '選択肢（初回）', scene: () => TUTORIAL_OFFER_SCENE },
]

const BAND_SAMPLE = TUTORIAL_BATTLE_ROWS.find(row => row.band)?.band ?? '「小突き」を使ってみよう'

export function DialogueLabScreen({ onBack }: { onBack: () => void }) {
  const dialogue = useDialogue()
  const { settings: { artTheme } } = usePresentationSettings()
  const expressions = artTheme === 'original' ? EXPRESSIONS : CHARACTER_EXPRESSIONS
  const [lastResult, setLastResult] = useState<string>('')
  const [band, setBand] = useState(false)
  const [clicks, setClicks] = useState(0)

  const play = async (scene: DialogueScene) => {
    setLastResult('（再生中）')
    const result = await dialogue.play(scene)
    setLastResult(`${scene.id}: ${result.status}${result.choice ? ` / 選択 = ${result.choice}` : ''}`)
  }

  const toggleBand = () => {
    dialogue.showBand(band ? null : BAND_SAMPLE)
    setBand(!band)
  }

  return (
    <div className="dlg-lab">
      {/* 後ろのゲーム画面（どの画面の上にも出せる想定。ここでは戦闘の背景で代用）。 */}
      <div className="dlg-lab__game">
        <div className="dlg-lab__fake-topbar">HP 80/80 ・ 99 GOLD ・ （ほかのメニュー）</div>
        {/* 帯の間も下の操作ができること、会話中は押せないことを確かめるボタン。 */}
        <button type="button" className="dlg-lab__fake-hand" onClick={() => setClicks(count => count + 1)}>
          下の画面のボタン（押した回数 {clicks}）
        </button>
      </div>

      {/* 開発用: 場面の切り替え（本番には出ない） */}
      <div className="dlg-lab__switch">
        {SCENES.map(item => (
          <button key={item.label} type="button" onClick={() => void play(item.scene())}>{item.label}</button>
        ))}
        <button type="button" onClick={() => void play(expressions)}>
          {artTheme === 'original' ? '表情' : `表情（${faces.length}種）`}
        </button>
        <button type="button" className={band ? 'is-on' : ''} onClick={toggleBand}>操作待ちの帯</button>
        <button type="button" onClick={onBack}>戻る</button>
        {lastResult && <span className="dlg-lab__result">{lastResult}</span>}
      </div>
    </div>
  )
}
