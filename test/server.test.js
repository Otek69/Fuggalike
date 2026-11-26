'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3900 + Math.floor(Math.random() * 90);
let proc;
test.before(async () => {
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT } });
  await new Promise(r => proc.stdout.on('data', d => String(d).includes('running') && r()));
});
test.after(() => proc.kill());

function client(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws?name=${name}`);
  const c = { ws, msgs: [], last: {} };
  ws.on('message', d => { const m = JSON.parse(d); c.msgs.push(m); c.last[m.type] = m; });
  c.send = m => ws.send(JSON.stringify(m));
  c.until = (pred, ms = 3000) => new Promise((res, rej) => {
    const t0 = Date.now();
    (function poll() { const v = pred(c); if (v) return res(v); if (Date.now() - t0 > ms) return rej(new Error('timeout')); setTimeout(poll, 10); })();
  });
  return new Promise(r => ws.on('open', () => r(c)));
}

test('lobby flow, full game, leave mid-game', async () => {
  const a = await client('Alpha'), b = await client('Beta');
  a.send({ type: 'hello' }); b.send({ type: 'hello' });
  await a.until(c => c.last.welcome); await b.until(c => c.last.welcome);
  a.send({ type: 'createLobby', settings: { years: 3, turnSeconds: 600, maxPlayers: 3 } });
  const lob = (await a.until(c => c.last.lobby?.lobby && c.last.lobby)).lobby;
  await b.until(c => c.last.lobbies?.lobbies.some(l => l.id === lob.id));
  b.send({ type: 'joinLobby', code: lob.code.toLowerCase() });
  await a.until(c => c.last.lobby.lobby.members.length === 2);
  a.send({ type: 'addBot' });
  await a.until(c => c.last.lobby.lobby.members.length === 3);
  a.send({ type: 'startGame' });
  await a.until(c => c.last.error?.error.includes('Beta'));
  b.send({ type: 'setReady', ready: true });
  await a.until(c => c.last.lobby.lobby.members.find(m => m.name === 'Beta').ready);
  a.send({ type: 'startGame' });
  await a.until(c => c.last.game);
  // A full lobby rejects joins once started
  const c3 = await client('Gamma'); c3.send({ type: 'joinLobby', code: lob.code });
  await c3.until(c => c.last.error); c3.ws.close();

  a.send({ type: 'action', kind: 'build', args: { type: 'farm' } });
  const r = await a.until(c => c.last.actionResult);
  assert.ok(r.ok, r.error);
  // Play a few months together
  for (let i = 1; i <= 3; i++) {
    a.send({ type: 'endTurn' }); b.send({ type: 'endTurn' });
    await a.until(c => c.last.game.state.turn === i);
  }
  // Beta leaves; a steward bot takes the seat and Alpha plays alone.
  b.send({ type: 'leaveLobby' });
  await a.until(c => c.last.game.state.rivals.find(p => p.name === 'Beta').isBot);
  let turn = a.last.game.state.turn;
  while (a.last.game.state.status === 'playing') {
    a.send({ type: 'endTurn' });
    await a.until(c => c.last.game.state.turn > turn || c.last.game.state.status !== 'playing');
    turn = a.last.game.state.turn;
  }
  const st = a.last.game.state;
  assert.strictEqual(st.status, 'finished');
  assert.ok(st.winnerId);
  assert.strictEqual(st.me.gold !== undefined, true);
  a.ws.close(); b.ws.close();
});

test('reconnect with token restores the session', async () => {
  const a = await client('Delta'); a.send({ type: 'hello' });
  const w = await a.until(c => c.last.welcome);
  a.send({ type: 'createLobby', settings: {} });
  await a.until(c => c.last.lobby?.lobby);
  a.ws.close();
  const ws = new WebSocket(`ws://localhost:${PORT}/ws?token=${w.token}`);
  const got = await new Promise(res => { ws.on('open', () => ws.send(JSON.stringify({ type: 'hello' }))); ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'lobby') res(m); }); });
  assert.strictEqual(got.lobby.members[0].name, 'Delta');
  ws.close();
});
