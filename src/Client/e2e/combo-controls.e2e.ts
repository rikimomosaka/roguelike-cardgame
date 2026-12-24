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
  await page.goto('/?ui=v1')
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

// コンボ、ゲージ、戦技・奥義の順に並び、プレイ履歴は左下に独立する。
test('combo above the gauge, skills side by side below it, and controls avoid hand and turn end', async ({ page }) => {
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

  // 上から コンボ表示 → ゲージ → 戦技（左）・奥義（右）。戦技と奥義は同じ高さで横に並ぶ。
  expect(tacticalBox.x + tacticalBox.width).toBeLessThanOrEqual(ultimateBox.x)
  expect(tacticalBox.y).toBeCloseTo(ultimateBox.y, 1)
  expect(comboBox.y + comboBox.height).toBeLessThanOrEqual(gaugeBox.y)
  expect(gaugeBox.y + gaugeBox.height).toBeLessThanOrEqual(tacticalBox.y)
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
  expect(gaugeBox.x + gaugeBox.width / 2).toBeCloseTo(comboBox.x + comboBox.width / 2, 3)
  expect(overlaps(controlsBox, handBox)).toBe(false)
  expect(overlaps(controlsBox, endTurnBox)).toBe(false)

  const [currentComboBox, maxComboBox, nextBox] = await Promise.all([
    box(combo.locator('.battle__combo-current')),
    box(combo.locator('.battle__combo-max')),
    box(combo.locator('.battle__combo-next')),
  ])
  // 中央の数の下に、最大値と次のコストを左右に分けて並べる。
  await expect(combo.locator('.battle__combo-max')).toHaveText('MAX 6')
  await expect(combo.locator('.battle__combo-next b')).toHaveText('3')
  expect(Math.abs(currentComboBox.x + currentComboBox.width / 2 - (comboBox.x + comboBox.width / 2)))
    .toBeLessThanOrEqual(2)
  expect(maxComboBox.x).toBeGreaterThanOrEqual(comboBox.x)
  expect(maxComboBox.x + maxComboBox.width).toBeLessThan(nextBox.x)
  expect(nextBox.x + nextBox.width).toBeLessThanOrEqual(comboBox.x + comboBox.width)
  expect(maxComboBox.y).toBeCloseTo(nextBox.y, 1)
  expect(maxComboBox.y).toBeGreaterThan(currentComboBox.y + currentComboBox.height / 2)
  expect(maxComboBox.y + maxComboBox.height).toBeLessThanOrEqual(gaugeBox.y)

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

test('LOG shows the saved action count without moving combo or skill controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await mountFixture(page)

  const controls = page.locator('.battle__combo-controls')
  const emptyHistory = page.getByRole('button', { name: 'LOG', exact: true })
  await expect(emptyHistory).toBeVisible()
  await expect(emptyHistory).toHaveText('LOG')
  const emptyBox = await box(emptyHistory)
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

  // 現在は画面左下の独立したボタン。記録が増えても位置・大きさを変えない。
  const record = page.getByRole('button', { name: 'LOG（保存されたアクション1枚）' })
  await expect(record).toHaveAttribute('aria-haspopup', 'dialog')
  await expect(record.locator('b')).toHaveText('1')
  const recordBox = await box(record)
  expect(recordBox).toEqual(emptyBox)
  const controlsBox = await box(afterControls)
  expect(recordBox.x + recordBox.width).toBeLessThan(controlsBox.x)
  expect(recordBox.y).toBeGreaterThan(controlsBox.y + controlsBox.height)
  expect(overlaps(recordBox, await box(page.locator('[data-layout-obstacle="hand"]')))).toBe(false)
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
