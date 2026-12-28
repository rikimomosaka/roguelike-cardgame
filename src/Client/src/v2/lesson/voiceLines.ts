// src/Client/src/v2/lesson/voiceLines.ts
// チュートリアルの声（歌言つかさ）: 台詞のステップ ID → 声のファイルの番号。対応は、ここ 1 か所だけに書く。
// ファイルは public/audio/tutorial/<番号>.mp3（作り方は tools/audio/tutorial-voice.mjs）。
// 声を入れてあるのは開発版だけ。配る版（本番ビルド）には、ファイルを入れず（src/Client/devOnlyPublic.ts）、この表も空にする（どの台詞も、声なしで出る）。
// 録り直した時は、同じ番号のファイルを上書きするだけでよい（ここは直さない）。台詞を足した・消した時だけ、ここを直す。
// ステップ ID は、戦闘の台本（dialogue/scripts/tutorialBattle.ts）の行の id と、この画面で書いた台詞（lessonScript.ts・coach.ts・LessonOffer.tsx）の名前。
// ここに無い台詞（1-17b と、カードの名前が入る一言）は、声なしで出る。

/** 声のファイルを置いてある所（public の中）。 */
export const VOICE_DIR = '/audio/tutorial'

const NUMBERS = {
  // 初めてログインした時のお誘い
  offer: '001', later: '002',
  // 登場
  '0-1': '003', '0-2': '004', '0-3': '005', today: '006',
  // 地図とレリック
  'map-depart-1': '007', 'map-depart-2': '008', 'map-depart-3': '009', 'map-relic': '010', 'map-move': '011',
  // 戦闘の始まり
  '0-4': '012',
  // 1 ターン目
  '1-1': '013', '1-2a': '014', '1-3': '015', '1-4': '016', '1-4a': '017', '1-5': '018', '1-6': '019', '1-6b': '020',
  '1-7': '021', '1-8': '022', '1-9': '023', '1-10': '024', '1-11': '025', '1-12': '026', '1-13': '027', '1-14': '028',
  '1-15': '029', '1-17': '030', '1-18': '031',
  // 2 ターン目
  '2-1': '032', '2-2': '033', '2-3': '034', '2-4': '035', '2-5': '036', '2-6': '037', '2-7': '038', '2-8': '039',
  '2-10a': '040', '2-10': '041', '2-11': '042', '2-13': '043', '2-14': '044', '2-16': '045', '2-18': '046', '2-18b': '047',
  // 3 ターン目（3-4〜3-7 は「聞き直す」を押した時だけ話す）
  '3-0a': '048', '3-0b': '049', '3-2': '050', '3-4': '051', '3-5': '052', '3-6': '053', '3-7': '054',
  // 勝利と報酬
  '4-1': '055', '4-2a': '056',
  'reward-loot-1': '057', 'reward-loot-2': '058', 'reward-pack-1': '059', 'reward-pack-2': '060', 'reward-card': '061',
  'reward-summon': '062', 'reward-answer-1': '063', 'reward-answer-2': '064', 'reward-passed': '065', 'reward-end': '066',
  // お別れ
  '4-4': '067', '4-5': '068',
  // 違う物を押した時の一言（地図・レリック・報酬）
  'notnow-relic': '069', 'notnow-road': '070', 'notnow-pack': '071', 'notnow-topack': '072', 'notnow-leave': '073',
  // 違う操作をした時の一言（戦闘）
  'react-auto': '074', 'react-pack': '075', 'react-potion-hint': '076', 'react-later-skill': '077', 'react-shout': '078',
} as const satisfies Record<string, `${number}`>

/** 声のある台詞のステップ ID。 */
export type VoiceStep = keyof typeof NUMBERS

/** ステップ ID → 番号（番号の順）。配る版では空（import.meta.env.DEV は、本番ビルドで false に置き換わり、上の表ごと束から消える）。 */
const VOICE_BUILT_IN = import.meta.env.DEV || import.meta.env.VITE_RCG_TUTORIAL_VOICE === '1'
export const VOICE_LINES: ReadonlyMap<string, string> = new Map<string, string>(VOICE_BUILT_IN ? Object.entries(NUMBERS) : [])

/** その台詞の声のファイル（無い台詞は null = 声なし）。 */
export function voiceSrc(step: string | null | undefined): string | null {
  // 配る版には、声のファイルが無い（置き場所の名前も、束に残さない）。
  if (!VOICE_BUILT_IN) return null
  const number = step ? VOICE_LINES.get(step) : undefined
  return number ? `${VOICE_DIR}/${number}.mp3` : null
}
