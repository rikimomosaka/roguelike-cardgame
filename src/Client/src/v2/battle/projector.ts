// src/Client/src/v2/battle/projector.ts
// 行動の記録を、戦場で見せ直す進行役。記録にある、確定済みの前と後の状態だけを使う。
// サーバーには何も送らず、今の戦い（BattleDirector が持つ状態）にも触れない。state が null の間は何も見せていない（画面は、今の戦いを映す）。
import type { BattleReplayEntryDto, BattleStateDto } from '../../api/types'
import { projectStateForParticipant } from '../../screens/battleScreen/partyControl'
import { BattleDirector, type DirectorDeps } from './director'
import { armedTraps } from './keeps'

export class Projector extends BattleDirector {
  /** 見せ始めた順の番号。後から始めた物があれば、前の物はそこで終わる。 */
  private order = 0
  /** 流している物が、止まり切るまで。 */
  private screening: Promise<void> | null = null

  constructor(deps: Pick<DirectorDeps, 'accountId' | 'sound' | 'motion' | 'cardInfo'>) {
    super({ ...deps, fx: null, onHp: () => {}, onReady: () => {}, onResolved: () => {} })
  }

  /** 画面が付いている間だけ動かす（戦闘は始めない）。返すのは、外れる時に呼ぶ関数。 */
  readonly mount = () => {
    this.disposed = false
    return () => this.detach()
  }

  /** 誰の目線で見せるか（主人公が何人もいる時の、手札や、保存した攻撃など）。 */
  private viewer: string | null = null

  sitAs(participantId: string | null, viewer = participantId) {
    this.seat = participantId
    this.viewer = viewer
  }

  protected override view(state: BattleStateDto): BattleStateDto {
    // 他の人の手札を見ても、敵の予告は操作中の主人公に対する威力。
    return projectStateForParticipant(state, this.seat, this.viewer)
  }

  /** ある時点の戦場を、動かさずに出す。 */
  still(state: BattleStateDto) {
    const next = this.view(state)
    this.order++
    this.cut()
    this.releaseHeld()
    this.patch({ state: next, traps: armedTraps(next), step: null })
  }

  /** 見せるのをやめる。 */
  readonly clear = () => {
    if (!this.snap.state) return
    this.order++
    this.cut()
    this.releaseHeld()
    this.patch({ state: null, traps: [], step: null, playing: null })
  }

  /** 記録を順に流す。最後まで見せたら true。途中で、止めたり別の物を見せたりしたら false。 */
  async run(entries: readonly BattleReplayEntryDto[]): Promise<boolean> {
    const order = ++this.order
    if (this.screening) {
      this.cut()
      await this.screening
      if (order !== this.order) return false
    }
    this.renew()
    const screening = this.screen(entries).catch(() => {})
    this.screening = screening
    await screening
    if (this.screening === screening) this.screening = null
    return order === this.order && !this.disposed
  }

  private async screen(entries: readonly BattleReplayEntryDto[]) {
    for (const entry of entries) {
      if (this.disposed || this.snap.skipped) return
      await this.replay(entry, true)
    }
    if (!this.snap.skipped) this.patch({ playing: null, beat: null, action: null })
  }
}
