// Emberfall card pool, enemy bestiary and relics. Original names and art
// direction: a lantern-keeper climbs a burnt tower, fighting ash-creatures
// with a deck of spark-cards. Numbers are tuned so a run lasts 9 rooms.
'use strict';

const CARDS = {
  strike:    { name: 'Spark Strike', cost: 1, type: 'attack', rarity: 'starter', icon: 'sword',  dmg: 6,  text: 'Deal 6 damage.' },
  guard:     { name: 'Ashen Guard',  cost: 1, type: 'skill',  rarity: 'starter', icon: 'shield', block: 5, text: 'Gain 5 Block.' },
  ember:     { name: 'Kindle',       cost: 0, type: 'skill',  rarity: 'starter', icon: 'flame',  energy: 1, draw: 1, exhaust: true, text: 'Gain 1 Energy. Draw 1. Exhaust.' },
  cleave:    { name: 'Cinder Arc',   cost: 1, type: 'attack', rarity: 'common',  icon: 'sword',    dmg: 5, all: true, text: 'Deal 5 damage to ALL enemies.' },
  jab:       { name: 'Flint Jab',    cost: 0, type: 'attack', rarity: 'common',  icon: 'sword',  dmg: 4, text: 'Deal 4 damage.' },
  wall:      { name: 'Kiln Wall',    cost: 2, type: 'skill',  rarity: 'common',  icon: 'shield', block: 12, text: 'Gain 12 Block.' },
  sunder:    { name: 'Sunder',       cost: 2, type: 'attack', rarity: 'common',  icon: 'hammer', dmg: 14, text: 'Deal 14 damage.' },
  expose:    { name: 'Expose',       cost: 1, type: 'skill',  rarity: 'common',  icon: 'eye',    vuln: 2, text: 'Apply 2 Vulnerable.' },
  douse:     { name: 'Douse',        cost: 1, type: 'skill',  rarity: 'common',  icon: 'drop',   weak: 2, block: 4, text: 'Apply 2 Weak. Gain 4 Block.' },
  venom:     { name: 'Soot Venom',   cost: 1, type: 'skill',  rarity: 'common',  icon: 'vial',   poison: 5, text: 'Apply 5 Poison.' },
  stoke:     { name: 'Stoke',        cost: 1, type: 'power',  rarity: 'uncommon', icon: 'flame', strength: 2, text: 'Gain 2 Strength.' },
  flurry:    { name: 'Spark Flurry', cost: 1, type: 'attack', rarity: 'uncommon', icon: 'burst',   dmg: 3, hits: 3, text: 'Deal 3 damage 3 times.' },
  draw2:     { name: 'Deep Breath',  cost: 1, type: 'skill',  rarity: 'uncommon', icon: 'wind',  draw: 3, text: 'Draw 3 cards.' },
  mirror:    { name: 'Mirror Ward',  cost: 1, type: 'skill',  rarity: 'uncommon', icon: 'shield', block: 7, draw: 1, text: 'Gain 7 Block. Draw 1.' },
  leech:     { name: 'Ember Leech',  cost: 2, type: 'attack', rarity: 'uncommon', icon: 'fang',  dmg: 9, heal: 4, text: 'Deal 9 damage. Heal 4.' },
  barrage:   { name: 'Coal Barrage', cost: 2, type: 'attack', rarity: 'uncommon', icon: 'burst', dmg: 4, hits: 2, all: true, text: 'Deal 4 damage to ALL enemies twice.' },
  phoenix:   { name: 'Phoenix Heart', cost: 2, type: 'power', rarity: 'rare',    icon: 'heart', strength: 1, heal: 8, text: 'Gain 1 Strength. Heal 8.' },
  nova:      { name: 'Falling Star', cost: 3, type: 'attack', rarity: 'rare',    icon: 'star',  dmg: 26, text: 'Deal 26 damage.' },
  aegis:     { name: 'Aegis of Dawn', cost: 2, type: 'skill', rarity: 'rare',    icon: 'shield', block: 16, energy: 1, text: 'Gain 16 Block. Gain 1 Energy.' },
  plague:    { name: 'Ash Plague',   cost: 2, type: 'skill',  rarity: 'rare',    icon: 'vial',  poison: 6, all: true, text: 'Apply 6 Poison to ALL enemies.' },
  reckoning: { name: 'Reckoning',    cost: 1, type: 'attack', rarity: 'rare',    icon: 'hammer', dmg: 8, vuln: 2, text: 'Deal 8 damage. Apply 2 Vulnerable.' },
};

// Upgraded copies get +numbers and a "+" name; the text is rebuilt from stats.
function cardText(c) {
  const parts = [];
  if (c.dmg) parts.push(`Deal ${c.dmg} damage${c.hits > 1 ? ` ${c.hits} times` : ''}${c.all ? ' to ALL enemies' : ''}.`);
  if (c.block) parts.push(`Gain ${c.block} Block.`);
  if (c.energy) parts.push(`Gain ${c.energy} Energy.`);
  if (c.draw) parts.push(`Draw ${c.draw} card${c.draw > 1 ? 's' : ''}.`);
  if (c.strength) parts.push(`Gain ${c.strength} Strength.`);
  if (c.heal) parts.push(`Heal ${c.heal}.`);
  if (c.vuln) parts.push(`Apply ${c.vuln} Vulnerable${c.all ? ' to ALL' : ''}.`);
  if (c.weak) parts.push(`Apply ${c.weak} Weak.`);
  if (c.poison) parts.push(`Apply ${c.poison} Poison${c.all ? ' to ALL enemies' : ''}.`);
  if (c.exhaust) parts.push('Exhaust.');
  return parts.join(' ');
}

function makeCard(id, upgraded) {
  const base = CARDS[id];
  const c = { ...base, id, upgraded: !!upgraded, uid: Math.random().toString(36).slice(2, 9) };
  if (upgraded) {
    c.name = base.name + '+';
    if (c.dmg) c.dmg += c.hits > 1 ? 2 : 4;
    if (c.block) c.block += 4;
    if (c.poison) c.poison += 3;
    if (c.vuln) c.vuln += 1;
    if (c.weak) c.weak += 1;
    if (c.strength) c.strength += 1;
    if (c.heal) c.heal += 3;
    if (c.draw) c.draw += 1;
    if (c.cost >= 2 && !c.dmg) c.cost -= 1;
  }
  c.text = cardText(c);
  c.targeted = !!(c.dmg || c.vuln || c.weak || c.poison) && !c.all;
  return c;
}

const RARITY_COLOR = { starter: '#9a8a72', common: '#7fa6c9', uncommon: '#57c98a', rare: '#e8b64c' };
const TYPE_COLOR = { attack: '#b8452e', skill: '#2e6db8', power: '#7a4fb8' };

const ENEMIES = {
  husk:   { name: 'Ash Husk',      hp: 30, hue: '#8a7a68', shape: 'husk',   moves: [['atk', 7], ['atk', 9], ['def', 8]] },
  mite:   { name: 'Cinder Mite',   hp: 20, hue: '#c96a3a', shape: 'mite',   moves: [['atk', 5], ['atk', 5], ['buff', 2]] },
  wisp:   { name: 'Gloam Wisp',    hp: 24, hue: '#6a8ac9', shape: 'wisp',   moves: [['debuff', 1], ['atk', 8], ['atk', 6]] },
  brute:  { name: 'Kiln Brute',    hp: 46, hue: '#a84a3a', shape: 'brute',  moves: [['atk', 12], ['def', 10], ['atk', 15]] },
  cult:   { name: 'Soot Acolyte',  hp: 36, hue: '#7a5aa8', shape: 'cult',   moves: [['buff', 3], ['atk', 10], ['atk', 10]] },
  knight: { name: 'Ember Knight',  hp: 58, hue: '#d08a3a', shape: 'knight', moves: [['atk', 13], ['def', 12], ['atk', 9], ['buff', 2]] },
  golem:  { name: 'Slag Golem',    hp: 72, hue: '#6a6a72', shape: 'golem',  moves: [['def', 14], ['atk', 16], ['atk', 11]] },
  boss:   { name: 'The Ashen Warden', hp: 124, hue: '#e05a3a', shape: 'boss', moves: [['atk', 14], ['debuff', 2], ['atk', 10], ['def', 14], ['atk', 18]] },
};

const RELICS = [
  { id: 'bell',   name: 'Ashen Bell',    icon: 'bell',  text: '+1 Energy on turn 1 of each fight.' },
  { id: 'coil',   name: 'Copper Coil',   icon: 'coil',  text: 'Start each fight with 6 Block.' },
  { id: 'fang',   name: 'Wolf Fang',     icon: 'fang',  text: 'Start each fight with 1 Strength.' },
  { id: 'vial',   name: 'Soot Vial',     icon: 'vial',  text: 'Enemies start with 3 Poison.' },
  { id: 'heart',  name: 'Charred Heart', icon: 'heart', text: '+12 Max HP. Heal 12.' },
  { id: 'purse',  name: 'Ember Purse',   icon: 'coin',  text: 'Gain 25% more gold.' },
  { id: 'lens',   name: 'Cracked Lens',  icon: 'eye',   text: 'Draw 1 extra card on turn 1.' },
  { id: 'boots',  name: 'Soot Boots',    icon: 'wind',  text: 'Heal 3 after each fight.' },
];

const EVENTS = [
  {
    title: 'A Shrine of Cold Coals',
    body: 'The coals are grey, but something warm breathes beneath them. A carved hand waits, palm up.',
    choices: [
      { label: 'Offer 10 HP — take a relic', run: (S) => { hurtPlayer(S, 10, true); gainRelic(S); return 'The hand closes. A relic settles into your pack.'; } },
      { label: 'Warm your hands — heal 14', run: (S) => { healPlayer(S, 14); return 'Warmth seeps back into your bones.'; } },
      { label: 'Walk away', run: () => 'The breathing slows as you leave.' },
    ],
  },
  {
    title: 'The Peddler of Sparks',
    body: 'A hooded figure rattles a tin of bottled sparks. "One card, keeper. Fair trade, fair trade."',
    choices: [
      { label: 'Trade a Strike for a rare card', run: (S) => { const i = S.deck.findIndex(c => c.id === 'strike'); if (i >= 0) S.deck.splice(i, 1); S.deck.push(makeCard(pickWeighted(S.rng, 'rare'))); return 'The tin pops open. Something bright joins your deck.'; } },
      { label: 'Buy sparks — 40 gold, gain a relic', run: (S) => { if (S.gold < 40) return 'You cannot afford it. The peddler shrugs.'; S.gold -= 40; gainRelic(S); return 'Bottled light, still warm.'; } },
      { label: 'Decline', run: () => '"Another climb, then."' },
    ],
  },
  {
    title: 'A Fallen Lantern-Keeper',
    body: 'Her lantern is cracked, her deck scattered like leaves. One card still glows.',
    choices: [
      { label: 'Take the glowing card', run: (S) => { S.deck.push(makeCard(pickWeighted(S.rng, 'uncommon'), true)); return 'It fits your hand like it was waiting.'; } },
      { label: 'Bury her — heal 10, gain 30 gold', run: (S) => { healPlayer(S, 10); S.gold += 30; return 'You leave the lantern lit beside her.'; } },
    ],
  },
];

function pickWeighted(rng, forceRarity) {
  const pool = Object.keys(CARDS).filter(id => CARDS[id].rarity !== 'starter' && (!forceRarity || CARDS[id].rarity === forceRarity));
  if (forceRarity) return pool[Math.floor(rng() * pool.length)];
  const r = rng();
  const want = r < 0.55 ? 'common' : r < 0.88 ? 'uncommon' : 'rare';
  const sub = pool.filter(id => CARDS[id].rarity === want);
  return sub[Math.floor(rng() * sub.length)];
}
