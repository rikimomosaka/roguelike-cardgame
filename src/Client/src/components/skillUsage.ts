// src/Client/src/components/skillUsage.ts
// 戦技・奥義の「ターン中N度だけ使用可能(使った回数/N)。」の行。書き方はカードの文（サーバーの CardTextFormatter）と同じ。
// カタログの戦技・奥義の文には使える回数が入っていない（今の回数は戦闘の状態が持つ）ので、
// キャラ選択・戦闘・記録の画面は、回数の行をここだけで足す（画面ごとに書かない）。
// 自動で発動する特性の「このターン初めて、」はサーバーが効果のデータから書く（ここでは足さない）。

type SkillUsage = { usesPerTurn?: number; oncePerTurn?: boolean }

/** 戦技・奥義を、1 ターンに使える回数（0 = 限りなし）。 */
export const skillLimit = ({ usesPerTurn, oncePerTurn }: SkillUsage): number => usesPerTurn ?? (oncePerTurn ? 1 : 0)

/** 使える回数の行。used は、このターンに使った回数。 */
export const skillUsageLine = (limit: number, used = 0): string => `ターン中${limit}度だけ使用可能(${used}/${limit})。`

/** 戦技・奥義の効果文。限りがあれば、カードと同じ書き方で回数の行を先に書く。 */
export function skillText(skill: SkillUsage & { description: string }, used = 0): string {
  const limit = skillLimit(skill)
  return [limit > 0 ? skillUsageLine(limit, used) : '', skill.description].filter(Boolean).join('\n')
}
