// src/Client/src/components/skillUsage.ts
// 戦技・奥義の「ターン中N度だけ使用可能(使った回数/N)。」「nターンに1度だけ使用可能。」の行。書き方はカードの文（サーバーの CardTextFormatter）と同じ。
// カタログの戦技・奥義の文には使える回数が入っていない（今の回数は戦闘の状態が持つ）ので、
// キャラ選択・戦闘・記録・図鑑の画面は、使用制限の行をここだけで足す（画面ごとに書かない）。文の並びは、使用制限 → 条件 → キーワード → 効果。
// 自動で発動する特性の「このターン初めて、」はサーバーが効果のデータから書く（ここでは足さない）。

type SkillUsage = {
  usesPerTurn?: number
  oncePerTurn?: boolean
}

/** 戦技・奥義を、1 ターンに使える回数（0 = 限りなし）。 */
export const skillLimit = ({ usesPerTurn, oncePerTurn }: SkillUsage): number => usesPerTurn ?? (oncePerTurn ? 1 : 0)

/** 文の先頭の「nターンに1度だけ使用可能」から n を読む（0 = その制限は無い。カタログの文に使用制限と条件が入っている）。 */
export const skillPeriodOf = (description: string): number =>
  Number(/^(\d+)ターンに1度だけ使用可能/.exec(description)?.[1] ?? 0)

/** 使える回数の行。used は、このターンに使った回数。 */
export const skillUsageLine = (limit: number, used = 0): string => `ターン中${limit}度だけ使用可能(${used}/${limit})。`

/** 「3ターンに1度」（行動確認の一覧に出す、短い形）。 */
export const periodRule = (every: number): string => `${every}ターンに1度`
/** 図鑑・キャラ選択の行。初めて使えるターンは、2 ターン目からの時だけ書く。 */
export const periodLine = (every: number, first: number | null | undefined): string =>
  `${every}ターンに1度だけ使用可能。${first && first > 1 ? `初回は${first}ターン目。` : ''}`
/** 戦闘中の行。left = 使えるまで、あと何ターンか（0 = 使える）。 */
export const periodNow = (every: number, left: number): string => `${every}ターンに1度だけ使用可能(${left > 0 ? `あと${left}ターン` : '0/1'})。`

/** 戦技・奥義の効果文。限りがあれば、カードと同じ書き方で使用制限の行を先に書く。left は、戦闘中だけ渡す（省くと、図鑑の書き方）。 */
export function skillText(skill: SkillUsage & { description: string }, used = 0, left?: number): string {
  const limit = skillLimit(skill)
  // 使用制限（nターンに1度）と条件の行は、カタログの文の先頭に入っている。戦闘中は待ちの数だけ書き直す。
  const body = left === undefined ? skill.description
    : skill.description.replace(/(\d+ターンに1度だけ使用可能)(?:\(\d+\/\d+\))?。(?:初回は\d+ターン目。)?/,
      `$1(${left > 0 ? `あと${left}ターン` : '0/1'})。`)
  return [
    limit > 0 ? skillUsageLine(limit, used) : '',
    body,
  ].filter(Boolean).join('\n')
}
