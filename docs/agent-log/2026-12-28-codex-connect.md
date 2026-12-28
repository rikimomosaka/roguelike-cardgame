# 第3バッチ接続 Core/Server 担当（チャッピー）2026-12-28

基点: master fac92813（第3バッチ画面側＋Core/Server統合済み）。作業ツリーはこのフォルダ（tmp/connect-codex-20261228）。
担当範囲: src/Core・src/Server・tests・docs（仕様書とこの報告書）。src/Client は触らない（Claude担当が並行中）。
push・サーバー再起動・4173更新・公開版更新はしない（リーダー担当）。敵アニメーションはやらない。
人格ファイル類は見ない。確認事項で止まらず、暫定推奨で進めて報告書に判断を書く。項目ごとにコミットする。
引き渡し: 最後に `git bundle create .artifacts/connect-codex.bundle fac92813..HEAD` を作り、報告書 docs/agent-log/2026-12-28-codex-connect-result.md にコミット一覧・テスト結果・暫定判断を書く。bundle作成が権限で失敗したら、その旨と代替（patch）を報告書に書く。

## 1. 合図（catalog/party）
GET /api/v1/catalog/party の応答に `summonCarryEnabled: true` と `feedbackEnabled: true` を追加する。既存項目は変えない。

## 2. 感想の受け口（3-6）
- POST /api/v1/feedback。本文 { text, build, screen, room }。認証は既存APIと同じ方式（X-Account-Id、パスワード付きIDは X-Account-Token）。
- 検証: text は前後空白を除いて1〜1000字。screen は map/battle/event/reward/merchant/rest/relic のいずれか。build は64字以内。違反は400（ProblemDetails、titleに理由）。
- 保存: データ保存ルート（DataStorage__RootDirectory 等、既存の保存先解決と同じ場所）の `feedback.jsonl` に1件1行のJSONで追記する。項目: at（ISO8601 UTC）, accountId, text, build, screen, room, runId（送り主の進行中ランが特定できればそのID、できなければnull。無理に作り込まない）。
- 同時書き込みで壊れないよう直列化する。フォルダが無ければ作る。
- 連投の歯止め: 同一アカウントで1時間に10件まで。超えたら429（ProblemDetails）。
- 応答: 200 { ok: true }。外部サービスへは送らない。管理APIではないのでShareモードでも有効（友達の感想も受け取る）。ただし既存の管理・デバッグAPIの404挙動は変えない。
- テスト: 正常保存（1行JSON）、検証エラー、連投制限、認証なし/不正の扱いが既存方式と一致すること。

## 3. 戦闘判断支援DTO（3-3残り）
BattleStateDto に任意項目 `outlook` を追加する。計算はCore側に置き（画面で計算させない）、ServerはDTOへ写すだけにする。
形（JSONはcamelCase）:
```
outlook: {
  allies: [{
    instanceId,            // 味方（主人公・召喚含む生存者）
    incomingTotal,         // このターン確定で受けるアタック合計（単体・全体。かばう/護衛の肩代わり解決後。ブロックで防ぐ前）
    incomingRandomTotal,   // ランダム対象で当たるかもしれない分の合計（確定分には含めない）
    hits: [n, ...],        // 確定分の1撃ごとの値（解決順）
    hpLossAfterBlock,      // 確定分を今のブロック・バリア等で防いだ後のHP減り見込み（エンジンのダメージ処理と同じ規則で、状態は変えずに試算）
    justGuardShortfall,    // あとブロックいくつで、どれかの確定1撃とちょうど同じになるか。既にどれかと一致（ブロック>0）なら0。確定1撃が無い、またはブロックが全ての1撃より大きい場合はnull
    hasUncertain           // ランダム対象・これから引くカード・ランダム効果など、確定でない要素があるか
  }],
  enemies: [{
    instanceId,
    killableByReserved,    // 予約済みアタック（残光など、ターンの終わりに当たる予約分）を解決したら倒れるか（敵のブロック込みで試算）
    attackTotal,           // 予告アタック合計（単体+ランダム+全体、補正後）。アタック予告が無ければnull
    attackBaseTotal        // 同じ予告の、萎縮・手薄・攻勢・位相の補正を入れる前の合計（人数補正は入れる）。予告が無ければnull
  }]
}
```
- 単体アタックの行き先はエンジンの実規則（最小枠・かばう・護衛等）で解決する。全体は全員分。ランダムは incomingRandomTotal と hasUncertain に寄せる。
- hpLossAfterBlock は1撃ごとにブロック消費・バリア・状態異常の実規則で試算する（単純な合計−ブロックにしない。ただし実規則の再利用が難しい部分は、どこまで近似したか報告書に明記する）。
- killableByReserved: 予約アタックの実データ（残光の計画等）から試算する。対象がランダム等で確定しない場合はfalseとし、理由を報告書に書く。
- 既存の intent / intentByMember は変えない。outlook は追加のみで、旧クライアントを壊さない。
- テスト: 単体対象解決、かばう肩代わり、全体、ランダム分離、hpLoss（ブロック消費・バリア）、justGuardShortfall（0・正・null）、attackBaseTotal との差（萎縮/手薄）、killableByReserved の真偽。

## 4. 仕様書
docs/current-ui-v2-spec.md・current-summon-card-spec.md・current-multiplayer-room-spec.md・current-sharing.md のうち、今回の接続で事実が変わる箇所だけ最小限更新する（持ち込みが使えること、感想の受け口、outlook DTO）。大きな書き換えはしない。

## 検証
- dotnet test 全件（Release、Logging__EventLog__LogLevel__Default=None）。Clientテストは不要（触らないため）。
- 報告書に: 変更点、暫定判断、近似した箇所、テスト件数、コミット一覧、マスター実画面確認項目（画面接続後に見る物）。
