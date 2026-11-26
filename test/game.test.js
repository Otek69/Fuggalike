'use strict';
const test = require('node:test');
const assert = require('node:assert');
const G = require('../server/game');

function seeded(seed = 42) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
const mk = (n = 2, extra = {}) => G.createGame({ players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), ...extra }, seeded());

test('buying raises price, selling lowers it', () => {
  const g = mk();
  const before = G.viewFor(g, 'p0').markets.augsburg.grain.buy;
  const r = G.applyAction(g, 'p0', 'buy', { good: 'grain', qty: 50 });
  assert.ok(r.ok, r.error);
  const after = G.viewFor(g, 'p0').markets.augsburg.grain.buy;
  assert.ok(after > before);
  assert.strictEqual(G.getPlayer(g, 'p0').warehouse.grain, 50);
  assert.ok(G.applyAction(g, 'p0', 'sell', { good: 'grain', qty: 50 }).ok);
  assert.ok(G.getPlayer(g, 'p0').gold < 2000, 'round trip loses the spread');
});

test('cannot overspend or overfill', () => {
  const g = mk();
  assert.strictEqual(G.applyAction(g, 'p0', 'build', { type: 'mine' }).ok, true);
  assert.strictEqual(G.applyAction(g, 'p0', 'build', { type: 'mine' }).ok, false);
  assert.strictEqual(G.applyAction(g, 'p0', 'buy', { good: 'grain', qty: 400 }).ok, false);
});

test('production chain turns wool into cloth', () => {
  const g = mk();
  const p = G.getPlayer(g, 'p0'); p.gold = 5000;
  G.applyAction(g, 'p0', 'build', { type: 'sheepfold' });
  G.applyAction(g, 'p0', 'build', { type: 'weavery' });
  G.endTurn(g); // sheepfold makes 9 wool, weavery uses 8 of it the same month
  assert.strictEqual(p.warehouse.wool, 1);
  assert.strictEqual(p.warehouse.cloth, 7);
});

test('caravan sells abroad and returns', () => {
  const g = mk();
  const p = G.getPlayer(g, 'p0'); p.warehouse.cloth = 50; p.gold = 3000;
  g.rng = () => 0.99; // no bandits, no events
  assert.ok(G.applyAction(g, 'p0', 'sendCaravan', { dest: 'venice', cargo: { cloth: 50 }, buy: { spices: 10 }, guards: 1 }).ok);
  const gold0 = p.gold;
  G.endTurn(g); G.endTurn(g);
  assert.ok(p.gold > gold0 + 700, 'cloth sold in Venice');
  G.endTurn(g); G.endTurn(g);
  assert.strictEqual(p.caravans.length, 0);
  assert.strictEqual(p.warehouse.spices, 10);
});

test('titles need prestige and gold; top title wins', () => {
  const g = mk();
  const p = G.getPlayer(g, 'p0');
  assert.strictEqual(G.applyAction(g, 'p0', 'buyTitle').ok, false);
  p.prestige = 5000; p.gold = 200000;
  for (let i = 0; i < 5; i++) assert.ok(G.applyAction(g, 'p0', 'buyTitle').ok);
  G.endTurn(g);
  assert.strictEqual(g.status, 'finished');
  assert.strictEqual(g.winnerId, 'p0');
});

test('mayor elected in January and sets taxes', () => {
  const g = mk();
  const p = G.getPlayer(g, 'p1'); p.title = 2; p.prestige = 200;
  for (let i = 0; i < 12; i++) G.endTurn(g);
  assert.strictEqual(g.month, 0);
  assert.strictEqual(g.mayorId, 'p1');
  assert.ok(G.applyAction(g, 'p1', 'setTax', { rate: 0.08 }).ok);
  assert.strictEqual(G.applyAction(g, 'p0', 'setTax', { rate: 0.02 }).ok, false);
});

test('death without heir eliminates; with heir passes on', () => {
  const g = mk();
  g.rng = () => 0; // certain death
  const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  b.character.children.push({ name: 'Heir', age: 17 });
  G.endTurn(g);
  assert.strictEqual(a.eliminated, true);
  assert.strictEqual(b.eliminated, false);
  assert.strictEqual(b.character.name, 'Heir');
  assert.strictEqual(g.status, 'finished'); // only one house left
});

test('bots play a full game without crashing', () => {
  const g = G.createGame({ years: 15, players: [1, 2, 3, 4].map(i => ({ id: 'b' + i, name: 'B' + i, isBot: true })) }, seeded(7));
  let n = 0;
  while (g.status === 'playing' && n++ < 400) { for (const p of g.players) G.botAct(g, p); G.endTurn(g); }
  assert.strictEqual(g.status, 'finished');
  const r = G.rankings(g);
  assert.ok(r[0].score >= r[r.length - 1].score);
  console.log('bot final:', r.map(x => `${x.name}:${x.netWorth}`).join(' '), G.getPlayer(g, r[0].id).title);
});

test('views hide rival private data', () => {
  const g = mk();
  const v = G.viewFor(g, 'p0');
  assert.ok(v.me.gold !== undefined);
  assert.strictEqual(v.rivals.find(r => r.id === 'p1').gold, undefined);
});

test('caught intrigue leads to a trial that can be resolved', () => {
  const g = mk();
  const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  b.buildings.push({ id: 99, type: 'farm', level: 1, damaged: 0 });
  a.gold = 5000; a.prestige = 100;
  g.rng = () => 0.1; // success and caught
  assert.ok(G.applyAction(g, 'p0', 'sabotage', { targetId: 'p1', buildingId: 99 }).ok);
  assert.ok(a.trial);
  g.rng = () => 0.9; // plead fails
  assert.ok(G.applyAction(g, 'p0', 'trialPlead').ok);
  assert.strictEqual(a.trial, null);
  assert.ok(a.prestige < 100);
});

test('unanswered trial is decided at the end of the following month', () => {
  const g = mk();
  const a = G.getPlayer(g, 'p0'); a.gold = 2000;
  a.trial = { crime: 'slander', fine: 300, prestige: 10, victimId: 'p1' };
  g.rng = () => 0.99;
  G.endTurn(g); assert.ok(a.trial, 'court sits next month');
  G.endTurn(g); assert.strictEqual(a.trial, null);
});

test('ambush strips a rival caravan', () => {
  const g = mk();
  const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  a.gold = 2000; a.brigands = 4; b.warehouse.cloth = 50;
  g.rng = () => 0.99;
  assert.ok(G.applyAction(g, 'p1', 'sendCaravan', { dest: 'antwerp', cargo: { cloth: 50 } }).ok);
  g.rng = () => 0.4; // success, not caught
  const r = G.applyAction(g, 'p0', 'ambush', { targetId: 'p1' });
  assert.ok(r.ok, r.error);
  assert.deepStrictEqual(b.caravans[0].cargo, {});
  assert.ok(a.gold > 2000);
});

test('tavern rumours reveal rival info', () => {
  const g = mk();
  const r = G.applyAction(g, 'p0', 'rumours', { targetId: 'p1' });
  assert.ok(r.ok && /florins/.test(r.message));
});

test('workers and wage policy scale output and wages', () => {
  const g = mk(); const p = G.getPlayer(g, 'p0');
  G.applyAction(g, 'p0', 'build', { type: 'farm' });
  const b = p.buildings[0];
  assert.ok(G.applyAction(g, 'p0', 'setWorkers', { buildingId: b.id, workers: 2 }).ok);
  g.rng = () => 0.99; G.endTurn(g);
  assert.strictEqual(p.warehouse.grain, 7);
  assert.strictEqual(p.report.wages, 10);
  assert.ok(G.applyAction(g, 'p0', 'setWageLevel', { level: 1.25 }).ok);
});

test('duels resolve and can kill the loser', () => {
  const g = mk(); const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  b.character.children.push({ name: 'Heir', age: 18 });
  assert.ok(G.applyAction(g, 'p0', 'challenge', { targetId: 'p1', weapon: 'pistol', stance: 'aggressive' }).ok);
  assert.ok(b.duel);
  g.rng = () => 0.01; // challenger wins, loser dies
  const r = G.applyAction(g, 'p1', 'answerDuel', { accept: true, stance: 'balanced' });
  assert.ok(r.ok, r.error);
  assert.strictEqual(a.stats.duelsWon, 1);
  assert.strictEqual(b.character.name, 'Heir');
  assert.strictEqual(b.lineage.length, 1);
});

test('unanswered duel counts as refusal', () => {
  const g = mk(); const b = G.getPlayer(g, 'p1'); b.prestige = 100;
  G.applyAction(g, 'p0', 'challenge', { targetId: 'p1', weapon: 'sword', stance: 'defensive' });
  g.rng = () => 0.99; G.endTurn(g);
  assert.strictEqual(b.prestige, 75 + 0); // −25 for cowardice
});

test('office auction in December goes to the highest bidder', () => {
  const g = mk(); const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  a.title = 1; b.title = 1; a.gold = 5000; b.gold = 5000; g.rng = () => 0.99;
  for (let i = 0; i < 11; i++) G.endTurn(g);
  assert.strictEqual(g.month, 11);
  assert.ok(G.applyAction(g, 'p0', 'bidOffice', { office: 'mint', amount: 800 }).ok);
  assert.ok(G.applyAction(g, 'p1', 'bidOffice', { office: 'mint', amount: 1200 }).ok);
  G.endTurn(g);
  assert.strictEqual(g.offices.mint.holder, 'p1');
});

test('spy evidence lets you press charges', () => {
  const g = mk(); const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  a.gold = 2000; b.gold = 2000; a.buildings.push({ id: 7, type: 'farm', level: 1, damaged: 0, workers: 4 });
  assert.ok(G.applyAction(g, 'p0', 'hireSpy', { targetId: 'p1' }).ok);
  g.rng = () => 0.9; // arson fails, not caught
  G.applyAction(g, 'p1', 'sabotage', { targetId: 'p0', buildingId: 7 });
  assert.strictEqual(a.spy.evidence.length, 1);
  assert.ok(G.applyAction(g, 'p0', 'pressCharges', { index: 0 }).ok);
  assert.ok(b.trial && b.trial.crime === 'arson');
});

test('church: confession clears sin, ranks need alms', () => {
  const g = mk(); const p = G.getPlayer(g, 'p0'); p.gold = 5000; p.sin = 4;
  assert.ok(G.applyAction(g, 'p0', 'confess').ok); assert.strictEqual(p.sin, 0);
  assert.strictEqual(G.applyAction(g, 'p0', 'churchRank').ok, false);
  p.totalDonated = 2000;
  assert.ok(G.applyAction(g, 'p0', 'churchRank').ok); assert.strictEqual(p.churchRank, 1);
});

test('letters can be answered; ambitions are dealt', () => {
  const g = mk(); const p = G.getPlayer(g, 'p0');
  assert.strictEqual(p.ambitions.length, 3);
  p.letters.push({ id: 500, kind: 'clerk', from: 'x', text: 'x', options: ['a', 'b'] });
  const gold = p.gold;
  assert.ok(G.applyAction(g, 'p0', 'answerLetter', { letterId: 500, option: 0 }).ok);
  assert.strictEqual(p.gold, gold + 150);
});

test('raids steal goods with a robber band', () => {
  const g = mk(); const a = G.getPlayer(g, 'p0'), b = G.getPlayer(g, 'p1');
  a.gold = 2000; b.warehouse.cloth = 40;
  assert.ok(G.applyAction(g, 'p0', 'hireBrigands', { count: 4 }).ok);
  g.rng = () => 0.4;
  assert.ok(G.applyAction(g, 'p0', 'raid', { targetId: 'p1' }).ok);
  assert.strictEqual(a.warehouse.cloth, 32);
});

test('suitors are always adults', () => {
  const g = mk();
  for (let t = 0; t < 60; t++) {
    g.turn = t;
    for (const s of G.viewFor(g, 'p0').me.suitors) assert.ok(s.age >= 17 && s.age <= 28, `age ${s.age}`);
  }
});
