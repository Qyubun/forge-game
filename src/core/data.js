// All tunable numbers live here.
export const METALS = {
  copper:   { id: 'copper',   name: '銅',      minLayer: 1, value: 20,    melt: [30, 45], hard: 3,  weight: 4, element: null,      clue: 'redStreak', color: 0xd9783c },
  tin:      { id: 'tin',      name: '錫',      minLayer: 1, value: 15,    melt: [20, 35], hard: 2,  weight: 3, element: null,      clue: 'dull',      color: 0xb8bcc2 },
  iron:     { id: 'iron',     name: '鉄',      minLayer: 1, value: 30,    melt: [55, 70], hard: 5,  weight: 5, element: null,      clue: 'redStreak', color: 0x7c7f86 },
  silver:   { id: 'silver',   name: '銀',      minLayer: 3, value: 80,    melt: [40, 55], hard: 3,  weight: 4, element: 'ice',     clue: 'waterSeep', color: 0xe4ecf2 },
  gold:     { id: 'gold',     name: '金',      minLayer: 4, value: 150,   melt: [45, 58], hard: 2,  weight: 7, element: null,      clue: 'glint',     color: 0xf2c440 },
  kurogane: { id: 'kurogane', name: '黒鋼石',  minLayer: 6, value: 220,   melt: [70, 82], hard: 8,  weight: 7, element: 'fire',    clue: 'dull',      color: 0x33303a },
  mithril:  { id: 'mithril',  name: 'ミスリル', minLayer: 7, value: 400,   melt: [62, 75], hard: 7,  weight: 1, element: 'thunder', clue: 'glint',     color: 0x8fe3ff },
  starIron: { id: 'starIron', name: '星鉄',    minLayer: 5, value: 30000, melt: [85, 95], hard: 10, weight: 2, element: 'star',    clue: 'glint',     color: 0xc9b6ff, legendary: true },
};

export const ALLOYS = {
  bronze:       { id: 'bronze',       name: '青銅',   a: 'copper',   b: 'tin',    ratio: [0.60, 0.80], hard: 5, weight: 4, element: null,      value: 60,   color: 0xb07a3a },
  electrum:     { id: 'electrum',     name: '琥珀金', a: 'gold',     b: 'silver', ratio: [0.40, 0.60], hard: 4, weight: 5, element: 'ice',     value: 380,  color: 0xe8d58a },
  redGold:      { id: 'redGold',      name: '赤金',   a: 'gold',     b: 'copper', ratio: [0.60, 0.80], hard: 4, weight: 6, element: 'fire',    value: 320,  color: 0xe58a5a },
  silverSteel:  { id: 'silverSteel',  name: '銀鋼',   a: 'silver',   b: 'iron',   ratio: [0.30, 0.50], hard: 6, weight: 4, element: 'ice',     value: 220,  color: 0xaab6c4 },
  blackSteel:   { id: 'blackSteel',   name: '黒鋼',   a: 'kurogane', b: 'iron',   ratio: [0.50, 0.70], hard: 9, weight: 6, element: 'fire',    value: 520,  color: 0x2a2630 },
  mithrilSteel: { id: 'mithrilSteel', name: '魔銀鋼', a: 'mithril',  b: 'iron',   ratio: [0.40, 0.60], hard: 8, weight: 2, element: 'thunder', value: 900,  color: 0x6fc4e0 },
  moonWhite:    { id: 'moonWhite',    name: '月白鋼', a: 'tin',      b: 'silver', ratio: [0.50, 0.60], hard: 5, weight: 3, element: 'ice',     value: 260,  color: 0xf0f4ff, hidden: true },
  sunGold:      { id: 'sunGold',      name: '陽光金', a: 'mithril',  b: 'gold',   ratio: [0.30, 0.40], hard: 6, weight: 3, element: 'fire',    value: 1200, color: 0xffb030, hidden: true },
};

export const MATERIALS = { ...METALS, ...ALLOYS };

export const ITEM_TYPES = {
  sword:  { id: 'sword',  name: '剣', hardMul: 1.0, weightMul: 1.0, valueMul: 1.0 },
  axe:    { id: 'axe',    name: '斧', hardMul: 1.2, weightMul: 1.5, valueMul: 1.1 },
  shield: { id: 'shield', name: '盾', hardMul: 1.4, weightMul: 2.0, valueMul: 1.2 },
};

export const ELEMENT_NAMES = { fire: '炎', ice: '氷', thunder: '雷', star: '星' };

export const RANKS = [
  { rep: 0,   name: '見習い',     depth: 2, rent: 100 },
  { rep: 30,  name: '町の鍛冶屋', depth: 3, rent: 150 },
  { rep: 80,  name: '腕利き',     depth: 5, rent: 220 },
  { rep: 180, name: '親方',       depth: 6, rent: 300 },
  { rep: 350, name: '名匠',       depth: 8, rent: 380 },
  { rep: 600, name: '王都の名工', depth: 9, rent: 450 },
];

export const TOOLS = {
  pickaxe: { name: 'つるはし', levels: [{ price: 0, power: 1 }, { price: 200, power: 2 }, { price: 600, power: 3 }, { price: 1500, power: 4 }] },
  lamp:    { name: 'ランプ',   levels: [{ price: 0, depth: 3, accuracy: 0.65 }, { price: 150, depth: 5, accuracy: 0.75 }, { price: 500, depth: 7, accuracy: 0.85 }, { price: 1200, depth: 9, accuracy: 0.92 }] },
  storage: { name: '倉庫',     levels: [{ price: 0, cap: 10 }, { price: 300, cap: 20 }, { price: 900, cap: 30 }] },
};

export const CLUES = ['plain', 'redStreak', 'waterSeep', 'glint', 'dull'];

export const CONST = {
  START_MONEY: 800,
  START_FUEL: 8,
  FUEL_PRICE: 20,
  STAMINA_MAX: 30,
  SHELF_SLOTS: 6,
  ORDER_SLOTS: 3,
  STAR_IRON_CHANCE: 1 / 50000,
  DANGER_PER_SWING_PER_LAYER: 0.006,
  DANGER_SAFE: 0.15,
  CAVEIN_LOSS: 0.5,
  PITY_STEP: 0.1,
  PITY_CAP: 3,
  EMPTY_CHANCE: 0.45,
  RARE_VALUE: 80,
  ORDER_REP_BASE: 4,
  ORDER_REP_PER_RANK: 2,
  SAVE_KEY: 'forge-save-v1',
};
