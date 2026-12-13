import { expect, test } from '@playwright/test'

type Box = { id: string; back: boolean; left: number; right: number; top: number; bottom: number }

function overlaps(a: Box, b: Box): boolean {
  // 1px 未満の接し方は重なりに数えない。
  return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
}

// 味方 8 体（主人公 4 人 + 呼んだユニット 4 体）が並んでも、HP・名前・状態の表示が互いに重ならない。
// ユニットの表示は主人公の HP バーより上の帯に収め（状態のアイコンが下端）、主人公と主人公の間に出す。
test('eight allies: heroes in front, units behind, and nobody’s HP / name / statuses overlap', async ({ page }) => {
  await page.route('**/api/v1/runs/current/battle', async route => {
    const state = await page.evaluate(async () => (await import('/e2e/ally-formation.fixture.tsx')).state)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state) })
  })

  await page.goto('/')
  await page.evaluate(async () => {
    const fixture = await import('/e2e/ally-formation.fixture.tsx')
    await fixture.mountAllyFormationFixture()
  })
  await page.waitForFunction(() => document.documentElement.dataset.allyFormationReady === 'true')
  const slots = page.locator('.battle__side--player > .battle__slot[data-occupied="1"]')
  await expect(slots).toHaveCount(8)
  await expect(page.locator('.battle__side--player .battle__slot--back')).toHaveCount(4)
  // 絵が出そろうまで待つ。
  await expect(page.locator('.battle__side--player .battle__slot--back .sprite').first()).toBeVisible()
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/ally-formation-eight.png' })

  const measured = await page.evaluate(() => {
    const box = (slot: Element, selector: string) => {
      const el = slot.querySelector(selector)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return {
        id: (slot as HTMLElement).dataset.actorId ?? '',
        back: slot.classList.contains('battle__slot--back'),
        left: r.left, right: r.right, top: r.top, bottom: r.bottom,
      }
    }
    const slotEls = [...document.querySelectorAll('.battle__side--player > .battle__slot[data-occupied="1"]')]
    // 状態のアイコンは、実際に見えている範囲（アイコンの絵）で測る。
    const buffIcons = (slot: Element) => [...slot.querySelectorAll('.status-buffs > *')].map(el => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    })
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      hp: slotEls.map(slot => box(slot, '.status-hp')!),
      names: slotEls.map(slot => box(slot, '.status-name')!),
      buffs: slotEls.map(slot => {
        const icons = buffIcons(slot)
        return {
          id: (slot as HTMLElement).dataset.actorId ?? '',
          back: slot.classList.contains('battle__slot--back'),
          count: icons.length,
          left: Math.min(...icons.map(i => i.left)), right: Math.max(...icons.map(i => i.right)),
          top: Math.min(...icons.map(i => i.top)), bottom: Math.max(...icons.map(i => i.bottom)),
          rows: new Set(icons.map(i => Math.round(i.top))).size,
        }
      }),
      zIndex: slotEls.map(slot => ({
        back: slot.classList.contains('battle__slot--back'),
        z: getComputedStyle(slot).zIndex,
      })),
    }
  })

  // 8 体ぶんの HP バー・名前・状態が、どれも画面の中にある。
  for (const b of [...measured.hp, ...measured.names, ...measured.buffs]) {
    expect(b.left, `${b.id} が画面の左に出ている`).toBeGreaterThanOrEqual(0)
    expect(b.right, `${b.id} が画面の右に出ている`).toBeLessThanOrEqual(measured.viewport.width)
  }

  // どの 2 体の表示（HP バー・名前・状態）も重ならない。
  const all: Box[] = [
    ...measured.hp.map(b => ({ ...b, id: `${b.id}:hp` })),
    ...measured.names.map(b => ({ ...b, id: `${b.id}:name` })),
    ...measured.buffs.map(b => ({ ...b, id: `${b.id}:buffs` })),
  ]
  const clashes: string[] = []
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]]
      if (a.id.split(':')[0] === b.id.split(':')[0]) continue   // 同じキャラの中は別の話
      if (overlaps(a, b)) clashes.push(`${a.id} × ${b.id}`)
    }
  }
  expect(clashes).toEqual([])

  // ユニットの状態は 1 行（2 行目にこぼれない）で、主人公の HP バーより上で終わる。
  const heroHpTop = Math.min(...measured.hp.filter(b => !b.back).map(b => b.top))
  for (const buffs of measured.buffs.filter(b => b.back)) {
    expect(buffs.count).toBe(5)
    expect(buffs.rows, `${buffs.id} の状態が 2 行になっている`).toBe(1)
    expect(buffs.bottom, `${buffs.id} の状態が主人公の HP バーにかぶる`).toBeLessThanOrEqual(heroHpTop + 1)
  }

  // 敵 4 体の表示（HP バー・名前・状態）は、右下の除外・捨札の山と重ならない（敵の側を中央へ寄せてある）。
  const enemySide = await page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    }
    const huds: { id: string; left: number; right: number; top: number; bottom: number }[] = []
    for (const slot of document.querySelectorAll<HTMLElement>('.battle__side--enemy > .battle__slot[data-occupied="1"]')) {
      for (const el of slot.querySelectorAll('.status-hp, .status-name, .status-buffs > *')) {
        huds.push({ id: slot.dataset.actorId ?? '', ...rect(el) })
      }
    }
    return {
      huds,
      piles: [...document.querySelectorAll('.pile--exhaust, .pile--discard')].map(rect),
      // 中央の操作（戦技・奥義・コンボ表示・ゲージ・プレイ履歴）。
      controls: [...document.querySelectorAll(
        '.battle__combo-controls [data-combo-skill], .battle__combo, .combo-gauge, .finisher-record-button')].map(rect),
    }
  })
  expect(new Set(enemySide.huds.map(h => h.id)).size).toBe(4)
  expect(enemySide.piles).toHaveLength(2)
  const pileClashes = enemySide.huds.filter(hud => enemySide.piles.some(pile =>
    hud.left < pile.right - 1 && pile.left < hud.right - 1 && hud.top < pile.bottom - 1 && pile.top < hud.bottom - 1))
  expect(pileClashes.map(hud => hud.id)).toEqual([])
  // 中央に近い敵の表示は、戦技・奥義などの中央の操作とも重ならない。
  expect(enemySide.controls.length).toBeGreaterThanOrEqual(4)
  const controlClashes = enemySide.huds.filter(hud => enemySide.controls.some(control =>
    hud.left < control.right + 2 && control.left < hud.right + 2 && hud.top < control.bottom + 2 && control.top < hud.bottom + 2))
  expect(controlClashes.map(hud => hud.id)).toEqual([])

  // 味方の側: 中央の操作・エナジーと、味方の表示が重ならない。エナジーは山札の真上。
  const playerSide = await page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    }
    const huds: { id: string; back: boolean; row2: boolean; left: number; right: number; top: number; bottom: number }[] = []
    for (const slot of document.querySelectorAll<HTMLElement>('.battle__side--player > .battle__slot[data-occupied="1"]')) {
      for (const el of slot.querySelectorAll('.status-hp, .status-name, .status-buffs > *')) {
        huds.push({ id: slot.dataset.actorId ?? '', back: slot.classList.contains('battle__slot--back'), row2: false, ...rect(el) })
      }
    }
    return {
      huds,
      energy: rect(document.querySelector('.energy')!),
      draw: rect(document.querySelector('.pile--draw')!),
      record: rect(document.querySelector('.finisher-record-button')!),
      controls: [...document.querySelectorAll(
        '.battle__combo-controls [data-combo-skill], .battle__combo, .combo-gauge, .finisher-record-button')].map(rect),
    }
  })
  const hits = (a: { left: number; right: number; top: number; bottom: number }, b: typeof a, pad = 0) =>
    a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad
  expect(playerSide.huds.filter(hud => hits(hud, playerSide.energy)).map(hud => hud.id)).toEqual([])
  expect(playerSide.huds.filter(hud => playerSide.controls.some(control => hits(hud, control, 2))).map(hud => hud.id)).toEqual([])
  // エナジーは山札の真上（左右の中心がそろう）。
  expect(playerSide.energy.bottom).toBeLessThanOrEqual(playerSide.draw.top + 1)
  expect(Math.abs((playerSide.energy.left + playerSide.energy.right) / 2 - (playerSide.draw.left + playerSide.draw.right) / 2)).toBeLessThanOrEqual(14)
  // 中央の操作のいちばん下（プレイ履歴の下端）は、主人公の状態の 2 行目のあたりまで下げる。
  // ぴったり下端にそろえると手札のカードの下に隠れるので、手札の上端の手前（40px ほど上）で止めてある（room-run で手札と重ならないことを見る）。
  const heroBuffBottom = Math.max(...playerSide.huds.filter(hud => !hud.back).map(hud => hud.bottom))
  expect(playerSide.record.bottom).toBeLessThanOrEqual(heroBuffBottom + 2)
  expect(playerSide.record.bottom).toBeGreaterThanOrEqual(heroBuffBottom - 45)

  // 「行動」のボタンは頭上にあり、名前の欄にかぶらない（味方も敵と同じ。2026-12-10〜）。
  const replayButtons = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.battle__side--player > .battle__slot[data-occupied="1"]')].flatMap(slot => {
      const button = slot.querySelector('.status-replay-button')
      if (!button) return []
      const b = button.getBoundingClientRect()
      const hp = slot.querySelector('.status-hp')!.getBoundingClientRect()
      const name = slot.querySelector('.status-name')!.getBoundingClientRect()
      const ready = slot.querySelector('.status-readiness')?.getBoundingClientRect()
      const intent = slot.querySelector('.intent')?.getBoundingClientRect()
      return [{
        id: slot.dataset.actorId ?? '',
        back: slot.classList.contains('battle__slot--back'),
        hasIntent: !!intent,
        // 自分の行動予告と重ならない（主人公の「行動」と隣のユニットの予告の重なりは、まだ見ていない）。
        overIntent: !!intent && b.left < intent.right && intent.left < b.right && b.top < intent.bottom && intent.top < b.bottom,
        belowIntent: intent ? b.top - intent.bottom : 0,
        aboveHp: hp.top - b.bottom,
        nameWidth: name.width,
        overReadiness: !!ready && b.left < ready.right && ready.left < b.right && b.top < ready.bottom && ready.top < b.bottom,
      }]
    }))
  expect(replayButtons.length).toBeGreaterThanOrEqual(4)
  // どの 2 つの「行動」も重ならず、左上のパーティの帯（操作キャラの切り替え）にもかからない。
  const replayRects = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('.battle__side--player .status-replay-button')].map(el => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    }),
    partyBottom: Math.max(0, ...[...document.querySelectorAll('.battle-party__member')].map(el => el.getBoundingClientRect().bottom)),
  }))
  const rearTop = await page.locator(
    '.battle__slot--back .intent, .battle__slot--back .status-readiness',
  ).evaluateAll(nodes => Math.min(...nodes.map(node => node.getBoundingClientRect().top)))
  expect(rearTop, '後列の予告・準備状態がパーティの帯と重なる').toBeGreaterThan(replayRects.partyBottom)
  for (let i = 0; i < replayRects.buttons.length; i++) {
    expect(replayRects.buttons[i].top, '「行動」がパーティの帯にかぶる').toBeGreaterThanOrEqual(replayRects.partyBottom)
    for (let j = i + 1; j < replayRects.buttons.length; j++) {
      const [a, b] = [replayRects.buttons[i], replayRects.buttons[j]]
      expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, '「行動」どうしが重なる').toBe(false)
    }
  }
  for (const button of replayButtons) {
    expect(button.aboveHp, `${button.id} の「行動」が足元にある`).toBeGreaterThan(100)
    expect(button.nameWidth, `${button.id} の名前の欄が狭いまま`).toBeGreaterThanOrEqual(99)
    expect(button.overReadiness, `${button.id} の「行動」が「行動中…」にかぶる`).toBe(false)
    // 行動予告の窓にかぶらない（数が読めなくなる）。呼んだユニットの「行動」は、予告の窓のすぐ下に出す。
    expect(button.overIntent, `${button.id} の「行動」が行動予告にかぶる`).toBe(false)
    if (button.back) {
      expect(button.hasIntent, `${button.id} に行動予告が出ていない`).toBe(true)
      expect(button.belowIntent, `${button.id} の「行動」が行動予告の下に無い`).toBeGreaterThanOrEqual(0)
      expect(button.belowIntent, `${button.id} の「行動」が行動予告から離れている`).toBeLessThanOrEqual(8)
    }
  }
  expect(replayButtons.filter(button => button.back)).toHaveLength(4)

  // 前の列（主人公）は、いつも後ろの列の絵より手前の層（動いている間も変わらない）。
  for (const slot of measured.zIndex) {
    if (slot.back) expect(slot.z).toBe('auto')
    else expect(Number(slot.z)).toBeGreaterThan(0)
  }
})
