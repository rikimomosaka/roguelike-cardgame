// src/Client/src/v2/battle/StatusList.tsx
// 状態（バフ・デバフ）の一覧の窓。戦場の状態の印が、そのキャラの幅に入りきらない時の「etc…」（Actor.tsx）を押すと開く。
// 印に重ねた時の説明と同じ中身（名前・数・説明。説明の中の用語の印も同じ部品で読める字にする）を、全部並べる。読むだけで、何も送らない。「閉じる」・窓の外・Esc で閉じる。
import { CardDesc } from '../../components/CardDesc'
import type { BuffDemo } from '../../screens/BattleScreen'
import { Sheet } from '../ui/kv'

const KIND_NAME: Readonly<Record<string, string>> = { buff: 'バフ', debuff: 'デバフ' }

export function StatusList({ name, buffs, onClose }: { name: string; buffs: readonly BuffDemo[]; onClose: () => void }) {
  return (
    <Sheet title={`${name}の状態`} onClose={onClose} className="kv-statuslist">
      <ul className="kv-statuslist__rows kv-scroll" aria-label={`${name}の状態 ${buffs.length}個`}>
        {buffs.map(buff => (
          <li key={buff.name} data-kind={buff.kind}>
            <span className="kv-status" data-kind={buff.kind} aria-hidden="true"><img className="kv-icon" src={buff.icon} alt="" draggable={false} /></span>
            <b>{buff.name}</b>
            <span className="kv-statuslist__num kv-num" aria-label={`${buff.num}`}>{buff.num}</span>
            {KIND_NAME[buff.kind] && <small>{KIND_NAME[buff.kind]}</small>}
            <p><CardDesc text={buff.desc} compress={false} /></p>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
