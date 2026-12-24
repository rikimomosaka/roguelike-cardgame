// src/Client/src/v2/ui/labels.ts
// v2 の画面で共通に使う字・印と、小さな純粋関数。
import type { MapIconId } from '../../presentation/assets'

/** マスの種類（Enemy / Elite …）の印（地図のドット絵）。 */
export const NODE_ICON: Readonly<Record<string, MapIconId>> = {
  Start: 'start', Enemy: 'enemy', Elite: 'elite', Rest: 'rest', Merchant: 'merchant', Treasure: 'treasure', Event: 'event', Unknown: 'unknown', Boss: 'boss',
}

export const NODE_NAME: Readonly<Record<string, string>> = {
  Start: '出発点', Enemy: '戦闘', Elite: '強敵', Rest: '休憩所', Merchant: '商人', Treasure: '宝箱', Event: 'イベント', Unknown: '不明', Boss: 'ボス',
}

export const CLASS_NAME: Readonly<Record<string, string>> = {
  Striker: 'ストライカー', Guardian: 'ガーディアン', Tactician: 'タクティシャン', Enhancer: 'エンハンサー',
}

/** クラスの宝石の色。 */
export const CLASS_GEM: Readonly<Record<string, 'ruby' | 'crystal' | 'leaf' | 'violet'>> = {
  Striker: 'ruby', Guardian: 'crystal', Tactician: 'leaf', Enhancer: 'violet',
}

export const CLASS_ORDER: readonly string[] = ['Striker', 'Guardian', 'Tactician', 'Enhancer']

/** 戦技・奥義のコストの書き方。 */
export const skillCost = (skill: { comboGaugeCost: number; energyCost?: number | null }): string =>
  `ゲージ ${skill.comboGaugeCost}${skill.energyCost ? `・エナジー ${skill.energyCost}` : ''}`

/** 戦技・奥義を、1 ターンに使える回数（0 = 限りなし）。 */
export const skillLimit = ({ usesPerTurn, oncePerTurn }: { usesPerTurn?: number; oncePerTurn?: boolean }): number => usesPerTurn ?? (oncePerTurn ? 1 : 0)

/** 戦技・奥義の効果文。カタログの文には使える回数が入っていないので、限りがあれば、カードと同じ書き方で先に書く。 */
export function skillText(skill: { description: string; usesPerTurn?: number; oncePerTurn?: boolean }, used = 0): string {
  const limit = skillLimit(skill)
  return [limit > 0 ? `ターン中${limit}度だけ使用可能(${used}/${limit})。` : '', skill.description].filter(Boolean).join('\n')
}

/** 旅の終わり方（結果の種類ごとの見出しと一言）。dark = 途中で終わった旅。 */
export const VERDICT: Readonly<Record<string, { title: string; line: string; dark: boolean }>> = {
  Cleared: { title: '踏破！', line: 'すべての層を越えた', dark: false },
  Returned: { title: '帰還', line: '層を越え、無事に帰ってきた', dark: false },
  GameOver: { title: '力尽きた', line: '旅の途中で倒れた', dark: true },
  Abandoned: { title: '撤退', line: '旅をあきらめて引き返した', dark: true },
}

export function formatPlayTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${m}:${String(sec).padStart(2, '0')}`
}
