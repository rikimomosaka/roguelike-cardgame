// src/Client/src/presentation/kyoshokuFoes.ts
// 「虚飾の廃都」の敵 22 体の、画面側の対応表（番号・画像 ID・名前・敵タイプ・帯電を使うか・図鑑の説明）。
// 能力値・行動は、ここには書かない（敵のデータはエンジンの担当）。カタログ（catalog/enemies）に載っている敵は、必ずカタログの方を使う。
// ID と画像 ID は kyoshoku_c01〜c22（エンジンの敵定義と同じ）。絵は art/source/actors/enemies/<画像 ID>.png。
import type { EnemyCatalogEntryDto, EnemyTier } from '../api/types'

/** 虚飾の廃都の、第2層パターンの ID（マップの patternId。図鑑では編成 ID enc_city_* でも見分ける）。 */
export const KYOSHOKU_PATTERN = 'kyoshoku'
export const KYOSHOKU_NAME = '虚飾の廃都'

export type KyoshokuFoe = {
  /** 設計の番号（C01〜C22）。 */
  number: string
  /** 敵の ID と画像 ID（同じ値）。 */
  id: string
  name: string
  tier: EnemyTier
  /** 帯電を使う敵（図鑑の項目に、稲妻の印を付ける）。 */
  charge?: true
  description: string
}

export const KYOSHOKU_FOES: readonly KyoshokuFoe[] = [
  { number: 'C01', id: 'kyoshoku_c01', name: 'ネオンドローン', tier: 'Normal', description: 'ネオン管で縁取られた小型機。照らした相手を、標的にする。' },
  { number: 'C02', id: 'kyoshoku_c02', name: '自動犯罪機', tier: 'Normal', description: '看板の字が壊れた自動販売機。売らずに奪い、倒れると、呑み込んだ缶を落とす。' },
  { number: 'C03', id: 'kyoshoku_c03', name: 'ゴーストップ', tier: 'Normal', description: '誰も渡らない交差点に立ち続ける信号機。赤に変わる時を、待っている。' },
  { number: 'C04', id: 'kyoshoku_c04', name: '巡回する鉄猟犬', tier: 'Normal', charge: true, description: '廃都を巡り続ける鉄の猟犬。走るほど、体に電気が溜まる。' },
  { number: 'C05', id: 'kyoshoku_c05', name: 'ボルトヴァイパー', tier: 'Normal', charge: true, description: '切れた電線にまぎれる蛇。溜めた電気を、牙から放つ。' },
  { number: 'C06', id: 'kyoshoku_c06', name: '偶像のホロドール', tier: 'Normal', description: '舞台衣装の人形の映像。声援で奮い立ち、客席を指さして標的を選ぶ。' },
  { number: 'C07', id: 'kyoshoku_c07', name: '生体清掃ロボ', tier: 'Normal', description: '生き物を汚れと見なす掃除機。仲間の汚れは拭き取り、こちらは吸い込もうとする。' },
  { number: 'C08', id: 'kyoshoku_c08', name: '改札の番人', tier: 'Normal', description: '電車の来ない駅で、今も改札を守っている。切符の無い者は、通さない。' },
  { number: 'C09', id: 'kyoshoku_c09', name: '着信怨霊', tier: 'Normal', description: '捨てられた携帯端末に宿ったもの。3 回鳴って襲い、仲間が減るほど、着信音が大きくなる。' },
  { number: 'C10', id: 'kyoshoku_c10', name: '監視蜘蛛', tier: 'Normal', description: '監視カメラを背負った蜘蛛。見つけた相手から、目を離さない。' },
  { number: 'C11', id: 'kyoshoku_c11', name: '車掌人形', tier: 'Normal', description: '終電を告げ続ける人形。笛が鳴ると、足が止まる。' },
  { number: 'C12', id: 'kyoshoku_c12', name: '誘頭蛾', tier: 'Normal', charge: true, description: '「ゆうとうが」と読む。人を誘う蛾。ついて行った者は、帰ってこない。' },
  { number: 'C13', id: 'kyoshoku_c13', name: 'メモリートレーダー', tier: 'Normal', description: '記憶を買い取る商人。値を付けられた力は、もう自分の物ではない。' },
  { number: 'C14', id: 'kyoshoku_c14', name: '狂運スロット', tier: 'Normal', description: '店の外へ歩き出たスロット台。絵柄が 1 つずつ止まり、3 つそろうと大当たりになる。' },
  { number: 'C15', id: 'kyoshoku_c15', name: '義手無限コレクター', tier: 'Normal', description: '義手を集める収集家。背中の腕は、まだ増え続けている。' },
  { number: 'C16', id: 'kyoshoku_c16', name: '暴走迎車デッドヘッド', tier: 'Elite', description: '表示板は、いつも「迎車」。標的にした相手を、必ず迎えに来る。' },
  { number: 'C17', id: 'kyoshoku_c17', name: '音狂兵器ハウル', tier: 'Elite', charge: true, description: '音に狂った兵器。アンプに電気を回し、次の一声を大きくする。' },
  { number: 'C18', id: 'kyoshoku_c18', name: '廃モールの警備隊長', tier: 'Elite', description: '閉店した店を、今も守る隊長。部下がいる限り、退かない。' },
  { number: 'C19', id: 'kyoshoku_c19', name: '汚濁龍スラッジ', tier: 'Elite', charge: true, description: '太い管が首と胴になった龍。汚れた水を呑んで、傷をふさぐ。' },
  { number: 'C20', id: 'kyoshoku_c20', name: '広告塔の女王ルージュ', tier: 'Boss', description: '街じゅうの広告に映る女王。目が合った者には、口紅の跡が残る。' },
  { number: 'C21', id: 'kyoshoku_c21', name: '管制AIオルドクス', tier: 'Boss', description: '止まった街を、今も管制し続けている。青の間は進め、赤の間は動くな。' },
  { number: 'C22', id: 'kyoshoku_c22', name: '中枢全脳ダイナモ', tier: 'Boss', charge: true, description: '街の脳。しわの間を電気が走り、その下で発電機が回っている。' },
]

const BY_ID: ReadonlyMap<string, KyoshokuFoe> = new Map(KYOSHOKU_FOES.map(foe => [foe.id, foe]))
export const kyoshokuFoe = (id: string | null | undefined): KyoshokuFoe | undefined => id ? BY_ID.get(id) : undefined

/** 帯電を使う敵か。カタログの値（usesCharge）があれば、それに従う。無ければ、この表で決める。 */
export const usesCharge = (enemy: Pick<EnemyCatalogEntryDto, 'id' | 'usesCharge'> | null | undefined): boolean =>
  enemy ? enemy.usesCharge ?? kyoshokuFoe(enemy.id)?.charge === true : false

/** カタログに無い間の、図鑑と確認用の画面に出す仮の項目（今はカタログに22体とも載るので、通常は使われない）。分からない数は 0・空のまま。 */
const standIn = (foe: KyoshokuFoe): EnemyCatalogEntryDto => ({
  id: foe.id, name: foe.name, imageId: foe.id, hp: 0, initialMoveId: '', heightTier: foe.tier === 'Boss' ? 9 : foe.tier === 'Elite' ? 7 : 5,
  deck: null, openingActions: [], layers: [], patterns: [KYOSHOKU_PATTERN], encounters: ['enc_city_stand_in'], tier: foe.tier, description: foe.description, tacticalSkill: null, ultimateSkill: null,
})

/**
 * 仮の項目を足すか: 開発サーバーだけ。共有用・本番では、カタログに無い敵は出さない（出会えない相手が、図鑑に並んでしまう）。
 * 画面のテスト（Vitest）でも足さない（テストは、自分で用意したカタログだけを見る。補う働きは kyoshokuFoes.test.ts で確かめる）。
 */
export const FOE_STAND_INS: boolean = import.meta.env.DEV && import.meta.env.MODE !== 'test'

/** カタログに、まだ無い 22 体を仮の項目で補う。載っている敵には触らない。補う物が無ければ、元の物をそのまま返す。 */
export function withKyoshokuFoes(catalog: Readonly<Record<string, EnemyCatalogEntryDto>> | null, enabled: boolean = FOE_STAND_INS): Readonly<Record<string, EnemyCatalogEntryDto>> | null {
  if (!enabled || !catalog) return catalog
  const missing = KYOSHOKU_FOES.filter(foe => !Object.hasOwn(catalog, foe.id))
  return missing.length === 0 ? catalog : { ...catalog, ...Object.fromEntries(missing.map(foe => [foe.id, standIn(foe)])) }
}

/** 図鑑に並べる敵の ID に、まだ無い 22 体を足す（1 体だけを見せる頁 = 管理画面のプレビューには、足さない）。 */
export function withKyoshokuIds(ids: readonly string[], enabled: boolean = FOE_STAND_INS): readonly string[] {
  if (!enabled || ids.length < 2) return ids
  const missing = KYOSHOKU_FOES.filter(foe => !ids.includes(foe.id)).map(foe => foe.id)
  return missing.length === 0 ? ids : [...ids, ...missing]
}

/**
 * 図鑑の「出会った敵」に、まだ無い 22 体を足す。今いる敵の全部に出会っている時だけ（開発サーバーの test アカウント = 図鑑が最初から全部開いて見える）。
 * それ以外の人には、黒い影で並ぶ。
 */
export function withKyoshokuMet(met: readonly string[], known: readonly string[], enabled: boolean = FOE_STAND_INS): readonly string[] {
  const seen = new Set(met)
  return known.length > 0 && known.every(id => seen.has(id)) ? [...new Set([...met, ...withKyoshokuIds(known, enabled)])] : met
}
