// Emberfall run state: seeded RNG, the branching tower map, combat rules,
// rewards, rest sites, shop and events. Rendering and input live elsewhere;
// every rule that changes HP, cards or gold is in this file.
'use strict';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NODE_META = {
  battle: { label: 'Battle', icon: 'sword', color: '#c96a3a' },
  elite:  { label: 'Elite',  icon: 'skull', color: '#e05a3a' },
  rest:   { label: 'Rest',   icon: 'flame', color: '#57c98a' },
  shop:   { label: 'Shop',   icon: 'coin',  color: '#e8b64c' },
  event:  { label: 'Mystery', icon: 'eye',  color: '#7a5aa8' },
  boss:   { label: 'The Warden', icon: 'crown', color: '#ff4a3a' },
};

function newRun(seed) {
  const rng = mulberry32(seed);
  const S = {
    seed, rng, screen: 'title', time: 0,
    hp: 80, maxHp: 80, gold: 99, floor: 0,
    deck: [], relics: [], map: [], current: null, visited: new Set(),
    combat: null, reward: null, shop: null, event: null, message: '',
    stats: { fights: 0, elites: 0, cardsPlayed: 0, damageDealt: 0, goldEarned: 0, turns: 0 },
    log: [], shake: 0, flash: 0,
  };
  for (let i = 0; i < 5; i++) S.deck.push(makeCard('strike'));
  for (let i = 0; i < 4; i++) S.deck.push(makeCard('guard'));
  S.deck.push(makeCard('ember'));
  S.map = buildMap(rng);
  return S;
}

// 8 rows of rooms plus the boss. Each node links to 1-2 nodes in the next row.
function buildMap(rng) {
  const counts = [2, 3, 3, 2, 3, 2, 3, 2];
  const rows = counts.map((n, r) => {
    const row = [];
    for (let i = 0; i < n; i++) {
      let type = 'battle';
      const roll = rng();
      if (r === 0) type = 'battle';
      else if (r === 7) type = i === 0 ? 'rest' : 'battle';
      else if (r >= 3 && roll < 0.20) type = 'elite';
      else if ((r === 4 || r === 5) && roll < 0.38) type = 'shop';
      else if (roll < 0.55) type = 'event';
      else if (r >= 2 && roll > 0.88) type = 'rest';
      row.push({ row: r, col: i, type, x: 0, y: 0, next: [], id: r + '-' + i });
    }
    return row;
  });
  rows.push([{ row: 8, col: 0, type: 'boss', x: 0, y: 0, next: [], id: '8-0' }]);
  for (let r = 0; r < rows.length - 1; r++) {
    const cur = rows[r], nxt = rows[r + 1];
    cur.forEach((node, i) => {
      const frac = cur.length === 1 ? 0.5 : i / (cur.length - 1);
      const j = Math.round(frac * (nxt.length - 1));
      node.next.push(nxt[j].id);
      if (rng() < 0.45) {
        const k = Math.max(0, Math.min(nxt.length - 1, j + (rng() < 0.5 ? -1 : 1)));
        if (!node.next.includes(nxt[k].id)) node.next.push(nxt[k].id);
      }
    });
    // every next-row node must be reachable
    nxt.forEach((node, j) => {
      if (!cur.some(c => c.next.includes(node.id))) {
        const i = Math.round((nxt.length === 1 ? 0.5 : j / (nxt.length - 1)) * (cur.length - 1));
        cur[i].next.push(node.id);
      }
    });
  }
  // layout: bottom row first, boss at the top
  rows.forEach((row, r) => {
    row.forEach((node, i) => {
      node.x = 640 + (i - (row.length - 1) / 2) * 190 + (r % 2 ? 26 : -26);
      node.y = 698 - r * 64;
    });
  });
  return rows;
}

function nodeById(S, id) {
  for (const row of S.map) for (const n of row) if (n.id === id) return n;
  return null;
}
function reachable(S) {
  if (!S.current) return S.map[0].map(n => n.id);
  return nodeById(S, S.current).next;
}

function healPlayer(S, n) { S.hp = Math.min(S.maxHp, S.hp + n); }
function hurtPlayer(S, n, ignoreBlock) {
  let dmg = n;
  if (!ignoreBlock && S.combat && S.combat.block > 0) {
    const absorbed = Math.min(S.combat.block, dmg);
    S.combat.block -= absorbed; dmg -= absorbed;
  }
  S.hp -= dmg;
  if (dmg > 0) { S.shake = Math.max(S.shake, 6); S.flash = 0.35; }
  return dmg;
}
function hasRelic(S, id) { return S.relics.some(r => r.id === id); }
function gainRelic(S) {
  const pool = RELICS.filter(r => !hasRelic(S, r.id));
  if (!pool.length) { S.gold += 60; return null; }
  const relic = pool[Math.floor(S.rng() * pool.length)];
  S.relics.push(relic);
  if (relic.id === 'heart') { S.maxHp += 12; healPlayer(S, 12); }
  S.message = 'Relic gained: ' + relic.name;
  return relic;
}
function gainGold(S, n) {
  const total = Math.round(n * (hasRelic(S, 'purse') ? 1.25 : 1));
  S.gold += total; S.stats.goldEarned += total;
  return total;
}

// ---------- combat ----------
function encounterFor(S, type) {
  const r = S.floor;
  if (type === 'boss') return ['boss'];
  if (type === 'elite') return [r < 5 ? 'knight' : 'golem'];
  const table = [
    ['husk'], ['mite', 'mite'], ['wisp'], ['husk', 'mite'], ['cult'],
    ['brute'], ['wisp', 'mite'], ['husk', 'wisp'], ['cult', 'mite'], ['brute', 'wisp'],
  ];
  return table[Math.min(table.length - 1, Math.floor(S.rng() * table.length) + Math.floor(r / 3))];
}

function startCombat(S, type) {
  const kinds = encounterFor(S, type);
  const enemies = kinds.map((kind, i) => {
    const base = ENEMIES[kind];
    const hp = Math.round(base.hp * (0.92 + S.rng() * 0.16)) + (type === 'battle' ? S.floor * 2 : 0);
    return {
      kind, name: base.name, shape: base.shape, hue: base.hue,
      hp, maxHp: hp, block: 0, strength: 0, vuln: 0, weak: 0,
      poison: hasRelic(S, 'vial') ? 3 : 0,
      moveIdx: Math.floor(S.rng() * base.moves.length), moves: base.moves,
      intent: null, hitFlash: 0, dead: false, slot: i,
    };
  });
  const drawPile = shuffle(S, S.deck.map(c => ({ ...c })));
  S.combat = {
    type, enemies, drawPile, hand: [], discard: [], exhaustPile: [],
    energy: 3, block: hasRelic(S, 'coil') ? 6 : 0,
    strength: hasRelic(S, 'fang') ? 1 : 0, turn: 1, selected: -1,
    over: false, floaters: [],
  };
  enemies.forEach(e => rollIntent(S, e));
  drawCards(S, 5 + (hasRelic(S, 'lens') ? 1 : 0));
  if (hasRelic(S, 'bell')) S.combat.energy += 1;
  S.screen = 'combat';
  S.message = type === 'boss' ? 'The Ashen Warden bars the tower top.' : '';
}

function shuffle(S, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(S.rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function drawCards(S, n) {
  const C = S.combat;
  for (let i = 0; i < n; i++) {
    if (!C.drawPile.length) {
      if (!C.discard.length) return;
      C.drawPile = shuffle(S, C.discard); C.discard = [];
    }
    if (C.hand.length < 10) C.hand.push(C.drawPile.pop());
  }
}
function rollIntent(S, e) {
  const [kind, val] = e.moves[e.moveIdx % e.moves.length];
  e.moveIdx++;
  e.intent = { kind, val: kind === 'atk' ? val + e.strength : val };
}
function intentText(e) {
  const i = e.intent;
  if (!i) return '';
  if (i.kind === 'atk') return '⚔ ' + i.val;
  if (i.kind === 'def') return '🛡 ' + i.val;
  if (i.kind === 'buff') return '▲ +' + i.val + ' Str';
  return '▼ Weak ' + i.val;
}

function damageEnemy(S, e, raw) {
  let dmg = raw + S.combat.strength;
  if (e.vuln > 0) dmg = Math.floor(dmg * 1.5);
  if (e.block > 0) { const a = Math.min(e.block, dmg); e.block -= a; dmg -= a; }
  e.hp -= dmg; e.hitFlash = 0.3;
  S.stats.damageDealt += Math.max(0, dmg);
  S.combat.floaters.push({ x: enemyX(S, e), y: 300, text: '-' + dmg, color: '#ffb37a', t: 0 });
  if (e.hp <= 0 && !e.dead) { e.dead = true; e.hp = 0; }
  return dmg;
}
function enemyX(S, e) {
  const n = S.combat.enemies.length;
  return 820 + (e.slot - (n - 1) / 2) * 230;
}

function playCard(S, handIdx, target) {
  const C = S.combat;
  const card = C.hand[handIdx];
  if (!card || C.over || card.cost > C.energy) return false;
  const targets = card.all ? C.enemies.filter(e => !e.dead) : [target].filter(Boolean);
  if (card.targeted && !targets.length) return false;
  C.energy -= card.cost;
  C.hand.splice(handIdx, 1);
  C.selected = -1;
  S.stats.cardsPlayed++;
  if (card.block) C.block += card.block;
  if (card.energy) C.energy += card.energy;
  if (card.strength) C.strength += card.strength;
  if (card.heal) healPlayer(S, card.heal);
  for (const e of targets) {
    if (card.vuln) e.vuln += card.vuln;
    if (card.weak) e.weak += card.weak;
    if (card.poison) e.poison += card.poison;
    if (card.dmg) for (let h = 0; h < (card.hits || 1); h++) if (!e.dead) damageEnemy(S, e, card.dmg);
  }
  if (card.draw) drawCards(S, card.draw);
  (card.exhaust || card.type === 'power' ? C.exhaustPile : C.discard).push(card);
  checkCombatEnd(S);
  return true;
}

function endTurn(S) {
  const C = S.combat;
  if (!C || C.over) return;
  C.discard.push(...C.hand); C.hand = []; C.selected = -1;
  for (const e of C.enemies) {
    if (e.dead) continue;
    if (e.poison > 0) {
      e.hp -= e.poison; e.hitFlash = 0.3;
      C.floaters.push({ x: enemyX(S, e), y: 270, text: '☠ -' + e.poison, color: '#9fe870', t: 0 });
      e.poison = Math.max(0, e.poison - 1);
      if (e.hp <= 0) { e.dead = true; e.hp = 0; continue; }
    }
    const i = e.intent;
    if (i.kind === 'atk') {
      let dmg = i.val;
      if (e.weak > 0) dmg = Math.floor(dmg * 0.75);
      hurtPlayer(S, dmg);
      C.floaters.push({ x: 300, y: 300, text: '-' + dmg, color: '#ff8a7a', t: 0 });
    } else if (i.kind === 'def') e.block += i.val;
    else if (i.kind === 'buff') e.strength += i.val;
    else if (i.kind === 'debuff') C.weakPlayer = (C.weakPlayer || 0) + i.val;
    if (e.vuln > 0) e.vuln--;
    if (e.weak > 0) e.weak--;
    rollIntent(S, e);
    if (S.hp <= 0) break;
  }
  S.stats.turns++;
  if (checkCombatEnd(S)) return;
  C.turn++;
  C.block = 0;
  C.energy = 3;
  drawCards(S, 5);
}

function checkCombatEnd(S) {
  const C = S.combat;
  if (!C || C.over) return true;
  if (S.hp <= 0) { C.over = true; S.screen = 'lose'; return true; }
  if (C.enemies.every(e => e.dead)) {
    C.over = true;
    S.stats.fights++;
    if (C.type === 'elite') S.stats.elites++;
    if (hasRelic(S, 'boots')) healPlayer(S, 3);
    if (C.type === 'boss') { S.screen = 'win'; return true; }
    const gold = gainGold(S, C.type === 'elite' ? 55 + Math.floor(S.rng() * 30) : 18 + Math.floor(S.rng() * 22));
    const choices = [];
    const seen = new Set();
    while (choices.length < 3) {
      const id = pickWeighted(S.rng);
      if (seen.has(id)) continue;
      seen.add(id);
      choices.push(makeCard(id, S.rng() < 0.12));
    }
    S.reward = { gold, choices, relic: C.type === 'elite' ? gainRelic(S) : null };
    S.screen = 'reward';
    return true;
  }
  return false;
}

// ---------- rooms ----------
function enterNode(S, node) {
  S.current = node.id;
  S.visited.add(node.id);
  S.floor = node.row + 1;
  S.message = '';
  if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') startCombat(S, node.type);
  else if (node.type === 'rest') S.screen = 'rest';
  else if (node.type === 'shop') {
    S.shop = {
      cards: [0, 1, 2].map(() => {
        const c = makeCard(pickWeighted(S.rng));
        return { card: c, price: c.rarity === 'rare' ? 150 : c.rarity === 'uncommon' ? 85 : 50, sold: false };
      }),
      relicPrice: 160, relicSold: false, removePrice: 75, removed: false,
    };
    S.screen = 'shop';
  } else if (node.type === 'event') {
    S.event = { ...EVENTS[Math.floor(S.rng() * EVENTS.length)], result: null };
    S.screen = 'event';
  }
}
function backToMap(S) { S.screen = 'map'; S.combat = null; S.reward = null; S.shop = null; S.event = null; }
