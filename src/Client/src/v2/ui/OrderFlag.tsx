// src/Client/src/v2/ui/OrderFlag.tsx

/** 何人目かの小さな旗（顔の左上の角から垂れる）。先頭だけ、金の縁に冠が載る。絵は pennants.ts（4 人目まで）。 */
export function OrderFlag({ order }: { order: number }) {
  return <i className="kv-rankflag" data-order={order} aria-hidden="true" />
}
