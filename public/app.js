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
const TABS = [['market', 'Market'], ['estates', 'Estates'], ['caravans', 'Caravans'], ['townhall', 'Town Hall'],
  ['family', 'Family'], ['intrigue', 'Intrigue'], ['bank', 'Bank'], ['standings', 'Standings']];
function renderTabs() {
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${n}</button>`).join('');
}
$('#tabs').addEventListener('click', e => { const k = e.target.dataset.tab; if (k) { tab = k; store.set('lc-tab', k); renderTabs(); renderPanel(); } });

function goodImg(g) { return `<img class="gicon" src="art/good-${g}.svg" alt="">`; }
function spark(hist) {
  if (!hist || hist.length < 2) return '';
  const lo = Math.min(...hist), hi = Math.max(...hist), r = hi - lo || 1;
  const pts = hist.map((v, i) => `${(i / (hist.length - 1)) * 88 + 1},${24 - ((v - lo) / r) * 22}`).join(' ');
  const up = hist[hist.length - 1] >= hist[0];
  return `<svg class="spark" viewBox="0 0 90 26"><polyline points="${pts}" fill="none" stroke="${up ? 'var(--good)' : 'var(--bad)'}" stroke-width="1.6"/></svg>`;
}
const isFocused = () => document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName) && $('#panel').contains(document.activeElement);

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
  const EV = { plague: '☠ Plague', war: '⚔ War', bandits: '🗡 Bandits on the roads' };
  $('#g-events').innerHTML = game.events.filter(e => EV[e.kind]).map(e => `<span class="ev">${EV[e.kind]} (${e.left} mo.)</span>`).join('');
  renderTabs();
  renderRivals(); renderLog(); renderChat();
  if (force || !isFocused()) renderPanel();
}
$('#g-end').onclick = () => send({ type: 'endTurn', ready: !readyIds.includes(me.id) });

setInterval(() => {
  if (!deadline || !game || game.status !== 'playing') { $('#g-timer').textContent = ''; return; }
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  $('#g-timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 250);

function renderRivals() {
  $('#g-rivals').innerHTML = game.rankings.map((r, i) => {
    const p = game.rivals.find(x => x.id === r.id);
    return `<div class="rival ${p.id === me.id ? 'me' : ''}"><div><b>${i + 1}. ${esc(p.name)}</b>
      ${p.isBot ? '<span class="tag">AI</span>' : ''}${p.mayor ? '<span class="tag ok">Mayor</span>' : ''}
      ${p.eliminated ? `<span class="tag red">${esc(p.eliminatedReason)}</span>` : readyIds.includes(p.id) && !p.isBot ? '<span class="tag ok">✓</span>' : ''}<br>
      <small>${esc(p.titleName)} · ${esc(p.head.name)}, ${p.head.age} · ${p.buildings.length} estates</small></div>
      <div class="num"><b>${fmt(r.score)}</b><br><small>${fmt(p.prestige)} pr.</small></div></div>`;
  }).join('');
}
function renderLog() {
  const el = $('#g-log');
  el.innerHTML = game.log.slice().reverse().map(l => `<div class="${l.to ? 'mine' : ''}"><span class="date">${esc(l.date)}</span>${esc(l.text)}</div>`).join('');
}

function renderPanel() {
  const P = { market, estates, caravans, townhall, family, intrigue, bank, standings }[tab] || market;
  $('#panel').innerHTML = game.me?.eliminated
    ? `<div class="card"><h2>Your house has fallen</h2><p>House ${esc(game.me.name)} ${esc(game.me.eliminatedReason)}. You can still watch the chronicle and chat.</p></div>` + P()
    : P();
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
$('#panel').addEventListener('change', e => { if (e.target.dataset.bind === 'cv.dest') renderPanel(); });
$('#panel').addEventListener('click', e => {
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
$('#panel').addEventListener('change', e => { if (e.target.dataset.bind === 'sabTarget') { ui.sabBuilding = ''; renderPanel(); } });

function market() {
  const m = game.me, mk = game.markets[S.HOME];
  const rows = Object.keys(S.GOODS).map(g => {
    const e = mk[g], h = e.history, ch = h.length > 1 ? (h[h.length - 1] - h[h.length - 2]) / h[h.length - 2] : 0;
    return `<tr><td>${goodImg(g)}${S.GOODS[g].name}</td>
      <td class="num">${e.buy.toFixed(1)}</td><td class="num">${e.sell.toFixed(1)}</td>
      <td class="num hide-sm ${ch > 0.005 ? 'up' : ch < -0.005 ? 'down' : ''}">${ch > 0 ? '▲' : ch < 0 ? '▼' : ''}${Math.abs(ch * 100).toFixed(0)}%</td>
      <td class="hide-sm">${spark(h)}</td><td class="num hide-sm">${e.stock}</td><td class="num"><b>${m.warehouse[g]}</b></td>
      <td><input class="qty" type="number" min="0" data-bind="qty.${g}" value="${esc(ui.qty[g] ?? '')}" placeholder="0">
      <button class="small" data-act="buy" data-arg="${g}">Buy</button> <button class="small" data-act="sell" data-arg="${g}">Sell</button>
      <button class="small ghost" data-act="sellAll" data-arg="${g}" ${m.warehouse[g] ? '' : 'disabled'}>All</button></td></tr>`;
  }).join('');
  return `<div class="card"><h2>Augsburg market</h2><p class="muted">Prices rise as you buy and fall as you sell. Seasons, wars and harvests move them too.</p>
  <div style="overflow-x:auto"><table><tr><th>Good</th><th class="num">Buy</th><th class="num">Sell</th><th class="num hide-sm">Δ</th><th class="hide-sm">3 yrs</th><th class="num hide-sm">Supply</th><th class="num">Yours</th><th>Trade</th></tr>${rows}</table></div></div>
  <div class="card"><h3>Foreign markets (sell price)</h3><div style="overflow-x:auto"><table><tr><th>Good</th>${Object.keys(S.CITIES).map(c => `<th class="num">${S.CITIES[c].name}</th>`).join('')}</tr>
  ${Object.keys(S.GOODS).map(g => { const vals = Object.keys(S.CITIES).map(c => game.markets[c][g].sell); const mx = Math.max(...vals), mn = Math.min(...vals);
    return `<tr><td>${goodImg(g)}${S.GOODS[g].name}</td>${vals.map(v => `<td class="num ${v === mx ? 'up' : v === mn ? 'down' : ''}">${v.toFixed(1)}</td>`).join('')}</tr>`; }).join('')}</table></div></div>`;
}

function bdesc(t, level = 1) {
  const d = S.BUILDINGS[t], mult = 1 + 0.6 * (level - 1);
  const ins = Object.entries(d.in || {}).map(([g, q]) => `${Math.round(q * mult)} ${S.GOODS[g].name}`).join(', ');
  const outs = Object.entries(d.out).map(([g, q]) => `${Math.floor(q * mult)} ${S.GOODS[g].name}`).join(', ');
  return `${ins ? ins + ' → ' : ''}${outs}/mo${d.harvest ? ' (×3 at harvest, ½ otherwise)' : ''} · wages ${d.wage * level}`;
}
function estates() {
  const m = game.me;
  const own = m.buildings.map(b => {
    const up = Math.round(S.BUILDINGS[b.type].cost * b.level * 0.8);
    return `<div class="bcard ${b.damaged ? 'damaged' : ''}"><img src="art/bld-${b.type}.svg" alt="">
    <h4>${S.BUILDINGS[b.type].name} ${'★'.repeat(b.level)}</h4>
    <div class="meta">${bdesc(b.type, b.level)}${b.damaged ? `<br><b class="down">Burnt! Out of action for ${b.damaged} mo.</b>` : ''}</div>
    <div class="row">${b.level < S.MAX_LEVEL ? `<button class="small" data-act="upgrade" data-arg="${b.id}" ${m.gold < up ? 'disabled' : ''}>Expand (${fmt(up)})</button>` : ''}
    <button class="small ghost" data-act="demolish" data-arg="${b.id}">Sell</button></div></div>`;
  }).join('') || '<p class="muted">You own no estates yet. Buy one below.</p>';
  const shop = Object.keys(S.BUILDINGS).map(t => `<div class="bcard"><img src="art/bld-${t}.svg" alt=""><h4>${S.BUILDINGS[t].name}</h4>
    <div class="meta">${bdesc(t)}</div><div class="row"><button class="small" data-act="build" data-arg="${t}" ${m.gold < S.BUILDINGS[t].cost || m.buildings.length >= S.MAX_BUILDINGS ? 'disabled' : ''}>Build (${fmt(S.BUILDINGS[t].cost)})</button></div></div>`).join('');
  return `<div class="card"><div class="row between"><h2>Your estates (${m.buildings.length}/${S.MAX_BUILDINGS})</h2>
    <div>Warehouse ${m.capacity} units <button class="small" data-act="expand" ${m.gold < 600 * m.warehouseLevel ? 'disabled' : ''}>+300 (${fmt(600 * m.warehouseLevel)})</button></div></div>
    <div class="cards">${own}</div></div><div class="card"><h2>Build</h2><div class="cards">${shop}</div></div>`;
}

function mapSvg(dest) {
  const pos = { augsburg: [300, 210], venice: [345, 330], antwerp: [150, 70], lubeck: [330, 30], lyon: [120, 320] };
  const lines = Object.keys(pos).filter(c => c !== S.HOME).map(c => `<path d="M${pos.augsburg} Q${(pos.augsburg[0] + pos[c][0]) / 2 + 30},${(pos.augsburg[1] + pos[c][1]) / 2} ${pos[c]}" fill="none" stroke="${c === dest ? 'var(--red)' : 'var(--ink2)'}" stroke-width="${c === dest ? 4 : 2}" stroke-dasharray="6 6"/>`).join('');
  const dots = Object.entries(pos).map(([c, [x, y]]) => `<g><circle cx="${x}" cy="${y}" r="${c === S.HOME ? 11 : 8}" fill="${c === S.HOME ? 'var(--gold)' : c === dest ? 'var(--red)' : 'var(--blue)'}" stroke="var(--ink)" stroke-width="2"/>
    <text x="${x + 14}" y="${y + 5}" font-family="IM Fell English SC, serif" font-size="18" fill="var(--ink)">${S.CITIES[c].name}${S.CITIES[c].dist ? ` (${S.CITIES[c].dist} mo.)` : ''}</text></g>`).join('');
  return `<svg class="map" viewBox="0 0 560 390"><path d="M0 0h520v60q-60 10-120-10t-140 0Q200 40 140 20T0 30z" fill="var(--blue)" opacity=".25"/>
    <path d="M380 300q40 10 60 70h-80q10-40 20-70z" fill="var(--blue)" opacity=".25"/><path d="M190 260l40-30 40 25 40-20 50 30" fill="none" stroke="var(--ink2)" stroke-width="2"/>
    <path d="M200 250l10-14 10 14M250 240l12-18 12 18M300 245l10-14 10 14" fill="none" stroke="var(--ink2)" stroke-width="2"/>${lines}${dots}</svg>`;
}
function caravans() {
  const m = game.me, c = ui.caravan, dest = c.dest;
  const list = m.caravans.map(cv => `<tr><td>${S.CITIES[cv.dest].name}</td><td>${cv.phase === 'out' ? 'Outbound' : 'Returning'}</td><td class="num">${cv.turnsLeft} mo.</td>
    <td>${Object.entries(cv.cargo).map(([g, q]) => `${q} ${S.GOODS[g].name}`).join(', ') || '—'}</td><td class="num">${cv.guards}</td></tr>`).join('');
  const rows = Object.keys(S.GOODS).map(g => `<tr><td>${goodImg(g)}${S.GOODS[g].name}</td><td class="num">${m.warehouse[g]}</td>
    <td class="num">${game.markets[dest][g].sell.toFixed(1)}</td><td><input class="qty" type="number" min="0" max="${m.warehouse[g]}" data-bind="cargo.${g}" value="${esc(c.cargo[g] ?? '')}" placeholder="0"></td>
    <td class="num">${game.markets[dest][g].buy.toFixed(1)}</td><td><input class="qty" type="number" min="0" data-bind="buy.${g}" value="${esc(c.buy[g] ?? '')}" placeholder="0"></td></tr>`).join('');
  return `<div class="card"><h2>Trade routes</h2>${mapSvg(dest)}</div>
  <div class="card"><h3>Caravans on the road (${m.caravans.length}/3)</h3>${list ? `<table><tr><th>To</th><th>Status</th><th class="num">Arrives</th><th>Cargo</th><th class="num">Guards</th></tr>${list}</table>` : '<p class="muted">None.</p>'}</div>
  <div class="card"><h3>Outfit a caravan</h3>
  <div class="grid2 tight"><label>Destination <select data-bind="cv.dest">${Object.keys(S.CITIES).filter(x => x !== S.HOME).map(x => `<option value="${x}" ${x === dest ? 'selected' : ''}>${S.CITIES[x].name} (${S.CITIES[x].dist} months each way)</option>`).join('')}</select></label>
  <label>Guards (40 fl each, fewer robberies) <input type="number" min="0" max="5" data-bind="cv.guards" value="${esc(c.guards)}"></label></div>
  <div style="overflow-x:auto"><table><tr><th>Good</th><th class="num">Have</th><th class="num">Sells for there</th><th>Send</th><th class="num">Costs there</th><th>Buy &amp; bring back</th></tr>${rows}</table></div>
  <p class="muted">Cargo is sold when the caravan arrives. Return goods are paid for then, from your purse. Up to 200 units. Hiring costs 100 fl plus guards.</p>
  <button class="primary" data-act="caravan" ${m.caravans.length >= 3 ? 'disabled' : ''}>Send caravan</button></div>`;
}

function townhall() {
  const m = game.me, next = S.TITLES[m.title + 1];
  const ladder = S.TITLES.map((t, i) => `<tr class="${i === m.title ? 'up' : ''}"><td>${i <= m.title ? '✔' : ''} ${t.name}</td><td class="num">${fmt(t.prestige)}</td><td class="num">${fmt(t.cost)} fl</td></tr>`).join('');
  return `<div class="card"><h2>Rank &amp; title</h2><p>You are <b>${esc(m.titleName)}</b>. The first house to become <b>${S.TITLES[S.TITLES.length - 1].name}</b> wins.</p>
  <table><tr><th>Title</th><th class="num">Prestige</th><th class="num">Fee</th></tr>${ladder}</table>
  ${next ? `<p><button class="primary" data-act="title" ${m.prestige < next.prestige || m.gold < next.cost ? 'disabled' : ''}>Purchase ${next.name}</button></p>` : ''}</div>
  <div class="card"><h2>Earn prestige</h2>
   <div class="row"><b>Alms to the Church</b> (once a month; larger gifts give less per florin)</div>
   <div class="row"><input type="number" min="50" data-bind="donate" value="${esc(ui.donate ?? 200)}"><button data-act="donate" ${m.canDonate ? '' : 'disabled'}>Donate</button></div>
   <div class="row"><b>Hold a festival</b>: 400 fl + 30 grain + 15 wine, +${25 + m.title * 5} prestige ${m.festivalIn ? `(available in ${m.festivalIn} mo.)` : ''}
     <button data-act="festival" ${m.festivalIn ? 'disabled' : ''}>Host festival</button></div>
   <div class="row"><b>Endow a chapel</b>: 6000 fl, +120 prestige and +3 every month ${m.chapel ? '<span class="tag ok">built</span>' : '<button data-act="chapel">Endow</button>'}</div>
   <div class="row"><b>Lend to the Emperor</b>: +1 prestige per 100 fl. Repaid with 20% interest after 12 months, if he pays at all.</div>
   <div class="row">${m.emperorLoan ? `<span>Outstanding: ${fmt(m.emperorLoan.amount)} fl, due month ${m.emperorLoan.due}</span>` : `<input type="number" min="1000" step="500" data-bind="emperor" value="${esc(ui.emperor ?? 1000)}"><button data-act="emperor">Lend</button>`}</div>
  </div>
  <div class="card"><h2>Council</h2><p>Each January the council elects as Mayor the most prestigious house of rank Councilor or higher. The Mayor sets the annual December tax and keeps a quarter of what rival houses pay.</p>
  <p>Current tax: <b>${Math.round(game.taxRate * 100)}%</b> · Mayor: <b>${esc(game.rivals.find(r => r.id === game.mayorId)?.name || 'none')}</b></p>
  ${game.mayorId === me.id ? `<div class="row"><input type="number" min="2" max="10" data-bind="tax" value="${esc(ui.tax ?? Math.round(game.taxRate * 100))}">%<button data-act="tax">Set tax</button></div>` : ''}</div>`;
}

function family() {
  const m = game.me, c = m.character;
  return `<div class="card"><h2>House ${esc(m.name)}</h2><div class="kv">
  <span>Head of house</span><span><b>${esc(c.name)}</b>, age ${c.age} (generation ${m.dynasty})</span>
  <span>Spouse</span><span>${c.married ? `Married (spouse age ${c.spouseAge})` : 'Unmarried'}</span>
  <span>Children</span><span>${c.children.length ? c.children.map(k => `${esc(k.name)} (${k.age})`).join(', ') : 'None'}</span></div>
  ${c.married ? '' : '<p><button class="primary" data-act="marry">Arrange a marriage (300 fl)</button></p>'}
  <p class="muted">Life is short. When the head of house dies, the eldest child inherits. A house with no children dies with its master. Plague makes death far more likely.</p></div>`;
}

function intrigue() {
  const m = game.me, rivals = game.rivals.filter(r => r.id !== me.id && !r.eliminated);
  const target = rivals.find(r => r.id === ui.sabTarget) || rivals[0];
  if (target && !ui.sabTarget) ui.sabTarget = target.id;
  if (!ui.slTarget && rivals[0]) ui.slTarget = rivals[0].id;
  const opts = sel => rivals.map(r => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  const blds = target ? target.buildings.map(b => `<option value="${b.id}" ${String(b.id) === String(ui.sabBuilding) ? 'selected' : ''}>${S.BUILDINGS[b.type].name} ${'★'.repeat(b.level)}${b.damaged ? ' (burnt)' : ''}</option>`).join('') : '';
  if (target && !ui.sabBuilding && target.buildings[0]) ui.sabBuilding = target.buildings[0].id;
  return `<div class="card"><h2>Defend</h2><p>Watchmen cost 30 fl a month and make arson far less likely to succeed.</p>
  <button data-act="watch">${m.watchmen ? 'Dismiss watchmen' : 'Hire watchmen'}</button> ${m.watchmen ? '<span class="tag ok">guarded</span>' : ''}</div>
  <div class="card"><h2>Scheme</h2>${rivals.length ? `<p class="muted">One scheme per month. If your agents are caught, the whole city will know it.</p>
  <h3>Arson (400 fl)</h3><div class="grid2 tight"><label>Rival <select data-bind="sabTarget">${opts(ui.sabTarget)}</select></label>
  <label>Building <select data-bind="sabBuilding">${blds || '<option value="">(no buildings)</option>'}</select></label></div>
  <button data-act="sabotage" ${m.canIntrigue && blds ? '' : 'disabled'}>Hire arsonists</button>
  <h3>Slander (250 fl)</h3><div class="row"><select data-bind="slTarget">${opts(ui.slTarget)}</select><button data-act="slander" ${m.canIntrigue ? '' : 'disabled'}>Spread rumours</button></div>`
  : '<p class="muted">No rivals to scheme against.</p>'}</div>`;
}

function bank() {
  const m = game.me;
  return `<div class="card"><h2>The bank</h2><div class="kv"><span>Debt</span><span><b>${fmt(m.debt)} fl</b> (1.5% interest a month)</span>
  <span>Credit limit</span><span>${fmt(m.creditLimit)} fl</span></div>
  <div class="row"><input type="number" min="0" step="100" data-bind="borrow" value="${esc(ui.borrow ?? 500)}"><button data-act="borrow">Borrow</button></div>
  <div class="row"><input type="number" min="0" step="100" data-bind="repay" value="${esc(ui.repay ?? m.debt)}"><button data-act="repay" ${m.debt ? '' : 'disabled'}>Repay</button></div>
  <p class="muted">If you can't pay your wages, the bank makes you take a loan at a penalty. Houses buried in debt are declared bankrupt.</p></div>`;
}

function standings() {
  const series = game.rivals.filter(r => r.worthHistory.length > 1);
  const all = series.flatMap(r => r.worthHistory); const lo = Math.min(0, ...all), hi = Math.max(1, ...all);
  const COL = ['#9b2c1f', '#2f4f6f', '#4f6b3a', '#c8962e', '#7a4b26', '#6a3d7a', '#2a7a7a', '#555'];
  const W = 600, H = 240;
  const lines = series.map((r, i) => { const h = r.worthHistory; const pts = h.map((v, j) => `${(j / (h.length - 1)) * (W - 20) + 10},${H - 10 - ((v - lo) / (hi - lo)) * (H - 20)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${COL[i % COL.length]}" stroke-width="${r.id === me.id ? 3.5 : 2}"/>`; }).join('');
  const legend = series.map((r, i) => `<span style="color:${COL[i % COL.length]}">■</span> ${esc(r.name)}`).join(' &nbsp; ');
  const rows = game.rankings.map((r, i) => { const p = game.rivals.find(x => x.id === r.id);
    return `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${esc(p.titleName)}</td><td class="num">${fmt(p.netWorth)}</td><td class="num">${fmt(p.prestige)}</td><td class="num"><b>${fmt(r.score)}</b></td></tr>`; }).join('');
  return `<div class="card"><h2>Net worth over the last 5 years</h2><svg viewBox="0 0 ${W} ${H}" style="width:100%;background:var(--par);border-radius:8px">${lines}</svg><p>${legend}</p></div>
  <div class="card"><h2>Standings</h2><p class="muted">Score = net worth + 15 × prestige + 2000 × rank. The game ends in ${game.endYear} or when someone becomes Count Palatine.</p>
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
