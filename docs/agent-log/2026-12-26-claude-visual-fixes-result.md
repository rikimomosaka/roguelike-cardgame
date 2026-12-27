# 表示・ビジュアル改修の結果（敵の帯・GUARD／JUST GUARD・アルルの調合・ミレイユの立ち絵）

2026-12-26　[作業指示](2026-12-26-claude-visual-fixes.md) ／ [現行仕様](../current-ui-v2-spec.md)（§5 に 3 項目を追加）

**画面の 3 件（敵の帯・GUARD／JUST GUARD・アルルの調合の演出）は、本体の作業ツリーに入れた。5173 は開発サーバーなので、もう反映されている。**
**ミレイユの立ち絵は、番号つきの候補 2 案を作った所まで。ゲームの絵は替えていない（採用はマスターの判断待ち）。**
JUST GUARD は、エンジンの知らせが届いた時にだけ出る作りにしてある（エンジン側はチャッピーが別ツリーで実装中。今は GUARD だけが出る）。

![確認した画面（左上から: 強敵 8 体の帯／ボス 3 体の帯（動いている途中）／JUST GUARD／GUARD／戦技の試薬／列の上での調合／奥義で 5 つ）](2026-12-26-claude-visual-fixes-result.png)

## 1. 改修内容

### 1.1 戦いの始まりの帯（強敵・ボス）

- 敵 1 体につき帯 1 本を、縦に並べる。同じ名前の敵も、まとめずに 1 体ずつ出す。
- 「強敵」「ボス」の札は、いちばん上の帯に 1 つだけ掛ける。
- 敵が多い時は、帯を細く・字を小さくして、上の帯の下から手札の上までに全員を入れる。1 体の時は、前と同じ太さと高さ。

| 敵の数 | 帯の太さ（1280×720 の舞台） | 名前の字 |
|---|---|---|
| 1 | 184 px（前と同じ） | 64 px |
| 2 | 128 px | 64 px |
| 3 | 104 px | 52 px |
| 4 | 88 px | 44 px |
| 8 | 40 px | 20 px |
| 12 | 32 px | 16 px |

- 計算は `battle/battleModel.ts` の `foeBands`、描くのは `battle/layers.tsx` の `RankBanner`（帯は 1 枚のキャンバスにまとめて描く）。
- ふつうの戦闘の「〇〇が現れた！」の窓は変えていない（判断待ち 3）。

### 1.2 GUARD と JUST GUARD

- アタックをブロックで全部防いだ時の字を、「防いだ」から、ドットの英字 **GUARD**（青）に替えた。味方にも敵にも出る。
- **JUST GUARD** は、金の大きな字（左右に金の筋）・その下に「ゲージ +1」・盾の所に金の光。音は、今ある防いだ時の音に、エナジーの音を 1 つ重ねる。GUARD より 1.5 倍大きく、頭の上の字の 2 段ぶんを使う。
- ジャストガードかどうかは、画面で計算しない。エンジンの知らせを読むだけ（§2）。ゲージも、エンジンの `ComboGaugeChanged` を、当たった瞬間に足すだけ。
- 行動の記録の文（「ブロックで9を防いだ。」）は、文のまま（文章には正式な言い方を使う決まりのため）。
- 英字のために、ドットの字に G・J・S・U を足した（`ui/pixelDigits.ts`）。

### 1.3 アルルが品を作った時（戦技・奥義・調合）

- 作った人が薬を注ぐ動きを 1 回して、手元に泡が立ち、できた品が、バックパックの列の自分の場所へ弧を描いて入る。着いたら光の輪が出る。
- **戦技「追い焚き」**: 戦技の動き（今までどおり）の後、1 つ入る。
- **奥義「百花繚乱」**: 本人の動きと泡は 1 回だけ。品は、80 ms ずつずれて、1 つずつ続けて入る（手札にカードが並んで入る時と同じ作り。間は、品が見分けられるように少し広い）。
- **調合**（列の上で品を重ねる）: 技の動きが無いので、薬を注ぐ動きを 1 回してから、できた品が入る。今までの「調合できた」光も、そのまま出る。
- 飛んでいる間も、操作は止めない。「演出を省略」で、飛んでいる品もすぐ消える。動きを減らす設定では、同じ順番のまま短くなる（0.6 倍・0.35 倍）。
- 画面を揺らす・暗くする・全体を光らせる動きは入れていない。泡・手元の小さな光・着いた時の輪は、手元と列の所だけで、モーション量が「標準」の時だけ出る（「標準」以外では、品が短く飛ぶだけ）。
- ターンの解決の再生の中で増えた品は、飛ばさない（再生は記録のとおりに流すだけ）。
- 作った品は、戦闘の出来事に載らない。返事の前と後のバックパックを比べて見つける（`battle/brew.ts` の `brewedSince`。`brewed` の印が付いた、新しい品）。
  エンジン・サーバーは変えていない。

| 場面 | 手元を離れるまで | 1 つが飛ぶ時間 | 次の品との間 |
|---|---|---|---|
| 戦技 | 520 ms | 440 ms | — |
| 奥義 | 1,540 ms（放った後） | 440 ms | 80 ms |
| 調合 | 300 ms | 440 ms | — |

### 1.4 ミレイユの立ち絵 → §3

### 1.5 変えたファイル

| ファイル | 内容 |
|---|---|
| `src/Client/src/v2/battle/guard.ts`（新規） | GUARD・JUST GUARD の字と、確認用の切り替え（§2.4） |
| `src/Client/src/v2/battle/brew.ts`（新規） | 作った品の見つけ方と、飛ばす間 |
| `src/Client/src/v2/battle/playback.ts` | 「防いだ」→ GUARD／JUST GUARD、同じ一撃の中のゲージの増減 |
| `src/Client/src/v2/battle/floats.ts`・`FloatMark.tsx`・`Actor.tsx` | ドットの英字で出す・2 段ぶんの高さ |
| `src/Client/src/v2/battle/stageEffects.ts` | JUST GUARD の金の光、手元の泡（`brewed`）、着いた時の輪（`stowed`） |
| `src/Client/src/v2/battle/director.ts` | 作った品を飛ばす（`stow`）。確認用の切り替えの 1 行 |
| `src/Client/src/v2/battle/battleModel.ts`・`layers.tsx` | 敵 1 体に 1 本の帯（`foeBands`・`RankBanner`） |
| `src/Client/src/v2/styles/battle.css` | 上の 3 件の見た目 |
| `src/Client/src/v2/ui/pixelDigits.ts` | G・J・S・U |
| `src/Client/src/api/types.ts` | 出来事の種類 `JustGuard`、`BattleEventDto.justGuard`（どちらも、まだ届かない） |
| `src/Client/src/screens/battleScreen/attackAnimation.ts` | 知らせを読む所（`justGuardOf`）。旧 UI の動きは変えていない |
| テスト | 新規 `guard.test.ts`（9）・`brew.test.ts`（6）・`director.brew.test.ts`（9）。追加 `floats.test.ts`（3）・`battleModel.test.ts`（5）・`attackAnimation.test.ts`（3） |
| `docs/current-ui-v2-spec.md` | §5 に 3 項目 |
| `art/source/_prototypes/2026-12-26-mireille-standing/`（新規） | ミレイユの候補（§3） |

## 2. エンジン統合時の接続点（ジャストガード）

### 2.1 画面が待っている知らせ

次の 3 つの、どれか 1 つでよい（読む所は `screens/battleScreen/attackAnimation.ts` の `justGuardOf` の 1 か所）。

| 形 | 中身 |
|---|---|
| ① 出来事 `JustGuard` | `kind: "JustGuard"`、`targetInstanceId` = 防いだ人、`casterInstanceId` = 攻撃した人、`hitIndex` = その一撃の番号。その一撃の `AttackFire` の後・次の一撃（か次のカード）の前に置く。`DealDamage` の前でも後でもよい |
| ② `DealDamage` の印 | その一撃の `DealDamage` に `justGuard: true` |
| ③ `note` の印 | その一撃の出来事の `note` に、`;` 区切りで `justGuard`（大文字・小文字は問わない）。`targetInstanceId` が防いだ人 |

ゲージ: 同じ一撃の中（その `AttackFire` の後・次の区切りの前）に `ComboGaugeChanged`（`amount: 1`、`targetInstanceId` = ゲージの持ち主の `instanceId`。無ければ、今見ている主人公）。
当たった瞬間にゲージが 1 増えて、JUST GUARD の下に「ゲージ +1」が出る。一撃の外に置いた時は、今までどおり、後から別の拍で増える（「ゲージ +1」の字は添えない）。

### 2.2 画面の側の決まり

- 知らせが付いていても、JUST GUARD を出すのは「その一撃のダメージが 0・ブロックを 1 以上使った・かばった分の支払いではない」相手だけ（`playback.ts` の `just`）。それ以外は、今までどおりの数字。
- 例（15 と 5 のアタックを、ブロック 15 で受ける）: 1 撃目に知らせ → JUST GUARD と「ゲージ +1」、2 撃目は 5 ダメージ。この並びをテストにしてある（`guard.test.ts`）。
- 同じ一撃の中の `ComboGaugeChanged` を、当たった瞬間に足すようにした。今あるほかの効果が、同じ場所でゲージを動かしていれば、それも当たった瞬間に動く（前は、流し終わった後の状態で合っていた）。

### 2.3 差し替える所

| 場所 | すること |
|---|---|
| サーバーの出来事の変換（`BattleEventDto` を作る所） | ①〜③ のどれかを載せる。種類の名前は `JustGuard` |
| `src/Client/src/api/types.ts` | `BattleEventKind` の `'JustGuard'` と `BattleEventDto.justGuard` は、もう足してある。使わない形は消してよい |
| `attackAnimation.ts` の `justGuardOf` | 形を 1 つに決めたら、残りの 2 つの読み方を消す |
| `guard.ts` の `JUST_GUARD_PREVIEW`・`previewJustGuard`、`director.ts` の import と `playBeat` の 1 行、`guard.test.ts` の最後の `describe` | 確認用（§2.4）。統合したら消す |

### 2.4 エンジン側が入る前の確かめ方

- **URL に `?preview=justguard`** を付けて開くと、ちょうど同じ量のブロックで防いだ一撃を、画面が自分で見つけて JUST GUARD として見せる（見た目だけ。「ゲージ +1」の字も出るが、実際のゲージは増えない）。
  実ブラウザで確認済み: サーバーの返事を書き換えずに、ブロック 3 で 3 のアタックを受けた一撃が JUST GUARD になった（防御の基本 1 枚のブロック 3 で、敵の 3 のアタックを受けた所）。
- **テスト**: `guard.test.ts` が、①〜③ の形の出来事を作って流している。
- **実ブラウザ**: 確認用のスクリプト（§4）が、サーバーの返事に ① と `ComboGaugeChanged` を差し込んで、実際の画面で JUST GUARD を出している。

### 2.5 統合の時に見てほしい所

- 旧 UI（`?ui=v1`）は、JUST GUARD を出さない（出来事は読み飛ばすだけ。落ちない作りだが、本物の出来事では未確認）。
- 「前のターン」「行動の記録」には、ジャストガードを書いていない（書くなら、出来事が決まってから）。
- ジャストガードになる相手（敵が防いだ時も数えるか）は、エンジンの知らせのとおりに出す。画面では絞っていない。

## 3. ミレイユの立ち絵の候補

- **比較シート**: `art/source/_prototypes/2026-12-26-mireille-standing/candidates.png`（全身・明るい背景・ほかのキャラと並べた所・目元の拡大・戦闘のドット絵）
- 同じフォルダーに、候補ごとの絵（`01-concept02/`・`02-codex-1215/`）・数字（`candidates.json`）・作り直す道具（`build.mjs`）・反映する道具（`apply.mjs`）・説明（`README.md`）。

| 番号 | 名前 | 元の絵 | 体の大きさ（今との比） | 見た目 |
|---|---|---|---|---|
| **案1** | コンセプト02 そのまま | `art-work/mireille/concept_02.png` の背景だけを抜いた | 92% | 体・顔・鎧・塗りは今の立ち絵と同じ絵柄で、髪型だけが替わる。ドットの粗さ・等身・目の明るさ・ハイライトは、ほかのキャラと同じ |
| 案2 | Codex 生成版（2026-12-15 の試作） | `art/source/_prototypes/2026-12-15-mireille/original/standing.png` | 90% | 線が太く、色が濃い。目が今より明るく、ハイライトが強い（並べると少し浮く） |

- 私のおすすめは **案1**（指示の「既存キャラに合わせる」に、そのまま当てはまる）。決めるのはマスター。
- どちらも、元の絵を切り取っていない。下ろした髪が左右に広がる分、600×870 の枠に全体を入れると、体が今より少し小さくなる。
- 今回、新しい画像生成はしていない（手元にある 2 枚から作った）。
- 反映は、決まった後に `node art/source/_prototypes/2026-12-26-mireille-standing/apply.mjs --pick 1`（`--dry` で、書き換える 4 つを先に見られる。`--restore` で戻せる）。私は `--dry` だけ動かした。

## 4. テスト結果

| 確認 | 結果 |
|---|---|
| 型チェック（`npx tsc -b --noEmit`） | 成功（エラー 0） |
| ESLint（`npx eslint .`） | 成功（エラー 0・警告 0） |
| Vitest 全件（`npx vitest run`） | 成功（239 ファイル・2,999 件） |
| 実ブラウザ（別ポート 5133／5193、入れ替え後の本体） | 成功（3 本）。下の表 |
| 既存の E2E（`npx playwright test ui-v2 combat-turn arle`。新しい画面の戦闘 8 本・旧 UI の戦闘 12 本） | 成功（20 本。6.1 分）。E2E の全件（44 本）は流していない |
| dotnet のテスト | 流していない（C# は変えていない） |
| 5173・5114 の応答（読み取りだけ） | 5173 は 200 を返し、入れ替えた部品 6 つ（`director.ts`・`guard.ts`・`brew.ts`・`playback.ts`・`layers.tsx`・`battle.css`）を新しい中身で配っている。5114 も応答している |

実ブラウザで見た物（`src/Client/test-results/visual-fixes/visual.look.ts`。git 管理外。控えは `.artifacts/visual-fixes/work/`）:

| 場面 | 見た物 |
|---|---|
| 帯 | 強敵 3 体・8 体、ボス 1 体・3 体（動いている途中も）、スマホ横（844×390）で 3 体・8 体。どれも名前が舞台の中に収まる |
| 戦技 | 飛ぶ品が 1 つ出て、着いて、列の品が 1 つ増える。隠したままの場所が残らない |
| 調合 | 列の上で重ねて調合 → 注ぐ動き → できた品が飛んで入る |
| GUARD／JUST GUARD | サーバーの返事を書き換えて、1 撃目を JUST GUARD（「ゲージ +1」つき）、2 撃目を GUARD にした |
| 奥義 | 戦技の返事を「奥義で 5 つ」に書き換えて、5 つが続けて入るのを見た（ゲージ 6 を実際に貯めてはいない） |
| `?preview=justguard` | 返事を書き換えない戦闘で、ちょうど同じ量のブロックで防いだ一撃が JUST GUARD で出た（4 ターンの間にその場面が来た時だけ通る確認。今回は 3 ターン目） |

- もう一度流す時: `src/Client` で `npx playwright test --config test-results/visual-fixes/look.config.ts`（2 分ほど。5114・5173 には触らない）。
- 画面写真は 9 枚だけ `.artifacts/visual-fixes/shots/` に残した（上の 1 枚は、そのうち 7 枚を縮めて並べた物）。
- 入れる前に、既存のテストが 1 件、私の CSS の誤りを見つけた（「強敵」の札が、動いている間だけ中央からずれる）。直してから入れた。
- 途中の 1 回（入れる前の写しで動かした確認）で JUST GUARD の字を待ち切れなかったが、入れた後の本体では 2 回とも出た。原因は特定していない（その回は、確認用のサーバーが立ち上がった直後で、ほかの操作も止まりがちだった）。
- 確認の途中（敵の一撃を書き換える所より前）で、ブラウザのコンソールに 404 が 1 件出ていた。何の読み込みかは調べていない（確認スクリプトの失敗の判定には掛かっていない）。

## 5. 判断したこと

1. **JUST GUARD の判定は画面で作らない。** 判定とゲージ +1 はエンジンの仕事なので、画面は知らせを待つだけにした。形が決まっていないので、3 つの形を受け取れるようにした。
2. **「防いだ」を替えたのは、頭の上の字だけ。** 行動の記録の文は、そのまま。
3. **帯を替えたのは、強敵・ボスだけ。** ふつうの戦闘は帯ではなく「〇〇が現れた！」の窓で、入りきらないことが無いため。
4. **作った品は、バックパックの違いから見つける。** エンジンに出来事を足さずに済ませた（エンジンの仕様は変えない、という前提のため）。
   その結果、カードの効果などで試薬ができた時も、同じように飛ぶ（体の動きは、そのカードの動きのまま）。
5. **ミレイユは、勝手に替えない。** 候補と、反映する道具だけを用意した。画像生成は使わなかった。
6. **本体への入れ方**: マスターが 5173 で遊んでいるので、写しの上で作って型を通してから、14 ファイルを一度に入れ替えた（書いていた時間は 14 ms）。その後に直したのは、CSS の 1 行だけ。

## 6. 未了・判断待ち

| # | 内容 | 誰の判断 |
|---|---|---|
| 1 | ミレイユの立ち絵: どの案にするか（か、作り直すか）。体が 92% になってよいか（同じ大きさにするなら、枠の幅を広げる必要がある）。顔絵・奥義のカットイン・カードの絵は、前の髪型のまま | マスター |
| 2 | ジャストガードのエンジン統合（チャッピー側）。入ったら §2.3 の確認用を消し、本物の出来事で 1 度見る | リーダー／チャッピー |
| 3 | ふつうの戦闘の始まりも、敵 1 体に 1 本の帯にするか（今は「〇〇たちが現れた！」の窓のまま） | マスター |
| 4 | 「前のターン」「行動の記録」に、ジャストガードを書くか | マスター |
| 5 | バックパックの窓を開いたままで調合した時は、品が窓の後ろを飛ぶ（窓は閉じない）。窓の中でも見せるかどうか | マスター |
| 6 | 本物の 5173 をブラウザで開いて遊ぶ確認はしていない（マスターが遊んでいる所に、確認用のアカウントとランを作らないため。同じソースを別ポートで見た。5173 が新しい中身を配っていることは、読み取りだけで確かめた） | — |
| 7 | 奥義の連続投入は、返事を書き換えて見た。本当にゲージ 6 を貯めて使う所は、見ていない | — |

## 7. 守ったこと・できなかった操作

- コミット・ステージ・push はしていない。`tmp/cpu` には触れていない。5114・5173 は止めていない（サーバーは変えていないので、再起動も要らない）。
- ほかの人の未コミットの変更は、上書きしていない（入れ替えの道具が、写しを取った後に本体が変わっていないことを確かめてから書く）。`docs/current-ui-v2-spec.md` は、§5 に行を足しただけ。
- 許可されなかった操作（やり直していない。作業は別の方法で進めた）:
  - `cd <フォルダー> && git status …`（フォルダーを移ってからの git）→ 移らずに `git status` を使った。
  - `cd … && sed/cat <ファイル>`（読み取りの禁止の決まりに掛かった）→ 読む専用の道具を使った。
  - 終了コードを `${PIPESTATUS[0]}` で出す書き方 → 付けずに流した。
- 確認用の道具の置き場所（どれも git 管理外）: `src/Client/test-results/visual-fixes/`（消えた時の控え `.artifacts/visual-fixes/work/`）。
  この中の `overlay/` は、入れ替える前の写しで、もう古い（本体の方が新しい）。

## 8. 追補（2026-12-26）: エンジンの受け渡し契約（`blockImpact`）に合わせた

指示書: `docs/agent-log/2026-12-26-claude-visual-fixes-followup.md`。
この追補が、§1.2 の「エンジンの知らせ」、§1.5 の `api/types.ts`・`attackAnimation.ts` の行、§2 の全部、§5 の 1、§6 の 2 に置き換わる（古い文は、経緯として残してある）。

### 8.1 結論

- 画面は、エンジンが出来事に付ける `blockImpact.kind` だけを読んで、GUARD／JUST GUARD を出す。前に用意した 3 つの形（出来事 `JustGuard`・`justGuard: true`・`note` の印）の読み取りは、消した。
- **エンジンの patch を本体へ当てれば、画面の側は直さずに JUST GUARD が出る作りにした。** ただし、本物のエンジンでは、まだ見ていない（サーバーの返事を契約の形に書き換えた確認まで）。
- **今の本体（`blockImpact` を送らないエンジン）では、今までどおり GUARD だけが出る。** 返事を書き換えない実ブラウザで確認した。
- 消費 0（シルヴィの特性）でも、ゲージが満タンで増えなくても、JUST GUARD／GUARD が出る。
- エンジンの patch は、本体へ当てていない（読んだだけ）。

### 8.2 変えたこと

**読む所（新旧の画面で共通。`src/Client/src/screens/battleScreen/attackAnimation.ts`）**

| 関数・値 | 中身 |
|---|---|
| `guardResultOf(target)` | 防いだ結果を決める、ただ 1 つの所。`blockImpact` があれば、その `kind`（`Guard`・`JustGuard`・`null`）をそのまま返す。無い応答では、今までの決まり（HP が減らない・自分のブロックを 1 以上使った・かばって払った分ではない → `Guard`） |
| `blockAbsorbedOf(target)` | ブロックが止めた量。`blockImpact` があれば `min(damage, block)`、無ければ今までの `blockedAmount`。防いだ時の音と盾の光は、これで決める（消費 0 でも鳴る・光る） |
| `target.blockConsumed` | 実際に減ったブロック（`blockImpact.consumed`。無ければ今までの `blockedAmount`）。ブロックの数字と「盾 −N」は、これだけで動かす |
| `target.blockImpact` | `DealDamage`（受けた本人）と `CoverBlockSpent`（かばう・護衛で払った人）から読む |
| `gaugeChanges[].sourceKind` | 一撃の中の `ComboGaugeChanged` の出どころ（`source.kind`） |

- 同じ `hitIndex` の `CharacterTraitTriggered` は、一撃を区切らない（patch と同じ決まり。今のエンジンは、キャラクターの特性の出来事に `hitIndex` を付けないので、今の動きは変わらない）。
- 当たる直前に足されるブロック（`GainBlock` の `note` が `nextAttackBlock`・`blockReserve`）は、足された人ごとに読む（patch と同じ）。
- サーバーが返す `kind` は、文字列の `"Guard"`・`"JustGuard"`（patch の `ToBlockImpactDto` と、そのテストで確かめた）。画面が比べる字と同じ。

**新しい画面（`src/Client/src/v2/battle/playback.ts`）**

- `kind` が `JustGuard` なら JUST GUARD、`Guard` なら GUARD。**「ブロックを 1 以上使った」の条件は外した**（消費 0 でも出る。その時、ブロックの数字は減らず、「盾 −N」も出ない）。
- 「ゲージ +N」を添えるのは、その一撃の中に、**その人の・出どころが `JustGuard` の** `ComboGaugeChanged` がある時だけ。満タン・停滞で出来事が無い時は、JUST GUARD の字だけを出す（金の光と音は出る）。堅陣など、ほかの理由で増えたゲージは添えない。
- かばう・護衛で払った人にも、エンジンの判定のとおりに、払った人の頭の上に出す。同じ一撃で同じ人に判定が 2 つ付いた時（払った分と、本人が受けた分）は、字は 1 回（JUST GUARD を優先）。
- `kind` が `null`（ブロックが足りなかった・0 のアタック）なら、字は出さない。ダメージの数字と「0」は今までどおり。

**旧 UI（`src/Client/src/screens/BattleScreen.tsx`。一撃を流す所だけ）**

- 同じ `guardResultOf` を読む: `Guard` → 「完全防御」（今までと同じ）、`JustGuard` → 「ジャストガード」。消費 0 でも出る。
- 防いだ時の音と、盾の光を出す相手は、止めた量（`blockAbsorbedOf`）で決める。「BLOCK −N」とブロックの数字は、実際の消費だけ。
- 足したのは字だけ（色・大きさは「完全防御」と同じ）。金の演出は作っていない。

**型（`src/Client/src/api/types.ts`）**

- patch と同じ 4 か所を、同じ字面で入れた: `BlockImpactDto`、`BattleEventDto.blockImpact`、`BattleReplayEffectDto.blockImpact`、`CombatActorDto.blockReserve`・`preserveBlockThisTurn`。
- 前回足した、出来事の種類 `JustGuard` と `BattleEventDto.justGuard` は消した。

**消した物**: `justGuardOf`、`AttackAnimationTarget.justGuard`、出来事 `JustGuard` の読み飛ばし、`note` の印（`justGuard`）の読み取り。

**変えたファイル**（どれも未ステージ）

| ファイル | 内容 |
|---|---|
| `src/Client/src/api/types.ts` | 上の型 |
| `src/Client/src/screens/battleScreen/attackAnimation.ts` | patch の 7 か所 + `guardResultOf`・`blockAbsorbedOf`・ゲージの出どころ |
| `src/Client/src/screens/battleScreen/attackAnimation.test.ts` | patch の 2 か所 + 私の 8 件（前回の 3 件と置き換え） |
| `src/Client/src/v2/battle/playback.ts` | 字を出す条件・ゲージの字・かばった人・消費 0 |
| `src/Client/src/v2/battle/guard.ts` | 説明の文と、確認用が扱わない一撃（かばう・護衛） |
| `src/Client/src/v2/battle/guard.test.ts` | 書き直し（15 件。前回は 9 件） |
| `src/Client/src/screens/BattleScreen.tsx` | 旧 UI の一撃の所（import と 3 か所） |
| `docs/current-ui-v2-spec.md` | §5 の GUARD／JUST GUARD の項を、この契約の書き方に直した |

### 8.3 patch を当てる時の競合候補

patch = `tmp/justguard-20261226/tmp/justguard-delivery/justguard-sylvie.patch`（53 ファイル。全部が「変更」で、新規・削除・改名は無い）。
今の本体と、読むだけの道具で突き合わせた（`tmp/cti` で `node .artifacts/visual-fixes/patch-check.mjs <patch>`。patch は当てていない）。この追補を書く直前の結果:

| 区分 | 数 | ファイル |
|---|---|---|
| そのまま当たる | 50 | 下の 3 つ以外 |
| **もう本体に入っている** | 3 | `src/Client/src/api/types.ts`（4 か所）、`src/Client/src/screens/battleScreen/attackAnimation.ts`（7 か所）、`src/Client/src/screens/battleScreen/attackAnimation.test.ts`（2 か所） |
| 競合する | 0 | — |

- **この 3 つは、patch の変更を同じ字面で入れた上に、私の分を足してある。** patch をそのまま当てると、この 3 つで止まる（もう当たっているため）ので、3 つを外して当てる:
  ```
  git apply --exclude=src/Client/src/api/types.ts --exclude=src/Client/src/screens/battleScreen/attackAnimation.ts --exclude=src/Client/src/screens/battleScreen/attackAnimation.test.ts <patch>
  ```
  （私は当てていない。上の突き合わせからの見込み。）
- **この 3 つを、patch の側の版で上書きしないこと。** `playback.ts` と `BattleScreen.tsx` が読む `guardResultOf`・`blockAbsorbedOf`・`sourceKind` が消えて、型エラーになる。
- 本体に未コミットの変更があって、patch も触るファイル（どれも当たる。重なる行は無い）:
  - `docs/current-characters-and-class-cards.md`（3 か所）、`docs/current-content-workbench-spec.md`（2 か所）
  - `tests/Server.Tests/Controllers/AdminActorsTests.cs`（1 か所）。本体では、まだ git に入っていない新しいファイル（`??`）。作業ツリーだけに当てるなら当たるが、`--index` や `--3way` を付けると失敗しうる。
- patch のクライアント側の残り（`participantPresentation.ts`・`dtoAdapter.ts`・`roomBattle.ts`・`comboSkillPresentation.ts`・`dialogue/`・`screens/dev/` と、そのテスト）は、私は触っていない。patch の物が、そのまま入る。
  - `participantPresentation.ts` の 1 行（行動の記録の再生へ `blockImpact` を渡す）は、新しい画面の再生も同じ関数を通るので、patch が入れば、再生でも JUST GUARD が出る。
- 私が変えた `v2/battle/playback.ts`・`guard.ts`・`guard.test.ts`・`screens/BattleScreen.tsx`・`docs/current-ui-v2-spec.md` は、patch に入っていない（重ならない）。
- 本体は、ほかの人も書き換えている。当てる直前に、もう一度突き合わせると安全（上のコマンド。数秒）。

### 8.4 統合の時に消す所（確認用の `?preview=justguard`）

残した。今のエンジンは `blockImpact` を送らないので、統合の前に JUST GUARD の見た目を実際の画面で見る方法が、これしか無いため。
統合して、本物の JUST GUARD を 1 度見たら、次を消す。

| 場所 | 消す物 |
|---|---|
| `src/Client/src/v2/battle/guard.ts` | `JUST_GUARD_PREVIEW`（27〜28 行目）、`previewJustGuard`（35〜51 行目）、それぞれの上の説明（23〜26・30〜34 行目）、頭の説明の 5〜6 行目。使わなくなる import（`BattleStateDto` と `Beat`） |
| `src/Client/src/v2/battle/director.ts` | 33 行目の import。`playBeat` の 656〜657 行目（説明と `const beat = JUST_GUARD_PREVIEW && …`）を消して、654 行目の引数の名前を `given` から `beat` に戻す |
| `src/Client/src/v2/battle/guard.test.ts` | 3 行目の import の `previewJustGuard` と、最後の `describe('previewJustGuard: …')`（195 行目から終わりまで。2 件） |
| `docs/current-ui-v2-spec.md` §5 | 「見た目だけ確かめる時は、URL に `?preview=justguard` を付ける（…）。」の 1 文（96 行目） |
| `src/Client/test-results/visual-fixes/visual.look.ts`（git 管理外） | `?preview=justguard` の確認 1 本（残しても害は無い） |

- 確認用は、画面にある数字だけで「ちょうど同じ量」を見つける。エンジンの判定ではないので、違うことがある（バリアが残りを消した一撃など）。かばう・護衛が払った一撃は扱わない。実際のゲージは増えない。
- URL に `?preview=justguard` を付けた時だけ動く。消す前でも、ふつうに開いた画面には影響しない。

### 8.5 テスト結果

| 確認 | 結果 |
|---|---|
| 型チェック（入れる前の写し） | 1 回目は**失敗**（古い形を使うテスト 2 ファイルに 10 件）。テストを書き直して、**成功**（0 件） |
| Vitest（入れる前の写し・戦闘まわり） | 成功（74 ファイル・948 件） |
| 本体への入れ替え | 7 ファイルを一度に（書いていた時間 11 ms） |
| 型チェック（本体。`npx tsc -b --noEmit`） | 成功（エラー 0） |
| ESLint（本体の全部。`npx eslint .`） | 成功（エラー 0・警告 0） |
| Vitest（本体・戦闘まわり。`src/v2/battle`・`src/screens/battleScreen`・`src/screens/BattleScreen`） | 成功（74 ファイル・948 件） |
| Vitest 全件（本体。`npx vitest run`。最後に 1 回） | 成功（239 ファイル・3,011 件。前回より 12 件多い） |
| 実ブラウザ ①: 契約の形の返事（別ポート 5133／5193・本体） | 1 回目は**失敗**（私の確認の測り方の誤り。下）。直して、**成功** |
| 実ブラウザ ②: 今のエンジンのまま・返事を書き換えない（同じポート・本体） | 1 回目は**判定できず**（下）。流し直して、**成功** |
| patch との突き合わせ | 当たる 50・もう入っている 3・競合 0（§8.3） |
| 5173・5114 の応答（読み取りだけ。追補を書く直前） | 5173 は 200 で、`playback.ts`・`attackAnimation.ts`・`BattleScreen.tsx` を新しい中身（`guardResultOf` あり・`justGuardOf` なし）で配っている。5114 も応答している |
| dotnet のテスト | 流していない（C# は変えていない） |
| 既存の E2E | 流していない（指示の「実ブラウザ確認は区切りだけ」に合わせた。前回は `ui-v2 combat-turn arle` の 20 本が成功） |

実ブラウザで見た物（`src/Client/test-results/visual-fixes/visual.look.ts`。数字は `shots/impact.json`・`shots/legacy.json`）:

| 場面 | 見た物 |
|---|---|
| ① 消費 0 のジャストガード（シルヴィの特性の形）+ ゲージが増えた | JUST GUARD と「ゲージ +1」が出た。主人公のブロックは、字が出る直前・出た瞬間・80 ms 後のどれも 5 のまま。「盾 −」の字は出ない。続く一撃は、消費 0 の GUARD |
| ① ゲージの出来事が無いジャストガード（満タンの形） | JUST GUARD だけが出て、「ゲージ +」は出ない。消費した分の「盾 −6」は出る |
| ② 今のエンジン（`blockImpact` なし） | 1 ターン目、ブロック 4 で 3 のアタックを受けて、青い GUARD が出た。「盾 −3」も今までどおり。JUST GUARD は出ない。サーバーの返事に `blockImpact` は 1 つも無く、返事の書き換えも起きていない |

- ① は、サーバーの返事の `DealDamage` に `blockImpact` を書き足し、ゲージが増える時は、出どころが `JustGuard` の `ComboGaugeChanged` を差し込んだ（patch を読んで分かった、本物の並びと同じ形）。エンジンそのものは動かしていない。
- ① の 1 回目の失敗: 「JUST GUARD が出た 220 ms 後に、ブロックの数を読む」という測り方が遅く、その間に次のターンが始まってブロックが消えていた。画面の不具合ではなかった（字は出ていた）。字が出たフレームで読むように直した。
- ② の 1 回目: 5 ターンの間、敵のアタックがブロックより大きく、全部防ぐ場面が来なかった（その回も、`blockImpact` が 0 件・JUST GUARD が出ないことは見えた）。場面が来ない時は、最初の一撃だけを今のエンジンの形（`blockImpact` なし）に書き換えるようにしたが、2 回目は書き換えずに済んだ。
- 画面写真は 3 枚だけ（`shots/impact-just-guard-kept.png`・`impact-just-guard-no-gauge.png`・`legacy-guard.png`）。
- もう一度流す時: `src/Client` で `npx playwright test --config test-results/visual-fixes/look.config.ts -g "blockImpact"`（① と ② の 2 本。5114・5173 には触らない）。

Vitest が見ている場面（今回足した・直したテスト）:

- `blockImpact` が無い応答: GUARD だけ（今までの決まりのとおり）。`blockImpact: null` でも同じ。
- 消費 0 の JustGuard・Guard: 字が出て、ブロックが減らない。
- ゲージが満タン: JUST GUARD だけ。
- 15 と 5 のアタックをブロック 15 で受ける例: 1 撃目に JUST GUARD と「ゲージ +1」、2 撃目は 5 ダメージ。
- 堅陣のゲージは、「ゲージ +N」に添えない。
- かばって払った人の JustGuard、その消費 0、同じ人に判定が 2 つ。
- patch のテスト 2 件（月輪の補充／かばう側の補充・JustGuard・消費なしと、次の Guard）も、そのまま通る。

### 8.6 判断したこと

1. **判定は、全部エンジンに任せた。** `kind` をそのまま出す。`kind` が `null` なら、ブロックを使っていても字は出さない。画面では「ちょうど」を計算しない（確認用を除く）。
2. **patch と重なる 3 ファイルには、patch の字面をそのまま入れた。** 統合の時に、3 つを外すだけで済むようにするため（同じ事を別の書き方で入れると、当てる時に競合になる）。
3. **「ゲージ +N」は、出どころが `JustGuard` の、その人のゲージだけ。** 金の光と音は、ゲージが増えなくても出す（ジャストガードそのものの演出のため）。
4. **かばう・護衛で払った人にも字を出す。** 前回は出していなかったが、契約では、払った人にも判定が付くため。
5. **旧 UI にも「ジャストガード」の字を足した。** 指示書が、描く所として `screens/BattleScreen.tsx` も挙げているため。演出は足していない。
6. **確認用の `?preview=justguard` は残した**（§8.4）。
7. **今の本体での動きは変えていない。** `blockImpact` の無い応答では、前回と同じ字・同じ数字が出る。
8. ブロックで止まるダメージは、今のエンジンではアタックだけ（`AttackFire` と組で出る `DealDamage`。自傷はブロックを見ない）なので、一撃の外の `DealDamage` を読む所（新旧の画面に 1 つずつ）は変えていない。
9. 入れ方は前回と同じ（写しの上で直して、型とテストを通してから、7 ファイルを一度に入れ替え）。

### 8.7 未了・提案

| # | 内容 | 誰の判断 |
|---|---|---|
| 1 | patch の統合と、その後の確認: 本物のエンジンで 1 度見る（シルヴィで、アタックと同じ量のブロックで受ける → JUST GUARD・「ゲージ +1」・その後のブロックが減らない。ゲージ 10 の時は字だけ）。見たら §8.4 を消す | リーダー |
| 2 | 新しい画面には、`blockReserve`（月輪の受け流しの残り）と `preserveBlockThisTurn`（返しの構え）を出す所が無い。旧 UI は、patch の `dtoAdapter.ts` が状態の印として出す。新しい画面にも出すかどうか（頼まれていないので、作っていない） | マスター／リーダー |
| 3 | シルヴィの特性が一撃の中で発動した時の見え方は、本物の出来事では見ていない（効果の攻勢は、当たった瞬間の変化として読む作り）。1 の確認で見てほしい | リーダー |
| 4 | 旧 UI では、同じ一撃で同じ人が「かばって払う」と「本人も受ける」の両方で判定を受けると、字が 2 つ出る（新しい画面は 1 つにまとめた）。まれなので、そのまま | — |
| 5 | 「前のターン」「行動の記録」の文には、ジャストガードを書いていない（§6 の 4 のまま） | マスター |
| 6 | 既存の E2E は流していない。統合の後に、戦闘の分（`npx playwright test ui-v2 combat-turn`）を 1 度流すとよい | リーダー |
| 7 | §6 の 1・3・5・6・7（ミレイユの立ち絵など）は、変わっていない | マスター |

### 8.8 守ったこと・できなかった操作

- コミット・ステージ・push はしていない。`tmp/cpu` には触れていない。5114・5173 は止めていない（サーバーは変えていないので、再起動も要らない）。エンジンの patch は当てていない。
- ほかの人の未コミットの変更は、上書きしていない（入れ替えの道具が、写しを取った後に本体が変わっていないことを確かめてから書く）。`screens/BattleScreen.tsx` と `docs/current-ui-v2-spec.md` は、該当の所だけを直した。
- 許可されなかった操作（やり直していない）: 型チェックの結果に終了コードを添える書き方（`npx tsc … | tail -20; echo "exit: $?"`）。`npx tsc -b --noEmit` だけを流した。
- 道具: 突き合わせの `.artifacts/visual-fixes/patch-check.mjs` を足した（読むだけ）。入れ替え前の写し（`src/Client/test-results/visual-fixes/overlay/`・`overlay-base/`）は、入れ替えの後に消した（残すと、Vitest が写しのテストを拾って失敗するため）。§7 の最後の行の `overlay/` は、もう無い。
