import { expect, test } from '@playwright/test'
import { BGM_TRACKS, SE_CUES } from '../src/audio/audioManifest'

type Probe = Window & { starts?: Array<{ frames: number; loop: boolean; sample: number }> }

test('audio stays off until enabled, then plays BGM, SE and the fifteen B combo steps', async ({ page }) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/audio/')) requests.push(path)
  })
  await page.addInitScript(() => {
    const starts = (window as Probe).starts = [] as NonNullable<Probe['starts']>
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const buffer = this.buffer
      if (buffer) starts.push({
        frames: buffer.length,
        loop: this.loop,
        sample: buffer.getChannelData(0)[480],
      })
      start.apply(this, args)
    }
  })
  const starts = () => page.evaluate(() => (window as Probe).starts ?? [])
  await page.goto('/?dev=audio')
  await expect(page.getByRole('heading', { name: 'AUDIO LAB' })).toBeVisible()
  const grid = page.locator('.audio-lab__se-grid button')
  await expect(grid).toHaveCount(Object.keys(SE_CUES).length)
  const sound = page.getByRole('button', { name: '音の再生' })
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  const mapButton = page.locator('.audio-lab__button-grid button').filter({
    has: page.locator('small', { hasText: /^map$/ }),
  })
  await grid.first().click()
  await mapButton.click()
  expect(requests).toEqual([])
  expect(await starts()).toEqual([])
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await grid.filter({ hasText: /^cardDraw$/ }).click()
  await expect.poll(async () => (await starts()).some(x => x.loop && x.frames > 48000)).toBe(true)
  await expect.poll(async () => (await starts()).some(x => x.frames === 7680)).toBe(true)

  for (let combo = 1; combo <= 15; combo++) {
    await page.getByRole('button', { name: `コンボ${combo}を試聴`, exact: true }).click()
    await expect.poll(async () => (await starts()).filter(x => x.frames === 22080).length).toBe(combo)
  }
  const notes = (await starts()).filter(x => x.frames === 22080)
  expect(new Set(notes.map(x => x.sample)).size).toBe(15)
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  const count = (await starts()).length
  await grid.first().click()
  expect(await starts()).toHaveLength(count)
  expect(errors).toEqual([])
})

test('the production score renders every B sound in Chromium', async ({ page }) => {
  await page.goto('/?dev=audio')
  const keys = Array.from(new Set([
    ...Object.values(BGM_TRACKS).map(track => track.src),
    ...Object.values(SE_CUES).flatMap(variants => variants.map(variant => variant.src)),
  ])).map(src => src.slice('crystal:'.length))
  expect(keys).toHaveLength(66)
  const failed = await page.evaluate(async ids => {
    const worker = new Worker('/audio/crystal-b.js')
    const failed: string[] = []
    try {
      for (const id of ids) {
        const samples = await new Promise<Float32Array>((resolve, reject) => {
          worker.onerror = error => reject(new Error(error.message))
          worker.onmessage = event => resolve(event.data.samples)
          worker.postMessage(id)
        })
        if (!samples.some(x => Math.abs(x) > 0.01)
            || samples.some(x => !Number.isFinite(x) || Math.abs(x) > 1)) failed.push(id)
      }
    } finally {
      worker.terminate()
    }
    return failed
  }, keys)
  expect(failed).toEqual([])
})
