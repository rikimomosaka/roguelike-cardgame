# 管理画面 UI レビュー改修分の本体取り込み結果

2026-12-26　[作業指示](2026-12-26-codex-admin-ui-integrate.md) ／ [現行仕様](../current-content-workbench-spec.md)

**`1837bc4c` の追加差分 13 ファイルを `tmp/cti` に取り込み済み。** 競合は 4 ファイルで解消した。型検査・ESLint・管理関連の Vitest は成功。今回の本体での実ブラウザー確認は未了。

## 取り込み方法

- 本体は `master` の `2f84400d` と、段階 3・管理者登録修正などが入った未コミットの作業ツリー。取り込み元の `tmp/admin-impl-20261225/tmp/delivery.git` は読み取り専用で参照し、`1837bc4c` の唯一の親が `449f64cc` であることを確認した。bundle の再適用、fetch、cherry-pick は行っていない。
- 親と先端のファイルを Git のオブジェクト ID で照合し、本体の作業前のコピーと合わせて一時領域で `git merge-file` を実行した。新規の `e2e/admin.ts` は本体に存在しないことを確認して追加した。反映直前に既存 12 ファイルのハッシュを再確認し、反映後は全 13 ファイルをマージ結果と照合した。
- 一覧・編集・プレビューの切り替えと幅変更、プレビュー枠への送受信、入力検証と試遊の連動、該当文書への移動、反映差分・履歴の表示、E2E の登録手順と初期化、現行仕様・段階 3 報告の追記を取り込んだ。

## 競合と本体側で維持した内容

| 競合したファイル | 解消内容 |
|---|---|
| `docs/current-content-workbench-spec.md` | 本体の金額規則と大小文字を区別しない登録・再認証手順を残し、新しい画面構成と操作手順を反映 |
| `src/Client/src/admin/Fields.tsx` | 新しい入力欄とエラー表示に、本体の所持金・支払額の 10G 刻みと `paymentLabel` を組み合わせた |
| `src/Client/src/admin/admin.test.tsx` | 素材の優先順と金額表示の既存テストを残し、エラー文の読み替え・文書特定のテストを追加 |
| `src/Client/e2e/content-workbench.e2e.ts` | 大文字 `TEST` での作成を新しい共通手順 `e2e/admin.ts` に移し、選択肢の「10 ゴールド」と新しい試遊欄の残高 990 G を確認するよう統合 |

残りのうち `current-events.md`、`model.ts`、`StructuredJsonEditor.tsx` は自動マージで本体の金額・自動収納などの変更を保持した。`Trial.tsx`、`Workspace.tsx`、`workspace.css`、`global-setup.ts`、[段階 3 報告](2026-12-25-codex-admin-impl-stage3-result.md) の 5 ファイルは取り込み元と完全一致。段階 3 報告の 99 G → 89 G は別ツリーでの当時の記録で、本体の初期値は 1000 G、10 G の支払い後は 990 G。

## 確認結果

| 確認 | 結果 |
|---|---|
| 型検査・ESLint | `src/Client` で `npx tsc -b`、`npm run lint` 成功。通常の型検査対象外の E2E 3 ファイルも `tsc --ignoreConfig --noEmit --strict` 等で成功 |
| 関連 Vitest | **9 ファイル 132 件成功**。`admin`、`V2App`、`AccountContext`、`StructuredJsonEditor`、`CardValuePanel`、`ContentWorkbenchScreen`、`portraitShellLayout`、`uiSkin`、`previewCache`。実行時に `--configLoader native --pool threads --maxWorkers 4` を指定。`TEST`・`TeSt`・`test` の入口、再認証、管理通信、ログアウトを含む |
| 配布物 | `skinBundles.test.ts` は内部ビルドの設定読込で `spawn EPERM`。一時コピーで Vite の設定を native 読込にし、`preserveSymlinks` を指定して **5 件成功**。メモリ上の本番ビルドで両 UI への管理 API・試遊コードの混入がないことを確認 |
| 追加の画面確認 | 一時的な jsdom・模擬 API の検査 **1 件成功**。未完成時の試遊抑止、10G 単位の入力と下書きの表示・条件・支払い、枠への表示送信と操作応答、残高表示、全画面解除、枠切替、通常登場なしでの反映抑止を確認 |
| 差分・登録修正 | `git diff --check` と未追跡分を含む 13 ファイルの差分検査に合格。`AdminAccess.cs`、`Program.cs`、`AdminAccessTests.cs`、`accountId.ts`、`api.ts`、`AccountContext.tsx`、`SettingsScreen.tsx` は作業前後の SHA-256 が一致 |

## 未了・受け渡し

- Playwright の `content-workbench` は既存の `.e2e-data` を避けた一時設定で 1 件を列挙した。実行は `spawn EPERM` で起動前に停止。権限を付けた再実行は自動承認処理が `approval request failed` で拒否し、詳細な理由は返らなかった。5115・5174 に待受なし。実ブラウザーでの操作・表示、実アカウントでの登録、.NET と Client の全件テスト、CI は未実施。
- 既存の未コミット変更を維持し、今回の変更も未ステージ。**Git インデックスは更新していない**（作業前後の SHA-256 が一致）。コミット・push なし。Server・Core、アニメーション素材、通常の保存データ、`tmp/cpu` は変更していない。5114 は再起動せず、5173 は停止していない。
- 一時ファイルの削除も自動承認処理で拒否されたため、比較用コピーと一時検査一式は Git 管理外の `tmp/admin-ui-merge-20261226/` にまとめた。Client のテスト探索対象からは外している。
