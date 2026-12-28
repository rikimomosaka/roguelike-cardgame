// src/Client/src/v2/audio/voice.ts
// 録った声（チュートリアルの台詞）を鳴らす所。曲・効果音と違って、ファイルを読んで鳴らす。
// - 声は 1 度に 1 つだけ。次の声を頼むと、鳴っている声は止まる（1 人が 2 つの台詞を同時に話さない）。
// - 読めなかった時（404・壊れたファイル・通信の失敗）は、鳴らさないだけで、何も投げない。
// - 鳴り終わるのを待つ処理は作らない（呼ぶ側は、結果を待たずに進む）。
// 鳴らすかどうか（音のスイッチ・全体と声の音量・最初の操作の前か）は、エンジン（pixelAudio.ts）が決める。

/** 声を鳴らす口。エンジンが持つ。 */
export type VoicePort = {
  /** 鳴らす。鳴らし始めたら true。 */
  playVoice(cue: { src: string }): Promise<boolean>
  /** 鳴っている声・読んでいる途中の声を止める。 */
  stopVoice(fadeMs?: number): void
  /** 次に鳴らす声を、先に読んでおく（鳴らさない）。 */
  preloadVoice(src: string): void
}

let port: VoicePort | null = null

/** 声を鳴らす口を置く（v2 の起動処理が、エンジンを置く。置いていない間は、どれも何もしない）。 */
export function voiceWith(next: VoicePort | null): void {
  port = next
}

/** 声を鳴らす。鳴らせない時（消音・ファイルが無い・最初の操作の前）は false。 */
export const sayVoice = (src: string): Promise<boolean> => port?.playVoice({ src }) ?? Promise.resolve(false)

/** 鳴っている声を止める。 */
export const hushVoice = (fadeMs?: number): void => { port?.stopVoice(fadeMs) }

/** 次に鳴らす声を、先に読んでおく。鳴らせない間（消音・最初の操作の前）は、読まない。 */
export const readyVoice = (src: string): void => { port?.preloadVoice(src) }

/** 解いた声を覚えておく数。1 件で数 MB になる（20 秒・48 kHz で約 4 MB）ので、今の声と次の声の分だけ。 */
const KEEP = 4
/** 止める時に、音を消すまでの長さ（ms）。いきなり切ると、ぷつっと鳴る。 */
export const VOICE_CUT_MS = 40

type Playing = { source: AudioBufferSourceNode; gain: GainNode }

export class VoiceDeck {
  private readonly held = new Map<string, Promise<AudioBuffer>>()
  private readonly fetchAudio: (src: string) => Promise<Response>
  private playing: Playing | null = null
  /** 頼まれるたびに進む。読んでいる間に次を頼まれた・止められた声は、鳴らさない。 */
  private turn = 0

  constructor(fetchAudio: (src: string) => Promise<Response> = src => fetch(src)) {
    this.fetchAudio = fetchAudio
  }

  /** 今、声が鳴っているか（テスト用）。 */
  get speaking(): boolean { return this.playing !== null }

  /** ファイルを読んで、鳴らせる形に解く。同じファイルは、覚えている間は読み直さない。 */
  load(ctx: AudioContext, src: string): Promise<AudioBuffer> {
    const held = this.held.get(src)
    if (held) {
      // 使った物を、いちばん新しい側へ。
      this.held.delete(src)
      this.held.set(src, held)
      return held
    }
    const loading = Promise.resolve()
      .then(() => this.fetchAudio(src))
      .then(response => {
        if (!response.ok) throw new Error(`voice ${src}: ${response.status}`)
        return response.arrayBuffer()
      })
      .then(data => ctx.decodeAudioData(data))
    this.held.set(src, loading)
    // 読めなかった物は覚えない（次に頼まれた時に、読み直す）。
    loading.catch(() => { if (this.held.get(src) === loading) this.held.delete(src) })
    for (const old of [...this.held.keys()]) {
      if (this.held.size <= KEEP) break
      this.held.delete(old)
    }
    return loading
  }

  /** 先に読んでおく。読めなくても、何も起きない（鳴らす時に、もう一度読む）。 */
  ready(ctx: AudioContext, src: string): void {
    this.load(ctx, src).catch(() => undefined)
  }

  /** 鳴らす。鳴っている声は止める。out は、声の音量を掛ける所。 */
  async say(ctx: AudioContext, out: AudioNode, src: string): Promise<boolean> {
    const turn = ++this.turn
    this.cut(ctx, VOICE_CUT_MS)
    try {
      const buffer = await this.load(ctx, src)
      if (turn !== this.turn) return false
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = buffer
      source.connect(gain)
      gain.connect(out)
      const playing = { source, gain }
      source.onended = () => {
        if (this.playing === playing) this.playing = null
        try {
          source.disconnect()
          gain.disconnect()
        } catch { /* 済み */ }
      }
      source.start(ctx.currentTime)
      this.playing = playing
      return true
    } catch {
      // 声が無くても、話は先へ進める。
      return false
    }
  }

  /** 止める（読んでいる途中の声も、鳴らさない）。 */
  hush(ctx: AudioContext | null, fadeMs = VOICE_CUT_MS): void {
    this.turn++
    if (ctx) this.cut(ctx, fadeMs)
    else this.playing = null
  }

  private cut(ctx: AudioContext, fadeMs: number) {
    const { playing } = this
    this.playing = null
    if (!playing) return
    const fade = Math.max(0.005, fadeMs / 1000)
    try {
      const now = ctx.currentTime
      const level = playing.gain.gain
      level.cancelScheduledValues(now)
      level.setValueAtTime(level.value, now)
      level.linearRampToValueAtTime(0, now + fade)
      playing.source.stop(now + fade + 0.01)
    } catch { /* 済み */ }
  }
}
