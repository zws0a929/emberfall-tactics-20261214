// Emberfall Tactics — static game data: the Ashen Ford map, terrain rules,
// and the two squads. Everything here is plain data; rules live in board.js.

export const COLS = 11;
export const ROWS = 8;

// The Ashen Ford: a river splits the field, crossed by two plank bridges.
//   . plains   F forest   H hill   ~ river   B bridge   T fort
export const MAP_ROWS = [
  '.F..H~..F..',
  '..F..~.H.F.',
  'H..F.~F...H',
  '....FB..F..',
  'T.F..~...F.',
  '...H.~.F..T',
  '.F...B..H..',
  '..H.F~F..F.',
];

export const TERRAIN = {
  '.': {
    key: 'plain', name: 'Ashen Plain', moveCost: 1, defense: 0, evade: 0,
    blurb: 'Open ground. No cover, no hindrance.',
  },
  F: {
    key: 'forest', name: 'Emberpine Forest', moveCost: 2, defense: 2, evade: 15,
    blurb: '+2 DEF, +15 evade. Slow going (2 move).',
  },
  H: {
    key: 'hill', name: 'Cinder Hill', moveCost: 2, defense: 1, evade: 10,
    blurb: '+1 DEF, +10 evade, +10 hit; ranged units +1 range.',
  },
  '~': {
    key: 'river', name: 'River Sarn', moveCost: Infinity, defense: 0, evade: 0,
    blurb: 'Impassable. Cross at a bridge.',
  },
  B: {
    key: 'bridge', name: 'Plank Bridge', moveCost: 1, defense: 0, evade: 0,
    blurb: 'The only way over the Sarn. No cover — hold it or hurry.',
  },
  T: {
    key: 'fort', name: 'Watch Fort', moveCost: 1, defense: 3, evade: 10, heal: 6,
    blurb: '+3 DEF, +10 evade. Restores 6 HP at the start of your phase.',
  },
};

// kind drives the drawn icon and the special rules in board.js:
//   knight  sturdy captain, balanced
//   cavalry long move, +3 damage after moving 3+ tiles (charge)
//   archer  range 2-3, cannot counter adjacent foes
//   mage    range 1-2, splash damage, ignores terrain defense
//   cleric  range 1-2, can heal allies instead of attacking
//   brute   huge HP, slow
//   spear   +4 damage against cavalry
//   rider   enemy cavalry, charges like Bram
//   acolyte enemy healer
export const PLAYER_SQUAD = [
  {
    id: 'seren', name: 'Seren Vale', title: 'Captain · Knight', kind: 'knight',
    side: 'player', captain: true, x: 1, y: 3,
    maxHp: 34, atk: 11, def: 5, mov: 4, minRange: 1, maxRange: 1, hit: 90, crit: 15,
    trait: 'Captain. If Seren falls, the ford is lost.',
  },
  {
    id: 'bram', name: 'Bram Holt', title: 'Cavalry', kind: 'cavalry',
    side: 'player', x: 1, y: 5,
    maxHp: 30, atk: 10, def: 4, mov: 6, minRange: 1, maxRange: 1, hit: 90, crit: 10,
    trait: 'Charge: +3 damage after moving 3+ tiles.',
  },
  {
    id: 'lyra', name: 'Lyra Quill', title: 'Archer', kind: 'archer',
    side: 'player', x: 0, y: 2,
    maxHp: 24, atk: 9, def: 2, mov: 4, minRange: 2, maxRange: 3, hit: 95, crit: 20,
    trait: 'Range 2-3. Deadly from a hill (+1 range).',
  },
  {
    id: 'mira', name: 'Mira Ash', title: 'Ember Mage', kind: 'mage',
    side: 'player', x: 0, y: 6,
    maxHp: 22, atk: 12, def: 1, mov: 4, minRange: 1, maxRange: 2, hit: 85, crit: 10,
    trait: 'Splash: neighbours of the target take 40%. Ignores terrain DEF.',
  },
  {
    id: 'ansel', name: 'Ansel Rue', title: 'Cleric', kind: 'cleric',
    side: 'player', x: 0, y: 4,
    maxHp: 26, atk: 7, def: 3, mov: 4, minRange: 1, maxRange: 2, hit: 85, crit: 5,
    heal: 12,
    trait: 'Heal an ally for 12 HP (range 1-2) instead of attacking.',
  },
];

export const ENEMY_FORCE = [
  {
    id: 'vorath', name: 'Vorath', title: 'Raider Captain', kind: 'knight',
    side: 'enemy', captain: true, x: 9, y: 3,
    maxHp: 38, atk: 12, def: 6, mov: 4, minRange: 1, maxRange: 1, hit: 88, crit: 12,
    trait: 'Break him and the raiders scatter.',
  },
  {
    id: 'ghor', name: 'Ghor', title: 'Brute', kind: 'brute',
    side: 'enemy', x: 8, y: 2,
    maxHp: 36, atk: 11, def: 3, mov: 3, minRange: 1, maxRange: 1, hit: 82, crit: 8,
    trait: 'Slow, but hits like a falling gate.',
  },
  {
    id: 'spear', name: 'Pell', title: 'Spearman', kind: 'spear',
    side: 'enemy', x: 8, y: 5,
    maxHp: 28, atk: 9, def: 4, mov: 4, minRange: 1, maxRange: 1, hit: 88, crit: 8,
    trait: '+4 damage against cavalry. Keep Bram clear.',
  },
  {
    id: 'bow', name: 'Sable', title: 'Raider Archer', kind: 'archer',
    side: 'enemy', x: 10, y: 1,
    maxHp: 22, atk: 8, def: 2, mov: 4, minRange: 2, maxRange: 3, hit: 90, crit: 15,
    trait: 'Range 2-3. Punishes anyone crossing open ground.',
  },
  {
    id: 'hex', name: 'Ilsa', title: 'Hexer', kind: 'mage',
    side: 'enemy', x: 10, y: 6,
    maxHp: 22, atk: 11, def: 1, mov: 4, minRange: 1, maxRange: 2, hit: 82, crit: 8,
    trait: 'Splash magic. Do not bunch up near her.',
  },
  {
    id: 'rider', name: 'Kett', title: 'Raider Rider', kind: 'rider',
    side: 'enemy', x: 8, y: 4,
    maxHp: 28, atk: 9, def: 3, mov: 6, minRange: 1, maxRange: 1, hit: 88, crit: 10,
    trait: 'Fast. Charges for +3 after moving 3+ tiles.',
  },
  {
    id: 'acolyte', name: 'Odile', title: 'Acolyte', kind: 'acolyte',
    side: 'enemy', x: 10, y: 4,
    maxHp: 24, atk: 6, def: 2, mov: 4, minRange: 1, maxRange: 2, hit: 82, crit: 5,
    heal: 10,
    trait: 'Mends raiders for 10 HP. Cut her down early.',
  },
];

// Two riders gallop in from the east edge at the start of this enemy phase.
export const REINFORCEMENT_TURN = 4;
export const REINFORCEMENTS = [
  {
    id: 'rein1', name: 'Tam', title: 'Raider Rider', kind: 'rider',
    side: 'enemy', x: 10, y: 0,
    maxHp: 26, atk: 9, def: 3, mov: 6, minRange: 1, maxRange: 1, hit: 88, crit: 10,
    trait: 'Reinforcement. Fast and eager.',
  },
  {
    id: 'rein2', name: 'Vey', title: 'Raider Rider', kind: 'rider',
    side: 'enemy', x: 10, y: 7,
    maxHp: 26, atk: 9, def: 3, mov: 6, minRange: 1, maxRange: 1, hit: 88, crit: 10,
    trait: 'Reinforcement. Fast and eager.',
  },
];

export const OBJECTIVE = 'Defeat Captain Vorath and his raiders';
export const OBJECTIVE_SUB = 'If Captain Seren falls, the ford is lost.';
