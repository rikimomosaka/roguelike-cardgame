// src/Client/src/v2/lesson/voiceAhead.ts
// 声の先読み: 今の台詞の「次に話す台詞」を、台本の順番から引く。先に読んでおくのは、その 1 件だけ（78 件を一度には読まない）。
// 順番は、ふつうに進めた時の物（報酬は、説明の順 = 左の物 → パック → カード → サモンカード。見送った時の一言も入れる）。
// 違う順に受け取った時・違う操作への一言・「聞き直す」は、先読みが当たらないだけで、その場で読んで鳴らす。
import {
  FAREWELL, HELLO, MAP_TASKS, PASSED, REWARD_END, REWARD_TASKS, SET_OUT, TODAY, VICTORY, battleSteps,
} from './lessonScript'
import type { Line } from './tutor'
import { voiceSrc } from './voiceLines'

const ORDER: readonly Line[] = [
  ...HELLO, TODAY, ...MAP_TASKS.depart.lines, ...MAP_TASKS.relic.lines, ...MAP_TASKS.move.lines, ...SET_OUT,
  ...battleSteps().flatMap(step => step.lines), ...VICTORY,
  ...REWARD_TASKS.loot.lines, ...REWARD_TASKS.pack.lines, ...REWARD_TASKS.card.lines, ...REWARD_TASKS.summon.lines, ...REWARD_TASKS.answer.lines,
  PASSED, REWARD_END, ...FAREWELL,
]

const AFTER = new Map<string, string>()
// 声の無い台詞（1-17b）は、とばして、その次の声を引く。
const voiced = ORDER.map(line => line.voice).filter((voice): voice is string => voiceSrc(voice) !== null)
voiced.forEach((voice, index) => { if (index + 1 < voiced.length) AFTER.set(voice, voiced[index + 1]) })
// お誘いを断った時の一言は、押したその場で出る（「やる！」の後の最初の台詞は、始まるまでに間がある）。
AFTER.set('offer', 'later')

/** 練習の、最初の台詞の声。 */
export const FIRST_VOICE = voiced[0]

/** その台詞の次に話す台詞の声のステップ ID（分からない時は null）。 */
export const voiceAfter = (step: string | null | undefined): string | null => (step && AFTER.get(step)) || null
