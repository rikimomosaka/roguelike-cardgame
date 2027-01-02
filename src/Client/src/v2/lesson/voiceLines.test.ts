// チュートリアルの声の対応表（ステップ ID → ファイル）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VOICE_DIR, VOICE_LINES, voiceSrc } from './voiceLines'

const folder = resolve(process.cwd(), 'public', VOICE_DIR.replace(/^\//, ''))
const numbers = [...VOICE_LINES.values()]
// MP3 は Git 管理外。1 件でもあれば、一部の欠落も含めて全件を検査する。
const files = existsSync(folder) ? readdirSync(folder) : []
const hasVoice = files.some(file => /\.mp3$/i.test(file))

describe('声の対応表', () => {
  it('78 件あり、番号は 001〜078 が 1 つずつ（同じファイルを 2 つの台詞に使わない）', () => {
    expect(VOICE_LINES.size).toBe(78)
    expect(numbers).toEqual(Array.from({ length: 78 }, (_, index) => String(index + 1).padStart(3, '0')))
    expect(new Set(numbers).size).toBe(78)
  })

  it('指示書の表のとおりに並んでいる（区切りになる所）', () => {
    const at = (step: string) => VOICE_LINES.get(step)
    expect([at('offer'), at('later'), at('0-1'), at('today'), at('map-move'), at('0-4')]).toEqual(['001', '002', '003', '006', '011', '012'])
    expect([at('1-1'), at('1-18'), at('2-1'), at('2-10a'), at('2-10'), at('2-18b')]).toEqual(['013', '031', '032', '040', '041', '047'])
    expect([at('3-0a'), at('3-2'), at('3-4'), at('3-7'), at('4-1'), at('4-2a')]).toEqual(['048', '050', '051', '054', '055', '056'])
    expect([at('reward-loot-1'), at('reward-end'), at('4-4'), at('4-5')]).toEqual(['057', '066', '067', '068'])
    expect([at('notnow-relic'), at('notnow-leave'), at('react-auto'), at('react-shout')]).toEqual(['069', '073', '074', '078'])
  })

  it.runIf(hasVoice)('どの番号にも、声のファイルがある。表に無いファイルは置いていない', () => {
    expect(files.sort()).toEqual(numbers.map(number => `${number}.mp3`))
  })

  it.runIf(hasVoice)('ファイルは、どれも中身のある MP3', () => {
    for (const number of numbers) {
      const file = readFileSync(resolve(folder, `${number}.mp3`))
      expect(file.length, number).toBeGreaterThan(4000)
      // MPEG 音声のフレームの始まり（11 ビットの同期）か、ID3 の札。
      const framed = file[0] === 0xff && (file[1] & 0xe0) === 0xe0
      expect(framed || file.subarray(0, 3).toString('latin1') === 'ID3', number).toBe(true)
    }
  })

  it('ファイルの場所は、番号から決まる。表に無い台詞は null（声なし）', () => {
    expect(voiceSrc('0-2')).toBe('/audio/tutorial/004.mp3')
    expect(voiceSrc('react-shout')).toBe('/audio/tutorial/078.mp3')
    expect(voiceSrc('1-17b')).toBeNull()
    expect(voiceSrc('1-2b')).toBeNull()
    expect(voiceSrc(undefined)).toBeNull()
    expect(voiceSrc(null)).toBeNull()
  })
})

describe('配る版（本番ビルド）', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('表は空で、どの台詞も声なし（声のファイルを入れていないので、読みにも行かない）。先に読む声も無い', async () => {
    vi.stubEnv('DEV', false)
    vi.resetModules()
    const lines = await import('./voiceLines')
    expect(lines.VOICE_LINES.size).toBe(0)
    for (const step of VOICE_LINES.keys()) expect(lines.voiceSrc(step), step).toBeNull()
    const ahead = await import('./voiceAhead')
    expect(ahead.FIRST_VOICE).toBeUndefined()
    expect(ahead.voiceAfter('0-1')).toBeNull()
  })
})
