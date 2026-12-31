// 旧データで背景を借りていた7件も、現在はどちらの画面でも自分の絵を持つ。
export const dedicatedEventArt = new Map([
  'crossroads_signpost', 'cursed_mirror', 'fallen_porter', 'forbidden_archive', 'gamblers_table', 'whispering_chest',
].map(id => [id, id] as const))
dedicatedEventArt.set('thorn_chalice', 'thorn_chalice_2')

type Air = 'firefly' | 'dust' | 'spore' | 'ember'
type Point = readonly [number, number]
type Variant = {
  name: string
  focus: Point
  vanish: Point
  air: Air
  light: number
  noFire: boolean
  choices: 'left' | 'right'
}

// 主役の側へ寄せ、反対側に窓を置く。縦方向は横長の舞台と下端の会話窓を考慮する。
function variants(zone: string, entries: Record<string, [Point, Point, Air, number]>): ReadonlyMap<string, Variant> {
  return new Map(Object.entries(entries).map(([id, [focus, vanish, air, light]]) => [id, {
    name: `${id}_${zone}`, focus, vanish, air, light, noFire: air !== 'ember',
    choices: focus[0] < 0.5 ? 'right' : 'left',
  }]))
}

export const eventVariants = {
  basic: variants('basic', {}),
  forest: variants('forest', {}),
  shrine: variants('shrine', {
    crossroads_signpost: [[0.78, 0.61], [0.68, 0.39], 'dust', 0.92],
    fallen_porter: [[0.8, 0.67], [0.58, 0.44], 'firefly', 0.98],
    dew_orchard: [[0.82, 0.38], [0.63, 0.47], 'dust', 0.91],
    training_ground: [[0.21, 0.77], [0.46, 0.51], 'dust', 0.91],
    travelers_camp: [[0.28, 0.94], [0.45, 0.46], 'ember', 1.02],
    woodcutter_hut: [[0.79, 0.64], [0.64, 0.43], 'firefly', 0.95],
  }),
  cave: variants('cave', {
    alchemist_workshop: [[0.76, 0.66], [0.58, 0.44], 'spore', 0.94],
    blessing_fountain: [[0.23, 0.68], [0.38, 0.45], 'spore', 0.9],
    crossroads_signpost: [[0.78, 0.57], [0.49, 0.39], 'dust', 0.95],
    dew_orchard: [[0.73, 0.42], [0.49, 0.45], 'firefly', 0.97],
    ember_ferry: [[0.73, 0.7], [0.55, 0.5], 'ember', 0.87],
    fallen_porter: [[0.79, 0.71], [0.42, 0.45], 'dust', 0.98],
    forgotten_forge: [[0.82, 0.69], [0.48, 0.51], 'ember', 1.04],
    fortune_teller: [[0.81, 0.64], [0.44, 0.43], 'spore', 0.98],
    gamblers_table: [[0.78, 0.68], [0.43, 0.46], 'dust', 0.93],
    glass_kiln: [[0.84, 0.65], [0.48, 0.53], 'ember', 0.93],
    heroic_chronicle: [[0.76, 0.66], [0.49, 0.39], 'dust', 0.89],
    lost_caravan: [[0.78, 0.68], [0.4, 0.47], 'spore', 1.03],
    moonlit_garden: [[0.77, 0.53], [0.54, 0.48], 'firefly', 0.94],
    nightmare_bed: [[0.78, 0.78], [0.45, 0.49], 'spore', 1.02],
    old_library: [[0.82, 0.78], [0.38, 0.51], 'dust', 0.98],
    star_loom: [[0.78, 0.55], [0.46, 0.49], 'spore', 0.93],
    tide_stairs: [[0.78, 0.7], [0.58, 0.44], 'spore', 0.9],
    training_ground: [[0.21, 0.73], [0.4, 0.51], 'dust', 1],
    travelers_camp: [[0.19, 0.7], [0.48, 0.5], 'ember', 1.05],
    whispering_chest: [[0.83, 0.62], [0.51, 0.47], 'dust', 1.02],
    windmill_hill: [[0.81, 0.49], [0.49, 0.45], 'dust', 0.94],
    woodcutter_hut: [[0.81, 0.62], [0.44, 0.46], 'firefly', 0.99],
  }),
  kyoshoku: variants('kyoshoku', {
    crossroads_signpost: [[0.76, 0.22], [0.6, 0.52], 'dust', 0.96],
    blessing_fountain: [[0.23, 0.54], [0.72, 0.53], 'spore', 0.9],
    forgotten_forge: [[0.78, 0.57], [0.33, 0.55], 'ember', 0.9],
    moonlit_garden: [[0.77, 0.19], [0.32, 0.49], 'firefly', 0.94],
    sealed_vault: [[0.25, 0.4], [0.9, 0.49], 'dust', 0.96],
    star_loom: [[0.76, 0.27], [0.4, 0.43], 'spore', 0.94],
  }),
  hell: variants('hell', {
    alchemist_workshop: [[0.78, 0.64], [0.49, 0.46], 'ember', 0.95],
    blessing_fountain: [[0.18, 0.67], [0.44, 0.42], 'dust', 0.91],
    catacombs: [[0.72, 0.72], [0.45, 0.47], 'spore', 0.98],
    crossroads_signpost: [[0.79, 0.58], [0.54, 0.43], 'ember', 0.96],
    cursed_mirror: [[0.83, 0.55], [0.43, 0.42], 'spore', 0.94],
    forbidden_archive: [[0.78, 0.65], [0.5, 0.43], 'dust', 0.93],
    fortune_teller: [[0.81, 0.65], [0.46, 0.44], 'ember', 0.97],
    gamblers_table: [[0.76, 0.68], [0.48, 0.43], 'ember', 0.95],
    glass_kiln: [[0.83, 0.62], [0.51, 0.48], 'ember', 0.89],
    heroic_chronicle: [[0.76, 0.68], [0.45, 0.42], 'dust', 0.91],
    moonlit_garden: [[0.8, 0.55], [0.49, 0.48], 'firefly', 0.96],
    nightmare_bed: [[0.77, 0.72], [0.42, 0.48], 'dust', 1.02],
    old_library: [[0.81, 0.67], [0.43, 0.47], 'dust', 0.95],
    sealed_vault: [[0.77, 0.61], [0.48, 0.43], 'ember', 0.96],
    shady_merchant: [[0.79, 0.65], [0.52, 0.45], 'ember', 1.03],
    star_loom: [[0.78, 0.55], [0.44, 0.45], 'dust', 0.93],
    thorn_chalice: [[0.78, 0.6], [0.45, 0.43], 'dust', 0.97],
    tide_stairs: [[0.79, 0.71], [0.52, 0.51], 'ember', 0.98],
    travelers_camp: [[0.23, 0.69], [0.45, 0.45], 'ember', 0.97],
    whispering_chest: [[0.81, 0.7], [0.47, 0.45], 'ember', 0.95],
  }),
}

export const variantByName = new Map(Object.values(eventVariants)
  .flatMap(group => Array.from(group.values(), variant => [variant.name, variant] as const)))
