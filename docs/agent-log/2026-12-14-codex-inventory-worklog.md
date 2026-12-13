# 2026-12-14　Astra 未コミット差分の棚卸し

[指示書](2026-12-14-codex-inventory-instruction.md) に従い、HEAD `90a45249` を基準に確認した。以下はこの記録の作成前の件数。今回の追加は本書のみ。ステージ、コミット、push は行っていない。

## 全件の内訳

`git status --short -uall` は70件。ステージ済み0件、追跡済みの変更26件、未追跡44件。HEADとの差分は全26件で747行追加・397行削除。これに未追跡のクライアント8件と資料・出力36件が加わる。Core、Server、カード定義、CPU、音声の未コミット変更はない。

第3段階「水晶と鼓動」の全面採用、旧OGG 51件の削除は `8fb180e9`、音声仕様・レビューは `90a45249` に含まれる。公開音声ディレクトリの追跡対象は `crystal-b.js` のみ。Claudeのバランス準備の本体も `42fd227b` に入っている。

### クライアント34件

`src/Client/src/` からの相対パス。複数段階の6件は下表に分け、二重計上していない。所属は現状から切り出す際の提案で、各段階の中間スナップショットはない。

**第4段階（8件）**

- 変更 `components/TopBar.tsx`
- 変更 `screens/BattleScreen.room.test.tsx`
- 変更 `screens/SettingsScreen.presentation.test.tsx`
- 変更 `screens/battleScreen/CombatFeedbackLayer.tsx`
- 変更 `screens/battleScreen/handPresentation.test.ts`
- 変更 `screens/battleScreen/handPresentation.ts`
- 新規 `screens/BattleGilded.css`
- 新規 `screens/battleScreen/turnCrest.svg`

**第5段階（16件）**

- 変更 `components/Card.tsx`
- 変更 `components/Popup.tsx`
- 変更 `main.tsx`
- 変更 `presentation/PresentationProvider.tsx`
- 変更 `screens/LoginScreen.tsx`
- 変更 `screens/MainMenuScreen.tsx`
- 変更 `screens/MapScreen.css`
- 変更 `screens/RewardPopup.css`
- 変更 `screens/RewardPopup.tsx`
- 変更 `screens/RoomLobbyScreen.css`
- 変更 `screens/RoomLobbyScreen.tsx`
- 変更 `screens/SettingsScreen.css`
- 新規 `components/TitlePortraits.tsx`
- 新規 `screens/rewardPresentation.ts`
- 新規 `styles/Gilded.css`
- 新規 `styles/card-inlay.svg`

**第6段階（2件）**

- 新規 `screens/battleScreen/BattleAccents.tsx`
- 新規 `screens/battleScreen/BattleEffects.css`

**コンボUI（1件）**

- 変更 `screens/battleScreen/comboPresentation.ts`

**位相オーラ（1件）**

- 変更 `screens/BattleScreen.css`

### 複数段階の6件と分割の境界

| ファイル | 段階 | 切り出す内容 |
| --- | --- | --- |
| `presentation/presentationSettings.ts` | 4・5・6 | 型、初期値、読込時の補正をそれぞれ `battleTheme`、`screenFrame`、`battleEffects` 単位でそろえる。 |
| `presentation/presentationSettings.test.ts` | 5・6 | 入力・期待値の画面枠は5、演出とその不正値は6。 |
| `screens/SettingsScreen.tsx` | 4・5・6 | 戦闘UIの3択は4、画面・カード枠は5、戦闘演出とモーションの案内は6。 |
| `screens/MapScreen.tsx` | 4・5 | 旧 `astral` 参照の解消は4で必要。戦闘中の接続通知を全テーマ共通にする部分も4に寄せ、期限表示、ドラッグと描画、投票、報酬案内は5にする。 |
| `screens/BattleScreen.tsx` | 4・6・コンボ | 4は上部バー、テーマ、手札の詳細削除と持ち上げ量。6はAUTO、予約・再生中断、山札表示、演出。コンボは手札の外縁、表示対象の「継続」、MAXと次コスト。import、手札、戦闘画面の属性、味方スロット付近は同一差分内も分割する。 |
| `screens/BattleAstral.css` | 4・コンボ | 高速2テーマの共通セレクターと手札一覧の削除は4。MAX・次コストの固定配置と手札の発光はコンボ。 |

### 資料・出力36件

すべて `docs/agent-log/` 配下の未追跡ファイル。

| 件数 | 対象 | 扱い |
| ---: | --- | --- |
| 17 | `2026-12-14-codex-` の phase4、phase5、phase6、combo-ui、aura-fix 各3件（instruction・report・worklog）、inventory 2件（instruction・report） | 完成したMarkdownのみ文書用に個別選択。本書は作成後に加わる。 |
| 12 | `2026-12-13-balance-prep/results/*.md.stats.txt` | 既存の12件の結果Markdownに対応する集計出力。UI作業から除外。 |
| 4 | `2026-12-13-claude-*-result.json`（balance-prep、finalize-phase2、review-phase2、review-phase3） | 全件に `total_cost_usd` と `session_id` がある。値は転載せず全件除外。 |
| 3 | `2026-12-14-codex-inventory-run.jsonl`、`backend-5114.log`、`backend-5114.log.err` | 実行記録と開発サーバーのログ。除外。 |

## コミット分割案

1. 第4段階。戦闘UI、上部紋章、手札の詳細削除と関連する設定・ソース。旧テーマ名を型から外すときにマップ側の参照も同時に解消する。
2. 第5段階。全画面の枠とカード装飾、ポップアップのドラッグ、マップ・報酬・ルームの修正。設定欄の幅調整もここに含める。
3. 第6段階。ソロAUTO、再生の省略と表示の同期、戦闘演出と設定。
4. コンボUI。第4段階の高速表示を前提に、外縁、MAX、次のコストをまとめる。
5. 位相オーラ。独立した `BattleScreen.css` のみ。先行して切り出すことも可能。
6. 作業文書。対象のMarkdownを名指しで選ぶ。第3段階・バランス準備の再コミットは不要。

共有ファイルは部分ステージと必要に応じた行単位の編集が必要。新規ファイルは上記の8件を個別に選ぶ。一括追加は避け、各分割時にステージしたファイル名と差分を確認すれば、結果JSONやログを削除せず除外できる。分割途中の型検査は今回の確認範囲外。

## 設定から戻せる範囲

「設定」→「表示・演出設定」の選択、保存・復元、描画側の分岐を静的に確認した。

| 対象 | 戻し方と残る変更 |
| --- | --- |
| 第3段階 | 音の再生オン・オフと音量のみ。旧音源を選ぶ設定はない。 |
| 第4段階 | 「戦闘UI」で金縁（高速）から星環（高速）または従来へ。旧保存値 `astral` は金縁へ移行し、再選択した星環は `night` として保存。手札の詳細ボタンは全テーマで削除済み。 |
| 第5段階 | 「画面・カード枠」→「従来」。戦闘UIとは独立。操作修正と案内は残る。 |
| 第6段階 | 「戦闘演出」→「従来」。軽減・停止でも追加演出は無効。AUTO・予約・再生省略は残る。 |
| コンボUI | 「戦闘UI」→「従来」で以前の手札強調・コンボ表示。星環も高速表示のため新表示が残る。 |
| 位相オーラ | 全テーマ共通の修正で専用スイッチはない。完全に戻す場合は上記の独立差分を取り消す。 |

## 自己確認

- インストール済み TypeScript 6.0.2 を V8 上で使用し、`tsconfig.app.json` のコンパイラ設定で `src/Client/src` のTS・TSX全300件を出力なしで型検査。テストソースも型の確認だけを行い、診断0件。
- 変更・新規CSS全9件を css-tree で構文解析し、ローカル参照の存在も確認。SVG全2件はXML構文、ルート要素、viewBoxを確認。問題なし。
- `git diff --check HEAD` で追跡分に指摘なし。未追跡のクライアント8件は行末空白とファイル末尾を別途確認。修正が必要な不具合は見つからず、コード変更なし。
- テスト、シミュレーション、実画面・通信の動作確認は行っていない。開発サーバーの操作なし。実際の見え方やAUTO予約・省略時の動作は未検証。
