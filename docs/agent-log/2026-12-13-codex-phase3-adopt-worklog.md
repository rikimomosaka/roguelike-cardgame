# 2026-12-13　Codex（Astra）第3段階　B案採用記録

オーナーの決定に従い、全67場面で「水晶と鼓動」を採用した。[候補段階の記録](./2026-12-13-codex-phase3-worklog.md) の採用待ち・圧縮見込みを本記録で更新する。

## 採用内容と判断

- [試聴と出所・利用条件](../../tools/audio/phase3/README.md) にB案の原本と配布用のハッシュを記録した。新規生成の音のみ。移植用は従来どおり48 kHz・16ビット・モノラルPCM WAVで保存できる。試聴用HTML、A案、原本は配布しない。
- 旧Ogg 51ファイル（7,267,345 B）と旧権利表を public/audio から削除。旧コンボ発振音も置換。配布用は [crystal-b.js](../../src/Client/public/audio/crystal-b.js) 1ファイル、実測 **14,687 B**。参考としてgzip圧縮時5,658 B。上限7,150,000 B以内。アプリ本体に組み込む呼び出し側は別で、追加した crystalRenderer.ts のソースは1,472 B。ビルド全体の差分や転送量は未測定。
- 録音を圧縮して配る見込みだった約2.51 MBから、採用譜面と合成処理を配る方式に変更した。生成音の再圧縮を避け、音声を有効にして操作した後に初めて必要な音を生成する。長い曲の計算が着弾音や操作を待たせないよう、曲と効果音は別のWorkerで処理。短い音は初回生成後に再利用。端末による初回生成時間の差は実機未測定。
- [場面割り当て](../../src/Client/src/audio/audioManifest.ts) は5曲、進行・決着12、カード15、戦闘16、操作・探索19。強敵は専用の登場音と通常戦闘曲、ボスには専用曲を使用。勝利、敗北、クリア、帰還、放棄を区別。アタック予約、ゲージ増加、準備解除、支援受取、投票と移動確定、イベント結果、サモンの運0〜3と昇格にも専用音を接続した。完全防御・部分防御・実ダメージは着弾時に対応する音を一度ずつ鳴らす。
- 初回オフと常設スイッチ、各音量、消音中の新規音声取得抑止を継続。消音をすぐ解除した時に長い決着音の続きが鳴り得たので、進行中の効果音を停止するようにした。音声確認画面では操作音が試聴音に重ならないようにした。
- 8体表示では星環のみパーティ帯を1段にした前回修正を維持。「設定」→「表示・演出設定」→「戦闘UI」→「従来」で切替可能。第2段階の星環に戻す場合は BattleAstral.css 内の「後列の予告」から始まる追加部分を外す。8体E2Eから参照する participant-replay.fixture.tsx に旧形式のマップが残り型検査に失敗したため、テストデータを現行の MapDto に合わせた。
- ゲームロジック・カード数値・バランス・CPU・サーバーの確定順序には変更なし。音の生成・再生完了を操作受付の条件にしていない。

## 検証

| 範囲 | 結果 |
|---|---|
| 波形 | 試聴原本のB案と配布版をV8で照合。66場面は全サンプル一致。コンボは15段を試聴時刻どおりに再合成した最大絶対差が5.97×10⁻⁸未満 |
| 型・差分 | TypeScript 6.0.2 をV8で実行。アプリと関連テスト、E2E・fixtureを含むルート196件、読込423件、診断0件。git diff --check はクライアント範囲で通過 |
| 代替動作確認 | 実装をトランスパイルし、実際の配布用合成コードを模擬Worker・模擬Web Audioで実行。全61効果音の音量範囲・非無音、コンボ、BGM切替、マスターとBGM音量、取得抑止、着弾分岐など137項目通過。消音時の再生中・生成中・予約中の停止など追加4項目も通過 |
| 関連Vitest、限定E2E | audio、ally-formation、room-run を対象にE2Eを起動。関連VitestとともにNode起動時の 0xC0000142 でテスト実行前に停止 |
| 最後の全テスト | 各1回実行。dotnet test は CoreCLR 10.0.16 初期化時の 0x8007045A / 0x80008088、npm run test:run は 0xC0000142 で実行前に停止。シミュレーションなし |
| 実画面 | Playwrightによるローカル画面の表示は承認が必要で、実行環境の承認設定により拒否された。ソロ・マルチ、演出中操作、AUTO予約、待機表示、8体配置、実画面の音量・消音・同期と実聴は未確認 |

既存のGit管理外の src/Client/dist は再ビルドできておらず旧音源を含む。配布時には新しいビルドが必要。

## 変更の切り分け

前回の候補制作と今回の採用分は下記の範囲。Git管理領域が読み取り専用で git add 時に .git/index.lock を作成できず、ステージ・コミット・pushなし。Claude側のバランス準備、Coreテストの並行変更、指示書・外部報告ファイルは対象外。

- src/Client/public/audio/ の旧音源と権利表の削除、crystal-b.js の追加
- src/Client/src/ の App.tsx、audio/、components/SoundSwitch.tsx・css、screens/ の AudioLabScreen、BattleAstral.css、BattleScreen、LoginScreen、MainMenuScreen、MapScreen、SettingsScreen（CSSと表示テストを含む）、SummonRevealModal、battleScreen/battleAudioCues と同テスト
- src/Client/e2e/ の audio.e2e.ts、ally-formation.e2e.ts、participant-replay.fixture.tsx
- tools/audio/phase3/ の README.md、index.html、score.js
- docs/agent-log/ の 2026-12-13-codex-phase3-worklog.md と本記録
