// Rendering: a dusk backdrop, a hand-drawn tile board (cached, with animated
// river water over it), distinct unit tokens, the side panel with unit cards
// and combat forecasts, and the title / help / end overlays. Buttons are
// registered into state.buttons each frame for main.js to hit-test.

import { COLS, ROWS, OBJECTIVE, OBJECTIVE_SUB } from './config.js';
import { terrainAt, unitAt, key, attackTilesFrom } from './board.js';
import { tileHash } from './rng.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
export const TILE = 70;
export const BOARD_X = 26;
export const BOARD_Y = 104;
const PANEL_X = 816;
const PANEL_W = 438;

const INK = '#f3e9d2';
const MUTED = '#c9b896';
const GOLD = '#e8b64c';
const PLAYER = '#1e8f8a';
const PLAYER_DARK = '#0f4f52';
const ENEMY = '#b23a3a';
const ENEMY_DARK = '#5e1d24';

export const tileCenter = (x, y) => ({
  px: BOARD_X + x * TILE + TILE / 2,
  py: BOARD_Y + y * TILE + TILE / 2,
});

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panelBox(ctx, x, y, w, h, fill = 'rgba(32,24,38,0.92)', stroke = 'rgba(232,182,76,0.35)') {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cy);
  return cy + lineHeight;
}

function drawButton(ctx, state, id, x, y, w, h, label, opts = {}) {
  const enabled = opts.enabled !== false;
  const hovered = state.mouse && state.mouse.x >= x && state.mouse.x <= x + w
    && state.mouse.y >= y && state.mouse.y <= y + h;
  state.buttons.push({ id, x, y, w, h, enabled });
  roundRect(ctx, x, y, w, h, 10);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (!enabled) {
    grad.addColorStop(0, '#4a4250');
    grad.addColorStop(1, '#37303e');
  } else if (opts.primary) {
    grad.addColorStop(0, hovered ? '#f4c95e' : '#e8b64c');
    grad.addColorStop(1, hovered ? '#d99a2b' : '#c07f1e');
  } else if (opts.danger) {
    grad.addColorStop(0, hovered ? '#c94a4a' : '#a83a3a');
    grad.addColorStop(1, '#7c2828');
  } else {
    grad.addColorStop(0, hovered ? '#4d3d5e' : '#3d3049');
    grad.addColorStop(1, '#2c2236');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = enabled ? 'rgba(243,233,210,0.55)' : 'rgba(243,233,210,0.2)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = !enabled ? '#9a8fa8' : opts.primary ? '#2c1c08' : INK;
  ctx.font = `bold ${opts.fontSize || 17}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

// ---------------------------------------------------------------- backdrop
function drawBackdrop(ctx, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#241631');
  sky.addColorStop(0.45, '#4a2545');
  sky.addColorStop(0.75, '#8a4038');
  sky.addColorStop(1, '#2a1a20');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Low sun.
  const sun = ctx.createRadialGradient(1060, 120, 8, 1060, 120, 190);
  sun.addColorStop(0, 'rgba(255,205,120,0.95)');
  sun.addColorStop(0.25, 'rgba(244,150,80,0.55)');
  sun.addColorStop(1, 'rgba(244,150,80,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(830, 0, 450, 360);
  ctx.beginPath();
  ctx.arc(1060, 120, 34, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd98f';
  ctx.fill();
  // Mountain silhouettes.
  ctx.fillStyle = 'rgba(30,18,40,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, 104);
  const peaks = [70, 30, 88, 44, 96, 38, 80, 52, 92, 34, 76, 48, 88, 40, 70];
  peaks.forEach((p, i) => ctx.lineTo((i / (peaks.length - 1)) * VIEW_W, 104 - p * 0.55));
  ctx.lineTo(VIEW_W, 104);
  ctx.closePath();
  ctx.fill();
  // Drifting embers.
  for (const e of state.embers) {
    const flicker = 0.45 + 0.4 * Math.sin(state.time * 2.4 + e.phase);
    ctx.fillStyle = `rgba(255,${150 + Math.floor(60 * flicker)},70,${0.25 + 0.45 * flicker})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ------------------------------------------------------------------- board
let boardCache = null;

function paintTile(ctx, x, y) {
  const px = BOARD_X + x * TILE;
  const py = BOARD_Y + y * TILE;
  const terrain = terrainAt(x, y);
  const checker = (x + y) % 2 === 0;
  const bases = {
    plain: checker ? '#7d8f4e' : '#748547',
    forest: checker ? '#4d6b3c' : '#466337',
    hill: checker ? '#9a7d4f' : '#90734a',
    river: '#2e6b8a',
    bridge: '#8a6b45',
    fort: checker ? '#8d8578' : '#847c6f',
  };
  ctx.fillStyle = bases[terrain.key];
  ctx.fillRect(px, py, TILE, TILE);
  // Mottling so no two tiles read the same.
  for (let i = 0; i < 7; i++) {
    const hx = px + 6 + tileHash(x, y, i) * (TILE - 12);
    const hy = py + 6 + tileHash(x, y, i + 40) * (TILE - 12);
    ctx.fillStyle = i % 2 ? 'rgba(255,240,200,0.06)' : 'rgba(20,30,10,0.08)';
    ctx.beginPath();
    ctx.ellipse(hx, hy, 5 + tileHash(x, y, i + 80) * 8, 3 + tileHash(x, y, i + 90) * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (terrain.key === 'plain' || terrain.key === 'forest') {
    ctx.strokeStyle = 'rgba(40,60,25,0.55)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const gx = px + 8 + tileHash(x, y, i + 120) * (TILE - 16);
      const gy = py + TILE - 8 - tileHash(x, y, i + 140) * 14;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2, gy - 6);
      ctx.moveTo(gx + 3, gy);
      ctx.lineTo(gx + 5, gy - 7);
      ctx.stroke();
    }
  }
  if (terrain.key === 'forest') {
    const trees = [[20, 44, 1], [48, 38, 0.85], [34, 56, 0.7]];
    for (const [tx, ty, s] of trees) {
      const cx = px + tx;
      const base = py + ty;
      ctx.fillStyle = '#5a3d22';
      ctx.fillRect(cx - 2.5 * s, base - 6 * s, 5 * s, 8 * s);
      for (let layer = 0; layer < 3; layer++) {
        const w = (26 - layer * 6) * s;
        const top = base - 10 * s - layer * 11 * s;
        ctx.fillStyle = ['#2e5230', '#35603a', '#3e6e42'][layer];
        ctx.beginPath();
        ctx.moveTo(cx - w / 2, top);
        ctx.lineTo(cx + w / 2, top);
        ctx.lineTo(cx, top - 16 * s);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,170,80,0.8)';
      ctx.beginPath();
      ctx.arc(cx, base - 38 * s, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (terrain.key === 'hill') {
    ctx.fillStyle = '#a8895a';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 12);
    ctx.quadraticCurveTo(px + TILE / 2, py + 8, px + TILE - 6, py + TILE - 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,235,190,0.35)';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2 - 12, py + 26);
    ctx.quadraticCurveTo(px + TILE / 2, py + 12, px + TILE / 2 + 12, py + 26);
    ctx.quadraticCurveTo(px + TILE / 2, py + 20, px + TILE / 2 - 12, py + 26);
    ctx.fill();
    ctx.fillStyle = '#7a6a52';
    for (const [rx, ry, rr] of [[18, 52, 5], [52, 56, 4], [44, 44, 3]]) {
      ctx.beginPath();
      ctx.arc(px + rx, py + ry, rr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (terrain.key === 'river') {
    const grad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
    grad.addColorStop(0, '#35799c');
    grad.addColorStop(1, '#265b7a');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(230,245,255,0.18)';
    ctx.fillRect(px, py, 4, TILE);
    ctx.fillRect(px + TILE - 4, py, 4, TILE);
  }
  if (terrain.key === 'bridge') {
    ctx.fillStyle = '#2e6b8a';
    ctx.fillRect(px, py, TILE, TILE);
    for (let i = 0; i < 5; i++) {
      const bx = px + 4 + i * 13;
      ctx.fillStyle = i % 2 ? '#9a774e' : '#8a6b45';
      ctx.fillRect(bx, py + 3, 11, TILE - 6);
      ctx.fillStyle = 'rgba(60,40,20,0.5)';
      ctx.fillRect(bx, py + 3, 1.5, TILE - 6);
    }
    ctx.fillStyle = '#6e5133';
    ctx.fillRect(px, py + 6, TILE, 5);
    ctx.fillRect(px, py + TILE - 11, TILE, 5);
    for (const postX of [px + 3, px + TILE - 8]) {
      ctx.fillStyle = '#5a3d22';
      ctx.fillRect(postX, py + 2, 5, 12);
      ctx.fillRect(postX, py + TILE - 14, 5, 12);
    }
  }
  if (terrain.key === 'fort') {
    ctx.fillStyle = '#9a9284';
    ctx.fillRect(px + 10, py + 18, TILE - 20, TILE - 26);
    ctx.fillStyle = '#7e7668';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 10 + i * 13, py + 10, 8, 10);
    ctx.fillStyle = '#4a4038';
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2 - 8, py + TILE - 8);
    ctx.lineTo(px + TILE / 2 - 8, py + 40);
    ctx.quadraticCurveTo(px + TILE / 2, py + 30, px + TILE / 2 + 8, py + 40);
    ctx.lineTo(px + TILE / 2 + 8, py + TILE - 8);
    ctx.closePath();
    ctx.fill();
    // Banner pole with a gold pennant.
    ctx.strokeStyle = '#3a2e22';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 20);
    ctx.lineTo(px + TILE / 2, py + 2);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 2);
    ctx.lineTo(px + TILE / 2 + 15, py + 7);
    ctx.lineTo(px + TILE / 2, py + 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(50,44,36,0.45)';
    ctx.lineWidth = 1;
    for (const ly of [30, 42, 54]) {
      ctx.beginPath();
      ctx.moveTo(px + 10, py + ly);
      ctx.lineTo(px + TILE - 10, py + ly);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(24,18,14,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function buildBoardCache() {
  boardCache = document.createElement('canvas');
  boardCache.width = VIEW_W;
  boardCache.height = VIEW_H;
  const ctx = boardCache.getContext('2d');
  // Stone-and-timber frame.
  roundRect(ctx, BOARD_X - 10, BOARD_Y - 10, COLS * TILE + 20, ROWS * TILE + 20, 14);
  ctx.fillStyle = '#3a2a20';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,182,76,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) paintTile(ctx, x, y);
}

function drawRiverFlow(ctx, state) {
  ctx.strokeStyle = 'rgba(220,242,255,0.5)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (terrainAt(x, y).key !== 'river') continue;
      const px = BOARD_X + x * TILE;
      const py = BOARD_Y + y * TILE;
      for (let i = 0; i < 3; i++) {
        const phase = (state.time * 26 + i * 23 + x * 9) % TILE;
        const wy = py + ((phase + y * 17) % TILE);
        const wx = px + 12 + i * 20 + Math.sin(state.time * 2 + i + y) * 3;
        ctx.beginPath();
        ctx.moveTo(wx - 7, wy);
        ctx.quadraticCurveTo(wx, wy - 4, wx + 7, wy);
        ctx.stroke();
      }
    }
  }
}

// -------------------------------------------------------------- highlights
function drawHighlights(ctx, state) {
  const pulse = 0.5 + 0.5 * Math.sin(state.time * 4);
  const sel = state.selected;
  if (sel && (state.mode === 'selected' || state.mode === 'menu' || state.mode === 'target' || state.mode === 'healTarget')) {
    // Attack diamond from where the unit stands: faint red, never hiding tiles.
    if (state.mode === 'selected') {
      for (const t of attackTilesFrom(sel, sel.x, sel.y)) {
        const px = BOARD_X + t.x * TILE;
        const py = BOARD_Y + t.y * TILE;
        ctx.fillStyle = 'rgba(220,70,60,0.30)';
        ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(255,110,90,0.85)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      }
    }
    if (state.mode === 'selected' && state.reachable) {
      for (const tile of state.reachable.values()) {
        if (tile.x === sel.x && tile.y === sel.y) continue;
        const px = BOARD_X + tile.x * TILE;
        const py = BOARD_Y + tile.y * TILE;
        ctx.fillStyle = `rgba(70,150,255,${0.3 + pulse * 0.12})`;
        ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(150,205,255,0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      }
      // Path preview to the hovered destination.
      const hoverTile = state.hover && state.reachable.get(key(state.hover.x, state.hover.y));
      if (hoverTile && hoverTile.path.length > 1) {
        ctx.fillStyle = '#ffe9a8';
        for (const step of hoverTile.path.slice(1)) {
          const c = tileCenter(step.x, step.y);
          ctx.beginPath();
          ctx.arc(c.px, c.py, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (state.mode === 'target' || state.mode === 'healTarget') {
      const heal = state.mode === 'healTarget';
      for (const t of attackTilesFrom(sel, sel.x, sel.y)) {
        const px = BOARD_X + t.x * TILE;
        const py = BOARD_Y + t.y * TILE;
        ctx.fillStyle = heal ? 'rgba(90,220,140,0.22)' : `rgba(220,60,50,${0.26 + pulse * 0.12})`;
        ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = heal ? 'rgba(140,255,180,0.8)' : 'rgba(255,120,100,0.9)';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      }
    }
  }
  // Valid targets get a bold ring so they read at a glance.
  for (const target of state.validTargets || []) {
    const c = tileCenter(target.x, target.y);
    ctx.strokeStyle = state.mode === 'healTarget' ? '#7dffb0' : '#ff5a4a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(c.px, c.py, 30 + pulse * 2.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Keyboard cursor: corner brackets.
  if (state.cursor && state.screen === 'battle') {
    const px = BOARD_X + state.cursor.x * TILE;
    const py = BOARD_Y + state.cursor.y * TILE;
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3;
    const L = 15;
    for (const [cx, cy, sx, sy] of [[px + 3, py + 3, 1, 1], [px + TILE - 3, py + 3, -1, 1], [px + 3, py + TILE - 3, 1, -1], [px + TILE - 3, py + TILE - 3, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * L, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * L);
      ctx.stroke();
    }
  }
}

// ------------------------------------------------------------------- units
function drawUnitIcon(ctx, kind, cx, cy, s, ink) {
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 3.2 * s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (x1, y1, x2, y2) => {
    ctx.beginPath();
    ctx.moveTo(cx + x1 * s, cy + y1 * s);
    ctx.lineTo(cx + x2 * s, cy + y2 * s);
    ctx.stroke();
  };
  if (kind === 'knight') {
    // Sword over shield.
    ctx.beginPath();
    ctx.moveTo(cx - 11 * s, cy - 8 * s);
    ctx.lineTo(cx + 11 * s, cy - 8 * s);
    ctx.lineTo(cx + 11 * s, cy + 3 * s);
    ctx.quadraticCurveTo(cx + 11 * s, cy + 12 * s, cx, cy + 16 * s);
    ctx.quadraticCurveTo(cx - 11 * s, cy + 12 * s, cx - 11 * s, cy + 3 * s);
    ctx.closePath();
    ctx.globalAlpha = 0.35;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    line(0, -13, 0, 9);
    line(-6, -4, 6, -4);
  } else if (kind === 'cavalry' || kind === 'rider') {
    // Lance and horse-head sweep.
    line(-13, 12, 12, -13);
    ctx.beginPath();
    ctx.moveTo(cx + 12 * s, cy - 13 * s);
    ctx.lineTo(cx + 5 * s, cy - 12 * s);
    ctx.lineTo(cx + 11 * s, cy - 6 * s);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - 6 * s, cy + 4 * s, 7 * s, Math.PI * 0.2, Math.PI * 1.5);
    ctx.stroke();
    line(-12, 12, -4, 6);
  } else if (kind === 'archer') {
    ctx.beginPath();
    ctx.arc(cx - 4 * s, cy, 13 * s, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    line(4, -11, 4, 11);
    line(-8, 0, 14, 0);
    ctx.beginPath();
    ctx.moveTo(cx + 15 * s, cy);
    ctx.lineTo(cx + 8 * s, cy - 4 * s);
    ctx.lineTo(cx + 8 * s, cy + 4 * s);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'mage') {
    line(0, 14, 0, -6);
    ctx.beginPath();
    ctx.arc(cx, cy - 10 * s, 6.5 * s, 0, Math.PI * 2);
    ctx.fill();
    for (const [dx, dy] of [[-11, -14], [11, -15], [-13, -2], [13, -3]]) {
      ctx.beginPath();
      ctx.arc(cx + dx * s, cy + dy * s, 2 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'cleric' || kind === 'acolyte') {
    ctx.fillRect(cx - 3.5 * s, cy - 14 * s, 7 * s, 28 * s);
    ctx.fillRect(cx - 11 * s, cy - 7 * s, 22 * s, 7 * s);
  } else if (kind === 'brute') {
    // Twin-headed axe.
    line(0, -13, 0, 14);
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13 * s);
    ctx.quadraticCurveTo(cx + 15 * s, cy - 10 * s, cx + 13 * s, cy + 3 * s);
    ctx.quadraticCurveTo(cx + 6 * s, cy - 2 * s, cx, cy - 1 * s);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13 * s);
    ctx.quadraticCurveTo(cx - 15 * s, cy - 10 * s, cx - 13 * s, cy + 3 * s);
    ctx.quadraticCurveTo(cx - 6 * s, cy - 2 * s, cx, cy - 1 * s);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'spear') {
    line(-11, 13, 9, -9);
    ctx.beginPath();
    ctx.moveTo(cx + 14 * s, cy - 14 * s);
    ctx.lineTo(cx + 4 * s, cy - 12 * s);
    ctx.lineTo(cx + 12 * s, cy - 4 * s);
    ctx.closePath();
    ctx.fill();
    line(-13, -2, -2, -13);
  }
}

function drawUnit(ctx, state, unit) {
  if (!unit.alive && unit.deathT <= 0) return;
  const bob = unit.alive && !unit.done && state.screen === 'battle'
    ? Math.sin(state.time * 2.6 + unit.bobPhase) * 1.6 : 0;
  const px = BOARD_X + unit.drawX * TILE + TILE / 2 + (unit.lungeX || 0);
  const py = BOARD_Y + unit.drawY * TILE + TILE / 2 + bob + (unit.lungeY || 0);
  const alpha = unit.alive ? 1 : Math.max(0, unit.deathT);
  ctx.save();
  ctx.globalAlpha = alpha;
  // Shadow.
  ctx.fillStyle = 'rgba(10,8,6,0.4)';
  ctx.beginPath();
  ctx.ellipse(px, py + 24, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  const isPlayer = unit.side === 'player';
  const grad = ctx.createRadialGradient(px - 8, py - 12, 4, px, py, 30);
  if (unit.done && unit.alive) {
    grad.addColorStop(0, '#8d8578');
    grad.addColorStop(1, '#57503f');
  } else if (isPlayer) {
    grad.addColorStop(0, '#2fb3ac');
    grad.addColorStop(1, PLAYER_DARK);
  } else {
    grad.addColorStop(0, '#d1544a');
    grad.addColorStop(1, ENEMY_DARK);
  }
  ctx.beginPath();
  ctx.arc(px, py, 26, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = unit.captain ? 4 : 3;
  ctx.strokeStyle = unit.captain ? GOLD : isPlayer ? '#bfe8e2' : '#f0c0b0';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, py, 21.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,246,220,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (unit.flash > 0) {
    ctx.beginPath();
    ctx.arc(px, py, 26, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,240,230,${Math.min(0.85, unit.flash)})`;
    ctx.fill();
  }
  drawUnitIcon(ctx, unit.kind, px, py + 1, 1, '#fff6e0');
  if (unit.captain) {
    // Crown.
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(px - 11, py - 25);
    ctx.lineTo(px - 11, py - 35);
    ctx.lineTo(px - 5, py - 29);
    ctx.lineTo(px, py - 37);
    ctx.lineTo(px + 5, py - 29);
    ctx.lineTo(px + 11, py - 35);
    ctx.lineTo(px + 11, py - 25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8a5f14';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (unit.done && unit.alive) {
    ctx.fillStyle = 'rgba(30,26,20,0.45)';
    ctx.beginPath();
    ctx.arc(px, py, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - 8, py + 1);
    ctx.lineTo(px - 2, py + 8);
    ctx.lineTo(px + 10, py - 8);
    ctx.stroke();
  }
  if (state.selected === unit) {
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -state.time * 26;
    ctx.beginPath();
    ctx.arc(px, py, 31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // HP bar + numbers.
  const barW = 52;
  const frac = Math.max(0, unit.hp / unit.maxHp);
  roundRect(ctx, px - barW / 2, py - 38, barW, 9, 4);
  ctx.fillStyle = 'rgba(16,12,10,0.85)';
  ctx.fill();
  if (frac > 0) {
    roundRect(ctx, px - barW / 2 + 1.5, py - 36.5, (barW - 3) * frac, 6, 3);
    ctx.fillStyle = frac > 0.5 ? '#6fd66f' : frac > 0.28 ? '#e8b64c' : '#e0524a';
    ctx.fill();
  }
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6e0';
  ctx.strokeStyle = 'rgba(10,8,6,0.9)';
  ctx.lineWidth = 3;
  const hpText = `${Math.max(0, unit.hp)}/${unit.maxHp}`;
  ctx.strokeText(hpText, px, py - 41);
  ctx.fillText(hpText, px, py - 41);
  // Name plate.
  ctx.font = 'bold 11.5px Georgia, serif';
  const nameW = ctx.measureText(unit.name.split(' ')[0]).width + 12;
  roundRect(ctx, px - nameW / 2, py + 27, nameW, 15, 7);
  ctx.fillStyle = isPlayer ? 'rgba(10,60,62,0.88)' : 'rgba(80,22,28,0.88)';
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillText(unit.name.split(' ')[0], px, py + 38.5);
  ctx.restore();
  ctx.textAlign = 'left';
}

// -------------------------------------------------------------------- HUD
function drawTopBar(ctx, state) {
  panelBox(ctx, 16, 14, VIEW_W - 32, 76, 'rgba(28,20,36,0.9)');
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText('EMBERFALL TACTICS', 36, 48);
  ctx.fillStyle = MUTED;
  ctx.font = 'italic 15px Georgia, serif';
  ctx.fillText('Hold the Ashen Ford', 37, 72);
  // Turn + phase pill.
  const phaseText = state.screen === 'victory' ? 'VICTORY'
    : state.screen === 'defeat' ? 'DEFEAT'
      : state.phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE';
  const pillX = 470;
  roundRect(ctx, pillX, 28, 340, 48, 24);
  ctx.fillStyle = state.phase === 'player' && state.screen === 'battle' ? PLAYER_DARK : ENEMY_DARK;
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,233,210,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = 'bold 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Turn ${state.turn}  ·  ${phaseText}`, pillX + 170, 60);
  ctx.textAlign = 'left';
  // Forces remaining.
  const mine = state.units.filter((u) => u.alive && u.side === 'player').length;
  const foes = state.units.filter((u) => u.alive && u.side === 'enemy').length;
  const ready = state.units.filter((u) => u.alive && u.side === 'player' && !u.done).length;
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillStyle = '#7fd8d2';
  ctx.fillText(`Your squad ${mine}  (${ready} ready)`, 852, 46);
  ctx.fillStyle = '#f0937f';
  ctx.fillText(`Raiders ${foes} remaining`, 852, 72);
  ctx.fillStyle = MUTED;
  ctx.font = '14px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(state.muted ? 'Sound off (M)' : 'Sound on (M) · Help (H)', VIEW_W - 36, 46);
  ctx.textAlign = 'left';
}

function statChip(ctx, x, y, label, value) {
  ctx.fillStyle = 'rgba(255,246,220,0.08)';
  roundRect(ctx, x, y, 88, 40, 8);
  ctx.fill();
  ctx.fillStyle = MUTED;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 44, y + 15);
  ctx.fillStyle = INK;
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(String(value), x + 44, y + 34);
  ctx.textAlign = 'left';
}

function drawUnitCard(ctx, state, unit, x, y, w) {
  panelBox(ctx, x, y, w, 148);
  if (!unit) {
    ctx.fillStyle = MUTED;
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText('Hover or select a unit to inspect it.', x + 18, y + 42);
    ctx.fillText('Blue tiles: where it can move.', x + 18, y + 70);
    ctx.fillText('Red tiles: where it can strike.', x + 18, y + 96);
    return;
  }
  const isPlayer = unit.side === 'player';
  // Mini token.
  const cx = x + 40;
  const cy = y + 42;
  const grad = ctx.createRadialGradient(cx - 6, cy - 8, 3, cx, cy, 26);
  grad.addColorStop(0, isPlayer ? '#2fb3ac' : '#d1544a');
  grad.addColorStop(1, isPlayer ? PLAYER_DARK : ENEMY_DARK);
  ctx.beginPath();
  ctx.arc(cx, cy, 25, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = unit.captain ? GOLD : 'rgba(255,246,220,0.7)';
  ctx.lineWidth = unit.captain ? 3.5 : 2;
  ctx.stroke();
  drawUnitIcon(ctx, unit.kind, cx, cy + 1, 0.92, '#fff6e0');
  ctx.fillStyle = INK;
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText(unit.name + (unit.captain ? '  ★' : ''), x + 78, y + 36);
  ctx.fillStyle = isPlayer ? '#7fd8d2' : '#f0937f';
  ctx.font = 'italic 15px Georgia, serif';
  ctx.fillText(unit.title + (unit.done && unit.alive ? '  ·  acted' : ''), x + 78, y + 58);
  // HP bar.
  const barX = x + 78;
  const barW = w - 96;
  roundRect(ctx, barX, y + 66, barW, 13, 6);
  ctx.fillStyle = 'rgba(10,8,10,0.85)';
  ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  if (frac > 0) {
    roundRect(ctx, barX + 2, y + 68, (barW - 4) * frac, 9, 4);
    ctx.fillStyle = frac > 0.5 ? '#6fd66f' : frac > 0.28 ? '#e8b64c' : '#e0524a';
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = 'bold 12.5px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`HP ${Math.max(0, unit.hp)} / ${unit.maxHp}`, barX + barW / 2, y + 76.5);
  ctx.textAlign = 'left';
  const range = unit.minRange === unit.maxRange ? `${unit.maxRange}` : `${unit.minRange}-${unit.maxRange}`;
  const chips = [
    ['ATK', unit.atk], ['DEF', unit.def], ['MOV', unit.mov], ['RANGE', range],
  ];
  chips.forEach(([label, value], i) => statChip(ctx, x + 14 + i * 97, y + 88, label, value));
  ctx.fillStyle = MUTED;
  ctx.font = 'italic 13.5px Georgia, serif';
  wrapText(ctx, unit.trait, x + 16, y + 142, w - 32, 16);
}

function drawForecast(ctx, state, x, y, w) {
  const fc = state.forecastData;
  const atk = state.selected;
  const def = state.forecastTarget;
  panelBox(ctx, x, y, w, 168, 'rgba(52,26,30,0.95)', 'rgba(255,120,100,0.55)');
  ctx.fillStyle = '#ffb09a';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText('COMBAT FORECAST', x + 16, y + 26);
  ctx.fillStyle = INK;
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(`${atk.name.split(' ')[0]}  →  ${def.name.split(' ')[0]}`, x + 16, y + 52);
  ctx.font = '16px Georgia, serif';
  const s = fc.strike;
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(`Strike: ${s.damage} dmg · ${s.hit}% hit · ${s.crit}% crit`, x + 16, y + 78);
  if (s.notes.length) {
    ctx.fillStyle = MUTED;
    ctx.font = 'italic 13.5px Georgia, serif';
    ctx.fillText(s.notes.join(' · '), x + 16, y + 97);
  }
  ctx.font = '16px Georgia, serif';
  if (fc.counter) {
    ctx.fillStyle = '#f0937f';
    ctx.fillText(`Counter: ${fc.counter.damage} dmg · ${fc.counter.hit}% hit`, x + 16, y + 120);
  } else {
    ctx.fillStyle = '#9fd89f';
    ctx.fillText('No counterattack — out of their reach.', x + 16, y + 120);
  }
  if (fc.splash.length) {
    ctx.fillStyle = '#ffc98a';
    ctx.font = '14.5px Georgia, serif';
    ctx.fillText(
      `Splash: ${fc.splash.map((sp) => `${sp.unit.name.split(' ')[0]} ${sp.damage}`).join(', ')}`,
      x + 16, y + 142,
    );
  }
  if (s.damage >= def.hp) {
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText('A clean hit finishes them!', x + 16, y + 160);
  }
}

function drawSidePanel(ctx, state) {
  const x = PANEL_X;
  const w = PANEL_W;
  // Objective.
  panelBox(ctx, x, BOARD_Y, w, 62);
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('OBJECTIVE', x + 16, BOARD_Y + 22);
  ctx.fillStyle = INK;
  ctx.font = 'bold 16.5px Georgia, serif';
  ctx.fillText(OBJECTIVE, x + 16, BOARD_Y + 44);
  ctx.fillStyle = MUTED;
  ctx.font = 'italic 13px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(OBJECTIVE_SUB, x + w - 14, BOARD_Y + 22);
  ctx.textAlign = 'left';

  const hoverUnit = state.hover ? unitAt(state.units, state.hover.x, state.hover.y) : null;
  const cardUnit = state.selected || hoverUnit
    || (state.cursor ? unitAt(state.units, state.cursor.x, state.cursor.y) : null);
  drawUnitCard(ctx, state, cardUnit, x, 174, w);

  // Terrain under cursor / hover / selected unit.
  const focus = state.hover || state.cursor || (state.selected && { x: state.selected.x, y: state.selected.y });
  let actionY = 330;
  if (focus) {
    const t = terrainAt(focus.x, focus.y);
    panelBox(ctx, x, actionY, w, 52, 'rgba(32,24,38,0.85)');
    ctx.fillStyle = INK;
    ctx.font = 'bold 15.5px Georgia, serif';
    ctx.fillText(t.name, x + 16, actionY + 22);
    ctx.fillStyle = MUTED;
    ctx.font = '13.5px Georgia, serif';
    ctx.fillText(t.blurb, x + 16, actionY + 42);
    actionY += 60;
  }

  // Contextual actions / forecast.
  if (state.mode === 'forecast' && state.forecastData) {
    drawForecast(ctx, state, x, actionY, w);
    drawButton(ctx, state, 'confirmStrike', x, actionY + 178, 212, 46, '⚔  Strike!  (Enter)', { primary: true });
    drawButton(ctx, state, 'cancelForecast', x + 226, actionY + 178, 212, 46, 'Back  (Esc)');
  } else if (state.mode === 'menu' && state.selected) {
    const unit = state.selected;
    ctx.fillStyle = INK;
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(`${unit.name.split(' ')[0]} has moved — now act:`, x + 4, actionY + 20);
    const canAttack = state.validTargets.length > 0 && state.targetMode === 'attack';
    const canHeal = unit.heal && state.healTargets.length > 0;
    drawButton(ctx, state, 'attack', x, actionY + 32, 138, 48, '⚔ Attack (A)', { enabled: !!canAttack, danger: true });
    if (unit.heal) {
      drawButton(ctx, state, 'heal', x + 150, actionY + 32, 138, 48, '✚ Heal (F)', { enabled: !!canHeal });
    }
    drawButton(ctx, state, 'wait', x + (unit.heal ? 300 : 150), actionY + 32, 138, 48, 'Wait');
    drawButton(ctx, state, 'undo', x, actionY + 90, 212, 42, '↩ Undo move (U)');
    drawButton(ctx, state, 'cancelSelect', x + 226, actionY + 90, 212, 42, 'Keep here (Esc)');
  } else if (state.mode === 'target' || state.mode === 'healTarget') {
    ctx.fillStyle = state.mode === 'healTarget' ? '#9fe8b8' : '#ffb09a';
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText(
      state.mode === 'healTarget' ? 'Choose an ally to heal (green rings)' : 'Choose a target (red rings)',
      x + 4, actionY + 24,
    );
    ctx.fillStyle = MUTED;
    ctx.font = '14.5px Georgia, serif';
    wrapText(ctx, state.mode === 'healTarget'
      ? `Restores ${state.selected.heal} HP. Click the ally, or move the cursor and press Enter.`
      : 'Click a ringed enemy to see the forecast before you commit. Esc goes back.',
    x + 4, actionY + 50, w - 8, 19);
    drawButton(ctx, state, 'cancelSelect', x, actionY + 96, 212, 42, 'Back  (Esc)');
  } else if (state.phase === 'enemy' && state.screen === 'battle') {
    ctx.fillStyle = '#f0937f';
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText('The raiders are moving…', x + 4, actionY + 24);
    ctx.fillStyle = MUTED;
    ctx.font = '14.5px Georgia, serif';
    wrapText(ctx, 'Watch who they hunt: wounded units and Seren draw their blades. Forests, hills and the fort blunt every blow.',
      x + 4, actionY + 50, w - 8, 19);
  } else if (state.screen === 'battle') {
    ctx.fillStyle = INK;
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText(state.selected
      ? `${state.selected.name.split(' ')[0]}: click a blue tile to move,`
      : 'Your move, Captain.', x + 4, actionY + 22);
    ctx.fillStyle = MUTED;
    ctx.font = '14.5px Georgia, serif';
    wrapText(ctx, state.selected
      ? 'or click a ringed enemy to strike from here. Esc deselects.'
      : 'Click a ready unit (bright token), then a blue tile. Strike from cover, heal the wounded, and mind the bridges — they are the only way over the Sarn.',
    x + 4, actionY + 46, w - 8, 19);
  }

  // Battle log.
  const logY = 574;
  panelBox(ctx, x, logY, w, 104, 'rgba(24,18,30,0.88)');
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillText('BATTLE LOG', x + 14, logY + 20);
  ctx.font = '13.5px Georgia, serif';
  const lines = state.log.slice(-5);
  lines.forEach((entry, i) => {
    ctx.fillStyle = entry.color || MUTED;
    ctx.fillText(entry.text, x + 14, logY + 42 + i * 15.5);
  });

  const canEnd = state.screen === 'battle' && state.phase === 'player' && state.mode !== 'anim';
  drawButton(ctx, state, 'endTurn', x, 688, 280, 48, 'End Turn  (E)', { primary: canEnd, enabled: canEnd, fontSize: 19 });
  drawButton(ctx, state, 'help', x + 294, 688, 144, 48, 'Help (H)');
  ctx.fillStyle = MUTED;
  ctx.font = '12.5px Georgia, serif';
  ctx.fillText('Arrows/WASD cursor · Enter confirm · Esc back · Tab next unit', x + 2, 756);
  ctx.fillText('E end turn · R restart · M mute · Mouse does everything too', x + 2, 774);
}

function drawBottomStrip(ctx, state) {
  const y = BOARD_Y + ROWS * TILE + 22;
  panelBox(ctx, BOARD_X - 10, y, COLS * TILE + 20, 92, 'rgba(28,20,36,0.9)');
  ctx.fillStyle = INK;
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText(state.hint || 'Hold the ford.', BOARD_X + 8, y + 30);
  // Terrain legend.
  const legend = [
    ['#7d8f4e', 'Plain'], ['#3e6e42', 'Forest +2 DEF'], ['#a8895a', 'Hill +range'],
    ['#35799c', 'River — impassable'], ['#9a774e', 'Bridge'], ['#9a9284', 'Fort heals'],
  ];
  let lx = BOARD_X + 8;
  ctx.font = '13.5px Georgia, serif';
  for (const [color, label] of legend) {
    ctx.fillStyle = color;
    roundRect(ctx, lx, y + 48, 18, 18, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,233,210,0.4)';
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.fillText(label, lx + 24, y + 62);
    lx += 30 + ctx.measureText(label).width + 22;
  }
}

// ---------------------------------------------------------------- overlays
function dim(ctx, alpha = 0.55) {
  ctx.fillStyle = `rgba(14,8,18,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx, state) {
  dim(ctx, 0.48);
  const x = 320;
  const y = 116;
  const w = 640;
  const h = 568;
  panelBox(ctx, x, y, w, h, 'rgba(30,20,38,0.96)', 'rgba(232,182,76,0.7)');
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 58px Georgia, serif';
  ctx.fillText('EMBERFALL', x + w / 2, y + 84);
  ctx.fillStyle = INK;
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('T A C T I C S', x + w / 2, y + 128);
  ctx.fillStyle = '#f0c98a';
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText('— Hold the Ashen Ford —', x + w / 2, y + 162);
  ctx.fillStyle = MUTED;
  ctx.font = '16.5px Georgia, serif';
  const story = [
    'Raiders have come for the ford at dusk. Captain Seren Vale',
    'and four companions hold the west bank; Vorath and his',
    'war-band press from the east. Cross the bridges, use the',
    'emberpines and cinder hills, and break the raiders —',
    'but if Seren falls, all is lost.',
  ];
  story.forEach((line, i) => ctx.fillText(line, x + w / 2, y + 198 + i * 23));
  // Squad chips.
  const squad = state.units.filter((u) => u.side === 'player');
  squad.forEach((unit, i) => {
    const cx = x + 72 + i * 124;
    const cy = y + 356;
    const grad = ctx.createRadialGradient(cx - 6, cy - 8, 3, cx, cy, 28);
    grad.addColorStop(0, '#2fb3ac');
    grad.addColorStop(1, PLAYER_DARK);
    ctx.beginPath();
    ctx.arc(cx, cy, 27, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = unit.captain ? GOLD : 'rgba(255,246,220,0.7)';
    ctx.lineWidth = unit.captain ? 3.5 : 2;
    ctx.stroke();
    drawUnitIcon(ctx, unit.kind, cx, cy + 1, 1, '#fff6e0');
    ctx.fillStyle = INK;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText(unit.name.split(' ')[0], cx, cy + 48);
    ctx.fillStyle = MUTED;
    ctx.font = '12px Georgia, serif';
    ctx.fillText(unit.title.replace('Captain · ', ''), cx, cy + 65);
  });
  ctx.textAlign = 'left';
  drawButton(ctx, state, 'start', x + 120, y + 444, 400, 56, '⚔  Start Battle', { primary: true, fontSize: 23 });
  drawButton(ctx, state, 'help', x + 200, y + 512, 240, 42, 'How to Play  (H)', { fontSize: 16 });
}

function drawHelp(ctx, state) {
  dim(ctx, 0.62);
  const x = 190;
  const y = 84;
  const w = 900;
  const h = 632;
  panelBox(ctx, x, y, w, h, 'rgba(30,20,38,0.97)', 'rgba(232,182,76,0.7)');
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 32px Georgia, serif';
  ctx.fillText('How to Play', x + 36, y + 52);
  ctx.fillStyle = INK;
  ctx.font = '16.5px Georgia, serif';
  const left = [
    ['The battle', true],
    ['Defeat Captain Vorath and every raider. You lose if', false],
    ['Captain Seren falls or your whole squad is down.', false],
    ['', false],
    ['Your phase', true],
    ['Click a bright unit: blue tiles are where it can move,', false],
    ['red tiles where it can strike. Move, then Attack, Heal', false],
    ['or Wait. Undo takes a move back before you act.', false],
    ['End Turn (E) hands over to the raiders. Units on a', false],
    ['fort mend 6 HP when their phase begins.', false],
    ['', false],
    ['Combat', true],
    ['The forecast shows damage, hit % and crit % both', false],
    ['ways before you commit. Defenders counter if you are', false],
    ['in their range. Archers cannot counter up close.', false],
    ['Mages splash neighbours and ignore terrain cover.', false],
    ['Cavalry charges: +3 damage after moving 3+ tiles.', false],
  ];
  const right = [
    ['Terrain', true],
    ['Forest  +2 DEF, +15 evade, costs 2 move', false],
    ['Hill  +1 DEF, +10 evade, +10 hit, +1 range', false],
    ['Fort  +3 DEF, +10 evade, heals 6 HP', false],
    ['River  impassable — cross at the bridges', false],
    ['Bridge  no cover; a chokepoint to hold', false],
    ['', false],
    ['Keys', true],
    ['Arrows / WASD  move cursor      Enter  confirm', false],
    ['Esc  back / deselect             Tab  next ready unit', false],
    ['A  attack     F  heal     U  undo move', false],
    ['E  end turn   R  restart   H  help   M  mute', false],
    ['', false],
    ['Counsel', true],
    ['Bait raiders onto the bridges, strike from forest', false],
    ['and hill, keep Ansel behind the line, and do not', false],
    ['let Pell the spearman reach Bram. Riders are coming', false],
    ['on turn 4 — finish fast or dig in.', false],
  ];
  const renderColumn = (lines, cx) => {
    lines.forEach(([text, heading], i) => {
      if (heading) {
        ctx.fillStyle = GOLD;
        ctx.font = 'bold 18px Georgia, serif';
      } else {
        ctx.fillStyle = MUTED;
        ctx.font = '15.5px Georgia, serif';
      }
      ctx.fillText(text, cx, y + 92 + i * 24);
    });
  };
  renderColumn(left, x + 36);
  renderColumn(right, x + 478);
  drawButton(ctx, state, 'closeHelp', x + w / 2 - 110, y + h - 66, 220, 46, 'Close  (Esc)', { primary: true });
}

function drawEnd(ctx, state) {
  dim(ctx, 0.5);
  const won = state.screen === 'victory';
  const x = 340;
  const y = 168;
  const w = 600;
  const h = 464;
  panelBox(ctx, x, y, w, h, 'rgba(30,20,38,0.96)', won ? 'rgba(232,182,76,0.85)' : 'rgba(200,90,80,0.7)');
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? GOLD : '#e88a7a';
  ctx.font = 'bold 56px Georgia, serif';
  ctx.fillText(won ? 'VICTORY' : 'DEFEAT', x + w / 2, y + 92);
  ctx.fillStyle = INK;
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillText(won
    ? 'The ford holds. Embers settle on quiet water.'
    : 'The ford is taken. The embers go out.', x + w / 2, y + 130);
  if (won) {
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 76px Georgia, serif';
    ctx.fillText(state.rank, x + w / 2, y + 218);
    ctx.fillStyle = MUTED;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('BATTLE RANK', x + w / 2, y + 242);
  }
  const stats = [
    ['Turns taken', state.turn],
    ['Raiders defeated', state.stats.kills],
    ['Companions lost', state.stats.lost],
    ['Squad standing', `${state.units.filter((u) => u.alive && u.side === 'player').length} / 5`],
  ];
  stats.forEach(([label, value], i) => {
    const sx = x + 70 + (i % 2) * 250;
    const sy = y + (won ? 266 : 190) + Math.floor(i / 2) * 58;
    ctx.fillStyle = MUTED;
    ctx.font = '14px Georgia, serif';
    ctx.fillText(label, sx + 95, sy);
    ctx.fillStyle = INK;
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText(String(value), sx + 95, sy + 34);
  });
  ctx.textAlign = 'left';
  drawButton(ctx, state, 'playAgain', x + 130, y + h - 78, 340, 54, '↻  Play Again  (R)', { primary: true, fontSize: 21 });
}

function drawBanner(ctx, state) {
  if (!state.banner || state.banner.t <= 0) return;
  const { text, sub, t } = state.banner;
  const alpha = Math.min(1, t * 2.2, (1.6 - t) * 3 + 0.4);
  const slide = Math.max(0, (t - 1.25)) * 160;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const y = 330;
  const grad = ctx.createLinearGradient(0, y - 52, VIEW_W, y - 52);
  grad.addColorStop(0, 'rgba(20,12,26,0)');
  grad.addColorStop(0.25, 'rgba(20,12,26,0.92)');
  grad.addColorStop(0.75, 'rgba(20,12,26,0.92)');
  grad.addColorStop(1, 'rgba(20,12,26,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y - 52, VIEW_W, 104);
  ctx.strokeStyle = 'rgba(232,182,76,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(180, y - 52);
  ctx.lineTo(VIEW_W - 180, y - 52);
  ctx.moveTo(180, y + 52);
  ctx.lineTo(VIEW_W - 180, y + 52);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText(text, VIEW_W / 2 + slide, y + 6);
  if (sub) {
    ctx.fillStyle = MUTED;
    ctx.font = 'italic 17px Georgia, serif';
    ctx.fillText(sub, VIEW_W / 2 + slide, y + 36);
  }
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawFloaters(ctx, state) {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const c = tileCenter(f.x, f.y);
    const rise = (1 - f.t / f.life) * 44;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.t / (f.life * 0.45)));
    ctx.font = `bold ${f.big ? 30 : 23}px Georgia, serif`;
    ctx.strokeStyle = 'rgba(12,8,8,0.92)';
    ctx.lineWidth = 5;
    ctx.strokeText(f.text, c.px, c.py - 44 - rise);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, c.px, c.py - 44 - rise);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

// ------------------------------------------------------------------- scene
export function drawScene(ctx, state) {
  state.buttons = [];
  drawBackdrop(ctx, state);
  if (!boardCache) buildBoardCache();
  ctx.save();
  if (state.shake && state.shake.t > 0) {
    const mag = state.shake.mag * Math.min(1, state.shake.t * 4);
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }
  ctx.drawImage(boardCache, 0, 0);
  drawRiverFlow(ctx, state);
  drawHighlights(ctx, state);
  const sorted = [...state.units].sort((a, b) => a.drawY - b.drawY);
  for (const unit of sorted) drawUnit(ctx, state, unit);
  drawFloaters(ctx, state);
  ctx.restore();
  drawTopBar(ctx, state);
  drawSidePanel(ctx, state);
  drawBottomStrip(ctx, state);
  drawBanner(ctx, state);
  if (state.screen === 'title') drawTitle(ctx, state);
  if (state.screen === 'victory' || state.screen === 'defeat') drawEnd(ctx, state);
  if (state.help) drawHelp(ctx, state);
}
