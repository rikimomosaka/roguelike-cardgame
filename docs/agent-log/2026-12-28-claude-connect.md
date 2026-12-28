# 第3バッチ接続 画面担当（Claude）2026-12-28

基点: master fac92813（第3バッチ画面側＋Core/Server統合済み）。作業ツリーはこのフォルダ（tmp/connect-claude-20261228）。
担当範囲: src/Client のみ（＋この報告書）。Core・Server・敵/カードデータは触らない（チャッピー担当が並行中）。
push・サーバー再起動・4173更新・公開版更新はしない（リーダー担当）。敵アニメーションはやらない。
人格ファイル類は見ない。確認事項で止まらず、暫定推奨で進めて報告書に判断を書く。項目ごとにコミットする。
引き渡し: 最後に `git bundle create .artifacts/connect-claude.bundle fac92813..HEAD` を作り、報告書 docs/agent-log/2026-12-28-claude-connect-result.md にコミット一覧・テスト結果・暫定判断を書く。bundle作成が権限で失敗したら、その旨と代替（patch）を報告書に書く。

サーバー側の確定契約（チャッピー実装中。画面はこの契約に合わせる）:
- GET /api/v1/catalog/party に summonCarryEnabled:true / feedbackEnabled:true が付く。
- 持ち込み候補: GET /api/v1/bestiary の summonCollection と同順・同枚数の summonCarryOptions: [{cardId, canCarry, reason}]（可ならreasonはnull）。
- ソロ開始: POST /api/v1/runs/new 本文 {characterIds, summonCardId?, summonMemberId?}。省略時は札なし・行き先は先頭メンバー。
- ルーム: POST /api/v1/rooms/current/character 本文 {characterId, summonCardId?}。再選択で省略・nullなら解除（準備も解除）。応答 seats[].summonCardId。開始時に全員分再検査。
- 失敗: ProblemDetailsのtitle。400=ID不正・上限・宛先不正、409=未所持・消費済み・開始競合。409なら図鑑と席を再取得する。
- 持ち込み規則: レアまで・コスト2まで。持ち込んだ札はコレクションから減る。クリア・途中帰還で生存札は満タンで戻る。倒れた札と敗北時は失う。放棄でも失う。
- 感想: POST /api/v1/feedback 本文 {text, build, screen, room}、200 {ok:true}、検証400・連投429（ProblemDetails）。
- 戦闘outlook: BattleStateDto.outlook { allies:[{instanceId,incomingTotal,incomingRandomTotal,hits,hpLossAfterBlock,justGuardShortfall,hasUncertain}], enemies:[{instanceId,killableByReserved,attackTotal,attackBaseTotal}] }（詳細は下記3）。

## 1. 持ち込み接続（3-4）
- api/summonCarry.ts を上記契約に合わせる（接続点はこのファイル中心。呼び出し側の変更は最小限）。
  - 候補は bestiary の summonCarryOptions から作る（canCarry→allowed、reasonそのまま）。同じ札が複数あれば枚数が分かる表示にする。
  - ソロ開始は summonCardId を送る。ルームは character 選択APIに summonCardId を同送する形に合わせる（現在のキャラ選択を壊さない。準備解除の挙動を画面文言と一致させる）。
  - carriedOf は seats[].summonCardId を読む。
  - 409時は候補（と席）を再取得して、titleの文を出す。400もtitleを出す。
  - 枠の近くに規則を短く書く: 「持ち込むとコレクションから減ります。クリア・帰還で戻り、敗北・放棄では失います」程度（文言は調整可）。
- 合図が無い時の出し分け（preview/hidden）は現行維持。

## 2. 感想接続（3-6）
- api/feedback.ts の未接続コメントを実契約に更新し、送受信が契約通りか確認する（本文・応答・エラー文表示・連投429の文表示）。画面側の不足があれば直す。

## 3. 戦闘判断支援の表示（3-3残り）
state.outlook がある時はそれを使い、無い時は現行の予告合計にフォールバックする。画面でゲーム計算はしない。
- 操作中主人公の札: ⚔確定合計（incomingTotal）。incomingRandomTotal>0 なら「+?N」等でランダム分を分けて出す。hasUncertain なら確定でない旨を説明ポップに書く。
- hpLossAfterBlock>0 なら「HP−N」を札か近くに出す。0なら出さない（または防げる旨）。
- justGuardShortfall: 0なら「ジャストガード可能」、正なら「あとNでジャストガード」を説明ポップ（余裕があれば札にも小さく）。
- 敵: killableByReserved の敵に「倒せる」印（予約アタックで倒せる旨が分かる小さな印）。attackTotal と attackBaseTotal が違う敵は予告の近くに ▲（増）/▼（減）を出す。
- 説明ポップの文を実態に合わせて更新する（かばう解決済み・ランダム分離・含まない物）。
- types.ts に outlook 型を追加。outlook.ts の純粋関数とテストを更新。

## 検証
- npx tsc -b、npx eslint .、npx vitest run 全件、npm run build。E2E必須8はリーダー統合時に流すので、ここでは関連E2Eがあれば任意。
- 実画面確認は自分のポートで（5114/5173/4173は止めない・更新しない）。サーバー未接続の項目はモック応答で確認し、その旨を報告書に書く。
- 報告書に: 変更点、暫定判断、テスト件数、コミット一覧、マスター実画面確認項目。

## 進め方（時間の使い方）
- 長い計測・シミュレーション・E2E・CIは裏で流し、完了を待たずに次の作業を並行で進めること。待ち時間に手が止まる進め方はしないこと。
- シミュレーション等の重い計測は、原則として段階の終わりに1回だけ行うこと。途中で繰り返し測らないこと（測り直しが必要な理由がある場合は、報告に理由を書くこと）。
- テストは変更に関係する範囲を絞って流し、全テストは段階の終わりに1回流すこと。
- 頼まれていない確認・仕組み・比較は実装せず、最終報告で提案すること。ただし、作業中に見つけた不具合はその場で直してよい（直した内容と理由は報告に書くこと）。
- 上限値や重みなどのチューニング比較は、指示に含まれる場合だけ行うこと。含まれていない場合は「比べると何が分かるか」を報告で提案するにとどめること。
