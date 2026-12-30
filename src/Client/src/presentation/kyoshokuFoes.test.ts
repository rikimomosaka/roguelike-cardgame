// 虚飾の廃都の敵 22 体の対応表（名前・絵・図鑑の仮の項目）。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { EnemyCatalogEntryDto } from '../api/types'
import { actorMetrics, actorSheet } from './assets'
import { FOE_STAND_INS, KYOSHOKU_FOES, KYOSHOKU_PATTERN, kyoshokuFoe, usesCharge, withKyoshokuFoes, withKyoshokuIds, withKyoshokuMet } from './kyoshokuFoes'

const known = { id: 'kyoshoku_c01', name: 'サーバーの名前', imageId: 'kyoshoku_c01', hp: 30, initialMoveId: '', layers: [2], patterns: [], encounters: ['enc_city_early_a'], tier: 'Normal' } as unknown as EnemyCatalogEntryDto

describe('虚飾の廃都の敵 22 体', () => {
  it('番号は C01〜C22 の順。通常 15・強敵 4・ボス 3。名前は決まった物', () => {
    expect(KYOSHOKU_FOES.map(foe => foe.number)).toEqual(Array.from({ length: 22 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`))
    expect(['Normal', 'Elite', 'Boss'].map(tier => KYOSHOKU_FOES.filter(foe => foe.tier === tier).length)).toEqual([15, 4, 3])
    expect(new Set(KYOSHOKU_FOES.map(foe => foe.id)).size).toBe(22)
    expect(KYOSHOKU_FOES.map(foe => foe.name)).toEqual([
      'ネオンドローン', '自動犯罪機', 'ゴーストップ', '巡回する鉄猟犬', 'ボルトヴァイパー', '偶像のホロドール', '生体清掃ロボ', '改札の番人', '着信怨霊', '監視蜘蛛', '車掌人形',
      '誘頭蛾', 'メモリートレーダー', '狂運スロット', '義手無限コレクター', '暴走迎車デッドヘッド', '音狂兵器ハウル', '廃モールの警備隊長', '汚濁龍スラッジ', '広告塔の女王ルージュ', '管制AIオルドクス', '中枢全脳ダイナモ',
    ])
    // 誘頭蛾は「人を誘う蛾」。頭が誘蛾灯だとは書かない。
    expect(kyoshokuFoe('kyoshoku_c12')?.description).toContain('人を誘う蛾')
    expect(kyoshokuFoe('kyoshoku_c12')?.description).not.toContain('誘蛾灯')
  })

  it('どの敵にも、128×128 のままの絵（原画と表示用）がある。体の寸法も分かる', () => {
    for (const { id } of KYOSHOKU_FOES) {
      expect(actorSheet('enemies', id), id).toContain(`/assets/actors/enemies/${id}/stand.png`)
      expect(actorMetrics('enemies', id), id).toBeTruthy()
      for (const file of [join('public', 'assets', 'actors', 'enemies', id, 'stand.png'), join('..', '..', 'art', 'source', 'actors', 'enemies', `${id}.png`)]) {
        expect(existsSync(file), file).toBe(true)
        const png = readFileSync(file)
        expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([128, 128])
      }
    }
  })

  it('稲妻の印が付くのは、帯電を使う 6 体。サーバーの値があれば、それに従う', () => {
    expect(KYOSHOKU_FOES.filter(foe => usesCharge(foe)).map(foe => foe.number)).toEqual(['C04', 'C05', 'C12', 'C17', 'C19', 'C22'])
    expect(usesCharge({ id: 'kyoshoku_c04', usesCharge: false })).toBe(false)
    expect(usesCharge({ id: 'jaw_worm', usesCharge: true })).toBe(true)
    expect(usesCharge({ id: 'jaw_worm' })).toBe(false)
    expect(usesCharge(null)).toBe(false)
  })

  it('カタログに無い敵だけを、仮の項目で補う。載っている敵には触らない', () => {
    const filled = withKyoshokuFoes({ kyoshoku_c01: known }, true)!
    expect(Object.keys(filled)).toHaveLength(22)
    expect(filled.kyoshoku_c01).toBe(known)
    expect(filled.kyoshoku_c14).toMatchObject({ name: '狂運スロット', tier: 'Normal', patterns: [KYOSHOKU_PATTERN], deck: null, tacticalSkill: null, ultimateSkill: null })
    expect(withKyoshokuIds(['jaw_worm', 'kyoshoku_c01'], true)).toHaveLength(23)
    // 全部載っていれば、元の物をそのまま返す。
    expect(withKyoshokuFoes(filled, true)).toBe(filled)
  })

  it('図鑑: 1 体だけの頁（管理画面のプレビュー）には足さない。今いる敵の全部に出会っている人にだけ、22 体も開いて見せる', () => {
    expect(withKyoshokuIds(['jaw_worm'], true)).toEqual(['jaw_worm'])
    expect(withKyoshokuMet(['jaw_worm'], ['jaw_worm'], true)).toEqual(['jaw_worm'])
    expect(withKyoshokuMet(['jaw_worm', 'red_louse'], ['jaw_worm', 'red_louse'], true)).toHaveLength(24)
    expect(withKyoshokuMet(['jaw_worm'], ['jaw_worm', 'red_louse'], true)).toEqual(['jaw_worm'])
    expect(withKyoshokuMet([], [], true)).toEqual([])
    expect(withKyoshokuMet(['jaw_worm', 'red_louse'], ['jaw_worm', 'red_louse'], false)).toEqual(['jaw_worm', 'red_louse'])
  })

  it('補うのは開発サーバーだけ（本番・共有用・画面のテストでは、カタログのまま）', () => {
    expect(FOE_STAND_INS).toBe(false)
    const catalog = { kyoshoku_c01: known }
    expect(withKyoshokuFoes(catalog, false)).toBe(catalog)
    expect(withKyoshokuIds(['jaw_worm'], false)).toEqual(['jaw_worm'])
  })
})
