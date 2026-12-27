import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Rows, ViewSwitch } from './Listing'
import { setListView } from './listView'
import { blank, index, type Item } from './model'
import { pictureOf } from './pictures'

const PNG = 'data:image/png;base64,AAAA'
const original = (kind: string, id: string, fields: Record<string, unknown> = {}): Item =>
  ({ kind, id, document: { id, name: id, ...fields }, new: false, publish: false })
const art = (id: string, fields: Record<string, unknown> = {}): Item =>
  ({ ...blank('assets', id), document: { ...blank('assets', id).document, png: PNG, width: 106, height: 80, ...fields } })

afterEach(() => {
  setListView('image')
  window.developmentArt = undefined
})

describe('一覧に出す絵', () => {
  it('カードは、ゲームに出る絵を引く（カードの絵・全面の絵・持ち主の敵の絵）。絵の無いカードは null', () => {
    const none = index([])
    expect(pictureOf(original('cards', 'universal_basic_attack'), none)).toEqual(
      { src: '/assets/cards/art/universal_basic_attack.png', fit: 'cover', smooth: false })
    expect(pictureOf(original('cards', 'striker_sera_legend_crimson_heaven'), none)?.src)
      .toBe('/assets/cards/art-full/striker_sera_legend_crimson_heaven.png')
    // 敵の固有行動も、どの敵も使う共通行動も、持ち主の敵の絵で出す。
    expect(pictureOf(original('cards', 'enemy_act2_boss_charge'), none)?.src).toBe('/assets/cards/owners/enemy_act2_boss_charge.png')
    expect(pictureOf(original('cards', 'enemy_common_attack'), none)?.src).toBe('/assets/cards/owners/enemy_common_attack.png')
    expect(pictureOf(blank('cards', 'card_0001'), none)).toBeNull()
    expect(pictureOf(blank('cards', 'enemy_0001'), none)).toBeNull()
  })

  it('割り当てた素材は、今の下書きの物を出す（このページに残る反映済みの割り当ては使わない）', () => {
    const published = { 'cards/card_0001': 'published', 'cards/universal_basic_attack': 'published', 'events/event_0001': 'published' }
    window.developmentArt = published
    const docs = index([art('art_0001'), art('art_0002', { width: 480, height: 320 }), blank('assets', 'art_0003')])
    expect(pictureOf({ ...blank('cards', 'card_0001'), art: 'art_0001' }, docs)).toEqual({ src: PNG, fit: 'cover', smooth: false })
    // 大きい PNG は、にじませて縮める。
    expect(pictureOf({ ...blank('cards', 'card_0001'), art: 'art_0002' }, docs)?.smooth).toBe(true)
    // 割り当てを外した下書き・PNG がまだ無い素材は、組込の絵（無ければ「画像なし」）に戻る。
    expect(pictureOf(blank('cards', 'card_0001'), docs)).toBeNull()
    expect(pictureOf({ ...blank('cards', 'card_0001'), art: 'art_0003' }, docs)).toBeNull()
    expect(pictureOf(original('cards', 'universal_basic_attack'), docs)?.src).toBe('/assets/cards/art/universal_basic_attack.png')
    expect(pictureOf({ ...blank('events', 'event_0001'), art: 'art_0002' }, docs)).toEqual({ src: PNG, fit: 'cover', smooth: true })
    // 引いた後は、このページの割り当てを元に戻してある。
    expect(window.developmentArt).toBe(published)
  })

  it('イベントは場面の背景を引く。絵の無い新しいイベントは null', () => {
    const none = index([])
    // この画面だけの絵 → 借りている背景 → 同じ名前の背景。
    expect(pictureOf(original('events', 'forest_shrine'), none)?.src).toBe('/assets/v2/events/forest_shrine.png')
    expect(pictureOf(original('events', 'new_event', { backgroundId: 'catacombs' }), none)?.src).toBe('/assets/backgrounds/events/catacombs.png')
    expect(pictureOf(original('events', 'catacombs'), none)).toEqual({ src: '/assets/backgrounds/events/catacombs.png', fit: 'cover', smooth: true })
    expect(pictureOf(blank('events', 'event_0001'), none)).toBeNull()
    expect(pictureOf({ ...blank('events', 'event_0001'), document: { ...blank('events', 'event_0001').document, backgroundId: 'catacombs' } }, none)?.src)
      .toBe('/assets/backgrounds/events/catacombs.png')
  })

  it('素材は登録した PNG、試遊条件は主人公の顔絵。引き方の無い分類は null', () => {
    const none = index([])
    expect(pictureOf(art('art_0001'), none)).toEqual({ src: PNG, fit: 'contain', smooth: false })
    expect(pictureOf(art('art_0001', { width: 1024, height: 128 }), none)?.smooth).toBe(true)
    expect(pictureOf(blank('assets', 'art_0001'), none)).toBeNull()
    expect(pictureOf(blank('presets', 'trial_0001'), none)?.src).toBe('/assets/portraits/default.png')
    const shion = { ...blank('presets', 'trial_0001'), document: { ...blank('presets', 'trial_0001').document, hero: 'striker_shion' } }
    expect(pictureOf(shion, none)?.src).toBe('/assets/portraits/striker_shion.png')
    expect(pictureOf(original('relics', 'big_bag'), none)?.src).toBe('/assets/icons/relics/scholar_lens.png')
    expect(pictureOf(original('potions','ward_token'), none)?.src).toBe('/assets/icons/relics/honeycomb_stone.png')
    expect(pictureOf(original('medicines','arle_frost'), none)?.src).toBe('/assets/icons/potions/arle_frost.png')
    expect(pictureOf(blank('potions','potion_0001'), none)).toBeNull()
    expect(pictureOf(original('unknown','big_bag'),none)).toBeNull()
  })
})

describe('一覧の並び', () => {
  const card = { ...original('cards', 'universal_basic_attack'), document: { id: 'universal_basic_attack', name: '攻撃の基本' } }
  const draft = { ...blank('cards', 'card_0001'), document: { ...blank('cards', 'card_0001').document, name: '試作剣' } }
  const retired = { ...original('events', 'catacombs'), successor: 'forest_shrine' }
  const items = [card, draft, retired]
  const show = (open = vi.fn(), mixed = false) => {
    const view = render(<><ViewSwitch/><Rows items={items} selected="cards/card_0001" docs={index(items)} mixed={mixed} sub={i => 'ID ' + i.id} open={open}/></>)
    return { ...view, open, rows: view.container.querySelector('.rows')! }
  }

  it('開いた時は画像つき: 絵と名前のタイルを並べ、絵の無い文書は「画像なし」と出す', () => {
    const { rows, open } = show()
    expect(rows).toHaveAttribute('data-view', 'image')
    expect(screen.getByRole('button', { name: '画像' })).toHaveAttribute('aria-pressed', 'true')
    const tiles = [...rows.querySelectorAll('button.tile')]
    expect(tiles.map(tile => tile.textContent)).toEqual(['攻撃の基本ID universal_basic_attack', '画像なし試作剣ID card_0001', '廃止catacombsID catacombs'])
    expect(tiles.map(tile => tile.querySelector('img')?.getAttribute('src') ?? null)).toEqual(
      ['/assets/cards/art/universal_basic_attack.png', null, '/assets/backgrounds/events/catacombs.png'])
    expect(tiles.map(tile => tile.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(rows.querySelectorAll('.row')).toHaveLength(0)
    fireEvent.click(tiles[0])
    expect(open).toHaveBeenCalledWith('cards/universal_basic_attack')
  })

  it('読めなかった絵は「画像なし」に替える', () => {
    const { rows } = show()
    fireEvent.error(rows.querySelector('img')!)
    expect(rows.querySelector('button.tile')).toHaveTextContent('画像なし攻撃の基本')
    expect(rows.querySelectorAll('img')).toHaveLength(1)
  })

  it('「名前」に切り替えると、名前だけの行に戻る（絵は出さない）。「画像」で戻る', () => {
    const { rows, open } = show(vi.fn(), true)
    fireEvent.click(screen.getByRole('button', { name: '名前' }))
    expect(localStorage.getItem('rcg.admin.listView')).toBe('names')
    expect(rows).toHaveAttribute('data-view', 'names')
    expect(screen.getByRole('button', { name: '名前' })).toHaveAttribute('aria-pressed', 'true')
    expect(rows.querySelectorAll('img, .thumb, .tile')).toHaveLength(0)
    const lines = [...rows.querySelectorAll('button.row')]
    // 全分類から探している時は、分類の名前を添える。
    expect(lines.map(line => line.textContent)).toEqual(['攻撃の基本カード ID universal_basic_attack', '試作剣カード ID card_0001', '廃止catacombsイベント ID catacombs'])
    expect(lines.map(line => line.getAttribute('title'))).toEqual(['universal_basic_attack', 'card_0001', 'catacombs'])
    expect(lines[1]).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(lines[2])
    expect(open).toHaveBeenCalledWith('events/catacombs')
    fireEvent.click(screen.getByRole('button', { name: '画像' }))
    expect(rows.querySelectorAll('button.tile')).toHaveLength(3)
  })
})
