// src/Client/src/presentation/merchantLines.ts
// 商人の店員が話す文。だれが店に立つかは、地形の表（actScenery.ts の clerk）で決まる。店の背景と同じ行なので、絵と言葉が食い違わない。
// ここには文だけを置く。いつどれを言うかは、それぞれの画面（v2/run/MerchantLayer.tsx と、従来の screens/MerchantScreen.tsx）が決める。
import { mapConcept } from './actScenery'

export type MerchantLines = {
  /** 店に入った時・何も手に取っていない時。 */
  greeting: string
  /** 品を買った後と、カードを削除した後。 */
  thanks: string
  /** カードの削除を頼まれたが、ゴールドが足りない時。lack = 足りない額。 */
  refused: (lack: number) => string
  /** この店でもうカードを削除した時（削除のボタンの中に出る）。 */
  discardUsed: string
  /** 従来の画面（?ui=v1）で話す文。confirm = 品を選んだ時。 */
  classic: { greeting: string; confirm: string; thanks: string }
}

export const MERCHANT_LINES = {
  human: {
    greeting: '「いらっしゃい！ 気になる品を手に取ってみな。」',
    thanks: '「まいどあり！ ほかにも見ていくかい？」',
    refused: (lack: number) => `「カードの削除には、あと${lack}ゴールド足りないね。」`,
    discardUsed: 'この店では、もう頼みました',
    classic: { greeting: 'いらっしゃいませ。', confirm: 'こちらをお買い上げになりますか？', thanks: 'ありがとうございます。' },
  },
  // 虚飾の廃都の店員。決まった処理を読み上げるだけで、感情・世間話・呼び込みは言わない。何の店かも名乗らない。
  machine: {
    greeting: '「来客を検知。生体反応あり。品を選択してください。出所は照会できません。」',
    thanks: '「取引完了。来客記録に追記しました。続けて品を選択できます。」',
    refused: (lack: number) => `「残高を照合。カードの削除には、あと${lack}ゴールド不足しています。」`,
    discardUsed: 'この店では、処理済みです',
    classic: { greeting: '来客を検知。品を選択してください。', confirm: '在庫を照合。この品を購入しますか？', thanks: '取引完了。来客記録に追記しました。' },
  },
} satisfies Record<string, MerchantLines>

/** 今いる層の店員の文。地図のパターンが無い旧セーブと、ほかの層は、今までの商人。 */
export function merchantLines(...floor: Parameters<typeof mapConcept>): MerchantLines {
  const concept = mapConcept(...floor)
  return MERCHANT_LINES['clerk' in concept ? concept.clerk : 'human']
}
