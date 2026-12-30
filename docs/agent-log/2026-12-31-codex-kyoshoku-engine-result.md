# 虚飾の廃都・エンジン実装結果（2026-12-31）

対象は `kyoshoku-engine-codex-20261231`、起点は `bd3a2f98fd7fa7a8c9a2802d0fe38c6c9d955125`。指示書と設計4文書は同じディレクトリに同梱した。

- 第2層の別パターンに通常15・強敵4・ボス3の計22体を追加。専用の行動札33種、遭遇17編成、全員のサモン化、静止画と広告原本を含む。現行値は [敵一覧と共通規則](../current-kyoshoku-spec.md)。
- 単独のダイナモ戦はセレス1/6勝、ユノ2/6勝。4人は5/6勝。長期戦の雷雨を調整候補とする。サーチライトの4人ボス戦では敵への標的の加算が大きい。大幅な難易度調整は行っていない。
- master統合、push、公開・Shareビルド、4173更新、他の作業ツリーのファイル操作、アニメーション作成は行っていない。5114・5173・4173・5450・5451の起動・停止・接続なし。専用の開発サーバーも起動していない。APIテストはテストホストを使用。

## 受け渡しとコミット

|段階|コミット|主な変更|
|---|---|---|
|1|f10d94fc|使用制限、条件、周期技の移行、発動タイミングの用語|
|2|56ef6455|味方化時の技・自動使用と差分|
|3|83a3c9fe|標的・予告・タクティシャン7枚|
|4|3cf2a355|全解除、亀裂、セレスと清めの塩|
|5|10d6fc5d|帯電、蓄電、放電、刻印と履歴|
|6|4c4df90c|場・第2層の選択・マップ予告|
|7|e1eee583|敵、編成、撃破時、サモン、避雷針、絶縁テープ、素材|
|8|refs/heads/kyoshoku-engine-codex-20261231|計測、検証で判明した修正、型と表示契約、文書一式|

成果物は `../kyoshoku-engine-bundle-20261231/kyoshoku-engine-20261231.bundle`。前提は起点の1コミット。bundle先端は次のコマンドの左列、段階8と同一。自分のコミットIDをそのコミット内の本文に書き戻すとIDが変わるため、確定した40桁の値と確認結果をbundle横の同名報告書に追記する。

```powershell
git bundle verify ../kyoshoku-engine-bundle-20261231/kyoshoku-engine-20261231.bundle
git bundle list-heads ../kyoshoku-engine-bundle-20261231/kyoshoku-engine-20261231.bundle refs/heads/kyoshoku-engine-codex-20261231
```

**作業ツリーのGitに関する制約**　元のリンク先で当該ツリーの index.lock 作成が Permission denied となり、明示パスでの git add の権限申請も承認処理で `approval request failed` となった。共有側の権限や .git ファイルを変更せず、このツリー直下の無視対象 `.artifacts/engine-git` に専用のGit管理領域を置いた。起点のオブジェクトを読み取り参照し、同名ブランチの8コミットとbundleをここで作成する。作業ファイルはこのツリーだけにある。確認用コマンドは `git --git-dir=.artifacts/engine-git --work-tree=. status --short --branch`。通常のリンク側は起点のままで、通常の status では今回の差分が見える。引き渡し元は上記bundle。既存の作業を巻き込まないため、リンク側で reset や clean は実行していない。

## 画面担当Claude向けの契約

JSONのキーはcamelCase。アクターは `instanceId` で結び、同じ定義IDが3体並ぶC09も別々に扱う。省略・nullは該当機能なし。旧スナップショットの数は0、集合は空として読める。

### 戦闘とマップ

|場所|値と表示方法|
|---|---|
|戦闘直下 `fieldId` / `fieldDescription`|場なしはnull。雷雨は `thunderstorm`、サーチライトは `searchlight`。説明文はサーバーの値を表示。両陣営共通で1つ、戦闘中は常時表示。|
|`backgroundId`|通常・強敵は `kyoshoku-street`。広告はここだけ。全ボスは `kyoshoku-boss` で広告なし。C20本人は人型のまま。|
|`nextLightSide` / `nextLightTargets`|次ターンは `enemy` または `ally`。今の生存者の中で現在HP最大の全員のID配列。次の開始時に再判定する候補。場が違う場合はnullと空配列。奇数ターンが敵、偶数が味方。C21は奇数青、偶数赤。|
|`map.patternId` / `map.layerName`|ランのスナップショットで `kyoshoku` / 虚飾の廃都。旧層ではnull。第1層のパターン欄は従来どおり。|
|`map.nodes[].fieldId` / `placeName` / `backgroundId`|戦闘マスには場の印。未確定の？では場を隠す。開始は無人改札、商人は自販機通り、通常は高架下、宝箱はコインロッカー、休憩は軒下、ボスは中枢塔、他は裏通り。訪問したマスの場は実績値を保持。|

### 帯電・刻印・予約

- `allies[]` と `enemies[]` の `charge` は0〜99、青緑で独立表示。`statuses` や `statusOrder` に混ぜない。`inscribedThisTurn` はこのターンに自身が刻んだ実数。予告で「蓄電刻印 N枚」に使う。
- 戦闘直下 `chargeEvents[]` は戦闘中の累積配列。各要素は `sequence`（0始まり、戦闘内で単調増加）、`turn`、`actorId`、`kind`、`amount`、`charge`（処理後の所持数）。同一戦闘で再受信した番号を再生しない。敵・サモンも同じ。新戦闘で既読番号をリセットする。
- `rain` は雷雨、`relic` は避雷針、`store` は元の蓄電、`inscribedStore` は刻印分。`amount` は実増分。元と刻印は別々に流す。`discharge` と `clear` は負の差分、`insufficient` は不足数。`inscribe` は刻んだ枚数、`lightning` は防御前の落雷値。後2つは帯電の増減量ではない。落雷後も保持。実HP減少はダメージイベントの `actualHpLoss` を使用。
- 手札などの各カードに `storesCharge`（元から持つ）、`storeChargeInscriptions`（刻印数）、`discharges[]`（各 `cost` と `missing`）。上から順に、足りた分だけ引いた後の不足数。0なら可、不足ならその効果だけ不発。これだけで札をグレーアウトしない。敵は予約時に支払い済み。
- 文の `[K:storeCharge]` が通常、`[K:storeCharge|+]` が刻印1個、`[K:storeCharge|+2]` は「蓄電×2」。元と刻印なら「蓄電/蓄電」。刻印側だけ既存の強調枠を使用し、紫の縁を実機で確認。使用で消える。引く・待機・捨てる・除外・山戻し・強化では消えない。戦闘中のコピーに刻印を移さない。

### 使用制限・行動確認・図鑑

- 手札の `turnsRemaining` は新しい使用制限の残りターン数。未設定はnull、0なら周期待ちなし。`cardPlayRestricted` と `cardPlayRestrictionReason` が使用制限・条件・既存の禁止理由。例は「あと2ターン」「エナジーがあと1足りない」。旧ターン内回数は `cardUsageLimitReached` と `cardUsesThisTurn`、従来のコスト表示は併用する。
- 主人公の戦闘直下および参加者ごとの `skillRestrictions[skillId]` は不足理由や「あとNターン」。`characterSkillUsesThisTurn` とゲージも参照する。消耗品は `backpack.restrictions[itemId]` に理由。特性とレリックの周期は説明文で「発動する」。使用制限→条件→キーワード→効果の順。再演条件・伏策条件は別。
- 敵と味方化した敵のアクターに `gauge`、`gaugeMax`、`tacticalSkill`、`ultimateSkill`。技なしはnull。技には `name`、`triggerKind`（gauge / turnCycle）、`triggerText`、`description`、`gaugeCost`、`periodTurns`、`firstTurn`。行動確認は `planned`（敵は予約済み、サモンは当ターン使用済み）、`ready`（ゲージ型の現在可否、周期型の予約）、`nextTurn`（戦闘内の絶対ターン）、`turnsRemaining`（予約済み0）、`unavailableReason` を参照。封印・休眠・条件不足で見送ると次の機会に再判定。図鑑では動的な欄はnull。サモン足元の技表示は追加しない。
- 技の `effects[]` は `action/scope/side/amount/amountSource/amountScalePercent/statusChanges` と `repeat`（撃数）、`discharge`（必要数）、`drainAll`（全消費、打点上限5個分）、`aim`（狙い）。サモンの単体攻撃先は主人公の選択。刻印の対象はサモン自身。
- `statuses.marked` は標的、`statuses.crack` は亀裂。敵の `statusForecasts[]` で `targetId` を名前に変換し「標的→名前」を表示。`status`、付与後の `count`、倍率を百分率にした `attackPercent`（1個なら150）、付与後の `block` を使う。`intent` / `intentByMember` のアタック予告は先行する敵の付与を含むため、画面で再乗算しない。標的の消滅は実際に増えたアタックを受けたターンの敵行動後。完全防御も対象。
- `GET /api/v1/catalog/enemies` の敵IDごと、および戦闘アクターに `usesCharge`（稲妻印）、`allyDifference`（差分だけ）。`GET /api/v1/catalog/summon-cards` の `sources[id].allyDifference` も同じ。「味方の時」に続け、nullなら行ごと省略。`role` は役割、`descriptionTemplate` の {hp} は従来どおり置換。出現層は第2層。既存図鑑の `patterns` は第1層用のまま。
- 絶縁テープは消耗品カタログの `targetSide` と戦闘中の `backpack.targets[itemId]` が `Either`。既存の use-potion に `itemId` と `targetEnemyIndex` / `targetAllyIndex` のどちらか片方だけを送る。生存者限定。参加者・コマンドID・リビジョンは既存契約を維持。両方指定・両方省略は不可。旧画面とv2にこの値の分岐だけ追加した。

## 変更した札・アイテムと既存監査

対象ツリーに `data-local/dev-overrides/` はなかった。組込のv1を保ち、下記8枚のv2を有効にした。新しい敵札はv1。初期札・12人の戦技と奥義に蓄電や放電を追加していない。狙い処・目星は変更なし。

|管理番号・札|コスト|通常版と強化差分|回数|
|---|---:|---|---|
|TXWCS04 目印|0|標的1。強化で洞察1追加|各ターン1|
|TXWRS04 誘導|1|標的1、ドロー1、ゲージ+1→+2|各ターン1|
|TXWRA02 急所|1|アタック6→8、標的1|制限なし|
|T1KRA01 夜の照準|1|伏策。標的1とアタック7→10|制限なし|
|T1KEA02 万里の射線|3|アタック23→28、標的1、ドロー1|各ターン1|
|T3PRS01 すり替え|1|ドロー1→2、ゲージ+1、敵全体の標的を選択中の敵に集める|各ターン1|
|T2PCA01 鉱石粉砕|1|アタック4→6、毒1。対象に標的があれば毒をさらに2|制限なし|
|E2PRS02 光の織り手|2|味方1人にデバフ全解除とHP4→6回復。喪失|既存の喪失|

セレスのレア専用はもともと単体回復とバリア1で、対象を変えずに浄化を差し込める。バリア1を置き換え、回復量とコストと喪失を維持した。デバフのない戦闘では旧版より弱くなる暫定査定。管理番号と一覧を再生成し、査定表も更新した。

|全解除の監査対象|変更|
|---|---|
|忘名妃シルハ `lost_registrar` 帳の綴じ直し|各人の先頭バフ1種をT3で解除→各人の全バフをT4、初回4で解除|
|ガーディアン・ゴーレム `guardian_golem` 石扉の構え|同じ変更。既存ボスでこの方式は以上の2体|
|新規 C13 / C20|買い取りは最前列1体、放送終了は相手全員。味方化した場合も元の能力を継承する。味方の通常報酬札に敵のバフ全解除は追加していない|
|味方の浄化|光の織り手、清めの塩、C07のサモンが単体のデバフを全解除。魂の簒奪は現状維持。帯電は奪えない|

ブロック・位相・帯電は解除の対象外。弱体無効はバフ、強化封じ・標的・亀裂はデバフ。負の攻勢・守勢と執行による加算分は通常の正バフから除外し、執行自体を消せば派生分も消える。亀裂は最大5。新たに付いた分だけ現在ブロックを1個10%削り、以後の獲得は守勢と位相の後に現在個数分を引いて切り捨てる。解除で削った分は戻らない。

- 避雷針 `lightning_rod` はレアの通常レリック。開始時に所持者だけ帯電+1、終了時の標的消滅後・落雷前に放電5で敵全員に10ダメージ。支払えなければ減らない。
- 絶縁テープ `insulating_tape` はコモン。生存している敵か味方の1人の帯電を0にする。清めの塩 `purifying_salt` はレア。味方1人のデバフ全解除。いずれも1マス、薬以外、戦闘用。3品とも既存のレア度別抽選を利用し、層開始の固定候補や専用薬にはしていない。

## 敵22体・素材と暫定判断

T は周期で初回も同じターン、G はゲージ消費。A は攻撃力、D は守備力。攻撃は全体。早・後は通常戦の序盤と後半、雷は雷雨、光はサーチライト。素材の基点は `art/source/actors/enemies/`。配信用は `src/Client/public/assets/actors/enemies/<拡張子なしの素材名>/stand.png`。

|敵|HP/A/D|行動札（10枚）|登場・技・特性|編成と場|味方時の変更|原本|
|---|---|---|---|---|---|---|
|C01 ネオンドローン|62/6/4|追尾光×3、通常攻撃×5、通常防御×2|最前列に標的を付け、二撃する。|早1 雷 C01|なし|kyoshoku_c01.png|
|C02 自動犯罪機|78/8/9|缶弾×4、通常防御×2、通常攻撃×4|倒れると生存中の主人公全員のHPを3回復する。|早2 光 C02、後6 光 C12+C02|なし|kyoshoku_c02.png|
|C03 ゴーストップ|49/5/4|黄×3、通常攻撃×5、通常防御×2|登場 青 ／ T3赤 A×2 ／ 青で攻勢を配り、黄で停滞を与える。|早3 雷 C03+C06|黄の停滞1→2|kyoshoku_c03.png|
|C04 巡回する鉄猟犬|53/5/4|電牙×5、追跡×2、通常攻撃×2、通常防御×1|蓄電して二撃を三撃に変える。|早4 光 C04+C07|なし|kyoshoku_c04.png|
|C05 ボルトヴァイパー|65/6/5|漏電×6、通常攻撃×3、通常防御×1|放電で全体を追撃する。|後4 光 C15+C05|なし|kyoshoku_c05.png|
|C06 偶像のホロドール|35/4/3|応援×3、通常攻撃×5、通常防御×2|登場 投影 ／ 登場時に最後列に標的を付け、仲間に攻勢を与える。|早3 雷 C03+C06、後5 雷 C13+C06|なし|kyoshoku_c06.png|
|C07 生体清掃ロボ|41/4/4|洗浄×2、通常攻撃×6、通常防御×2|仲間1体のデバフを全て解除し、HPを回復する。|早4 光 C04+C07|なし|kyoshoku_c07.png|
|C08 改札の番人|63/5/8|通行止め×2、遮断板×3、通常攻撃×5|反射で守り、最前列の強化を封じる。|後2 光 C10+C08|なし|kyoshoku_c08.png|
|C09 着信怨霊|35/3/2|三連着信×10|ほかの誰かが倒れるたび、自身に攻勢1。|後1 雷 C09+C09+C09|なし|kyoshoku_c09.png|
|C10 監視蜘蛛|49/6/4|死角狙い×2、通常攻撃×6、通常防御×2|HPが最も少ない者に標的を付け、強打する。|後2 光 C10+C08|なし|kyoshoku_c10.png|
|C11 車掌人形|66/6/5|検札×4、通常攻撃×4、通常防御×2|T4発車 A×2.5＋全員停滞1 ／ 発車時に大打と停滞を与える。|後3 雷 C11+C14|発車の停滞1→2|kyoshoku_c11.png|
|C12 誘頭蛾|44/4/3|誘蛾灯×6、通常攻撃×3、通常防御×1|蓄電し、放電で最前列に火傷を付ける。|後6 光 C12+C02|なし|kyoshoku_c12.png|
|C13 メモリートレーダー|68/6/6|買い取り×2、通常攻撃×6、通常防御×2|最前列のバフを全て解除し、ブロックを得る。|後5 雷 C13+C06|買い取り2枚→1枚、通常攻撃6枚→7枚|kyoshoku_c13.png|
|C14 狂運スロット|53/5/4|リール回転×3、コイン弾×5、通常防御×2|T3大当たり A×1.5＋他1体元気1 ／ 小打と元気で仲間を支援し、3ターンに1度大当たり。|後3 雷 C11+C14|なし|kyoshoku_c14.png|
|C15 義手無限コレクター|76/7/5|盾剥がし×4、通常攻撃×5、通常防御×1|亀裂でブロックを削り、一撃を通す。|後4 光 C15+C05|なし|kyoshoku_c15.png|
|C16 暴走迎車デッドヘッド|171/8/8|急発進×3、通常攻撃×4、通常防御×3|G3迎車 最前列標的1 ／ T6暴走 A×1.5＋攻勢2 ／ 最前列に標的を付け、攻勢を積んで突進する。|強敵1 雷 C16|なし|kyoshoku_c16.png|
|C17 音狂兵器ハウル|156/6/7|増幅×2、音圧×5、通常攻撃×1、通常防御×2|G3騒音 全員萎縮1＋全員停滞1 ／ T5共振 攻勢2＋A×0.6×4撃 ／ 山札に蓄電を刻み、放電で二撃を追加する。|強敵2 光 C17|騒音の停滞1→2|kyoshoku_c17.png|
|C18 廃モールの警備隊長|182/7/9|制圧×4、通常攻撃×4、通常防御×2|T3警戒線 全員耐性1＋全員D×0.5 ／ G6強制排除 弱体無効2＋A×0.8×3撃 ／ 仲間に耐性と盾を配り、自身に弱体無効を得る。|強敵3 雷 C18|なし|kyoshoku_c18.png|
|C19 汚濁龍スラッジ|178/8/8|汚泥×4、通常攻撃×3、通常防御×3|T3腐食 再生3＋全員毒3 ／ G6地割れ A×1.5＋全員亀裂2 ／ 雷雨で帯電し、放電で再生する。毒と亀裂を与える。|強敵4 雷 C19|なし|kyoshoku_c19.png|
|C20 広告塔の女王ルージュ|302/7/10|視線独占×2、幻影×3、通常攻撃×2、通常防御×3|T4放送終了 全員バフ全解除 ／ G7大放映 A×2×2撃 ／ HPが最も少ない者に標的を付けて連撃し、相手のバフを全て解除する。|ボス1 光 C20|なし|kyoshoku_c20.png|
|C21 管制AIオルドクス|316/7/11|経路変更×3、通常攻撃×4、通常防御×3|T2赤 A×1.5 ／ G7全線封鎖 攻勢2＋A×2 ／ 奇数ターンは青信号、偶数ターンは赤信号で全体を攻撃する。|ボス2 光 C21|なし|kyoshoku_c21.png|
|C22 中枢全脳ダイナモ|330/8/12|発電×1、電池×4、電弧×3、通常防御×2|登場 始動 ／ T3遮断 全員強化封じ1 ／ G7全脳放電 全帯電消費 A×個数(最大5)＋攻勢2 ／ 蓄電を刻み、奥義で帯電を全て失って最大5倍の一撃を放つ。|ボス3 雷 C22|なし|kyoshoku_c22.png|

|サモン対象|基準ドロップ率|最低レア度|基準コスト（レア度補正前）|
|---|---:|---|---:|
|C01〜15|13.4%|コモン|1.33|
|C16〜19|5%|レア|3|
|C20〜22|2.5%|エピック|3|

### 編成・抽選・挙動の判断

1. 第2層への新規遷移でランシードの奇偶を使用。奇数なら専用17編成、偶数なら従来の仮敵の抽選を残す。旧セーブの第2層のキューは交換しない。「潮の天文台」は案の段階として別枠を確保し、今回の抽選には加えない。公開版の層制限は維持。廃都の場は行とシードで交互にし、直近2戦が同じなら次は反対へ振り、候補に一致する遭遇を同区分の列から先に出す。戦闘確定時の場をマスに保存し、訪問済みの予告が反転する問題も直した。
2. 基礎値は表のとおり試遊値。通常はドロー・エナジー各1、強敵とボスは各2、初期エナジー0、手札上限5。既存の第2層と森の祠を目安に、複数編成は1体あたりのHPや打点を下げた。通常戦は雷5・光5。標的を付ける敵は1組に1体。C01とC16は先頭、C06は登場時に最後列、C10とC20は現在HP最少。単体の同率はスロット順。サーチライトだけ同率全員。敵の札による重ね付けは防ぎ、場からの標的は加算する。
3. C09は3体固定で各HP35・A3、三撃が各A×0.6。ほかの敵か味方の撃破で生存中の本人に攻勢1。C02の缶は敵味方共通で生存中の主人公全員にHP3。救出・蘇生で生存した場合は撃破対象外。C09の3体編成を優先して原案のC12をC02と組ませた。C17は光、C18は雷という固定指定を優先して単体に分けた。同時の初回ずらしは不要。
4. C13は解除できた種類数にかかわらず盾を得る。味方時だけ買い取り2→1。C14はリール回転3枚に全体小打と仲間1体への元気、コイン弾5枚と防御2枚。T3の大当たりはA×1.5＋仲間1体に元気1。C15の腕数は攻撃回数に使わない。C03・11・17の停滞だけ味方時1→2。強敵とボスは表の遅い側に大技または攻勢を設定。C19はG6の打撃と亀裂2を盾崩しと判断し、攻勢を追加していない。
5. 蓄電・放電の見本はC04の二撃＋放電2で一撃追加、C05の小打＋放電3でA×1.2、C12の小打＋放電2で最前列火傷3、C17の二撃＋放電3で二撃追加、C19は蓄電なしで放電3により再生2、C22は蓄電4枚・放電3の札3枚。C17の増幅は2枚を刻み、C22の始動と発電は3枚を刻む。山札優先で、C22だけ不足分を捨札から補う。刻印なしを優先し重ねる個数の上限は設けない。
6. 雷雨は開始時に全員+1、終了時の落雷は1から全数で、落雷後も減らない。敵から処理し、全滅すれば味方に落とさない。人数倍・反射・かばう・護衛・ジャストガード・休眠解除は適用せず、ブロック→バリア→HP。生存した味方のHPが減った時は被ダメージ時アーツ・特性が反応し、レリックにこの発動タイミングはない。途中参加と復活は0。将来用の無効フラグは所持者なし。
7. 使用履歴は戦闘内の個体別、札は同名、消耗品は同品、特性は節、レリックは効果ごと。従来のターン内回数は互換維持。周期技には初回を明記し、従来の周期3なら妨害なしで3・6・9、3で封印なら4・7。召喚ターンを1と数える。未使用分を貯めず、予約後の死亡・休眠では戻さない。使用前の1条件をコスト支払い前に調べ、残光・再演・仕込み済み伏策に使用条件は再適用しない。放電は実行ごとに払う。各カードの放電は最大2効果。
8. 素材は指定の23原本と配置後を全バイト照合。128角の22枚は切り取りなしでnative指定のPNG、既存パイプラインでstand.pngと対応表を生成。C20はR1、C21はS2肉付け版、C22はT1として指定されたファイルを採用。広告姿の192×256は `art/source/backgrounds/kyoshoku/rouge-ad.png` と `src/Client/public/assets/backgrounds/kyoshoku/rouge-ad.png` に暫定配置。広告の衣装合わせは画面担当に委ねる。

## 計測（段階8で1回）

`KyoshokuMeasurement` を環境変数 `RCG_KYOSHOKU_OUT` 指定で1回だけ実行。432戦を88秒で記録し、勝357・敗73・40ターン打切り2、実行エラー0。打切りはセレスのC19とシルハ各1戦。勝率は打切りも分母に含む。毎回満HPで独立に開始し、道中の損耗や休憩はない。種は7919＋104729×i（i=0〜5）。4人はセレス、ユノ、セラ、ミレイユの順で同一ターン内に各人AUTO。既存のパーティ計測と森の祠用デッキ生成を利用。報酬5回で最高レアの札を1枚ずつ加え、最後の強化可能な2枚を強化。報酬選択、人数、操作順は固定した。幅3、1計画100ノード、ターン400ノード、乱数標本2、時間打切りなし。廃都306戦、森ボス54戦、ユノの改訂前後72戦。

表は損失HPと味方欄を主人公1人当たり、敵欄を1戦当たりの平均とした。損失は最大HP−終了時HP。落雷は全ターンの防御前合計と実HP減少合計で、回復があるため最大HPを超える。標的増はアタック1撃ごとのブロック前加算分で、実HP減少には換算していない。味方標的増は主人公が受ける分、敵標的増は敵が受ける分。T10/50/90はターン数分布の10・50・90パーセンタイル（昇順、切り上げ順位）。

|対象|勝ち/試行|損失HP|T10/50/90|味方落雷 素→実|敵落雷 実|味方標的増|敵標的増|
|---|---:|---:|---:|---:|---:|---:|---:|
|セレス 通常 雷|30/30 (100%)|0.7|4/5/7|12.3→4.8|17.3|1.0|0.0|
|セレス 通常 光|30/30 (100%)|0.0|4/6/9|0.0→0.0|0.0|5.4|29.4|
|セレス 強敵 雷|15/18 (83%)|13.4|7/11/27|105.8→64.8|18.5|3.1|0.0|
|セレス 強敵 光|2/6 (33%)|37.3|5/6/10|0.0→0.0|0.0|26.5|34.0|
|セレス ボス 雷|1/6 (17%)|50.5|11/13/23|91.2→62.7|28.3|0.0|0.0|
|セレス ボス 光|10/12 (83%)|18.0|12/20/33|0.0→0.0|0.0|73.0|86.7|
|ユノ 通常 雷|30/30 (100%)|7.3|3/4/6|8.7→2.4|10.4|1.5|5.4|
|ユノ 通常 光|30/30 (100%)|6.5|3/5/6|0.0→0.0|0.0|4.9|25.0|
|ユノ 強敵 雷|16/18 (89%)|28.8|6/8/10|30.1→9.9|10.9|4.9|14.9|
|ユノ 強敵 光|6/6 (100%)|26.2|5/7/7|0.0→0.0|0.0|18.2|35.3|
|ユノ ボス 雷|2/6 (33%)|51.8|7/9/15|55.0→22.5|51.3|0.0|18.8|
|ユノ ボス 光|9/12 (75%)|41.7|7/11/13|0.0→0.0|0.0|33.1|70.7|
|4人 通常 雷|30/30 (100%)|0.1|2/3/4|4.2→1.0|5.0|0.3|20.9|
|4人 通常 光|30/30 (100%)|0.0|2/3/4|0.0→0.0|0.0|0.4|85.8|
|4人 強敵 雷|18/18 (100%)|0.1|4/5/7|12.8→2.5|3.2|0.2|54.7|
|4人 強敵 光|6/6 (100%)|0.2|3/3/5|0.0→0.0|0.0|0.5|132.2|
|4人 ボス 雷|5/6 (83%)|19.5|6/8/13|34.1→7.8|20.2|0.0|76.5|
|4人 ボス 光|12/12 (100%)|1.8|5/7/9|0.0→0.0|0.0|4.1|268.8|

### 強敵・ボス別（編成IDの enc_city_ を省略）

|対象|勝ち/試行|損失HP|T10/50/90|味方落雷 素→実|敵落雷 実|味方標的増|敵標的増|
|---|---:|---:|---:|---:|---:|---:|---:|
|boss_1 4人|6/6 (100%)|3.6|5/7/9|0.0→0.0|0.0|4.4|242.7|
|boss_1 セレス|6/6 (100%)|1.8|12/24/33|0.0→0.0|0.0|76.7|82.8|
|boss_1 ユノ|5/6 (83%)|37.5|7/11/13|0.0→0.0|0.0|31.8|69.8|
|boss_2 4人|6/6 (100%)|0.0|5/6/12|0.0→0.0|0.0|3.8|295.0|
|boss_2 セレス|4/6 (67%)|34.2|11/15/36|0.0→0.0|0.0|69.3|90.5|
|boss_2 ユノ|4/6 (67%)|45.8|6/11/13|0.0→0.0|0.0|34.3|71.5|
|boss_3 4人|5/6 (83%)|19.5|6/8/13|34.1→7.8|20.2|0.0|76.5|
|boss_3 セレス|1/6 (17%)|50.5|11/13/23|91.2→62.7|28.3|0.0|0.0|
|boss_3 ユノ|2/6 (33%)|51.8|7/9/15|55.0→22.5|51.3|0.0|18.8|
|elite_1 4人|6/6 (100%)|0.0|4/5/6|9.5→2.3|4.5|0.6|57.2|
|elite_1 セレス|6/6 (100%)|11.8|7/9/13|49.3→30.7|24.8|9.3|0.0|
|elite_1 ユノ|4/6 (67%)|36.3|6/7/9|23.8→12.0|13.3|14.8|14.3|
|elite_2 4人|6/6 (100%)|0.2|3/3/5|0.0→0.0|0.0|0.5|132.2|
|elite_2 セレス|2/6 (33%)|37.3|5/6/10|0.0→0.0|0.0|26.5|34.0|
|elite_2 ユノ|6/6 (100%)|26.2|5/7/7|0.0→0.0|0.0|18.2|35.3|
|elite_3 4人|6/6 (100%)|0.2|4/6/10|18.7→3.6|2.0|0.0|52.5|
|elite_3 セレス|6/6 (100%)|4.8|7/10/17|76.3→44.8|19.3|0.0|0.0|
|elite_3 ユノ|6/6 (100%)|21.5|7/8/10|33.8→8.7|9.8|0.0|13.8|
|elite_4 4人|6/6 (100%)|0.0|4/5/6|10.2→1.6|3.2|0.0|54.3|
|elite_4 セレス|3/6 (50%)|23.5|7/12/40|191.7→118.8|11.3|0.0|0.0|
|elite_4 ユノ|6/6 (100%)|28.5|6/9/10|32.7→9.2|9.7|0.0|16.7|

### 森の祠のボス（成長デッキ）

|対象|勝ち/試行|損失HP|T10/50/90|味方落雷 素→実|敵落雷 実|味方標的増|敵標的増|
|---|---:|---:|---:|---:|---:|---:|---:|
|gate 4人|6/6 (100%)|2.7|5/6/13|0.0→0.0|0.0|0.0|67.2|
|gate セレス|0/6 (0%)|56.0|8/14/31|0.0→0.0|0.0|0.0|0.0|
|gate ユノ|2/6 (33%)|53.0|5/12/15|0.0→0.0|0.0|0.0|15.2|
|oaths 4人|6/6 (100%)|3.3|5/6/9|0.0→0.0|0.0|0.0|60.0|
|oaths セレス|5/6 (83%)|26.0|9/13/33|0.0→0.0|0.0|0.0|0.0|
|oaths ユノ|1/6 (17%)|54.7|4/7/11|0.0→0.0|0.0|0.0|10.5|
|registry 4人|6/6 (100%)|2.5|6/8/9|0.0→0.0|0.0|0.0|84.5|
|registry セレス|5/6 (83%)|1.5|16/32/40|0.0→0.0|0.0|0.0|0.0|
|registry ユノ|4/6 (67%)|45.2|5/12/18|0.0→0.0|0.0|0.0|12.3|

### ユノの改訂対象5枚を入れた比較

|対象|勝ち/試行|損失HP|T10/50/90|味方落雷 素→実|敵落雷 実|味方標的増|敵標的増|
|---|---:|---:|---:|---:|---:|---:|---:|
|e_harp v1|6/6 (100%)|26.8|4/5/6|0.0→0.0|0.0|0.0|0.0|
|e_harp v2|6/6 (100%)|13.5|3/3/4|0.0→0.0|0.0|0.0|61.0|
|s_tithe v1|6/6 (100%)|8.5|3/3/5|0.0→0.0|0.0|0.0|0.0|
|s_tithe v2|6/6 (100%)|7.0|2/2/3|0.0→0.0|0.0|0.0|34.3|
|w_dew v1|6/6 (100%)|9.0|3/3/4|0.0→0.0|0.0|0.0|0.0|
|w_dew v2|6/6 (100%)|6.2|3/3/4|0.0→0.0|0.0|0.0|40.7|
|ボス v1|1/18 (6%)|59.9|3/5/10|0.0→0.0|0.0|0.0|0.0|
|ボス v2|3/18 (17%)|58.4|3/5/6|0.0→0.0|0.0|0.0|90.9|

### 判定と次の試遊候補

- 雷雨は通常戦の平均実損が0〜5程度、セレスの強敵戦で64.8、ダイナモ戦で62.7。C19の長期戦はセレスの実損平均118.8、40ターン打切りの1戦だけで247。ユノはC19で9.2、ダイナモで22.5。長期戦ほど回復役が苦しく、C22は敵の放電で敵自身の被雷も軽くなる。まずC22のHP330→300を試し、規則変更は別に判断したい。なお毎ターン+1のままなら防御前10ターン55、2ターンに一度（奇数加算）の案なら30。後者は雷雨全体を変えるため未採用。避雷針の放電5も現状維持。
- 標的+50%は両ソロの通常戦では極端な被害増を観測しなかった。一方、光のボスへの4人の上乗せ平均は268.8、勝率12/12で、ダメージを集中できる側に強い。単独セレスはC17で2/6勝。全体を一律に下げる判断は保留し、4人の集中が実機でも強すぎれば1個+40%を比較候補とする。C17だけが厳しい場合はA6→5を先に試す。今回は+50%と内部上限99を維持。
- シルハのT4全解除後はユノ4/6勝、セレス5/6勝、4人6/6勝。ほかの2ボスと比べて勝率上の突出した難化はないが、セレスの中央値は32ターン。旧T3単種だけに戻した同条件対照はないので、解除変更単独の寄与は断定しない。
- ユノの比較は両群とも初期デッキに本人が取得できる目印・誘導・急所・夜の照準・万里の射線を各1枚追加した。改訂対象7枚のv1とv2を同一ハーネスで切り替えたが、テオとアルルの専用2枚はこのユノ比較に含まれない。第1層の通常2編成はともに全勝、強敵の平均損失26.8→13.5、ボスは1/18→3/18。取得を固定した感度比較で、ラン全体の勝率ではない。
- 1条件6種の種で、職・編成・場の交絡がある。C22は雷雨固定、C20・21は光固定。同じ敵で場だけ変えた因果比較はしていない。標的はヒットに乗った分の集計で無効化対照なし。重い計測は再実行していない。数値は下記の最終テスト修正前の1回分で、修正後のAUTOの選択が常に一致する保証はない。

## 検証結果

同じ対象を含む再確認は延べ件数。段階途中はフィルター指定、全件実行はCore・Server各1回。中間ログはこのツリーの無視対象 `.artifacts/` にある。重い計測は明示的に出力先を設定した時だけ実行される。

|段階|Core|Server / その他|
|---|---|---|
|1|旧絶対周期の期待2件を使ったターン基準に更新し、敵技・条件・回数・特性・レリック98合格|敵技など11合格|
|2|味方化・技能・即時行動210合格|以降のサモンAPIでも検証|
|3|標的・戦闘・札・CPUなど353合格、状態数の旧期待1件を修正し関連50合格|63合格、既存2スキップ|
|4|亀裂・解除・戦闘・報酬411合格|82合格、既存2スキップ|
|5|蓄電・放電・刻印・手札・CPU140合格|41合格|
|6|場・ターン・層など96合格と追加16合格|29合格。Shareの層遷移制限を含む|
|7|管理ラベル・実装フラグ修正後、カタログ・サモン・CPU・報酬・17戦の開始等690合格|役割説明25→47体の期待を修正し129合格、既存2スキップ|
|8|計測入力など9合格、計測1合格、場・マップなど51合格|DTO・サモン11合格|
|全件|3,744件中3,741合格、3失敗|846件中843合格、1失敗、2スキップ|
|全件後の確認|倍率・消耗品修正後332合格、調合AIの1失敗が再現。探索シード修正後444合格。対象選択の共通化後も376合格|管理所持品・API・Shareなど55合格。対象選択の契約テスト追加後61合格|

全件で失敗した4件はすべて修正後の対象実行で合格。全件を再度流してはいない。Serverの既存スキップは NonBattleMoveTests の Event_Move_CreatesActiveReward_WithoutCards と Treasure_Move_CreatesActiveReward_WithoutCards。

- CardScalePercentTests が10%刻みへの不一致を検出。敵札の倍率はC01 55→60、C05 65→60、C11 85→90、C14 75→70と65→70、C15 85→80、C16 135→130、C17 55→60の2か所、C18 45→50、C20 55→50と45→50、C21 45→40、C22 85→80と75→70。技もC17 55→60、C18 85→80にそろえた。17か所すべて素のA・Dで切上げ後の整数が同一になる側を採用。能力値が変わる場合は差が出得る。
- BackpackTests は薬以外の消耗品7→9、AdminInventoryStageTests はレリック66＋消耗品28＋開始プール3の計97件へ更新。数の検査は維持した。
- CpuAlchemyTests の防御後の再補充が変化した。帯電0を常に探索用ハッシュへ追加したことで従来戦でも抽出結果が変わったため、正の帯電だけを足すようにした。調合AI固有の補正やテスト期待の変更はしていない。
- `node tools/card-codes.mjs` と `--check`、Node 26で査定表生成、素材照合、差分と改行確認を実施。Clientは `tsc -b` 成功。通常のVitest起動は sandbox の spawn EPERM、権限申請も承認処理で `approval request failed` だった。標準オプションの `npx vitest run --configLoader native --pool threads --maxWorkers=2` で実行。状態件数の期待を47→49に更新し、帯電が状態に含まれないことを検査。最後の対象17ファイル396件合格。API、カード文、管理編集・図鑑、行動予告、消耗品・ドラッグを含む。
- 統合作業は依頼外で、Clientは型チェックと関連Vitestに限定。E2E・ブラウザ操作、公開ビルド更新、CIは実施していない。

## マスター実画面確認と未了

1. 開発版で第2層に入ってマスの場と実戦の一致、同じ場が3戦連続しないこと、広告の有無、C20・21・22の採用絵とC15の腕の収まりを確認。C09の3体を別々に選べること、C12の読みも確認。
2. 行動確認に敵・味方化時の技、ゲージ、残りターン、条件不足、図鑑で稲妻印と4体の味方時差分が読めること。サモン足元への追加は不要。
3. 通常の蓄電と刻印の別枠・紫縁、刻印2個以上、青緑の帯電、敵予約の放電不足と成功、C22の刻印3枚。ターン終了時の標的消滅→避雷針→敵落雷→味方落雷、最後の敵撃破時の打切りを確認。
4. サーチライトの同率全員、C21の青赤、標的後の個人別打点、かばう時の倍率、亀裂後の盾、完全防御とジャストガードの表示。テープをソロとルームで両陣営の生存者に使い分ける。セレスの長期戦と4人の集中攻撃を試す。
5. 本格的なレイアウト、演出・音、背景と場の重ね方、広告衣装、新規所持品の専用絵、端末別実画面の確認は残る。敵アニメーション、将来の機械系主人公、場を書き換える札、潮の天文台本体は今回の対象外。自動計測では実プレイの操作感、テオ・アルル専用の単独比較、サモンの長期の取得価値は未確認。通常のリンク側のブランチ更新とクリーン化は冒頭の権限制約で未了。

## 変更ファイル一覧

起点との差分。指示書・同梱設計4文書・この報告書を含む。生成ログ、作業用Git管理領域、ローカルデータ、bundleは含まない。

全320ファイル。

~~~text
art/source/actors/enemies/kyoshoku_c01.json
art/source/actors/enemies/kyoshoku_c01.png
art/source/actors/enemies/kyoshoku_c02.json
art/source/actors/enemies/kyoshoku_c02.png
art/source/actors/enemies/kyoshoku_c03.json
art/source/actors/enemies/kyoshoku_c03.png
art/source/actors/enemies/kyoshoku_c04.json
art/source/actors/enemies/kyoshoku_c04.png
art/source/actors/enemies/kyoshoku_c05.json
art/source/actors/enemies/kyoshoku_c05.png
art/source/actors/enemies/kyoshoku_c06.json
art/source/actors/enemies/kyoshoku_c06.png
art/source/actors/enemies/kyoshoku_c07.json
art/source/actors/enemies/kyoshoku_c07.png
art/source/actors/enemies/kyoshoku_c08.json
art/source/actors/enemies/kyoshoku_c08.png
art/source/actors/enemies/kyoshoku_c09.json
art/source/actors/enemies/kyoshoku_c09.png
art/source/actors/enemies/kyoshoku_c10.json
art/source/actors/enemies/kyoshoku_c10.png
art/source/actors/enemies/kyoshoku_c11.json
art/source/actors/enemies/kyoshoku_c11.png
art/source/actors/enemies/kyoshoku_c12.json
art/source/actors/enemies/kyoshoku_c12.png
art/source/actors/enemies/kyoshoku_c13.json
art/source/actors/enemies/kyoshoku_c13.png
art/source/actors/enemies/kyoshoku_c14.json
art/source/actors/enemies/kyoshoku_c14.png
art/source/actors/enemies/kyoshoku_c15.json
art/source/actors/enemies/kyoshoku_c15.png
art/source/actors/enemies/kyoshoku_c16.json
art/source/actors/enemies/kyoshoku_c16.png
art/source/actors/enemies/kyoshoku_c17.json
art/source/actors/enemies/kyoshoku_c17.png
art/source/actors/enemies/kyoshoku_c18.json
art/source/actors/enemies/kyoshoku_c18.png
art/source/actors/enemies/kyoshoku_c19.json
art/source/actors/enemies/kyoshoku_c19.png
art/source/actors/enemies/kyoshoku_c20.json
art/source/actors/enemies/kyoshoku_c20.png
art/source/actors/enemies/kyoshoku_c21.json
art/source/actors/enemies/kyoshoku_c21.png
art/source/actors/enemies/kyoshoku_c22.json
art/source/actors/enemies/kyoshoku_c22.png
art/source/backgrounds/kyoshoku/rouge-ad.png
docs/agent-log/2026-12-30-claude-kyoshoku-hainto-reconsider.md
docs/agent-log/2026-12-30-claude-kyoshoku-hainto-reconsider2.md
docs/agent-log/2026-12-30-cyberpunk-act2-and-new-effects.md
docs/agent-log/2026-12-30-kyoshoku-lightning-amendment.md
docs/agent-log/2026-12-31-codex-kyoshoku-engine-instruction.md
docs/agent-log/2026-12-31-codex-kyoshoku-engine-result.md
docs/card-value-audit.md
docs/current-art-asset-spec.md
docs/current-audio-spec.md
docs/current-battle-status-spec.md
docs/current-card-pool-list.md
docs/current-card-value-baseline.md
docs/current-characters-and-class-cards.md
docs/current-class-card-abilities-spec.md
docs/current-combat-source-and-trigger-spec.md
docs/current-content-workbench-spec.md
docs/current-cpu-card-play-policy.md
docs/current-enemy-card-ai-spec.md
docs/current-gauge-spec.md
docs/current-kyoshoku-spec.md
docs/current-party-run-foundation-spec.md
docs/current-phase-spec.md
docs/current-relic-potion-event-catalog.md
docs/current-summon-card-spec.md
docs/current-ui-v2-spec.md
src/Client/public/assets/actors/enemies/kyoshoku_c01/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c02/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c03/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c04/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c05/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c06/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c07/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c08/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c09/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c10/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c11/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c12/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c13/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c14/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c15/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c16/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c17/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c18/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c19/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c20/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c21/stand.png
src/Client/public/assets/actors/enemies/kyoshoku_c22/stand.png
src/Client/public/assets/backgrounds/kyoshoku/rouge-ad.png
src/Client/src/admin/ActorLog.tsx
src/Client/src/admin/actors.test.tsx
src/Client/src/admin/model.ts
src/Client/src/admin/relicHints.test.ts
src/Client/src/admin/Trial.tsx
src/Client/src/api/catalog.ts
src/Client/src/api/summonCards.ts
src/Client/src/api/types.ts
src/Client/src/cardValue/cardValue.ts
src/Client/src/components/Card.tsx
src/Client/src/components/CardDesc.test.tsx
src/Client/src/components/CardDesc.tsx
src/Client/src/presentation/generated/actor-assets.json
src/Client/src/screens/BattleScreen.tsx
src/Client/src/screens/dev/StructuredJsonEditor.test.tsx
src/Client/src/screens/dev/StructuredJsonEditor.tsx
src/Client/src/v2/battle/BattleView.tsx
src/Client/src/v2/battle/packRow.test.ts
src/Client/src/v2/battle/packRow.ts
src/Client/src/v2/battle/PackShelf.tsx
src/Client/src/v2/screens/CodexScreen.test.tsx
src/Core/Battle/BattlePlaceholder.cs
src/Core/Battle/Definitions/EnemyDefinition.cs
src/Core/Battle/Definitions/EnemySkillDefinition.cs
src/Core/Battle/Definitions/Loaders/EnemyJsonLoader.cs
src/Core/Battle/Definitions/Loaders/UnitJsonLoader.cs
src/Core/Battle/EncounterQueue.cs
src/Core/Battle/Engine/AttackPreview.cs
src/Core/Battle/Engine/BattleCardCostCalculator.cs
src/Core/Battle/Engine/BattleCpuPlanningCoordinator.cs
src/Core/Battle/Engine/BattleEngine.Backpack.cs
src/Core/Battle/Engine/BattleEngine.CharacterSkills.DataDriven.cs
src/Core/Battle/Engine/BattleEngine.cs
src/Core/Battle/Engine/BattleEngine.EndTurn.cs
src/Core/Battle/Engine/BattleEngine.PlayCard.cs
src/Core/Battle/Engine/BattleEngine.UsePotion.cs
src/Core/Battle/Engine/BattleOutcomeResolver.cs
src/Core/Battle/Engine/BattleParticipantTurnLifecycle.cs
src/Core/Battle/Engine/BattleStatusRules.cs
src/Core/Battle/Engine/CharacterTraitRuntime.cs
src/Core/Battle/Engine/ChargeRules.cs
src/Core/Battle/Engine/Cpu/CpuCardWorth.cs
src/Core/Battle/Engine/Cpu/CpuStateFingerprint.cs
src/Core/Battle/Engine/Cpu/CpuTurnSearch.cs
src/Core/Battle/Engine/CpuCardPlayPolicy.cs
src/Core/Battle/Engine/DealDamageHelper.cs
src/Core/Battle/Engine/DeathRules.cs
src/Core/Battle/Engine/DrawHelper.cs
src/Core/Battle/Engine/EffectApplier.cs
src/Core/Battle/Engine/EffectConditionEvaluator.cs
src/Core/Battle/Engine/EnemyAttackingResolver.cs
src/Core/Battle/Engine/EnemyCardPlanner.cs
src/Core/Battle/Engine/EnemyOpeningActions.cs
src/Core/Battle/Engine/FieldRules.cs
src/Core/Battle/Engine/FormalTurnEndStatusProcessor.cs
src/Core/Battle/Engine/GuardianCombatRules.cs
src/Core/Battle/Engine/PlayerAttackingResolver.cs
src/Core/Battle/Engine/RelicTriggerProcessor.cs
src/Core/Battle/Engine/SkillEffectRules.cs
src/Core/Battle/Engine/TurnStartProcessor.cs
src/Core/Battle/Events/BattleEvent.cs
src/Core/Battle/Projection/AfterimageIntentProjector.cs
src/Core/Battle/Projection/CombatIntentProjector.cs
src/Core/Battle/Projection/EnemySkillProjection.cs
src/Core/Battle/Projection/IntentTarget.cs
src/Core/Battle/State/BattleState.cs
src/Core/Battle/State/CombatActor.cs
src/Core/Battle/Statuses/BattleStatusTextCatalog.cs
src/Core/Battle/Statuses/StatusDefinition.cs
src/Core/Cards/CardDefinition.cs
src/Core/Cards/CardEffect.cs
src/Core/Cards/CardEffectParser.cs
src/Core/Cards/CardJsonLoader.cs
src/Core/Cards/CardKeywords.cs
src/Core/Cards/CardTextFormatter.cs
src/Core/Cards/EffectCondition.cs
src/Core/Cards/UseLimit.cs
src/Core/Data/Cards/enemy_kyoshoku_c01_lock.json
src/Core/Data/Cards/enemy_kyoshoku_c02_can.json
src/Core/Data/Cards/enemy_kyoshoku_c03_blue.json
src/Core/Data/Cards/enemy_kyoshoku_c03_yellow.json
src/Core/Data/Cards/enemy_kyoshoku_c03_yellow_ally.json
src/Core/Data/Cards/enemy_kyoshoku_c04_bite.json
src/Core/Data/Cards/enemy_kyoshoku_c04_hunt.json
src/Core/Data/Cards/enemy_kyoshoku_c05_bolt.json
src/Core/Data/Cards/enemy_kyoshoku_c06_holo.json
src/Core/Data/Cards/enemy_kyoshoku_c06_idol.json
src/Core/Data/Cards/enemy_kyoshoku_c07_clean.json
src/Core/Data/Cards/enemy_kyoshoku_c08_close.json
src/Core/Data/Cards/enemy_kyoshoku_c08_gate.json
src/Core/Data/Cards/enemy_kyoshoku_c09_ring.json
src/Core/Data/Cards/enemy_kyoshoku_c10_eye.json
src/Core/Data/Cards/enemy_kyoshoku_c11_ticket.json
src/Core/Data/Cards/enemy_kyoshoku_c12_flame.json
src/Core/Data/Cards/enemy_kyoshoku_c13_trade.json
src/Core/Data/Cards/enemy_kyoshoku_c14_coin.json
src/Core/Data/Cards/enemy_kyoshoku_c14_spin.json
src/Core/Data/Cards/enemy_kyoshoku_c15_crush.json
src/Core/Data/Cards/enemy_kyoshoku_c16_drive.json
src/Core/Data/Cards/enemy_kyoshoku_c17_amp.json
src/Core/Data/Cards/enemy_kyoshoku_c17_wave.json
src/Core/Data/Cards/enemy_kyoshoku_c18_secure.json
src/Core/Data/Cards/enemy_kyoshoku_c19_sludge.json
src/Core/Data/Cards/enemy_kyoshoku_c20_rouge.json
src/Core/Data/Cards/enemy_kyoshoku_c20_screen.json
src/Core/Data/Cards/enemy_kyoshoku_c21_route.json
src/Core/Data/Cards/enemy_kyoshoku_c22_boot.json
src/Core/Data/Cards/enemy_kyoshoku_c22_cell.json
src/Core/Data/Cards/enemy_kyoshoku_c22_plant.json
src/Core/Data/Cards/enemy_kyoshoku_c22_spark.json
src/Core/Data/Cards/enhancer_ceres_light_weaver.json
src/Core/Data/Cards/tactician_arle_pulverize.json
src/Core/Data/Cards/tactician_common_marker.json
src/Core/Data/Cards/tactician_rare_guide.json
src/Core/Data/Cards/tactician_rare_vital_point.json
src/Core/Data/Cards/tactician_theo_switcheroo.json
src/Core/Data/Cards/tactician_yuno_ext_long_sight.json
src/Core/Data/Cards/tactician_yuno_ext_night_sight.json
src/Core/Data/CharacterAbilityTextFormatter.cs
src/Core/Data/CharacterJsonLoader.cs
src/Core/Data/CharacterSkillDefinition.cs
src/Core/Data/CharacterTraitDefinition.cs
src/Core/Data/ContentAuthoringCatalog.cs
src/Core/Data/DataCatalogIntegrityValidator.cs
src/Core/Data/EmbeddedDataCatalogValidator.cs
src/Core/Data/EncounterDefinition.cs
src/Core/Data/EncounterJsonLoader.cs
src/Core/Data/Encounters/enc_city_boss_1.json
src/Core/Data/Encounters/enc_city_boss_2.json
src/Core/Data/Encounters/enc_city_boss_3.json
src/Core/Data/Encounters/enc_city_early_1.json
src/Core/Data/Encounters/enc_city_early_2.json
src/Core/Data/Encounters/enc_city_early_3.json
src/Core/Data/Encounters/enc_city_early_4.json
src/Core/Data/Encounters/enc_city_elite_1.json
src/Core/Data/Encounters/enc_city_elite_2.json
src/Core/Data/Encounters/enc_city_elite_3.json
src/Core/Data/Encounters/enc_city_elite_4.json
src/Core/Data/Encounters/enc_city_late_1.json
src/Core/Data/Encounters/enc_city_late_2.json
src/Core/Data/Encounters/enc_city_late_3.json
src/Core/Data/Encounters/enc_city_late_4.json
src/Core/Data/Encounters/enc_city_late_5.json
src/Core/Data/Encounters/enc_city_late_6.json
src/Core/Data/Enemies/act2_boss.json
src/Core/Data/Enemies/act2_brute.json
src/Core/Data/Enemies/act2_elite.json
src/Core/Data/Enemies/act3_boss.json
src/Core/Data/Enemies/act3_brute.json
src/Core/Data/Enemies/act3_elite.json
src/Core/Data/Enemies/big_slime.json
src/Core/Data/Enemies/blue_orc.json
src/Core/Data/Enemies/day_fox.json
src/Core/Data/Enemies/guardian_golem.json
src/Core/Data/Enemies/harp_hart.json
src/Core/Data/Enemies/hobgoblin.json
src/Core/Data/Enemies/ink_porter.json
src/Core/Data/Enemies/iron_golem_a.json
src/Core/Data/Enemies/iron_golem_b.json
src/Core/Data/Enemies/iron_golem_c.json
src/Core/Data/Enemies/kiln_boar.json
src/Core/Data/Enemies/kyoshoku_c01.json
src/Core/Data/Enemies/kyoshoku_c02.json
src/Core/Data/Enemies/kyoshoku_c03.json
src/Core/Data/Enemies/kyoshoku_c04.json
src/Core/Data/Enemies/kyoshoku_c05.json
src/Core/Data/Enemies/kyoshoku_c06.json
src/Core/Data/Enemies/kyoshoku_c07.json
src/Core/Data/Enemies/kyoshoku_c08.json
src/Core/Data/Enemies/kyoshoku_c09.json
src/Core/Data/Enemies/kyoshoku_c10.json
src/Core/Data/Enemies/kyoshoku_c11.json
src/Core/Data/Enemies/kyoshoku_c12.json
src/Core/Data/Enemies/kyoshoku_c13.json
src/Core/Data/Enemies/kyoshoku_c14.json
src/Core/Data/Enemies/kyoshoku_c15.json
src/Core/Data/Enemies/kyoshoku_c16.json
src/Core/Data/Enemies/kyoshoku_c17.json
src/Core/Data/Enemies/kyoshoku_c18.json
src/Core/Data/Enemies/kyoshoku_c19.json
src/Core/Data/Enemies/kyoshoku_c20.json
src/Core/Data/Enemies/kyoshoku_c21.json
src/Core/Data/Enemies/kyoshoku_c22.json
src/Core/Data/Enemies/lost_registrar.json
src/Core/Data/Enemies/night_wolf.json
src/Core/Data/Enemies/root_gate.json
src/Core/Data/Enemies/sap_gardener.json
src/Core/Data/Enemies/six_ghost.json
src/Core/Data/Enemies/sleeping_dragon.json
src/Core/Data/Enemies/slime_king.json
src/Core/Data/Enemies/vow_lion.json
src/Core/Data/Potions/insulating_tape.json
src/Core/Data/Potions/purifying_salt.json
src/Core/Data/Relics/lightning_rod.json
src/Core/Potions/PotionDefinition.cs
src/Core/Potions/PotionJsonLoader.cs
src/Core/Relics/RelicDefinition.cs
src/Core/Relics/RelicJsonLoader.cs
src/Core/Run/ActTransition.cs
src/Core/Run/RunState.cs
src/Core/Summons/SummonCards.cs
src/Server/Controllers/CatalogController.cs
src/Server/Dtos/BattleCardInstanceDto.cs
src/Server/Dtos/BattleStateDto.cs
src/Server/Dtos/CombatActorDto.cs
src/Server/Dtos/EnemySkillDto.cs
src/Server/Dtos/RewardStateDto.cs
src/Server/Dtos/RunSnapshotDto.cs
src/Server/Services/BattleStateDtoMapper.cs
tests/Core.Tests/Battle/Definitions/Loaders/EnemySkillTests.cs
tests/Core.Tests/Battle/Engine/ChargeTests.cs
tests/Core.Tests/Battle/Engine/DealDamageHelperTests.cs
tests/Core.Tests/Battle/Engine/EnemyCardPlannerTests.cs
tests/Core.Tests/Battle/Engine/FieldTests.cs
tests/Core.Tests/Battle/Engine/KyoshokuSimulation.cs
tests/Core.Tests/Battle/Engine/KyoshokuTests.cs
tests/Core.Tests/Battle/Engine/OnDamageReceivedPowerTests.cs
tests/Core.Tests/Battle/Engine/StatusImmunityTests.cs
tests/Core.Tests/Battle/Statuses/StatusDefinitionTests.cs
tests/Core.Tests/Cards/CardTextFormatterPhaseTests.cs
tests/Core.Tests/Data/EmbeddedDataLoaderTests.cs
tests/Core.Tests/Run/ActTransitionTests.cs
tests/Core.Tests/Run/BackpackTests.cs
tests/Core.Tests/Summons/SummonActsAtOnceTests.cs
tests/Server.Tests/Controllers/AdminInventoryStageTests.cs
tests/Server.Tests/Controllers/SummonCardApiTests.cs
tests/Server.Tests/Services/EnemySkillDtoTests.cs
~~~
