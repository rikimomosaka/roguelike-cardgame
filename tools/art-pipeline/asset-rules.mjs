// 素材の種類ごとの規格と変換方法。docs/current-art-asset-spec.md §2 と一致させる。
// key は art/source/ と src/Client/public/assets/ の下の相対フォルダ。
//   mode: pixelize（縮小＋減色）/ actor（128×128 へ配置）/ hero（主人公のモーション一式）
//   fit:  contain（中身を切り出して枠内に収める）/ cover（はみ出しを切る）/ stretch（枠に合わせて伸縮）
//   w, h: キャンバス（ドット）。files で個別サイズを指定できる。
//   colors: 色数の上限
//   frames: 横並びのコマ数（素材ごとの <id>.json でも指定可）
// 素材ごとの例外は art/source/<key>/<id>.json に書く（mode, colors, frames, height, lift, fit など）。
export const RULES = [
  { key: 'backgrounds/battle', mode: 'pixelize', w: 640, h: 360, colors: 96, fit: 'cover' },
  { key: 'backgrounds/map', mode: 'pixelize', w: 640, h: 360, colors: 96, fit: 'cover' },
  { key: 'backgrounds/events', mode: 'pixelize', w: 480, h: 320, colors: 96, fit: 'cover' },

  // 採用済みの状態アイコンは原寸のまま。旧規格の3点だけ同名のJSONで縮小・減色を指定する。
  { key: 'icons/status', mode: 'native', w: 30, h: 30, colors: 24,
    files: { block: { w: 16, h: 16 }, on_hit: { w: 16, h: 16 }, status_unknown: { w: 16, h: 16 } } },
  { key: 'icons/intent', mode: 'native', w: 30, h: 30, colors: 27 },
  { key: 'icons/system', mode: 'native', w: 30, h: 30, colors: 27,
    files: { deck: { w: 16, h: 16 }, reward_gold: { w: 16, h: 16 } } },
  // 戦闘画面の大きいアイコン（山札・捨札・除外。64px 表示）。
  { key: 'icons/battle', mode: 'pixelize', w: 32, h: 32, colors: 24, fit: 'contain' },
  { key: 'icons/relics', mode: 'pixelize', w: 32, h: 32, colors: 24, fit: 'contain', margin: 1 },
  { key: 'icons/potions', mode: 'pixelize', w: 32, h: 32, colors: 24, fit: 'contain', margin: 1 },
  { key: 'icons/map', mode: 'pixelize', w: 32, h: 32, colors: 24, fit: 'contain', margin: 1 },
  // 場面の絵は複数枚を同じ枠に重ねる（焚き火の薪と炎）ので、余白を切らずに縮小する。
  { key: 'icons/scene', mode: 'pixelize', w: 48, h: 48, colors: 24, fit: 'stretch' },

  { key: 'cards/frames/affiliations', mode: 'pixelize', w: 112, h: 157, colors: 48, fit: 'stretch' },
  // 下辺の宝石と説明欄の透かしは横5コマ、強化・刻印は縦2コマ。
  { key: 'cards/frames/rarity', mode: 'native', colors: 24,
    files: { jewels: { w: 100, h: 10 }, sigils: { w: 100, h: 20 }, marks: { w: 15, h: 30 } } },
  // 種類の枠とイラストの窓は tools/art-pipeline/gen-card-type-frames.mjs がコードで描く（原寸）。
  { key: 'cards/frames/types', mode: 'native', w: 112, h: 157, colors: 48 },
  { key: 'cards/frames/masks', mode: 'native', w: 112, h: 157, colors: 4 },
  // レジェンダリーカードの枠（外の縁だけ。tools/art-pipeline/gen-legend-frames.mjs がコードで描く）。
  { key: 'cards/frames/legend', mode: 'native', w: 112, h: 157, colors: 16 },
  // レジェンダリーカードの全面の絵（カードと同じ 112×157。名前・説明文の下にも絵が続く）。
  { key: 'cards/art-full', mode: 'native', w: 112, h: 157, colors: 64 },
  // カードイラスト（カードの絵の枠いっぱい。種類ごとの窓で見える範囲はいちばん広い所で x11–94, y12–68。どの種類でも見えるのは中央の x28–77, y19–63）。
  { key: 'cards/art', mode: 'pixelize', w: 106, h: 80, colors: 64, fit: 'cover' },
  // カードの背面（112×157。tools/art-pipeline/gen-card-back.mjs がコードで描く）。
  { key: 'cards/back', mode: 'native', colors: 32, files: { default: { w: 112, h: 157 } } },
  { key: 'cards/frames/costs', mode: 'pixelize', w: 28, h: 28, colors: 16, fit: 'stretch' },

  { key: 'portraits', mode: 'pixelize', w: 120, h: 160, colors: 48, fit: 'cover' },

  { key: 'actors/enemies', mode: 'actor', w: 128, h: 128, colors: 32 },
  { key: 'actors/units', mode: 'actor', w: 128, h: 128, colors: 32 },
  { key: 'actors/heroes', mode: 'hero', w: 128, h: 128, colors: 32 },

  // nested: true は「キャラごとのフォルダ」を持つ種類。files でファイル名ごとのキャンバスを決める。
  {
    key: 'ui/heroes', nested: true, mode: 'pixelize', colors: 32, fit: 'stretch',
    files: {
      combo: { w: 56, h: 28 }, tactical: { w: 44, h: 28 }, ultimate: { w: 44, h: 28 }, ready: { w: 76, h: 32 },
      energy: { w: 36, h: 36 }, intent_plate: { w: 48, h: 16 },
    },
  },
  // 共通UIの枠（9 分割）。tools/art-pipeline/gen-ui-frames.mjs がコードで描く。
  {
    key: 'ui/common', mode: 'native', colors: 16,
    files: {
      panel: { w: 24, h: 24 }, box: { w: 12, h: 12 }, inset: { w: 12, h: 12 }, inset_active: { w: 12, h: 12 },
      button: { w: 16, h: 16 }, button_hover: { w: 16, h: 16 }, button_secondary: { w: 16, h: 16 },
      button_danger: { w: 16, h: 16 }, button_danger_hover: { w: 16, h: 16 },
      tooltip: { w: 12, h: 12 }, bar: { w: 6, h: 6 },
      node_current: { w: 34, h: 34 }, slot_round: { w: 18, h: 18 },
      ...Object.fromEntries(['default', 'past', 'far', 'next', 'next_hover', 'elite_next', 'rest_next', 'merchant_next', 'boss_far']
        .flatMap(state => [[`node_${state}`, { w: 28, h: 28 }], [`node_${state}_boss`, { w: 40, h: 40 }]])),
    },
  },
  {
    key: 'ui/enemy', mode: 'pixelize', colors: 32, fit: 'stretch',
    files: {
      intent_plate: { w: 48, h: 16 }, action_plate: { w: 64, h: 16 }, action_button: { w: 24, h: 12 }, energy: { w: 32, h: 32 },
      // 敵の行動を見ている間のコンボ・戦技・奥義（gen-hero-ui.mjs の ENEMY、2026-12-03）。
      combo: { w: 56, h: 28 }, tactical: { w: 44, h: 28 }, ultimate: { w: 44, h: 28 },
    },
  },
]

/** 戦闘キャラ共通キャンバスの基準。 */
export const ACTOR = { size: 128, footRow: 123, centerX: 64 }

/** 主人公モーションの標準（コマ数・時間・ループ）。character.json で上書きできる。 */
export const HERO_MOTIONS = {
  stand: { frames: 1, durationMs: 0, loop: false },
  idle: { frames: 8, durationMs: 1200, loop: true },
  attack: { frames: 6, durationMs: 600, loop: false },
  attack_alt: { frames: 6, durationMs: 600, loop: false },
  skill: { frames: 8, durationMs: 800, loop: false },
  guard: { frames: 6, durationMs: 720, loop: false },
  cast: { frames: 6, durationMs: 720, loop: false },
  // 静の位相で静止するときの 1 コマ（目を閉じた顔）。ループ扱いで止まって見える。
  still: { frames: 1, durationMs: 1000, loop: true },
  hurt: { frames: 4, durationMs: 400, loop: false },
  down: { frames: 6, durationMs: 720, loop: false },
}
