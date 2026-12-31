// src/Client/src/v2/run/runTools.ts
// ランの画面が、各場面（報酬・イベント・休憩・商人…）へ渡す道具。命令は必ず perform を通す（二重に押されない・失敗は知らせる）。
import type { MapDto, RunResultDto, RunSnapshotDto, RunStateDto } from '../../api/types'
import type { CardChangeKind } from '../../components/cardChanges'
import type { EventVotes } from './party'

export type RunCommand = () => Promise<RunSnapshotDto | RunResultDto | null | void>

export type PerformOptions = {
  /** デッキに起きた変更を画面の中央で見せる。'infer' は前後のデッキから推し量る（レリック・ポーションの増減も見せる）。 */
  change?: 'infer' | { kind: CardChangeKind; indices: readonly number[] }
}

export type RunTools = {
  accountId: string
  run: RunStateDto
  map?: Pick<MapDto, 'patternId'>
  busy: boolean
  /** 何人かの旅で、手を出している人（1 人の旅には無い）。 */
  me?: string
  /** 何人かの旅で、決まる前のイベントの票。 */
  votes?: EventVotes | null
  /** ルームでの立場。帰る・あきらめるを決められるのは、ホストだけ。 */
  room?: 'host' | 'guest'
  /** 命令を 1 つ流す。返事に新しいランがあればそれを、無ければ取り直して使う。成功したら true。 */
  perform: (errorText: string, command: RunCommand, options?: PerformOptions) => Promise<boolean>
}
