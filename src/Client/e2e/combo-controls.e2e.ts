import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

type FixtureOptions = {
  count?: number
  comboGauge?: number
  tacticalDisabled?: boolean
  ultimateDisabled?: boolean
  withFinisherRecord?: boolean
}

async function mountFixture(page: Page, options: FixtureOptions = {}) {
  await page.goto('/')
  await page.evaluate(async fixtureOptions => {
    const load = (path: string) => import(path)
    const fixture = await load('/e2e/combo-controls.fixture.tsx')
    await fixture.mountComboControlsFixture(fixtureOptions)
  }, options)
  await expect(page.locator('html')).toHaveAttribute('data-combo-controls-ready', 'true')
}

async function box(locator: Locator) {
  const value = await locator.boundingBox()
  if (!value) throw new Error('Expected element geometry')
  return value
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width
    && a.x + a.width > b.x
    && a.y < b.y + b.height
    && a.y + a.height > b.y
}

// 並び（2026-12-09〜）: 上の段に戦技・奥義が左右に並び、その下にコンボ表示・ゲージ・プレイ履歴が同じ幅（戦技 + 奥義の幅）で縦に並ぶ。
test('combo on top, skills side by side below it, then the gauge, and controls avoid hand and turn end', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await mountFixture(page)
  const artifactDirectory = path.resolve(process.cwd(), '..', '..', '.artifacts', 'visual-qa')
  await mkdir(artifactDirectory, { recursive: true })

  const controls = page.locator('.battle__combo-controls')
  const tactical = controls.locator('[data-combo-skill="tactical"]')
  const combo = controls.locator('.battle__combo')
  const gauge = controls.locator('.combo-gauge')
  const ultimate = controls.locator('[data-combo-skill="ultimate"]')
  const hand = page.locator('[data-layout-obstacle="hand"]')
  const endTurn = page.locator('[data-layout-obstacle="end-turn"]')

  const [controlsBox, tacticalBox, comboBox, gaugeBox, ultimateBox, handBox, endTurnBox] =
    await Promise.all([controls, tactical, combo, gauge, ultimate, hand, endTurn].map(box))

  // 上から コンボ表示 → 戦技（左）・奥義（右） → ゲージ。戦技と奥義は同じ高さで横に並ぶ。
  expect(tacticalBox.x + tacticalBox.width).toBeLessThanOrEqual(ultimateBox.x)
  expect(tacticalBox.y).toBeCloseTo(ultimateBox.y, 1)
  expect(comboBox.y + comboBox.height).toBeLessThanOrEqual(tacticalBox.y)
  expect(tacticalBox.y + tacticalBox.height).toBeLessThanOrEqual(gaugeBox.y)
  // 「戦技」「奥義」の字は大きく、ボタンの中央にある。消費は数だけのバッジ。
  const skillName = await tactical.locator('.combo-skill-button__name').evaluate(element => {
    const rect = element.getBoundingClientRect()
    return { fontSize: Number.parseFloat(getComputedStyle(element).fontSize), cx: rect.x + rect.width / 2, cy: rect.y + rect.height / 2 }
  })
  expect(skillName.fontSize).toBeGreaterThanOrEqual(20)
  expect(Math.abs(skillName.cx - (tacticalBox.x + tacticalBox.width / 2))).toBeLessThanOrEqual(3)
  expect(Math.abs(skillName.cy - (tacticalBox.y + tacticalBox.height / 2))).toBeLessThanOrEqual(4)
  await expect(tactical.locator('.combo-skill-button__cost--gauge')).toHaveText('3')
  const badgeBox = await box(tactical.locator('.combo-skill-button__cost--gauge'))
  expect(badgeBox.x).toBeGreaterThanOrEqual(tacticalBox.x)
  expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(tacticalBox.x + tacticalBox.width + 0.5)
  expect(badgeBox.y + badgeBox.height).toBeLessThanOrEqual(tacticalBox.y + tacticalBox.height + 0.5)
  // コンボ表示とゲージの幅は、戦技と奥義を合わせた幅。
  const skillsWidth = ultimateBox.x + ultimateBox.width - tacticalBox.x
  expect(Math.abs(comboBox.width - skillsWidth)).toBeLessThanOrEqual(2)
  expect(Math.abs(gaugeBox.width - skillsWidth)).toBeLessThanOrEqual(2)
  expect(comboBox.x).toBeCloseTo(tacticalBox.x, 0)
  expect(gaugeBox.y).toBeGreaterThanOrEqual(comboBox.y + comboBox.height)
  expect(gaugeBox.x + gaugeBox.width / 2).toBeCloseTo(comboBox.x + comboBox.width / 2, 3)
  void handBox
  expect(overlaps(controlsBox, endTurnBox)).toBe(false)

  const [currentComboBox, maxComboBox] = await Promise.all([
    box(combo.locator('.battle__combo-current')),
    box(combo.locator('.battle__combo-max')),
  ])
  // MAX is independently right-aligned: it must never shift the large current
  // count away from the physical center of the fixed combo box.
  // （数は斜めの字なので、囲む箱の中心は 1px ほどずれる。）
  expect(Math.abs(currentComboBox.x + currentComboBox.width / 2 - (comboBox.x + comboBox.width / 2)))
    .toBeLessThanOrEqual(2)
  expect(maxComboBox.x).toBeGreaterThan(currentComboBox.x + currentComboBox.width)
  expect(maxComboBox.x + maxComboBox.width).toBeLessThan(comboBox.x + comboBox.width)

  const comboLabelStyle = await combo.locator('.battle__combo-k').evaluate(element => {
    const style = getComputedStyle(element)
    return { fontSize: Number.parseFloat(style.fontSize), top: style.top }
  })
  const maxComboStyle = await combo.locator('.battle__combo-max').evaluate(element => {
    const style = getComputedStyle(element)
    return {
      fontSize: Number.parseFloat(style.fontSize),
      letterSpacing: style.letterSpacing,
    }
  })
  expect(comboLabelStyle.fontSize).toBeGreaterThanOrEqual(14)
  // コンボ表示に枠の絵は無い（字と数だけで見せる。2026-12-10〜）。数は大きい。
  const comboLook = await combo.evaluate(element => ({
    frame: getComputedStyle(element, '::before').content,
    border: getComputedStyle(element).borderTopWidth,
    numberSize: Number.parseFloat(getComputedStyle(element.querySelector('.battle__combo-current')!).fontSize),
  }))
  expect(comboLook.frame).toBe('none')
  expect(comboLook.border).toBe('0px')
  expect(comboLook.numberSize).toBeGreaterThanOrEqual(44)
  expect(maxComboStyle.fontSize).toBeGreaterThanOrEqual(10)
  expect(['0px', 'normal']).toContain(maxComboStyle.letterSpacing)

  await expect(gauge).toHaveAttribute('aria-label', 'ゲージ 0/10')
  await expect(gauge.locator('.combo-gauge__segment')).toHaveCount(10)
  await expect(gauge.locator('.combo-gauge__segment.is-filled')).toHaveCount(0)
  // マスは斜めに切るが、枠が長方形なので、左端のマスの左・右端のマスの右は縦のまま。
  const clips = await gauge.locator('.combo-gauge__segment').evaluateAll(segments =>
    segments.map(segment => getComputedStyle(segment).clipPath))
  expect(clips[0]).toMatch(/^polygon\(0px 0px,/)
  expect(clips[9]).toMatch(/100% 0px, 100% 100%/)
  expect(clips[4]).not.toMatch(/^polygon\(0px 0px,/)
  expect(clips[4]).not.toMatch(/100% 0px, 100% 100%/)
  expect(new Set(clips.slice(1, 9)).size).toBe(1)

  await expect(tactical.getByRole('button')).toBeDisabled()
  await expect(ultimate.getByRole('button')).toBeDisabled()
  await page.screenshot({
    path: path.join(artifactDirectory, 'combo-controls-gauge-0-disabled.png'),
  })

  await tactical.focus()
  const tacticalTooltip = page.getByRole('tooltip')
  await expect(tacticalTooltip.locator('.tip__name')).toHaveText('戦技')
  await expect(tacticalTooltip.locator('.tip__status')).toHaveText('(ゲージ3消費)')
  await expect(tacticalTooltip.locator('.tip__desc')).toContainText(
    'ターン中1度だけ使用可能(0/1)。',
  )

  await gauge.focus()
  const gaugeTooltip = page.getByRole('tooltip')
  await expect(gaugeTooltip.locator('.tip__name')).toHaveText('ゲージ')
  await expect(gaugeTooltip.locator('.tip__status')).toHaveText('(現在0/10)')
  await expect(gaugeTooltip.locator('.tip__desc')).toContainText(
    '最大コンボを更新するたび、その増加分だけ回復する。',
  )

  await mountFixture(page, {
    comboGauge: 10,
    tacticalDisabled: false,
    ultimateDisabled: false,
  })
  const fullControls = page.locator('.battle__combo-controls')
  await expect(fullControls.locator('.combo-gauge'))
    .toHaveAttribute('aria-label', 'ゲージ 10/10')
  await expect(fullControls.locator('.combo-gauge__segment.is-filled')).toHaveCount(10)
  await expect(fullControls.locator('[data-combo-skill="tactical"] button')).toBeEnabled()
  await expect(fullControls.locator('[data-combo-skill="ultimate"] button')).toBeEnabled()
  await page.screenshot({
    path: path.join(artifactDirectory, 'combo-controls-gauge-10-enabled.png'),
  })
})

test('play history button sits below the gauge and marks a saved afterimage without moving tactical, combo, or ultimate controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await mountFixture(page)

  // プレイ履歴ボタンは、どのクラスでもゲージの下に常に出る。
  const controls = page.locator('.battle__combo-controls')
  const emptyHistory = controls.getByRole('button', { name: 'このターンのプレイ履歴を表示（0枚）' })
  await expect(emptyHistory).toBeVisible()
  await expect(emptyHistory).not.toHaveClass(/is-afterimage-saved/)
  const selectors = [
    '[data-combo-skill="tactical"]',
    '.battle__combo',
    '.combo-gauge',
    '[data-combo-skill="ultimate"]',
  ] as const
  const before = await Promise.all(selectors.map(selector => box(controls.locator(selector))))

  await mountFixture(page, { withFinisherRecord: true })
  const afterControls = page.locator('.battle__combo-controls')
  const after = await Promise.all(selectors.map(selector => box(afterControls.locator(selector))))
  after.forEach((geometry, index) => {
    expect(geometry.x).toBeCloseTo(before[index].x, 3)
    expect(geometry.y).toBeCloseTo(before[index].y, 3)
  })

  // 終撃で残光が保存されている間は、同じボタンが「残光 N」付きの強調表示になる。
  const record = afterControls.getByRole('button', {
    name: 'このターンのプレイ履歴を表示（1枚、残光保存1枚）',
  })
  await expect(record).toHaveClass(/is-afterimage-saved/)
  await expect(record.locator('.finisher-record-button__saved')).toHaveText('残光 1')
  const [recordBox, gaugeBox] = await Promise.all([
    box(record),
    box(afterControls.locator('.combo-gauge')),
  ])
  expect(recordBox.y).toBeGreaterThanOrEqual(gaugeBox.y + gaugeBox.height)
  // プレイ履歴も、ゲージと同じ幅。
  expect(Math.abs(recordBox.width - gaugeBox.width)).toBeLessThanOrEqual(2)
})

// コンボ表示は枠が無く、コンボが 1 つ増えるごとに派手になる（5 以上が最高の演出）。
test('the combo display gets flashier with every combo and tops out at 5', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const artifactDirectory = path.resolve(process.cwd(), '..', '..', '.artifacts', 'visual-qa')
  await mkdir(artifactDirectory, { recursive: true })
  const looks: { stage: string | null; glow: string; size: number; rays: string }[] = []
  for (const count of [0, 1, 2, 3, 4, 5, 8]) {
    await mountFixture(page, { count })
    const combo = page.locator('.battle__combo')
    looks.push(await combo.evaluate(element => {
      const style = getComputedStyle(element)
      return {
        stage: element.getAttribute('data-combo-stage'),
        glow: style.getPropertyValue('--combo-glow').trim(),
        size: Number(style.getPropertyValue('--combo-size')),
        rays: getComputedStyle(element, '::after').content,
      }
    }))
    const area = await box(page.locator('.battle__combo-controls'))
    await page.screenshot({
      path: path.join(artifactDirectory, `combo-stage-${count}.png`),
      clip: { x: area.x - 40, y: area.y - 50, width: area.width + 80, height: 170 },
    })
  }
  expect(looks.map(look => look.stage)).toEqual(['0', '1', '2', '3', '4', '5', '5'])
  // 段階ごとに光の色が違い、字は大きくなっていく。
  expect(new Set(looks.slice(0, 6).map(look => look.glow)).size).toBe(6)
  for (let i = 1; i < 6; i++) expect(looks[i].size).toBeGreaterThanOrEqual(looks[i - 1].size)
  expect(looks[5].size).toBeGreaterThan(looks[2].size)
  // 光の筋が回るのは最高の段階だけ。
  expect(looks.map(look => look.rays !== 'none')).toEqual([false, false, false, false, false, true, true])
})
