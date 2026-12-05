# イベント 現行仕様

> 更新日: 2026-11-29
> 定義は `src/Core/Data/Events/<id>.json`（正）。数値は仮で、あとから調整する前提。
> 管理画面（ゲームデータ管理 → 各層イベント）から、下の効果・条件をすべて日本語の選択肢で編集できる。
> 背景は `art/source/backgrounds/events/<id>.png`（480×320）。`backgroundId` を書くと別のイベントの背景を流用する（省略時はイベント ID）。
> 背景の光の演出は `src/Client/src/components/ambient/ambientScenes.ts` の `event_<背景ID>`。確認は `?dev=scenes`。

## 仕組み

- 出現: 幕（`tiers`）が合い、イベント全体の条件（`condition`）を満たすものから、出やすさ（`rarity`）の重みで選ぶ。common 3・uncommon 2・rare 1。
- 選択肢: `label`（文）・`condition`（選べる条件、任意）・`effects`（効果の列）・`resultMessage`（結果の文、任意）。
  - `hideWhenUnmet: true` の選択肢は、条件を満たさない時は出さない（既定は「押せない状態で出す」）。
  - 条件の説明は日本語で選択肢の後ろに自動で付く（例: 「（90ゴールド以上）」）。怪しい商人だけは付けない。
- 効果は上から順に適用する。プレイヤーが選ぶ効果（カードを選ぶ・レリックを選ぶ）に当たると、選び終わるまで残りの効果は止まり、
  イベント画面は閉じられず、マップも進めない。選び終わると残りを続けて適用する。
- カード報酬（`grantCardReward`）とプレイヤーが選ぶ効果を同じ選択肢に入れた時は、イベント側の選択を先に済ませてからカード報酬を出す。

## 効果

| type | 内容 | 項目 |
|---|---|---|
| gainGold / payGold | ゴールドの増減 | amount |
| payGoldPercent | 所持ゴールドの割合を失う（端数切り上げ） | percent |
| heal / healPercent / fullHeal | HP 回復（固定・最大HPの割合・全回復） | amount / percent |
| takeDamage / takeDamagePercent | HP が減る（固定・最大HPの割合）。0 になるとゲームオーバー | amount / percent |
| gainMaxHp / loseMaxHp | 最大HP の増減 | amount |
| modifyStat | ラン中ずっと続く能力値の増減。戦闘開始時にキャラクターの初期値へ足す | stat（attack 攻撃力／defense 守備力／energy 毎ターンのエナジー／draw 毎ターンのドロー）、amount（負で減る） |
| gainRelic | レリック入手 | mode（random／choose＝count 個から選ぶ／specific＝relicId）、rarity（1 コモン／2 レア／3 エピック、任意）、relicIds（候補を限定、任意。空なら通常の入手候補）。未所持のものだけ |
| loseRelic | レリックを失う | mode（random／choose＝所持品から選ぶ／specific＝relicId／all） |
| gainRelicRandom | 旧形式（ランダム・レア度指定）。新しい定義は gainRelic を使う | rarity |
| grantCardReward | カード報酬（3 枚から 1 枚） | pool（universal 共通／class 自クラス／any 両方）、rarity・cardType・keyword（任意。指定すると条件に合うカードだけ） |
| gainCard | 指定のカードを得る | cardId、count、upgraded |
| removeCard / upgradeCard / duplicateCard / transformCard | デッキのカードを削除／強化／複製／変化 | mode（choose＝プレイヤーが選ぶ／random／all）、count、filter（任意） |
| engraveCard | デッキのカードに刻印する（2026-11-30〜）。刻印はデッキに残り、毎バトル最初から付いている（使えばそのバトルの間だけ消える） | mode・count・filter（上と同じ）、keyword（例 `bipolar`）か effect（カード効果。例 `{"action":"draw","scope":"self","amount":1}`）のどちらか。effect があれば keyword は無視。双究は元から持つ・刻印済みのカードには刻めない（対象外） |
| gainPotion | ポーション入手（空き枠の分だけ） | mode（random／specific＝potionId）、count |
| losePotion | ポーションを失う | mode（random＝1 つ／all） |
| upgradePotion | ポーションを強化形態（ID・名前の末尾に「+」）にする。まだ強化していないものだけが対象（2026-12-05〜。錬金術師の工房「薬を煮詰めてもらう」で使用） | mode（random＝count 個／all）、count（既定 1） |
| modifyPotionSlots | ポーション枠の増減（減らす時は空き枠から） | amount |
| nextBattle | 次の戦闘への持ち越し | battles（何回分）、attack・defense・energy・draw（その戦闘の間）、selfStatuses／enemyStatuses（状態 ID: 量。戦闘開始時に付ける）、enemyHpPercent |
| chance | 重み付きの確率分岐 | outcomes（weight・effects・resultMessage）。選ばれた結果の文で結果文を差し替える |
| continue | 多段イベント。効果を全て適用した後、本文と選択肢を差し替える | message、choices（入れ子の選択肢） |
| startBattle | 戦闘を始める（イベントは終わる。他の効果を全て適用した後）。勝てば通常の戦闘報酬 | encounterId |
| revealMap | この層の「？」マスの中身を見えるようにする（アクトが変わると戻る） | — |
| setUnknownRooms | この層のまだ入っていない「？」マスの中身を全てこの種類にする | kind（Enemy／Elite／Merchant／Rest／Treasure／Event） |

- 変化（transformCard）の行き先は、そのキャラクターが報酬で得られるカード（自クラス・共通、元と違うもの）からランダム。
- デッキの変化・強化・削除・複製は、画面中央に元のカードを出して種類ごとの演出で見せる（`CardChangeReveal`、2026-12-05〜。クリックで先に閉じられる）。変化＝紫の光の中で変化先に替わる／強化＝金の光が走って強化後に替わる／削除＝焦げて灰になって崩れ消える／複製＝写しが横へ滑り出て 2 枚になる。イベントで選んだ操作は選んだカード、選択肢だけで起きた変更は前後のデッキを比べて見せる（増えた分はカードを得たのと区別できないので出さない）。休憩所の強化・商人の削除でも同じ演出。刻印は戦闘と同じ演出が別にある。
- 強化は未強化かつ強化できるカードだけが対象。対象が 0 枚の効果は何もしない（選ぶ画面も出さない）。対象が count 枚未満なら、あるだけ選ぶ。

### カードの絞り込み（filter）

`cardType`（Attack など）・`keyword`・`basic`（基本カードか）・`cardId`・`rarity`・`upgraded`（強化済みか）。書いた項目すべてに合うカードだけが対象。

## 条件

| type | 内容 | 項目 |
|---|---|---|
| minGold / minHp / minMaxHp | ゴールド・HP・最大HP が以上（ダメージで倒れないよう、ダメージ量 +1 を条件にする） | amount |
| hpPercentAtLeast / hpPercentAtMost | HP が最大の何 % 以上／以下 | percent |
| hasRelic / lacksRelic | レリックを持っている／持っていない | relicId |
| minRelicCount | レリックの数が以上 | amount |
| deckCount | デッキに filter に合うカードが min 枚以上（max 指定時は max 枚以下） | min、max、filter |
| minDeckSize | デッキの枚数が以上 | amount |
| character / characterClass | キャラクター（いずれか）／クラス | characterIds／characterClass |
| act | 今の層が min〜max | min、max |
| hasPotion / hasEmptyPotionSlot | ポーションを持っている（potionId 指定可）／空き枠がある | potionId |
| all / any / not | 全て満たす／どれかを満たす／満たさない | conditions／condition |

## 画面

- 選んだ後の文はサーバーが返す（確率分岐の結果を含む）。多段イベントでは本文と選択肢が差し替わる。
- カードを選ぶ効果: 休憩所の強化と同じカードの並べ方で、count 枚選んで決定する。
- レリックを選ぶ効果: 幕開けのレリック選択と同じ画面（閉じられない）。
- 「？」マスの中身が見えている時は、マップの「？」マスに中身のアイコンを出す。
- ラン中の能力値補正（攻撃力など）は戦闘中の能力値にそのまま入る。次の戦闘への持ち越しは、スナップショットの `pendingBattleEffects` に日本語の説明で入る。

## 呪いカード

呪いは全部で 8 枚（2026-12-05 に 5 枚足した。絵も 8 枚とも付けた）。どれも報酬・商人には出ず、強化もできない。

| ID | 名前 | コスト | 内容 | 今の入手先 |
|---|---|---|---|---|
| `curse_brand` | 烙印 | なし（使用できない） | 固着（ランの間デッキから削除・変化されない） | 溶岩の祭壇 |
| `curse_regret` | 後悔 | なし（使用できない） | 手札を 1 枚ふさぐだけ | 呪われた鏡 |
| `curse_burden` | 重荷 | 2 | 効果なし。喪失（使うとそのバトルから消える） | なし |
| `curse_ache` | 鈍痛 | 1 | 自身に 3 ダメージ。喪失 | なし |
| `curse_vertigo` | 眩暈 | 0 | 自身に脱力 2。喪失 | なし |
| `curse_dread` | 恐怖 | 0 | 自身に脆弱 2。喪失 | なし |
| `curse_oblivion` | 忘却 | 1 | 手札をランダムに 1 枚捨てる。喪失 | なし |
| `curse_avarice` | 強欲 | 0 | 自身に浪費 1（次に使うカードのコスト +1）。喪失 | なし |

- 新しい 5 枚は「使えば消せるが、使うと損をする」呪い（今ある効果・状態だけで作ったたたき台。数値は未調整）。
  イベントの `gainCard` で `cardId` を指定すれば渡せる（まだどのイベントにも入れていない）。
- 絵は `node tools/art-pipeline/gen-curse-art.mjs`（PixelLab、1 枚 4 案）。人物は描かず、暗い紫と黒で不吉な物を中央に置く。
- 呪いは `removeCard` の filter `cardType: "Curse"` で消せる（呪われた鏡）。

## 一覧

| ID | 名前 | 幕 | 出やすさ | 背景 | 選択肢 |
|---|---|---|---|---|---|
| abandoned_mine | 廃坑 | 2 | uncommon | （自分） | 奥まで掘り進む（HP -12、ランダムなレリック） ／ トロッコの残り物を漁る（ゴールド +40） ／ 坑夫の地図を拾う（この層の「？」マスの中身が分かる） ／ 立ち去る |
| alchemist_workshop | 錬金術師の工房 | 1・2・3 | common | old_library | 薬を買う（35 ゴールド、ランダムなポーション） ／ 鞄を改造してもらう（70 ゴールド、ポーション枠 +1） ／ 手持ちの薬を売る（ポーションを全て失い、ゴールド +60） ／ 立ち去る |
| bandit_ambush | 盗賊の待ち伏せ | 1 | common | lost_caravan | 戦う（戦闘、勝てば戦闘報酬） ／ ゴールドを渡す（所持ゴールドの半分を失う） ／ 走って逃げる（HP -7） |
| blessing_fountain | 祝福の泉 | 1・2・3 | common | （自分） | 水を飲む（HP +15） ／ コインを投げ入れる（最大HP +5） ／ 泉に身を沈める（HP全回復、最大HP -3） ／ 立ち去る |
| caged_prisoner | 囚われの檻 | 3 | common | （自分） | 鍵を壊して助け出す（HP -10、カードを得る） ／ 食料を分け与える（HP +8、ゴールド +30） ／ 立ち去る |
| catacombs | 地下墓地 | 2・3 | uncommon | （自分） | 棺を開ける（最大HP -4、ランダムなレリック） ／ 死者に祈る（HP +10） ／ 朽ちた剣を手に取る（最大HPの15%のダメージ、攻撃力 +1） ／ 立ち去る |
| crossroads_signpost | 分かれ道の道標 | 1・2・3 | uncommon | lost_caravan | 道標に手を当てる ／ 道標を無視して進む |
| cursed_mirror | 呪われた鏡 | 2・3 | uncommon | catacombs | 鏡を覗き込む（カード1枚を複製、呪い「後悔」を得る） ／ 鏡を割る（HP -6、デッキの呪いを全て削除） ／ 目を逸らして立ち去る |
| fairy_ring | 妖精の輪 | 1 | uncommon | （自分） | 輪の中に踏み入る（HP -8、ランダムなレリック） ／ 光る茸を摘む（ゴールド +35） ／ 妖精と踊る（カード1枚を変化） ／ 立ち去る |
| forest_shrine | 森の祠 | 1 | common | （自分） | 祈りを捧げる（HP +10） ／ ゴールドを供える（25 ゴールド支払い、最大HP +4） ／ 祠で迷いを祓う（カード1枚を削除） ／ 立ち去る |
| forgotten_forge | 忘れられた鍛冶場 | 1・2 | common | （自分） | 炉に技を捧げる（最大HP -4、カード報酬） ／ 残された道具を売る（80ゴールド獲得） ／ 炉で技を鍛え直す（カード1枚を強化） ／ 炉を消して立ち去る |
| fortune_teller | 占い師の天幕 | 1・2・3 | rare | （自分） | 運命を占ってもらう（50 ゴールド支払い、ランダムなレリック） ／ 手相を見てもらう（最大HP +3） ／ 運命を選ばせてもらう（90 ゴールド支払い、3つのレリックから1つ選ぶ） ／ 立ち去る |
| gamblers_table | 賭博師の卓 | 1・2・3 | uncommon | shady_merchant | 50ゴールド賭ける（半々で 120 ゴールド） ／ 持ち物を賭ける（ランダムなレリックを失う、半々でレリック2つ） ／ 立ち去る |
| lava_altar | 溶岩の祭壇 | 3 | uncommon | （自分） | 血を捧げる（最大HP -6、ランダムなレリック） ／ 祭壇の黄金を剥ぎ取る（HP -15、ゴールド +110） ／ 炎の誓いを立てる（最大HP -12、毎ターンのエナジー +1） ／ 立ち去る |
| lost_caravan | 迷子の隊商 | 1・2 | uncommon | （自分） | 車輪を直して謝礼を探す（45ゴールド獲得） ／ 散らばった荷を調べる（6ダメージ、カード報酬） ／ 封印箱の代金を置く（75ゴールド支払う） ／ 持ち主を待たず立ち去る |
| moonlit_garden | 月夜の庭園 | 1・2・3 | common | （自分） | 銀の果実を食べる（HP +20） ／ 黄金の根を引き抜く（8ダメージ、最大HP +6） ／ 月光の下で眠る（次の戦闘で敏捷 +2） ／ 花を踏まないよう立ち去る |
| old_library | 古びた図書館 | 1・2・3 | uncommon | （自分） | 読みふける（カード報酬） ／ ページを破って持ち去る（最大HP -5, 50 ゴールド） ／ 奥義書を書き写す（HP -6、カード1枚を複製） ／ 何もせず立ち去る |
| sealed_vault | 封印された宝物庫 | 2・3 | rare | （自分） | 鎖を引きちぎる（15ダメージ、レアレリック獲得） ／ 古い解除装置を買う（120ゴールド支払う） ／ 封印に触れず立ち去る |
| shady_merchant | 怪しい商人 | 2・3 | uncommon | （自分） | 購入する(50ゴールド支払う) ／ 一番いいのを頼む(200ゴールド支払う) ／ 持ち物を下取りに出す（レリックを1つ手放し、ゴールド +110） ／ 立ち去る |
| training_ground | 古の修練場 | 1・2 | common | woodcutter_hut | 木人を打ち続ける（HP -8、攻撃力 +1） ／ 受けの型を繰り返す（HP -8、守備力 +1） ／ 型を見直す（基本カード1枚を強化） ／ 立ち去る |
| travelers_camp | 旅人の野営地 | 1・2・3 | common | （自分） | 焚き火で休む（HP +12） ／ 旅の話を交わす（カードを得る） ／ 持ち物を売る（ゴールド +30） ／ 旅人と薬を分け合う（ランダムなポーション） |
| underground_lake | 地底湖 | 2 | common | （自分） | 冷たい水で体を清める（HP +14） ／ 湖の底を探る（HP -10、ゴールド +70） ／ 湖に飛び込んで光るものを探す（運試し） ／ 立ち去る |
| woodcutter_hut | 木こりの小屋 | 1・2 | common | （自分） | 休ませてもらう（HP +18） ／ 薪割りを手伝う（HP -5、ゴールド +45） ／ 斧の扱いを教わる（アタックカードの報酬） |

2026-11-28 に 10 件追加。2026-11-29 に効果を拡張し、既存イベントに選択肢を足し、6 件追加（賭博師の卓・古の修練場・分かれ道の道標・
錬金術師の工房・盗賊の待ち伏せ・呪われた鏡。背景は既存のものを流用）。

## 幕ごとの数

| 幕 | イベント数 |
|---|---|
| 1 | 15 |
| 2 | 18 |
| 3 | 14 |
