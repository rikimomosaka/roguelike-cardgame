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
