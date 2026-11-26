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
let tab = store.get('lc-tab') || 'market';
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
      const prevTurn = game?.turn;
      game = m.state; deadline = m.deadline; readyIds = m.readyIds;
      route(); renderGame(firstGame || prevTurn !== game.turn);
      if (prevTurn !== undefined && prevTurn !== game.turn) toast(`A new month: ${game.date}`);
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
  const box = $('#toasts'); box.appendChild(d); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => d.remove(), 2800);
}

// ---------- Browser ----------
function renderLobbyList() {
  const el = $('#lobby-list');
  if (!lobbies.length) { el.innerHTML = '<p class="muted">No open lobbies yet. Create one!</p>'; return; }
  el.innerHTML = lobbies.map(l => `<div class="lobby-item"><div><b>${esc(l.name)}</b>
    <small>Host ${esc(l.host)} · ${l.players}/${l.max} houses · ${l.years} yrs · ${l.turnSeconds}s months</small></div>
    ${l.status === 'waiting' ? `<button data-join="${l.id}" ${l.players >= l.max ? 'disabled' : ''}>Join</button>` : '<span class="tag">In progress</span>'}</div>`).join('');
}
$('#lobby-list').addEventListener('click', e => { const id = e.target.dataset.join; if (id) send({ type: 'joinLobby', id }); });
$('#name-save').onclick = () => { me.name = $('#name-input').value.trim(); send({ type: 'setName', name: me.name }); toast('Name saved'); };
$('#code-join').onclick = () => send({ type: 'joinLobby', code: $('#code-input').value.trim() });
$('#create').onclick = () => {
  if ($('#name-input').value.trim() && $('#name-input').value.trim() !== me.name) $('#name-save').click();
  send({ type: 'createLobby', settings: { name: $('#c-name').value, maxPlayers: +$('#c-max').value, years: +$('#c-years').value,
    turnSeconds: +$('#c-turn').value, startGold: +$('#c-gold').value, private: $('#c-private').checked } });
};

// ---------- Lobby ----------
function renderLobby() {
  if (!lobby) return;
  const host = lobby.hostId === me.id;
  $('#l-name').textContent = lobby.name; $('#l-code').textContent = lobby.code;
  const st = lobby.settings;
  $('#l-settings').textContent = `${st.years} years · ${st.turnSeconds}s per month · ${st.startGold} fl to start · up to ${st.maxPlayers} houses${st.private ? ' · private' : ''}`;
  $('#l-members').innerHTML = lobby.members.map(m => `<li><span>${esc(m.name)}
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
const TABS = [['market', 'Market Square'], ['map', 'Trade Map'], ['office', 'Counting House'], ['society', 'Society'], ['standings', 'Standings']];
if (!TABS.some(t => t[0] === tab)) tab = 'market';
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
  let s = hash(seed + name); const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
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
    return `<div class="rival ${p.id === me.id ? 'me' : ''}">${face(p.id, p.head.name, p.head.age, 30)}<div><b>${i + 1}. ${esc(p.name)}</b>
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
  const P = { market, map, office, society, standings }[tab] || market;
  $('#panel').innerHTML = (game.me?.eliminated
    ? `<div class="sub"><h3>Your house has fallen</h3><p>House ${esc(game.me.name)} ${esc(game.me.eliminatedReason)}. You can still follow the game and chat.</p></div>` : '') + P();
}

// Delegated events in the panel
$('#panel').addEventListener('input', e => {
  const k = e.target.dataset.bind; if (!k) return;
  const [grp, key] = k.split('.');
  if (grp === 'qty') ui.qty[key] = e.target.value;
  else if (grp === 'cargo' || grp === 'buy') ui.caravan[grp][key] = e.target.value;
  else if (grp === 'cv') ui.caravan[key] = e.target.value;
  else ui[grp] = e.target.value;
});
$('#panel').addEventListener('change', e => {
  const b = e.target.dataset.bind;
  if (b === 'cv.dest') renderPanel();
  if (b === 'sabTarget') { ui.sabBuilding = ''; renderPanel(); }
});
$('#panel').addEventListener('click', e => {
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
    case 'marry': act('marry'); break;
    case 'watch': act('toggleWatchmen'); break;
    case 'sabotage': act('sabotage', { targetId: ui.sabTarget || '', buildingId: +(ui.sabBuilding || 0) }); break;
    case 'slander': act('slander', { targetId: ui.slTarget || '' }); break;
    case 'borrow': act('borrow', { amount: +ui.borrow || 0 }); break;
    case 'repay': act('repay', { amount: +ui.repay || 0 }); break;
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
  return `${ins ? ins + ' → ' : ''}${outs}/mo${d.harvest ? ' (×3 at harvest)' : ''} · wages ${d.wage * level}`;
}
function office() {
  const m = game.me, rep = m.report;
  const own = m.buildings.map(b => {
    const up = Math.round(S.BUILDINGS[b.type].cost * b.level * 0.8);
    return `<div class="bcard ${b.damaged ? 'damaged' : ''}"><img src="art/px/bld-${b.type}.png" alt="">
    <h4>${S.BUILDINGS[b.type].name} ${'★'.repeat(b.level)}</h4>
    <div class="meta">${bdesc(b.type, b.level)}${b.damaged ? `<br><b class="down">Burnt! Out of action for ${b.damaged} mo.</b>` : ''}</div>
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
      <span>Debt</span><span>${fmt(m.debt)}</span><span>Net worth</span><span>${fmt(m.netWorth)}</span></div>
      ${made ? `<h3>Production</h3><div class="kv">${made}</div>` : ''}
      <h3>Bank</h3><div class="muted" style="font-size:.85rem">1.5% interest a month · limit ${fmt(m.creditLimit)}</div>
      <div class="row"><input type="number" min="0" step="100" data-bind="borrow" value="${esc(ui.borrow ?? 500)}"><button class="small" data-act="borrow">Borrow</button></div>
      <div class="row"><input type="number" min="0" step="100" data-bind="repay" value="${esc(ui.repay ?? m.debt)}"><button class="small" data-act="repay" ${m.debt ? '' : 'disabled'}>Repay</button></div></div></div>
  <div class="sub" style="margin-top:12px"><h3>Your Estates (${m.buildings.length}/${S.MAX_BUILDINGS})</h3><div class="cards">${own}</div></div>
  <div class="sub" style="margin-top:12px"><h3>Build</h3><div class="cards">${shop}</div></div>`;
}

// ---- Society ----
function society() {
  const m = game.me, c = m.character, next = S.TITLES[m.title + 1];
  const ladder = S.TITLES.map((t, i) => `<tr class="${i === m.title ? 'up' : i < m.title ? '' : 'muted'}"><td>${i <= m.title ? '✔' : '·'} ${t.name}</td><td class="num">${fmt(t.prestige)}</td><td class="num">${fmt(t.cost)}</td></tr>`).join('');
  const spouseName = c.married ? (FEMALE.has(c.name) ? 'Spouse' : 'Wife') : '';
  const kids = c.children.map((k, i) => `<div class="person">${face(m.id + 'k' + i, k.name, k.age, 48)}<div>${esc(k.name)}</div><span class="age">${k.age}</span></div>`).join('');
  const rivals = game.rivals.filter(r => r.id !== me.id && !r.eliminated);
  const target = rivals.find(r => r.id === ui.sabTarget) || rivals[0];
  if (target && !rivals.some(r => r.id === ui.sabTarget)) { ui.sabTarget = target.id; ui.sabBuilding = ''; }
  if (!rivals.some(r => r.id === ui.slTarget) && rivals[0]) ui.slTarget = rivals[0].id;
  if (target && !ui.sabBuilding && target.buildings[0]) ui.sabBuilding = target.buildings[0].id;
  const opts = sel => rivals.map(r => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  const blds = target ? target.buildings.map(b => `<option value="${b.id}" ${String(b.id) === String(ui.sabBuilding) ? 'selected' : ''}>${S.BUILDINGS[b.type].name} ${'★'.repeat(b.level)}${b.damaged ? ' (burnt)' : ''}</option>`).join('') : '';
  return `<div class="split"><div class="scene"><img src="art/px/hall.png" alt="Council hall"></div>
    <div class="sub"><h3>Council</h3><div class="kv"><span>Mayor</span><span>${esc(game.rivals.find(r => r.id === game.mayorId)?.name || 'none')}</span>
      <span>Tax rate</span><span>${Math.round(game.taxRate * 100)}%</span><span>Your rank</span><span>${esc(m.titleName)}</span></div>
      <p class="muted" style="font-size:.85rem">Each January the council elects as Mayor the most prestigious house of Councilor rank or higher. The Mayor sets the December tax and keeps a quarter of what rival houses pay.</p>
      ${game.mayorId === me.id ? `<div class="row"><input type="number" min="2" max="10" data-bind="tax" value="${esc(ui.tax ?? Math.round(game.taxRate * 100))}">%<button class="small" data-act="tax">Set tax</button></div>` : ''}</div></div>
  <div class="split" style="margin-top:12px"><div class="sub"><h3>House ${esc(m.name)}, generation ${m.dynasty}</h3>
    <div class="tree"><div class="gen"><div class="person">${face(m.id, c.name, c.age, 64)}<div><b>${esc(c.name)}</b></div><span class="age">${c.age}</span> <small class="muted">Head</small></div>
      ${c.married ? `<div class="person">${face(m.id + 'sp', FEMALE.has(c.name) ? 'Jakob' : 'Anna', c.spouseAge, 64)}<div>${spouseName}</div><span class="age">${c.spouseAge}</span></div>` : ''}</div>
      ${kids ? `<div class="link"></div><div class="gen">${kids}</div>` : ''}</div>
    ${c.married ? '' : '<p style="text-align:center"><button class="primary" data-act="marry">Arrange a marriage (300 fl)</button></p>'}
    <p class="muted" style="font-size:.88rem">When the head of the house dies, the eldest child inherits. A house without children dies with its master. Plague makes death far more likely.</p></div>
    <div class="sub"><h3>Titles</h3><table><tr><th>Rank</th><th class="num">Prestige</th><th class="num">Fee</th></tr>${ladder}</table>
    ${next ? `<button class="primary wide" data-act="title" ${m.prestige < next.prestige || m.gold < next.cost ? 'disabled' : ''}>Purchase ${next.name}</button>` : ''}</div></div>
  <div class="cols2" style="margin-top:12px">
   <div class="sub"><h3>Influence</h3>
    <label>Alms to the Church (once a month; bigger gifts give less per florin)</label>
    <div class="row"><input type="number" min="50" data-bind="donate" value="${esc(ui.donate ?? 200)}"><button data-act="donate" ${m.canDonate ? '' : 'disabled'}>Donate</button></div>
    <label>Festival: 400 fl, 30 grain and 15 wine for +${25 + m.title * 5} prestige ${m.festivalIn ? `(ready in ${m.festivalIn} mo.)` : ''}</label>
    <button data-act="festival" ${m.festivalIn ? 'disabled' : ''}>Host a festival</button>
    <label>Family chapel: 6000 fl for +120 prestige, plus 3 every month</label>
    ${m.chapel ? '<span class="tag ok">Consecrated</span>' : '<button data-act="chapel">Endow chapel</button>'}
    <label>Loan to the Emperor: +1 prestige per 100 fl; repaid with 20% after 12 months, if he pays</label>
    <div class="row">${m.emperorLoan ? `<span>Outstanding: ${fmt(m.emperorLoan.amount)} fl</span>` : `<input type="number" min="1000" step="500" data-bind="emperor" value="${esc(ui.emperor ?? 1000)}"><button data-act="emperor">Lend</button>`}</div></div>
   <div class="sub"><h3>Intrigue</h3>
    <div class="row"><button data-act="watch">${m.watchmen ? 'Dismiss watchmen' : 'Hire watchmen (30 fl/mo)'}</button>${m.watchmen ? '<span class="tag ok">Guarded</span>' : ''}</div>
    ${rivals.length ? `<p class="muted" style="font-size:.85rem">One scheme a month. If your agents are caught, the whole city will know.</p>
    <div class="cols2 tight"><label>Rival <select data-bind="sabTarget">${opts(ui.sabTarget)}</select></label>
    <label>Building <select data-bind="sabBuilding">${blds || '<option value="">(none)</option>'}</select></label></div>
    <button data-act="sabotage" ${m.canIntrigue && blds ? '' : 'disabled'}>Hire arsonists (400 fl)</button>
    <label>Slander</label><div class="row"><select data-bind="slTarget">${opts(ui.slTarget)}</select><button data-act="slander" ${m.canIntrigue ? '' : 'disabled'}>Spread rumours (250 fl)</button></div>`
    : '<p class="muted">No rivals to scheme against.</p>'}</div></div>`;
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
    return `<tr><td>${i + 1}</td><td style="display:flex;gap:8px;align-items:center">${face(p.id, p.head.name, p.head.age, 26)}${esc(p.name)}</td><td>${esc(p.titleName)}</td><td class="num">${fmt(p.netWorth)}</td><td class="num">${fmt(p.prestige)}</td><td class="num"><b>${fmt(r.score)}</b></td></tr>`; }).join('');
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
