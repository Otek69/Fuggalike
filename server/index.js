'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const G = require('./game');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const SAVE_FILE = path.join(DATA_DIR, 'state.json');
const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

// ---------- HTTP (static files) ----------
const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (url === '/') url = '/index.html';
  const file = path.normalize(path.join(PUBLIC, url));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// ---------- State ----------
const sessions = new Map(); // token -> session
const lobbies = new Map();  // id -> lobby
const id = (n = 6) => crypto.randomBytes(n).toString('hex');
const code = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('');
const BOT_NAMES = ['Welser', 'Höchstetter', 'Paumgartner', 'Imhof', 'Gossembrot', 'Rehlinger', 'Manlich', 'Herwart'];

function clean(s, max = 24) { return String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max); }
function send(ws, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

function lobbySummary(l) {
  return { id: l.id, name: l.name, host: l.members.find(m => m.id === l.hostId)?.name,
    players: l.members.length, max: l.settings.maxPlayers, status: l.status,
    years: l.settings.years, turnSeconds: l.settings.turnSeconds, private: l.settings.private,
    difficulty: l.settings.difficulty, ambitions: l.settings.ambitions };
}
function lobbyView(l) {
  return { ...lobbySummary(l), code: l.code, hostId: l.hostId, settings: l.settings,
    members: l.members.map(m => ({ id: m.id, name: m.name, isBot: m.isBot, ready: m.ready, portrait: m.portrait || 0,
      connected: m.isBot || !!sessions.get(m.token)?.ws })),
    chat: l.chat.slice(-60) };
}
function broadcastLobbyList() {
  const list = [...lobbies.values()].filter(l => !l.settings.private).map(lobbySummary);
  for (const s of sessions.values()) if (!s.lobbyId) send(s.ws, { type: 'lobbies', lobbies: list });
}
function broadcastLobby(l) {
  for (const m of l.members) if (!m.isBot) send(sessions.get(m.token)?.ws, { type: 'lobby', lobby: lobbyView(l) });
}
function broadcastGame(l) {
  if (!l.game) return;
  for (const m of l.members) {
    if (m.isBot) continue;
    send(sessions.get(m.token)?.ws, { type: 'game', state: G.viewFor(l.game, m.id), deadline: l.deadline,
      readyIds: l.game.players.filter(p => p.ready).map(p => p.id) });
  }
}
function lobbyChat(l, from, text, system = false) {
  const entry = { from, text: clean(text, 300), system, at: Date.now() };
  l.chat.push(entry); if (l.chat.length > 200) l.chat.shift();
  for (const m of l.members) if (!m.isBot) send(sessions.get(m.token)?.ws, { type: 'chat', entry });
}

function leaveLobby(s, reason) {
  const l = lobbies.get(s.lobbyId); s.lobbyId = null;
  if (!l) return;
  const m = l.members.find(x => x.token === s.token);
  if (l.status === 'waiting') {
    l.members = l.members.filter(x => x.token !== s.token);
    if (m) lobbyChat(l, null, `${m.name} ${reason || 'left'}.`, true);
  } else if (m) {
    // In a running game the seat stays; a bot takes over.
    m.isBot = true; m.token = null;
    const p = G.getPlayer(l.game, m.id); if (p) p.isBot = true;
    lobbyChat(l, null, `${m.name} left; a steward runs the house now.`, true);
  }
  const humans = l.members.filter(x => !x.isBot);
  if (!humans.length) return closeLobby(l);
  if (l.hostId === m?.id) l.hostId = humans[0].id;
  broadcastLobby(l); maybeAdvance(l); broadcastLobbyList();
}
function closeLobby(l) { clearInterval(l.timer); lobbies.delete(l.id); broadcastLobbyList(); }

// ---------- Game loop ----------
function startGame(l) {
  l.status = 'playing';
  l.game = G.createGame({ id: l.id, years: l.settings.years, startGold: l.settings.startGold,
    difficulty: l.settings.difficulty, ambitions: l.settings.ambitions,
    players: l.members.map(m => ({ id: m.id, name: m.name, isBot: m.isBot, portrait: m.portrait || 0 })) });
  for (const p of l.game.players) if (p.isBot) G.botAct(l.game, p);
  l.deadline = Date.now() + l.settings.turnSeconds * 1000;
  startTimer(l);
  lobbyChat(l, null, 'The game has begun. Good fortune!', true);
  saveSoon();
  broadcastLobby(l); broadcastGame(l); broadcastLobbyList();
}
function startTimer(l) { clearInterval(l.timer); l.timer = setInterval(() => { if (Date.now() >= l.deadline) advance(l); }, 500); }
function maybeAdvance(l) {
  if (!l.game || l.game.status !== 'playing') return;
  const waiting = l.game.players.filter(p => {
    if (p.eliminated || p.isBot) return false;
    const m = l.members.find(x => x.id === p.id);
    return !!sessions.get(m?.token)?.ws && !p.ready;
  });
  if (!waiting.length) advance(l);
  else broadcastGame(l);
}
function advance(l) {
  const g = l.game; if (!g || g.status !== 'playing') return;
  G.endTurn(g);
  if (g.status === 'playing') {
    for (const p of g.players) if (p.isBot) G.botAct(g, p);
    l.deadline = Date.now() + l.settings.turnSeconds * 1000;
  } else {
    clearInterval(l.timer); l.status = 'finished'; l.deadline = null;
    const w = G.getPlayer(g, g.winnerId);
    lobbyChat(l, null, `Game over — ${w ? w.name + ' wins!' : 'no winner.'}`, true);
    broadcastLobby(l); broadcastLobbyList();
  }
  broadcastGame(l);
  saveSoon();
}

// ---------- WebSocket protocol ----------
const handlers = {
  hello(s, msg) {
    // Already bound by connection handler; this updates the name.
    if (msg.name) s.name = clean(msg.name) || s.name;
    send(s.ws, { type: 'welcome', token: s.token, playerId: s.id, name: s.name, static: G.STATIC });
    const l = lobbies.get(s.lobbyId);
    if (l) { broadcastLobby(l); broadcastGame(l); } else handlers.listLobbies(s);
  },
  setName(s, msg) { s.name = clean(msg.name) || s.name; send(s.ws, { type: 'welcome', token: s.token, playerId: s.id, name: s.name, static: G.STATIC }); },
  listLobbies(s) {
    send(s.ws, { type: 'lobbies', lobbies: [...lobbies.values()].filter(l => !l.settings.private).map(lobbySummary) });
  },
  createLobby(s, msg) {
    if (s.lobbyId) leaveLobby(s);
    const st = msg.settings || {};
    const l = {
      id: id(4), code: code(), name: clean(st.name, 32) || `${s.name}'s counting house`, hostId: s.id,
      settings: {
        maxPlayers: Math.min(8, Math.max(1, Number(st.maxPlayers) || 4)),
        years: Math.min(60, Math.max(3, Number(st.years) || 20)),
        turnSeconds: Math.min(600, Math.max(15, Number(st.turnSeconds) || 90)),
        startGold: Math.min(10000, Math.max(500, Number(st.startGold) || 2000)),
        private: !!st.private,
        difficulty: ['easy', 'normal', 'hard'].includes(st.difficulty) ? st.difficulty : 'normal',
        ambitions: st.ambitions !== false,
      },
      members: [], chat: [], status: 'waiting', game: null, timer: null, deadline: null,
    };
    lobbies.set(l.id, l);
    joinLobby(s, l);
  },
  joinLobby(s, msg) {
    const l = msg.code
      ? [...lobbies.values()].find(x => x.code === clean(msg.code, 8).toUpperCase())
      : lobbies.get(msg.id);
    if (!l) return send(s.ws, { type: 'error', error: 'That lobby no longer exists.' });
    if (l.status !== 'waiting') return send(s.ws, { type: 'error', error: 'That game has already started.' });
    if (l.members.length >= l.settings.maxPlayers) return send(s.ws, { type: 'error', error: 'The lobby is full.' });
    if (s.lobbyId && s.lobbyId !== l.id) leaveLobby(s);
    joinLobby(s, l);
  },
  leaveLobby(s) { leaveLobby(s); handlers.listLobbies(s); send(s.ws, { type: 'lobby', lobby: null }); },
  chat(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l || !clean(msg.text, 300)) return;
    const now = Date.now(); if (now - (s.lastChat || 0) < 400) return; s.lastChat = now;
    lobbyChat(l, s.name, msg.text);
  },
  setReady(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l || l.status !== 'waiting') return;
    const m = l.members.find(x => x.token === s.token); if (m) m.ready = !!msg.ready;
    broadcastLobby(l);
  },
  updateSettings(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l || l.hostId !== s.id || l.status !== 'waiting') return;
    const st = msg.settings || {};
    if (st.years) l.settings.years = Math.min(60, Math.max(3, Number(st.years)));
    if (st.turnSeconds) l.settings.turnSeconds = Math.min(600, Math.max(15, Number(st.turnSeconds)));
    if (st.maxPlayers) l.settings.maxPlayers = Math.min(8, Math.max(l.members.length, Number(st.maxPlayers)));
    if (st.startGold) l.settings.startGold = Math.min(10000, Math.max(500, Number(st.startGold)));
    if ('private' in st) l.settings.private = !!st.private;
    if (['easy', 'normal', 'hard'].includes(st.difficulty)) l.settings.difficulty = st.difficulty;
    if ('ambitions' in st) l.settings.ambitions = !!st.ambitions;
    broadcastLobby(l); broadcastLobbyList();
  },
  setPortrait(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l || l.status !== 'waiting') return;
    const m = l.members.find(x => x.token === s.token); if (!m) return;
    m.portrait = Math.max(0, Math.min(7, Math.floor(Number(msg.portrait) || 0)));
    broadcastLobby(l);
  },
  addBot(s) {
    const l = lobbies.get(s.lobbyId); if (!l || l.hostId !== s.id || l.status !== 'waiting') return;
    if (l.members.length >= l.settings.maxPlayers) return send(s.ws, { type: 'error', error: 'The lobby is full.' });
    const used = new Set(l.members.map(m => m.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || 'Steward ' + l.members.length;
    l.members.push({ id: 'bot-' + id(3), name, isBot: true, ready: true, token: null, portrait: crypto.randomInt(8) });
    broadcastLobby(l); broadcastLobbyList();
  },
  kick(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l || l.hostId !== s.id || l.status !== 'waiting') return;
    const m = l.members.find(x => x.id === msg.memberId); if (!m || m.id === s.id) return;
    l.members = l.members.filter(x => x !== m);
    if (!m.isBot) {
      const ts = sessions.get(m.token);
      if (ts) { ts.lobbyId = null; send(ts.ws, { type: 'lobby', lobby: null }); send(ts.ws, { type: 'error', error: 'You were removed from the lobby.' }); handlers.listLobbies(ts); }
    }
    lobbyChat(l, null, `${m.name} was removed.`, true);
    broadcastLobby(l); broadcastLobbyList();
  },
  startGame(s) {
    const l = lobbies.get(s.lobbyId); if (!l || l.hostId !== s.id || l.status !== 'waiting') return;
    const notReady = l.members.filter(m => !m.isBot && !m.ready && m.id !== s.id);
    if (notReady.length) return send(s.ws, { type: 'error', error: `Waiting for ${notReady.map(m => m.name).join(', ')} to be ready.` });
    startGame(l);
  },
  action(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l?.game) return;
    const r = G.applyAction(l.game, s.id, String(msg.kind), msg.args);
    send(s.ws, { type: 'actionResult', ...r, reqId: msg.reqId });
    broadcastGame(l);
  },
  endTurn(s, msg) {
    const l = lobbies.get(s.lobbyId); if (!l?.game) return;
    const p = G.getPlayer(l.game, s.id); if (!p || p.eliminated) return;
    p.ready = msg.ready !== false;
    maybeAdvance(l);
  },
};

function joinLobby(s, l) {
  s.lobbyId = l.id;
  l.members.push({ id: s.id, name: s.name, isBot: false, ready: false, token: s.token });
  lobbyChat(l, null, `${s.name} joined.`, true);
  broadcastLobby(l); broadcastLobbyList();
}

const wss = new WebSocketServer({ server, maxPayload: 32 * 1024 });
wss.on('connection', (ws, req) => {
  const params = new URL(req.url, 'http://x').searchParams;
  let s = sessions.get(params.get('token'));
  if (s) { if (s.ws && s.ws !== ws) s.ws.close(4000, 'Opened elsewhere'); s.ws = ws; }
  else {
    const token = id(16);
    s = { token, id: 'p-' + id(4), name: clean(params.get('name')) || 'Merchant ' + crypto.randomInt(100, 999), ws, lobbyId: null };
    sessions.set(token, s);
  }
  s.lastSeen = Date.now();
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    const h = handlers[msg?.type];
    if (!h) return;
    try { h(s, msg); } catch (e) { console.error(e); send(ws, { type: 'error', error: 'Server error.' }); }
  });
  ws.on('close', () => {
    if (s.ws !== ws) return;
    s.ws = null; s.lastSeen = Date.now();
    const l = lobbies.get(s.lobbyId);
    if (l) { broadcastLobby(l); maybeAdvance(l); }
  });
});

// Drop sessions that have been offline for 15 minutes.
setInterval(() => {
  const now = Date.now();
  for (const [t, s] of sessions) {
    if (!s.ws && now - s.lastSeen > 15 * 60 * 1000) {
      if (s.lobbyId) leaveLobby(s, 'timed out');
      sessions.delete(t);
    }
  }
}, 60 * 1000);

// ---------- Persistence: everything is saved so a restart doesn't lose games ----------
let saveTimer = null;
function saveSoon() { if (!saveTimer) saveTimer = setTimeout(saveNow, 1000); }
function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  try {
    const data = {
      version: 1, savedAt: Date.now(),
      sessions: [...sessions.values()].map(s => ({ token: s.token, id: s.id, name: s.name, lobbyId: s.lobbyId })),
      lobbies: [...lobbies.values()].map(l => ({ ...l, timer: null, game: l.game ? { ...l.game, rng: null } : null })),
    };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SAVE_FILE + '.tmp', JSON.stringify(data));
    fs.renameSync(SAVE_FILE + '.tmp', SAVE_FILE);
  } catch (e) { console.error('save failed:', e.message); }
}
function load() {
  let data; try { data = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8')); } catch { return; }
  for (const s of data.sessions || []) sessions.set(s.token, { ...s, ws: null, lastSeen: Date.now() });
  for (const l of data.lobbies || []) {
    if (l.game) l.game.rng = Math.random;
    lobbies.set(l.id, l);
    if (l.status === 'playing') { l.deadline = Date.now() + l.settings.turnSeconds * 1000; startTimer(l); }
  }
  console.log(`Restored ${lobbies.size} lobbies and ${sessions.size} sessions from ${SAVE_FILE}`);
}
load();
setInterval(saveNow, 30 * 1000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { saveNow(); process.exit(0); });

server.listen(PORT, () => console.log(`Ledger & Crown running at http://localhost:${PORT}`));
module.exports = server;
