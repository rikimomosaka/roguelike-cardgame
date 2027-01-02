// @vitest-environment node
// 録った声（チュートリアルの台詞）を、配る版に入れない（devOnlyPublic.ts）。小さな仮のプロジェクトを、本物の vite でビルドして確かめる。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'
import { DEV_ONLY_PUBLIC, copyPublic, isDevOnly, leaveOutDevOnlyPublic, recordedAudioIn } from './devOnlyPublic'

const here = path.dirname(fileURLToPath(import.meta.url))
const made: string[] = []

/** 仮のプロジェクト。files = 場所 → 中身。 */
function project(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rcg-dev-only-'))
  made.push(root)
  for (const [file, text] of Object.entries({ 'index.html': '<!doctype html><script type="module" src="/main.js"></script>', 'main.js': 'console.log("ok")', ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  return root
}
const list = (dir: string, under = ''): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? list(path.join(dir, entry.name), `${under}${entry.name}/`) : [`${under}${entry.name}`]).sort()
const produce = (root: string) => build({ root, configFile: false, logLevel: 'silent', plugins: [leaveOutDevOnlyPublic()] })

afterAll(() => { for (const root of made) fs.rmSync(root, { recursive: true, force: true }) })

describe('開発版だけの物', () => {
  it('チュートリアルの声のフォルダーと、その下だけ。似た名前の場所・ほかの音は、配る', () => {
    expect(DEV_ONLY_PUBLIC).toEqual(['audio/tutorial'])
    expect(isDevOnly('audio/tutorial')).toBe(true)
    expect(isDevOnly('audio/tutorial/001.mp3')).toBe(true)
    expect(isDevOnly('audio\\tutorial\\078.mp3')).toBe(true)
    expect(isDevOnly('/Audio/Tutorial/001.MP3')).toBe(true)
    expect(isDevOnly('audio/crystal-b.js')).toBe(false)
    expect(isDevOnly('audio/tutorial-notes.txt')).toBe(false)
    expect(isDevOnly('art/audio/tutorial/001.png')).toBe(false)
  })

  it('手元の声の有無にかかわらず、public の開発版専用の場所以外に録った音は無い', () => {
    const recorded = recordedAudioIn(path.join(here, 'public'))
    expect(recorded.filter(file => !isDevOnly(file))).toEqual([])
  })

  it('写す時に、開発版だけの物をとばす（フォルダーも作らない）', () => {
    const root = project({ 'public/audio/tutorial/001.mp3': 'voice', 'public/audio/crystal-b.js': 'song', 'public/art/a.png': 'art' })
    const out = path.join(root, 'out')
    expect(copyPublic(path.join(root, 'public'), out).sort()).toEqual(['art/a.png', 'audio/crystal-b.js'])
    expect(list(out)).toEqual(['art/a.png', 'audio/crystal-b.js'])
    expect(fs.existsSync(path.join(out, 'audio', 'tutorial'))).toBe(false)
  })
})

describe('本番ビルド', () => {
  it('声のファイルが無い環境でも、配る音は合成用のコードだけ', async () => {
    const root = project({ 'public/audio/crystal-b.js': 'song' })
    await produce(root)
    const out = path.join(root, 'dist')
    expect(list(path.join(out, 'audio'))).toEqual(['crystal-b.js'])
    expect(recordedAudioIn(out)).toEqual([])
  })

  it('public のほかの物は今までどおり入り、声のファイルは入らない', async () => {
    const root = project({
      'public/audio/tutorial/001.mp3': 'voice', 'public/audio/tutorial/078.mp3': 'voice',
      'public/audio/crystal-b.js': 'song', 'public/favicon.svg': '<svg/>',
    })
    await produce(root)
    const files = list(path.join(root, 'dist'))
    expect(files).toContain('audio/crystal-b.js')
    expect(files).toContain('favicon.svg')
    expect(files).toContain('index.html')
    expect(files.filter(file => /tutorial|\.mp3$/.test(file))).toEqual([])
    expect(recordedAudioIn(path.join(root, 'dist'))).toEqual([])
  })

  it('前のビルドが残した声のファイルも、出力先に残らない（出力先は、毎回空にしてから書く）', async () => {
    const root = project({ 'public/audio/tutorial/001.mp3': 'voice', 'dist/audio/tutorial/001.mp3': 'old voice' })
    await produce(root)
    expect(recordedAudioIn(path.join(root, 'dist'))).toEqual([])
  })

  it('開発版だけの物の外に、録った音のファイルを置くと、ビルドが失敗する', async () => {
    const root = project({ 'public/audio/voice/hello.mp3': 'voice' })
    await expect(produce(root)).rejects.toThrow(/録った音のファイル.*audio\/voice\/hello\.mp3/)
  })
})
