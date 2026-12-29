# 宝箱リメイク・敵分類と遭遇の変更記録（2026-12-29）

[指示書](2026-12-29-codex-chest-enemy-tier.md)の順に進める。基点 `32bfb67e`、作業ブランチ `chest-tier-codex-20261229`。本線への統合、push、サーバー操作、公開・スマホ版の更新、敵アニメーションは対象外。E2E・CI は回さず、実画面は統合後にマスターが確認する。

## 暫定判断

- 開始時の未追跡ファイルはこの依頼の指示書だけ。報告の参照先を残しクリーンに引き渡すため、原文のまま同梱した。このツリーにローカル上書きはない。

## 作業記録

### 1-A 基本形

樽形のふたの曲面、暗い小口、木目、鋲付きの帯、面取りした台座と左右の脚、鍵穴を抜いた盾形の錠を描き直した。104×96、足元 (52,88)、口の位置、拍・音・当たり判定は維持。ここでは Chest / RewardLayer は変更なし。Vitest luck・Chest・RewardLayer 3ファイル43件成功。

作業環境の記録。共有 Git の index.lock にアクセスできず、権限申請も approval request failed。ツリー内の `.artifacts/history` で同じ基点・ブランチ名に項目別コミットを保存。Vite が Windows のネットワークドライブ調査で spawn EPERM となるため、無視対象の手元の Vite だけを通常の fs.realpathSync に固定し、Vitest は threads で実行。

### 1-B 地形別の箱と床

`presentation/actScenery.ts` の mapConcept で 1層の森の祠（編み目・朱紐のつづら／拝殿の縁側）、従来（苔と鉄帯／石畳）、2層（群晶／水晶洞）、3層（角と熾火の亀裂／溶岩城）を決定。未登録は基本形と旧宝物室。暫定判断として firstAct 自体がない旧ランは従来の森とした。新規4枚は `src/Client/public/assets/v2/places/treasure_{shrine,forest,cave,hell}.png`。各画の床、消失点、光源と粒子を設定。RewardLayer は意匠を渡し、Chest は描画とその依存配列に渡すだけ。scenePlace と fieldsAhead が同じ登録を参照し、イベントは決定済みの絵を先読みする。地図確認は従来の mapPlace と同じ地形判定。1-Aの3ファイル＋world・runLogic 計101件成功。

### 1-C イベントの全到達表

37定義の tiers と firstActPool から84通り（10・21・30・23）を列挙。専用はその地形だけに出る既存絵、基準は複数地形に出るもののうち元の絵が合う側、新は他の地形に合わせた描き下ろし、－は対象外。星紡ぎは露天の塔なので両層で新作。新規48枚は `src/Client/public/assets/v2/events/<ID>_<shrine|cave|hell>.png`。屋内でも窓や開口部から地形を見せた。選択肢は主役の反対側。旧データで別の絵を指す7件も両画面で専用絵優先。プール・効果は変更なし。world・runLogic・EventLayer・EventScreen の77件成功。背景52点は組み込み imagegen、全プロンプトは `.artifacts/prompts.txt`、原画は `.artifacts/<ファイル名>.png`。v2-places と同じ fitCover → quantize → checkSpec → パレットPNG（480×320、不透明、96色以下）。原画と中間物はコミット外。

|イベント|森の祠|従来|第2層|第3層|
|---|---|---|---|---|
|廃坑（abandoned_mine）|－|－|専用|－|
|錬金術師の工房（alchemist_workshop）|－|基準|新|新|
|盗賊の待ち伏せ（bandit_ambush）|専用|－|－|－|
|祝福の泉（blessing_fountain）|－|基準|新|新|
|囚われの檻（caged_prisoner）|－|－|－|専用|
|地下墓地（catacombs）|－|－|基準|新|
|分かれ道の道標（crossroads_signpost）|新|基準|新|新|
|呪われた鏡（cursed_mirror）|－|－|基準|新|
|朝露の果樹園（dew_orchard）|新|基準|新|－|
|火の河の渡し場（ember_ferry）|－|－|新|基準|
|妖精の輪（fairy_ring）|－|専用|－|－|
|行き倒れの荷運び（fallen_porter）|新|基準|新|－|
|禁じられた書架（forbidden_archive）|－|－|基準|新|
|森の祠（forest_shrine）|専用|－|－|－|
|忘れられた鍛冶場（forgotten_forge）|－|基準|新|－|
|占い師の天幕（fortune_teller）|－|基準|新|新|
|賭博師の卓（gamblers_table）|－|基準|新|新|
|瑠璃の窯（glass_kiln）|－|基準|新|新|
|一戦の英雄譚（heroic_chronicle）|－|基準|新|新|
|溶岩の祭壇（lava_altar）|－|－|－|専用|
|迷子の隊商（lost_caravan）|－|基準|新|－|
|月夜の庭園（moonlit_garden）|－|基準|新|新|
|悪夢の寝台（nightmare_bed）|－|基準|新|新|
|古びた図書館（old_library）|－|基準|新|新|
|封印された宝物庫（sealed_vault）|－|－|基準|新|
|怪しい商人（shady_merchant）|－|－|基準|新|
|月映えの鈴（shrine_bell）|専用|－|－|－|
|星紡ぎの機織り台（star_loom）|－|－|新|新|
|茨の聖杯（thorn_chalice）|－|－|基準|新|
|潮の階段（tide_stairs）|－|基準|新|新|
|古の修練場（training_ground）|新|基準|新|－|
|旅人の野営地（travelers_camp）|新|基準|新|新|
|地底湖（underground_lake）|－|－|専用|－|
|兎の絵馬掛け（votive_plaques）|専用|－|－|－|
|囁く宝箱（whispering_chest）|－|基準|新|新|
|風車の丘（windmill_hill）|－|基準|新|－|
|木こりの小屋（woodcutter_hut）|新|基準|新|－|

### 1-D 検証と見本

`.artifacts/chest-event-sheet.png`（1920×2740、コミット外）。01〜04 閉、05〜08 開、09〜12 床、13〜60 新規イベント。4地形と未知、開閉時の全組で発光を除いた不透明領域の差が100画素超、全段階の光、出現可能な組ごとのファイル・重複・余剰、既存演出を検査。Vitest 6ファイル105件成功。

### 2-A 敵キャラの分類

59体中の通常40体（旧2区分）を Normal に統合。強敵11・ボス8。戦技と奥義は通常で最大1つ、既存の6体は戦技あり。効果・数値は不変。旧値は敵ローダーと編集欄で通常扱い。図鑑両版の棚・順序・絞り込み・表示、API、サモンの表示、管理画面の新規候補・プレビューを修正。型の混同を防ぐため、編成と報酬にはここで EncounterPool / EncounterGroup を導入。旧キュー・抽選規則と旧設定値の更新は後続項目。敵と編成の型が同一という旧テストは、層と通常／強敵／ボスの意味の一致を検証するよう変更した。Core 55・Server 21、Client 図鑑・演出・編集9ファイル178件成功。
