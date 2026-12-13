// Board rules: terrain lookup, Dijkstra movement with paths, attack ranges,
// and the combat forecast both the player panel and the enemy AI reason with.

import { COLS, ROWS, MAP_ROWS, TERRAIN } from './config.js';

export const key = (x, y) => `${x},${y}`;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function terrainAt(x, y) {
  return TERRAIN[MAP_ROWS[y][x]];
}

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function living(units, side) {
  return units.filter((u) => u.alive && u.side === side);
}

// Hills stretch a ranged unit's reach by one tile.
export function maxRangeFrom(unit, x, y) {
  const hillBonus = unit.maxRange > 1 && terrainAt(x, y).key === 'hill' ? 1 : 0;
  return unit.maxRange + hillBonus;
}

export function inRangeFrom(unit, fromX, fromY, target) {
  const d = manhattan(fromX, fromY, target.x, target.y);
  return d >= unit.minRange && d <= maxRangeFrom(unit, fromX, fromY);
}

// Every tile a unit can end its move on, with the cheapest path to each.
// Allies may be passed through but not stopped on; enemies block outright;
// the river blocks everyone. Returns a Map key -> {x, y, cost, path}.
export function reachableTiles(unit, units) {
  const best = new Map();
  const startKey = key(unit.x, unit.y);
  best.set(startKey, { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    const curEntry = best.get(key(cur.x, cur.y));
    if (!curEntry || cur.cost > curEntry.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const terrain = terrainAt(nx, ny);
      if (!Number.isFinite(terrain.moveCost)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + terrain.moveCost;
      if (cost > unit.mov) continue;
      const k = key(nx, ny);
      const prev = best.get(k);
      if (prev && prev.cost <= cost) continue;
      best.set(k, { x: nx, y: ny, cost, path: [...curEntry.path, { x: nx, y: ny }] });
      frontier.push({ x: nx, y: ny, cost });
    }
  }
  // Stopping on an ally is not allowed; the start tile always is.
  for (const [k, entry] of [...best]) {
    if (k === startKey) continue;
    if (unitAt(units, entry.x, entry.y)) best.delete(k);
  }
  return best;
}

// Tiles the unit could strike from a given square (its range diamond).
export function attackTilesFrom(unit, fromX, fromY) {
  const tiles = [];
  const maxR = maxRangeFrom(unit, fromX, fromY);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const d = manhattan(fromX, fromY, x, y);
      if (d >= unit.minRange && d <= maxR) tiles.push({ x, y });
    }
  }
  return tiles;
}

// Enemies (or, for a healer, wounded allies) the unit can act on from a square.
export function targetsFrom(unit, units, fromX, fromY, mode = 'attack') {
  return units.filter((other) => {
    if (!other.alive || other === unit) return false;
    if (mode === 'heal') {
      if (other.side !== unit.side || other.hp >= other.maxHp) return false;
    } else if (other.side === unit.side) {
      return false;
    }
    return inRangeFrom(unit, fromX, fromY, other);
  });
}

function strikeNumbers(attacker, defender, fromX, fromY, movedTiles) {
  const defTerrain = terrainAt(defender.x, defender.y);
  const atkTerrain = terrainAt(fromX, fromY);
  let power = attacker.atk;
  const notes = [];
  if ((attacker.kind === 'cavalry' || attacker.kind === 'rider') && movedTiles >= 3) {
    power += 3;
    notes.push('charge +3');
  }
  if (attacker.kind === 'spear' && defender.kind === 'cavalry') {
    power += 4;
    notes.push('anti-cavalry +4');
  }
  // Ember magic slips past cover and half of any armour.
  const isMagic = attacker.kind === 'mage' || attacker.kind === 'acolyte';
  const armour = isMagic ? Math.ceil(defender.def / 2) : defender.def;
  const cover = isMagic ? 0 : defTerrain.defense;
  if (isMagic) notes.push('magic ignores cover');
  const damage = Math.max(1, power - armour - cover);
  let hit = attacker.hit - defTerrain.evade;
  if (atkTerrain.key === 'hill') {
    hit += 10;
    notes.push('hill +10 hit');
  }
  if (defTerrain.evade) notes.push(`${defTerrain.name} evade`);
  hit = Math.max(35, Math.min(100, hit));
  return { damage, hit, crit: attacker.crit, notes };
}

// The full preview shown before the player commits, and scored by the AI:
// damage / hit / crit both ways, plus splash victims for mages.
export function forecast(attacker, defender, units, fromX, fromY, movedTiles = 0) {
  const strike = strikeNumbers(attacker, defender, fromX, fromY, movedTiles);
  let counter = null;
  if (inRangeFrom(defender, defender.x, defender.y, { x: fromX, y: fromY })) {
    const c = strikeNumbers(defender, attacker, defender.x, defender.y, 0);
    counter = { ...c, hit: Math.max(30, c.hit - 10) };
  }
  let splash = [];
  if (attacker.kind === 'mage' || attacker.kind === 'acolyte') {
    splash = units
      .filter((u) => u.alive && u.side === defender.side && u !== defender)
      .filter((u) => manhattan(u.x, u.y, defender.x, defender.y) === 1)
      .map((u) => ({ unit: u, damage: Math.max(1, Math.ceil(strike.damage * 0.4)) }));
  }
  return { strike, counter, splash };
}

// Expected damage of one strike, for AI scoring.
export function expectedDamage(numbers) {
  const critBonus = 1 + (numbers.crit / 100) * 0.5;
  return numbers.damage * (numbers.hit / 100) * critBonus;
}
