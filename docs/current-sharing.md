# 友達に URL で遊んでもらう（共有）

> 更新日: 2026-12-28

既定の保存先で公開する時は `tools\share.cmd` をダブルクリック。**外部の保存先へ移した後は、毎回 `-DataDirectory` を付ける。** 更新の前に下の「公開前の確認」を行う。

1. 保存先を丸ごと控え、ビルドした Server で控えを検査してから **Share 環境** で起動する（ポート 5450）。
   - 通常のキャラ選択とルームでは **セラ・シオン・カイン** だけが選べる。ほかの9人は「準備中」で初期デッキも非公開。セレスも準備中、つかさはチュートリアル専用。
   - 新しい旅の[第1層](current-party-run-foundation-spec.md)は「森の祠」。開発用の切替設定は効かない。パターンを記録していない旧セーブは従来のまま続けられる。
   - 共有用の本番ビルドは第1層のボス報酬で「帰還する」のみ選べる。ルームはホストが帰還し、ゲストは受け取り後に待つ。Share・Production の Server はボス報酬の proceed を409で拒否する。
   - 本番版の AUTO は「曲を聴く」と同じ test アカウントだけ（大文字小文字を区別しない）。開発サーバーは従来どおり。公開前の確認では通常アカウントと test で表示と A キーを比較する。
   - 管理・旧開発・デバッグ API は Server と preview の両方で無効（404）。
   - ゲームデータ管理で調整したデータ（`data-local/dev-overrides`）は読む（書き換えはしない）。設定は `src/Server/appsettings.Share.json`。
   - 友達のアカウント・セーブの既定は **起動した作業ツリーの** `src/Server/data-share/`。別の作業ツリーに自動では引き継がれない。外部の同じ保存先を指定すれば作業ツリーが変わっても続けられる。
   - `Server.csproj` は `data-local/` と `data-share/` をビルド・発行時のコピーから除外する。保存先を変える場合は作業ツリーの外を勧める。
2. クライアントを `tmp/share/client/` に本番ビルドし、`vite preview` で出す（ポート 5451、`/api` と `/hubs` を5450へ中継）。4173が使う `src/Client/dist/` は更新しない。DEBUG ボタンと開発メニューは本番ビルドで消える。
   - 起動時に5451経由のカタログで、非表示を除いた選択可能な ID が `default`・`striker_shion`・`striker_cain` の3つと一致するか確認する。不一致なら公開前に停止する。
3. Cloudflare Quick Tunnel（無料・アカウント不要）で `https://〜.trycloudflare.com` を付ける。cloudflared は初回に公式 GitHub リリースから `tools/share/bin/` へ取得する。

- 開く画面は[新しい画面](current-ui-v2-spec.md)（2026-12-24～）。友達に送る URL には何も付けない。
- URL は起動するたびに変わる。今回の窓に「共有 URL」として出たものを使う（`tmp/share/url.txt` にも保存。以前の値が残ることがある）。送る前に自分の端末で開いて確認する。
- 公開中は PC がスリープしないようにし、ネット接続とこの窓を維持する。終了は共有の窓で Enter を押して「停止しました」を確認する。
- 窓を閉じてプロセスが残った時の `tools\share-stop.ps1` は、5450・5451の待受とすべての cloudflared を止める。ほかの用途で使っていないことを先に確認する。

## 保存先・控え・公開の記録

リポジトリ直下の PowerShell から実行する。`tools\share.cmd` も引数をそのまま渡す。

| 引数 | 省略した時 | 使い方 |
|---|---|---|
| `-DataDirectory` | `src/Server/data-share` | Server の `DataStorage:RootDirectory` に渡す。相対パスは実行場所から解決。存在しなければ空で作るので、更新時は旧データを写した場所か必ず確認する。 |
| `-BackupDirectory` | 既定の保存先なら `tmp/share/backups`、それ以外は保存先の末尾に `.backups` を付けた隣のフォルダー | 保存先とは互いに含まない場所を選ぶ。どちらもリンクやビルド・配信先を避ける。 |
| `-BackupCount` | 10 | 1 以上。控え先の中で同じ保存先の確定済み世代だけを古い順に整理する。 |
| `-ServerPort` / `-ClientPort` | 5450 / 5451 | それぞれ空いている別のポートを指定できる。 |
| `-LocalOnly` | 指定なしで公開 | トンネルを開かない。**保存先には書き込む**ので、試遊には写しを指定する。終了は Enter。 |
| `-NoBuild` | 毎回ビルド | 同じ作業ツリーで確認済みのビルドを再利用。控えと検査は省略しない。`tmp/share/build.json` がない旧ビルドは作り直す。 |

- 空きポートを確認後、ビルドやトンネル取得より先に 1 回、認証用の鍵・履歴・ルーム・`.bak` を含むフォルダー全体をコピーする。控えも本体と同じ扱いで、Git や配信先に置かず、第三者に渡さない。
- 控えの `data` を読み取り専用で検査する。ソロとルームのランは本体と `.json.bak` をそれぞれ `RunStateSerializer` で読み、旧版を v12 まで読み替える。アカウント・図鑑（コレクション）・履歴・ルーム・音量・チュートリアルも読み、種類ごとの件数と失敗数を出す。ファイル名・内容は出さず、自動復元もしない。
- 成功した控えは `rcg-日付-時刻-秒の端数-識別子/data/`。コピー・読み込み・世代整理が失敗したら公開しない。検査を通るまでは過去の世代を削除しない。中断時の `.pending` は未確定で世代数の対象外。内容を確認するまで復旧には使わない。
- ビルド前に `RCG_BUILD_STAMP` を `MM-dd 短いコミット`（例 `12-28 a1b2c3d`）に設定する。未コミットの変更は警告し、起動は続ける。
- 起動成功ごとに Git 管理外の `tmp/share/releases.jsonl` に 1 行を追記する。日時・種別（`Share` / `LocalOnly`）・ビルドのコミットと印・ビルド時の未コミット変更の有無・保存先・作業ツリー・控えの場所を残す。`-NoBuild` の時は再利用したビルドの版が残る。

### 旧セーブの写しで公開前の確認

公開中に試す場合は、**別の作業ツリー・別ポート・確定済みの控えの写し**を使う。同じツリーではビルド先とログが重なる。控えがまだ無い場合は、更新時に旧版を停止して書き込みがない状態で旧保存先を写す。

1. 下のコードを実行し、控えの `data`（または停止済みの旧保存先）の絶対パスを入力する。新しい試遊用の写しを作り、起動時に自動検査も行う。

```powershell
$from = Read-Host '確定済みの控えの data または停止済みの旧保存先'
$trial = Join-Path $PWD ("tmp\share\trial-" + [guid]::NewGuid().ToString('N') + '\.e2e-data')
New-Item -ItemType Directory -Path (Split-Path $trial) -ErrorAction Stop | Out-Null
Copy-Item -LiteralPath $from -Destination $trial -Recurse -Force -ErrorAction Stop
powershell -NoProfile -ExecutionPolicy Bypass -File tools\share.ps1 -LocalOnly -DataDirectory $trial -ServerPort 15870 -ClientPort 15871
```

2. `http://127.0.0.1:15871/` で自分の確認用アカウントにログインし、次の表を確かめる。異常があれば公開を見送る。終わったら共有用の窓で Enter を押す。
3. **読み込み検査だけ**を再実行する時は、対象版をビルドしたツリーで `dotnet tmp/share/server/Server.dll --check-share-saves "$trial"`。終了コード 0 で成功。Web サーバーは起動しない。

### 公開前の確認表

- [ ] 通常アカウントでは戦闘の AUTO が表示されず、A キーでも動かない。
- [ ] `test` では戦闘の AUTO が表示され、ボタンと A キーで使える。
- [ ] 第 1 層のボス報酬後は「帰還する」だけを選べる。ルームはホストが帰還し、ゲストは受け取り後に待つ。
- [ ] 旧セーブの写しにログインして「続きから」で進められ、コレクションと履歴も読める。
- [ ] 2 人でルームに入り、別々のキャラで 1 戦して報酬まで進める。
- [ ] スマホの縦持ちで画面が横向きに収まり、タップとドラッグの位置が合う（PC での予備確認は縦長の窓で `?shell=1`）。
- [ ] 音をオンにすると曲と効果音が鳴り、オフにすると両方止まる。
- [ ] Server と preview の両方で `GET /api/v1/admin/work`、`GET /api/dev/meta`、`POST /api/v1/debug/damage` がすべて 404 になる。

### 保存先の移行と公開版の更新

保存先は `C:\Users\Metaverse\rcg-share-data`（作業ツリーの外）に決めた（2026-12-28 マスター判断）。控えは、`tools\share.ps1` が隣の `C:\Users\Metaverse\rcg-share-data.backups` に毎回作る。
公開版を更新する時は、下の順に進める（**止める → 控え → 移行 → 起動 → 版の印 → 友達のセーブ → 知らせる**）。リポジトリ直下の PowerShell を 1 つ開いたまま、上から実行する。
2026-12-28 の時点で、この手順はまだ 1 度も実行していない（保存先と控え先のフォルダーも、まだ無い）。

**今の公開版（2026-12-27 16:59 に起動）の場所**: 出しているツリーは `tmp/cti`、友達のセーブは `tmp\cti\src\Server\data-share`、ビルドした物は `tmp\cti\tmp\share\server` と `tmp\cti\tmp\share\client`。
この版は、コミットする前の作業ツリーからビルドした物なので、git から同じ物は作れない（残っているのは、このビルドした物だけ）。
上のフォルダー（本体）の `src\Server\data-share` にも 12-05〜12-13 の古いセーブがあるが、今の公開版は読んでいない。移すのは `tmp\cti` の方。

#### 0. 移行前チェック（旧版を止める前）

- [ ] 公開する版のコミットが決まっていて、そのツリーで `git status` が空（`releases.jsonl` に `dirty: false` と残る）。
- [ ] その版で、必須の E2E（`.\tools\e2e-core.cmd`）が 8 件とも成功し、上の「公開前の確認表」を、旧セーブの写しで済ませてある。
- [ ] `C:\Users\Metaverse\rcg-share-data` と `C:\Users\Metaverse\rcg-share-data.backups` が、まだ無い（初回だけ。2 回目からは、ある）。
- [ ] 空き容量がある（セーブは小さいが、控えは 10 世代ぶん残る）。
- [ ] 友達に止める時刻を知らせ、ルームで遊んでいる途中の人がいない。
- [ ] 新しい版を **`tmp/cti` からビルドするなら、旧版を止めた後にする**。公開中に同じツリーでビルドすると、公開中の画面（`tmp\share\client`）が新しい版に入れ替わる。
- [ ] 旧版へ戻せるようにしておくなら、旧版を止めた後・新しい版をビルドする前に、`tmp\share\server` と `tmp\share\client` を別の場所へ写す（下の「失敗した時の戻し方」の 3）。

#### 1. 止める

旧版の窓で Enter を押し、「停止しました」を確かめる。`http://localhost:5451/` が開かなくなったことも見る。

#### 2. 控え（止めた直後の写し）と、件数の記録

```powershell
$old  = 'C:\Users\Metaverse\projects\roguelike-cardgame\tmp\cti\src\Server\data-share'
$live = 'C:\Users\Metaverse\rcg-share-data'
$keep = 'C:\Users\Metaverse\rcg-share-data.before-migration'
function Count-Saves($dir) { Get-ChildItem -LiteralPath $dir -Directory -Force | ForEach-Object { '{0} {1}' -f $_.Name, @(Get-ChildItem -LiteralPath $_.FullName -Recurse -File -Force).Count } }
if (Test-Path -LiteralPath $keep) { throw '控えが既にあります。中身を確かめてから、別の名前にしてください。' }
Copy-Item -LiteralPath $old -Destination $keep -Recurse -Force -ErrorAction Stop
Count-Saves $old    # 種類（accounts・saves・bestiary・history・rooms など）ごとのファイルの数。ファイル名は出さない
Count-Saves $keep   # 上と同じ数になる
```

#### 3. 移行（初回だけ）

```powershell
if (Test-Path -LiteralPath $live) { throw '移行先が既にあります。2 回目からは、この段を飛ばします。' }
Copy-Item -LiteralPath $old -Destination $live -Recurse -Force -ErrorAction Stop
Count-Saves $live   # 2 の数と同じになる
```

元（`$old`）は消さない・書き換えない。2 回目からは同じ `$live` を使い、旧版から写し直さない（写し直すと、移行の後に友達が進めた分が消える）。

#### 4. 起動

```powershell
# (a) まず公開せずに起こし、検査の結果を見る。ログインだけ確かめて Enter で止める（保存先に書き込むので、ランは進めない）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\share.ps1 -LocalOnly -DataDirectory $live -ServerPort 15870 -ClientPort 15871
# (b) 公開する（(a) のビルドをそのまま使う。控えと検査は、もう一度行われる）
powershell -NoProfile -ExecutionPolicy Bypass -File tools\share.ps1 -NoBuild -DataDirectory $live
```

- [ ] (a) の「控えたセーブを読み込んでいます」の後に、種類ごとに `<種類>: <件数> (failed: 0)` が出る。どの種類も failed が 0 で、アカウントの件数が 0 ではない（空の保存先を読んでいない）。
      ここの件数は読み込んだ記録の数で、2 のファイルの数とは数え方が違う。次の公開の時に、前回の数と見比べる。
- [ ] 「控え: C:\Users\Metaverse\rcg-share-data.backups\rcg-…\data」が出る。
- [ ] 選べるキャラの検査（セラ・シオン・カイン）を通り、(b) で「共有 URL」が出る。

#### 5. 版の印

- [ ] 窓に出た印（「サーバーをビルドしています（12-28 a1b2c3d）」。`-NoBuild` の時は「前回のビルドを使います（…）」）が、公開するつもりのコミット。
- [ ] 共有 URL を自分の端末で開き、表紙の左下の「版 …」が同じ印。
- [ ] `tmp\share\releases.jsonl` の最後の行が、`"mode":"Share"`・同じ印・`"dirty":false`・`"dataDirectory":"C:\\Users\\Metaverse\\rcg-share-data"`・今回の控えの場所。

#### 6. 友達のセーブが続くこと

- [ ] 自分の確認用アカウントに、前と同じパスワードで入れる（「アカウントを作る」ではなく、既存の ID で入る）。
- [ ] 旅の途中だったアカウントでは、メニューに続きが出て、続きから進められる。図鑑のコレクションと旅の記録が、前のまま読める。
- [ ] 上の「公開前の確認表」の残り（AUTO・帰還・ルーム・スマホ・音・404）。
- [ ] 友達に新しい URL を知らせ、最初の 1 人に「前の続きから遊べる」ことを確かめてもらう。

確かめ終わったら、まちがえて既定の保存先で起こさないよう、旧保存先の名前を変えておく（消さない）:
`Rename-Item -LiteralPath $old -NewName 'data-share.moved-to-rcg-share-data'`。
この後は、`tools\share.cmd` をダブルクリックして何も付けずに起こすと空の保存先になり、検査の件数が 0 と出るので気付ける。**移行した後は、毎回 `-DataDirectory C:\Users\Metaverse\rcg-share-data` を付ける。**

#### 失敗した時の戻し方

どの場合も、元（`$old`）・止めた直後の写し（`$keep`）・`rcg-share-data.backups` の中の世代は、消さない・上書きしない。

1. **写し・検査・起動で失敗した（友達は、まだ新しい版で遊んでいない）**: 公開しない。`$live` は名前を変えて残す（`Rename-Item -LiteralPath $live -NewName 'rcg-share-data.failed-<日付>'`）。
   窓の文と `tmp\share\server.log`・`server.err.log` を残して、原因を調べる。セーブは `$old` にそのままある。直してから、3 からやり直す。
2. **公開した後に、セーブの不具合が見つかった**: 窓で Enter を押して止める。`rcg-share-data.backups` のいちばん新しい `rcg-…\data`（公開する直前の状態）を、新しい場所へ写し、
   `-LocalOnly -DataDirectory <写し> -ServerPort 15870 -ClientPort 15871` で読めることを確かめる。読めたら、`$live` の名前を変えて残し、写しを `$live` の名前にして公開し直す。
   控えより後に友達が進めた分は戻らない。
3. **新しい版そのものを取り下げて、旧版へ戻す**: 旧版は、0 で写しておいたビルド（`server` と `client`）と、旧保存先（`$old`。移行の時点の状態）で動かす。
   新しい版が書いたセーブは、旧版では読めないことがある（ランの保存は、読んだ時に新しい形式へ読み替えて書く）ので、**新しい版で進めた分は捨てる**ことになる。
   旧版のビルドを直接起こす手順は、まだ用意も確認もしていない（旧版の `share.ps1` は、いつもビルドし直す作りだった）。戻す見込みがあるなら、公開の前に手順を作って試す。
   用意が無い時は、旧版へは戻さず、公開を止めたまま新しい版を直す。

次回からの更新は、0（移行の行を除く）→ 1 → 4 → 5 → 6。2 と 3 は要らない（`share.ps1` が毎回、起動の前に控える）。

### 選択できるキャラの設定

- `src/Server/appsettings.json` の `Characters:PlayableClasses` は `Striker` のみ。ミレイユとリラを含む試遊の9人は `appsettings.Development.json` の `Characters:PlayableIds` にだけ追加する。共通設定に書くと Share にも反映される。開発用の5173と4173は5114の設定で通常12人を選べる。
- カタログと図鑑、ソロの新規ラン、ルームの選択と開始はサーバー側で判定する。以前のロビーに現在選べない人がいる場合は、準備を取り消して選び直す。開始済みのランのセーブは変更しない。
- 許可する人を変える時は `tools/share.ps1` の起動時検査と `PlaytestRunTests` の Share の期待値も見直す。

## 読み込みを軽くする決まり（2026-12-12）

回線の遠い友達は、家の PC からトンネル越しに絵・音を 1 つずつ取りに来る。量と回数を減らすために次のようにしてある。

- **一度落とした物は確認なしで使う**: 共有の URL から開いた時だけ、絵・音・フォント・プログラムに
  `Cache-Control: public, max-age=31536000, immutable` を付ける（`src/Client/previewCache.ts`。`vite preview` に挟んである）。
  付けないと `vite preview` は「毎回サーバーへ確認する」（no-cache）を返し、開き直すたびに絵 1 枚ごとの確認の通信（304）が走る。
  - URL は起動するたびに変わるので、古い絵が残ることは無い。ページそのもの（`index.html`）と API には付けない。
  - この PC の中から開いた時（`localhost` / `127.0.0.1`。`-LocalOnly` の確認など）には付けない。番地が毎回同じなので、絵を差し替えた後に古い絵が出てしまう。
  - 決まった番地で開いた時（下の「自分のスマホで開く」）は、ビルドした物（中身が変わると名前も変わる JS・CSS・字）にだけ付ける（2026-12-24～）。絵は毎回確かめるので、差し替えた絵がすぐ出る。
  - 開発サーバー（`npm run dev`）には関係ない。
- **API の返事は圧縮する**（2026-12-24～）: サーバーが JSON を gzip で送る（`src/Server/Program.cs`）。戦闘の返事は大きく、主人公 4 人の行動の記録は 3～7 MB あるが、
  20 分の 1 ほどになる。圧縮を受け取れない相手には、今までどおり送る。
- **ドット絵ではない大きな絵は WebP**: きれいな立ち絵・きれいな顔絵・タイトルロゴ（[current-art-asset-spec.md](current-art-asset-spec.md) §4.7）。
- **音は録音を配らない**（2026-12-13〜）: 譜面と音色の 1 ファイル（`/audio/crystal-b.js`・約 15 KB）だけを配り、ブラウザーの中で合成する
  （[current-audio-spec.md](current-audio-spec.md)。前は Ogg 51 個・7.27 MB）。音がオフの間は、このファイルも取りに来ない。
- 量を測る: `RCG_NET=<名前> npx playwright test network-usage`（`src/Client` で）。本番ビルドを `vite preview` で出し、
  ログイン → メインメニュー → 図鑑 → キャラクター選択 → マップ → 戦闘 → タブを開き直してもう一度、と進んで、画面ごとの通信の回数と量を
  `test-results/network/<名前>.json` に残す。絵・音を足した時や、配り方を変えた時に前後を比べる。ふだんの E2E と CI では飛ばす。
  共有の実行中は流さない（本番ビルドを作り直すため）。

## 自分のスマホで開く（2026-12-24〜）

トンネルで公開せずに、Tailscale のような自分だけの網から開く時は、ビルドした版を `vite preview` で出す（`src/Client` で）。

```bash
npx vite preview --host <この PC の Tailscale の番地> --port 4173 --strictPort
```

- スマホでは `http://<番地>:4173/` を開く。`--host 0.0.0.0` にはしない（同じ LAN の全員から見える）。止めるのは、その窓で Ctrl+C。
- API は開発サーバー（5114）へ中継する。セーブもそちらに残る。
- vite preview はローカルを含めて管理・旧開発・デバッグ API を 404 にする（`/api/v1/admin/*`、`/api/dev/*`、`/api/v1/debug/*`）。Share と Production では Server 側でも閉鎖する。
- 版を入れ替える時は、配っている `src/Client/dist` へ直接ビルドしない。別のフォルダーへビルドして確かめてから、新しいファイル、最後に `index.html` の順で写す。
  前の版のファイルは消さない（開いたままの画面が、前の名前のファイルを取りに来る）。`vite preview` はファイルを毎回読むので、再起動は要らない。
  `previewCache.ts`・`vite.config.ts` を変えた時だけ、再起動が要る。

## アカウントとパスワード（2026-12-05）

アカウント ID を知っているだけの他人が、そのセーブで遊んだり上書きしたりできないようにする。開発用（`data-local`）でも共有用（`data-share`）でも同じ。

- **作成**: ログイン画面の「新規作成」で ID とパスワード（4〜64 文字）を決める。
- **ログイン**: 「既存 ID で続行」で ID とパスワードを入れる。違えば「パスワードが違います。」。同じ ID で 5 回続けてまちがえると 30 秒受け付けない。
- **前からある ID**（パスワードを決める前に作ったもの）: 最初のログインで入力したパスワードがそのまま設定される。
  以前からログインしたままの端末も、次に開いた時に一度ログイン画面へ戻る（ID は入力欄に残る）。
- **ログイン中**: ログインで受け取ったトークンを端末に保存し、以後の操作に付ける。パスワード設定済みの ID は、トークンの無い操作をサーバーが拒否する（401）。
  サーバーを再起動してもログインしたまま。途中でトークンが無効になったらログイン画面へ戻る。
- **保存**: パスワードそのものは保存しない。`{データ}/accounts/{ID}.json` の `passwordHash` に PBKDF2-SHA256（ソルト付き）のハッシュを書く。
  トークン用の秘密鍵は `{データ}/auth/token-secret.txt`（初回に自動生成。消すと全員が一度ログインし直しになるだけ）。
- **パスワードを忘れた時**: その ID の `{データ}/accounts/{ID}.json` から `"passwordHash"` の項目を消すと未設定に戻り、次のログインで決め直せる（消してから決め直すまでの間は誰でも設定できるので、本人にすぐログインしてもらう）。
- API は `POST /api/v1/accounts`（`accountId`・`password`）、`POST /api/v1/accounts/login`（同）で、応答の `token` を `X-Account-Token` ヘッダに付ける。
- アカウント ID は日本語でもよい（2026-12-10〜）。ヘッダーには日本語をそのまま入れられないので、画面は `X-Account-Id` を % の形（`encodeURIComponent`）で送り、
  サーバー（`Program.cs`）が元に戻す。前は、日本語の ID を作ると、その後の通信が全部ブラウザの中で失敗していた。確認は `npx playwright test japanese-account`。
  自動テストなど API から作る場合は `password` を省略でき、その ID は照合なしで動く（画面からは必ずパスワードを付ける）。

## 旅の途中の感想（2026-12-28）

- Share でも `GET /api/v1/catalog/party` が `feedbackEnabled: true` を返す。通常の本人確認で `POST /api/v1/feedback` に `{ text, build, screen, room }` を送る。管理・デバッグ API は引き続き 404。
- 本文は前後の空白を除いて 1〜1000 字、版の印は 64 字以内。画面名は `map`・`battle`・`event`・`reward`・`merchant`・`rest`・`relic` のいずれか。`room` はルームの旅なら true。成功は 200 `{ "ok": true }`、入力違反は 400、同じアカウントで直近 1 時間に 10 件を超えると 429。理由は ProblemDetails の `title`。
- 保存先直下の `feedback.jsonl` に、送信内容と UTC の `at`、本人の `accountId`、進行中の `runId`（特定できなければ null）を 1 件 1 行で追記する。外部サービスへは送らない。

## スマホで開いた時の向き（2026-12-05）

スマホを縦に持ったまま開いても、ゲーム画面は 90 度回って「横向き」で画面いっぱいに出る（端末の上を左にして持つと正しい向き）。
端末の「画面の向きロック」が掛かっていても横向きで遊べる。

- ブラウザのページから端末の向きそのものを変えることはできない（Android は全画面にした時だけ固定でき、iPhone はできない）。
  そのため、タッチ端末ではゲーム本体を同じ URL の枠（iframe）に入れ、画面が縦長の間だけその枠を回している（`src/Client/src/PortraitShell.tsx`・`portraitShellLayout.ts`）。
  枠の中から見ると横長のウインドウなので、ゲーム側の配置やタッチ位置の計算は変えていない。
- 回すのは短辺が 600px 未満の縦長の画面（スマホ）だけ。タブレットの縦持ちと PC はそのまま出す。
- 端末を実際に横にして画面が横長になったら、回さずにそのまま出す（途中で向きを変えても、遊んでいる画面は作り直さない）。
- 文字入力（ログイン）の時、キーボードは端末の向き（縦）で出る。
- 確認用: PC のブラウザでも `?shell=1` を付けてウインドウを縦長にすると同じ表示になる。`?shell=0` でタッチ端末でも枠に入れない。
- 確認済み: Firefox（マウス）と Chrome のスマホ表示（指でのタップ・ドラッグ）。**iPhone の実機は未確認。**

## スマホで遊ぶ時の決まり（2026-12-05）

iPhone の Safari で遊んで見つかった不具合を直した時に決めたこと。画面を作る時は次を守る。

- **舞台の中では、ブラウザの窓の大きさで配置や大きさを決めない。** ゲームは 1280×720 以上の舞台（`.app-stage`）を丸ごと縮めて出すので、
  スマホでは窓が 664×390 ほどしかない。`@media (max-width: …)` で配置を切り替えると、スマホだけ「狭い窓向けの配置」になって崩れる
  （図鑑のキャラクター欄がつぶれた）。`vw` / `vh` で大きさを決めると、スマホだけ小さくなりすぎる。
  「舞台の幅・高さの 1%」は `--stage-vw` / `--stage-vh`（`src/Client/src/index.css`）を使う。開発用のデータ管理画面は配信対象外。
- **説明のポップ（カーソルを合わせた時の説明）は舞台と同じ拡大率で出す。** 舞台の外に置いてあるので、`--app-scale` を掛けて同じ割合にしている
  （`components/Tooltip.tsx`・`Tooltip.css`。位置の計算は画面の px、大きさは「拡大前 × 拡大率」）。
- **指では長押しで説明を出す。** 押してから 0.35 秒動かさずにいると、指の上に説明が出る。離すと消え、その時はボタン・カードを押したことにしない。
  説明を付ける部品は、`useTooltipTarget` の戻り値を `{...tip}` でまとめて渡すか、マウス用と一緒に `onTouchStart`/`onTouchMove`/`onTouchEnd`/`onTouchCancel` も渡す
  （渡し忘れると「押している間は出ず、離した後に出る」になる。2026-12-05 にカードなどで起き、渡し忘れを調べるテストを足した）。
- **手札のカードを動かしている間は、説明がカードの横に付いて動く**（ポーションと同じ。PC もスマホも共通、2026-12-05〜）。
  右に置けない時は左に出す。指では長押しを待たずに出る。離すと消える。
  すぐ離す（タップ）・押したまま動かす（ドラッグ・スクロール）時は出さない。タップの後にブラウザが出す「マウスの代わり」のイベントでも出さない。
- **BGM は音量 0 の時に消音（`muted`）にする。** iPhone / iPad の Safari は audio 要素の音量の指定を無視して常に最大で鳴らすので、
  音量を 0 にしても（音の全体スイッチがオフでも）BGM だけ鳴り続けていた。0 より大きい音量も効くよう、音量を指定できない端末では BGM を
  Web Audio の音量ノードにつないで鳴らす（`audio/audioEngine.ts`）。効果音は元から Web Audio なので影響なし。
  2026-12-13 からは BGM も合成した音を Web Audio で鳴らすので、audio 要素は使っていない（この対処は、audio 要素で鳴らす曲を足した時のために残してある）。
- **幅が変わる部品を `transform: translate(-50%)` で中央に置いたまま動かさない。** Safari は動きの最初の幅で % を計算するので、
  字間を縮めながら出す「BATTLE START」が、出てくる間だけ左へずれて見えた。左右 0 ＋ `margin: auto` で中央に置く（`BattleStartShutter.css`）。
- **キャラのモーションの画像は、戦闘に出てきた時点でまとめて先に読み込む**（`presentation/imagePreload.ts`）。
  初めて攻撃・被弾した時に取りに行くと、届くまでキャラが一瞬消えて見える（回線越しに遊ぶ PC でも起きる）。届くまでは今の絵（待機など）のままにする。
- 確認方法: `src/Client/e2e/mobile-layout.e2e.ts` がスマホの大きさの窓で図鑑の配置と説明のポップの大きさを確かめる。
  Safari と同じ描画エンジンでの確認は `npx playwright install webkit` を入れると手元でできる（CI には入れていない）。
  **音・長押し・シャッターの文字ずれは、iPhone の実機でしか最終確認できない。**

## ルームで一緒に遊ぶ（2026-12-07）

番号で集まって、1 人 1 キャラで同じランを遊ぶ（決まりは [current-multiplayer-room-spec.md](current-multiplayer-room-spec.md)）。

- **共有用のサーバーでも使える（2026-12-10 に開けた）。** 使えるかは設定 `Rooms:Enabled`（既定は false。開発サーバー・E2E 用のサーバー・共有用のサーバーで開けてある）。
  共有用は `src/Server/appsettings.Share.json` の `"Rooms": { "Enabled": true }`。閉じる時はこれを消す。同じキャラは重複できないため、4席あっても現在の Share で開始できるのは **2〜3人**。
- 遊ぶ手順: 全員がそれぞれのアカウントで入る → ホストがメインメニューの「マルチ」→「ルームを作る」→ 出た 6 桁の番号を伝える →
  ほかの人は「マルチ」→ 番号を入れて「入る」→ 各自がキャラを選んで「準備できた」→ ホストが「開始」。
- 画面を閉じた・回線が切れた人のキャラは、少し待ってから CPU が代わる。同じアカウントで開き直して「ルームに戻る」を押せば続きから遊べる。
  ホストが 3 分戻らないと、そのランは終わる。
- 通信は SignalR（`/hubs/room`）。`vite preview`・開発サーバーの中継は `/api` に加えて `/hubs` を WebSocket で通す（`src/Client/vite.config.ts`）。
  Cloudflare のトンネルは WebSocket を通すので、追加の設定は要らない。
- サーバーを再起動しても、ルームと席は残る（`{データ}/rooms/`）。全員がつなぎ直せば続けられる。

## 版の印と、画面が落ちた時の受け皿（2026-12-28）

友達から「画面が変」と聞いた時に、どの版の話かが分かるようにする。

- **版の印**: 例 `12-28 a1b2c3d`（ビルドした月日 + コミットの短い名前 7 桁）。画面には「版 12-28 a1b2c3d」と出る。
  - 決め方（`src/Client/buildStamp.ts`。`vite.config.ts` の `define` が `__RCG_BUILD_STAMP__` として埋め込む）:
    環境変数 `RCG_BUILD_STAMP` があれば、それをそのまま使う（40 字まで。公開用のビルドでは `tools/share.ps1` が `月-日 短いコミット` を入れる約束）。
    無ければ、ビルドした PC の今日の月日と `git rev-parse --short=7 HEAD` から作る。git から取れない時（git の無い PC・git の外へ写したフォルダー）は「不明」。
  - 開発サーバー（`npm run dev`）では、サーバーを起こした時の値になる。コミットしていない変更があるかは、印からは分からない。
  - 出す場所（新しい画面）: 表紙（ログイン）の左下の隅、旅の途中のメニュー「ひと休み」の窓の右下の隅（`v2/ui/BuildStamp.tsx`）。従来の画面（`?ui=v1`）には、落ちた時の画面にだけ出る。
  - 画面のプログラムは `src/Client/src/buildStamp.ts` の `BUILD_STAMP` を読む。Vitest は `vite.config.ts` を読まないので、テストの中では「不明」になる。
- **画面が落ちた時の受け皿**（`src/Client/src/CrashBoundary.tsx`）: 画面を描いている途中で例外が出たら、真っ白にする代わりに
  「画面を表示できなくなりました」・「もう一度読み込む」のボタン・版の印・例外の 1 行（名前と文。160 字まで）を出す。ボタンはページを読み込み直す。
  - 新しい画面（`v2/boot.tsx`）と従来の画面（`bootV1.tsx`）の両方が、いちばん外側に 1 つ置く（スマホ縦持ちの外枠 `PortraitShell` も包む）。
  - 見た目は部品の中に直接書いてある（CSS のファイルを持たない）。2 つの画面の CSS の束を分けたままにするためと、舞台ごと消えた後に出るため（`skinBundles.test.ts` が見張る）。
  - コンソールには `[rcg] 画面が落ちました（版 …）` と、落ちた部品の並びを出す。
  - 受け止めるのは、描いている途中の例外だけ。ボタンを押した時の処理や通信の中の例外、起動のプログラムを読み込めなかった時は、ここへ来ない。
