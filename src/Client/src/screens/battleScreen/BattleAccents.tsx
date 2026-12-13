// 描画するのは既存の予備動作・着弾・ブロック獲得の瞬間だけ。
// 再生時間、効果音、対象の確定は BattleScreen の同じイベント列に従う。
type StrikeCue = {
  attacking: boolean
  damage: boolean
  blocked: boolean
  blockGain?: number
}

export function StrikeAccent({ attacking, damage, blocked, blockGain }: StrikeCue) {
  return (
    <span className="strike-accent" aria-hidden="true" data-presentation="flash">
      {attacking && (
        <svg className="strike-accent__wake" viewBox="0 0 180 100">
          <path fill="currentColor" opacity=".58" d="M2 32 147 12 92 29 39 33ZM9 70l118-13-32 9zM27 87l75-10-22 7z" />
          <path fill="#fff0ba" d="m20 47 135-16-47 10zM53 18l34-5-11 4zM11 58l8-4 8 2-8 4z" />
          <path fill="none" stroke="currentColor" strokeWidth="2" d="M86 95Q182 62 153 5" />
        </svg>
      )}
      {(blocked || blockGain !== undefined) && (
        <svg
          key={blocked ? 'guard' : blockGain}
          className={`strike-accent__ward${blocked ? ' is-contact' : ''}${damage ? ' is-pierced' : ''}`}
          viewBox="0 0 100 112"
        >
          <path fill="#5cbdff" fillOpacity=".25" stroke="#baf7ff" strokeWidth="3"
            d="M50 5 92 22 85 73 50 106 15 73 8 22Z" />
          <path fill="none" stroke="#fff5bf" strokeWidth="2" d="M50 13 84 27 78 69 50 96 22 69 16 27Z" />
          <path fill="#e0faff" d="M50 19 57 47 77 51 56 56 50 88 44 56 23 51 43 47Z" />
          {damage && <path stroke="#183b57" strokeWidth="4" fill="none" d="M66 9 46 42 62 39 37 79 54 73 42 101" />}
        </svg>
      )}
      {(damage || blocked) && (
        <svg className="strike-accent__impact" data-contact={damage ? 'hit' : 'guard'} viewBox="-60 -60 120 120">
          <circle className="strike-ring" fill="none" stroke="currentColor" r="36" strokeDasharray="46 4 3 3" strokeWidth="2" />
          <g className="strike-chips" fill="currentColor">
            <path d="M-9-40-6-57-4-43ZM9-30 31-53 19-30ZM29-8 56-16 45-8ZM28 9 49 11 35 14ZM11 35 18 49 13 45ZM-12 27-29 51-22 30ZM-30 9-54 8-41 5ZM-26-16-44-31-27-23Z" />
          </g>
          {damage && <path className="strike-cut" fill="#fff6ca" d="M-56 46-4-2-16-27 3-8 55-47 11-1 31 15 6 6Z" />}
        </svg>
      )}
    </span>
  )
}

// 同じ菱形を戦技では一枚の印、奥義では二重の召喚陣として組む。
export function SkillSeal({ ultimate }: { ultimate: boolean }) {
  return (
    <svg className="skill-seal" aria-hidden="true" viewBox="-100 -100 200 200" fill="none" stroke="currentColor">
      <circle r="94" strokeDasharray="1 4" strokeWidth="3" />
      <circle r="88" />
      <path d="M0-87 87 0 0 87-87 0ZM0-78 78 0 0 78-78 0Z" />
      {ultimate && (
        <g className="skill-seal__inner">
          <circle r="69" strokeWidth="2" strokeDasharray="22 3 3 6" />
          <path d="M-49-49H49V49H-49ZM0-69 69 0 0 69-69 0Z" />
        </g>
      )}
      <path fill="currentColor" d="M0-99 5-88 0-77-5-88ZM0 99 5 88 0 77-5 88ZM-99 0-88 5-77 0-88-5ZM99 0 88 5 77 0 88-5Z" />
    </svg>
  )
}

export function FinishTrim({ outcome }: { outcome: 'Victory' | 'Defeat' }) {
  return (
    <div className="finish-trim" data-result={outcome} aria-hidden="true">
      <i /><i /><i /><i /><i /><i />
    </div>
  )
}
