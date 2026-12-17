import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePresentationSettings } from '../presentation/PresentationContext'
import { actorBottom, speakerName, stageAt, standingSrc } from './stage'
import { stageSize } from '../stage'
import type { DialogueFocusRect, DialogueLogEntry, DialogueResult, DialogueScene } from './types'
import './Dialogue.css'

/** 1 文字を出す間隔（ms）。 */
export const DIALOGUE_CHAR_MS = 22
/** 早送り中、1 ページを見せる最短時間（ms）。 */
export const DIALOGUE_FAST_HOLD_MS = 280
/** 登場の演出（scene.entrance）の長さ（ms）。終わってから最初の台詞を出し始める。 */
export const DIALOGUE_ENTRANCE_MS = 1300
/** 登場の時に飛び散る光の粒（角度°・距離 px・遅れ ms）。 */
const ENTRANCE_SPARKS = [
  [-80, 330, 420], [-35, 360, 480], [10, 300, 440], [55, 350, 500], [100, 320, 460],
  [145, 280, 520], [190, 300, 470], [235, 340, 540], [280, 290, 500], [325, 330, 450],
] as const

// 本文と同じ幅・字体で先に組み、禁則処理を含む折り返しをページ境界に使う。
// offsetTop は舞台の拡大縮小に依存しない。絵文字・濁点の途中では切らない。
const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' })

function useDialoguePages(text: string, shout: boolean) {
  const probe = useRef<HTMLParagraphElement>(null)
  const chars = useMemo(() => Array.from(segmenter.segment(text), part => part.segment), [text])
  const spans = useMemo(() => chars.map((char, i) => <span key={i}>{char}</span>), [chars])
  const [starts, setStarts] = useState([0])

  useLayoutEffect(() => {
    const node = probe.current
    if (!node) return
    const measure = () => {
      const rows = shout ? 1 : 3
      const halfLine = parseFloat(getComputedStyle(node).lineHeight) / 2
      const pages = [0]
      let row = 0
      let top = 0
      for (let i = 0; i < chars.length; i++) {
        const y = (node.children[i] as HTMLElement).offsetTop
        if (i && (chars[i - 1].includes('\n') || y - top > halfLine)) {
          row++
          if (row % rows === 0) pages.push(i)
        }
        top = y
      }
      setStarts(prev => pages.length === prev.length && pages.every((n, i) => prev[i] === n) ? prev : pages)
    }
    measure()
    document.fonts?.addEventListener('loadingdone', measure)
    return () => document.fonts?.removeEventListener('loadingdone', measure)
  }, [chars, shout])

  return { chars, starts, probe, spans }
}

type Props = {
  scene: DialogueScene
  /** これまでの台詞（ログ）。 */
  log: readonly DialogueLogEntry[]
  /** 行を表示し始めた時に呼ばれる（ログに足す）。 */
  onLine: (entry: DialogueLogEntry) => void
  onFinish: (result: DialogueResult) => void
  /** 注目させる部品。後ろの暗さをその部分だけ抜き、枠で囲む（立ち絵・ウインドウより奥）。 */
  focus?: DialogueFocusRect | null
}

/** 注目の部品の横の中心が、舞台の中央からこの距離以内にあれば、中央の立ち絵を左へよける（舞台の幅は可変）。 */
const ASIDE_HALF_RANGE = 240

/**
 * 会話ウインドウ（ギャルゲー風）。画面全体を覆って下の操作とキー入力を止める。
 * クリック / Enter / Space: 文字送り（表示中なら今のページを出し切る、出し終えていれば次へ）。
 * 右上: 早送り（押している間の Ctrl と同じ。ページ単位で即表示して自動で進む）・SKIP（シーンを終える）。左上: LOG。
 */
export function DialogueLayer({ scene, log, onLine, onFinish, focus = null }: Props) {
  const [index, setIndex] = useState(0)
  const [page, setPage] = useState(0)
  const [shown, setShown] = useState(0)
  const logList = useRef<HTMLOListElement>(null)
  const logHere = useRef<HTMLElement>(null)
  const [fastToggle, setFastToggle] = useState(false)
  const [ctrlHeld, setCtrlHeld] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [confirmingSkip, setConfirmingSkip] = useState(false)
  // 登場の演出中は台詞を出さない（クリックで飛ばせる）。
  const [entering, setEntering] = useState(!!scene.entrance)
  const finishedRef = useRef(false)
  const loggedRef = useRef(-1)

  const line = scene.lines[index]
  const { chars, starts, probe, spans } = useDialoguePages(line?.text ?? '', !!line?.shout)
  const current = Math.min(page, starts.length - 1)
  const start = starts[current]
  const end = starts[current + 1] ?? chars.length
  const fullLength = end - start - (chars[end - 1]?.includes('\n') ? 1 : 0)
  const more = current + 1 < starts.length
  const fast = fastToggle || ctrlHeld
  // 早送りを止めても、表示済みのページが消えないようにする。
  const visible = entering ? 0 : fast ? fullLength : Math.min(shown, fullLength)
  const typing = visible < fullLength
  const staged = useMemo(() => stageAt(scene, index), [scene, index])
  const name = speakerName(scene, index)
  const choices = !more && line?.choices?.length ? line.choices : null
  // 選択肢を選ぶまで（または確認を出している間・ログを開いている間）は文字送り・早送りで進めない。
  const blocked = logOpen || confirmingSkip || (choices !== null && !typing)

  // LOG を開いた瞬間だけ現在のページを見せる。履歴を遡る操作には追従しない。
  useLayoutEffect(() => {
    const list = logList.current
    const here = logHere.current
    if (logOpen && list && here) list.scrollTop = here.offsetTop - (list.clientHeight - here.offsetHeight) / 2
  }, [logOpen, log.length])

  const finish = useCallback((result: DialogueResult) => {
    if (finishedRef.current) return
    finishedRef.current = true
    onFinish(result)
  }, [onFinish])

  // 台詞が無いシーンはすぐ終える。
  useEffect(() => {
    if (scene.lines.length === 0) finish({ status: 'done' })
  }, [scene, finish])

  // 行を出し始めたらログに残す（同じ行を二度残さない）。
  useEffect(() => {
    if (!line || loggedRef.current === index) return
    loggedRef.current = index
    onLine({ name, side: line.side, text: line.text })
    scene.onLineStart?.(index)
  }, [index, line, name, onLine, scene])

  useEffect(() => {
    if (!entering) return
    const timer = window.setTimeout(() => setEntering(false), DIALOGUE_ENTRANCE_MS)
    return () => window.clearTimeout(timer)
  }, [entering])

  const advance = useCallback(() => {
    if (finishedRef.current || !line || blocked) return
    if (entering) {
      setEntering(false)
      return
    }
    if (typing) {
      setShown(fullLength)
      return
    }
    if (more) {
      setPage(current + 1)
      setShown(0)
      return
    }
    if (index >= scene.lines.length - 1) {
      finish({ status: 'done' })
      return
    }
    setPage(0)
    setIndex(index + 1)
    setShown(0)
  }, [blocked, entering, finish, index, line, scene.lines.length, typing, fullLength, current, more])

  const requestSkip = useCallback(() => {
    if (scene.skipConfirm) setConfirmingSkip(true)
    else finish({ status: 'skipped' })
  }, [finish, scene.skipConfirm])

  // 句読点の後に短い間を置く。連続した感嘆符や改行で間を重ねない。
  useEffect(() => {
    if (entering || logOpen || confirmingSkip || !typing) return
    const previous = shown ? chars[start + shown - 1] : ''
    const next = chars[start + shown]
    const pause = /[！？!?。、」\n]/.test(next) ? 0
      : /[。！？!?\n]/.test(previous) ? 70 : /[、…]/.test(previous) ? 36 : 0
    const timer = window.setTimeout(() => setShown(shown + 1), DIALOGUE_CHAR_MS + pause)
    return () => window.clearTimeout(timer)
  }, [chars, start, typing, shown, entering, logOpen, confirmingSkip])

  // 早送り中は、出し終えたら自動で次へ。
  useEffect(() => {
    if (!fast || entering || typing || blocked) return
    const timer = window.setTimeout(advance, DIALOGUE_FAST_HOLD_MS + Math.min(240, Math.max(0, fullLength - 30) * 3))
    return () => window.clearTimeout(timer)
  }, [fast, entering, typing, blocked, advance, fullLength])

  // 会話中のキー入力は会話だけが受け取る（下の画面のショートカットを止める）。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation()
      if (event.key === 'Control' && !logOpen && !confirmingSkip) {
        setCtrlHeld(true)
        // 早送りをやめた時に文字送りが途中へ戻らないよう、全文を出したことにする。
        setShown(fullLength)
        return
      }
      if (logOpen || confirmingSkip) {
        if (event.key === 'Escape') {
          setLogOpen(false)
          setConfirmingSkip(false)
        }
        event.preventDefault()
        return
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        if (!event.repeat) advance()
      }
    }
    const releaseCtrl = () => {
      // 押している間にページが進んでいても、止めたページの全文を残す。
      if (ctrlHeld) setShown(fullLength)
      setCtrlHeld(false)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      event.stopPropagation()
      if (event.key === 'Control') releaseCtrl()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', releaseCtrl)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', releaseCtrl)
    }
  }, [advance, logOpen, confirmingSkip, fullLength, ctrlHeld])

  if (!line) return null
  const textClass = `dlg__text${line.shout ? ' dlg__text--shout' : ''}`
  const onStage = Object.values(staged).filter(Boolean).length
  // 手札や READY を囲むときは、注目枠のすぐ上に会話を置く。
  const focusBottom = focus && focus.top + focus.height > stageSize().height - 218
    ? stageSize().height - focus.top + 12 : undefined
  const focusCenterX = focus ? focus.left + focus.width / 2 : null
  // 画面の中央あたり（戦技・奥義のボタンや手札など）を注目させる時は、中央の立ち絵が重ならないよう左へよける。
  const centerAside = focusCenterX !== null && Math.abs(focusCenterX - stageSize().width / 2) <= ASIDE_HALF_RANGE

  return (
    <div
      className={`dlg${entering ? ' dlg--entrance' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="会話"
      data-testid="dialogue-layer"
    >
      {focus ? (
        // 注目の部品の所だけ暗くしない（4 枚の板で周りを暗くする）。
        <div className="dlg__dim dlg__dim--holed">
          <div style={{ left: 0, right: 0, top: 0, height: Math.max(0, focus.top) }} />
          <div style={{ left: 0, right: 0, top: focus.top + focus.height, bottom: 0 }} />
          <div style={{ left: 0, top: focus.top, width: Math.max(0, focus.left), height: focus.height }} />
          <div style={{ left: focus.left + focus.width, right: 0, top: focus.top, height: focus.height }} />
        </div>
      ) : (
        <div className="dlg__dim" />
      )}
      {focus && (
        <div
          className="dlg__focus"
          data-testid="dialogue-focus"
          style={{ left: focus.left, top: focus.top, width: focus.width, height: focus.height }}
        />
      )}
      {/* 画面のどこをクリックしても文字送り（ボタン・ログの上は除く）。 */}
      <button type="button" className="dlg__advance" aria-label="次へ" onClick={advance} />

      <div className="dlg__corner dlg__corner--left">
        <button type="button" className={`dlg__btn${logOpen ? ' is-on' : ''}`} onClick={() => setLogOpen(open => !open)}>LOG</button>
      </div>
      <div className="dlg__corner dlg__corner--right">
        <button
          type="button"
          className={`dlg__btn${fastToggle ? ' is-on' : ''}`}
          aria-pressed={fastToggle}
          onClick={() => {
            setFastToggle(on => !on)
            setShown(fullLength)
          }}
        >
          ▶▶ 早送り
        </button>
        <button type="button" className="dlg__btn" onClick={requestSkip}>SKIP ▶|</button>
      </div>

      {(['left', 'right', 'center'] as const).map(side => {
        const actor = staged[side]
        if (!actor) return null
        // 二人以上いる時だけ、話していない方を暗くする。
        const listening = side !== line.side && onStage > 1
        return (
          <div
            key={side}
            className={`dlg__actor dlg__actor--${side}${listening ? ' is-listening' : ''}${side === 'center' && centerAside ? ' is-aside' : ''}${actor.silhouette ? ' is-silhouette' : ''}`}
            style={{ bottom: `${actorBottom(actor.id)}px` }}
            data-actor={actor.id}
          >
            <ActorImage id={actor.id} expression={actor.expression} />
          </div>
        )
      })}

      {entering && (
        // 登場の光: 足元から立ちのぼる光の柱・広がる輪・飛び散る粒。
        <div className="dlg__entrance" aria-hidden="true">
          <div className="dlg__entrance-pillar" />
          <div className="dlg__entrance-ring" />
          <div className="dlg__entrance-ring dlg__entrance-ring--late" />
          {ENTRANCE_SPARKS.map(([angle, distance, delay], i) => (
            <i
              key={i}
              className="dlg__entrance-spark"
              style={{
                ['--spark-angle' as string]: `${angle}deg`,
                ['--spark-distance' as string]: `${distance}px`,
                animationDelay: `${delay}ms`,
              }}
            >
              {i % 2 ? '✦' : '◆'}
            </i>
          ))}
        </div>
      )}

      <div className={`dlg__window dlg__window--${line.side}`} style={{ bottom: focusBottom }}>
        {name && <div className="dlg__name">{name}</div>}
        <p ref={probe} aria-hidden="true" className={`${textClass} dlg__measure`}>{spans}</p>
        <p className={textClass} data-testid="dialogue-text" data-tail={chars.slice(start + visible, start + fullLength).join('')}>
          {chars.slice(start, start + visible).join('')}
        </p>
        {starts.length > 1 && <span className="dlg__page">{current + 1} / {starts.length}</span>}
        {!typing && !choices && <span className="dlg__next" aria-hidden="true">▼</span>}
      </div>

      {choices && !typing && (
        <div className="dlg__choices" role="group" aria-label="選択肢">
          {choices.map(choice => (
            <button
              key={choice.id}
              type="button"
              className="dlg__choice"
              onClick={() => finish({ status: 'done', choice: choice.id })}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}

      {confirmingSkip && (
        <div className="dlg__confirm" role="alertdialog" aria-label="スキップの確認">
          <p>{scene.skipConfirm}</p>
          <div className="dlg__confirm-actions">
            <button type="button" className="dlg__btn" onClick={() => finish({ status: 'skipped' })}>はい</button>
            <button type="button" className="dlg__btn" onClick={() => setConfirmingSkip(false)}>いいえ</button>
          </div>
        </div>
      )}

      {logOpen && (
        <div className="dlg__log" role="region" aria-label="会話のログ">
          <div className="dlg__log-head">
            <span>LOG</span>
            <button type="button" className="dlg__btn" onClick={() => setLogOpen(false)}>閉じる ×</button>
          </div>
          <ol ref={logList} className="dlg__log-list">
            {log.map((entry, i) => (
              <li key={i} className={`dlg__log-line dlg__log-line--${entry.side}`}>
                <b>{entry.name}</b>
                <span>{i === log.length - 1 ? (
                  <>{chars.slice(0, start).join('')}<mark ref={logHere} aria-current="true">{chars.slice(start, end).join('')}</mark>{chars.slice(end).join('')}</>
                ) : entry.text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

/** 立ち絵。きれいな絵はなめらかに、ドット絵は画素のまま拡大する。 */
function ActorImage({ id, expression }: { id: string; expression?: string }) {
  const { settings: { artTheme } } = usePresentationSettings()
  const { src, hd, fallback } = standingSrc(id, expression, artTheme)
  const [failedSrc, setFailedSrc] = useState<string>()
  const substitute = failedSrc === src ? fallback : undefined
  return <img src={substitute ?? src} className={hd && !substitute ? 'is-hd' : undefined} alt="" draggable={false}
    onError={fallback && !substitute ? () => setFailedSrc(src) : undefined} />
}
