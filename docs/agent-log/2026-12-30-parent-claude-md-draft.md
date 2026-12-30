# 上のフォルダーの CLAUDE.md を目次版に替える案（2026-12-30、判断 16a）

対象: `C:\Users\Metaverse\projects\roguelike-cardgame\CLAUDE.md`（231 行の古い版）。
この作業では書き換えていない（作業ツリーの外なので、案と差分だけを用意した）。替えるのはミユかマスター。

## 何が困るか

`tmp\` の下の作業ツリーで AI を起動すると、上のフォルダーの `CLAUDE.md` と、その作業ツリーの `CLAUDE.md`（61 行の目次）の両方が読み込まれる。
上の方は 12-28 より前の中身のままで、今の決まりと食い違う所がある。AI は両方を「必ず守る指示」として読むので、古い方に引っぱられる。

食い違いの例（古い方の記述 → 今）:

| 古い方の記述 | 今 |
|---|---|
| 「レジェンダリーは今は 8 枚」 | 枚数は一覧表（`docs/current-card-pool-list.md`）が正本。目次には数を書かない |
| 「ランの保存は v10」 | v13（`docs/current-sharing.md` の控えの検査の記述） |
| 「E2E（44 本）は CI では試験運用中で、落ちても全体は失敗にならない」 | 必須の 8 件（`tools/e2e-core.txt`）は CI でも必須。残りが試験運用 |
| 画面の説明が金縁・星環（従来の画面）だけ | 何も付けずに開くと新しい画面（v2）。従来の画面は `?ui=v1` の時だけ |
| 「何人まで選べるか … 共有用のサーバーは 1 のまま」など、設定の細かい値 | 各仕様書が正本。目次には書かない |
| 動いているサーバーを止めない決まり・`.e2e-data` の決まりが無い | 目次の「必ず守る決まり」の 1 番 |

## 替える中身（原稿）

**原稿は、master の `CLAUDE.md`（61 行の目次版）と同じ物。** この作業ツリーの直下の `CLAUDE.md` がそれで、書き足しも削りもしない。
同じ文を 2 か所に手で持つと、また食い違うので、写しにする。古い版にあった細かい決まりと経緯は、12-28 に各仕様書の終わりの
「付録: CLAUDE.md にあった要点と経緯」へ移してある（目次の最後の段に書いてある）。

差分の全文: [2026-12-30-parent-claude-md.patch](2026-12-30-parent-claude-md.patch)（231 行を消して 61 行を入れる。`git diff --no-index` で作った物。パスは絶対パスなので、`git apply` には使わず、読むための物）。

## 替え方（どちらか）

1. **上のフォルダーの checkout を master まで進める**（勧め）。`CLAUDE.md` は git が追っているので、master まで進めば目次版になる。手で書き換えないので、その checkout が「変更あり」にならない。
   ```powershell
   cd C:\Users\Metaverse\projects\roguelike-cardgame
   git status --short          # 変更が無いことを確かめる
   git log --oneline -1        # 今のコミット
   git merge --ff-only master  # master と同じブランチ系列の時だけ進む。進めない時は 2 へ
   ```
2. **ファイルだけ写す**（checkout を動かしたくない時）。その checkout では `CLAUDE.md` が「変更あり」になる。
   ```powershell
   Copy-Item C:\Users\Metaverse\projects\roguelike-cardgame\tmp\cti\CLAUDE.md C:\Users\Metaverse\projects\roguelike-cardgame\CLAUDE.md
   ```

どちらの後も、`tmp\` の下で AI を起動すると、同じ 61 行が 2 回読み込まれる（中身が同じなので、食い違いは起きない）。
1 回にしたい時は、上のフォルダーの方を「この下の作業ツリーでは、その作業ツリーの `CLAUDE.md` に従う」の 1〜2 行だけにする手もある。
ただし、上のフォルダーそのもので作業する時に目次が読めなくなるので、勧めない。

## 確かめていない事

- 上のフォルダーの checkout が今どのブランチ・どのコミットかは見ていない（作業ツリーの外の git の操作は、していない）。
- 上のフォルダーに、`CLAUDE.md` 以外で古いままの文書があるかは見ていない。
