import { expect, test, type Locator, type Page } from '@playwright/test'
import { menuOf, signUp, watchFailures } from './v2'

/**
 * 新しい画面（v2）の図鑑「ユニット」とキャラクター選択の並び。従来の画面の character-layout.e2e.ts と同じ役目を、ふだんの画面で確かめる
 * （2026-12-28〜。統合のたびに流す必須の一覧 tools/e2e-core.txt には、こちらを入れる）:
 * 全員が決まった順に、巻かなくても見える。誰を選んでも右の頁は同じ枠で、能力値と 4 つの欄（特性・クラス特性・戦技・奥義）が窓の中に収まる。
 */
const CAST = [
  ['ストライカー', ['セラ', 'シオン', 'カイン']],
  ['ガーディアン', ['ミレイユ', 'シルヴィ', 'バルド']],
  ['タクティシャン', ['ユノ', 'テオ', 'アルル']],
  ['エンハンサー', ['リラ', 'セレス', 'リリス']],
] as const
const KINDS = ['特性', 'クラス特性', '戦技', '奥義']

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number }

/** 棚: クラスごとに決まった順で並び、12 人とも巻かなくても見える（旧: 3 人目が見える）。 */
async function expectCast(shelf: Locator) {
  for (const [klass, names] of CAST) {
    const tiles = shelf.getByRole('group', { name: klass, exact: true }).locator('.kv-tile')
    await expect.poll(() => tiles.evaluateAll(items => items.map(item => item.getAttribute('aria-label'))), { message: `${klass}の並び` })
      .toEqual(names.map(name => expect.stringContaining(name)))
  }
  const tiles = shelf.locator('.kv-tile')
  await expect(tiles).toHaveCount(12)
  for (const tile of await tiles.all()) await expect(tile).toBeInViewport({ ratio: 0.99 })
}

/** 右の頁: 能力値の 5 つが 1 列、4 つの欄が同じ幅で 2 つずつそろい、どれも窓（と、あれば下のボタン）の中に収まる。返すのは、窓の枠。 */
async function expectPage(window: Locator, floor?: Locator): Promise<Box> {
  await expect(window.locator('.kv-ability')).toHaveCount(4)
  const measured = await window.evaluate(node => {
    const box = (element: Element) => {
      const { left, top, right, bottom, width, height } = element.getBoundingClientRect()
      return { left, top, right, bottom, width, height }
    }
    return {
      frame: box(node),
      name: box(node.querySelector('.kv-select__name')!),
      klass: box(node.querySelector('.kv-select__class')!),
      stats: [...node.querySelectorAll('.kv-statline > div')].map(box),
      abilities: [...node.querySelectorAll('.kv-ability')].map(ability => ({ kind: ability.querySelector('.kv-ability__kind')?.textContent ?? '', ...box(ability) })),
    }
  })
  const { frame, name, klass, stats, abilities } = measured
  const bottom = floor ? (await floor.boundingBox())!.y : frame.bottom
  // 名前とクラス名は 1 行に並び、重ならない。
  expect(klass.left).toBeGreaterThanOrEqual(name.left)
  expect(klass.right).toBeLessThanOrEqual(frame.right + 1)
  expect(Math.abs((klass.top + klass.bottom) / 2 - (name.top + name.bottom) / 2)).toBeLessThanOrEqual(name.height / 2)
  expect(stats).toHaveLength(5)
  for (const stat of stats) {
    expect(Math.abs(stat.top - stats[0].top)).toBeLessThanOrEqual(1)
    expect(stat.right).toBeLessThanOrEqual(frame.right + 1)
  }
  expect(abilities.map(ability => ability.kind)).toEqual(KINDS)
  for (const [left, right] of [[abilities[0], abilities[1]], [abilities[2], abilities[3]]]) {
    expect(Math.abs(left.top - right.top)).toBeLessThanOrEqual(1)
    expect(Math.abs(left.bottom - right.bottom)).toBeLessThanOrEqual(1)
    expect(left.right).toBeLessThanOrEqual(right.left)
  }
  for (const ability of abilities) {
    expect(Math.abs(ability.width - abilities[0].width)).toBeLessThanOrEqual(1)
    expect(ability.top).toBeGreaterThanOrEqual(stats[0].bottom - 1)
    expect(ability.left).toBeGreaterThanOrEqual(frame.left)
    expect(ability.right).toBeLessThanOrEqual(frame.right + 1)
    expect(ability.bottom).toBeLessThanOrEqual(bottom + 1)
  }
  return frame
}

/** 1 人目と 3 人目を見比べる: 見ている人が替わっても、窓の枠は動かない。クラス特性は、欄として名前まで出る。 */
async function expectSameFrame(page: Page, shelf: Locator, window: Locator, floor?: Locator) {
  await expect(window.locator('.kv-select__name')).toContainText('セラ')
  await expect(window.locator('.kv-ability').nth(1)).toContainText('先駆け')
  const first = await expectPage(window, floor)
  await shelf.getByRole('button', { name: /カイン/ }).click()
  await expect(window.locator('.kv-select__name')).toContainText('カイン')
  const third = await expectPage(window, floor)
  for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(third[side] - first[side]), `窓の${side}`).toBeLessThanOrEqual(1)
  await page.mouse.move(0, 0)
}

test('the pixel-fantasy archive and character select list everyone in order, and each page fits its window', async ({ page }) => {
  const failures = watchFailures(page)
  await signUp(page, 'roster')
  const menu = menuOf(page)

  // 図鑑: 8 つのタブ（2026-12-28 に「用語」が増えた）が 1 行に並び、最初はユニット。
  await menu.getByRole('button', { name: /^図鑑/ }).click()
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(8)
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
  await expect(tabs.first()).toContainText('ユニット')
  const tabTops = await tabs.evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().top)))
  expect(new Set(tabTops).size, `タブの上の端 ${tabTops.join('・')}`).toBe(1)
  for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 0.99 })
  const units = page.getByRole('navigation', { name: 'ユニット', exact: true })
  await expectCast(units)
  await expectSameFrame(page, units, page.locator('.kv-people__page'))

  // キャラクター選択: 同じ並び。4 つの欄は「ゲームを開始する」より上に収まる。
  await page.getByRole('button', { name: '戻る', exact: true }).click()
  await menu.getByRole('button', { name: /^新しい旅/ }).click()
  const start = page.getByRole('button', { name: 'ゲームを開始する' })
  await expect(start).toBeEnabled({ timeout: 15_000 })
  const heroes = page.getByRole('navigation', { name: 'キャラクター', exact: true })
  await expectCast(heroes)
  await expectSameFrame(page, heroes, page.locator('.kv-select__detail'), start)
  await expect(start).toBeInViewport({ ratio: 0.99 })

  expect(failures).toEqual([])
})
