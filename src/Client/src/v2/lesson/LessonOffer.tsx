// src/Client/src/v2/lesson/LessonOffer.tsx
// 初めてログインした人に、メニューで一度だけ声をかける（まだ名乗っていないので、影のまま）。
// 決まりと台詞は v1 の MainMenuScreen と同じ: 「やる！」→ チュートリアルへ、「大丈夫」→ もう聞かない。
import { useEffect, useState } from 'react'
import { declineTutorial, getTutorialStatus } from '../../api/tutorial'
import { TSUKASA_UNKNOWN, TUTORIAL_LATER_SCENE, TUTORIAL_OFFER_SCENE } from '../../dialogue/scripts/tutorialBattle'
import type { Face } from './tutor'
import { TalkWindow } from './TalkWindow'
import '../styles/lesson.css'

/** この起動の間に、もう確かめたアカウント。 */
const checked = new Set<string>()

const [OFFER] = TUTORIAL_OFFER_SCENE.lines
const [LATER] = TUTORIAL_LATER_SCENE.lines

export function LessonOffer({ accountId, onStart }: { accountId: string; onStart: () => void }) {
  const [step, setStep] = useState<'offer' | 'later' | null>(null)
  useEffect(() => {
    if (checked.has(accountId)) return
    let gone = false
    getTutorialStatus(accountId).then(({ offered, completed }) => {
      if (gone) return
      checked.add(accountId)
      if (!offered && !completed) setStep('offer')
    }, () => undefined) // 確かめられなかった時は聞かない（次にメニューを開いた時に、また確かめる）。
    return () => { gone = true }
  }, [accountId])

  if (!step) return null
  const line = step === 'offer' ? OFFER : LATER
  const answers = OFFER.choices ?? []
  return (
    <div className="kv-offer">
      <TalkWindow id={step === 'offer' ? 1 : 2} face={(line.expression ?? 'normal') as Face} text={line.text} name={TSUKASA_UNKNOWN.name} shadow
        onNext={step === 'later' ? () => setStep(null) : undefined}
        choices={step === 'later' ? undefined : answers.map(({ id, label }) => (
          <button key={id} type="button" className="kv-command" data-key={id === 'start' ? 'true' : undefined}
            onClick={() => {
              if (id === 'start') {
                onStart()
                return
              }
              void declineTutorial(accountId).catch(() => undefined)
              setStep('later')
            }}>
            <b>{label}</b>
          </button>
        ))} />
    </div>
  )
}
