// Emberfall rendering: every screen is drawn on one 1280x800 canvas —
// title, tower map, card combat with intents, rewards, rest, shop, events.
// Hit boxes for the current frame are collected in S.buttons / S.hitCards /
// S.hitEnemies so input handling stays a simple lookup.
'use strict';

const W = 1280, H = 800;
const ICONS = {
  sword: '⚔', shield: '🛡', flame: '🔥', arc: '◠', hammer: '🔨', eye: '👁',
  drop: '💧', vial: '🧪', wind: '💨', fang: '🦷', burst: '✹', heart: '♥',
  star: '★', skull: '☠', coin: '●', crown: '♛', bell: '🔔', coil: '◎',
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(ctx, s, x, y, size, color, align, weight) {
  ctx.font = `${weight || ''} ${size}px Georgia, serif`;
  ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(ctx, s, x, y, maxW, lh, size, color) {
  ctx.font = `${size}px Georgia, serif`; ctx.fillStyle = color;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { ctx.fillText(line, x, yy); yy += lh; line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

function background(ctx, S) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a1430'); g.addColorStop(0.55, '#1c0f22'); g.addColorStop(1, '#12081a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // burnt tower silhouette + moon
  ctx.fillStyle = '#f2d8a0'; ctx.beginPath(); ctx.arc(1130, 105, 46, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(242,216,160,.18)'; ctx.beginPath(); ctx.arc(1130, 105, 74, 0, 7); ctx.fill();
  ctx.fillStyle = '#170b1e';
  ctx.beginPath();
  ctx.moveTo(0, 800); ctx.lineTo(0, 640); ctx.lineTo(180, 560); ctx.lineTo(360, 620);
  ctx.lineTo(560, 545); ctx.lineTo(760, 625); ctx.lineTo(960, 555); ctx.lineTo(1280, 640);
  ctx.lineTo(1280, 800); ctx.closePath(); ctx.fill();
  // drifting embers (deterministic from time)
  for (let i = 0; i < 70; i++) {
    const px = (i * 173 + S.time * (14 + (i % 5) * 6)) % (W + 40) - 20;
    const py = H - ((i * 97 + S.time * (22 + (i % 7) * 5)) % (H + 40));
    ctx.fillStyle = `rgba(255,${140 + (i % 4) * 25},70,${0.25 + (i % 3) * 0.2})`;
    ctx.beginPath(); ctx.arc(px, py, 1.6 + (i % 3), 0, 7); ctx.fill();
  }
  if (S.flash > 0) { ctx.fillStyle = `rgba(220,60,40,${S.flash * 0.35})`; ctx.fillRect(0, 0, W, H); }
}

function topBar(ctx, S) {
  ctx.fillStyle = 'rgba(10,5,14,.72)'; ctx.fillRect(0, 0, W, 54);
  ctx.strokeStyle = 'rgba(200,150,80,.4)'; ctx.beginPath(); ctx.moveTo(0, 54); ctx.lineTo(W, 54); ctx.stroke();
  text(ctx, '♥ ' + Math.max(0, S.hp) + ' / ' + S.maxHp, 26, 28, 22, '#ff9a8a', 'left', 'bold');
  // hp bar
  ctx.fillStyle = '#3a1420'; rr(ctx, 150, 18, 190, 20, 9); ctx.fill();
  ctx.fillStyle = '#c9403a'; rr(ctx, 150, 18, 190 * Math.max(0, S.hp) / S.maxHp, 20, 9); ctx.fill();
  text(ctx, '● ' + S.gold + ' gold', 370, 28, 21, '#e8b64c', 'left', 'bold');
  text(ctx, '🂠 Deck ' + S.deck.length, 520, 28, 21, '#cdbb96', 'left');
  text(ctx, 'Floor ' + Math.max(1, S.floor) + ' / 9', 660, 28, 21, '#cdbb96', 'left');
  // relics
  S.relics.forEach((r, i) => {
    const x = 800 + i * 46;
    ctx.fillStyle = '#2c1a30'; ctx.strokeStyle = '#c9963c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, 27, 19, 0, 7); ctx.fill(); ctx.stroke();
    text(ctx, ICONS[r.icon] || '✦', x, 28, 19, '#f2d8a0', 'center');
  });
  text(ctx, 'EMBERFALL', 1254, 28, 20, '#e8a04c', 'right', 'bold');
}

function button(ctx, S, x, y, w, h, label, action, opts) {
  opts = opts || {};
  const hover = S.mouse && S.mouse.x >= x && S.mouse.x <= x + w && S.mouse.y >= y && S.mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? '#33262e' : hover ? '#8a4a22' : '#5e3018';
  ctx.strokeStyle = opts.disabled ? '#55454a' : '#e8a04c'; ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 12); ctx.fill(); ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 21, opts.disabled ? '#8a7a72' : '#ffe2b0', 'center', 'bold');
  if (!opts.disabled) S.buttons.push({ x, y, w, h, action });
}

function drawCard(ctx, card, x, y, w, h, opts) {
  opts = opts || {};
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (opts.rot) ctx.rotate(opts.rot);
  ctx.translate(-w / 2, -h / 2);
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = opts.lift ? 26 : 12; ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f4e3bc'); g.addColorStop(1, '#d9bd8a');
  ctx.fillStyle = g; rr(ctx, 0, 0, w, h, 14); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = opts.selected ? '#ffd24c' : RARITY_COLOR[card.rarity];
  ctx.lineWidth = opts.selected ? 5 : 3.5;
  rr(ctx, 0, 0, w, h, 14); ctx.stroke();
  // banner
  ctx.fillStyle = TYPE_COLOR[card.type]; rr(ctx, 8, 8, w - 16, 34, 9); ctx.fill();
  text(ctx, card.name, w / 2 + 13, 26, w > 140 ? 16 : 14.5, '#fff2d8', 'center', 'bold');
  // cost orb
  ctx.fillStyle = '#e8762e'; ctx.strokeStyle = '#7a3410'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(24, 24, 19, 0, 7); ctx.fill(); ctx.stroke();
  text(ctx, String(card.cost), 24, 25, 23, '#fff7e0', 'center', 'bold');
  // art window
  const ag = ctx.createLinearGradient(0, 50, 0, 50 + h * 0.34);
  ag.addColorStop(0, '#3a1c3e'); ag.addColorStop(1, '#7a3418');
  ctx.fillStyle = ag; rr(ctx, 12, 50, w - 24, h * 0.34, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(90,50,20,.7)'; ctx.lineWidth = 2; rr(ctx, 12, 50, w - 24, h * 0.34, 10); ctx.stroke();
  text(ctx, ICONS[card.icon] || '✦', w / 2, 50 + h * 0.17 + 2, 52, '#ffd9a0', 'center');
  text(ctx, card.type.toUpperCase() + ' · ' + card.rarity, w / 2, 58 + h * 0.34, 12.5, '#7a5a30', 'center', 'bold');
  wrap(ctx, card.text, w / 2, 82 + h * 0.34, w - 26, 19, 15.5, '#3a2812');
  ctx.restore();
}

function drawCreature(ctx, x, y, scale, hue, shape, flash, t) {
  ctx.save(); ctx.translate(x, y + Math.sin(t * 2 + x) * 4); ctx.scale(scale, scale);
  const body = flash > 0 ? '#ffffff' : hue;
  ctx.fillStyle = body;
  if (shape === 'mite') {
    ctx.beginPath(); ctx.ellipse(0, 10, 46, 34, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = body; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(s * 34, 18 + i * 8); ctx.lineTo(s * 62, 42 + i * 10); ctx.stroke();
    }
  } else if (shape === 'wisp') {
    ctx.beginPath();
    ctx.moveTo(0, -62); ctx.quadraticCurveTo(44, -20, 34, 26);
    ctx.quadraticCurveTo(20, 6, 10, 40); ctx.quadraticCurveTo(0, 14, -12, 42);
    ctx.quadraticCurveTo(-22, 8, -34, 28); ctx.quadraticCurveTo(-44, -22, 0, -62);
    ctx.fill();
  } else if (shape === 'boss' || shape === 'knight' || shape === 'golem' || shape === 'brute') {
    rr(ctx, -46, -34, 92, 104, 26); ctx.fill();               // torso
    ctx.beginPath(); ctx.arc(0, -58, 34, 0, 7); ctx.fill();   // head
    ctx.strokeStyle = body; ctx.lineWidth = 17; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-44, -12); ctx.lineTo(-78, 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(44, -12); ctx.lineTo(78, 30); ctx.stroke();
    // horns / crown spikes
    ctx.fillStyle = flash > 0 ? '#fff' : '#2c1a20';
    for (const s of [-1, 0, 1]) {
      ctx.beginPath(); ctx.moveTo(s * 26 - 9, -82); ctx.lineTo(s * 26, -118 - (s === 0 ? 14 : 0)); ctx.lineTo(s * 26 + 9, -82); ctx.closePath(); ctx.fill();
    }
    if (shape === 'boss') { // burning core
      const cg = ctx.createRadialGradient(0, 8, 2, 0, 8, 30);
      cg.addColorStop(0, '#ffe9a0'); cg.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 8, 30, 0, 7); ctx.fill();
    }
  } else { // husk / cult: hooded robe
    ctx.beginPath();
    ctx.moveTo(0, -78); ctx.quadraticCurveTo(42, -40, 40, 70); ctx.lineTo(-40, 70);
    ctx.quadraticCurveTo(-42, -40, 0, -78); ctx.fill();
    ctx.fillStyle = flash > 0 ? '#fff' : '#1c1016';
    ctx.beginPath(); ctx.ellipse(0, -44, 21, 26, 0, 0, 7); ctx.fill();
  }
  // eyes
  const ey = shape === 'mite' ? 2 : shape === 'wisp' ? -18 : (shape === 'husk' || shape === 'cult') ? -46 : -60;
  ctx.fillStyle = '#ffd24c';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 13, ey, 5, 0, 7); ctx.fill(); }
  ctx.restore();
}

function hpBar(ctx, x, y, w, hp, maxHp, block) {
  ctx.fillStyle = 'rgba(0,0,0,.55)'; rr(ctx, x - w / 2, y, w, 22, 10); ctx.fill();
  ctx.fillStyle = hp / maxHp > 0.35 ? '#c9403a' : '#ff5a3a';
  if (hp > 0) { rr(ctx, x - w / 2 + 2, y + 2, (w - 4) * hp / maxHp, 18, 8); ctx.fill(); }
  text(ctx, hp + ' / ' + maxHp, x, y + 12, 15, '#fff2d8', 'center', 'bold');
  if (block > 0) {
    ctx.fillStyle = '#2e6db8'; ctx.beginPath(); ctx.arc(x - w / 2 - 4, y + 11, 17, 0, 7); ctx.fill();
    ctx.strokeStyle = '#bcd8ff'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, String(block), x - w / 2 - 4, y + 12, 16, '#fff', 'center', 'bold');
  }
}
function statusChips(ctx, x, y, e) {
  const chips = [];
  if (e.strength) chips.push(['▲' + e.strength + ' Str', '#e8a04c']);
  if (e.vuln) chips.push(['Vuln ' + e.vuln, '#ff8a7a']);
  if (e.weak) chips.push(['Weak ' + e.weak, '#9ab8e8']);
  if (e.poison) chips.push(['☠ ' + e.poison, '#9fe870']);
  let cx = x - (chips.length - 1) * 42;
  for (const [label, color] of chips) {
    ctx.fillStyle = 'rgba(10,5,14,.75)'; rr(ctx, cx - 38, y, 76, 24, 12); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; rr(ctx, cx - 38, y, 76, 24, 12); ctx.stroke();
    text(ctx, label, cx, y + 13, 14, color, 'center', 'bold');
    cx += 84;
  }
}

// ---------- screens ----------
function drawTitle(ctx, S) {
  background(ctx, S);
  text(ctx, 'EMBERFALL', 640, 190, 96, '#f2c879', 'center', 'bold');
  text(ctx, 'a deck of falling sparks', 640, 258, 30, '#e8a04c', 'center');
  wrap(ctx, 'You are the last lantern-keeper. Climb the burnt tower room by room, build your deck from the cards the ash gives up, and face the Ashen Warden at the top. Enemies telegraph their intents — spend your 3 Energy wisely.',
    640, 345, 760, 30, 21, '#e8d5ae');
  drawCreature(ctx, 640, 520, 1.15, '#e05a3a', 'boss', 0, S.time);
  button(ctx, S, 520, 640, 240, 62, 'Begin the climb', 'begin', { size: 24 });
  text(ctx, 'Click cards to play them · 1–9 hotkeys · E end turn · seed ' + S.seed, 640, 748, 16, '#9a8468', 'center');
}

function drawMap(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  text(ctx, 'The Burnt Tower', 640, 92, 36, '#f2c879', 'center', 'bold');
  text(ctx, S.current ? 'Choose your next room' : 'Choose your first room', 640, 128, 19, '#cdbb96', 'center');
  const reach = new Set(reachable(S));
  // paths
  for (const row of S.map) for (const n of row) for (const id of n.next) {
    const m = nodeById(S, id);
    const active = reach.has(id) && (!S.current || S.current === n.id);
    ctx.strokeStyle = active ? 'rgba(255,190,90,.95)' : 'rgba(190,150,100,.32)';
    ctx.lineWidth = active ? 4 : 2.5;
    ctx.setLineDash(active ? [] : [6, 7]);
    ctx.beginPath(); ctx.moveTo(n.x, n.y - 118 + 118); ctx.lineTo(m.x, m.y); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const row of S.map) for (const n of row) {
    const meta = NODE_META[n.type];
    const isReach = reach.has(n.id), isCur = S.current === n.id, seen = S.visited.has(n.id);
    const r = n.type === 'boss' ? 40 : 30;
    const pulse = isReach ? Math.sin(S.time * 4) * 3 : 0;
    ctx.fillStyle = isCur ? '#f2c879' : seen ? '#4a3444' : '#241426';
    ctx.strokeStyle = isReach ? '#ffd24c' : meta.color;
    ctx.lineWidth = isReach ? 4 : 2.5;
    ctx.beginPath(); ctx.arc(n.x, n.y, r + pulse, 0, 7); ctx.fill(); ctx.stroke();
    text(ctx, ICONS[meta.icon], n.x, n.y + 1, n.type === 'boss' ? 34 : 26, isCur ? '#3a1c10' : meta.color, 'center');
    text(ctx, meta.label, n.x, n.y + r + 17, 15, isReach ? '#ffe2b0' : '#a89070', 'center', isReach ? 'bold' : '');
    if (isReach) S.buttons.push({ x: n.x - r, y: n.y - r, w: r * 2, h: r * 2, action: 'node:' + n.id });
  }
  if (S.message) text(ctx, S.message, 640, 772, 18, '#ffd9a0', 'center');
}

function handLayout(n) {
  const w = 152, h = 212, gap = n > 6 ? 108 : 140;
  const total = gap * (n - 1);
  return { w, h, gap, x0: 640 - total / 2 - w / 2, y: 566 };
}

function drawCombat(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  const C = S.combat;
  // player: lantern-keeper
  drawCreature(ctx, 300, 378, 1.25, '#3a6a8a', 'cult', 0, S.time);
  ctx.fillStyle = '#ffd24c'; ctx.beginPath(); ctx.arc(392, 398, 13, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,210,76,.25)'; ctx.beginPath(); ctx.arc(392, 398, 34, 0, 7); ctx.fill();
  text(ctx, 'Lantern-Keeper', 300, 490, 20, '#ffe2b0', 'center', 'bold');
  hpBar(ctx, 300, 504, 210, Math.max(0, S.hp), S.maxHp, C.block);
  statusChips(ctx, 300, 534, { strength: C.strength, vuln: 0, weak: C.weakPlayer || 0, poison: 0 });
  // energy orb
  const eg = ctx.createRadialGradient(150, 640, 6, 150, 640, 58);
  eg.addColorStop(0, '#ffd9a0'); eg.addColorStop(0.6, '#e8762e'); eg.addColorStop(1, '#8a3410');
  ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(150, 640, 54, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffd24c'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, C.energy + ' / 3', 150, 632, 30, '#fff7e0', 'center', 'bold');
  text(ctx, 'ENERGY', 150, 662, 14, '#ffe2b0', 'center', 'bold');
  // piles
  text(ctx, '🂠 Draw ' + C.drawPile.length, 150, 726, 18, '#cdbb96', 'center');
  text(ctx, 'Discard ' + C.discard.length, 1130, 726, 18, '#cdbb96', 'center');
  text(ctx, 'Turn ' + C.turn, 972, 96, 20, '#cdbb96', 'center', 'bold');
  if (S.message) text(ctx, S.message, 640, 96, 20, '#ffd9a0', 'center');
  // enemies
  S.hitEnemies = [];
  for (const e of C.enemies) {
    const x = enemyX(S, e), y = e.kind === 'boss' ? 366 : 372;
    const scale = e.kind === 'boss' ? 1.9 : e.kind === 'mite' ? 1.05 : 1.35;
    if (e.dead) {
      ctx.globalAlpha = 0.35;
      drawCreature(ctx, x, y + 40, scale, '#4a3a3a', e.shape, 0, 0);
      ctx.globalAlpha = 1;
      text(ctx, '☠ fallen', x, y + 130, 17, '#9a8468', 'center');
      continue;
    }
    // intent bubble
    drawCreature(ctx, x, y, scale, e.hue, e.shape, e.hitFlash, S.time);
    const label = intentText(e);
    const by = y - 196 - (e.kind === 'boss' ? 62 : 0);
    ctx.fillStyle = e.intent.kind === 'atk' ? 'rgba(140,30,20,.92)' : 'rgba(20,40,80,.92)';
    rr(ctx, x - 62, by, 124, 40, 20); ctx.fill();
    ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 2; rr(ctx, x - 62, by, 124, 40, 20); ctx.stroke();
    text(ctx, label, x, by + 21, 21, '#fff2d8', 'center', 'bold');
    const ny = y + 118 + (e.kind === 'boss' ? 30 : 0);
    text(ctx, e.name, x, ny, 20, '#ffe2b0', 'center', 'bold');
    hpBar(ctx, x, ny + 14, 200, e.hp, e.maxHp, e.block);
    statusChips(ctx, x, ny + 44, e);
    S.hitEnemies.push({ x: x - 95, y: y - 150, w: 190, h: 300, enemy: e });
  }
  // floaters
  for (const f of C.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.1);
    text(ctx, f.text, f.x, f.y - f.t * 55, 30, f.color, 'center', 'bold');
    ctx.globalAlpha = 1;
  }
  // hand
  S.hitCards = [];
  const L = handLayout(C.hand.length);
  C.hand.forEach((card, i) => {
    const mid = (C.hand.length - 1) / 2;
    const rot = (i - mid) * 0.045;
    const hover = S.hoverCard === i || C.selected === i;
    const x = L.x0 + i * L.gap, y = L.y + Math.abs(i - mid) * 9 - (hover ? 52 : 0);
    const affordable = card.cost <= C.energy;
    if (!affordable) ctx.globalAlpha = 0.55;
    drawCard(ctx, card, x, y, L.w, L.h, { rot: hover ? 0 : rot, selected: C.selected === i, lift: hover });
    ctx.globalAlpha = 1;
    text(ctx, String(i + 1), x + L.w - 14, y + L.h - 12, 15, '#7a5a30', 'center', 'bold');
    S.hitCards.push({ x, y, w: L.w, h: L.h, index: i });
  });
  if (C.selected >= 0) text(ctx, 'Choose a target…', 640, 548, 20, '#ffd24c', 'center', 'bold');
  button(ctx, S, 1052, 596, 180, 58, 'End Turn ⏎', 'endturn', { size: 22 });
}

function drawReward(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  const R = S.reward;
  text(ctx, 'Victory!', 640, 140, 54, '#f2c879', 'center', 'bold');
  text(ctx, `You gather ${R.gold} gold${R.relic ? ' and the ' + R.relic.name : ''}. Choose a card for your deck:`,
    640, 196, 22, '#e8d5ae', 'center');
  S.hitCards = [];
  R.choices.forEach((card, i) => {
    const x = 640 + (i - 1) * 250 - 95, y = 250;
    const hover = S.hoverCard === i;
    drawCard(ctx, card, x, y - (hover ? 16 : 0), 190, 266, { lift: hover });
    S.hitCards.push({ x, y, w: 190, h: 266, index: i });
  });
  button(ctx, S, 545, 580, 190, 56, 'Skip card', 'skipreward');
  text(ctx, 'Deck: ' + S.deck.length + ' cards · HP ' + S.hp + '/' + S.maxHp, 640, 690, 18, '#9a8468', 'center');
}

function drawRest(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  text(ctx, '🔥 Rest Site', 640, 150, 48, '#f2c879', 'center', 'bold');
  wrap(ctx, 'A brazier still burns in the stairwell. Rest, or hone one card in the coals until it glows.',
    640, 220, 700, 30, 21, '#e8d5ae');
  drawCreature(ctx, 640, 400, 1.2, '#3a6a8a', 'cult', 0, S.time);
  button(ctx, S, 340, 560, 270, 62, `Rest — heal ${Math.round(S.maxHp * 0.3)} HP`, 'rest-heal', { size: 20 });
  button(ctx, S, 670, 560, 270, 62, 'Hone — upgrade a card', 'rest-upgrade', { size: 20 });
}

function drawUpgrade(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  text(ctx, 'Choose a card to upgrade', 640, 130, 40, '#f2c879', 'center', 'bold');
  S.hitCards = [];
  S.upgradeChoices.forEach((card, i) => {
    const x = 640 + (i - (S.upgradeChoices.length - 1) / 2) * 250 - 95, y = 230;
    drawCard(ctx, makeCard(card.id, true), x, y, 190, 266, { lift: S.hoverCard === i });
    S.hitCards.push({ x, y, w: 190, h: 266, index: i });
  });
  button(ctx, S, 545, 580, 190, 56, 'Cancel', 'rest-cancel');
}

function drawShop(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  text(ctx, '● The Ember Merchant', 640, 120, 44, '#f2c879', 'center', 'bold');
  text(ctx, '"Sparks for gold, keeper. No refunds from the ash."   Your gold: ' + S.gold, 640, 168, 20, '#e8d5ae', 'center');
  S.hitCards = [];
  S.shop.cards.forEach((item, i) => {
    const x = 640 + (i - 1) * 250 - 95, y = 210;
    if (item.sold) ctx.globalAlpha = 0.35;
    drawCard(ctx, item.card, x, y, 190, 266, {});
    ctx.globalAlpha = 1;
    text(ctx, item.sold ? 'SOLD' : '● ' + item.price, x + 95, y + 292, 22, item.sold ? '#9a8468' : '#e8b64c', 'center', 'bold');
    if (!item.sold) S.hitCards.push({ x, y, w: 190, h: 266, index: i });
  });
  button(ctx, S, 300, 560, 300, 58, S.shop.relicSold ? 'Relic sold' : 'Mystery relic — ● 160', 'shop-relic',
    { disabled: S.shop.relicSold || S.gold < 160, size: 20 });
  button(ctx, S, 680, 560, 300, 58, S.shop.removed ? 'Card removed' : 'Remove a card — ● 75', 'shop-remove',
    { disabled: S.shop.removed || S.gold < 75, size: 20 });
  button(ctx, S, 545, 650, 190, 56, 'Leave shop', 'leave');
  if (S.message) text(ctx, S.message, 640, 750, 18, '#ffd9a0', 'center');
}

function drawEvent(ctx, S) {
  background(ctx, S); topBar(ctx, S);
  const E = S.event;
  text(ctx, E.title, 640, 150, 44, '#f2c879', 'center', 'bold');
  wrap(ctx, E.body, 640, 230, 780, 32, 22, '#e8d5ae');
  if (E.result) {
    wrap(ctx, E.result, 640, 360, 780, 32, 23, '#ffd9a0');
    button(ctx, S, 545, 500, 190, 58, 'Climb on', 'leave');
  } else {
    E.choices.forEach((c, i) => {
      button(ctx, S, 390, 330 + i * 92, 500, 68, c.label, 'event:' + i, { size: 20 });
    });
  }
}

function drawEnd(ctx, S, won) {
  background(ctx, S); topBar(ctx, S);
  text(ctx, won ? '★ The Tower Breathes Again' : '☠ The Lantern Goes Out', 640, 170, 52, won ? '#f2c879' : '#c96a5a', 'center', 'bold');
  wrap(ctx, won
    ? 'The Ashen Warden crumbles into warm grey snow. Dawn comes up the stairwell, and every lantern in the tower kindles itself, one by one.'
    : 'Ash settles over the stairwell. Somewhere below, another keeper trims a wick and starts to climb.',
    640, 260, 820, 32, 22, '#e8d5ae');
  const st = S.stats;
  const lines = [
    ['Floors climbed', S.floor + ' / 9'], ['Fights won', st.fights], ['Elites slain', st.elites],
    ['Cards played', st.cardsPlayed], ['Damage dealt', st.damageDealt],
    ['Gold earned', st.goldEarned], ['Final deck', S.deck.length + ' cards'],
    ['Relics', S.relics.map(r => r.name).join(', ') || 'none'],
  ];
  lines.forEach(([k, v], i) => {
    const y = 370 + i * 36;
    text(ctx, k, 470, y, 20, '#a89070', 'right');
    text(ctx, String(v), 500, y, 20, '#ffe2b0', 'left', 'bold');
  });
  button(ctx, S, 520, 680, 240, 60, 'New climb (R)', 'restart', { size: 22 });
}

function render(ctx, S) {
  S.buttons = [];
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
  if (S.screen === 'title') drawTitle(ctx, S);
  else if (S.screen === 'map') drawMap(ctx, S);
  else if (S.screen === 'combat') drawCombat(ctx, S);
  else if (S.screen === 'reward') drawReward(ctx, S);
  else if (S.screen === 'rest') drawRest(ctx, S);
  else if (S.screen === 'upgrade') drawUpgrade(ctx, S);
  else if (S.screen === 'shop') drawShop(ctx, S);
  else if (S.screen === 'event') drawEvent(ctx, S);
  else if (S.screen === 'win') drawEnd(ctx, S, true);
  else if (S.screen === 'lose') drawEnd(ctx, S, false);
  ctx.restore();
}
