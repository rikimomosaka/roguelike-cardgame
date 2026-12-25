// 何人かの旅の読み取り（次にだれへ替わるか・票・隊の札・待っている理由）。
import { describe, expect, it } from 'vitest'
import type { RunPartyMemberStateDto, RunStateDto } from '../../api/types'
import { eventVotes, hasVoted, holdingUp, isOlder, memberName, nextInLine, nodeVoters, roadHint, roadSeats, roomTrouble, roomWaiting, stillToAct, viewerOf, votesSplit } from './party'

const HEROES = { default: 'セラ', striker_shion: 'シオン', striker_cain: 'カイン' }
const IDS = Object.keys(HEROES)
const reward = (over = {}) => ({ gold: 10, goldClaimed: false, cardChoices: [], cardStatus: 'Claimed', isBossReward: false, ...over })
const event = (over = {}) => ({ eventId: 'e', name: '', startMessage: '', choices: [], chosenIndex: null, ...over })

const member = (slotIndex: number, over: Partial<RunPartyMemberStateDto> | object = {}): RunPartyMemberStateDto => ({
  memberId: `p${slotIndex}`, slotIndex, characterId: IDS[slotIndex], controlMode: 'Human', currentHp: 50 - slotIndex, maxHp: 60, gold: 0, deck: [], relics: [],
  backpack: { width: 3, height: 3, items: [] }, activeReward: null, activeMerchant: null, activeEvent: null, activeRestPending: false, activeRestCompleted: false,
  activeActStartRelicChoice: null, restHealPreview: null, discardUsesSoFar: 0, ...over,
}) as unknown as RunPartyMemberStateDto

const run = (members: RunPartyMemberStateDto[], over: object = {}): RunStateDto => ({ characterId: 'default', hostMemberId: 'p0', partyMembers: members, savedAtUtc: '1', ...over }) as unknown as RunStateDto
const NAMES = ['あき', 'ふゆ', 'なつ']
const room = (members: RunPartyMemberStateDto[], { me = 'p0', votes = {}, off = [] as string[], ends = null as string | null } = {}) => run(members, {
  room: {
    code: '123456', myMemberId: me, hostAccountId: NAMES[0], destinationVotes: votes, hostGraceEndsAtUtc: ends,
    seats: members.map(({ memberId, slotIndex }) => ({ memberId, accountId: NAMES[slotIndex], connected: !off.includes(memberId) })),
  },
})
const view = (viewed: string, dismissals = {}) => ({ heroes: HEROES, viewed, dismissals, locked: false, away: new Set<string>() })
const marks = (state: RunStateDto, viewed = 'p0', dismissals = {}) => roadSeats(state, view(viewed, dismissals)).map(chip => chip.marks.map(mark => mark.text).join('+'))

describe('見ている人', () => {
  it('1 人で何人も動かす旅では選んだ人（いなければ先頭）、ルームではいつも自分の席', () => {
    const trio = [member(0), member(1), member(2)]
    expect(viewerOf(run(trio), null)).toBe('p0')
    expect(viewerOf(run(trio), 'p2')).toBe('p2')
    expect(viewerOf(run(trio), 'p9')).toBe('p0')
    expect(viewerOf(room(trio, { me: 'p1' }), 'p2')).toBe('p1')
    expect(viewerOf(run([], { partyMembers: undefined, hostMemberId: undefined }), null)).toBe('player:0')
  })

  it('呼び方は、旅では主人公の名前、ルームでは席の名前', () => {
    expect(memberName(run([member(0), member(1)]), 'p1', HEROES)).toBe('シオン')
    expect(memberName(run([member(0), member(1)]), 'p1', {})).toBe('striker_shion')
    expect(memberName(room([member(0), member(1)]), 'p1', HEROES)).toBe('ふゆ')
  })
})

describe('次にだれが手を出すか', () => {
  it('用の残っている人へ、並びの順に替わる。見ている人にまだ用があれば、替わらない', () => {
    const state = run([member(0), member(1, { activeRestPending: true }), member(2, { activeActStartRelicChoice: { relicIds: [] } })])
    expect(stillToAct(state, {})).toEqual(['p1', 'p2'])
    expect(nextInLine(state, {}, 'p0')).toBe('p1')
    expect(nextInLine(state, {}, 'p2')).toBeNull()
    expect(nextInLine(run([member(0), member(1)]), {}, 'p0')).toBeNull()
  })

  it('報酬は、その人の窓を一度閉じるまで。行き先を選ぶのは止めない', () => {
    const state = run([member(0, { activeReward: reward() }), member(1, { activeReward: reward() })])
    expect(stillToAct(state, { p0: { reward: true } })).toEqual(['p1'])
    expect(nextInLine(state, { p0: { reward: true } }, 'p0')).toBe('p1')
    expect(nextInLine(state, { p0: { reward: true }, p1: { reward: true } }, 'p1')).toBeNull()
    expect(holdingUp(state)).toEqual([])
  })

  it('イベントの結果が出ていても、カードを選び終えていない人は残っている', () => {
    const state = run([member(0), member(1, { activeEvent: event({ chosenIndex: 0, pendingCardSelection: { prompt: '' } }) })])
    expect(stillToAct(state, {})).toEqual(['p1'])
    expect(holdingUp(state)).toEqual(['p1'])
  })

  it('票を入れた人は、待っているだけ', () => {
    const state = run([member(0, { activeEvent: event({ sharedDecision: true, voteIndex: 1 }) }), member(1, { activeEvent: event({ sharedDecision: true }) })])
    expect(hasVoted(state, 'p0')).toBe(true)
    expect(hasVoted(state, 'p1')).toBe(false)
    expect(nextInLine(state, {}, 'p0')).toBe('p1')
  })

  it('1 人の旅には、替わる相手がいない', () => {
    expect(stillToAct(run([member(0, { activeRestPending: true })]), {})).toEqual([])
    expect(roadSeats(run([member(0)]), view('p0'))).toEqual([])
    expect(roadHint(run([member(0, { activeReward: reward() })]), 'p0', HEROES)).toBeNull()
  })
})

describe('票', () => {
  it('行き先の票は、入れた人の顔と席の色で出す。全員が入れて割れた時だけ、分かれていると言う', () => {
    const pair = [member(0), member(1)]
    const voters = nodeVoters(room(pair, { votes: { p0: 7, p1: 7 } }), HEROES)
    expect(voters.get(7)?.map(({ name, characterId }) => `${name}:${characterId}`)).toEqual(['あき:default', 'ふゆ:striker_shion'])
    expect(new Set(voters.get(7)?.map(voter => voter.color)).size).toBe(2)
    expect(votesSplit(room(pair, { votes: { p0: 7 } }))).toBe(false)
    expect(votesSplit(room(pair, { votes: { p0: 7, p1: 7 } }))).toBe(false)
    expect(votesSplit(room(pair, { votes: { p0: 7, p1: 8 } }))).toBe(true)
    expect(votesSplit(room([member(0), member(1, { controlMode: 'Cpu' })], { votes: { p0: 7 } }))).toBe(false)
  })

  it('イベントの票は、ルームではいつも、1 人で何人も動かす旅では答えをそろえるイベントだけに出す', () => {
    const each = [member(0, { activeEvent: event({ voteIndex: 1 }) }), member(1, { activeEvent: event() })]
    expect(eventVotes(run(each), 'p0', HEROES)).toBeNull()
    expect(eventVotes(room(each), 'p0', HEROES)).toMatchObject({ mine: 1, shared: false, byChoice: { 1: [{ name: 'あき' }] } })
    const shared = [member(0, { activeEvent: event({ voteIndex: 0, sharedDecision: true }) }), member(1, { activeEvent: event({ sharedDecision: true }) })]
    expect(eventVotes(run(shared), 'p1', HEROES)).toMatchObject({ mine: null, shared: true, byChoice: { 0: [{ name: 'セラ' }] } })
    const settled = [member(0, { activeEvent: event({ voteIndex: 0, sharedDecision: true, chosenIndex: 0 }) }), member(1)]
    expect(eventVotes(run(settled), 'p0', HEROES)).toBeNull()
  })
})

describe('隊の札', () => {
  it('残っている用を、字で出し分ける。だれかが残っている間だけ、終えた人に「済み」', () => {
    const state = run([member(0), member(1, { activeReward: reward() }), member(2, { activeRestPending: true })])
    expect(marks(state)).toEqual(['済み', '未受取', '未選択'])
    expect(marks(run([member(0), member(1)]))).toEqual(['', ''])
    const messy = member(1, { backpack: { width: 3, height: 3, items: [{ id: 1, definitionId: 'tonic', shape: '#', position: null, consumable: true }] } })
    expect(marks(run([member(0), messy]))).toEqual(['済み', '要整理'])
  })

  it('窓を閉じたまま、受け取っていない物が残っている人には「未受取」（ルームでは、自分の分しか見えないので出さない）', () => {
    const trio = [member(0, { activeReward: reward() }), member(1, { activeReward: reward({ goldClaimed: true }) }), member(2)]
    const closed = { p0: { reward: true }, p1: { reward: true } }
    expect(marks(run(trio), 'p0', closed)).toEqual(['未受取', '', ''])
    expect(marks(run([trio[0], member(1, { activeRestPending: true }), trio[2]]), 'p0', closed)).toEqual(['未受取', '未選択', '済み'])
    expect(marks(room(trio), 'p0', closed)).toEqual(['', '', ''])
  })

  it('店に寄っていない人には「買い物」（見ている人には出さない）', () => {
    const shop = { cards: [], relics: [], potions: [], discardSlotUsed: false, discardPrice: 500 }
    const state = run([member(0, { activeMerchant: shop }), member(1, { activeMerchant: shop })])
    expect(marks(state, 'p0')).toEqual(['', '買い物'])
    expect(marks(state, 'p0', { p1: { merchant: true } })).toEqual(['', ''])
  })

  it('1 人で動かす旅では押すと替わる札、ルームでは席の名前と色の札', () => {
    const [sera, shion] = roadSeats(run([member(0), member(1)]), view('p1'))
    expect(sera).toMatchObject({ name: 'セラ', pressed: false, disabled: false, label: 'セラ を操作する', hp: { current: 50, max: 60 } })
    expect(shion).toMatchObject({ pressed: true })
    const [host, guest] = roadSeats(room([member(0), member(1, { controlMode: 'Cpu' })]), { ...view('p0'), away: new Set(['p1']) })
    expect(host).toMatchObject({ name: 'あき', mine: true, label: 'あき（あなた・セラ）の様子を見る' })
    expect(host.pressed).toBeUndefined()
    expect(host.color).not.toBe(guest.color)
    expect(guest.marks.map(mark => mark.text)).toEqual(['CPU', '切断中'])
  })

  it('ルームでは、票を入れた人と、まだの人を分ける', () => {
    expect(marks(room([member(0), member(1)], { votes: { p0: 7 } }))).toEqual(['投票済み', '未選択'])
    expect(marks(room([member(0), member(1)]))).toEqual(['', ''])
    expect(marks(room([member(0, { activeEvent: event({ voteIndex: 0 }) }), member(1, { activeEvent: event() })]))).toEqual(['投票済み', '未選択'])
  })
})

describe('案内', () => {
  it('選び終えていない人の名前を出す。いなければ、失う報酬を知らせる', () => {
    expect(roadHint(run([member(0), member(1, { activeRestPending: true }), member(2, { activeRestPending: true })]), 'p0', HEROES)?.text).toBe('シオン・カインが、まだ選び終えていません')
    expect(roadHint(run([member(0), member(1, { activeReward: reward() })]), 'p0', HEROES)).toMatchObject({ warn: true })
    expect(roadHint(run([member(0), member(1, { activeReward: reward({ goldClaimed: true }) })]), 'p0', HEROES)).toBeNull()
  })

  it('ルームの票: 入れた後は取り消し方、割れたら変え方を出す', () => {
    const pair = [member(0), member(1)]
    expect(roadHint(room(pair, { votes: { p0: 7 } }), 'p0', HEROES)?.text).toContain('取り消せます')
    expect(roadHint(room(pair, { votes: { p0: 7, p1: 8 } }), 'p0', HEROES)).toMatchObject({ warn: true })
    expect(roadHint(room([member(0, { activeReward: reward() }), member(1)]), 'p0', HEROES)?.text).toContain('自分の未受取の報酬')
    expect(roadHint(room(pair), 'p0', HEROES)).toBeNull()
  })

  it('困り事は、自分の通信・ホストの通信（残り時間つき）・CPU に替わった自分の順に、1 つだけ', () => {
    const pair = [member(0), member(1, { controlMode: 'Cpu' })]
    const away = room(pair, { me: 'p1', off: ['p0'], ends: new Date(65_000).toISOString() })
    expect(roomTrouble(away, 'reconnecting', 0)).toBe('サーバーへ再接続中…')
    expect(roomTrouble(away, 'connected', 0)).toBe('ホストの接続を待っています（残り 1:05）')
    expect(roomTrouble(away, 'connected', 70_000)).toContain('期限を過ぎました')
    expect(roomTrouble(room(pair, { me: 'p1' }), 'connected', 0)).toContain('CPU が操作中')
    expect(roomTrouble(room(pair), 'connecting', 0)).toBeNull()
    expect(roomTrouble(run(pair), 'disconnected', 0)).toBeNull()
  })

  it('待っている相手は、自分の用が済んでから出す。ボスの報酬は、全員が閉じるのを待つ', () => {
    const rest = room([member(0), member(1, { activeRestPending: true }), member(2, { activeRestPending: true })])
    expect(roomWaiting(rest)).toBe('ふゆ・なつ を待っています')
    expect(roomWaiting(room([member(0, { activeRestPending: true }), member(1, { activeRestPending: true })]))).toBeNull()
    expect(roomWaiting(room([member(0), member(1, { activeReward: reward({ isBossReward: true }) })]))).toBe('ふゆ を待っています')
    expect(roomWaiting(room([member(0), member(1, { activeReward: reward() })]))).toBeNull()
  })

  it('前の状態を見分ける', () => {
    const at = (savedAtUtc: string) => ({ run: run([], { savedAtUtc }) }) as never
    expect(isOlder(at('2026-12-24T04:11:14.1000000+00:00'), at('2026-12-24T04:11:14.1000001+00:00'))).toBe(true)
    expect(isOlder(at('2026-12-24T04:11:14.1000000+00:00'), at('2026-12-24T04:11:14.1000000+00:00'))).toBe(false)
  })
})
