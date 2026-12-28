// src/Client/src/v2/audio/voice.ts
// 録った声（チュートリアルの台詞）を鳴らす所。曲・効果音と違って、ファイルを読んで鳴らす。
// - 声は 1 度に 1 つだけ。次の声を頼むと、鳴っている声は止まる（1 人が 2 つの台詞を同時に話さない）。
// - 読めなかった時（404・壊れたファイル・通信の失敗）は、鳴らさないだけで、何も投げない。
// - 鳴り終わるのを待つ処理は作らない（呼ぶ側は、結果を待たずに進む）。
// - 止める所は 1 か所（VoiceDeck.stop）。音を出している声と、読んでいる途中のファイルを全部覚えていて、そこで止める。
//   止めた後に、読み終わった声が遅れて鳴り出す事は無い（鳴らす道は say だけで、say は「止められていないか」を読んだ後に確かめる）。
// - 声を入れてあるのは開発版だけ（VOICE_BUILT_IN）。配る版では、鳴らす口を置かないので、どれを呼んでも何も起きない。
// 鳴らすかどうか（音のスイッチ・全体と声の音量・最初の操作の前か）は、エンジン（pixelAudio.ts）が決める。

/**
 * 録った声を入れてある版か。入れるのは開発版（vite の開発サーバー）だけ。
 * 配る版（本番ビルド = tools/share.ps1 の共有・4173 の preview）には、声のファイルを入れない（src/Client/devOnlyPublic.ts）ので、頼みもしない。
 * 「配る版か」の見分け方は、ほかの所（publicPlay.ts）と同じ、vite のビルドの種類。
 */
export const VOICE_BUILT_IN: boolean = import.meta.env.DEV || import.meta.env.VITE_RCG_TUTORIAL_VOICE === '1'

/** 声を鳴らす口。エンジンが持つ。 */
export type VoicePort = {
  /** 鳴らす。鳴らし始めたら true。 */
  playVoice(cue: { src: string }): Promise<boolean>
  /**
   * 鳴っている声と、読み終わったら鳴らすつもりの声を止める。
   * drop = 読んでいる途中のファイルもやめて、覚えた声も忘れる（画面を離れた・音を切った・片付けた）。
   */
  stopVoice(fadeMs?: number, drop?: boolean): void
  /** 次に鳴らす声を、先に読んでおく（鳴らさない）。 */
  preloadVoice(src: string): void
}

let port: VoicePort | null = null

/** 声を鳴らす口を置く（v2 の起動処理が、エンジンを置く。置いていない間は、どれも何もしない）。配る版では、置かない。 */
export function voiceWith(next: VoicePort | null): void {
  port = VOICE_BUILT_IN ? next : null
}

/** 声を鳴らす。鳴らせない時（消音・ファイルが無い・最初の操作の前・配る版）は false。 */
export const sayVoice = (src: string): Promise<boolean> => port?.playVoice({ src }) ?? Promise.resolve(false)

/** 鳴っている声を止める（台詞が替わった・話す窓が閉じた）。先に読んでいる次の声は、そのまま読む。 */
export const hushVoice = (fadeMs?: number): void => { port?.stopVoice(fadeMs) }

/** 声を使う画面を離れた: 鳴っている声をすぐ止め、読んでいる途中のファイルもやめる。 */
export const leaveVoice = (): void => { port?.stopVoice(0, true) }

/** 次に鳴らす声を、先に読んでおく。鳴らせない間（消音・最初の操作の前）は、読まない。 */
export const readyVoice = (src: string): void => { port?.preloadVoice(src) }

/** 解いた声を覚えておく数。1 件で数 MB になる（20 秒・48 kHz で約 4 MB）ので、今の声と次の声の分だけ。 */
const KEEP = 4
/** 止める時に、音を消すまでの長さ（ms）。いきなり切ると、ぷつっと鳴る。 */
export const VOICE_CUT_MS = 40

/** 音を出している声（消している途中の物も）。 */
type Playing = { source: AudioBufferSourceNode; gain: GainNode }
/** 読んでいる・解いたファイル。cancel = 読んでいる途中なら、通信をやめる。 */
type Held = { buffer: Promise<AudioBuffer>; cancel: AbortController; settled: boolean }

export class VoiceDeck {
  private readonly held = new Map<string, Held>()
  /** 音を出している声の全部。言い終わった・止めきった声は、ここから外れる。 */
  private readonly sounding = new Set<Playing>()
  private readonly fetchAudio: (src: string, signal?: AbortSignal) => Promise<Response>
  /** 今、話している声（消している途中の声は、入らない）。 */
  private current: Playing | null = null
  /** 頼まれる・止められるたびに進む。読んでいる間に次を頼まれた・止められた声は、鳴らさない。 */
  private turn = 0

  constructor(fetchAudio: (src: string, signal?: AbortSignal) => Promise<Response> = (src, signal) => fetch(src, { signal })) {
    this.fetchAudio = fetchAudio
  }

  /** 今、声が鳴っているか（テスト用）。 */
  get speaking(): boolean { return this.current !== null }
  /** 音を出している声の数（消している途中の物も。テスト用）。 */
  get soundingCount(): number { return this.sounding.size }
  /** 読んでいる途中のファイルの数（テスト用）。 */
  get loadingCount(): number { return [...this.held.values()].filter(held => !held.settled).length }

  /** ファイルを読んで、鳴らせる形に解く。同じファイルは、覚えている間は読み直さない。 */
  load(ctx: AudioContext, src: string): Promise<AudioBuffer> {
    const known = this.held.get(src)
    if (known) {
      // 使った物を、いちばん新しい側へ。
      this.held.delete(src)
      this.held.set(src, known)
      return known.buffer
    }
    const cancel = new AbortController()
    const buffer = Promise.resolve()
      .then(() => this.fetchAudio(src, cancel.signal))
      .then(response => {
        if (!response.ok) throw new Error(`voice ${src}: ${response.status}`)
        return response.arrayBuffer()
      })
      .then(data => {
        if (cancel.signal.aborted) throw new Error(`voice ${src}: cancelled`)
        return ctx.decodeAudioData(data)
      })
    const held: Held = { buffer, cancel, settled: false }
    this.held.set(src, held)
    // 読めなかった物は覚えない（次に頼まれた時に、読み直す）。
    buffer.then(() => { held.settled = true }, () => {
      held.settled = true
      if (this.held.get(src) === held) this.held.delete(src)
    })
    for (const old of [...this.held.keys()]) {
      if (this.held.size <= KEEP) break
      this.held.delete(old)
    }
    return buffer
  }

  /** 先に読んでおく。読めなくても、何も起きない（鳴らす時に、もう一度読む）。先読みからは、鳴らさない。 */
  ready(ctx: AudioContext, src: string): void {
    this.load(ctx, src).catch(() => undefined)
  }

  /** 鳴らす。鳴っている声は止める。out は、声の音量を掛ける所。 */
  async say(ctx: AudioContext, out: AudioNode, src: string): Promise<boolean> {
    this.stop(ctx)
    const { turn } = this
    try {
      const buffer = await this.load(ctx, src)
      // 読んでいる間に、次を頼まれた・止められた。
      if (turn !== this.turn) return false
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = buffer
      source.connect(gain)
      gain.connect(out)
      const playing = { source, gain }
      source.onended = () => this.forget(playing)
      source.start(ctx.currentTime)
      this.sounding.add(playing)
      this.current = playing
      return true
    } catch {
      // 声が無くても、話は先へ進める。
      return false
    }
  }

  /**
   * 止める所（ここ 1 か所）。音を出している声を全部止め、読み終わったら鳴らすつもりの声も、鳴らさない。
   * fadeMs = 音を消すまでの長さ（0 = すぐ切る。音の出口が止まっている時も、すぐ切る: 出口が動き出した時に、残りが鳴らないように）。
   * drop = 読んでいる途中のファイルもやめて、覚えた声も忘れる。
   */
  stop(ctx: AudioContext | null, fadeMs = VOICE_CUT_MS, drop = false): void {
    this.turn++
    this.current = null
    for (const playing of [...this.sounding]) this.silence(ctx, playing, fadeMs)
    if (!drop) return
    for (const held of this.held.values()) held.cancel.abort()
    this.held.clear()
  }

  private silence(ctx: AudioContext | null, playing: Playing, fadeMs: number) {
    try {
      if (ctx && fadeMs > 0 && ctx.state === 'running') {
        const now = ctx.currentTime
        const fade = Math.max(0.005, fadeMs / 1000)
        const level = playing.gain.gain
        level.cancelScheduledValues(now)
        level.setValueAtTime(level.value, now)
        level.linearRampToValueAtTime(0, now + fade)
        // 消しきったら、onended で外れる。
        playing.source.stop(now + fade + 0.01)
        return
      }
      playing.source.onended = null
      playing.source.stop()
    } catch { /* 済み */ }
    this.forget(playing)
  }

  /** 言い終わった・止めきった声を外す。 */
  private forget(playing: Playing) {
    this.sounding.delete(playing)
    if (this.current === playing) this.current = null
    try {
      playing.source.disconnect()
      playing.gain.disconnect()
    } catch { /* 済み */ }
  }
}
