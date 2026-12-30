// src/Client/src/main.tsx
// 画面のガワ（ふだんは v2 = ドットファンタジー。v1 = 従来は ?ui=v1 と音・背景・会話の確認時だけ）を決めて、その起動処理だけを読み込む（2026-12-22〜）。
// v1 の起動処理は bootV1.tsx に、元の main.tsx の中身をそのまま移してある。
// 別々に読み込むので、片方の全体 CSS がもう片方に混ざらない。決め方は uiSkin.ts。
import { readUiSkin, type UiSkin } from './uiSkin'

// 1 つずつ別の関数にしておく。if / else で書くと、本番ビルドで縮める時に 2 つの import() が 1 つの呼び出しにまとめられ、
// Vite が両方に同じ CSS（後ろに書いた方の物）を割り当ててしまう（v2 を開くと v1 の CSS が付く）。見張りは skinBundles.test.ts。
const BOOT: Readonly<Record<UiSkin, () => Promise<unknown>>> = {
  v1: () => import('./bootV1'),
  v2: () => import('./v2/boot'),
}

const skin = readUiSkin()
document.documentElement.dataset.ui = skin
if (import.meta.env.DEV && window.parent !== window && window.name === 'candidate-stage') void import('./admin/frame')
// 開発サーバーだけ: 「虚飾の廃都」の見え方の確認ページ（?dev=ruins）。
else if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('dev') === 'ruins') void import('./v2/dev/ruinsPreview')
else {
  if (import.meta.env.DEV) {
    void fetch('/api/v1/catalog/art').then(r=>r.ok?r.json():{}).then(art=>{window.developmentArt=art}).catch(()=>{})
  }
  void BOOT[skin]()
}
