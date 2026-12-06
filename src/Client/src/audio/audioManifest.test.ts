import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BGM_TRACKS, SE_CUES, selectSe } from './audioManifest'

describe('audio manifest', () => {
  it('uses public-root URLs and distinct BGM ids', () => {
    const tracks = Object.values(BGM_TRACKS)
    expect(tracks.every(track => track.src.startsWith('/audio/bgm/'))).toBe(true)
    expect(new Set(tracks.map(track => track.id)).size).toBe(tracks.length)
  })

  it('selects a stable variant for the same semantic cue and seed', () => {
    expect(selectSe('cardDraw', 'card-42')).toEqual(selectSe('cardDraw', 'card-42'))
    expect(selectSe('hurt', 7).src).toMatch(/^\/audio\/se\/hurt-[123]\.ogg$/)
  })

  it('points every track and cue at a file that exists, and ships no unused audio file', () => {
    const publicDir = resolve(process.cwd(), 'public')
    const sources = new Set([
      ...Object.values(BGM_TRACKS).map(track => track.src),
      ...Object.values(SE_CUES).flatMap(variants => variants.map(variant => variant.src)),
    ])
    for (const src of sources) expect(existsSync(resolve(publicDir, `.${src}`)), src).toBe(true)
    for (const folder of ['bgm', 'se']) {
      for (const file of readdirSync(resolve(publicDir, 'audio', folder))) {
        expect(sources.has(`/audio/${folder}/${file}`), `${folder}/${file}`).toBe(true)
      }
    }
  })

  it('varies the attack swing between three recordings', () => {
    expect(selectSe('attack', 3).src).toMatch(/^\/audio\/se\/attack-[123]\.ogg$/)
  })
})
