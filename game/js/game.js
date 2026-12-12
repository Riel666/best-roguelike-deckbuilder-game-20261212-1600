// Emberfall input, main loop, WebAudio blips and screenshot presets.
// Mouse: click a card (targeted cards then ask for an enemy), click rooms
// on the map, click buttons. Keys: 1-9 play, E end turn, M map, R restart.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '20261212', 10);
let S = newRun(seed);
S.mouse = { x: -1, y: -1 };
S.hoverCard = -1;
S.buttons = []; S.hitCards = []; S.hitEnemies = [];

// ----- tiny synth -----
let audio = null;
function blip(freq, dur, type, gain) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.06, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (dur || 0.15));
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.15));
  } catch (e) { /* sound is optional */ }
}
const sfx = {
  card: () => blip(520, 0.12, 'triangle'),
  hit: () => blip(150, 0.2, 'sawtooth', 0.05),
  block: () => blip(300, 0.14, 'square', 0.04),
  gold: () => { blip(880, 0.1); setTimeout(() => blip(1320, 0.14), 70); },
  turn: () => blip(240, 0.16, 'sine'),
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.25), i * 130)),
};

// ----- actions -----
function doAction(action) {
  if (action === 'begin') { S.screen = 'map'; sfx.card(); }
  else if (action.startsWith('node:')) { enterNode(S, nodeById(S, action.slice(5))); sfx.turn(); }
  else if (action === 'endturn') { endTurn(S); sfx.turn(); if (S.screen === 'lose') sfx.hit(); }
  else if (action === 'skipreward') { backToMap(S); }
  else if (action === 'leave') { backToMap(S); }
  else if (action === 'rest-heal') { healPlayer(S, Math.round(S.maxHp * 0.3)); S.message = 'You rest by the brazier.'; backToMap(S); sfx.gold(); }
  else if (action === 'rest-upgrade') {
    const pool = S.deck.filter(c => !c.upgraded);
    S.upgradeChoices = [];
    const copy = [...pool];
    while (S.upgradeChoices.length < Math.min(3, copy.length)) {
      S.upgradeChoices.push(copy.splice(Math.floor(S.rng() * copy.length), 1)[0]);
    }
    S.screen = 'upgrade';
  }
  else if (action === 'rest-cancel') { S.screen = 'rest'; }
  else if (action === 'shop-relic') {
    if (S.gold >= 160 && !S.shop.relicSold) { S.gold -= 160; S.shop.relicSold = true; gainRelic(S); sfx.gold(); }
  }
  else if (action === 'shop-remove') {
    if (S.gold >= 75 && !S.shop.removed) {
      const i = S.deck.findIndex(c => c.rarity === 'starter');
      if (i >= 0) { S.message = 'Removed ' + S.deck[i].name + ' from your deck.'; S.deck.splice(i, 1); }
      S.gold -= 75; S.shop.removed = true; sfx.card();
    }
  }
  else if (action.startsWith('event:')) {
    const c = S.event.choices[parseInt(action.slice(6), 10)];
    S.event.result = c.run(S);
    if (S.hp <= 0) S.screen = 'lose';
    sfx.card();
  }
  else if (action === 'restart') { const keep = S.seed + 1; S = newRun(keep); S.mouse = { x: -1, y: -1 }; S.screen = 'map'; }
}

function clickCard(i) {
  if (S.screen === 'combat') {
    const C = S.combat, card = C.hand[i];
    if (!card || card.cost > C.energy) { blip(140, 0.1, 'square', 0.03); return; }
    if (card.targeted) {
      const alive = C.enemies.filter(e => !e.dead);
      if (alive.length === 1) { playCard(S, i, alive[0]); sfx.hit(); }
      else { C.selected = C.selected === i ? -1 : i; sfx.card(); }
    } else { playCard(S, i, null); sfx.card(); }
    if (S.screen === 'reward') sfx.gold();
    if (S.screen === 'win') sfx.win();
  } else if (S.screen === 'reward') {
    S.deck.push(S.reward.choices[i]);
    S.message = 'Added ' + S.reward.choices[i].name + ' to your deck.';
    backToMap(S); sfx.gold();
  } else if (S.screen === 'upgrade') {
    const old = S.upgradeChoices[i];
    const idx = S.deck.indexOf(old);
    if (idx >= 0) S.deck[idx] = makeCard(old.id, true);
    S.message = 'Upgraded ' + old.name + ' in the coals.';
    backToMap(S); sfx.gold();
  } else if (S.screen === 'shop') {
    const item = S.shop.cards[i];
    if (item && !item.sold && S.gold >= item.price) {
      S.gold -= item.price; item.sold = true; S.deck.push(item.card);
      S.message = 'Bought ' + item.card.name + '.';
      sfx.gold();
    } else blip(140, 0.1, 'square', 0.03);
  }
}

// ----- pointer -----
function toGame(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height };
}
function inside(p, b) { return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }

canvas.addEventListener('mousemove', (ev) => {
  S.mouse = toGame(ev);
  S.hoverCard = -1;
  (S.hitCards || []).forEach(h => { if (inside(S.mouse, h)) S.hoverCard = h.index; });
});
canvas.addEventListener('click', (ev) => {
  const p = toGame(ev);
  // targeted card waiting: enemy click first
  if (S.screen === 'combat' && S.combat.selected >= 0) {
    const hit = (S.hitEnemies || []).find(h => inside(p, h));
    if (hit) { playCard(S, S.combat.selected, hit.enemy); sfx.hit(); if (S.screen === 'reward') sfx.gold(); return; }
  }
  const cardHit = [...(S.hitCards || [])].reverse().find(h => inside(p, h));
  if (cardHit && ['combat', 'reward', 'upgrade', 'shop'].includes(S.screen)) { clickCard(cardHit.index); return; }
  const btn = [...(S.buttons || [])].reverse().find(b => inside(p, b));
  if (btn) doAction(btn.action);
});
window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (k >= '1' && k <= '9' && S.screen === 'combat') clickCard(parseInt(k, 10) - 1);
  else if ((k === 'e' || k === 'enter') && S.screen === 'combat') doAction('endturn');
  else if (k === 'm' && S.screen === 'combat') { /* map is between rooms; ignore mid-fight */ }
  else if (k === 'r') doAction('restart');
  else if (k === 'escape' && S.screen === 'combat') S.combat.selected = -1;
});

// ----- screenshot presets (?shot=cover|map|reward|boss) -----
function preset(name) {
  S = newRun(seed);
  S.mouse = { x: -1, y: -1 }; S.buttons = []; S.hitCards = []; S.hitEnemies = [];
  S.relics = [RELICS[0], RELICS[2], RELICS[5]];
  S.deck.push(makeCard('flurry'), makeCard('stoke'), makeCard('mirror', true), makeCard('venom'), makeCard('cleave'));
  S.gold = 164; S.floor = 5; S.hp = 58;
  if (name === 'map') {
    S.visited = new Set(['0-0', '1-1', '2-1', '3-0']);
    S.current = '3-0';
    S.screen = 'map';
    S.message = 'Relic gained: Copper Coil';
  } else if (name === 'reward') {
    S.reward = { gold: 72, relic: RELICS[3], choices: [makeCard('nova'), makeCard('barrage', true), makeCard('aegis')] };
    S.screen = 'reward';
  } else if (name === 'boss') {
    S.floor = 9; S.hp = 64;
    startCombat(S, 'boss');
    S.combat.hand = [makeCard('reckoning', true), makeCard('flurry'), makeCard('aegis'), makeCard('venom'), makeCard('stoke')];
    S.combat.enemies[0].hp = 96; S.combat.enemies[0].vuln = 2; S.combat.enemies[0].poison = 6;
    S.combat.block = 9; S.combat.strength = 3;
    S.message = 'The Ashen Warden bars the tower top.';
  } else { // cover: a rich mid-fight
    startCombat(S, 'battle');
    S.combat.enemies = [
      { kind: 'knight', name: 'Ember Knight', shape: 'knight', hue: '#d08a3a', hp: 41, maxHp: 68, block: 6, strength: 2, vuln: 2, weak: 0, poison: 4, moves: ENEMIES.knight.moves, moveIdx: 1, intent: { kind: 'atk', val: 15 }, hitFlash: 0, dead: false, slot: 0 },
      { kind: 'wisp', name: 'Gloam Wisp', shape: 'wisp', hue: '#6a8ac9', hp: 18, maxHp: 24, block: 0, strength: 0, vuln: 0, weak: 1, poison: 0, moves: ENEMIES.wisp.moves, moveIdx: 2, intent: { kind: 'debuff', val: 1 }, hitFlash: 0, dead: false, slot: 1 },
    ];
    S.combat.hand = [makeCard('flurry'), makeCard('mirror', true), makeCard('sunder'), makeCard('expose'), makeCard('ember')];
    S.combat.energy = 3; S.combat.block = 11; S.combat.strength = 2; S.combat.turn = 3;
    S.combat.drawPile = S.deck.slice(0, 7); S.combat.discard = S.deck.slice(0, 4);
    S.hoverCard = 0;
  }
}
if (params.get('shot')) preset(params.get('shot'));

// ----- loop -----
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  S.time += dt;
  S.shake = Math.max(0, S.shake - dt * 26);
  S.flash = Math.max(0, S.flash - dt);
  if (S.combat) {
    S.combat.floaters.forEach(f => f.t += dt);
    S.combat.floaters = S.combat.floaters.filter(f => f.t < 1.15);
    S.combat.enemies.forEach(e => e.hitFlash = Math.max(0, e.hitFlash - dt));
  }
  render(ctx, S);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
