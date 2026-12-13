// Emberfall Tactics — game state, turn flow, input, and combat resolution.
// Rendering lives in render.js, rules in board.js, the raiders in ai.js.

import { PLAYER_SQUAD, ENEMY_FORCE, REINFORCEMENTS, REINFORCEMENT_TURN } from './config.js';
import {
  terrainAt, unitAt, living, reachableTiles, targetsFrom, forecast, key, inBounds,
} from './board.js';
import { planEnemyMove, enemyOrder } from './ai.js';
import { drawScene, VIEW_W, VIEW_H, TILE, BOARD_X, BOARD_Y } from './render.js';
import { makeRng } from './rng.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const baseSeed = Number.parseInt(params.get('seed') || '20261214', 10) || 20261214;
const shot = params.get('shot');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const state = {
  screen: 'title',
  help: false,
  turn: 1,
  phase: 'player',
  units: [],
  selected: null,
  mode: 'idle', // idle | selected | menu | target | healTarget | forecast | anim
  targetMode: 'attack',
  reachable: null,
  validTargets: [],
  healTargets: [],
  forecastTarget: null,
  forecastData: null,
  cursor: { x: 1, y: 3 },
  hover: null,
  mouse: null,
  buttons: [],
  log: [],
  floaters: [],
  embers: [],
  banner: null,
  shake: { t: 0, mag: 0 },
  hint: '',
  stats: { kills: 0, lost: 0 },
  rank: 'C',
  muted: false,
  time: 0,
  hasMoved: false,
  movedTiles: 0,
  preMove: null,
  reinforcementsArrived: false,
};

let rng = makeRng(baseSeed);
let generation = 0;
let restartCount = 0;

for (let i = 0; i < 46; i++) {
  state.embers.push({
    x: Math.random() * VIEW_W,
    y: Math.random() * VIEW_H,
    r: 1 + Math.random() * 2.2,
    speed: 9 + Math.random() * 22,
    drift: Math.random() * Math.PI * 2,
    phase: Math.random() * Math.PI * 2,
  });
}

function spawnUnit(def) {
  return {
    ...def,
    hp: def.maxHp,
    alive: true,
    done: false,
    drawX: def.x,
    drawY: def.y,
    flash: 0,
    deathT: 0,
    lungeX: 0,
    lungeY: 0,
    bobPhase: Math.random() * Math.PI * 2,
  };
}

function addLog(text, color) {
  state.log.push({ text, color });
  if (state.log.length > 40) state.log.shift();
  statusEl.textContent = text;
}

function addFloater(unit, text, color, big = false) {
  state.floaters.push({ x: unit.x, y: unit.y, text, color, big, t: 1.25, life: 1.25 });
}

function showBanner(text, sub = '') {
  state.banner = { text, sub, t: 1.6 };
}

function resetBattle(toScreen = 'battle') {
  generation++;
  rng = makeRng(baseSeed + restartCount * 7919);
  state.units = [...PLAYER_SQUAD, ...ENEMY_FORCE].map(spawnUnit);
  state.turn = 1;
  state.phase = 'player';
  state.screen = toScreen;
  state.help = false;
  state.selected = null;
  state.mode = 'idle';
  state.reachable = null;
  state.validTargets = [];
  state.healTargets = [];
  state.forecastTarget = null;
  state.forecastData = null;
  state.log = [];
  state.floaters = [];
  state.banner = null;
  state.stats = { kills: 0, lost: 0 };
  state.hasMoved = false;
  state.movedTiles = 0;
  state.preMove = null;
  state.reinforcementsArrived = false;
  state.cursor = { x: 1, y: 3 };
  addLog('Dusk. The raiders are coming for the ford.', '#e8d9b0');
  addLog('Hold the bridges. Break Captain Vorath.', '#e8d9b0');
}

function startBattle() {
  resetBattle('battle');
  showBanner('Turn 1 — Player Phase', 'Hold the Ashen Ford');
  sound.phase();
  const seren = state.units.find((u) => u.id === 'seren');
  selectUnit(seren);
}

function rankFor() {
  const { lost } = state.stats;
  if (lost === 0 && state.turn <= 7) return 'S';
  if (lost <= 1 && state.turn <= 9) return 'A';
  if (lost <= 2) return 'B';
  return 'C';
}

function checkEnd() {
  if (state.screen !== 'battle') return true;
  const enemyCaptain = state.units.find((u) => u.side === 'enemy' && u.captain);
  const playerCaptain = state.units.find((u) => u.side === 'player' && u.captain);
  if (!enemyCaptain.alive || living(state.units, 'enemy').length === 0) {
    state.screen = 'victory';
    state.rank = rankFor();
    state.selected = null;
    state.mode = 'idle';
    addLog('Vorath is broken — the raiders scatter!', '#ffe9a8');
    sound.victory();
    return true;
  }
  if (!playerCaptain.alive || living(state.units, 'player').length === 0) {
    state.screen = 'defeat';
    state.selected = null;
    state.mode = 'idle';
    addLog('Seren has fallen. The ford is lost.', '#f0937f');
    sound.defeat();
    return true;
  }
  return false;
}

// ------------------------------------------------------------- selection
function refreshTargets(unit) {
  state.validTargets = targetsFrom(unit, state.units, unit.x, unit.y, 'attack');
  state.healTargets = unit.heal ? targetsFrom(unit, state.units, unit.x, unit.y, 'heal') : [];
}

function selectUnit(unit) {
  state.selected = unit;
  state.mode = 'selected';
  state.hasMoved = false;
  state.movedTiles = 0;
  state.preMove = { x: unit.x, y: unit.y };
  state.reachable = reachableTiles(unit, state.units);
  state.cursor = { x: unit.x, y: unit.y };
  refreshTargets(unit);
  sound.select();
}

function deselect() {
  state.selected = null;
  state.mode = 'idle';
  state.reachable = null;
  state.validTargets = [];
  state.healTargets = [];
  state.forecastTarget = null;
  state.forecastData = null;
}

async function finishUnit(unit) {
  unit.done = true;
  deselect();
  if (checkEnd()) return;
  const ready = living(state.units, 'player').filter((u) => !u.done);
  if (ready.length === 0 && state.phase === 'player' && state.screen === 'battle') {
    const gen = generation;
    await sleep(550);
    if (gen === generation && state.phase === 'player') endPlayerTurn();
  } else if (ready.length) {
    state.cursor = { x: ready[0].x, y: ready[0].y };
  }
}

// -------------------------------------------------------------- movement
async function animateMove(unit, path, gen) {
  state.mode = 'anim';
  for (const step of path.slice(1)) {
    const fromX = unit.drawX;
    const fromY = unit.drawY;
    const frames = 6;
    for (let i = 1; i <= frames; i++) {
      if (gen !== generation) return false;
      unit.drawX = fromX + (step.x - fromX) * (i / frames);
      unit.drawY = fromY + (step.y - fromY) * (i / frames);
      await sleep(15);
    }
    sound.moveStep();
  }
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  unit.drawX = unit.x;
  unit.drawY = unit.y;
  return gen === generation;
}

// ---------------------------------------------------------------- combat
function applyDamage(unit, amount, sourceName) {
  unit.hp -= amount;
  unit.flash = 0.9;
  addFloater(unit, `-${amount}`, unit.side === 'player' ? '#ff8a7a' : '#ffe9a8', amount >= 12);
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0;
    unit.alive = false;
    unit.deathT = 1;
    if (unit.side === 'enemy') state.stats.kills++;
    else state.stats.lost++;
    addLog(`${unit.name} is down!`, unit.side === 'enemy' ? '#9fd89f' : '#f0937f');
    sound.death();
  } else if (sourceName) {
    addLog(`${sourceName} hits ${unit.name.split(' ')[0]} for ${amount}.`,
      unit.side === 'player' ? '#f0b09a' : '#cfe8c0');
  }
}

async function resolveStrike(attacker, defender, numbers, gen, isCounter = false) {
  const dx = Math.sign(defender.x - attacker.x);
  const dy = Math.sign(defender.y - attacker.y);
  attacker.lungeX = dx * 15;
  attacker.lungeY = dy * 15;
  sound.swing();
  await sleep(150);
  if (gen !== generation) return;
  attacker.lungeX = 0;
  attacker.lungeY = 0;
  if (!rng.chance(numbers.hit)) {
    addFloater(defender, 'MISS', '#bcd6ff');
    addLog(`${attacker.name.split(' ')[0]}${isCounter ? ' counter' : ''} misses ${defender.name.split(' ')[0]} `
      + `(${terrainAt(defender.x, defender.y).name}).`, '#bcd6ff');
    sound.miss();
    await sleep(300);
    return;
  }
  const crit = rng.chance(numbers.crit);
  const damage = crit ? Math.ceil(numbers.damage * 1.5) : numbers.damage;
  if (crit) {
    addFloater(defender, 'CRIT!', '#ffd24a', true);
    sound.crit();
  } else {
    sound.hit();
  }
  state.shake = { t: 0.28, mag: crit ? 9 : 5 };
  applyDamage(defender, damage, attacker.name.split(' ')[0]);
  await sleep(380);
}

async function resolveAttack(attacker, defender, movedTiles, gen) {
  state.mode = 'anim';
  const fc = forecast(attacker, defender, state.units, attacker.x, attacker.y, movedTiles);
  await resolveStrike(attacker, defender, fc.strike, gen);
  if (gen !== generation) return;
  // Ember splash scorches everyone standing beside the target.
  for (const splash of fc.splash) {
    if (splash.unit.alive) {
      addFloater(splash.unit, 'splash', '#ffc98a');
      applyDamage(splash.unit, splash.damage, null);
      addLog(`Splash burns ${splash.unit.name.split(' ')[0]} for ${splash.damage}.`, '#ffc98a');
    }
  }
  if (fc.splash.length) await sleep(320);
  if (checkEnd()) return;
  if (defender.alive && attacker.alive && fc.counter) {
    await sleep(160);
    await resolveStrike(defender, attacker, fc.counter, gen, true);
  }
  checkEnd();
}

async function resolveHeal(healer, ally, gen) {
  state.mode = 'anim';
  healer.lungeX = Math.sign(ally.x - healer.x) * 8;
  healer.lungeY = Math.sign(ally.y - healer.y) * 8;
  await sleep(180);
  if (gen !== generation) return;
  healer.lungeX = 0;
  healer.lungeY = 0;
  const amount = Math.min(healer.heal, ally.maxHp - ally.hp);
  ally.hp += amount;
  addFloater(ally, `+${amount}`, '#7dffb0', true);
  addLog(`${healer.name.split(' ')[0]} mends ${ally.name.split(' ')[0]} for ${amount} HP.`, '#9fe8b8');
  sound.heal();
  await sleep(420);
}

function fortHealing(side) {
  for (const unit of living(state.units, side)) {
    if (terrainAt(unit.x, unit.y).key === 'fort' && unit.hp < unit.maxHp) {
      const amount = Math.min(6, unit.maxHp - unit.hp);
      unit.hp += amount;
      addFloater(unit, `+${amount}`, '#7dffb0');
      addLog(`${unit.name.split(' ')[0]} rests at the fort (+${amount} HP).`, '#9fe8b8');
    }
  }
}

// ------------------------------------------------------------ player flow
async function playerMoveTo(tile) {
  const unit = state.selected;
  const gen = generation;
  state.movedTiles = tile.path.length - 1;
  const ok = await animateMove(unit, tile.path, gen);
  if (!ok || checkEnd()) return;
  state.hasMoved = true;
  state.selected = unit;
  state.mode = 'menu';
  state.reachable = null;
  refreshTargets(unit);
  sound.confirm();
}

function openForecast(target) {
  const unit = state.selected;
  state.forecastTarget = target;
  state.forecastData = forecast(unit, target, state.units, unit.x, unit.y, state.movedTiles);
  state.mode = 'forecast';
  sound.select();
}

async function confirmStrike() {
  const attacker = state.selected;
  const defender = state.forecastTarget;
  const moved = state.movedTiles;
  const gen = generation;
  state.forecastTarget = null;
  state.forecastData = null;
  await resolveAttack(attacker, defender, moved, gen);
  if (gen !== generation || state.screen !== 'battle') return;
  await finishUnit(attacker);
}

async function confirmHeal(ally) {
  const healer = state.selected;
  const gen = generation;
  await resolveHeal(healer, ally, gen);
  if (gen !== generation || state.screen !== 'battle') return;
  await finishUnit(healer);
}

function enterTargeting(mode) {
  state.targetMode = mode;
  state.mode = mode === 'heal' ? 'healTarget' : 'target';
  if (mode === 'heal') state.validTargets = state.healTargets;
  else refreshTargets(state.selected);
  sound.select();
}

function backFromTargeting() {
  if (state.hasMoved) {
    state.mode = 'menu';
    refreshTargets(state.selected);
  } else {
    state.mode = 'selected';
    state.reachable = reachableTiles(state.selected, state.units);
    refreshTargets(state.selected);
  }
  sound.cancel();
}

function undoMove() {
  const unit = state.selected;
  if (!unit || !state.preMove) return;
  unit.x = state.preMove.x;
  unit.y = state.preMove.y;
  unit.drawX = unit.x;
  unit.drawY = unit.y;
  state.hasMoved = false;
  state.movedTiles = 0;
  state.mode = 'selected';
  state.reachable = reachableTiles(unit, state.units);
  refreshTargets(unit);
  addLog(`${unit.name.split(' ')[0]} steps back.`, '#c9b896');
  sound.cancel();
}

function clickTile(x, y) {
  if (state.screen !== 'battle' || state.phase !== 'player' || state.help) return;
  if (state.mode === 'anim' || state.mode === 'forecast') return;
  state.cursor = { x, y };
  const clicked = unitAt(state.units, x, y);
  const sel = state.selected;

  if (state.mode === 'target' || state.mode === 'healTarget') {
    if (clicked && state.validTargets.includes(clicked)) {
      if (state.mode === 'healTarget') confirmHeal(clicked);
      else openForecast(clicked);
    } else {
      sound.cancel();
    }
    return;
  }
  if (sel && (state.mode === 'selected' || state.mode === 'menu')) {
    if (clicked && clicked.side === 'enemy' && state.validTargets.includes(clicked)) {
      openForecast(clicked);
      return;
    }
    if (sel.heal && clicked && state.healTargets.includes(clicked)) {
      confirmHeal(clicked);
      return;
    }
    if (state.mode === 'selected') {
      const tile = state.reachable && state.reachable.get(key(x, y));
      if (tile && (tile.x !== sel.x || tile.y !== sel.y)) {
        playerMoveTo(tile);
        return;
      }
      if (clicked === sel) {
        // Clicking the selected unit again: act from here.
        state.hasMoved = true;
        state.mode = 'menu';
        state.reachable = null;
        refreshTargets(sel);
        sound.confirm();
        return;
      }
    }
  }
  if (clicked && clicked.side === 'player' && !clicked.done) {
    if (state.mode === 'menu') return; // finish the current unit first
    selectUnit(clicked);
    return;
  }
  if (state.mode === 'selected') deselect();
}

// ------------------------------------------------------------- enemy flow
function spawnReinforcements() {
  state.reinforcementsArrived = true;
  for (const def of REINFORCEMENTS) {
    let { x, y } = def;
    if (unitAt(state.units, x, y)) {
      const free = [];
      for (let yy = 0; yy < 8; yy++) {
        for (let xx = 9; xx < 11; xx++) {
          if (!unitAt(state.units, xx, yy) && terrainAt(xx, yy).key !== 'river') free.push({ x: xx, y: yy });
        }
      }
      if (!free.length) continue;
      ({ x, y } = free[0]);
    }
    const unit = spawnUnit({ ...def, x, y });
    state.units.push(unit);
    addFloater(unit, '!', '#ffd24a', true);
  }
  addLog('Horns from the east — raider riders arrive!', '#ffd24a');
  sound.horn();
}

async function enemyPhase(gen) {
  state.phase = 'enemy';
  deselect();
  showBanner(`Turn ${state.turn} — Enemy Phase`, 'The raiders press the ford');
  sound.phase();
  await sleep(950);
  if (gen !== generation) return;
  fortHealing('enemy');
  if (state.turn >= REINFORCEMENT_TURN && !state.reinforcementsArrived
    && living(state.units, 'enemy').some((u) => u.captain)) {
    spawnReinforcements();
    showBanner('Reinforcements!', 'Two raider riders from the east');
    await sleep(1000);
    if (gen !== generation) return;
  }
  for (const unit of living(state.units, 'enemy')) unit.done = false;
  let guard = 0;
  while (guard++ < 30) {
    const order = enemyOrder(state.units);
    if (!order.length) break;
    const unit = order[0];
    const plan = planEnemyMove(unit, state.units, state.turn);
    state.cursor = { x: unit.x, y: unit.y };
    if (plan.path.length > 1) {
      const ok = await animateMove(unit, plan.path, gen);
      if (!ok) return;
    }
    if (plan.action.type === 'attack' && plan.action.target.alive) {
      state.cursor = { x: plan.action.target.x, y: plan.action.target.y };
      await resolveAttack(unit, plan.action.target, plan.path.length - 1, gen);
    } else if (plan.action.type === 'heal' && plan.action.target.alive) {
      await resolveHeal(unit, plan.action.target, gen);
    } else {
      await sleep(220);
    }
    unit.done = true;
    if (gen !== generation || checkEnd()) return;
    await sleep(240);
  }
  if (gen !== generation || checkEnd()) return;
  state.turn++;
  state.phase = 'player';
  state.mode = 'idle';
  for (const unit of living(state.units, 'player')) unit.done = false;
  fortHealing('player');
  showBanner(`Turn ${state.turn} — Player Phase`, state.turn === REINFORCEMENT_TURN - 1
    ? 'Riders are coming next turn — dig in or finish it'
    : 'Hold the Ashen Ford');
  sound.phase();
  addLog(`— Turn ${state.turn}: your move. —`, '#e8d9b0');
  const ready = living(state.units, 'player').filter((u) => !u.done);
  if (ready.length) selectUnit(ready[0]);
}

function endPlayerTurn() {
  if (state.screen !== 'battle' || state.phase !== 'player' || state.mode === 'anim') return;
  deselect();
  addLog('You yield the field to the raiders…', '#c9b896');
  enemyPhase(generation);
}

// ------------------------------------------------------------------ input
function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW_W / rect.width),
    y: (event.clientY - rect.top) * (VIEW_H / rect.height),
  };
}

function tileFromPoint(point) {
  const x = Math.floor((point.x - BOARD_X) / TILE);
  const y = Math.floor((point.y - BOARD_Y) / TILE);
  return inBounds(x, y) ? { x, y } : null;
}

function handleButton(id) {
  sound.unlock();
  if (id === 'start') startBattle();
  else if (id === 'help') { state.help = true; sound.select(); }
  else if (id === 'closeHelp') { state.help = false; sound.cancel(); }
  else if (id === 'playAgain') { restartCount++; startBattle(); }
  else if (id === 'endTurn') endPlayerTurn();
  else if (id === 'attack' && state.selected) enterTargeting('attack');
  else if (id === 'heal' && state.selected) enterTargeting('heal');
  else if (id === 'wait' && state.selected) finishUnit(state.selected);
  else if (id === 'undo') undoMove();
  else if (id === 'confirmStrike') confirmStrike();
  else if (id === 'cancelForecast') {
    state.forecastTarget = null;
    state.forecastData = null;
    enterTargeting('attack');
  } else if (id === 'cancelSelect') {
    if (state.mode === 'target' || state.mode === 'healTarget') backFromTargeting();
    else if (state.mode === 'menu' && state.selected) finishUnit(state.selected);
    else deselect();
  }
}

canvas.addEventListener('mousemove', (event) => {
  state.mouse = toLogical(event);
  state.hover = tileFromPoint(state.mouse);
});
canvas.addEventListener('mouseleave', () => {
  state.mouse = null;
  state.hover = null;
});
canvas.addEventListener('click', (event) => {
  sound.unlock();
  const point = toLogical(event);
  state.mouse = point;
  const button = [...state.buttons].reverse()
    .find((b) => b.enabled && point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h);
  if (button) {
    handleButton(button.id);
    return;
  }
  const tile = tileFromPoint(point);
  if (tile) clickTile(tile.x, tile.y);
});

function moveCursor(dx, dy) {
  state.cursor = {
    x: Math.max(0, Math.min(10, state.cursor.x + dx)),
    y: Math.max(0, Math.min(7, state.cursor.y + dy)),
  };
  state.hover = { ...state.cursor };
  sound.cursor();
}

window.addEventListener('keydown', (event) => {
  sound.unlock();
  const k = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) event.preventDefault();
  if (k === 'm') {
    state.muted = sound.toggleMute();
    addLog(state.muted ? 'Sound muted.' : 'Sound on.', '#c9b896');
    return;
  }
  if (state.help) {
    if (k === 'escape' || k === 'h' || k === 'enter') state.help = false;
    return;
  }
  if (k === 'h') { state.help = true; return; }
  if (state.screen === 'title') {
    if (k === 'enter' || k === ' ') startBattle();
    return;
  }
  if (state.screen === 'victory' || state.screen === 'defeat') {
    if (k === 'r' || k === 'enter') { restartCount++; startBattle(); }
    return;
  }
  if (state.phase !== 'player' || state.mode === 'anim') return;
  if (k === 'arrowup' || (k === 'w' && state.mode !== 'menu')) moveCursor(0, -1);
  else if (k === 'arrowdown' || k === 's') moveCursor(0, 1);
  else if (k === 'arrowleft' || (k === 'a' && state.mode !== 'menu' && state.mode !== 'selected')) moveCursor(-1, 0);
  else if (k === 'arrowright' || k === 'd') moveCursor(1, 0);
  else if (k === 'tab') {
    const ready = living(state.units, 'player').filter((u) => !u.done && u !== state.selected);
    if (ready.length && state.mode !== 'menu') selectUnit(ready[0]);
  } else if (k === 'enter' || k === ' ') {
    if (state.mode === 'forecast') confirmStrike();
    else clickTile(state.cursor.x, state.cursor.y);
  } else if (k === 'escape') {
    if (state.mode === 'forecast') handleButton('cancelForecast');
    else if (state.mode === 'target' || state.mode === 'healTarget') backFromTargeting();
    else if (state.mode === 'menu' && state.selected) finishUnit(state.selected);
    else if (state.mode === 'selected') deselect();
  } else if (k === 'e') endPlayerTurn();
  else if (k === 'r') { restartCount++; startBattle(); }
  else if (k === 'a' && state.selected && (state.mode === 'menu' || state.mode === 'selected')) {
    if (state.validTargets.length) enterTargeting('attack');
  } else if (k === 'f' && state.selected?.heal && (state.mode === 'menu' || state.mode === 'selected')) {
    if (state.healTargets.length) enterTargeting('heal');
  } else if (k === 'u' && state.mode === 'menu') undoMove();
  else if (k === 'w' && state.mode === 'menu' && state.selected) finishUnit(state.selected);
});

// ------------------------------------------------------------- shot staging
function place(id, x, y, hp, done = false) {
  const unit = state.units.find((u) => u.id === id);
  unit.x = x;
  unit.y = y;
  unit.drawX = x;
  unit.drawY = y;
  unit.hp = hp;
  unit.done = done;
  return unit;
}

function stageShot(kind) {
  resetBattle('battle');
  if (kind === 'start') {
    state.screen = 'title';
    return;
  }
  if (kind === 'play') {
    state.turn = 3;
    place('seren', 3, 3, 27);
    place('bram', 2, 5, 22, true);
    place('lyra', 2, 2, 24);
    const mira = place('mira', 4, 3, 19);
    place('ansel', 2, 4, 26);
    place('vorath', 8, 3, 38);
    place('ghor', 6, 3, 24);
    place('spear', 6, 6, 20);
    place('bow', 8, 1, 22);
    place('hex', 9, 5, 22);
    place('rider', 7, 4, 17);
    place('acolyte', 9, 4, 24);
    state.log = [];
    addLog('— Turn 3: your move. —', '#e8d9b0');
    addLog('Lyra hits Ghor for 6 from the emberpines.', '#cfe8c0');
    addLog('Kett charges Bram for 8. Ansel, mend him!', '#f0b09a');
    addLog('Mira holds the bridge mouth. Strike!', '#ffe9a8');
    selectUnit(mira);
    state.cursor = { x: 6, y: 3 };
    state.hover = { x: 6, y: 3 };
    state.floaters.push({ x: 6, y: 3, text: '-7', color: '#ffe9a8', big: true, t: 62, life: 99 });
    return;
  }
  if (kind === 'end') {
    state.turn = 6;
    state.stats = { kills: 7, lost: 1 };
    place('seren', 7, 3, 21);
    place('bram', 6, 5, 14);
    place('lyra', 5, 3, 18);
    place('mira', 6, 2, 16);
    const ansel = place('ansel', 4, 4, 0);
    ansel.alive = false;
    ansel.deathT = 0;
    for (const unit of living(state.units, 'enemy')) {
      unit.alive = false;
      unit.hp = 0;
      unit.deathT = 0;
    }
    state.log = [];
    addLog('Seren strikes Vorath for 9 — CRIT!', '#ffe9a8');
    addLog('Vorath is down!', '#9fd89f');
    addLog('Vorath is broken — the raiders scatter!', '#ffe9a8');
    state.screen = 'victory';
    state.rank = 'S';
    state.mode = 'idle';
    state.selected = null;
  }
}

// ------------------------------------------------------------------- loop
function hintFor() {
  if (state.screen === 'title') return 'Five companions. Seven raiders. One ford. Press Start.';
  if (state.screen === 'victory') return 'Victory! Press R or Play Again for another battle.';
  if (state.screen === 'defeat') return 'Defeat. Press R to try the ford again.';
  if (state.phase === 'enemy') return 'Enemy phase — the raiders are moving. Watch Seren!';
  if (state.mode === 'forecast') return 'Forecast: check the counter, then Strike (Enter) or go Back (Esc).';
  if (state.mode === 'target') return 'Choose a ringed enemy to attack. Esc goes back.';
  if (state.mode === 'healTarget') return 'Choose a ringed ally to heal. Esc goes back.';
  if (state.mode === 'menu') return 'Moved. Now Attack, Heal, Wait — or Undo the move.';
  if (state.mode === 'selected') {
    const name = state.selected.name.split(' ')[0];
    return `${name} selected: blue = move, red = strike range. Click a tile or a ringed foe.`;
  }
  const ready = living(state.units, 'player').filter((u) => !u.done).length;
  return ready
    ? `${ready} unit${ready === 1 ? '' : 's'} ready. Click one, or press Tab. E ends the turn.`
    : 'All units have acted — ending the turn…';
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;
  for (const ember of state.embers) {
    ember.y -= ember.speed * dt;
    ember.x += Math.sin(state.time * 0.9 + ember.drift) * 14 * dt;
    if (ember.y < -6) {
      ember.y = VIEW_H + 6;
      ember.x = Math.random() * VIEW_W;
    }
  }
  state.floaters = state.floaters.filter((f) => (f.t -= dt) > 0);
  if (state.banner) state.banner.t -= dt;
  if (state.shake.t > 0) state.shake.t -= dt;
  for (const unit of state.units) {
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt * 2.4);
    if (!unit.alive && unit.deathT > 0) unit.deathT = Math.max(0, unit.deathT - dt * 0.55);
  }
  state.hint = hintFor();
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}

if (shot === 'start' || shot === 'play' || shot === 'end') stageShot(shot);
else resetBattle('title');
requestAnimationFrame(frame);
