// Enemy brain: each raider scores every reachable square paired with every
// target it could strike from there, then takes the best bargain. Healers
// mend first; Captain Vorath hangs back until the fight reaches him.

import {
  manhattan, reachableTiles, targetsFrom, forecast, expectedDamage, terrainAt, living, key, inBounds,
} from './board.js';

// Terrain-cost distance to the nearest player, ignoring units: the river
// makes straight-line distance lie, so raiders advance along this field
// and naturally funnel toward the bridges.
function distanceField(players) {
  const dist = new Map();
  const frontier = [];
  for (const p of players) {
    dist.set(key(p.x, p.y), 0);
    frontier.push({ x: p.x, y: p.y, d: 0 });
  }
  while (frontier.length) {
    frontier.sort((a, b) => a.d - b.d);
    const cur = frontier.shift();
    if (cur.d > dist.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const cost = terrainAt(nx, ny).moveCost;
      if (!Number.isFinite(cost)) continue;
      const d = cur.d + cost;
      const k = key(nx, ny);
      if (dist.has(k) && dist.get(k) <= d) continue;
      dist.set(k, d);
      frontier.push({ x: nx, y: ny, d });
    }
  }
  return dist;
}

function terrainValue(x, y) {
  const t = terrainAt(x, y);
  return t.defense * 1.6 + t.evade * 0.06 + (t.key === 'hill' ? 1.2 : 0);
}

// How dangerous a square is: player units who could reach-and-hit it next
// phase, weighted by their attack. Raiders prefer not to end in a kill box.
function exposureAt(x, y, players) {
  let danger = 0;
  for (const p of players) {
    const reach = p.mov + p.maxRange;
    if (manhattan(x, y, p.x, p.y) <= reach) danger += p.atk * 0.55;
  }
  return danger;
}

function scoreAttack(unit, units, tile, target, players) {
  const moved = tile.path.length - 1;
  const fc = forecast(unit, target, units, tile.x, tile.y, moved);
  let score = expectedDamage(fc.strike) * 2.2;
  // Finishing a wounded foe is worth a great deal; killing the captain, all.
  if (fc.strike.damage >= target.hp) score += 34;
  else score += (1 - target.hp / target.maxHp) * 9;
  if (target.captain) score += 16;
  if (target.kind === 'cleric' || target.kind === 'mage' || target.kind === 'archer') score += 5;
  for (const s of fc.splash) score += s.damage * 1.1 + (s.damage >= s.unit.hp ? 18 : 0);
  // A counter that could kill the attacker is a bad trade.
  if (fc.counter) {
    score -= expectedDamage(fc.counter) * 1.15;
    if (fc.counter.damage >= unit.hp) score -= 22;
  }
  score += terrainValue(tile.x, tile.y);
  score -= exposureAt(tile.x, tile.y, players) * (unit.hp < unit.maxHp * 0.4 ? 0.5 : 0.22);
  // Ranged raiders keep their distance from blades.
  if (unit.maxRange > 1) {
    for (const p of players) {
      if (p.maxRange === 1 && manhattan(tile.x, tile.y, p.x, p.y) === 1) score -= 7;
    }
  }
  return score;
}

// Plan one enemy activation. Returns { path, action } where action is
// { type:'attack'|'heal', target } or { type:'wait' }.
export function planEnemyMove(unit, units, turn) {
  const players = living(units, 'player');
  const tiles = [...reachableTiles(unit, units).values()];
  const healer = unit.heal && (unit.kind === 'acolyte' || unit.kind === 'cleric');

  // Healers mend the most wounded ally they can reach before anything else.
  if (healer) {
    let bestHeal = null;
    for (const tile of tiles) {
      for (const ally of targetsFrom(unit, units, tile.x, tile.y, 'heal')) {
        const missing = ally.maxHp - ally.hp;
        if (missing < 4) continue;
        const score = Math.min(missing, unit.heal) * 2 + (ally.captain ? 14 : 0)
          + terrainValue(tile.x, tile.y) - exposureAt(tile.x, tile.y, players) * 0.3;
        if (!bestHeal || score > bestHeal.score) bestHeal = { tile, target: ally, score };
      }
    }
    if (bestHeal) {
      return { path: bestHeal.tile.path, action: { type: 'heal', target: bestHeal.target } };
    }
  }

  // Vorath holds the east bank until threatened, hurt, or the battle is old.
  const captainHolding = unit.captain
    && unit.hp > unit.maxHp * 0.65
    && turn < 4
    && players.every((p) => manhattan(p.x, p.y, unit.x, unit.y) > 4);

  let bestAttack = null;
  for (const tile of tiles) {
    if (captainHolding && tile.x < 7) continue;
    for (const target of targetsFrom(unit, units, tile.x, tile.y, 'attack')) {
      const score = scoreAttack(unit, units, tile, target, players);
      if (!bestAttack || score > bestAttack.score) bestAttack = { tile, target, score };
    }
  }
  // Only commit to a swing that is at least a fair trade.
  if (bestAttack && bestAttack.score > 4) {
    return { path: bestAttack.tile.path, action: { type: 'attack', target: bestAttack.target } };
  }

  // Otherwise advance: close on the nearest player (the captain counts
  // double), favouring cover, and never dawdling on a bridge.
  const field = distanceField(players);
  let bestTile = tiles[0];
  let bestScore = -Infinity;
  for (const tile of tiles) {
    if (captainHolding && tile.x < 7) continue;
    const nearest = field.get(key(tile.x, tile.y)) ?? 30;
    let score = -nearest * 3 + terrainValue(tile.x, tile.y);
    if (terrainAt(tile.x, tile.y).key === 'bridge') score -= 2.5;
    if (healer) {
      // Stay near the raiders she mends, behind the front line.
      const allies = living(units, 'enemy').filter((u) => u !== unit);
      const nearAlly = Math.min(...allies.map((a) => manhattan(tile.x, tile.y, a.x, a.y)));
      score = -Math.abs(nearAlly - 2) * 2.4 - nearest * 0.8 + terrainValue(tile.x, tile.y);
    }
    if (unit.captain && captainHolding) score -= Math.abs(tile.x - 9) * 2;
    score -= exposureAt(tile.x, tile.y, players) * 0.12;
    if (score > bestScore) {
      bestScore = score;
      bestTile = tile;
    }
  }
  return { path: bestTile.path, action: { type: 'wait' } };
}

// Activation order: riders and brutes first, the captain last, so the
// raiders screen Vorath the way a sensible war-band would.
export function enemyOrder(units) {
  const weight = { rider: 0, brute: 1, spear: 2, knight: 3, archer: 4, mage: 5, acolyte: 6 };
  return living(units, 'enemy')
    .filter((u) => !u.done)
    .sort((a, b) => {
      if (a.captain !== b.captain) return a.captain ? 1 : -1;
      return (weight[a.kind] ?? 3) - (weight[b.kind] ?? 3);
    });
}
