'use strict';
// Ledger & Crown — pure game engine. No I/O; the server drives it.

const GOODS = {
  grain:  { name: 'Grain',  base: 4,  icon: '🌾' },
  wool:   { name: 'Wool',   base: 8,  icon: '🐑' },
  cloth:  { name: 'Cloth',  base: 22, icon: '🧵' },
  iron:   { name: 'Iron',   base: 12, icon: '⛏️' },
  tools:  { name: 'Tools',  base: 30, icon: '🔨' },
  wine:   { name: 'Wine',   base: 14, icon: '🍷' },
  salt:   { name: 'Salt',   base: 10, icon: '🧂' },
  spices: { name: 'Spices', base: 60, icon: '🌶️' },
};
const GOOD_IDS = Object.keys(GOODS);

// Price factors per city (>1 = that good is dear there). dist = months from home.
const HOME = 'augsburg';
const CITIES = {
  augsburg: { name: 'Augsburg', dist: 0, f: { spices: 1.3 } },
  venice:   { name: 'Venice',   dist: 2, f: { spices: 0.55, cloth: 1.35, tools: 1.2, grain: 1.15 } },
  antwerp:  { name: 'Antwerp',  dist: 3, f: { wool: 1.45, spices: 0.8, wine: 1.3, iron: 1.15 } },
  lubeck:   { name: 'Lübeck',   dist: 3, f: { salt: 0.65, grain: 0.8, wine: 1.55, tools: 1.35, cloth: 1.2 } },
  lyon:     { name: 'Lyon',     dist: 2, f: { wine: 0.7, cloth: 1.3, iron: 1.25, wool: 1.1 } },
};

const BUILDINGS = {
  farm:      { name: 'Farm',      cost: 500,  wage: 20, out: { grain: 14 } },
  sheepfold: { name: 'Sheepfold', cost: 700,  wage: 25, out: { wool: 9 } },
  vineyard:  { name: 'Vineyard',  cost: 1000, wage: 30, out: { wine: 6 }, harvest: true },
  saltworks: { name: 'Saltworks', cost: 1100, wage: 35, out: { salt: 8 } },
  mine:      { name: 'Iron Mine', cost: 1500, wage: 45, out: { iron: 8 } },
  weavery:   { name: 'Weavery',   cost: 1200, wage: 40, in: { wool: 8 }, out: { cloth: 7 } },
  smithy:    { name: 'Smithy',    cost: 1400, wage: 40, in: { iron: 6 }, out: { tools: 5 } },
};
const MAX_BUILDINGS = 12;
const MAX_LEVEL = 3;

const TITLES = [
  { name: 'Burgher',        cost: 0,     prestige: 0 },
  { name: 'Guild Master',   cost: 1500,  prestige: 40 },
  { name: 'Councilor',      cost: 4000,  prestige: 120 },
  { name: 'Patrician',      cost: 10000, prestige: 300 },
  { name: 'Baron',          cost: 25000, prestige: 600 },
  { name: 'Count Palatine', cost: 60000, prestige: 1000 },
];

const OFFICES = {
  customs: { name: 'Master of Customs', minTitle: 1, desc: '+60 fl a month and half of every caravan fee rival houses pay' },
  mint:    { name: 'Master of the Mint', minTitle: 1, desc: '+90 fl and +2 prestige a month' },
  watch:   { name: 'Captain of the Watch', minTitle: 1, desc: 'Your agents are caught half as often; arson against you rarely succeeds' },
};
const CHURCH_RANKS = [
  { name: 'Parishioner' },
  { name: 'Churchwarden', donated: 1500, fee: 300, prestige: 20, monthly: 1, title: 0 },
  { name: 'Lay Canon', donated: 6000, fee: 1500, prestige: 50, monthly: 2, title: 2 },
  { name: 'Patron of the Diocese', donated: 20000, fee: 5000, prestige: 120, monthly: 4, title: 3 },
];
const AMBITIONS = {
  worth:    { text: 'Reach a net worth of 15,000 florins', check: (g, p) => netWorth(g, p) >= 15000 },
  weaver:   { text: 'Own three weaveries', check: (g, p) => p.buildings.filter(b => b.type === 'weavery').length >= 3 },
  mayor:    { text: 'Be elected Mayor of Augsburg', check: (g, p) => g.mayorId === p.id },
  children: { text: 'Raise four children', check: (g, p) => p.character.children.length >= 4 },
  trader:   { text: 'Trade in all four foreign cities', check: (g, p) => Object.keys(p.stats.visited).length >= 4 },
  pious:    { text: 'Become a Lay Canon of the Church', check: (g, p) => p.churchRank >= 2 },
  office:   { text: 'Hold one of the city offices', check: (g, p) => Object.values(g.offices).some(o => o && o.holder === p.id) },
  duelist:  { text: 'Win two duels', check: (g, p) => p.stats.duelsWon >= 2 },
  magnate:  { text: 'Own ten estates', check: (g, p) => p.buildings.length >= 10 },
  chapel:   { text: 'Endow a family chapel', check: (g, p) => p.chapel },
  master:   { text: 'Expand an estate to the highest level', check: (g, p) => p.buildings.some(b => b.level >= MAX_LEVEL) },
  patrician:{ text: 'Rise to the rank of Patrician', check: (g, p) => p.title >= 3 },
};
const SUITORS = [
  { kind: 'humble',   desc: 'of a baker\'s family', cost: 100,  dowry: 150, prestige: 2,  minTitle: 0 },
  { kind: 'merchant', desc: 'of a respected merchant house', cost: 300, dowry: 500, prestige: 10, minTitle: 0 },
  { kind: 'noble',    desc: 'of an old noble family', cost: 1500, dowry: 0, prestige: 45, minTitle: 2 },
];
const WEAPONS = { sword: { name: 'swords', death: 0.06 }, pistol: { name: 'pistols', death: 0.15 } };
const STANCES = ['aggressive', 'balanced', 'defensive'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const FIRST_NAMES = ['Jakob', 'Ulrich', 'Anna', 'Barbara', 'Georg', 'Sibylla', 'Anton',
  'Regina', 'Hans', 'Veronika', 'Markus', 'Ursula', 'Raymund', 'Felicitas', 'Konrad', 'Magdalena'];

const TARGET_STOCK = 300;

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function round(n) { return Math.round(n); }

function makeMarket(cityId, rng) {
  const m = {};
  for (const g of GOOD_IDS) {
    // Dear goods have a smaller natural supply in that city.
    const f = CITIES[cityId].f[g] || 1;
    const target = round(TARGET_STOCK / f);
    m[g] = { target, stock: round(target * (0.8 + rng() * 0.4)), history: [] };
  }
  return m;
}

function midPrice(cityId, good, stock) {
  const e = { stock };
  const base = GOODS[good].base * (CITIES[cityId].f[good] || 1);
  const t = TARGET_STOCK / (CITIES[cityId].f[good] || 1);
  e.price = base * clamp(Math.pow(t / Math.max(1, stock), 0.7), 0.3, 4);
  return e.price;
}
function buyPrice(cityId, good, stock) { return midPrice(cityId, good, stock) * 1.05; }
function sellPrice(cityId, good, stock) { return midPrice(cityId, good, stock) * 0.95; }

// Cost of buying qty units (stock falls one unit at a time).
function quoteBuy(game, cityId, good, qty) {
  let s = game.markets[cityId][good].stock, total = 0;
  qty = Math.min(qty, s - 1);
  for (let i = 0; i < qty; i++) { total += buyPrice(cityId, good, s); s--; }
  return { qty: Math.max(0, qty), total: Math.ceil(total) };
}
function quoteSell(game, cityId, good, qty) {
  let s = game.markets[cityId][good].stock, total = 0;
  for (let i = 0; i < qty; i++) { total += sellPrice(cityId, good, s); s++; }
  return { qty, total: Math.floor(total) };
}

function newCharacter(rng, age, female) {
  const male = ['Jakob', 'Ulrich', 'Georg', 'Anton', 'Hans', 'Markus', 'Raymund', 'Konrad'];
  const fem = ['Anna', 'Barbara', 'Sibylla', 'Regina', 'Veronika', 'Ursula', 'Felicitas', 'Magdalena'];
  const pool = female === undefined ? FIRST_NAMES : female ? fem : male;
  return {
    name: pool[Math.floor(rng() * pool.length)],
    age: age ?? 22, married: false, spouseAge: 0, children: [],
  };
}

function workerCap(b) { return 4 * b.level; }
function createPlayer(id, name, isBot, startGold, rng, portrait = 0) {
  const warehouse = {};
  for (const g of GOOD_IDS) warehouse[g] = 0;
  return {
    id, name, isBot: !!isBot, gold: startGold, prestige: 0, title: 0,
    warehouse, capacity: 300, warehouseLevel: 1,
    buildings: [], caravans: [], debt: 0, emperorLoan: null,
    character: newCharacter(rng, 22, portrait % 2 === 1), dynasty: 1,
    chapel: false, watchmen: false, mayor: false,
    eliminated: false, eliminatedReason: null,
    ready: false, trial: null, lastDrinksTurn: -1, lastDonationTurn: -1, lastFestivalTurn: -99, lastIntrigueTurn: -1,
    worthHistory: [], nextId: 1,
    portrait, wageLevel: 1, sin: 0, totalDonated: 0, churchRank: 0, electionBribes: 0,
    spy: null, brigands: 0, letters: [], duel: null, ambitions: [], lineage: [],
    stats: { produced: {}, sold: 0, bought: 0, caravans: 0, visited: {}, crimes: 0, duelsWon: 0, duelsLost: 0, maxWorth: 0, lettersAnswered: 0 },
  };
}

function createGame(opts = {}, rng = Math.random) {
  const startYear = 1500;
  const game = {
    id: opts.id || 'g', turn: 0, startYear, years: opts.years || 20,
    month: 0, year: startYear, players: [], markets: {}, log: [],
    taxRate: 0.05, mayorId: null, events: [], status: 'playing', winnerId: null,
    difficulty: opts.difficulty || 'normal', ambitionsOn: opts.ambitions !== false,
    offices: { customs: null, mint: null, watch: null },
    rng,
  };
  for (const c of Object.keys(CITIES)) game.markets[c] = makeMarket(c, rng);
  for (const p of opts.players || []) {
    const gold = Math.round((opts.startGold || 2000) * (p.isBot && game.difficulty === 'hard' ? 1.25 : p.isBot && game.difficulty === 'easy' ? 0.8 : 1));
    game.players.push(createPlayer(p.id, p.name, p.isBot, gold, rng, p.portrait || 0));
  }
  if (game.ambitionsOn) for (const pl of game.players) {
    const pool = Object.keys(AMBITIONS);
    for (let i = 0; i < 3; i++) pl.ambitions.push({ id: pool.splice(Math.floor(rng() * pool.length), 1)[0], done: false });
  }
  recordHistory(game);
  chronicle(game, `The year of our Lord ${startYear}. ${game.players.length} merchant houses open their ledgers in Augsburg.`);
  return game;
}

function chronicle(game, text, to = null) {
  game.log.push({ turn: game.turn, date: dateStr(game), text, to });
  if (game.log.length > 400) game.log.splice(0, game.log.length - 400);
}
function dateStr(game) { return `${MONTHS[game.month]} ${game.year}`; }
function getPlayer(game, id) { return game.players.find(p => p.id === id); }
function hasEvent(game, kind) { return game.events.some(e => e.kind === kind); }

function inventoryCount(p) { return GOOD_IDS.reduce((s, g) => s + p.warehouse[g], 0); }

function buildingValue(b) { return BUILDINGS[b.type].cost * 0.6 * b.level; }
function netWorth(game, p) {
  let w = p.gold - p.debt;
  for (const g of GOOD_IDS) w += p.warehouse[g] * sellPrice(HOME, g, game.markets[HOME][g].stock);
  for (const b of p.buildings) w += buildingValue(b);
  if (p.emperorLoan) w += p.emperorLoan.amount;
  w += (p.warehouseLevel - 1) * 400;
  if (p.chapel) w += 3000;
  return round(w);
}
function score(game, p) {
  if (p.eliminated) return 0;
  return netWorth(game, p) + p.prestige * 15 + p.title * 2000;
}
function creditLimit(game, p) { return Math.max(1000, round(netWorth(game, p) * 0.5)); }

function recordHistory(game) {
  for (const c of Object.keys(CITIES)) for (const g of GOOD_IDS) {
    const e = game.markets[c][g];
    e.history.push(Math.round(midPrice(c, g, e.stock) * 10) / 10);
    if (e.history.length > 36) e.history.shift();
  }
  for (const p of game.players) {
    p.worthHistory.push(netWorth(game, p));
    if (p.worthHistory.length > 120) p.worthHistory.shift();
  }
}

// ---------------- Actions ----------------
class ActionError extends Error {}
function need(cond, msg) { if (!cond) throw new ActionError(msg); }
function int(n) { const v = Math.floor(Number(n)); return Number.isFinite(v) ? v : 0; }

const ACTIONS = {
  buy(game, p, { good, qty }) {
    need(GOODS[good], 'Unknown good.');
    qty = int(qty); need(qty > 0, 'Quantity must be positive.');
    need(inventoryCount(p) + qty <= p.capacity, 'Your warehouse is too small.');
    const q = quoteBuy(game, HOME, good, qty);
    need(q.qty > 0, 'The market has none to sell.');
    need(p.gold >= q.total, `You need ${q.total} florins.`);
    p.gold -= q.total; p.warehouse[good] += q.qty; game.markets[HOME][good].stock -= q.qty; p.stats.bought += q.total;
    return `Bought ${q.qty} ${GOODS[good].name} for ${q.total} fl.`;
  },
  sell(game, p, { good, qty }) {
    need(GOODS[good], 'Unknown good.');
    qty = Math.min(int(qty), p.warehouse[good]); need(qty > 0, 'Nothing to sell.');
    const q = quoteSell(game, HOME, good, qty);
    p.gold += q.total; p.warehouse[good] -= qty; game.markets[HOME][good].stock += qty; p.stats.sold += q.total;
    return `Sold ${qty} ${GOODS[good].name} for ${q.total} fl.`;
  },
  build(game, p, { type }) {
    const def = BUILDINGS[type]; need(def, 'Unknown building.');
    need(p.buildings.length < MAX_BUILDINGS, 'No land left to build on.');
    need(p.gold >= def.cost, `You need ${def.cost} florins.`);
    p.gold -= def.cost;
    p.buildings.push({ id: p.nextId++, type, level: 1, damaged: 0, workers: 4 });
    return `Built a ${def.name}.`;
  },
  upgrade(game, p, { buildingId }) {
    const b = p.buildings.find(x => x.id === int(buildingId)); need(b, 'No such building.');
    need(b.level < MAX_LEVEL, 'Already at the highest level.');
    const cost = upgradeCost(b);
    need(p.gold >= cost, `You need ${cost} florins.`);
    const full = (b.workers ?? workerCap(b)) >= workerCap(b);
    p.gold -= cost; b.level++; if (full) b.workers = workerCap(b);
    return `Expanded ${BUILDINGS[b.type].name} to level ${b.level}.`;
  },
  demolish(game, p, { buildingId }) {
    const i = p.buildings.findIndex(x => x.id === int(buildingId)); need(i >= 0, 'No such building.');
    const b = p.buildings[i]; const refund = round(buildingValue(b) * 0.5);
    p.buildings.splice(i, 1); p.gold += refund;
    return `Sold the ${BUILDINGS[b.type].name} for ${refund} fl.`;
  },
  expandWarehouse(game, p) {
    const cost = 600 * p.warehouseLevel; need(p.gold >= cost, `You need ${cost} florins.`);
    p.gold -= cost; p.warehouseLevel++; p.capacity += 300;
    return `Warehouse expanded to ${p.capacity} units.`;
  },
  sendCaravan(game, p, { dest, cargo = {}, buy = {}, guards = 0 }) {
    need(CITIES[dest] && dest !== HOME, 'Choose a foreign city.');
    need(p.caravans.length < 3, 'All three of your caravans are on the road.');
    guards = clamp(int(guards), 0, 5);
    const cost = 100 + guards * 40; need(p.gold >= cost, `You need ${cost} florins.`);
    const load = {}; let total = 0;
    for (const g of GOOD_IDS) {
      const q = Math.min(int(cargo[g]), p.warehouse[g]);
      if (q > 0) { load[g] = q; total += q; }
    }
    const order = {};
    for (const g of GOOD_IDS) { const q = int(buy[g]); if (q > 0) order[g] = q; }
    need(total > 0 || Object.keys(order).length, 'A caravan needs cargo or a purchase order.');
    need(total <= 200, 'A caravan carries at most 200 units.');
    p.gold -= cost; p.stats.caravans++;
    const cust = game.offices.customs && getPlayer(game, game.offices.customs.holder);
    if (cust && cust !== p && !cust.eliminated) cust.gold += round(cost / 2);
    for (const g in load) p.warehouse[g] -= load[g];
    p.caravans.push({ id: p.nextId++, dest, cargo: load, order, guards, phase: 'out', turnsLeft: CITIES[dest].dist });
    return `A caravan with ${total} units sets out for ${CITIES[dest].name}.`;
  },
  donate(game, p, { amount }) {
    amount = int(amount); need(amount >= 50, 'The Church expects at least 50 florins.');
    need(p.lastDonationTurn !== game.turn, 'You already gave alms this month.');
    need(p.gold >= amount, 'Not enough gold.');
    const gain = round(10 * Math.sqrt(amount / 100));
    p.gold -= amount; p.prestige += gain; p.lastDonationTurn = game.turn; p.totalDonated += amount;
    return `You donated ${amount} fl. to the Church (+${gain} prestige).`;
  },
  festival(game, p) {
    need(game.turn - p.lastFestivalTurn >= 6, 'The town is still recovering from your last festival.');
    need(p.gold >= 400, 'A festival costs 400 florins.');
    need(p.warehouse.grain >= 30 && p.warehouse.wine >= 15, 'You need 30 Grain and 15 Wine in your warehouse.');
    p.gold -= 400; p.warehouse.grain -= 30; p.warehouse.wine -= 15;
    const gain = 25 + p.title * 5; p.prestige += gain; p.lastFestivalTurn = game.turn;
    chronicle(game, `${p.name} hosts a lavish festival for the people of Augsburg.`);
    return `The festival was a triumph (+${gain} prestige).`;
  },
  buildChapel(game, p) {
    need(!p.chapel, 'You already endowed a chapel.');
    need(p.gold >= 6000, 'A chapel costs 6000 florins.');
    p.gold -= 6000; p.chapel = true; p.prestige += 120;
    chronicle(game, `${p.name} endows a family chapel in St. Ulrich's.`);
    return 'Your chapel is consecrated (+120 prestige, +3 each month).';
  },
  buyTitle(game, p) {
    const next = TITLES[p.title + 1]; need(next, 'There is no higher title.');
    need(p.prestige >= next.prestige, `You need ${next.prestige} prestige.`);
    need(p.gold >= next.cost, `You need ${next.cost} florins.`);
    p.gold -= next.cost; p.title++;
    chronicle(game, `${p.name} is raised to the rank of ${next.name}!`);
    return `You are now ${next.name}.`;
  },
  lendEmperor(game, p, { amount }) {
    amount = int(amount); need(!p.emperorLoan, 'The Emperor still owes you.');
    need(amount >= 1000, 'The Emperor does not stoop to borrow less than 1000 florins.');
    need(p.gold >= amount, 'Not enough gold.');
    const gain = round(amount / 100);
    p.gold -= amount; p.prestige += gain;
    p.emperorLoan = { amount, due: game.turn + 12 };
    chronicle(game, `${p.name} lends ${amount} florins to the Imperial treasury.`);
    return `The Emperor accepts your loan (+${gain} prestige). Repayment due in 12 months.`;
  },
  borrow(game, p, { amount }) {
    amount = int(amount); need(amount > 0, 'Amount must be positive.');
    need(p.debt + amount <= creditLimit(game, p), `The bank will lend you at most ${creditLimit(game, p) - p.debt} more.`);
    p.debt += amount; p.gold += amount;
    return `Borrowed ${amount} fl. at 1.5% a month.`;
  },
  repay(game, p, { amount }) {
    amount = Math.min(int(amount), p.debt, p.gold); need(amount > 0, 'Nothing to repay.');
    p.debt -= amount; p.gold -= amount;
    return `Repaid ${amount} fl.`;
  },
  marry(game, p, { suitor } = {}) {
    const c = p.character; need(!c.married, 'You are already married.');
    const list = suitorsFor(game, p);
    const s = list[suitor === undefined ? 1 : int(suitor)]; need(s, 'No such suitor.');
    need(p.title >= s.minTitle, `A match ${s.desc} needs the rank of ${TITLES[s.minTitle].name}.`);
    need(p.gold >= s.cost, `The wedding costs ${s.cost} florins.`);
    p.gold += s.dowry - s.cost; c.married = true; c.spouseAge = s.age; c.spouseName = s.name;
    p.prestige += s.prestige;
    chronicle(game, `Wedding bells! ${c.name} of house ${p.name} marries ${s.name} ${s.desc}.`);
    return `You married ${s.name} (+${s.prestige} prestige${s.dowry ? `, dowry ${s.dowry} fl` : ''}).`;
  },
  toggleWatchmen(game, p) {
    p.watchmen = !p.watchmen;
    return p.watchmen ? 'Watchmen now guard your estates (30 fl./month).' : 'You dismissed your watchmen.';
  },
  sabotage(game, p, { targetId, buildingId }) {
    const t = getPlayer(game, targetId); need(t && t !== p && !t.eliminated, 'Invalid rival.');
    need(p.lastIntrigueTurn !== game.turn, 'One intrigue per month is all you can arrange.');
    const b = t.buildings.find(x => x.id === int(buildingId)); need(b, 'No such building.');
    need(p.gold >= 400, 'Hiring arsonists costs 400 florins.');
    p.gold -= 400; p.lastIntrigueTurn = game.turn;
    const rng = game.rng;
    const success = rng() < (t.watchmen ? 0.25 : 0.55) * (holds(game, t, 'watch') ? 0.4 : 1);
    const caught = rng() < 0.3 * catchMult(game, p);
    crime(game, p, t, 'arson', 3);
    let msg;
    if (success) {
      b.damaged = 3;
      chronicle(game, `Fire! ${t.name}'s ${BUILDINGS[b.type].name} burns in the night.`);
      msg = 'Your agents succeeded.';
    } else msg = 'Your agents failed.';
    if (caught) {
      accuse(game, p, t, 'arson', 600, 40);
      msg += ' But they were caught! You are summoned to court.';
    }
    return msg;
  },
  slander(game, p, { targetId }) {
    const t = getPlayer(game, targetId); need(t && t !== p && !t.eliminated, 'Invalid rival.');
    need(p.lastIntrigueTurn !== game.turn, 'One intrigue per month is all you can arrange.');
    need(p.gold >= 250, 'Slander costs 250 florins in bribes.');
    p.gold -= 250; p.lastIntrigueTurn = game.turn;
    crime(game, p, t, 'slander', 1);
    let msg;
    if (game.rng() < 0.6) {
      t.prestige = Math.max(0, t.prestige - 25);
      chronicle(game, `Ugly rumours about ${t.name} spread through the taverns.`);
      msg = 'The rumours took hold.';
    } else msg = 'Nobody believed the rumours.';
    if (game.rng() < 0.25 * catchMult(game, p)) {
      accuse(game, p, t, 'slander', 300, 30);
      msg += ' You were exposed! You are summoned to court.';
    }
    return msg;
  },
  ambush(game, p, { targetId }) {
    const t = getPlayer(game, targetId); need(t && t !== p && !t.eliminated, 'Invalid rival.');
    need(p.lastIntrigueTurn !== game.turn, 'One intrigue per month is all you can arrange.');
    need(p.brigands >= 2, 'You need a band of at least 2 brigands. Recruit them in the Back Alley.');
    const cv = t.caravans.find(c => Object.keys(c.cargo).length); need(cv, `${t.name} has no laden caravan on the road.`);
    p.lastIntrigueTurn = game.turn;
    crime(game, p, t, 'highway robbery', 3);
    let msg;
    const chance = clamp(0.25 + p.brigands * 0.06 - cv.guards * 0.08, 0.1, 0.85);
    if (game.rng() < chance) {
      let loot = 0;
      for (const g in cv.cargo) loot += cv.cargo[g] * GOODS[g].base;
      loot = round(loot * 0.5); p.gold += loot; cv.cargo = {};
      chronicle(game, `Highwaymen fall upon a caravan of ${t.name} on the road to ${CITIES[cv.dest].name}!`);
      chronicle(game, `Your caravan bound for ${CITIES[cv.dest].name} was ambushed and stripped of its cargo.`, t.id);
      msg = `The ambush succeeded. Your share of the loot is ${loot} fl.`;
    } else {
      msg = `${t.name}'s guards drove your band off.`;
      if (game.rng() < 0.3) { p.brigands--; msg += ' One brigand was killed.'; }
    }
    if (game.rng() < 0.3 * catchMult(game, p)) {
      accuse(game, p, t, 'highway robbery', 900, 60);
      msg += ' One of them talked! You are summoned to court.';
    }
    return msg;
  },
  raid(game, p, { targetId }) {
    const t = getPlayer(game, targetId); need(t && t !== p && !t.eliminated, 'Invalid rival.');
    need(p.lastIntrigueTurn !== game.turn, 'One intrigue per month is all you can arrange.');
    need(p.brigands >= 3, 'Raiding a warehouse takes a band of at least 3 brigands.');
    p.lastIntrigueTurn = game.turn;
    crime(game, p, t, 'burglary', 3);
    let msg;
    const chance = clamp(0.3 + p.brigands * 0.05 - (t.watchmen ? 0.25 : 0) - (holds(game, t, 'watch') ? 0.2 : 0), 0.05, 0.8);
    if (game.rng() < chance) {
      let cap = p.brigands * 8; const took = {};
      for (const g of [...GOOD_IDS].sort((a, b) => GOODS[b].base - GOODS[a].base)) {
        const q = Math.min(cap, t.warehouse[g]); if (q <= 0) continue;
        t.warehouse[g] -= q; cap -= q; took[g] = q;
        const room = Math.max(0, p.capacity - inventoryCount(p)); p.warehouse[g] += Math.min(q, room);
        if (cap <= 0) break;
      }
      const list = Object.entries(took).map(([g, q]) => `${q} ${GOODS[g].name}`).join(', ');
      chronicle(game, `Thieves break into the warehouse of ${t.name}!`);
      chronicle(game, `Thieves stole ${list || 'nothing of value'} from your warehouse.`, t.id);
      msg = list ? `Your band carried off ${list}.` : 'The warehouse was empty.';
    } else msg = `${t.name}'s warehouse was too well guarded.`;
    if (game.rng() < 0.25 * catchMult(game, p)) { accuse(game, p, t, 'burglary', 700, 50); msg += ' A thief was caught and named you! You are summoned to court.'; }
    return msg;
  },
  hireBrigands(game, p, { count }) {
    count = clamp(int(count), 1, 10 - p.brigands); need(count > 0, 'Your band is already 10 strong.');
    const cost = count * 60; need(p.gold >= cost, `Recruiting costs ${cost} florins.`);
    p.gold -= cost; p.brigands += count; p.sin += 1;
    return `${count} cutthroat(s) join your band. Upkeep is 25 fl each a month.`;
  },
  dismissBrigands(game, p) { need(p.brigands > 0, 'You have no band.'); p.brigands = 0; return 'You paid off your band and sent them away.'; },
  hireSpy(game, p, { targetId }) {
    const t = getPlayer(game, targetId); need(t && t !== p && !t.eliminated, 'Invalid rival.');
    need(!p.spy, 'You already employ a spy.');
    need(p.gold >= 300, 'A good spy costs 300 florins.');
    p.gold -= 300; p.sin += 1;
    p.spy = { targetId: t.id, monthsLeft: 6, evidence: [] };
    return `A clerk in ${t.name}'s counting house now reports to you, for 6 months.`;
  },
  recallSpy(game, p) { need(p.spy, 'You have no spy.'); p.spy = null; return 'Your spy slips away.'; },
  pressCharges(game, p, { index }) {
    need(p.spy, 'Only a spy in place can testify.');
    const ev = p.spy.evidence[int(index)]; need(ev && !ev.used, 'No such evidence.');
    const t = getPlayer(game, p.spy.targetId); need(t && !t.eliminated, 'The accused is gone.');
    const victim = getPlayer(game, ev.victimId) || p;
    need(p.gold >= 100, 'Filing charges costs 100 florins.');
    p.gold -= 100; ev.used = true;
    const fines = { arson: [600, 40], slander: [300, 30], 'highway robbery': [900, 60], burglary: [700, 50], bribery: [500, 40], espionage: [300, 20] };
    const [fine, pr] = fines[ev.crime] || [400, 30];
    accuse(game, t, victim, ev.crime, fine, pr);
    p.spy = null; // the spy's cover is blown by testifying
    return `Your spy testifies. ${t.name} must answer charges of ${ev.crime}.`;
  },
  setWorkers(game, p, { buildingId, workers }) {
    const b = p.buildings.find(x => x.id === int(buildingId)); need(b, 'No such building.');
    b.workers = clamp(int(workers), 0, workerCap(b));
    return `${BUILDINGS[b.type].name}: ${b.workers} of ${workerCap(b)} workers.`;
  },
  setWageLevel(game, p, { level }) {
    level = Number(level); need([0.8, 1, 1.25].includes(level), 'Choose low, fair or generous wages.');
    p.wageLevel = level;
    return { 0.8: 'Wages cut. Your workers grumble.', 1: 'You pay fair wages.', 1.25: 'Generous wages! Your workers toil with a will.' }[level];
  },
  answerLetter(game, p, { letterId, option }) {
    const i = p.letters.findIndex(l => l.id === int(letterId)); need(i >= 0, 'That letter is gone.');
    const L = p.letters[i]; const o = L.options[int(option)]; need(o, 'No such choice.');
    const r = LETTERS[L.kind].apply(game, p, int(option), L);
    p.letters.splice(i, 1); p.stats.lettersAnswered++;
    return r;
  },
  bidOffice(game, p, { office, amount }) {
    need(OFFICES[office], 'No such office.'); need(game.month === 11, 'Offices are auctioned in December.');
    need(p.title >= OFFICES[office].minTitle, `Bidders must be at least ${TITLES[OFFICES[office].minTitle].name}.`);
    amount = int(amount); need(amount >= 200, 'The minimum bid is 200 florins.');
    need(amount <= p.gold + creditLimit(game, p) - p.debt, 'You could never pay that.');
    p.bids = p.bids || {}; p.bids[office] = amount;
    return `Your sealed bid of ${amount} fl for ${OFFICES[office].name} is lodged.`;
  },
  bribeCouncil(game, p, { amount }) {
    amount = int(amount); need(amount >= 100, 'Councilors are not bought for less than 100 florins.');
    need(p.title >= 2, 'Only Councilors and above stand for Mayor.');
    need(p.gold >= amount, 'Not enough gold.');
    p.gold -= amount; p.electionBribes += amount; p.sin += 1;
    let msg = `Purses change hands. Your support at January's election grows by ${round(amount / 5)} votes' worth.`;
    if (game.rng() < 0.2 * catchMult(game, p)) {
      const rival = game.players.find(x => x !== p && !x.eliminated && x.title >= 2) || p;
      accuse(game, p, rival, 'bribery', 500, 40); msg += ' But a councilor talked! You are summoned to court.';
    }
    return msg;
  },
  confess(game, p) {
    need(p.sin > 0, 'Your conscience is clear.');
    const cost = 30 * p.sin; need(p.gold >= cost, `The penance costs ${cost} florins.`);
    p.gold -= cost; p.sin = 0; p.prestige += 2;
    return 'You confess your sins and do penance. Your soul is clean (+2 prestige).';
  },
  churchRank(game, p) {
    const next = CHURCH_RANKS[p.churchRank + 1]; need(next, 'You hold the highest lay rank.');
    need(p.totalDonated >= next.donated, `The chapter expects ${next.donated} fl in lifetime alms (you have given ${p.totalDonated}).`);
    need(p.title >= next.title, `This rank requires the title of ${TITLES[next.title].name}.`);
    need(p.sin < 5, 'The bishop has heard of your sins. Confess first.');
    need(p.gold >= next.fee, `The fee is ${next.fee} florins.`);
    p.gold -= next.fee; p.churchRank++; p.prestige += next.prestige;
    chronicle(game, `${p.name} is installed as ${next.name}.`);
    return `You are now ${next.name} (+${next.prestige} prestige, +${next.monthly}/month).`;
  },
  arrangeMatch(game, p, { child }) {
    const k = p.character.children[int(child)]; need(k, 'No such child.');
    need(k.age >= 16, `${k.name} is too young to marry.`); need(!k.married, `${k.name} is already married.`);
    const cost = 400 + p.title * 400; need(p.gold >= cost, `The dowry and feast cost ${cost} florins.`);
    p.gold -= cost; k.married = true; const gain = 15 + p.title * 10; p.prestige += gain;
    chronicle(game, `${k.name} of house ${p.name} is wed in a splendid church ceremony.`);
    return `${k.name} is married into a good family (+${gain} prestige).`;
  },
  challenge(game, p, { targetId, weapon, stance }) {
    const t = getPlayer(game, targetId); need(t && t !== p && !t.eliminated, 'Invalid rival.');
    need(WEAPONS[weapon], 'Choose swords or pistols.'); need(STANCES.includes(stance), 'Choose a stance.');
    need(!t.duel, `${t.name} already has a challenge to answer.`);
    need(p.lastDuelTurn !== game.turn, 'One challenge a month.');
    need(!game.players.some(x => x.duel && x.duel.from === p.id), 'You already have a challenge pending.');
    p.lastDuelTurn = game.turn; p.sin += 1;
    t.duel = { from: p.id, weapon, stance, turn: game.turn };
    chronicle(game, `${p.character.name} of house ${p.name} challenges ${t.character.name} of house ${t.name} to a duel with ${WEAPONS[weapon].name}!`);
    return 'Your glove strikes their cheek. They must answer by the end of the month.';
  },
  answerDuel(game, p, { accept, stance }) {
    const d = p.duel; need(d, 'No one has challenged you.');
    const ch = getPlayer(game, d.from); p.duel = null;
    if (!ch || ch.eliminated) return 'Your challenger is gone.';
    if (!accept) return refuseDuel(game, p, ch);
    need(STANCES.includes(stance), 'Choose a stance.');
    return fightDuel(game, ch, d.stance, p, stance, d.weapon);
  },
  drinks(game, p) {
    need(p.lastDrinksTurn !== game.turn, 'The tavern has had enough of your generosity this month.');
    need(p.gold >= 80, 'A round for the house costs 80 florins.');
    p.gold -= 80; p.prestige += 4; p.lastDrinksTurn = game.turn;
    return 'You stand the whole tavern a round (+4 prestige).';
  },
  rumours(game, p, { targetId }) {
    const t = getPlayer(game, targetId); need(t && t !== p, 'Invalid rival.');
    need(p.gold >= 40, 'Loosening tongues costs 40 florins.');
    p.gold -= 40;
    const r = game.rng;
    const fuzz = v => round(v * (0.8 + r() * 0.4) / 50) * 50;
    const top = GOOD_IDS.filter(g => t.warehouse[g] > 0).sort((a, b) => t.warehouse[b] - t.warehouse[a])[0];
    const bits = [
      `${t.name} is said to hold about ${fuzz(t.gold)} florins in cash`,
      t.debt ? `and owes the bank about ${fuzz(t.debt)}` : 'and owes the bank nothing',
      top ? `Their warehouse is full of ${GOODS[top].name.toLowerCase()} (about ${fuzz(t.warehouse[top] * 10) / 10} units).` : 'Their warehouse is nearly empty.',
      t.caravans.length ? `They have ${t.caravans.length} caravan(s) on the road, one bound for ${CITIES[t.caravans[0].dest].name}.` : 'None of their caravans are on the road.',
      t.watchmen ? 'Watchmen guard their estates.' : 'Their estates are unguarded.',
    ];
    const msg = `A tipsy clerk whispers: ${bits[0]} ${bits[1]}. ${bits.slice(2).join(' ')}`;
    chronicle(game, msg, p.id);
    return msg;
  },
  // ---- Court ----
  trialBribe(game, p) {
    const tr = p.trial; need(tr, 'You face no charges.');
    const bribe = round(tr.fine * 0.6); need(p.gold >= bribe, `The judge expects ${bribe} florins.`);
    p.gold -= bribe; p.trial = null;
    if (game.rng() < 0.6) { chronicle(game, `${p.name} is acquitted of ${tr.crime}. Some whisper about the judge's new coat.`); return 'The judge finds you innocent.'; }
    convict(game, p, { ...tr, fine: tr.fine * 2, prestige: tr.prestige + 20 }, ' The bribe was discovered!');
    return 'The judge reported your bribe! Your fine is doubled.';
  },
  trialPlead(game, p) {
    const tr = p.trial; need(tr, 'You face no charges.'); p.trial = null;
    const chance = 0.3 + Math.min(0.3, p.prestige / 2000);
    if (game.rng() < chance) { chronicle(game, `${p.name} pleads eloquently and is acquitted of ${tr.crime}.`); return 'Acquitted!'; }
    convict(game, p, { ...tr, prestige: tr.prestige + 10 });
    return 'The court was not convinced.';
  },
  trialAccept(game, p) {
    const tr = p.trial; need(tr, 'You face no charges.'); p.trial = null;
    convict(game, p, { ...tr, prestige: round(tr.prestige * 0.6) }, ' A contrite plea lessened the shame.');
    return 'You accept the verdict.';
  },
  setTax(game, p, { rate }) {
    need(game.mayorId === p.id, 'Only the Mayor sets the tax.');
    rate = Number(rate); need(rate >= 0.02 && rate <= 0.1, 'Tax must be between 2% and 10%.');
    game.taxRate = Math.round(rate * 100) / 100;
    chronicle(game, `Mayor ${p.name} sets the annual tax at ${Math.round(game.taxRate * 100)}%.`);
    return 'Tax rate set.';
  },
};

function holds(game, p, office) { const o = game.offices[office]; return !!o && o.holder === p.id; }
function catchMult(game, p) { return holds(game, p, 'watch') ? 0.5 : 1; }
function crime(game, p, victim, name, sin) {
  p.sin += sin; p.stats.crimes++;
  for (const s of game.players) {
    if (s !== p && s.spy && s.spy.targetId === p.id && s.spy.evidence.length < 6) {
      s.spy.evidence.push({ crime: name, victimId: victim.id, turn: game.turn, used: false });
      chronicle(game, `Your spy reports: ${p.name} arranged ${name} against ${victim.id === s.id ? 'you' : victim.name}. You can press charges.`, s.id);
    }
  }
}
function suitorsFor(game, p) {
  let h = 0; for (const ch of `${p.id}:${game.turn}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const female = ['Anna', 'Barbara', 'Sibylla', 'Regina', 'Veronika', 'Ursula', 'Felicitas', 'Magdalena'].includes(p.character.name);
  const names = female ? ['Jakob', 'Ulrich', 'Georg', 'Anton', 'Hans', 'Markus', 'Raymund', 'Konrad'] : ['Anna', 'Barbara', 'Sibylla', 'Regina', 'Veronika', 'Ursula', 'Felicitas', 'Magdalena'];
  return SUITORS.map((s, i) => ({ ...s, name: names[(h + i * 3) % names.length], age: 17 + ((h >>> (i * 3)) % 12) }));
}
function refuseDuel(game, p, ch) {
  p.prestige = Math.max(0, p.prestige - 25); ch.prestige += 10;
  chronicle(game, `${p.character.name} of house ${p.name} refuses the duel. The town calls it cowardice.`);
  return 'You refused. Your honour suffers (−25 prestige).';
}
function fightDuel(game, a, sa, b, sb, weapon) {
  const beats = { aggressive: 'balanced', balanced: 'defensive', defensive: 'aggressive' };
  let pa = 0.5;
  if (beats[sa] === sb) pa += 0.22; else if (beats[sb] === sa) pa -= 0.22;
  pa -= (Math.max(0, a.character.age - 30) - Math.max(0, b.character.age - 30)) * 0.01;
  if (weapon === 'pistol') pa = 0.5 + (pa - 0.5) * 0.5; // pistols are a lottery
  pa = clamp(pa, 0.1, 0.9);
  const [w, l] = game.rng() < pa ? [a, b] : [b, a];
  w.prestige += 40; l.prestige = Math.max(0, l.prestige - 20); w.stats.duelsWon++; l.stats.duelsLost++;
  chronicle(game, `⚔ Duel with ${WEAPONS[weapon].name}: ${a.character.name} (${sa}) against ${b.character.name} (${sb}). ${w.character.name} of house ${w.name} is victorious!`);
  if (game.rng() < WEAPONS[weapon].death) headDies(game, l, 'of wounds from a duel');
  else chronicle(game, `${l.character.name} of house ${l.name} is wounded but will live.`);
  return w === b ? 'You won the duel! (+40 prestige)' : 'You lost the duel (−20 prestige).';
}
function headDies(game, p, cause) {
  const c = p.character;
  p.lineage.push({ name: c.name, died: c.age, year: game.year, cause, gen: p.dynasty });
  chronicle(game, `${c.name} of house ${p.name} has died ${cause}, aged ${c.age}.`);
  const heir = [...c.children].sort((x, y) => y.age - x.age)[0];
  if (!heir) {
    p.eliminated = true; p.eliminatedReason = 'died without an heir';
    chronicle(game, `With no heir, house ${p.name} passes into history.`);
    return;
  }
  p.character = { name: heir.name, age: heir.age, married: !!heir.married, spouseAge: heir.married ? heir.age + 1 : 0, spouseName: heir.married ? 'their spouse' : '', children: [] };
  p.dynasty++; p.prestige = round(p.prestige * 0.9); p.duel = null;
  chronicle(game, `${heir.name} (age ${heir.age}) becomes head of house ${p.name}.`);
}

// Letters: offers and requests that arrive by courier and must be answered within the month.
const LETTERS = {
  guild: { from: 'The Weavers\' Guild', make: () => ({ text: 'Our guild hall\'s roof has fallen in. Will you give 300 fl toward its repair?', options: ['Pay 300 fl', 'Decline'] }),
    apply: (g, p, o) => { if (o === 0) { if (p.gold < 300) return 'You cannot afford it.'; p.gold -= 300; p.prestige += 12; return 'The guild will remember your kindness (+12 prestige).'; } p.prestige = Math.max(0, p.prestige - 3); return 'The guild grumbles about you (−3 prestige).'; } },
  knight: { from: 'Sir Ruprecht von Haldenberg', make: () => ({ text: 'Debts force me to sell my vineyard. It is yours for 600 fl, far below its worth.', options: ['Buy for 600 fl', 'Decline'] }),
    apply: (g, p, o) => { if (o !== 0) return 'You decline the knight\'s offer.'; if (p.gold < 600) return 'You cannot afford it.'; if (p.buildings.length >= MAX_BUILDINGS) return 'You have no land left.'; p.gold -= 600; p.buildings.push({ id: p.nextId++, type: 'vineyard', level: 1, damaged: 0, workers: 4 }); return 'The vineyard is yours.'; } },
  spices: { from: 'A Portuguese factor', make: (g) => { const pr = Math.round(sellPrice(HOME, 'spices', g.markets[HOME].spices.stock) * 0.6); return { text: `I have 20 bags of pepper landed at Lisbon. ${pr} fl a bag, delivered to your door.`, options: [`Buy 20 for ${pr * 20} fl`, 'Decline'], price: pr }; },
    apply: (g, p, o, L) => { if (o !== 0) return 'You let the pepper go.'; const c = L.price * 20; if (p.gold < c) return 'You cannot afford it.'; if (inventoryCount(p) + 20 > p.capacity) return 'Your warehouse is full.'; p.gold -= c; p.warehouse.spices += 20; return 'Twenty bags of pepper arrive.'; } },
  clerk: { from: 'Your chief clerk', make: () => ({ text: 'Forgive me, my lord. I took 150 fl from the strongbox to pay a gambling debt.', options: ['Dismiss him and seize his savings', 'Forgive him'] }),
    apply: (g, p, o) => { if (o === 0) { p.gold += 150; return 'He is dismissed. You recover the money.'; } p.prestige += 4; return 'Your mercy is talked about in town (+4 prestige).'; } },
  widow: { from: 'A widow of St. Moritz parish', make: () => ({ text: 'My husband died in your service. Have pity on his orphans: 60 fl would see us through the winter.', options: ['Give 60 fl', 'Refuse'] }),
    apply: (g, p, o) => { if (o === 0) { if (p.gold < 60) return 'You have nothing to give.'; p.gold -= 60; p.prestige += 6; p.sin = Math.max(0, p.sin - 1); return 'The widow blesses your house (+6 prestige).'; } p.prestige = Math.max(0, p.prestige - 2); return 'She curses you in the market square.'; } },
  loan: { from: 'The Abbot of St. Ulrich', make: () => ({ text: 'The abbey needs 1000 fl for a new bell. We will repay 1200 fl in a year, God willing.', options: ['Lend 1000 fl', 'Decline'] }),
    apply: (g, p, o) => { if (o !== 0) return 'The abbot sighs.'; if (p.gold < 1000) return 'You cannot spare it.'; p.gold -= 1000; p.totalDonated += 300; p.abbeyLoan = { due: g.turn + 12, amount: 1200 }; return 'The abbey will repay you in a year (and counts 300 fl toward your alms).'; } },
};
function deliverLetters(game) {
  for (const p of game.players) {
    if (p.eliminated) continue;
    for (const L of p.letters) chronicle(game, `You left the letter from ${L.from} unanswered.`, p.id);
    p.letters = [];
    if (p.isBot || game.rng() > 0.35) continue;
    const kinds = Object.keys(LETTERS).filter(k => k !== 'loan' || !p.abbeyLoan);
    const kind = kinds[Math.floor(game.rng() * kinds.length)];
    const body = LETTERS[kind].make(game, p);
    p.letters.push({ id: p.nextId++, kind, from: LETTERS[kind].from, ...body });
    chronicle(game, `A courier brings a letter from ${LETTERS[kind].from}. See your Counting House.`, p.id);
  }
}
function monthlyIntrigue(game, p) {
  if (p.abbeyLoan && game.turn >= p.abbeyLoan.due) { p.gold += p.abbeyLoan.amount; chronicle(game, `The abbey repays ${p.abbeyLoan.amount} fl.`, p.id); p.abbeyLoan = null; }
  if (p.brigands > 0) {
    p.gold -= p.brigands * 25;
    if (game.rng() < 0.04 * catchMult(game, p)) {
      chronicle(game, `The watch has broken up a band of brigands. They named their paymaster: ${p.name}!`);
      p.brigands = 0; accuse(game, p, p, 'harbouring brigands', 600, 40);
    }
  }
  if (p.spy) {
    const t = getPlayer(game, p.spy.targetId);
    if (!t || t.eliminated) { p.spy = null; }
    else {
      const inv = GOOD_IDS.filter(g => t.warehouse[g] > 0).map(g => `${t.warehouse[g]} ${GOODS[g].name}`).join(', ') || 'nothing';
      chronicle(game, `Spy's report on ${t.name}: ${t.gold} fl cash, ${t.debt} fl debt; warehouse holds ${inv}; ${t.brigands ? `keeps ${t.brigands} brigands; ` : ''}${t.spy ? `spies on ${getPlayer(game, t.spy.targetId)?.name}; ` : ''}${t.caravans.length} caravan(s) on the road.`, p.id);
      if (--p.spy.monthsLeft <= 0) { chronicle(game, 'Your spy\'s contract has ended.', p.id); p.spy = null; }
      else if (game.rng() < 0.08) {
        chronicle(game, `${t.name} unmasks a spy in their counting house, paid by ${p.name}!`);
        p.spy = null; accuse(game, p, t, 'espionage', 300, 20);
      }
    }
  }
  if (p.sin >= 8 && game.rng() < 0.05) {
    p.prestige = Math.max(0, p.prestige - 40);
    chronicle(game, `From the pulpit, the preacher denounces the sins of house ${p.name}!`);
  }
  const cr = CHURCH_RANKS[p.churchRank]; if (cr.monthly) p.prestige += cr.monthly;
  if (holds(game, p, 'customs')) p.gold += 60;
  if (holds(game, p, 'mint')) { p.gold += 90; p.prestige += 2; }
  if (p.duel) {
    const ch = getPlayer(game, p.duel.from); p.duel = null;
    if (ch && !ch.eliminated) { chronicle(game, 'You did not answer the challenge in time.', p.id); refuseDuel(game, p, ch); }
  }
  p.stats.maxWorth = Math.max(p.stats.maxWorth, netWorth(game, p));
}
function auctionOffices(game) {
  if (game.month !== 11) return; // December: sealed bids are opened
  for (const key of Object.keys(OFFICES)) {
    const bids = game.players.filter(p => !p.eliminated && p.bids && p.bids[key] > 0)
      .map(p => ({ p, amount: p.bids[key] })).sort((a, b) => b.amount - a.amount || game.rng() - 0.5);
    const win = bids.find(b => b.p.gold + creditLimit(game, b.p) - b.p.debt >= b.amount);
    if (win) {
      win.p.gold -= win.amount;
      game.offices[key] = { holder: win.p.id, since: game.year + 1, paid: win.amount };
      chronicle(game, `🔨 Auction: ${win.p.name} buys the office of ${OFFICES[key].name} for ${win.amount} fl.`);
    } else if (game.offices[key]) {
      chronicle(game, `No one bid for ${OFFICES[key].name}. The office falls vacant.`); game.offices[key] = null;
    }
  }
  for (const p of game.players) p.bids = {};
}
function checkAmbitions(game, p) {
  for (const a of p.ambitions) {
    if (a.done || !AMBITIONS[a.id].check(game, p)) continue;
    a.done = true; p.prestige += 80;
    chronicle(game, `★ House ${p.name} fulfils an ambition: ${AMBITIONS[a.id].text} (+80 prestige).`);
  }
}

function accuse(game, p, victim, crime, fine, prestige) {
  if (p.trial) { // already on trial: the new charge is added
    p.trial.fine += fine; p.trial.prestige += prestige; p.trial.crime += ` and ${crime}`; return;
  }
  p.trial = { crime, fine, prestige, victimId: victim.id };
  chronicle(game, `${p.name} stands accused of ${crime} against ${victim.name}. The court will sit next month.`);
}
function convict(game, p, tr, extra = '') {
  const fine = Math.min(round(tr.fine), Math.max(0, p.gold) + creditLimit(game, p));
  p.gold -= fine; p.prestige = Math.max(0, p.prestige - tr.prestige);
  const v = getPlayer(game, tr.victimId); if (v && !v.eliminated) v.gold += round(fine / 2);
  chronicle(game, `${p.name} is convicted of ${tr.crime}: ${fine} fl. fine and public disgrace.${extra}`);
}

function upgradeCost(b) { return round(BUILDINGS[b.type].cost * b.level * 0.8); }

function applyAction(game, playerId, kind, args = {}) {
  const p = getPlayer(game, playerId);
  if (!p) return { ok: false, error: 'Not in this game.' };
  if (game.status !== 'playing') return { ok: false, error: 'The game is over.' };
  if (p.eliminated) return { ok: false, error: 'Your house has fallen.' };
  const fn = ACTIONS[kind];
  if (!fn) return { ok: false, error: 'Unknown action.' };
  try {
    const msg = fn(game, p, args || {});
    return { ok: true, message: msg };
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message };
    throw e;
  }
}

// ---------------- Turn resolution ----------------
const EVENTS = [
  { kind: 'plague', w: 1, dur: 3, text: 'Plague strikes Augsburg! Workers demand higher wages and many fall ill.' },
  { kind: 'poorHarvest', w: 2, text: 'A wet summer ruins the harvest across the Empire. Grain grows scarce.',
    apply: g => { for (const c in g.markets) g.markets[c].grain.stock = round(g.markets[c].grain.stock * 0.5); } },
  { kind: 'goodHarvest', w: 2, text: 'A bountiful harvest! Granaries overflow.',
    apply: g => { for (const c in g.markets) g.markets[c].grain.stock = round(g.markets[c].grain.stock * 1.5); } },
  { kind: 'war', w: 1, dur: 4, text: 'War with the Valois! The armies hunger for iron and tools.',
    apply: g => { for (const c in g.markets) { g.markets[c].iron.stock = round(g.markets[c].iron.stock * 0.5); g.markets[c].tools.stock = round(g.markets[c].tools.stock * 0.5); } } },
  { kind: 'spiceFleet', w: 2, text: 'A spice fleet docks in Venice. Pepper is cheap on the Rialto.',
    apply: g => { g.markets.venice.spices.stock = round(g.markets.venice.spices.stock * 2); } },
  { kind: 'fair', w: 2, text: null,
    apply: (g, rng) => {
      const cs = Object.keys(CITIES).filter(c => c !== HOME); const c = cs[Math.floor(rng() * cs.length)];
      g.markets[c].cloth.stock = round(g.markets[c].cloth.stock * 0.5); g.markets[c].wine.stock = round(g.markets[c].wine.stock * 0.6);
      return `The great fair opens in ${CITIES[c].name}. Cloth and wine are in demand there.`;
    } },
  { kind: 'bandits', w: 1, dur: 3, text: 'Robber knights infest the roads. Caravans travel at great peril.' },
];

function rollEvent(game) {
  const rng = game.rng;
  game.events = game.events.filter(e => --e.left > 0);
  if (rng() > 0.22) return;
  const total = EVENTS.reduce((s, e) => s + e.w, 0);
  let r = rng() * total, ev = EVENTS[0];
  for (const e of EVENTS) { r -= e.w; if (r <= 0) { ev = e; break; } }
  if (ev.dur && hasEvent(game, ev.kind)) return;
  const t = ev.apply ? ev.apply(game, rng) : null;
  if (ev.dur) game.events.push({ kind: ev.kind, left: ev.dur });
  chronicle(game, '⚑ ' + (t || ev.text));
}

function produce(game, p) {
  const harvest = game.month === 8 || game.month === 9;
  let wages = 0; const made = {};
  for (const b of p.buildings) {
    const def = BUILDINGS[b.type];
    const staff = (b.workers ?? workerCap(b)) / workerCap(b);
    wages += def.wage * b.level * staff * p.wageLevel * (hasEvent(game, 'plague') ? 1.3 : 1);
    if (b.damaged > 0) { b.damaged--; continue; }
    if (staff <= 0) continue;
    if (p.wageLevel < 1 && game.rng() < 0.06) { chronicle(game, `The workers of your ${def.name} are on strike over low wages!`, p.id); continue; }
    const mult = (1 + 0.6 * (b.level - 1)) * staff * ({ 0.8: 0.85, 1: 1, 1.25: 1.12 }[p.wageLevel] || 1);
    let frac = 1;
    for (const g in def.in || {}) frac = Math.min(frac, p.warehouse[g] / (def.in[g] * mult));
    if (frac <= 0) continue;
    for (const g in def.in || {}) p.warehouse[g] -= Math.ceil(def.in[g] * mult * frac);
    for (const g in def.out) {
      let q = def.out[g] * mult * frac;
      if (def.harvest) q *= harvest ? 3 : 0.5;
      q = Math.floor(q);
      p.warehouse[g] += q; made[g] = (made[g] || 0) + q; p.stats.produced[g] = (p.stats.produced[g] || 0) + q;
    }
  }
  for (const g of GOOD_IDS) p.warehouse[g] = Math.max(0, p.warehouse[g]);
  wages = round(wages); p.gold -= wages;
  if (p.watchmen) p.gold -= 30;
  // Spoilage when over capacity.
  let over = inventoryCount(p) - p.capacity;
  if (over > 0) {
    let lost = 0;
    for (const g of [...GOOD_IDS].sort((a, b) => GOODS[a].base - GOODS[b].base)) {
      const take = Math.min(over, p.warehouse[g]); p.warehouse[g] -= take; over -= take; lost += take;
      if (over <= 0) break;
    }
    chronicle(game, `Your warehouse overflowed: ${lost} units spoiled.`, p.id);
  }
  p.report = { made, wages, watch: p.watchmen ? 30 : 0 };
  const parts = Object.entries(made).map(([g, q]) => `${q} ${GOODS[g].name}`);
  if (parts.length || wages) chronicle(game, `Your workshops produced ${parts.join(', ') || 'nothing'}; wages ${wages} fl.`, p.id);
}

function moveCaravans(game, p) {
  const rng = game.rng;
  for (const c of [...p.caravans]) {
    c.turnsLeft--;
    if (c.turnsLeft > 0) continue;
    const city = CITIES[c.dest];
    const risk = clamp(0.03 * city.dist + (hasEvent(game, 'bandits') ? 0.15 : 0) - c.guards * 0.035, 0.01, 0.6);
    if (c.phase === 'out') {
      if (rng() < risk) {
        chronicle(game, `Your caravan to ${city.name} was robbed on the road! All cargo is lost.`, p.id);
        chronicle(game, `Brigands plunder a caravan of ${p.name}.`);
        p.caravans.splice(p.caravans.indexOf(c), 1); continue;
      }
      let earned = 0;
      for (const g in c.cargo) {
        const q = quoteSell(game, c.dest, g, c.cargo[g]);
        earned += q.total; game.markets[c.dest][g].stock += c.cargo[g];
      }
      p.gold += earned; p.stats.visited[c.dest] = true;
      const bought = {}; let spent = 0;
      for (const g in c.order) {
        let want = Math.min(c.order[g], 200 - Object.values(bought).reduce((a, b) => a + b, 0));
        while (want > 0) {
          const q = quoteBuy(game, c.dest, g, want);
          if (q.qty > 0 && q.total <= p.gold) {
            p.gold -= q.total; spent += q.total; game.markets[c.dest][g].stock -= q.qty; bought[g] = q.qty; break;
          }
          want = Math.floor(want * 0.7); if (want < 1) break;
        }
      }
      const bl = Object.entries(bought).map(([g, q]) => `${q} ${GOODS[g].name}`).join(', ');
      chronicle(game, `Your caravan reached ${city.name}: sold cargo for ${earned} fl.` +
        (bl ? ` Bought ${bl} for ${spent} fl.` : ''), p.id);
      c.cargo = bought; c.order = {}; c.phase = 'back'; c.turnsLeft = city.dist;
    } else {
      const has = Object.keys(c.cargo).length > 0;
      if (has && rng() < risk / 2) {
        chronicle(game, `Your returning caravan from ${city.name} was ambushed. The cargo is gone.`, p.id);
      } else {
        for (const g in c.cargo) p.warehouse[g] += c.cargo[g];
        chronicle(game, `Your caravan returned from ${city.name}${has ? ' with its goods' : ''}.`, p.id);
      }
      p.caravans.splice(p.caravans.indexOf(c), 1);
    }
  }
}

function family(game, p) {
  const rng = game.rng; const c = p.character;
  if (game.month === 0) {
    c.age++; if (c.married) c.spouseAge++;
    c.children.forEach(k => k.age++);
  }
  if (c.married && c.spouseAge < 42 && c.children.length < 6 && rng() < 0.06) {
    const kid = { name: FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)], age: 0 };
    c.children.push(kid);
    chronicle(game, `A child, ${kid.name}, is born to house ${p.name}.`);
  }
  const a = c.age;
  let yearly = a < 45 ? 0.01 : a < 55 ? 0.03 : a < 65 ? 0.08 : 0.06 + (a - 60) * 0.02;
  if (hasEvent(game, 'plague')) yearly *= 4;
  if (rng() < yearly / 12) headDies(game, p, hasEvent(game, 'plague') ? 'of the plague' : 'peacefully');
}

function finances(game, p) {
  if (p.debt > 0) p.debt = round(p.debt * 1.015);
  if (p.chapel) p.prestige += 3;
  if (p.emperorLoan && game.turn >= p.emperorLoan.due) {
    const { amount } = p.emperorLoan; p.emperorLoan = null;
    if (game.rng() < 0.8) {
      const back = round(amount * 1.2); p.gold += back;
      chronicle(game, `The Imperial treasury repays you ${back} fl.`, p.id);
    } else {
      p.prestige += round(amount / 200);
      chronicle(game, `The Emperor defaults on his debt to ${p.name}. He grants an empty honour instead.`);
    }
  }
  if (p.gold < 0) {
    const need = -p.gold; p.debt += round(need * 1.1); p.gold = 0;
    chronicle(game, `You could not pay your bills; the bank forced a loan of ${round(need * 1.1)} fl.`, p.id);
  }
  const assets = netWorth(game, p) + p.debt;
  if (p.debt > assets * 1.5 + 1000) {
    p.eliminated = true; p.eliminatedReason = 'bankrupt';
    chronicle(game, `House ${p.name} is declared bankrupt! Creditors seize everything.`);
  }
}

function collectTaxes(game) {
  if (game.month === 11) { // December: taxes
    let pot = 0; const mayor = getPlayer(game, game.mayorId);
    for (const p of game.players) {
      if (p.eliminated) continue;
      const base = Math.max(0, p.gold) + p.buildings.reduce((s, b) => s + buildingValue(b), 0);
      const tax = round(base * game.taxRate);
      p.gold -= tax; if (mayor && p !== mayor) pot += tax;
      chronicle(game, `The city collected ${tax} fl. in taxes from you.`, p.id);
    }
    if (mayor && !mayor.eliminated && pot) {
      const cut = round(pot * 0.25); mayor.gold += cut;
      chronicle(game, `As Mayor you receive ${cut} fl. from the city's coffers.`, mayor.id);
    }
  }
}

function elections(game) {
  if (game.month === 0) { // January: elections
    const votes = p => p.prestige + p.electionBribes / 5;
    const eligible = game.players.filter(p => !p.eliminated && p.title >= 2)
      .sort((a, b) => votes(b) - votes(a));
    for (const p of game.players) p.electionBribes = 0;
    const prev = game.mayorId; game.mayorId = eligible[0]?.id || null;
    for (const p of game.players) p.mayor = p.id === game.mayorId;
    if (game.mayorId && game.mayorId !== prev) chronicle(game, `The council elects ${eligible[0].name} Mayor of Augsburg.`);
  }
}

function driftMarkets(game) {
  const rng = game.rng;
  const m = game.month;
  for (const c in game.markets) for (const g of GOOD_IDS) {
    const e = game.markets[c][g];
    let target = e.target;
    if (g === 'grain') target *= (m >= 7 && m <= 10) ? 1.25 : (m >= 2 && m <= 5) ? 0.8 : 1;
    if (g === 'wine') target *= (m === 9 || m === 10) ? 1.2 : 1;
    if (hasEvent(game, 'plague')) target *= 1.15; // fewer buyers
    e.stock = Math.max(5, round(e.stock + (target - e.stock) * 0.3 + (rng() - 0.5) * target * 0.08));
  }
}

function endTurn(game) {
  if (game.status !== 'playing') return;
  const alive = game.players.filter(p => !p.eliminated);
  for (const p of game.players) {
    p.goldBefore = p.gold;
    if (p.trial && !p.eliminated) {
      if (p.trial.turn === undefined) p.trial.turn = game.turn; // accused this month: court sits next month
      else { const tr = p.trial; p.trial = null; convict(game, p, tr, ' (tried in absence)'); }
    }
  }
  for (const p of alive) produce(game, p);
  for (const p of alive) moveCaravans(game, p);
  for (const p of alive) finances(game, p);
  collectTaxes(game);
  auctionOffices(game);
  for (const p of game.players.filter(x => !x.eliminated)) monthlyIntrigue(game, p);
  for (const p of game.players.filter(x => !x.eliminated)) family(game, p);
  driftMarkets(game);
  game.turn++; game.month = (game.month + 1) % 12; if (game.month === 0) game.year++;
  rollEvent(game);
  elections(game);
  deliverLetters(game);
  for (const p of game.players) if (!p.eliminated) checkAmbitions(game, p);
  for (const o in game.offices) { const h = game.offices[o] && getPlayer(game, game.offices[o].holder); if (h && h.eliminated) game.offices[o] = null; }
  recordHistory(game);
  for (const p of game.players) { p.ready = false; p.lastDelta = p.gold - p.goldBefore; }
  checkEnd(game);
}

function checkEnd(game) {
  const alive = game.players.filter(p => !p.eliminated);
  const top = alive.find(p => p.title === TITLES.length - 1);
  let reason = null;
  if (top) reason = `${top.name} has been made ${TITLES[TITLES.length - 1].name}!`;
  else if (game.year >= game.startYear + game.years) reason = `${game.years} years have passed.`;
  else if (alive.length === 0) reason = 'Every house has fallen.';
  else if (alive.length === 1 && game.players.length > 1) reason = `Only house ${alive[0].name} remains.`;
  if (!reason) return;
  game.status = 'finished';
  const ranked = rankings(game);
  game.winnerId = top ? top.id : ranked[0]?.id || null;
  const w = getPlayer(game, game.winnerId);
  chronicle(game, `The game is over: ${reason} ${w ? `House ${w.name} is the greatest of its age.` : ''}`);
}

function rankings(game) {
  return game.players.map(p => ({ id: p.id, name: p.name, score: score(game, p), netWorth: netWorth(game, p) }))
    .sort((a, b) => b.score - a.score);
}

// ---------------- Bots ----------------
function botAct(game, p) {
  if (p.eliminated) return;
  const rng = game.rng;
  const act = (k, a) => applyAction(game, p.id, k, a);
  const has = t => p.buildings.some(b => b.type === t);
  if (!p.character.married) act('marry', { suitor: p.title >= 2 && p.gold > 3000 ? 2 : 1 });
  if (p.trial) act(p.gold > p.trial.fine ? 'trialBribe' : 'trialAccept');
  if (p.duel) act('answerDuel', { accept: p.character.age < 50 && rng() < 0.7, stance: STANCES[Math.floor(rng() * 3)] });
  if (game.month === 11 && p.title >= 1 && p.gold > 4000) {
    const key = Object.keys(OFFICES)[Math.floor(rng() * 3)];
    act('bidOffice', { office: key, amount: round(p.gold * (0.08 + rng() * 0.08)) });
  }
  if (p.sin >= 5 && p.gold > 30 * p.sin + 500) act('confess');
  const cr = CHURCH_RANKS[p.churchRank + 1];
  if (cr && p.totalDonated >= cr.donated && p.title >= cr.title && p.gold > cr.fee + 2000) act('churchRank');
  p.character.children.forEach((k, i) => { if (k.age >= 16 && !k.married && p.gold > 3000) act('arrangeMatch', { child: i }); });
  // Scheming rivals on harder difficulties target the leading human house.
  const scheme = { easy: 0, normal: 0.04, hard: 0.12 }[game.difficulty] || 0;
  if (rng() < scheme) {
    const lead = game.players.filter(x => x !== p && !x.eliminated && !x.isBot).sort((a, b) => score(game, b) - score(game, a))[0];
    if (lead) {
      const opts = ['slander'];
      if (lead.buildings.length && p.gold > 1500) opts.push('sabotage');
      if (p.character.age < 45) opts.push('challenge');
      const k = opts[Math.floor(rng() * opts.length)];
      if (k === 'sabotage') act('sabotage', { targetId: lead.id, buildingId: lead.buildings[Math.floor(rng() * lead.buildings.length)].id });
      else if (k === 'challenge') act('challenge', { targetId: lead.id, weapon: rng() < 0.7 ? 'sword' : 'pistol', stance: STANCES[Math.floor(rng() * 3)] });
      else if (p.gold > 600) act('slander', { targetId: lead.id });
    }
  }
  // Sell surplus at home when price is decent, or when the warehouse is filling up.
  const full = () => inventoryCount(p) > p.capacity * 0.6;
  for (const g of GOOD_IDS) {
    const keep = (g === 'wool' && has('weavery')) ? 20 : (g === 'iron' && has('smithy')) ? 15 :
      (g === 'grain' ? 30 : g === 'wine' ? 15 : 0);
    let qty = p.warehouse[g] - keep;
    if (qty <= 0) continue;
    const price = sellPrice(HOME, g, game.markets[HOME][g].stock);
    if (price >= GOODS[g].base * 0.8) act('sell', { good: g, qty });
    else if (full()) act('sell', { good: g, qty: Math.ceil(qty / 2) });
  }
  // Ship goods abroad when a foreign market pays clearly better.
  for (const g of GOOD_IDS) {
    if (p.warehouse[g] < 25 || p.caravans.length >= 2) continue;
    let best = null, bestP = sellPrice(HOME, g, game.markets[HOME][g].stock) * 1.3 + 2;
    for (const c in CITIES) if (c !== HOME) {
      const pr = sellPrice(c, g, game.markets[c][g].stock);
      if (pr > bestP) { bestP = pr; best = c; }
    }
    if (best) act('sendCaravan', { dest: best, cargo: { [g]: Math.min(200, p.warehouse[g]) }, guards: 2 });
  }
  // Build what currently pays best (inputs valued at market, own supply counted).
  const reserve = 400 + p.buildings.length * 60;
  const margin = t => {
    const d = BUILDINGS[t];
    let v = -d.wage;
    for (const g in d.out) v += d.out[g] * sellPrice(HOME, g, game.markets[HOME][g].stock + d.out[g] * 4);
    for (const g in d.in || {}) v -= d.in[g] * buyPrice(HOME, g, game.markets[HOME][g].stock);
    const same = p.buildings.filter(b => b.type === t).length;
    return v / d.cost * (1 - same * 0.2) * (0.8 + rng() * 0.4);
  };
  let want;
  if (has('sheepfold') && !has('weavery')) want = 'weavery';
  else if (has('mine') && !has('smithy')) want = 'smithy';
  else want = Object.keys(BUILDINGS).sort((a, b) => margin(b) - margin(a))[0];
  const nextT = TITLES[p.title + 1];
  const saving = nextT && p.prestige >= nextT.prestige && p.buildings.length >= 6;
  if (saving) { /* hoard gold for the next title */ }
  else if (p.buildings.length < 10 && p.gold > BUILDINGS[want].cost + reserve) act('build', { type: want });
  else if (p.buildings.length >= 5) {
    const up = p.buildings.filter(b => b.level < MAX_LEVEL).sort((a, b) => margin(b.type) - margin(a.type))[0];
    if (up && p.gold > upgradeCost(up) + reserve * 2) act('upgrade', { buildingId: up.id });
  }
  if (inventoryCount(p) > p.capacity * 0.85 && p.gold > 600 * p.warehouseLevel + reserve) act('expandWarehouse');
  // Prestige and rank.
  if (p.title < TITLES.length - 1) {
    const next = TITLES[p.title + 1];
    if (p.prestige >= next.prestige && p.gold >= next.cost + 300) act('buyTitle');
  }
  if (!saving && p.gold > 2500) act('donate', { amount: round(p.gold * 0.08) });
  if (!saving && p.gold > 9000 && !p.chapel) act('buildChapel');
  if (p.warehouse.grain >= 30 && p.warehouse.wine >= 15 && p.gold > 1500) act('festival');
  if (p.debt > 0 && p.gold > p.debt + 1000) act('repay', { amount: p.debt });
  if (game.mayorId === p.id && game.taxRate !== 0.07) act('setTax', { rate: 0.07 });
  p.ready = true;
}

// ---------------- Views ----------------
function publicPlayer(game, p) {
  return {
    id: p.id, name: p.name, isBot: p.isBot, prestige: p.prestige, title: p.title,
    titleName: TITLES[p.title].name, netWorth: netWorth(game, p), score: score(game, p),
    buildings: p.buildings.map(b => ({ id: b.id, type: b.type, level: b.level, damaged: b.damaged })),
    caravans: p.caravans.length, chapel: p.chapel, mayor: game.mayorId === p.id,
    eliminated: p.eliminated, eliminatedReason: p.eliminatedReason, ready: p.ready,
    head: { name: p.character.name, age: p.character.age }, dynasty: p.dynasty,
    worthHistory: p.worthHistory.slice(-60), portrait: p.portrait,
    churchRankName: CHURCH_RANKS[p.churchRank].name,
    offices: Object.keys(game.offices).filter(k => holds(game, p, k)),
    duelsWon: p.stats.duelsWon, lineage: p.lineage,
    challengedBy: p.duel ? p.duel.from : null,
  };
}

function viewFor(game, playerId) {
  const me = getPlayer(game, playerId);
  const markets = {};
  for (const c in game.markets) {
    markets[c] = {};
    for (const g of GOOD_IDS) {
      const e = game.markets[c][g];
      markets[c][g] = {
        stock: e.stock, buy: Math.round(buyPrice(c, g, e.stock) * 10) / 10,
        sell: Math.round(sellPrice(c, g, e.stock) * 10) / 10, history: e.history,
      };
    }
  }
  return {
    turn: game.turn, month: game.month, year: game.year, date: dateStr(game),
    endYear: game.startYear + game.years, status: game.status, winnerId: game.winnerId,
    taxRate: game.taxRate, mayorId: game.mayorId,
    events: game.events.map(e => ({ kind: e.kind, left: e.left })),
    markets, rivals: game.players.map(p => publicPlayer(game, p)),
    rankings: rankings(game),
    me: me ? {
      ...publicPlayer(game, me), gold: me.gold, warehouse: me.warehouse, capacity: me.capacity,
      warehouseLevel: me.warehouseLevel, debt: me.debt, creditLimit: creditLimit(game, me),
      emperorLoan: me.emperorLoan, character: me.character, watchmen: me.watchmen,
      caravans: me.caravans, canDonate: me.lastDonationTurn !== game.turn,
      canIntrigue: me.lastIntrigueTurn !== game.turn,
      festivalIn: Math.max(0, 6 - (game.turn - me.lastFestivalTurn)),
      trial: me.trial, canDrinks: me.lastDrinksTurn !== game.turn,
      report: me.report || { made: {}, wages: 0, watch: 0 }, lastDelta: me.lastDelta || 0,
      buildingsFull: me.buildings.map(b => ({ id: b.id, type: b.type, level: b.level, damaged: b.damaged, workers: b.workers ?? workerCap(b), cap: workerCap(b) })),
      wageLevel: me.wageLevel, sin: me.sin, totalDonated: me.totalDonated, churchRank: me.churchRank,
      brigands: me.brigands, letters: me.letters.map(l => ({ id: l.id, from: l.from, text: l.text, options: l.options })),
      spy: me.spy ? { target: getPlayer(game, me.spy.targetId)?.name, targetId: me.spy.targetId, monthsLeft: me.spy.monthsLeft,
        evidence: me.spy.evidence.map((e, i) => ({ i, crime: e.crime, victim: getPlayer(game, e.victimId)?.name, used: e.used, date: e.turn })) } : null,
      duel: me.duel ? { from: me.duel.from, fromName: getPlayer(game, me.duel.from)?.name, weapon: me.duel.weapon } : null,
      myChallenge: (game.players.find(x => x.duel && x.duel.from === me.id) || {}).name || null,
      bids: me.bids || {}, electionBribes: me.electionBribes, stats: me.stats,
      ambitions: me.ambitions.map(a => ({ text: AMBITIONS[a.id].text, done: a.done })),
      suitors: me.character.married ? [] : suitorsFor(game, me).map(s => ({ name: s.name, age: s.age, desc: s.desc, cost: s.cost, dowry: s.dowry, prestige: s.prestige, minTitle: s.minTitle })),
      abbeyLoan: me.abbeyLoan || null,
    } : null,
    offices: Object.fromEntries(Object.entries(game.offices).map(([k, o]) => [k, o ? { holder: o.holder, holderName: getPlayer(game, o.holder)?.name, paid: o.paid } : null])),
    difficulty: game.difficulty,
    log: game.log.filter(l => !l.to || l.to === playerId).slice(-120),
  };
}

const STATIC = { GOODS, CITIES, BUILDINGS, TITLES, MONTHS, HOME, MAX_BUILDINGS, MAX_LEVEL, OFFICES, CHURCH_RANKS, WEAPONS, STANCES };

module.exports = {
  STATIC, GOODS, CITIES, BUILDINGS, TITLES, HOME,
  createGame, applyAction, endTurn, botAct, viewFor, netWorth, score, rankings,
  quoteBuy, quoteSell, getPlayer, upgradeCost,
};
