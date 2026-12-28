// 案内役の話し方（話す → 操作を待つ → 違う操作には一言返す）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LessonStopped, REACTION_MS, SKIP_GUARD_MS, Tutor, type Line } from './tutor'

const line = (text: string): Line => ({ face: 'normal', text })
const ASK = { text: '「小突き」を使ってみよう', at: '.kv-hand', lines: [line('まずは「小突き」！'), line('コストは 0 だよ。')] }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** 約束が済んだか（済み・断られた・まだ）を、後から見られるようにする。 */
function follow(promise: Promise<void>) {
  const seen = { state: 'waiting' as 'waiting' | 'done' | 'stopped' }
  promise.then(() => { seen.state = 'done' }, (error: unknown) => { seen.state = error instanceof LessonStopped ? 'stopped' : 'waiting' })
  return seen
}
const settle = () => vi.advanceTimersByTimeAsync(0)

describe('話す', () => {
  it('1 行ずつ進み、最後の行の後で押されたら終わる。同じ文が続いても、別の行として出す', async () => {
    const tutor = new Tutor()
    const heard: (string | null)[] = []
    tutor.subscribe(() => { heard.push(tutor.getSnapshot().line?.text ?? null) })
    const talk = follow(tutor.talk([line('やったー！'), line('やったー！')]))
    const first = tutor.getSnapshot().line!
    expect(first).toMatchObject({ text: 'やったー！', last: false })
    tutor.next()
    const second = tutor.getSnapshot().line!
    expect(second).toMatchObject({ text: 'やったー！', last: true })
    expect(second.key).not.toBe(first.key)
    await settle()
    expect(talk.state).toBe('waiting')
    tutor.next()
    await settle()
    expect(talk.state).toBe('done')
    expect(heard).toEqual(['やったー！', 'やったー！', null])
    // 話し終わった後に押されても、何も起きない。
    tutor.next()
    expect(heard).toHaveLength(3)
  })

  it('話す行が無ければ、すぐ終わる', async () => {
    const tutor = new Tutor()
    const talk = follow(tutor.talk([]))
    await settle()
    expect(talk.state).toBe('done')
    expect(tutor.getSnapshot().line).toBeNull()
  })
})

describe('スキップ（今の話だけを飛ばす）', () => {
  it('残りの行を飛ばして、その話は済んだことになる。やめたのではないので、次の話・案内はふつうに始まる', async () => {
    const tutor = new Tutor()
    const first = follow(tutor.talk([line('一'), line('二'), line('三')]))
    await vi.advanceTimersByTimeAsync(SKIP_GUARD_MS)
    expect(tutor.skip()).toBe(true)
    await settle()
    expect(first.state).toBe('done')
    expect(tutor.getSnapshot().line).toBeNull()
    const second = follow(tutor.talk([line('四')]))
    expect(tutor.getSnapshot().line).toMatchObject({ text: '四', last: true })
    const ask = follow(tutor.ask(ASK))
    await settle()
    expect([second.state, ask.state]).toEqual(['waiting', 'waiting'])
  })

  it('続けて押しても、始まったばかりの次の話までは飛ばさない', async () => {
    const tutor = new Tutor()
    void tutor.talk([line('一'), line('二')])
    // 話し始めた直後は、受けない。
    expect(tutor.skip()).toBe(false)
    expect(tutor.getSnapshot().line).toMatchObject({ text: '一' })
    await vi.advanceTimersByTimeAsync(SKIP_GUARD_MS)
    expect(tutor.skip()).toBe(true)
    const next = follow(tutor.talk([line('三'), line('四')]))
    expect(tutor.skip()).toBe(false)
    await vi.advanceTimersByTimeAsync(SKIP_GUARD_MS - 1)
    expect(tutor.skip()).toBe(false)
    expect(tutor.getSnapshot().line).toMatchObject({ text: '三' })
    await vi.advanceTimersByTimeAsync(1)
    expect(tutor.skip()).toBe(true)
    await settle()
    expect(next.state).toBe('done')
  })

  it('話していない時（操作を待っている・一言返している）は、何もしない', async () => {
    const tutor = new Tutor()
    expect(tutor.skip()).toBe(false)
    const ask = follow(tutor.ask(ASK))
    await vi.advanceTimersByTimeAsync(SKIP_GUARD_MS)
    expect(tutor.skip()).toBe(false)
    tutor.react('ちがうよ')
    expect(tutor.skip()).toBe(false)
    expect(tutor.getSnapshot().ask).toMatchObject({ text: 'ちがうよ', reply: true })
    await settle()
    expect(ask.state).toBe('waiting')
  })

  it('聞き直している話を飛ばすと、同じ操作待ちの案内に戻る', async () => {
    const tutor = new Tutor()
    const ask = follow(tutor.ask(ASK))
    tutor.repeat()
    await vi.advanceTimersByTimeAsync(SKIP_GUARD_MS)
    expect(tutor.skip()).toBe(true)
    await settle()
    expect(tutor.getSnapshot()).toMatchObject({ line: null, ask: { text: ASK.text, reply: false, afterReply: false } })
    expect(tutor.listening).toBe(true)
    expect(ask.state).toBe('waiting')
  })

  it('やめた後は、何もしない', async () => {
    const tutor = new Tutor()
    const talk = follow(tutor.talk([line('一')]))
    await vi.advanceTimersByTimeAsync(SKIP_GUARD_MS)
    tutor.stop()
    expect(tutor.skip()).toBe(false)
    await settle()
    expect(talk.state).toBe('stopped')
  })
})

describe('操作を待つ', () => {
  it('済んだと言われるまで、案内を出したまま待つ', async () => {
    const tutor = new Tutor()
    const ask = follow(tutor.ask(ASK))
    expect(tutor.listening).toBe(true)
    expect(tutor.getSnapshot().ask).toMatchObject({ text: ASK.text, at: ASK.at, canRepeat: true })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(ask.state).toBe('waiting')
    tutor.done()
    await settle()
    expect(ask.state).toBe('done')
    expect(tutor.getSnapshot().ask).toBeNull()
    expect(tutor.listening).toBe(false)
  })

  it('違う操作には一言返し、少しすると元の案内に戻る', async () => {
    const tutor = new Tutor()
    void tutor.ask(ASK)
    tutor.react('それは、あとで！', { face: 'pout', shout: true })
    expect(tutor.getSnapshot().ask).toMatchObject({ text: 'それは、あとで！', face: 'pout', shout: true, at: ASK.at, canRepeat: false, reply: true, voice: null })
    await vi.advanceTimersByTimeAsync(REACTION_MS - 100)
    // 続けて違う操作をしたら、そこから数え直す。
    tutor.react('もう一回！', { voice: 'react-pack' })
    await vi.advanceTimersByTimeAsync(REACTION_MS - 100)
    expect(tutor.getSnapshot().ask).toMatchObject({ text: 'もう一回！', shout: false, reply: true, voice: 'react-pack' })
    await vi.advanceTimersByTimeAsync(100)
    // 元の案内は、話している台詞ではない（声は付かない）。
    expect(tutor.getSnapshot().ask).toMatchObject({ text: ASK.text, shout: false, canRepeat: true, reply: false, voice: null })
  })

  it('一言返した後に戻った案内には、その印が付く（返した一言の声を、帯が出ている間は止めないため）。最初の案内・引っこめた後の案内には付かない', async () => {
    const tutor = new Tutor()
    void tutor.ask(ASK)
    expect(tutor.getSnapshot().ask).toMatchObject({ reply: false, afterReply: false })
    tutor.react('それは、あとで！')
    expect(tutor.getSnapshot().ask).toMatchObject({ reply: true, afterReply: false })
    await vi.advanceTimersByTimeAsync(REACTION_MS)
    expect(tutor.getSnapshot().ask).toMatchObject({ reply: false, afterReply: true })
    // 出し直しても、印は付いたまま。
    tutor.again()
    expect(tutor.getSnapshot().ask).toMatchObject({ reply: false, afterReply: true })
    // 操作が始まって引っこめた後（うまくいかずに、もう一度出した時）は、付かない。
    tutor.hush()
    tutor.again()
    expect(tutor.getSnapshot().ask).toMatchObject({ reply: false, afterReply: false })
  })

  it('操作が始まったら案内を引っこめ、一言返すこともしない。うまくいかなければ、もう一度出す', async () => {
    const tutor = new Tutor()
    const ask = follow(tutor.ask(ASK))
    tutor.react('ちがうよ')
    tutor.hush()
    expect(tutor.getSnapshot().ask).toBeNull()
    tutor.react('ちがうよ')
    await vi.advanceTimersByTimeAsync(REACTION_MS * 2)
    expect(tutor.getSnapshot().ask).toBeNull()
    expect(ask.state).toBe('waiting')
    tutor.again()
    expect(tutor.getSnapshot().ask).toMatchObject({ text: ASK.text })
  })

  it('待っていない時の一言は、出さない', () => {
    const tutor = new Tutor()
    tutor.react('ちがうよ')
    expect(tutor.getSnapshot()).toEqual({ line: null, ask: null })
  })

  it('「聞き直す」と、説明をもう一度話してから、同じ操作を待つ', async () => {
    const tutor = new Tutor()
    const ask = follow(tutor.ask(ASK))
    tutor.repeat()
    expect(tutor.getSnapshot()).toMatchObject({ ask: null, line: { text: ASK.lines[0].text } })
    expect(tutor.listening).toBe(false)
    // 話している間にもう一度押しても、最初からにはならない。
    tutor.next()
    tutor.repeat()
    expect(tutor.getSnapshot().line).toMatchObject({ text: ASK.lines[1].text, last: true })
    tutor.next()
    await settle()
    expect(tutor.getSnapshot()).toMatchObject({ line: null, ask: { text: ASK.text } })
    expect(ask.state).toBe('waiting')
    tutor.done()
    await settle()
    expect(ask.state).toBe('done')
  })

  it('話す行の無い案内は、聞き直せない', () => {
    const tutor = new Tutor()
    void tutor.ask({ text: '好きなカードを選ぼう' })
    expect(tutor.getSnapshot().ask).toMatchObject({ at: null, canRepeat: false })
    tutor.repeat()
    expect(tutor.getSnapshot().ask).toMatchObject({ text: '好きなカードを選ぼう' })
  })
})

describe('途中でやめる', () => {
  it('話している途中でも、待っている途中でも、そこで終わる。その後に頼まれた話も、始めない', async () => {
    const talking = new Tutor()
    const talk = follow(talking.talk([line('一'), line('二')]))
    talking.stop()
    const asking = new Tutor()
    const ask = follow(asking.ask(ASK))
    asking.stop()
    asking.stop()
    const late = follow(asking.talk([line('三')]))
    const later = follow(asking.ask(ASK))
    await settle()
    expect([talk, ask, late, later].map(({ state }) => state)).toEqual(['stopped', 'stopped', 'stopped', 'stopped'])
    expect(talking.getSnapshot()).toEqual({ line: null, ask: null })
    expect(asking.getSnapshot()).toEqual({ line: null, ask: null })
  })

  it('聞き直している途中でやめても、案内は戻らない', async () => {
    const tutor = new Tutor()
    const ask = follow(tutor.ask(ASK))
    tutor.repeat()
    tutor.stop()
    await vi.advanceTimersByTimeAsync(REACTION_MS * 2)
    expect(ask.state).toBe('stopped')
    expect(tutor.getSnapshot()).toEqual({ line: null, ask: null })
  })
})
