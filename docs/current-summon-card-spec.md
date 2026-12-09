# サモンカード（現行仕様）

2026-12-09 実装。倒した敵を、味方として呼べるカードにして持ち歩く仕組み。
数値（落ちる確率・レアリティ・コスト・追加効果）はどれも仮で、`src/Core/Data/Summons/summon-config.json` を書き換えれば変わる。

## 1. どんなカードか

- 敵を倒すと、その敵を呼ぶ「サモンカード」が落ちることがある。使うと、その敵が味方（召喚ユニット）として戦う。
- 呼んだユニットは、元の敵と同じ HP・攻撃力・守備力・行動デッキ・登場時行動を持つ。絵は左右を反転して出す。
  パーティの人数による敵の HP の補正は掛けない（元のデータの値のまま）。
- カードの種類はサモン（`CardType.Unit`）、所属はユニバーサル、ランの間、デッキから削除・変化されない（強化もできない）。これはサモンカードの決まりで、キーワード「固着」は持たせない（カードの面に出さない。2026-12-10〜。判定は `CardKeywords.IsPermanent`）。
- カードの文: 1 行目が「「ウィスプ(50/50)」を召喚する。」（今の HP / 最大 HP）、その下に追加効果（例「自身の召喚ユニットに攻勢1を付与。」）。
- カードの絵は、レアリティごとの背景 + 呼ぶ相手のドット絵。

## 2. カードの ID に中身を持つ

サモンカードは 1 枚ごとに中身が違うので、データのファイルを持たず、中身をカードの ID に書く。

```
summon.<誰>.r<レアリティ>.c<コスト>.h<残りHP または f>[.<追加効果+追加効果>]
例: summon.jaw_worm.r2.c1.hf.own_strength_1     （満タン）
    summon.jaw_worm.r2.c1.h7.own_strength_1     （残り HP 7）
```

- `<誰>` は召喚キャラの ID（`Data/Units`）を先に探し、無ければ敵の ID。レアリティは 1 = コモン 〜 4 = レジェンダリー。
- Core: `SummonCardId`（読み書き）・`SummonCards`（カードの定義を作る・HP の読み書き）。
  `DataCatalog.Cards` はサモンカードの ID を引かれた時にその場で定義を作る（一覧には並ばない）。`DataCatalog.TryGetUnit` は敵の ID でも、敵から作ったユニットを返す。
- 画面: カードの一覧（`/catalog/cards`）には載らない。`/catalog/summon-cards` の材料（呼べる相手・文のひな形・追加効果の文）と ID から、
  画面側で 1 枚にする（`src/Client/src/api/summonCards.ts`）。

## 3. 入手

- 戦闘に勝った時、倒した敵 1 体ごとに抽選する。当たった中からランダムに 1 枚だけ落ちる（1 回の戦闘で最大 1 枚）。
- 報酬の画面に、ゴールド・ポーション・カードとは別の行で出る。受け取らずに閉じてもよい。
- 複数人（パーティ・ルーム）では、1 人ずつ別々に抽選する。
- 落ちる確率（強さの段階ごと）: 雑魚 20%・強めの雑魚 10%・強敵 5%・ボス 2.5%。敵ごとに `summonDropPercent` で上書きできる。
- 落ちる時に決める物:
  - レアリティ: コモン 60・レア 28・エピック 10・レジェンダリー 2（重み）。
  - コスト: 雑魚 1・強めの雑魚 2・強敵 3・ボス 3 が基本。レアリティごとの確率（5%・20%・40%・60%）で 1 下がる（下限 0）。
  - 追加効果の数: コモン 0・レア 0〜1・エピック 1〜2・レジェンダリー 2〜3。候補は 36 種で、拾った人のクラスで変わる（クラス専用の候補がある）。
- デッキの枚数に上限は無い。商人・イベントからの入手は未実装。
- Core: `SummonDropRoller`、`PartyNodeFlow.WithSummonDrop`、`RewardState.SummonCardId`・`SummonCardClaimed`、`RewardApplier.ClaimSummonCard`。
  API は `POST runs/current/reward/claim-summon-card`。

## 4. 戦闘での決まり

- 召喚の枠は 1 人につき 1 つ（1 人のランでも、複数人でも）。
- 自分の召喚ユニットが既にいる時に使うと、召喚は起きず、追加効果だけが起きる。
- 追加効果の「自身の召喚ユニットに…」（`ownSummon.buff`・`ownSummon.block`・`ownSummon.heal`）は、使った本人の召喚ユニットに掛かる。いなければ何も起きない。
- 使ったカードは、その戦闘ではもう使えない（山札・捨札に戻らない。ユニットが倒れても戻らない）。
- 呼んだユニットは、出た時に登場時行動（元の敵の `openingActions`）を使う。
- 場に出た瞬間は召喚の演出が付く（足元の魔法陣・光の柱・白い光から姿が現れる。2026-12-10〜）。戦闘の途中で場に出た人なら誰にでも付く（敵の増援も）。
  最初から場にいる人には付かない。画面は `battleScreen/useSummonEntrances.ts` と `.summon-fx`。
- HP はカードが持つ:
  - 戦闘が終わった時に生きていれば、その時の HP をカードに書く（戦闘中の回復も数える）。
  - 倒れたら、そのカードはデッキから消える。
  - 休憩では、デッキのサモンカードが全部、最大 HP の 30% 回復する（切り上げ）。
- Core: `EffectApplier`（召喚・枠・`ownSummon`）、`SummonCleanup`（倒れたカードの記録）、`SummonDeckWriteBack`（戦闘の後にデッキへ書き戻す）、`RestActions`。

## 5. 帰還とコレクション

- 層のボスを倒した後の報酬の画面で、「次の層へ」のほかに「帰還する」を選べる（確かめてから帰る）。
  帰るとランはそこで終わり、結果は「途中帰還」（`RunProgress.Returned`）。最後の層のボスを倒した時はクリアになるので、この選択は出ない。
- クリアした時と途中帰還した時だけ、デッキにあるサモンカードをアカウントのコレクションへ持ち帰る。
  同じ物も 1 枚ずつ残し、HP は満タンに戻す。敗北した時・あきらめた時は持ち帰れない。
- ルームのランでは、帰るかを決められるのはホストだけ。それぞれが自分のキャラのデッキの分を持ち帰る。
  1 人で複数キャラを動かすランは、全員の分がそのアカウントに入る。
- コレクションは図鑑（ARCHIVES）の「コレクション」タブで見られる（手に入れた順）。結果の画面には、持ち帰った枚数が出る。
- 次のランへ持ち込む仕組みは、まだ無い。
- 保存: 図鑑の保存（`bestiary/{アカウント}.json`）の `summonCollection`。ランの履歴には `broughtBackSummonCardIds` が付く。
  Core: `SummonCards.BroughtBack`・`RunHistoryBuilder`・`BestiaryUpdater`。API は `POST runs/current/return-home`（ボスの報酬の画面でだけ通る）。

## 6. 確認の仕方

- テストプレイ（開発サーバーの `test` アカウント）の初期デッキに、サモンカードが 3 枚入っている（`src/Server/appsettings.Development.json` の `Playtest:Deck`）。
- E2E: `npx playwright test summon-card`（E2E 用のサーバーは開発用の設定を読まないので、デッキは `playwright.config.ts` の `Playtest__Deck__N` で渡している）。
- テスト: `tests/Core.Tests/Summons/`、`tests/Server.Tests/Controllers/SummonCardApiTests.cs`・`SummonReturnHomeApiTests.cs`、`src/Client/src/api/summonCards.test.ts`。

## 7. 今の決め方で、後から変えられる所

- 前からあるサモンのカード（`starter_summon_3`。データで書いた固定のカード）はそのまま残してある。どのプールにも出ない。
  こちらは倒れてもデッキから消えない（消えるのは、ID に中身を持つサモンカードだけ）。
- 呼んだ敵が使うカード（行動の再生・登場時行動）の絵は、敵が使う時と同じく、その敵のドット絵で出す（`battleScreen/dtoAdapter.ts` の `cardArtOwnerOf`）。
- 呼んだユニットの登場時行動で手札・山札に触る効果は、持ち主（主人公）の山に対して働く。
- 召喚ユニットは後ろ（奥）の列に出る: 持ち主と、その後ろの人の間で、主人公より少し上。絵は主人公の後ろに描き、HP・名前・状態は足元（主人公の HP バーより上の帯）に出す
  （[current-party-run-foundation-spec.md](current-party-run-foundation-spec.md)）。大きい敵を呼ぶと、体の一部は主人公に隠れる。
