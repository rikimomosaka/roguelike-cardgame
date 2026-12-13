import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BGM_TRACKS, SE_CUES, selectSe } from './audioManifest'

describe('水晶と鼓動', () => {
  it('keeps distinct scenes and a separate boss score', () => {
    const tracks = Object.values(BGM_TRACKS)
    expect(new Set(tracks.map(track => track.id)).size).toBe(tracks.length)
    expect(BGM_TRACKS.battleElite.src).toBe(BGM_TRACKS.battleNormal.src)
    expect(BGM_TRACKS.battleBoss.src).toBe('crystal:boss')
    expect(selectSe('elite').src).toBe('crystal:elite')
  })

  it('selects stable B sounds for the same semantic cue and seed', () => {
    expect(selectSe('cardDraw', 'card-42')).toEqual(selectSe('cardDraw', 'card-42'))
    expect(selectSe('hurt', 7).src).toBe('crystal:damage')
    expect(selectSe('attack', 3).src).toBe('crystal:swing')
  })

  it('maps the complete audition catalogue to the B worker and removes old recordings', () => {
    const dir = resolve(process.cwd(), 'public/audio')
    expect(readdirSync(dir, { recursive: true }).filter(path => String(path).endsWith('.ogg'))).toEqual([])
    const worker = readFileSync(resolve(dir, 'crystal-b.js'), 'utf8')
    const sources = new Set([
      ...Object.values(BGM_TRACKS).map(track => track.src),
      ...Object.values(SE_CUES).flatMap(variants => variants.map(variant => variant.src)),
      'crystal:combo',
    ])
    expect(sources.size).toBe(67)
    for (const src of sources) {
      expect(src).toMatch(/^crystal:/)
      expect(worker).toContain(`${src.slice('crystal:'.length)}:`)
    }
  })
})
