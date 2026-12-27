// 曲の合成で着弾音を待たせないよう、BGMと効果音には別々のWorkerを使う。
// 起動は音量・解除状態の判定後。波形は転送し、試聴用のA案や外部音源は読まない。
type Rendered = { samples: Float32Array<ArrayBuffer>; loopStart?: number }
type Job = {
  resolve: (result: Rendered) => void
  reject: (reason: Error) => void
}

export class CrystalRenderer {
  private worker: Worker | null = null
  private jobs = new Map<string, Job>()

  async render(src: string, context: AudioContext, music = false) {
    if (!this.worker) {
      const worker = new Worker('/audio/crystal-b.js')
      this.worker = worker
      worker.onmessage = ({ data: { key, samples, loopStart } }) => {
        this.jobs.get(key)?.resolve({ samples, loopStart })
        this.jobs.delete(key)
      }
      worker.onerror = () => this.stop()
    }
    const worker = this.worker
    const key = src.slice('crystal:'.length)
    // 呼び出し元で同一効果音をキャッシュし、BGMも同時には1曲だけ生成する。
    const { samples, loopStart = 0 } = await new Promise<Rendered>((resolve, reject) => {
      this.jobs.set(key, { resolve, reject })
      worker.postMessage(music ? { music: key } : key)
    })
    const buffer = context.createBuffer(1, samples.length, 48000)
    buffer.copyToChannel(samples, 0)
    return { buffer, loopStart: loopStart / buffer.sampleRate }
  }

  stop() {
    this.worker?.terminate()
    this.worker = null
    for (const job of this.jobs.values()) job.reject(new Error('Audio rendering stopped'))
    this.jobs.clear()
  }
}
