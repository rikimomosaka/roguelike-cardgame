import type { CardCatalog, CharacterCatalog } from '../api/catalog'
import type { BestiaryCharacterDto } from '../api/types'
import { skillText } from '../components/skillUsage'
import { orderStarterDeck } from '../components/starterDeck'

/** 一覧と拡大表示だけを、初期デッキの並び順（コストの低い順・同じコストなら ID 順）に揃える。練習のドロー順は変えない。 */
export function charactersForPick(characters: CharacterCatalog, cards: CardCatalog): CharacterCatalog {
  return Object.fromEntries(Object.entries(characters).map(([id, hero]) =>
    [id, { ...hero, deck: hero.deck && orderStarterDeck(hero.deck, cards) }]))
}

export function toArchiveCharacter(character: CharacterCatalog[string]): BestiaryCharacterDto {
  const skills = character.skills ?? []
  const actions = [
    ...skills.filter(skill => skill.id === 'tactical').map(skill => ({ ...skill, category: '戦技' })),
    ...skills.filter(skill => skill.id === 'ultimate').map(skill => ({ ...skill, category: '奥義' })),
  ].map(skill => ({
    category: skill.category,
    name: skill.name,
    // 図鑑（サーバーが回数の行まで書く）と同じ文にする: カタログの文には回数が無いので、ここで足す。
    description: skillText(skill),
    energyCost: skill.energyCost,
    comboGaugeCost: skill.comboGaugeCost,
  }))
  return {
    id: character.id,
    name: character.name,
    kind: 'player',
    maxHp: character.maxHp,
    imageId: null,
    heightTier: 0,
    lifetimeTurns: null,
    isDiscovered: true,
    description: character.description?.trim() || 'キャラクター説明は未設定です。',
    traitDescription: character.traitDescription ?? '',
    traitName: character.traitName ?? null,
    traitEffects: character.traitEffects ?? null,
    classTraitName: character.classTraitName,
    classTraitEffects: character.classTraitEffects,
    actions,
    summonCards: [],
    characterClass: character.characterClass ?? 'Striker',
    deck: character.deck ?? [],
    energyPerTurn: character.energyPerTurn,
    drawPerTurn: character.drawPerTurn,
    attack: character.attack,
    defense: character.defense,
    playable: character.playable !== false,
  }
}

export function cardNames(catalog: CardCatalog): Record<string, string> {
  return Object.fromEntries(Object.entries(catalog).map(([id, entry]) => [id, entry.displayName ?? entry.name]))
}
