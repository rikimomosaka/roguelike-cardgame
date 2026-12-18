# 歌言つかさ｜表情選択表とチュートリアル全セリフの調査報告

2026年12月18日　対象 `master 2de665ad`

[表情選択表（PNG・全27種）](2026-12-18-tsukasa-expression-list/01-expressions.png)　｜　[セリフ一覧に記入する（L01〜L91）](2026-12-18-tsukasa-expression-list/tutorial-lines.md)

**表情を見て選べる会話は74件です。** 一覧の「？」に選択表の2桁の番号を記入してください。戦技「エール」には12月1日の旧立ち絵が残っています。今回は資料だけを作成し、表情の割り当て、ページ構成、カットイン、ゲームコードと素材は変更していません。

## 指定時に見直す場面

| 行 | 現在 | マスターメモ |
|---|---|---|
| L03 | 01 通常 | 「つかさだよ～！」をもっと元気な顔に。 |
| L15 | 12 困り顔 | 別のレリックを選んでも悲しい顔にしなくてよい。最初に同じ案内をする L14 は 04 にっこり。 |
| L17 | 07 応援 | 「さぁ、いよいよバトルスタート！」が少し悲しげに見えるので、別の表情を選ぶ。 |
| L52 | 07 応援 | 戦技を説明する会話。発動時に出る旧立ち絵も後日差し替えたい。 |
| L64・L65 | 17 ふくれっ面 | 「手薄の1.5倍、効いたね！」と「……いたた、こっちもHPが５減ったよ。」を2ページに分け、それぞれ表情を選ぶ。 |

## セリフ総数

**一覧は全91件**です。分岐と見直し専用の会話を含みます。現行の台本では90件に当たり、`2-18` だけを一覧上で2件に分けました。L64 と L65 を半角スペース1つでつなぐと現行の本文に戻ります。

| 内訳 | 件数 | 記入欄 |
|---|---:|---|
| 登場・戦闘・勝利・お別れ | 49 | あり。台本48行に分割分を1件追加。L70〜L73 は見直し専用 |
| キャラピック・マップ・レリック・終了確認 | 11 | あり |
| 報酬・サモンカード | 14 | あり |
| 初回の誘いと辞退 | 2 | 任意。L01・L02 は黒い影で、顔は見えない |
| 指示以外の操作への反応 | 11 | なし。操作帯に表示 |
| 戦闘中のバックパックの説明 | 4 | なし。つかさ名義の4段落 |

記入欄は黒い影の2件を含めて **76か所** です。同じ本文でも呼び出す場面ごとに指定できるものは別の行にしました。繰り返す反応は文型ごとに1件とし、操作名などが変わる部分は台本の変数表記を残しました。操作を促す帯20件と確認・注意文3件は、セリフに含めず一覧に併記しました。

[台本](../../src/Client/src/dialogue/scripts/tutorialBattle.ts)の本文と、[実際の進行](../../src/Client/src/screens/TutorialBattleScreen.tsx#L258)を照合しました。現在の表情は標準のキャラ別テーマに合わせ、[行ごとの上書き](../../src/Client/src/screens/TutorialBattleScreen.tsx#L375)を反映しています。ピックから報酬までの[案内と分岐](../../src/Client/src/screens/tutorial/TutorialGuide.tsx)、[バックパック内の説明](../../src/Client/src/components/Backpack.tsx#L363)も収録しました。

## 表情一覧

[ゲームの表情定義](../../src/Client/src/presentation/generated/adopted-art.json#L203)と同じ順です。名前から各立ち絵の全身を開けます。件数は記入欄76か所での集計です。25〜27 のかっこ内は素材名の一部で、記入には左端の番号を使います。

| 番号 | 表情名 | 表情ID | 件数 |
|---|---|---|---:|
| 01 | [通常](../../src/Client/public/assets/dialogue/tsukasa.webp) | `normal` | 14 |
| 02 | [話し笑顔](../../src/Client/public/assets/dialogue/tsukasa_talk.webp) | `talk` | 3 |
| 03 | [やさしい微笑み](../../src/Client/public/assets/dialogue/tsukasa_gentle.webp) | `gentle` | 6 |
| 04 | [にっこり](../../src/Client/public/assets/dialogue/tsukasa_smile.webp) | `smile` | 16 |
| 05 | [満面の笑み](../../src/Client/public/assets/dialogue/tsukasa_beam.webp) | `beam` | 2 |
| 06 | [ウインク](../../src/Client/public/assets/dialogue/tsukasa_wink.webp) | `wink` | 12 |
| 07 | [応援](../../src/Client/public/assets/dialogue/tsukasa_cheer.webp) | `cheer` | 4 |
| 08 | [期待](../../src/Client/public/assets/dialogue/tsukasa_sparkle.webp) | `sparkle` | 3 |
| 09 | [得意げ](../../src/Client/public/assets/dialogue/tsukasa_proud.webp) | `proud` | 2 |
| 10 | [驚き](../../src/Client/public/assets/dialogue/tsukasa_surprise.webp) | `surprise` | 2 |
| 11 | [大慌て](../../src/Client/public/assets/dialogue/tsukasa_panic.webp) | `panic` | 1 |
| 12 | [困り顔](../../src/Client/public/assets/dialogue/tsukasa_trouble.webp) | `trouble` | 3 |
| 13 | [考え中](../../src/Client/public/assets/dialogue/tsukasa_thinking.webp) | `thinking` | 1 |
| 14 | [真剣](../../src/Client/public/assets/dialogue/tsukasa_serious.webp) | `serious` | 2 |
| 15 | [呆れ](../../src/Client/public/assets/dialogue/tsukasa_fedup.webp) | `fedup` | 0 |
| 16 | [怒り](../../src/Client/public/assets/dialogue/tsukasa_angry.webp) | `angry` | 0 |
| 17 | [ふくれっ面](../../src/Client/public/assets/dialogue/tsukasa_pout.webp) | `pout` | 2 |
| 18 | [しょんぼり](../../src/Client/public/assets/dialogue/tsukasa_squeeze.webp) | `squeeze` | 1 |
| 19 | [照れ](../../src/Client/public/assets/dialogue/tsukasa_blush.webp) | `blush` | 0 |
| 20 | [悲しみ](../../src/Client/public/assets/dialogue/tsukasa_sad.webp) | `sad` | 0 |
| 21 | [泣き顔](../../src/Client/public/assets/dialogue/tsukasa_crying.webp) | `crying` | 0 |
| 22 | [眠そう](../../src/Client/public/assets/dialogue/tsukasa_sleepy.webp) | `sleepy` | 0 |
| 23 | [穏やかな閉眼](../../src/Client/public/assets/dialogue/tsukasa_calm.webp) | `calm` | 1 |
| 24 | [安堵](../../src/Client/public/assets/dialogue/tsukasa_relieved.webp) | `relieved` | 1 |
| 25 | [照れ（19G）](../../src/Client/public/assets/dialogue/tsukasa_blush_g.webp) | `blush_g` | 0 |
| 26 | [照れ（19I）](../../src/Client/public/assets/dialogue/tsukasa_blush_i.webp) | `blush_i` | 0 |
| 27 | [照れ（19J）](../../src/Client/public/assets/dialogue/tsukasa_blush_j.webp) | `blush_j` | 0 |

## 戦技カットインの調査

**戦技「エール」では、旧ドット絵 [`src/Client/public/assets/portraits/tutorial_tsukasa.png`](../../src/Client/public/assets/portraits/tutorial_tsukasa.png) を使っています。** 配信パスは `/assets/portraits/tutorial_tsukasa.png` です。最終変更は12月1日の `651d1066` で、[素材の記録](../../art/source/portraits/tutorial_tsukasa.json)にも初期の直立ポーズを頭から太ももまで切り出した120×160、48色の絵とあります。

[戦技発動時](../../src/Client/src/screens/BattleScreen.tsx#L2935)に [`resolveCharacterPortrait`](../../src/Client/src/presentation/playableCharacterVisuals.ts#L10) が [`portrait`](../../src/Client/src/presentation/assets.ts#L99) から上記の画像を取得します。[カットインの表示処理](../../src/Client/src/screens/BattleScreen.tsx#L8079)では、戦技はどちらのテーマでも `burst.portrait` を表示します。

**奥義「アンコール」** はキャラ別テーマで [`src/Client/public/assets/ui/battle/tutorial_tsukasa/cutin.png`](../../src/Client/public/assets/ui/battle/tutorial_tsukasa/cutin.png) を使います。こちらは12月17日に採用した手を広げたウインクの絵です。従来版や専用画像の読込失敗時には [`standing_hd/tsukasa.webp`](../../src/Client/public/assets/standing_hd/tsukasa.webp) を使います。

### 後日の差し替え候補

1. **現行のピック絵** [`src/Client/public/assets/portraits_hd/tutorial_tsukasa_pick.webp`](../../src/Client/public/assets/portraits_hd/tutorial_tsukasa_pick.webp) を第一候補にします。両腕を広げてターンするポーズが「エール」の勢いに合います。画像は480×640で、旧画像と縦横比が同じなので既存の枠に収めやすい絵です。
2. **現行の会話立ち絵** [`src/Client/public/assets/dialogue/tsukasa.webp`](../../src/Client/public/assets/dialogue/tsukasa.webp) または選定した表情の差分を使うと、直前の会話と顔を揃えられます。600×870の全身絵なので、顔が小さくならないよう上半身を使う案です。

差し替える際は、マップなどで共用する顔絵への影響を避けるため、つかさの戦技表示に限って画像を選ぶのが安全です。HD画像を使う場合は[戦技用のドット表示設定](../../src/Client/src/screens/BattleScreen.css#L429)も調整対象です。髪飾りの左右はそのままにします。

## 成果物と受け渡し

- [`docs/agent-log/2026-12-18-tsukasa-expression-list/01-expressions.png`](2026-12-18-tsukasa-expression-list/01-expressions.png) はスマホ向けの縦長1枚（780×2620、3列×9段）です。現行の会話用WebPを同じ範囲で顔中心に並べ、反転せずに番号と名前を付けました。
- [`docs/agent-log/2026-12-18-tsukasa-expression-list/tutorial-lines.md`](2026-12-18-tsukasa-expression-list/tutorial-lines.md) に本文、場面、現在の表情、記入欄、個別メモをまとめました。
- 本報告は `docs/agent-log/2026-12-18-codex-tsukasa-expression-list-report.md` です。
- [`tmp/tsukasa-expression-list-20261218.bundle`](../../tmp/tsukasa-expression-list-20261218.bundle) は `2de665ad65324abd24f60e501c9c24e1e39d19b2` を基点とする `codex/tsukasa-expression-list-20261218` の差分です。上記の資料3ファイルだけを収録しています。

ソースと素材の参照、選択表の目視、一覧の集計、bundleの内容確認を行いました。指示どおりテストは実行していません。
