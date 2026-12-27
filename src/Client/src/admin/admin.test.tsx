import { afterEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import Entry from './Entry'
import { cardArt } from '../presentation/assets'
import { eventPlace, placeOf } from '../v2/world/places'
import { allocate, blank, defaults, differences, index, mentioned, paymentLabel, readable, reason, references, rename, spec } from './model'

afterEach(() => vi.restoreAllMocks())

it('uses assigned art only where present and falls back to the current hero and event art', () => {
  const card = 'universal_basic_attack'
  const hero = 'striker_shion'
  const previous = window.developmentArt
  const original = cardArt(card, hero, 'original')
  const workshop = placeOf(eventPlace('alchemist_workshop')).art
  try {
    window.developmentArt = { ['cards/'+card]: 'common', ['cards/'+card+'/'+hero]: 'personal', 'events/new_event': 'custom' }
    expect(cardArt(card, hero)).toBe('personal')
    expect(cardArt(card, 'default')).toBe('common')
    expect(placeOf(eventPlace('new_event', 'alchemist_workshop')).art).toBe('custom')
    window.developmentArt = {}
    expect(cardArt(card, hero)).toBe('/assets/cards/art/universal_basic_attack__striker_shion.png')
    expect(cardArt(card, hero, 'original')).toBe(original)
    expect(placeOf(eventPlace('new_event', 'alchemist_workshop')).art).toBe(workshop)
  } finally {
    window.developmentArt = previous
  }
})

it('keeps a single payable amount in the format used for price rolls', () => {
  expect(defaults.gold).toBe(1000)
  const created = paymentLabel('受け取る', 0, 10)
  expect(paymentLabel(created, 10, 300)).toBe('受け取る（300 ゴールド 支払う）')
  expect(paymentLabel(created, 10, 0)).toBe('受け取る')
  expect(paymentLabel('薬を買う（350 ゴールド・ランダム・返金なし）', 350, 400))
    .toBe('薬を買う（400 ゴールド・ランダム・返金なし）')
  expect(paymentLabel('購入する(500ゴールド支払う)', 500, 0)).toBe('購入する')
  expect(paymentLabel('500ゴールド賭ける（半々で 1200 ゴールド）', 500, 600))
    .toBe('600 ゴールド賭ける（半々で 1200 ゴールド）')
})

it('opens reauthentication only after seven activations inside two seconds', () => {
  const clock = vi.spyOn(performance,'now').mockReturnValue(0)
  render(<Entry/>)
  const button = screen.getByRole('button',{name:'設定'})
  for(let i=0;i<6;i++) fireEvent.click(button)
  expect(screen.queryByLabelText('パスワード')).toBeNull()
  clock.mockReturnValue(2001)
  for(let i=0;i<6;i++) fireEvent.click(button)
  expect(screen.queryByLabelText('パスワード')).toBeNull()
  fireEvent.click(button)
  expect(screen.getByLabelText('パスワード')).toBeVisible()
})

it('creates independent blank documents and renames typed references only',()=>{
  const card=blank('cards','card_0001')
  const event=blank('events','event_0001')
  const setup=blank('presets','trial_0001')
  const art=blank('assets','art_0001')
  card.art=art.id
  event.document.choices=[{label:card.id,effects:[{type:'chance',outcomes:[
    {weight:1,effects:[{type:'gainCard',cardId:card.id}]}]}]}]
  setup.document.start=event.id
  setup.document.hand=[card.id]
  const batch=[card,event,setup,art]
  expect(allocate('card',batch)).toBe('card_0002')
  expect(spec(card.document)?.effects).toEqual([])
  expect(references(card)).toEqual([{path:'素材',target:'assets/art_0001'}])
  const next=rename(batch,card,'new_card')
  expect(references(next[1])[0].target).toBe('cards/new_card')
  expect(references(next[2]).map(r=>r.target)).toEqual(expect.arrayContaining(['cards/new_card','events/event_0001']))
  expect(differences(event,next[1])).toEqual(['$.document.choices[0].effects[0].outcomes[0].effects[0].cardId　"card_0001" → "new_card"'])
  expect(next[0].document.id).toBe('new_card')
  expect(card.document.id).toBe('card_0001')
})

it('words a server message with document names and finds the document to open',()=>{
  const card={...blank('cards','card_0001'),document:{...blank('cards','card_0001').document,name:'試作剣'}}
  const docs=index([card,blank('events','event_0001')])
  // 名前のある文書は名前で、名前がまだ無い文書・一覧に無い文書は ID で出す。
  expect(readable('cards/card_0001 に絵または専用背景を登録してください。',docs)).toBe('カード「試作剣」 に絵または専用背景を登録してください。')
  expect(readable('events/event_0001 の名前を入力してください。',docs)).toBe('イベント「event_0001」 の名前を入力してください。')
  expect(readable('assets/gone を参照しています。',docs)).toBe('素材「gone」 を参照しています。')
  expect(readable('通常登場を指定してください。',docs)).toBe('通常登場を指定してください。')
  // 開けるのは、今ある文書だけ（文の中で最初に出てくる物）。
  expect(mentioned('assets/gone と events/event_0001 と cards/card_0001',docs)).toBe('events/event_0001')
  expect(mentioned('通常登場を指定してください。',docs)).toBeUndefined()
  // 2 回続けて調べても同じ結果（正規表現の位置を持ち越さない）。
  expect(mentioned('cards/card_0001',docs)).toBe('cards/card_0001')
  expect(mentioned('cards/card_0001',docs)).toBe('cards/card_0001')
  expect(reason(new Error('通常登場を指定してください。'))).toBe('通常登場を指定してください。')
  expect(reason('止まりました')).toBe('止まりました')
})
