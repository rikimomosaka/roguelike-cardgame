# 会話ウインドウ（現行仕様）

> 2026-12-01 実装。掛け合い・ストーリー語り・チュートリアルで共通に使う、ギャルゲー風の会話ウインドウ。
> 配置の確認と動作の試しは開発用画面 `?dev=dialogue`。コードは `src/Client/src/dialogue/`。

## 1. 呼び出し方

- どの画面からでも `useDialogue().play(scene)` で出す。読み終える（または SKIP する）と `{ status: 'done' | 'skipped', choice? }` を返す。
- 会話中に別の会話を呼ぶと順番待ちになり、今の会話が終わってから出る。
- 会話レイヤーはゲーム画面（1280×720 の舞台）の中に重なる（`main.tsx` の `AppStage` の内側に `DialogueProvider`）。ウインドウの大きさで配置は変わらない。

## 2. 会話中の操作

- 画面全体を覆い、下の画面のクリックとキー入力を止める（ほかのメニューに触れない）。後ろは少し暗くする。
- 文字は 1 文字ずつ出る（32ms／字）。クリック（画面のどこでも）・Enter・Space で、表示中なら全文を出し、出し終えていれば次の行へ。
- 右上: **▶▶ 早送り**（押すと切り替え。全文を即表示し、0.28 秒で次へ自動で進む。Ctrl を押している間も同じ）・**SKIP ▶|**（シーンを終える）。
  シーンに `skipConfirm` があれば、確認（はい／いいえ）を出してから終える（チュートリアルは「チュートリアルを終えて、メインメニューに戻る？」）。
- 左上: **LOG**。これまでの台詞をさかのぼって読める（シーンをまたいで残る。最大 300 行）。開いている間は送れない。Esc で閉じる。
- 選択肢: 行に `choices` があると、台詞を出し終えた後にウインドウの上へ選択肢を出す。選ぶとシーンを終え、選んだ id を返す。

## 3. 立ち絵

- 素材は `assets/standing/<id>.png`（200×290 のドット絵、3 倍の 600×870 で表示）。表情差分は `<id>_<表情>.png`。下半身は画面の外へ出してよい。
- 位置: 左 = プレイヤー側（右向きのまま）、右 = 相手側（左右反転して左を向く）、中央 = 正面向き（チュートリアル）。
- 二人以上いる時は、話していない方を暗くする（位置・大きさは変えない）。名前の札は話す人の側に寄せる（中央は左）。
- 顔の高さをそろえるため、キャラごとに持ち上げ量を持つ（シオン 84px、`dialogue/stage.ts`）。
- 行の `expression` で表情を替え、以降の行に引き継ぐ。行の `actor` でその位置の人を入れ替えられる。

## 4. 操作待ちの帯

- `useDialogue().showBand(text)` で画面中央に細い帯を出す（`null` で消す）。チュートリアルの「○○を使ってみよう」用。
- 帯はクリックを受けず、下の画面はそのまま操作できる。会話が出ている間は隠れる。

## 5. 台本データ

```ts
type DialogueScene = {
  id: string
  cast: { left?: Actor; right?: Actor; center?: Actor }   // 最初から立っている人
  lines: { side: 'left' | 'right' | 'center'; text: string; expression?: string; actor?: Actor; choices?: { id: string; label: string }[] }[]
  skipConfirm?: string
}
type Actor = { id: string; name: string; expression?: string }
```

- 台詞の改行は `\n`。それ以外はウインドウの幅で折り返す。
- バトルのチュートリアルの台本は `dialogue/scripts/tutorialBattle.ts`（[proposed-tutorial-script.md](proposed-tutorial-script.md) §6 の表をそのままデータにしたもの。
  行ごとに 注目・表情・台詞・帯）。言い回しの調整はこのファイルで行う。
