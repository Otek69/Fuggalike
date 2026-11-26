'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

let ws, S = null, me = { token: store.get('lc-token'), name: store.get('lc-name') || '', id: null };
let lobby = null, lobbies = [], game = null, deadline = null, readyIds = [];
let tab = store.get('lc-tab') || 'town';
const ui = { qty: {}, caravan: { dest: 'venice', guards: 1, cargo: {}, buy: {} } };
let retry = 0;

// ---------- Networking ----------
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const q = new URLSearchParams(); if (me.token) q.set('token', me.token); if (me.name) q.set('name', me.name);
  ws = new WebSocket(`${proto}://${location.host}/ws?${q}`);
  ws.onopen = () => { retry = 0; $('#conn').classList.add('hidden'); send({ type: 'hello', name: me.name }); };
  ws.onclose = () => {
    $('#conn').classList.remove('hidden');
    setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
  };
  ws.onmessage = e => onMessage(JSON.parse(e.data));
}
function send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); }
function act(kind, args = {}) { send({ type: 'action', kind, args }); }

function onMessage(m) {
  switch (m.type) {
    case 'welcome':
      me.token = m.token; me.id = m.playerId; me.name = m.name; S = m.static;
      store.set('lc-token', m.token); store.set('lc-name', m.name);
      $('#name-input').value = m.name;
      maybeAutoJoin(); route(); break;
    case 'lobbies': lobbies = m.lobbies; renderLobbyList(); route(); break;
    case 'lobby':
      lobby = m.lobby; if (!lobby) { game = null; }
      renderLobby(); route(); break;
    case 'chat':
      if (lobby) { lobby.chat.push(m.entry); renderChat(); } break;
    case 'game':
      const firstGame = !game;
      const prevTurn = game?.turn; const hadTrial = !!game?.me?.trial; const hadDuel = !!game?.me?.duel;
      game = m.state; deadline = m.deadline; readyIds = m.readyIds;
      route(); renderGame(firstGame || prevTurn !== game.turn);
      if (prevTurn !== undefined && prevTurn !== game.turn) toast(`A new month: ${game.date}`);
      if (game.me?.trial && !hadTrial) toast('You are summoned to court! See the notice at the top of the screen.', true);
      if (game.me?.duel && !hadDuel) toast(`${game.me.duel.fromName} challenges you to a duel!`, true);
      if (game.status === 'finished' && prevTurn !== undefined && !$('#modal').dataset.shownEnd) showEnd();
      break;
    case 'actionResult': toast(m.ok ? m.message : m.error, !m.ok); break;
    case 'error': toast(m.error, true); break;
  }
}

function maybeAutoJoin() {
  const code = new URLSearchParams(location.search).get('join');
  if (code && !lobby) { send({ type: 'joinLobby', code }); history.replaceState(null, '', location.pathname); }
}

function route() {
  const scr = game && lobby && lobby.status !== 'waiting' ? 'game' : lobby ? 'lobby' : 'browser';
  for (const s of ['browser', 'lobby', 'game']) $('#screen-' + s).classList.toggle('hidden', s !== scr);
}

function toast(text, err) {
  const d = document.createElement('div'); d.className = 'toast' + (err ? ' err' : ''); d.textContent = text;
  const box = $('#toasts'); box.appendChild(d); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => d.remove(), Math.max(2800, text.length * 45));
}

// ---------- Browser ----------
function renderLobbyList() {
  const el = $('#lobby-list');
  if (!lobbies.length) { el.innerHTML = '<p class="muted">No open lobbies yet. Create one!</p>'; return; }
  el.innerHTML = lobbies.map(l => `<div class="lobby-item"><div><b>${esc(l.name)}</b>
    <small>Host ${esc(l.host)} · ${l.players}/${l.max} houses · ${l.years} yrs · ${l.turnSeconds}s months · ${esc(l.difficulty)}</small></div>
    ${l.status === 'waiting' ? `<button data-join="${l.id}" ${l.players >= l.max ? 'disabled' : ''}>Join</button>` : '<span class="tag">In progress</span>'}</div>`).join('');
}
$('#lobby-list').addEventListener('click', e => { const id = e.target.dataset.join; if (id) send({ type: 'joinLobby', id }); });
$('#name-save').onclick = () => { me.name = $('#name-input').value.trim(); send({ type: 'setName', name: me.name }); toast('Name saved'); };
$('#code-join').onclick = () => send({ type: 'joinLobby', code: $('#code-input').value.trim() });
$('#create').onclick = () => {
  if ($('#name-input').value.trim() && $('#name-input').value.trim() !== me.name) $('#name-save').click();
  send({ type: 'createLobby', settings: { name: $('#c-name').value, maxPlayers: +$('#c-max').value, years: +$('#c-years').value,
    turnSeconds: +$('#c-turn').value, startGold: +$('#c-gold').value, private: $('#c-private').checked,
    difficulty: $('#c-diff').value, ambitions: $('#c-amb').checked } });
};

// ---------- Lobby ----------
function renderLobby() {
  if (!lobby) return;
  const host = lobby.hostId === me.id;
  $('#l-name').textContent = lobby.name; $('#l-code').textContent = lobby.code;
  const st = lobby.settings;
  $('#l-settings').textContent = `${st.years} years · ${st.turnSeconds}s per month · ${st.startGold} fl to start · ${st.difficulty} · ${st.ambitions ? 'ambitions' : 'no ambitions'} · up to ${st.maxPlayers} houses${st.private ? ' · private' : ''}`;
  const mine0 = lobby.members.find(m => m.id === me.id);
  $('#l-portraits').innerHTML = lobby.status === 'waiting' ? Array.from({ length: 8 }, (_, i) => `<button class="pbtn ${mine0?.portrait === i ? 'active' : ''}" data-portrait="${i}">${face(me.id + ':' + i, PORTRAIT_NAMES[i], 30, 40)}</button>`).join('') : '';
  $('#l-members').innerHTML = lobby.members.map(m => `<li><span style="display:flex;gap:8px;align-items:center">${face(m.id + ':' + (m.portrait || 0), PORTRAIT_NAMES[m.portrait || 0], 30, 28)}${esc(m.name)}
    ${m.id === lobby.hostId ? '<span class="tag">host</span>' : ''}${m.isBot ? '<span class="tag">AI</span>' : ''}
    ${!m.connected ? '<span class="tag red">offline</span>' : ''}</span>
    <span>${m.ready || m.isBot || m.id === lobby.hostId ? '<span class="tag ok">ready</span>' : '<span class="tag">not ready</span>'}
    ${host && m.id !== me.id ? `<button class="small ghost" data-kick="${m.id}">✕</button>` : ''}</span></li>`).join('');
  document.querySelectorAll('.host-only').forEach(b => b.classList.toggle('hidden', !host || lobby.status !== 'waiting'));
  const mine = lobby.members.find(m => m.id === me.id);
  $('#l-ready').classList.toggle('hidden', host || lobby.status !== 'waiting');
  $('#l-ready').textContent = mine?.ready ? 'Not ready' : 'Ready';
  renderChat();
}
function renderChat() {
  const html = (lobby?.chat || []).map(c => c.system ? `<div class="sys">${esc(c.text)}</div>` : `<div><b>${esc(c.from)}:</b> ${esc(c.text)}</div>`).join('');
  for (const id of ['#l-chat', '#g-chat']) { const el = $(id); const stick = el.scrollTop + el.clientHeight >= el.scrollHeight - 30; el.innerHTML = html; if (stick) el.scrollTop = el.scrollHeight; }
}
$('#l-members').addEventListener('click', e => { const id = e.target.dataset.kick; if (id) send({ type: 'kick', memberId: id }); });
const PORTRAIT_NAMES = ['Jakob', 'Anna', 'Ulrich', 'Barbara', 'Georg', 'Regina', 'Anton', 'Sibylla'];
$('#l-portraits').addEventListener('click', e => { const b = e.target.closest('[data-portrait]'); if (b) send({ type: 'setPortrait', portrait: +b.dataset.portrait }); });
$('#l-ready').onclick = () => { const m = lobby.members.find(x => x.id === me.id); send({ type: 'setReady', ready: !m?.ready }); };
$('#l-bot').onclick = () => send({ type: 'addBot' });
$('#l-start').onclick = () => send({ type: 'startGame' });
$('#l-leave').onclick = () => { send({ type: 'leaveLobby' }); };
$('#l-copy').onclick = () => {
  const link = `${location.origin}${location.pathname}?join=${lobby.code}`;
  navigator.clipboard?.writeText(link).then(() => toast('Invite link copied'), () => toast(link));
};
for (const [f, i] of [['#l-chat-form', '#l-chat-input'], ['#g-chat-form', '#g-chat-input']]) {
  $(f).onsubmit = e => { e.preventDefault(); const t = $(i).value.trim(); if (t) send({ type: 'chat', text: t }); $(i).value = ''; };
}

// ---------- Game ----------
const TABS = [['town', 'Augsburg'], ['market', 'Market Square'], ['map', 'Trade Map'], ['office', 'Counting House'], ['townhall', 'Town Hall'],
  ['church', 'Church'], ['home', 'Home'], ['tavern', 'Tavern'], ['alley', 'Back Alley'], ['standings', 'Standings']];
// Clickable areas on art/px/town.png (360x200), in percent: [tab, left, top, width, height, label]
const HOTSPOTS = [['map', 0, 25, 12.2, 54, 'City Gate'], ['church', 12.8, 0, 13.9, 79, 'Church'], ['townhall', 27.2, 13, 14.4, 66, 'Town Hall'],
  ['market', 42.2, 55, 16.7, 24, 'Market'], ['office', 59.4, 35, 13.3, 44, 'Counting House'], ['alley', 73, 43, 5, 36, 'Back Alley'],
  ['tavern', 78.3, 45, 11.7, 34, 'Tavern'], ['home', 90.5, 40, 9.5, 39, 'Home']];
if (!TABS.some(t => t[0] === tab)) tab = 'town';
function renderTabs() {
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${n}</button>`).join('');
  $('#g-screen-title').textContent = TABS.find(t => t[0] === tab)[1];
}
$('#tabs').addEventListener('click', e => { const k = e.target.dataset.tab; if (k) { tab = k; store.set('lc-tab', k); renderTabs(); renderPanel(); window.scrollTo(0, 0); } });

function goodImg(g) { return `<img class="gicon" src="art/good-${g}.svg" alt="">`; }
function spark(hist) {
  if (!hist || hist.length < 2) return '';
  const lo = Math.min(...hist), hi = Math.max(...hist), r = hi - lo || 1;
  const pts = hist.map((v, i) => `${(i / (hist.length - 1)) * 78 + 1},${20 - ((v - lo) / r) * 18}`).join(' ');
  const up = hist[hist.length - 1] >= hist[0];
  return `<svg class="spark" viewBox="0 0 80 22"><polyline points="${pts}" fill="none" stroke="${up ? 'var(--green)' : 'var(--red)'}" stroke-width="1.6"/></svg>`;
}
const isFocused = () => document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName) && $('#panel').contains(document.activeElement);

// ---- Procedural pixel portraits (seeded by name) ----
const FEMALE = new Set(['Anna', 'Barbara', 'Sibylla', 'Regina', 'Veronika', 'Ursula', 'Felicitas', 'Magdalena']);
const portraitCache = new Map();
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
function portrait(seed, name, age, px = 64) {
  const key = `${seed}|${name}|${Math.min(9, Math.floor(age / 8))}|${px}`;
  if (portraitCache.has(key)) return portraitCache.get(key);
  let s = hash(seed); const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
  const female = FEMALE.has(name), child = age < 14, old = age >= 50;
  const W = 24, H = 28, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const f = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  const skins = ['#e8b98f', '#d9a378', '#c88d62', '#f0c9a2'], skin = skins[Math.floor(r() * skins.length)];
  const hairs = ['#3a2416', '#6b4423', '#a0703a', '#1f1a16', '#8a5a2c'], hair = old ? (r() < .5 ? '#b8b0a4' : '#8f877c') : hairs[Math.floor(r() * hairs.length)];
  const cloths = ['#7a2420', '#2a4670', '#2f5a2a', '#4a2a5a', '#1e1e24', '#6a4a20'], cloth = cloths[Math.floor(r() * cloths.length)];
  const bgs = ['#3c5a3a', '#5a2e2a', '#2e3e5a', '#5a4a2a'];
  f(bgs[Math.floor(r() * bgs.length)], 0, 0, W, H);
  for (let i = 0; i < 40; i++) f('rgba(0,0,0,.12)', Math.floor(r() * W), Math.floor(r() * H), 1, 1);
  const top = child ? 9 : 6, fw = child ? 8 : 10, fx = (W - fw) / 2, fh = child ? 9 : 11;
  // body / clothes
  f(cloth, 3, top + fh + 1, W - 6, H); f('rgba(255,255,255,.12)', 3, top + fh + 1, W - 6, 1);
  if (female) f('#e9e2d0', fx + 1, top + fh + 1, fw - 2, 3); else { f('#e9e2d0', fx + 2, top + fh, fw - 4, 2); if (r() < .5) f('#c89a3a', fx + 3, top + fh + 3, fw - 6, 1); }
  if (!female && !child && r() < .6) { f('#5a3a20', 3, top + fh + 1, 3, H); f('#5a3a20', W - 6, top + fh + 1, 3, H); } // fur collar
  // neck/face
  f(skin, fx + 3, top + fh - 1, fw - 6, 3);
  f(skin, fx, top, fw, fh); f('rgba(0,0,0,.12)', fx + fw - 2, top, 2, fh);
  // eyes, nose, mouth
  f('#1a120b', fx + 2, top + 4, 2, 1); f('#1a120b', fx + fw - 4, top + 4, 2, 1);
  f('rgba(0,0,0,.25)', fx + fw / 2, top + 5, 1, 2); f('#8a3a2a', fx + 3, top + fh - 3, fw - 6, 1);
  if (old) { f('rgba(0,0,0,.18)', fx + 1, top + 2, fw - 2, 1); f('rgba(0,0,0,.15)', fx + 2, top + fh - 4, 1, 1); }
  // hair
  if (female) {
    f(hair, fx - 1, top - 1, fw + 2, 3); f(hair, fx - 2, top, 2, fh + 3); f(hair, fx + fw, top, 2, fh + 3);
    f('#e9e2d0', fx - 2, top - 3, fw + 4, 3); // coif
  } else {
    f(hair, fx - 1, top - 1, fw + 2, 2); f(hair, fx - 1, top, 1, 5); f(hair, fx + fw, top, 1, 5);
    if (!child && r() < .55) { f(hair, fx, top + fh - 4, fw, 4); f(skin, fx + 3, top + fh - 4, fw - 6, 1); f('#8a3a2a', fx + 3, top + fh - 3, fw - 6, 1); }
    // beret / cap
    const capc = r() < .5 ? '#1a1a1e' : cloth;
    if (!child && r() < .8) { f(capc, fx - 3, top - 3, fw + 6, 3); f(capc, fx - 1, top - 4, fw + 2, 1); f('rgba(255,255,255,.15)', fx - 3, top - 3, fw + 6, 1); }
  }
  const out = document.createElement('canvas'); out.width = px; out.height = Math.round(px * H / W);
  const o = out.getContext('2d'); o.imageSmoothingEnabled = false; o.drawImage(c, 0, 0, out.width, out.height);
  const url = out.toDataURL(); portraitCache.set(key, url); return url;
}
function face(seed, name, age, px = 64) { return `<img class="portrait" width="${px}" height="${Math.round(px * 28 / 24)}" src="${portrait(seed, name, age, px)}" alt="${esc(name)}">`; }

function renderGame(force) {
  if (!game) return;
  const m = game.me;
  $('#g-date').textContent = game.date;
  $('#g-gold').textContent = m ? fmt(m.gold) + ' fl' : '—';
  $('#g-prestige').textContent = m ? fmt(m.prestige) : '—';
  $('#g-title').textContent = m ? m.titleName + (m.mayor ? ' · Mayor' : '') : '—';
  const inv = m ? Object.values(m.warehouse).reduce((a, b) => a + b, 0) : 0;
  $('#g-ware').textContent = m ? `${inv}/${m.capacity}` : '—';
  const alive = game.rivals.filter(r => !r.eliminated && !r.isBot);
  $('#g-readies').textContent = `${readyIds.filter(id => alive.some(a => a.id === id)).length}/${alive.length} ready`;
  const amReady = readyIds.includes(me.id);
  $('#g-end').textContent = game.status !== 'playing' ? 'Game over' : amReady ? 'Waiting… (undo)' : 'End month';
  $('#g-end').disabled = game.status !== 'playing' || m?.eliminated;
  const EV = { plague: '☠ Plague', war: '⚔ War', bandits: '🗡 Robber knights' };
  $('#g-events').innerHTML = game.events.filter(e => EV[e.kind]).map(e => `<span class="ev">${EV[e.kind]} (${e.left} mo.)</span>`).join('');
  renderTabs();
  renderRivals(); renderLog(); renderChat();
  if (force || !isFocused()) renderPanel();
}
$('#g-end').onclick = () => send({ type: 'endTurn', ready: !readyIds.includes(me.id) });

setInterval(() => {
  if (!deadline || !game || game.status !== 'playing') { $('#g-timer').textContent = '—'; return; }
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  $('#g-timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 250);

function renderRivals() {
  $('#g-rivals').innerHTML = game.rankings.map((r, i) => {
    const p = game.rivals.find(x => x.id === r.id);
    return `<div class="rival ${p.id === me.id ? 'me' : ''}">${face(p.id + ':' + p.portrait, p.head.name, p.head.age, 30)}<div><b>${i + 1}. ${esc(p.name)}</b>
      ${p.isBot ? '<span class="tag">AI</span>' : ''}${p.mayor ? '<span class="tag ok">Mayor</span>' : ''}
      ${p.eliminated ? `<span class="tag red">${esc(p.eliminatedReason)}</span>` : readyIds.includes(p.id) && !p.isBot ? '<span class="tag ok">✓</span>' : ''}<br>
      <small>${esc(p.titleName)} · ${esc(p.head.name)}, ${p.head.age}</small></div>
      <div class="num"><b>${fmt(r.score)}</b></div></div>`;
  }).join('');
}
function renderLog() {
  $('#g-log').innerHTML = game.log.slice().reverse().map(l => `<div class="${l.to ? 'mine' : ''}"><span class="date">${esc(l.date)}</span>${esc(l.text)}</div>`).join('');
}

function renderPanel() {
  const P = { town, market, map, office, townhall, church, home, tavern, alley, standings }[tab] || town;
  $('#panel').innerHTML = courtBanner() + (game.me?.eliminated
    ? `<div class="sub"><h3>Your house has fallen</h3><p>House ${esc(game.me.name)} ${esc(game.me.eliminatedReason)}. You can still follow the game and chat.</p></div>` : '') + P();
}

// Delegated events in the panel
$('#panel').addEventListener('input', e => {
  const k = e.target.dataset.bind; if (!k) return;
  const [grp, key] = k.split('.');
  if (grp === 'qty') ui.qty[key] = e.target.value;
  else if (grp === 'cargo' || grp === 'buy') ui.caravan[grp][key] = e.target.value;
  else if (grp === 'cv') ui.caravan[key] = e.target.value;
  else ui[k] = e.target.value;
});
$('#panel').addEventListener('change', e => {
  if (e.target.dataset.workers) { act('setWorkers', { buildingId: +e.target.dataset.workers, workers: +e.target.value }); return; }
  if (e.target.dataset.instant === 'setWageLevel') { act('setWageLevel', { level: +e.target.value }); return; }
  const b = e.target.dataset.bind;
  if (b === 'cv.dest') renderPanel();
  if (b === 'sabTarget') { ui.sabBuilding = ''; renderPanel(); }
});
$('#panel').addEventListener('click', e => {
  const go = e.target.closest('[data-go]'); if (go) { tab = go.dataset.go; store.set('lc-tab', tab); renderTabs(); renderPanel(); window.scrollTo(0, 0); return; }
  const city = e.target.closest('[data-city]'); if (city) { ui.caravan.dest = city.dataset.city; renderPanel(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, arg = b.dataset.arg;
  const q = g => Math.max(0, Math.floor(+ui.qty[g] || 0));
  switch (a) {
    case 'buy': act('buy', { good: arg, qty: q(arg) }); break;
    case 'sell': act('sell', { good: arg, qty: q(arg) }); break;
    case 'sellAll': act('sell', { good: arg, qty: game.me.warehouse[arg] }); break;
    case 'build': act('build', { type: arg }); break;
    case 'upgrade': act('upgrade', { buildingId: +arg }); break;
    case 'demolish': if (confirm('Sell this building for half its value?')) act('demolish', { buildingId: +arg }); break;
    case 'expand': act('expandWarehouse'); break;
    case 'caravan': {
      const c = ui.caravan;
      act('sendCaravan', { dest: c.dest, guards: +c.guards || 0, cargo: c.cargo, buy: c.buy });
      ui.caravan.cargo = {}; ui.caravan.buy = {}; break;
    }
    case 'donate': act('donate', { amount: +ui.donate || 0 }); break;
    case 'festival': act('festival'); break;
    case 'chapel': act('buildChapel'); break;
    case 'title': act('buyTitle'); break;
    case 'emperor': act('lendEmperor', { amount: +ui.emperor || 0 }); break;
    case 'tax': act('setTax', { rate: (+ui.tax || 5) / 100 }); break;
    case 'marry': act('marry', { suitor: +arg }); break;
    case 'watch': act('toggleWatchmen'); break;
    case 'sabotage': act('sabotage', { targetId: ui.sabTarget || '', buildingId: +(ui.sabBuilding || 0) }); break;
    case 'slander': act('slander', { targetId: ui.slTarget || '' }); break;
    case 'borrow': act('borrow', { amount: +ui.borrow || 0 }); break;
    case 'repay': act('repay', { amount: +ui.repay || 0 }); break;
    case 'ambush': act('ambush', { targetId: ui.amTarget || '' }); break;
    case 'drinks': act('drinks'); break;
    case 'rumours': act('rumours', { targetId: ui.ruTarget || '' }); break;
    case 'trialBribe': case 'trialPlead': case 'trialAccept': case 'confess': case 'churchRank': case 'recallSpy': act(a); break;
    case 'letter': { const [id, o] = arg.split(':'); act('answerLetter', { letterId: +id, option: +o }); break; }
    case 'bid': act('bidOffice', { office: arg, amount: +(ui['bid.' + arg] ?? game.me.bids[arg] ?? 500) }); break;
    case 'bribe': act('bribeCouncil', { amount: +ui.bribe || 300 }); break;
    case 'match': act('arrangeMatch', { child: +arg }); break;
    case 'challenge': act('challenge', { targetId: ui.duTarget, weapon: ui.duWeapon || 'sword', stance: ui.duStance || 'balanced' }); break;
    case 'duelAccept': act('answerDuel', { accept: true, stance: arg }); break;
    case 'duelRefuse': act('answerDuel', { accept: false }); break;
    case 'hireBrig': act('hireBrigands', { count: +ui.brig || 3 }); break;
    case 'dismissBrig': act('dismissBrigands'); break;
    case 'raid': act('raid', { targetId: ui.rdTarget }); break;
    case 'hireSpy': act('hireSpy', { targetId: ui.spTarget }); break;
    case 'charges': act('pressCharges', { index: +arg }); break;
  }
});

function warehouseList(m) {
  return `<ul class="list">${Object.keys(S.GOODS).map(g => `<li>${goodImg(g)}${S.GOODS[g].name}<b>${m.warehouse[g]}</b></li>`).join('')}</ul>
    <div class="muted" style="margin-top:6px">${Object.values(m.warehouse).reduce((a, b) => a + b, 0)} / ${m.capacity} units</div>`;
}

// ---- Market Square ----
function market() {
  const m = game.me, mk = game.markets[S.HOME];
  const rows = Object.keys(S.GOODS).map(g => {
    const e = mk[g], h = e.history, ch = h.length > 1 ? (h[h.length - 1] - h[h.length - 2]) / h[h.length - 2] : 0;
    return `<tr><td>${goodImg(g)}${S.GOODS[g].name}</td>
      <td class="num">${e.buy.toFixed(1)}</td><td class="num">${e.sell.toFixed(1)}</td>
      <td class="num hide-sm ${ch > 0.005 ? 'up' : ch < -0.005 ? 'down' : ''}">${ch > 0 ? '▲' : ch < 0 ? '▼' : ''}${Math.abs(ch * 100).toFixed(0)}%</td>
      <td class="hide-sm">${spark(h)}</td><td class="num hide-sm">${e.stock}</td><td class="num"><b>${m.warehouse[g]}</b></td>
      <td style="white-space:nowrap"><input class="qty" type="number" min="0" data-bind="qty.${g}" value="${esc(ui.qty[g] ?? '')}" placeholder="0">
      <button class="small" data-act="buy" data-arg="${g}">Buy</button> <button class="small" data-act="sell" data-arg="${g}">Sell</button>
      <button class="small ghost" data-act="sellAll" data-arg="${g}" ${m.warehouse[g] ? '' : 'disabled'}>All</button></td></tr>`;
  }).join('');
  const hot = Object.keys(S.GOODS).map(g => [g, mk[g].sell / S.GOODS[g].base]).sort((a, b) => b[1] - a[1]);
  return `<div class="split"><div class="scene"><img src="art/px/market.png" alt="Augsburg market square"></div>
    <div class="sub"><h3>Your Warehouse</h3>${warehouseList(m)}</div></div>
    <div class="split" style="margin-top:12px"><div class="sub" style="overflow-x:auto"><h3>Augsburg Market</h3>
    <table><tr><th>Good</th><th class="num">Buy</th><th class="num">Sell</th><th class="num hide-sm">Δ</th><th class="hide-sm">3 years</th><th class="num hide-sm">Supply</th><th class="num">Yours</th><th>Trade</th></tr>${rows}</table></div>
    <div class="sub"><h3>Market Talk</h3><p class="muted">Selling dear:</p><ul class="list">${hot.slice(0, 3).map(([g, f]) => `<li>${goodImg(g)}${S.GOODS[g].name}<b class="up">${Math.round(f * 100)}%</b></li>`).join('')}</ul>
    <p class="muted">Selling cheap:</p><ul class="list">${hot.slice(-3).reverse().map(([g, f]) => `<li>${goodImg(g)}${S.GOODS[g].name}<b class="down">${Math.round(f * 100)}%</b></li>`).join('')}</ul>
    <p class="muted" style="font-size:.85rem">Percent of the usual price. Prices rise as you buy and fall as you sell.</p></div></div>`;
}

// ---- Trade Map ----
const GEO = { augsburg: [10.9, 48.4], venice: [12.3, 45.4], antwerp: [4.4, 51.2], lubeck: [10.7, 53.9], lyon: [4.8, 45.8] };
const proj = ([lo, la]) => [(lo + 6) / 26 * 320, (56 - la) / 20 * 240];
function map() {
  const m = game.me, c = ui.caravan, dest = c.dest;
  const H = proj(GEO.augsburg);
  const route = k => { const [x, y] = proj(GEO[k]); const mx = (H[0] + x) / 2 + (y - H[1]) * .15, my = (H[1] + y) / 2 - (x - H[0]) * .15; return { x, y, mx, my }; };
  const routes = Object.keys(GEO).filter(k => k !== S.HOME).map(k => { const r = route(k);
    return `<path d="M${H} Q${r.mx},${r.my} ${r.x},${r.y}" fill="none" stroke="${k === dest ? '#9b2c1f' : '#6b4423'}" stroke-width="${k === dest ? 2.2 : 1.2}" stroke-dasharray="4 3"/>`; }).join('');
  const wagons = m.caravans.map(cv => { const r = route(cv.dest), d = S.CITIES[cv.dest].dist;
    let t = 1 - cv.turnsLeft / d; if (cv.phase === 'back') t = 1 - t; t = Math.max(.08, Math.min(.92, t));
    const x = (1 - t) ** 2 * H[0] + 2 * (1 - t) * t * r.mx + t * t * r.x, y = (1 - t) ** 2 * H[1] + 2 * (1 - t) * t * r.my + t * t * r.y;
    return `<g transform="translate(${x - 7},${y - 8})"><path d="M1 8 Q7 -1 13 8 Z" fill="#f0e2c0" stroke="#22180f"/><rect x="0" y="8" width="14" height="3" fill="#7a4b26" stroke="#22180f" stroke-width=".6"/><circle cx="3" cy="12" r="1.8" fill="#22180f"/><circle cx="11" cy="12" r="1.8" fill="#22180f"/></g>`; }).join('');
  const cities = Object.keys(GEO).map(k => { const [x, y] = proj(GEO[k]); const home = k === S.HOME, sel = k === dest;
    return `<g class="city" data-city="${home ? '' : k}"><rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${home ? '#e8b94c' : sel ? '#9b2c1f' : '#2a4670'}" stroke="#22180f" stroke-width="1.2"/>
      <text x="${x + 7}" y="${y + 3}" font-family="Pixelify Sans, sans-serif" font-size="10" fill="#2a1a0e" stroke="#e9d3a0" stroke-width="2.5" paint-order="stroke">${S.CITIES[k].name}</text></g>`; }).join('');
  const list = m.caravans.map(cv => `<li>🐴 ${S.CITIES[cv.dest].name}<b>${cv.phase === 'out' ? '→' : '←'} ${cv.turnsLeft} mo.</b></li>`).join('');
  const rows = Object.keys(S.GOODS).map(g => `<tr><td>${goodImg(g)}${S.GOODS[g].name}</td><td class="num">${m.warehouse[g]}</td>
    <td class="num">${game.markets[dest][g].sell.toFixed(1)}</td><td><input class="qty" type="number" min="0" max="${m.warehouse[g]}" data-bind="cargo.${g}" value="${esc(c.cargo[g] ?? '')}" placeholder="0"></td>
    <td class="num">${game.markets[dest][g].buy.toFixed(1)}</td><td><input class="qty" type="number" min="0" data-bind="buy.${g}" value="${esc(c.buy[g] ?? '')}" placeholder="0"></td></tr>`).join('');
  const cityGoods = Object.keys(S.GOODS).map(g => { const v = game.markets[dest][g].sell / game.markets[S.HOME][g].sell;
    return `<li>${goodImg(g)}${S.GOODS[g].name}<b class="${v > 1.15 ? 'up' : v < .87 ? 'down' : ''}">${game.markets[dest][g].sell.toFixed(1)}</b></li>`; }).join('');
  return `<div class="split3">
    <div class="sub"><h3>${S.CITIES[dest].name}</h3><p class="muted" style="margin:0 0 6px">${S.CITIES[dest].dist} months from Augsburg. Green means it sells dearer than at home.</p><ul class="list">${cityGoods}</ul></div>
    <div class="map-wrap"><img src="art/px/map.png" alt="Map of Europe"><svg viewBox="0 0 320 240">${routes}${wagons}${cities}</svg></div>
    <div class="sub"><h3>Caravans (${m.caravans.length}/3)</h3>${list ? `<ul class="list">${list}</ul>` : '<p class="muted">None on the road.</p>'}
      <p class="muted" style="font-size:.85rem">Click a city on the map to choose where to send a caravan.</p></div></div>
  <div class="sub" style="margin-top:12px;overflow-x:auto"><h3>Outfit a caravan to ${S.CITIES[dest].name}</h3>
  <div class="cols2 tight"><label>Destination <select data-bind="cv.dest">${Object.keys(S.CITIES).filter(x => x !== S.HOME).map(x => `<option value="${x}" ${x === dest ? 'selected' : ''}>${S.CITIES[x].name} (${S.CITIES[x].dist} months each way)</option>`).join('')}</select></label>
  <label>Guards (40 fl each; fewer robberies) <input type="number" min="0" max="5" data-bind="cv.guards" value="${esc(c.guards)}"></label></div>
  <table><tr><th>Good</th><th class="num">Have</th><th class="num">Sells there</th><th>Send</th><th class="num">Costs there</th><th>Bring back</th></tr>${rows}</table>
  <p class="muted">Cargo is sold on arrival, and return goods are paid for from your purse at that time. A caravan carries up to 200 units. Hiring costs 100 fl plus guards.</p>
  <button class="primary" data-act="caravan" ${m.caravans.length >= 3 ? 'disabled' : ''}>Send caravan</button></div>`;
}

// ---- Counting House ----
function bdesc(t, level = 1) {
  const d = S.BUILDINGS[t], mult = 1 + 0.6 * (level - 1);
  const ins = Object.entries(d.in || {}).map(([g, q]) => `${Math.round(q * mult)} ${S.GOODS[g].name}`).join(', ');
  const outs = Object.entries(d.out).map(([g, q]) => `${Math.floor(q * mult)} ${S.GOODS[g].name}`).join(', ');
  return `${ins ? ins + ' → ' : ''}${outs}/mo at full staff${d.harvest ? ' (×3 at harvest)' : ''} · wages ${d.wage * level}`;
}
function lettersPanel(m) {
  if (!m.letters.length) return '<p class="muted">No letters this month.</p>';
  return m.letters.map(l => `<div class="letter"><b>From ${esc(l.from)}</b><p>“${esc(l.text)}”</p>
    <div class="row">${l.options.map((o, i) => `<button class="small" data-act="letter" data-arg="${l.id}:${i}">${esc(o)}</button>`).join('')}</div></div>`).join('');
}
function office() {
  const m = game.me, rep = m.report;
  const own = m.buildingsFull.map(b => {
    const up = Math.round(S.BUILDINGS[b.type].cost * b.level * 0.8);
    return `<div class="bcard ${b.damaged ? 'damaged' : ''}"><img src="art/px/bld-${b.type}.png" alt="">
    <h4>${S.BUILDINGS[b.type].name} ${'★'.repeat(b.level)}</h4>
    <div class="meta">${bdesc(b.type, b.level)}${b.damaged ? `<br><b class="down">Burnt! Out of action for ${b.damaged} mo.</b>` : ''}</div>
    <label class="workers">Workers <b>${b.workers}/${b.cap}</b><input type="range" min="0" max="${b.cap}" value="${b.workers}" data-workers="${b.id}"></label>
    <div class="row">${b.level < S.MAX_LEVEL ? `<button class="small" data-act="upgrade" data-arg="${b.id}" ${m.gold < up ? 'disabled' : ''}>Expand ${fmt(up)}</button>` : ''}
    <button class="small ghost" data-act="demolish" data-arg="${b.id}">Sell</button></div></div>`;
  }).join('') || '<p class="muted">You own no estates yet. Build your first one below.</p>';
  const shop = Object.keys(S.BUILDINGS).map(t => `<div class="bcard"><img src="art/px/bld-${t}.png" alt=""><h4>${S.BUILDINGS[t].name}</h4>
    <div class="meta">${bdesc(t)}</div><div class="row"><button class="small" data-act="build" data-arg="${t}" ${m.gold < S.BUILDINGS[t].cost || m.buildings.length >= S.MAX_BUILDINGS ? 'disabled' : ''}>Build ${fmt(S.BUILDINGS[t].cost)}</button></div></div>`).join('');
  const made = Object.entries(rep.made).map(([g, q]) => `<span>${S.GOODS[g].name}</span><span>+${q}</span>`).join('');
  return `<div class="split3">
    <div class="sub"><h3>Warehouse</h3>${warehouseList(m)}<button class="small wide" data-act="expand" ${m.gold < 600 * m.warehouseLevel ? 'disabled' : ''}>Expand +300 (${fmt(600 * m.warehouseLevel)} fl)</button></div>
    <div class="scene"><img src="art/px/office.png" alt="Counting house"></div>
    <div class="sub"><h3>Financials</h3><div class="kv">
      <span>Cash</span><span>${fmt(m.gold)}</span>
      <span>Last month</span><span class="${m.lastDelta >= 0 ? 'up' : 'down'}">${m.lastDelta >= 0 ? '+' : ''}${fmt(m.lastDelta)}</span>
      <span>Wages</span><span class="down">−${fmt(rep.wages)}</span>
      ${rep.watch ? `<span>Watchmen</span><span class="down">−${rep.watch}</span>` : ''}
      ${m.brigands ? `<span>Brigands</span><span class="down">−${m.brigands * 25}</span>` : ''}
      <span>Debt</span><span>${fmt(m.debt)}</span><span>Net worth</span><span>${fmt(m.netWorth)}</span></div>
      ${made ? `<h3>Production</h3><div class="kv">${made}</div>` : ''}
      <h3>Wage policy</h3><select data-bind="wage" data-instant="setWageLevel">${[[0.8, 'Low: 85% output, strikes'], [1, 'Fair'], [1.25, 'Generous: 112% output']].map(([v, t]) => `<option value="${v}" ${m.wageLevel === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <h3>Bank</h3><div class="muted" style="font-size:.85rem">1.5% interest a month · limit ${fmt(m.creditLimit)}</div>
      <div class="row"><input type="number" min="0" step="100" data-bind="borrow" value="${esc(ui.borrow ?? 500)}"><button class="small" data-act="borrow">Borrow</button></div>
      <div class="row"><input type="number" min="0" step="100" data-bind="repay" value="${esc(ui.repay ?? m.debt)}"><button class="small" data-act="repay" ${m.debt ? '' : 'disabled'}>Repay</button></div>
      <p class="muted" style="font-size:.8rem">The game is saved automatically every month.</p></div></div>
  <div class="sub" style="margin-top:12px" id="letters"><h3>✉ Letters</h3>${lettersPanel(m)}</div>
  <div class="sub" style="margin-top:12px"><h3>Your Estates (${m.buildings.length}/${S.MAX_BUILDINGS})</h3><div class="cards">${own}</div></div>
  <div class="sub" style="margin-top:12px"><h3>Build</h3><div class="cards">${shop}</div></div>`;
}

// ---- Town hub & rooms ----
function scene(img, alt, side = '') {
  return side ? `<div class="split"><div class="scene"><img src="art/px/${img}" alt="${alt}"></div>${side}</div>` : `<div class="scene"><img src="art/px/${img}" alt="${alt}"></div>`;
}
function courtBanner() {
  const m = game.me; if (!m) return '';
  let html = '';
  const tr = m.trial;
  if (tr) html += `<div class="sub court"><h3>⚖ Summons to court</h3><p>You stand accused of <b>${esc(tr.crime)}</b>. If convicted: a fine of up to ${fmt(tr.fine)} fl and −${tr.prestige} prestige.
    The court sits at the end of ${tr.turn === undefined || tr.turn === game.turn ? 'next month' : 'this month'}. If you do nothing, you'll be tried in your absence.</p>
    <div class="row"><button data-act="trialBribe">Bribe the judge (${fmt(Math.round(tr.fine * 0.6))} fl, risky)</button>
    <button data-act="trialPlead">Plead innocence (${Math.round((0.3 + Math.min(0.3, m.prestige / 2000)) * 100)}% chance)</button>
    <button data-act="trialAccept">Accept the verdict (less disgrace)</button></div></div>`;
  if (m.duel) html += `<div class="sub court"><h3>⚔ A challenge!</h3><p><b>${esc(m.duel.fromName)}</b> challenges you to a duel with <b>${esc(S.WEAPONS[m.duel.weapon].name)}</b>. Refusing costs 25 prestige; the winner gains 40. The loser may die of their wounds.</p>
    <p class="muted" style="font-size:.85rem">Choose a stance. Aggressive beats balanced, balanced beats defensive, and defensive beats aggressive. Youth helps.</p>
    <div class="row">${S.STANCES.map(st => `<button data-act="duelAccept" data-arg="${st}">Fight (${st})</button>`).join('')}<button class="ghost" data-act="duelRefuse">Refuse</button></div></div>`;
  if (m.letters.length && tab !== 'office') html += `<div class="sub notice">✉ You have ${m.letters.length} unanswered letter${m.letters.length > 1 ? 's' : ''}. <button class="small" data-go="office">Read</button></div>`;
  return html;
}
function town() {
  const spots = HOTSPOTS.map(([t, l, tp, w, h, label]) => `<button class="hot" data-go="${t}" style="left:${l}%;top:${tp}%;width:${w}%;height:${h}%" aria-label="${label}"><span>${label}</span></button>`).join('');
  const m = game.me;
  const tips = [];
  if (!m.buildings.length) tips.push('Visit the <b>Counting House</b> to build your first estate.');
  if (!m.character.married) tips.push('Without an heir, your house dies with you. Look for a spouse in the <b>Tavern</b>.');
  if (m.caravans.length === 0 && Object.values(m.warehouse).some(v => v > 30)) tips.push('Your warehouse is filling up. Send a caravan from the <b>City Gate</b>.');
  if (S.TITLES[m.title + 1] && m.prestige >= S.TITLES[m.title + 1].prestige) tips.push(`You have enough prestige to become <b>${S.TITLES[m.title + 1].name}</b>. Go to the <b>Town Hall</b>.`);
  if (game.month === 11 && m.title >= 1) tips.push('It is December: the city offices are being auctioned in the <b>Town Hall</b>.');
  if (m.sin >= 5) tips.push('Your sins weigh on you. Confess in the <b>Church</b> before the preacher names you.');
  return `<div class="hub scene"><img src="art/px/town.png" alt="The streets of Augsburg">${spots}</div>
    <div class="cols2" style="margin-top:12px"><div class="sub"><h3>Steward's advice</h3>${tips.length ? `<ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul>` : '<p class="muted">Your affairs are in order, my lord.</p>'}</div>
    <div class="sub"><h3>${esc(m.name)}</h3><div class="kv"><span>Head of house</span><span>${esc(m.character.name)}, ${m.character.age}</span><span>Estates</span><span>${m.buildings.length}</span>
    <span>Caravans</span><span>${m.caravans.length}/3</span><span>Net worth</span><span>${fmt(m.netWorth)} fl</span><span>Score</span><span>${fmt(m.score)}</span>
    <span>Offices</span><span>${m.offices.map(o => S.OFFICES[o].name).join(', ') || 'none'}</span></div></div></div>`;
}
function rivalsOf() { return game.rivals.filter(r => r.id !== me.id && !r.eliminated); }
function opts(list, sel) { return list.map(r => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join(''); }
function pick(key, list) { if (!list.some(r => r.id === ui[key]) && list[0]) ui[key] = list[0].id; return ui[key]; }

function townhall() {
  const m = game.me, next = S.TITLES[m.title + 1], dec = game.month === 11;
  const ladder = S.TITLES.map((t, i) => `<tr class="${i === m.title ? 'up' : i < m.title ? '' : 'muted'}"><td>${i <= m.title ? '✔' : '·'} ${t.name}</td><td class="num">${fmt(t.prestige)}</td><td class="num">${fmt(t.cost)}</td></tr>`).join('');
  const offices = Object.entries(S.OFFICES).map(([k, o]) => `<tr><td><b>${o.name}</b><br><small class="muted">${o.desc}</small></td><td>${esc(game.offices[k]?.holderName || 'vacant')}</td>
    <td>${dec ? (m.title >= o.minTitle ? `<div class="row" style="margin:0"><input class="qty" type="number" min="200" step="100" data-bind="bid.${k}" value="${esc(ui['bid.' + k] ?? m.bids[k] ?? 500)}"><button class="small" data-act="bid" data-arg="${k}">${m.bids[k] ? 'Raise bid' : 'Bid'}</button></div>${m.bids[k] ? `<small class="muted">Your bid: ${fmt(m.bids[k])}</small>` : ''}` : '<small class="muted">Guild Master or higher</small>') : '<small class="muted">Auction in December</small>'}</td></tr>`).join('');
  return scene('hall.png', 'Council hall', `<div class="sub"><h3>Council</h3><div class="kv"><span>Mayor</span><span>${esc(game.rivals.find(r => r.id === game.mayorId)?.name || 'none')}</span>
      <span>Tax rate</span><span>${Math.round(game.taxRate * 100)}%</span><span>Your rank</span><span>${esc(m.titleName)}</span></div>
      <p class="muted" style="font-size:.85rem">Each January the council elects the Mayor from houses of Councilor rank or higher. Votes go by prestige, and by gold quietly given. The Mayor sets the December tax and keeps a quarter of what rival houses pay.</p>
      ${game.mayorId === me.id ? `<div class="row"><input type="number" min="2" max="10" data-bind="tax" value="${esc(ui.tax ?? Math.round(game.taxRate * 100))}">%<button class="small" data-act="tax">Set tax</button></div>` : ''}
      ${m.title >= 2 ? `<label>Buy councilors' votes before January (${fmt(m.electionBribes)} fl spent this year)</label><div class="row"><input type="number" min="100" step="100" data-bind="bribe" value="${esc(ui.bribe ?? 300)}"><button class="small" data-act="bribe">Bribe</button></div>` : ''}</div>`) +
  `<div class="sub" style="margin-top:12px;overflow-x:auto"><h3>🔨 City Offices</h3><p class="muted">Offices are sold each December by sealed bid and held for a year. The highest bidder who can pay wins.</p>
   <table><tr><th>Office</th><th>Holder</th><th>Bid</th></tr>${offices}</table></div>
  <div class="cols2" style="margin-top:12px"><div class="sub"><h3>Titles</h3><table><tr><th>Rank</th><th class="num">Prestige</th><th class="num">Fee</th></tr>${ladder}</table>
    ${next ? `<button class="primary wide" data-act="title" ${m.prestige < next.prestige || m.gold < next.cost ? 'disabled' : ''}>Purchase ${next.name}</button>` : ''}</div>
    <div class="sub"><h3>Imperial Loans</h3><p class="muted">Lend to the Emperor: +1 prestige per 100 fl. He promises 20% interest after 12 months, but emperors do not always pay.</p>
    <div class="row">${m.emperorLoan ? `<span>Outstanding: ${fmt(m.emperorLoan.amount)} fl</span>` : `<input type="number" min="1000" step="500" data-bind="emperor" value="${esc(ui.emperor ?? 1000)}"><button data-act="emperor">Lend</button>`}</div></div></div>`;
}
function church() {
  const m = game.me, next = S.CHURCH_RANKS[m.churchRank + 1];
  const ranks = S.CHURCH_RANKS.map((r, i) => `<tr class="${i === m.churchRank ? 'up' : i < m.churchRank ? '' : 'muted'}"><td>${i <= m.churchRank ? '✔' : '·'} ${r.name}</td><td class="num">${r.donated ? fmt(r.donated) : '—'}</td><td class="num">${r.fee ? fmt(r.fee) : '—'}</td><td class="num">${r.monthly ? '+' + r.monthly : ''}</td></tr>`).join('');
  const kids = m.character.children.map((k, i) => ({ k, i })).filter(({ k }) => k.age >= 16 && !k.married);
  const sinTxt = m.sin === 0 ? 'Clean' : m.sin < 5 ? 'Troubled' : m.sin < 8 ? 'Heavy' : 'Damned';
  return scene('church.png', 'Church interior', `<div class="sub"><h3>The Parish</h3>
    <label>Alms (once a month; bigger gifts give less per florin). Lifetime alms: ${fmt(m.totalDonated)} fl</label>
    <div class="row"><input type="number" min="50" data-bind="donate" value="${esc(ui.donate ?? 200)}"><button data-act="donate" ${m.canDonate ? '' : 'disabled'}>Donate</button></div>
    <label>Confession. Your conscience: <b class="${m.sin >= 5 ? 'down' : ''}">${sinTxt} (${m.sin})</b></label>
    <button data-act="confess" ${m.sin ? '' : 'disabled'}>Confess and do penance (${30 * m.sin} fl)</button>
    <p class="muted" style="font-size:.82rem">Schemes, bribes and duels stain your soul. With a heavy conscience, preachers may denounce you, and the Church will not honour you.</p>
    <label>Family chapel: 6000 fl for +120 prestige, plus 3 every month</label>
    ${m.chapel ? '<span class="tag ok">Consecrated</span>' : '<button data-act="chapel">Endow chapel</button>'}</div>`) +
  `<div class="cols2" style="margin-top:12px"><div class="sub"><h3>Church Ranks</h3><table><tr><th>Rank</th><th class="num">Lifetime alms</th><th class="num">Fee</th><th class="num">Prestige/mo</th></tr>${ranks}</table>
    ${next ? `<button class="primary wide" data-act="churchRank">Apply to become ${next.name}${next.title ? ` (needs ${S.TITLES[next.title].name})` : ''}</button>` : ''}</div>
    <div class="sub"><h3>Weddings</h3>${kids.length ? kids.map(({ k, i }) => `<div class="row">${esc(k.name)} (${k.age}) <button class="small" data-act="match" data-arg="${i}">Arrange a match (${fmt(400 + m.title * 400)} fl, +${15 + m.title * 10} prestige)</button></div>`).join('')
      : '<p class="muted">You have no unmarried children of age 16 or older. Married children still inherit, and do so with a spouse.</p>'}</div></div>`;
}
function home() {
  const m = game.me, c = m.character, st = m.stats;
  const kids = c.children.map((k, i) => `<div class="person">${face(m.id + 'k' + i, k.name, k.age, 48)}<div>${esc(k.name)}${k.married ? ' 💍' : ''}</div><span class="age">${k.age}</span></div>`).join('');
  const lineage = (m.lineage || []).map(l => `<tr><td>${l.gen}</td><td>${face(m.id + ':' + m.portrait + 'g' + l.gen, l.name, l.died, 26)}</td><td>${esc(l.name)}</td><td>died ${esc(l.cause)}, aged ${l.died}, in ${l.year}</td></tr>`).join('');
  const prod = Object.entries(st.produced).map(([g, q]) => `<span>${S.GOODS[g].name} produced</span><span>${fmt(q)}</span>`).join('');
  return scene('home.png', 'Your home') + `<div class="sub" style="margin-top:12px"><h3>House ${esc(m.name)}, generation ${m.dynasty}</h3>
    <div class="tree"><div class="gen"><div class="person">${face(m.id + ':' + m.portrait, c.name, c.age, 64)}<div><b>${esc(c.name)}</b></div><span class="age">${c.age}</span> <small class="muted">Head</small></div>
      ${c.married ? `<div class="person">${face(m.id + 'sp', c.spouseName || (FEMALE.has(c.name) ? 'Jakob' : 'Anna'), c.spouseAge, 64)}<div>${esc(c.spouseName || 'Spouse')}</div><span class="age">${c.spouseAge}</span></div>` : ''}</div>
      ${kids ? `<div class="link"></div><div class="gen">${kids}</div>` : ''}</div>
    ${c.married ? '' : '<p style="text-align:center" class="muted">You are unmarried. Look for a match in the Tavern.</p>'}</div>
  <div class="cols2" style="margin-top:12px">
    <div class="sub"><h3>📜 Study: Ambitions</h3>${m.ambitions.length ? `<ul class="list">${m.ambitions.map(a => `<li>${a.done ? '✔' : '☐'} ${esc(a.text)}${a.done ? '<b class="up">done</b>' : '<b class="muted">+80</b>'}</li>`).join('')}</ul>` : '<p class="muted">Ambitions are off in this game.</p>'}
      <h3>Lineage</h3>${lineage ? `<table>${lineage}</table>` : '<p class="muted">You are the founder of your house.</p>'}</div>
    <div class="sub"><h3>Ledgers</h3><div class="kv">${prod}<span>Market sales</span><span>${fmt(st.sold)} fl</span><span>Market purchases</span><span>${fmt(st.bought)} fl</span>
      <span>Caravans sent</span><span>${st.caravans}</span><span>Cities traded with</span><span>${Object.keys(st.visited).map(c => S.CITIES[c].name).join(', ') || 'none'}</span>
      <span>Schemes</span><span>${st.crimes}</span><span>Duels won/lost</span><span>${st.duelsWon}/${st.duelsLost}</span><span>Letters answered</span><span>${st.lettersAnswered}</span>
      <span>Highest net worth</span><span>${fmt(st.maxWorth)} fl</span></div></div></div>`;
}
function tavern() {
  const m = game.me, rv = rivalsOf();
  pick('ruTarget', rv); pick('duTarget', rv);
  const suitors = m.suitors.map((s, i) => `<div class="suitor">${face('suitor' + game.turn + i, s.name, s.age, 44)}<div><b>${esc(s.name)}</b>, ${s.age}, ${esc(s.desc)}<br>
    <small class="muted">Wedding ${s.cost} fl${s.dowry ? ` · dowry +${s.dowry} fl` : ''} · +${s.prestige} prestige${s.minTitle ? ` · needs ${S.TITLES[s.minTitle].name}` : ''}</small></div>
    <button class="small" data-act="marry" data-arg="${i}" ${m.title < s.minTitle ? 'disabled' : ''}>Propose</button></div>`).join('');
  return scene('tavern.png', 'The tavern', `<div class="sub"><h3>The Golden Tankard</h3>
    <label>Stand the house a round (80 fl, +4 prestige, once a month)</label><button data-act="drinks" ${m.canDrinks ? '' : 'disabled'}>Buy a round</button>
    <label>Festival: 400 fl, 30 grain and 15 wine for +${25 + m.title * 5} prestige ${m.festivalIn ? `(ready in ${m.festivalIn} mo.)` : ''}</label>
    <button data-act="festival" ${m.festivalIn ? 'disabled' : ''}>Host a festival</button>
    <label>Loose tongues: for 40 fl, hear how a rival house stands</label>
    ${rv.length ? `<div class="row"><select data-bind="ruTarget">${opts(rv, ui.ruTarget)}</select><button data-act="rumours">Listen</button></div>` : ''}</div>`) +
  `<div class="cols2" style="margin-top:12px">
   <div class="sub"><h3>💐 Courtship</h3>${m.character.married ? `<p class="muted">You are married to ${esc(m.character.spouseName || 'your spouse')}.</p>` : `<p class="muted">New suitors appear every month.</p>${suitors}`}</div>
   <div class="sub"><h3>⚔ Affairs of Honour</h3>${m.myChallenge ? `<p>Your challenge to <b>${esc(m.myChallenge)}</b> awaits an answer.</p>` : rv.length ? `
     <p class="muted" style="font-size:.85rem">Insult a rival head of house in public and demand satisfaction. If they refuse, they lose 25 prestige. The winner gains 40, and the loser may die.</p>
     <div class="cols2 tight"><label>Rival <select data-bind="duTarget">${opts(rv, ui.duTarget)}</select></label>
     <label>Weapons <select data-bind="duWeapon"><option value="sword" ${ui.duWeapon !== 'pistol' ? 'selected' : ''}>Swords (6% fatal)</option><option value="pistol" ${ui.duWeapon === 'pistol' ? 'selected' : ''}>Pistols (15% fatal, more luck)</option></select></label></div>
     <label>Your stance <select data-bind="duStance">${S.STANCES.map(s => `<option ${ui.duStance === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
     <button class="primary" data-act="challenge">Throw down the gauntlet</button>` : '<p class="muted">No rivals.</p>'}</div></div>`;
}
function alley() {
  const m = game.me, rv = rivalsOf();
  pick('sabTarget', rv); pick('slTarget', rv); pick('amTarget', rv); pick('rdTarget', rv); pick('spTarget', rv);
  const target = rv.find(r => r.id === ui.sabTarget);
  if (target && !target.buildings.some(b => String(b.id) === String(ui.sabBuilding))) ui.sabBuilding = target.buildings[0]?.id || '';
  const blds = target ? target.buildings.map(b => `<option value="${b.id}" ${String(b.id) === String(ui.sabBuilding) ? 'selected' : ''}>${S.BUILDINGS[b.type].name} ${'★'.repeat(b.level)}${b.damaged ? ' (burnt)' : ''}</option>`).join('') : '';
  const can = m.canIntrigue ? '' : 'disabled';
  const spy = m.spy ? `<p>Your spy watches <b>${esc(m.spy.target)}</b> (${m.spy.monthsLeft} months left). Reports arrive in your messages each month.</p>
    ${m.spy.evidence.length ? `<table>${m.spy.evidence.map(e => `<tr><td>${esc(e.crime)} against ${esc(e.victim || '?')}</td><td>${e.used ? '<span class="tag">used</span>' : `<button class="small" data-act="charges" data-arg="${e.i}">Press charges (100 fl)</button>`}</td></tr>`).join('')}</table>` : '<p class="muted">No evidence yet.</p>'}
    <button class="small ghost" data-act="recallSpy">Recall spy</button>`
    : rv.length ? `<p class="muted" style="font-size:.85rem">For 300 fl, a clerk in a rival's counting house reports their affairs for 6 months, and records any schemes they hatch so you can take them to court.</p>
    <div class="row"><select data-bind="spTarget">${opts(rv, ui.spTarget)}</select><button data-act="hireSpy">Plant a spy</button></div>` : '';
  return scene('alley.png', 'A dark alley', `<div class="sub"><h3>Protection</h3><p class="muted">Watchmen cost 30 fl a month and make arson and burglary far less likely to succeed against you.</p>
    <button data-act="watch">${m.watchmen ? 'Dismiss watchmen' : 'Hire watchmen'}</button> ${m.watchmen ? '<span class="tag ok">Guarded</span>' : ''}
    <p class="muted" style="font-size:.85rem">One scheme a month. Agents who are caught land you in court.${m.canIntrigue ? '' : ' <b>You have already schemed this month.</b>'}</p></div>`) +
  (rv.length ? `<div class="cols2" style="margin-top:12px">
    <div class="sub"><h3>🕵 Spies</h3>${spy}</div>
    <div class="sub"><h3>🗡 Your Robber Band: ${m.brigands} men</h3><p class="muted" style="font-size:.85rem">60 fl to recruit each man, 25 fl a month in upkeep. The watch may break the band up and name you.</p>
      <div class="row"><input class="qty" type="number" min="1" max="10" data-bind="brig" value="${esc(ui.brig ?? 3)}"><button class="small" data-act="hireBrig">Recruit</button>${m.brigands ? '<button class="small ghost" data-act="dismissBrig">Disband</button>' : ''}</div>
      <label>Ambush a laden caravan (needs 2+ men)</label><div class="row"><select data-bind="amTarget">${rv.map(r => `<option value="${r.id}" ${r.id === ui.amTarget ? 'selected' : ''}>${esc(r.name)} (${r.caravans} on the road)</option>`).join('')}</select><button data-act="ambush" ${m.brigands >= 2 ? can : 'disabled'}>Ambush</button></div>
      <label>Raid a warehouse (needs 3+ men)</label><div class="row"><select data-bind="rdTarget">${opts(rv, ui.rdTarget)}</select><button data-act="raid" ${m.brigands >= 3 ? can : 'disabled'}>Raid</button></div></div>
    <div class="sub"><h3>🔥 Arson (400 fl)</h3><div class="cols2 tight"><label>Rival <select data-bind="sabTarget">${opts(rv, ui.sabTarget)}</select></label>
      <label>Building <select data-bind="sabBuilding">${blds || '<option value="">(none)</option>'}</select></label></div>
      <button data-act="sabotage" ${blds ? can : 'disabled'}>Hire arsonists</button></div>
    <div class="sub"><h3>🗣 Slander (250 fl)</h3><div class="row"><select data-bind="slTarget">${opts(rv, ui.slTarget)}</select><button data-act="slander" ${can}>Spread rumours</button></div></div></div>`
    : '<div class="sub" style="margin-top:12px"><p class="muted">No rivals to scheme against.</p></div>');
}

// ---- Standings ----
function standings() {
  const series = game.rivals.filter(r => r.worthHistory.length > 1);
  const all = series.flatMap(r => r.worthHistory); const lo = Math.min(0, ...all), hi = Math.max(1, ...all);
  const COL = ['#e0705e', '#5c8fc4', '#7fcf6a', '#e8b94c', '#c08a5a', '#b48ad0', '#5ac0c0', '#ccc'];
  const W = 600, H = 220;
  const lines = series.map((r, i) => { const h = r.worthHistory; const pts = h.map((v, j) => `${(j / (h.length - 1)) * (W - 20) + 10},${H - 10 - ((v - lo) / (hi - lo)) * (H - 20)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${COL[i % COL.length]}" stroke-width="${r.id === me.id ? 3.5 : 2}"/>`; }).join('');
  const legend = series.map((r, i) => `<span style="color:${COL[i % COL.length]}">■</span> ${esc(r.name)}`).join(' &nbsp; ');
  const rows = game.rankings.map((r, i) => { const p = game.rivals.find(x => x.id === r.id);
    return `<tr><td>${i + 1}</td><td style="display:flex;gap:8px;align-items:center">${face(p.id + ':' + p.portrait, p.head.name, p.head.age, 26)}${esc(p.name)}</td><td>${esc(p.titleName)}</td><td class="num">${fmt(p.netWorth)}</td><td class="num">${fmt(p.prestige)}</td><td class="num"><b>${fmt(r.score)}</b></td></tr>`; }).join('');
  return `<div class="sub"><h3>Net worth over the last 5 years</h3><svg viewBox="0 0 ${W} ${H}" style="width:100%;background:rgba(0,0,0,.3)">${lines}</svg><p>${legend}</p></div>
  <div class="sub" style="margin-top:12px;overflow-x:auto"><h3>Standings</h3><p class="muted">Score = net worth + 15 × prestige + 2000 × rank. The game ends in ${game.endYear}, or sooner when a house becomes Count Palatine.</p>
  <table><tr><th>#</th><th>House</th><th>Rank</th><th class="num">Net worth</th><th class="num">Prestige</th><th class="num">Score</th></tr>${rows}</table></div>`;
}

function showEnd() {
  const w = game.rivals.find(r => r.id === game.winnerId);
  $('#modal').dataset.shownEnd = '1';
  $('#modal-body').innerHTML = `<h2>${w?.id === me.id ? 'Your house triumphs!' : 'The age has ended'}</h2>
    <p>${w ? `House <b>${esc(w.name)}</b> is the greatest of its age.` : ''}</p>
    <table>${game.rankings.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td class="num">${fmt(r.score)}</td></tr>`).join('')}</table>
    <div class="row"><button id="end-close">Review the board</button><button class="primary" id="end-leave">Back to lobbies</button></div>`;
  $('#modal').classList.remove('hidden');
  $('#end-close').onclick = () => $('#modal').classList.add('hidden');
  $('#end-leave').onclick = () => { $('#modal').classList.add('hidden'); delete $('#modal').dataset.shownEnd; game = null; send({ type: 'leaveLobby' }); };
}

$('#name-input').value = me.name;
route();
connect();
})();
