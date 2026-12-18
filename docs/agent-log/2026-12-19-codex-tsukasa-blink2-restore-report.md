# 歌言つかさの戦闘アニメーションを G blink2 版へ復元

2026年12月19日　基点 `master c646d683`　素材コミット `f992a359`

**比較 GIF の左下にあった G blink2 版へ、つかさの全11動作を戻しました。** 1コマは256×256ドットで等倍表示です。通常の待機では1.2秒の揺れを3回繰り返し、3.6秒に1回まばたきします。

## 原本と配信データ

| 対象 | 保存先 | 照合結果 |
| --- | --- | --- |
| 復元直前の128角版 | [保存した原本](../../art/source/_archive/battle-current-20261219/tutorial_tsukasa/) | 上書き前に `battle.png` と `battle.json` をコピーし、両方とも `c646d683` の原本と一致 |
| G blink2 版 | [12月18日のアーカイブ](../../art/source/_archive/battle-blink2-20261218/tutorial_tsukasa/) → [本体の原本](../../art/source/actors/heroes/tutorial_tsukasa/) | PNG と JSON は制作記録の参照先も含めてバイト単位で一致 |
| ゲームで使うデータ | [戦闘シート](../../src/Client/public/assets/actors/heroes/tutorial_tsukasa/battle.png)・[待機立ち絵](../../src/Client/public/assets/actors/heroes/tutorial_tsukasa/stand.png)・[表示定義](../../src/Client/src/presentation/generated/actor-assets.json) | 3点とも G blink2 採用時の `df8ace95` と Git オブジェクトが一致 |

`node tools/art-pipeline/build-assets.mjs actors/heroes --only tutorial_tsukasa` で再生成しました。共通の表示定義の差分はつかさの寸法と動作だけです。他のキャラ、会話の表情、戦技カットイン、カード絵、ゲームの再生処理には変更がありません。

## 自己確認

- 原本154コマのうち「静・眠り」は5コマから閉眼の1コマだけを使います。配信シートの115種類の絵を再生順に照合し、**全150コマで原本との画素差は0** でした。待機立ち絵も先頭コマと一致し、足元は247行目、下の余白は8pxです。再生成前後で配信データ3点の SHA-256 が一致しました。
- [素材仕様書](../current-art-asset-spec.md)、[表示定義の期待値](../../src/Client/src/screens/battleScreen/actorVisualManifest.test.ts)、[ブラウザーでの素材の期待値](../../src/Client/e2e/content-assets.e2e.ts)をつかさの寸法と姿勢に合わせました。Client の `tsc -b --force`、変更した E2E ファイルの個別型検査、変更した TypeScript 2点の ESLint、`git diff --check` は通りました。**指示どおりテストは実行していません。**
- **実画面のスクリーンショットはありません。** Playwright 接続に必要な承認をこのセッションでは取得できず、Computer Use でも Chrome の操作が許可されませんでした。ヘッドレス版の実行ファイルがなく、インストール済みの Chrome も起動時に `spawn EPERM` となりました。ゲーム画面上の見え方は未確認です。

## 受け渡し

[取り込み用 bundle](../../tmp/tsukasa-blink2-restore-20261219.bundle) に素材の復元と本報告の2コミットを収録しました。基点は `c646d6839fa8ba20d2e0a1492bc26ddfd2b42205`、ブランチは `codex/tsukasa-blink2-restore-20261219` です。別の Git 作業領域で bundle を検証し、基点から早送りで取り込めることと、取り込み後のツリーが作成元と一致することを確認しました。

元の `.git` は読み取り専用のため、コミットは `tmp/tsukasa-blink2-restore-20261219.git` で作成しました。元の `master` は変更せず、作業フォルダには同じ差分が未コミットで残っています。取り込む場合は、変更のない基点の作業ツリーで次のコマンドを使えます。

```sh
git fetch tmp/tsukasa-blink2-restore-20261219.bundle refs/heads/codex/tsukasa-blink2-restore-20261219
git merge --ff-only FETCH_HEAD
```
