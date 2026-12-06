/* Arranque, autenticação, estrutura da app, rotas e sincronização */
const NAV = [['painel', 'dashboard', 'Painel'], ['agenda', 'calendar', 'Agenda'], ['chat', 'chat', 'Conversas'], ['membros', 'users', 'Membros'], ['perfil', 'user', 'Perfil']];
const SIDE_NAV = [...NAV.slice(0, 4), ['ranking', 'trophy', 'Ranking XP'], ['inicio', 'home', 'Publicações'], ['galeria', 'image', 'Galeria']];
const hideBoot = () => { const b = $('#boot'); if (!b) return; b.classList.add('off'); setTimeout(() => b.remove(), 400); };
const appEl = () => $('#app');
const MOTTO = 'Imaginar é o primeiro passo, inventar é o nosso desafio';

/* ---------- ecrã de entrada ---------- */
async function showAuth(msg, tab = 'login') {
  stopLoop(); if (Chat.mounted) { Chat.leave(); Chat.mounted = false; } while (sheets.length) sheets[sheets.length - 1].close();
  $('.npanel')?.remove(); App.users = {}; App.roomUnread = {}; App.pending = 0; App.online = new Set(); initAccent();
  document.title = 'Clube de Tecnologia IMTELC'; appEl().innerHTML = '';
  let info = { members: 1 }; GET('/api/public/info').then(i => { info = i; if (i.members === 0 && $('#first')) $('#first').hidden = false; }).catch(() => { });
  appEl().innerHTML = `<div class="auth"><section class="hero"><img class="logo" src="/img/logo.png" alt="Brasão do Clube de Tecnologia IMTELC">
      <h1>Clube de <b>Tecnologia</b> IMTELC</h1><p>O portal exclusivo dos membros do clube: anúncios, eventos, actividades, galeria e bate-papo.</p><span class="motto">${MOTTO}</span>${mascotImg.replace('<img', '<img class="mascot"')}</section>
    <section class="card panel"><div class="tabs"><button data-t="login">Entrar</button><button data-t="reg">Criar conta</button></div><div id="msg">${msg ? `<div class="err">${esc(msg)}</div>` : ''}</div><div id="f"></div></section></div>`;
  const tabs = $$('.tabs button'); const set = t => { tabs.forEach(b => b.classList.toggle('on', b.dataset.t === t)); t === 'login' ? loginForm() : regForm(); };
  tabs.forEach(b => b.onclick = () => { $('#msg').innerHTML = ''; set(b.dataset.t); }); set(tab);
  hideBoot();
}
const pwField = (id, label, ac) => `<label class="field"><span>${label}</span><div class="pw"><input class="in" type="password" id="${id}" autocomplete="${ac}" required><button type="button" data-eye aria-label="Mostrar">👁</button></div></label>`;
function wireEyes(root) { $$('[data-eye]', root).forEach(b => b.onclick = () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; }); }
function loginForm() {
  $('#f').innerHTML = `<form id="lf"><label class="field"><span>Utilizador ou email</span><input class="in" id="u" autocomplete="username" autocapitalize="none" required></label>${pwField('p', 'Palavra-passe', 'current-password')}<button class="btn block" type="submit">Entrar no clube</button><p class="hint" style="text-align:center;margin:14px 0 0">Ainda não tens conta? Toca em «Criar conta». Esqueceste a palavra-passe? Pede ao administrador para a repor.</p></form>`;
  wireEyes($('#f')); $('#u').focus();
  $('#lf').onsubmit = async e => { e.preventDefault(); const b = $('button[type=submit]'); btnBusy(b, true); try { const r = await POST('/api/auth/login', { username: $('#u').value, password: $('#p').value }); App.user = r.user; await enter(); } catch (er) { const m = $('#msg'); if (m) m.innerHTML = `<div class="err">${esc(er.message)}</div>`; btnBusy(b, false); } };
}
function regForm() {
  $('#f').innerHTML = `<form id="rf"><div id="first" class="card" style="padding:11px 14px;margin-bottom:14px;border-color:#ffc92866" hidden>🛡️ <b>Primeira conta!</b> <span class="sm mut">Quem criar a primeira conta torna-se o administrador do portal.</span></div>
    <label class="field"><span>Nome completo</span><input class="in" id="n" maxlength="60" autocomplete="name" required></label>
    <label class="field"><span>Nome de utilizador</span><input class="in" id="u" maxlength="24" autocapitalize="none" autocomplete="username" placeholder="ex.: joao.silva" required></label>
    <label class="field"><span>Classe / turma</span><input class="in" id="t" maxlength="40" placeholder="Ex.: 12.ª Informática"></label>
    <label class="field"><span>Email (opcional)</span><input class="in" id="e" type="email" autocomplete="email"></label>${pwField('p', 'Palavra-passe (mín. 6)', 'new-password')}
    <button class="btn block" type="submit">Criar conta</button><p class="hint" style="text-align:center;margin:14px 0 0">🔒 O director precisa de aprovar a tua entrada antes de usares o portal.</p></form>`;
  wireEyes($('#f')); GET('/api/public/info').then(i => { if (i.members === 0 && $('#first')) $('#first').hidden = false; }).catch(() => { });
  $('#u').oninput = e => e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '');
  $('#rf').onsubmit = async e => { e.preventDefault(); const b = $('button[type=submit]'); btnBusy(b, true); try { const r = await POST('/api/auth/register', { name: $('#n').value, username: $('#u').value, turma: $('#t').value, email: $('#e').value, password: $('#p').value }); App.user = r.user; await enter(); if (r.user.role === 'admin') toast('És o primeiro membro: agora és o administrador do portal! 🛡️', 'big'); } catch (er) { const m = $('#msg'); if (m) m.innerHTML = `<div class="err">${esc(er.message)}</div>`; btnBusy(b, false); } };
}

/* ---------- entrada conforme o estado ---------- */
async function enter() {
  const u = App.user; stopLoop();
  if (u.status === 'active') { const r = await GET('/api/me').catch(() => null); if (r) { App.user = r.user; App.unread = r.unread; } buildShell(); }
  else if (u.status === 'pending') showWait();
  else showBlocked();
  App.nafter = 0; App.first = true; loop(); App.syncNow();
}
function showWait() {
  document.title = 'Aguarda aprovação · CDT IMTELC';
  appEl().innerHTML = `<div class="wait"><div class="card box"><div class="ring"><img src="/img/logo.png" alt=""></div><h2>Conta criada com sucesso! ⏳</h2>
    <p class="mut" style="margin:8px 0 0">Olá, <b style="color:var(--txt)">${esc(App.user.name.split(' ')[0])}</b>! O teu pedido foi enviado ao director do clube. Assim que for aprovado, recebes uma notificação e já podes usar o portal.</p>
    <div class="steps"><div><i>✓</i>Conta criada</div><div class="now"><i>⏳</i>A aguardar aprovação do director</div><div class="todo"><i>3</i>Acesso ao portal do clube</div></div>
    <p class="hint" id="chk" style="text-align:center">Esta página verifica sozinha. Podes fechar e voltar mais tarde — basta entrares com o teu utilizador.</p>
    <div class="row wrap" style="justify-content:center"><button class="btn" id="ck">Verificar agora</button>${'Notification' in window && Notification.permission === 'default' ? '<button class="btn ghost" id="nt">🔔 Avisar-me</button>' : ''}<button class="btn ghost" id="lo">Sair</button></div></div></div>`;
  $('#ck').onclick = async () => { btnBusy($('#ck'), true); await syncOnce(); btnBusy($('#ck'), false); if (App.user && App.user.status === 'pending') $('#chk').textContent = 'Ainda a aguardar aprovação… 🕐 (verificado ' + fTime(Date.now()) + ')'; };
  $('#lo').onclick = logout; const nt = $('#nt'); if (nt) nt.onclick = async () => { await Notification.requestPermission(); nt.remove(); };
  hideBoot();
}
function showBlocked() {
  const rej = App.user.status === 'rejected'; document.title = 'Acesso indisponível · CDT IMTELC';
  appEl().innerHTML = `<div class="wait"><div class="card box"><div class="ring" style="border-color:#e0262f88;animation:none"><img src="/img/logo.png" alt="" style="filter:grayscale(.7)"></div><h2>${rej ? 'Pedido não aprovado' : 'Conta bloqueada'}</h2>
    <p class="mut">${rej ? 'O director não aprovou o teu pedido de entrada. Fala com a coordenação do clube se achas que foi engano.' : 'O teu acesso ao portal foi suspenso. Fala com a coordenação do clube.'}</p><button class="btn ghost" id="lo" style="margin-top:12px">Sair</button></div></div>`;
  $('#lo').onclick = logout; hideBoot();
}
async function logout() { await POST('/api/auth/logout').catch(() => { }); App.user = null; stopLoop(); showAuth(); }
function celebrate() {
  confetti(); const o = document.createElement('div'); o.className = 'celebrate';
  o.innerHTML = `<div class="box"><img src="/img/logo.png" alt=""><h2 style="font-size:28px;margin:16px 0 8px">Foste aprovado! 🎉</h2><p class="mut">${esc(App.user.name.split(' ')[0])}, já fazes parte do Clube de Tecnologia IMTELC. Bem-vindo(a)!</p><button class="btn block" style="margin-top:20px">Entrar no clube</button></div>`;
  document.body.appendChild(o); $('button', o).onclick = async () => { o.remove(); location.hash = '#/inicio'; await enter(); };
  notifySys('Conta aprovada! 🎉', 'Já podes usar o portal do clube.', '#/inicio');
  try { navigator.vibrate && navigator.vibrate([80, 60, 80]); } catch { }
}

/* ---------- estrutura (menu, topo) ---------- */
function buildShell() {
  const u = App.user; initAccent(); document.title = 'Clube de Tecnologia IMTELC';
  const navBtn = ([k, i, l], cls) => `<button class="${cls}" data-n="${k}">${ic(i)}<span>${l}</span>${k === 'chat' ? '<span class="badge" data-nb hidden></span>' : ''}</button>`;
  appEl().innerHTML = `<div class="shell"><aside class="side"><div class="brand"><img src="/img/logo.png" alt=""><span>Clube de Tecnologia<small>IMTELC</small></span></div>
      ${SIDE_NAV.map(n => navBtn(n, 'nv')).join('')}${isAdmin() ? `<button class="nv" data-n="admin">${ic('shield')}<span>Administração</span><span class="badge" data-pb hidden></span></button>` : ''}
      <div class="me"><button class="nv" data-n="perfil" id="sme" style="width:100%;gap:10px"></button></div></aside>
    <div class="main"><header class="top"><div class="brand"><img src="/img/logo.png" alt=""><span>CDT<small>IMTELC</small></span></div><span class="grow"></span>
      <button class="club-search-key" id="tsearch" aria-label="Pesquisa rápida" aria-keyshortcuts="Control+k Meta+k">${ic('search')}<span>Pesquisa rápida</span><kbd>Ctrl K</kbd></button>
      ${isAdmin() ? `<button class="ibtn" id="tadm" aria-label="Administração">${ic('shield')}<span class="badge" data-pb hidden style="position:absolute;top:-5px;right:-5px"></span></button>` : ''}
      <button class="ibtn bell" id="bell" aria-label="Notificações">${ic('bell')}<span class="badge" id="bn" hidden></span></button><button id="tme" aria-label="Perfil"></button></header>
      <main id="view"></main><nav class="nav">${NAV.map(n => navBtn(n, '')).join('')}</nav></div></div>`;
  $$('[data-n]').forEach(b => b.onclick = () => location.hash = '#/' + b.dataset.n);
  const ta = $('#tadm'); if (ta) ta.onclick = () => location.hash = '#/admin';
  $('#tme').onclick = () => location.hash = '#/perfil'; $('#bell').onclick = toggleBell; $('#tsearch').onclick = openQuickSearch; App.refreshChrome(); App.updateBadges();
  hideBoot(); render();
}
App.refreshChrome = function () {
  const u = App.user; if (!u || !$('#tme')) return; $('#tme').innerHTML = avatar(u, 'sm');
  $('#sme').innerHTML = `${avatar(u, 'sm')}<span style="text-align:left;line-height:1.2;min-width:0"><b style="display:block;font-size:13.5px;color:var(--txt);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u.name)}</b><small style="font-size:11px">${esc(u.cargo || roleLabel(u.role))}</small></span>`;
};
App.updateBadges = function () {
  const tot = Object.values(App.roomUnread).reduce((a, b) => a + b, 0);
  $$('[data-nb]').forEach(b => { b.hidden = !tot; b.textContent = tot > 99 ? '99+' : tot; });
  $$('[data-pb]').forEach(b => { b.hidden = !App.pending; b.textContent = App.pending; });
  const bn = $('#bn'); if (bn) { bn.hidden = !App.unread; bn.textContent = App.unread > 99 ? '99+' : App.unread; }
  document.title = (tot + App.unread ? `(${tot + App.unread}) ` : '') + 'Clube de Tecnologia IMTELC';
  if (typeof Chat !== 'undefined') Chat.badges();
};

/* ---------- rotas ---------- */
async function render() {
  if (!App.user || App.user.status !== 'active' || !$('#view')) return;
  const [, name = 'painel', arg] = location.hash.split('/'); let route = name || 'painel'; const el = $('#view');
  if (route === 'post') route = 'inicio';
  if (!Object.hasOwn(Views, route) || (route === 'admin' && !isAdmin())) { location.hash = '#/painel'; return; }
  const prev = App.route; App.route = route;
  $$('[data-n]').forEach(b => { const on = b.dataset.n === route; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (route === 'chat' && prev === 'chat' && Chat.mounted && $('#chat')) {
    if (arg) Chat.open(arg); else { Chat.leave(); $('#chat').classList.remove('open'); drawRooms(); const first = Chat.defaultRoom(); if (desktop() && first) Chat.open(first); } App.syncNow(); return;
  }
  if (prev === 'chat') { Chat.leave(); Chat.mounted = false; }
  el.classList.toggle('full', route === 'chat'); el.scrollTop = 0; window.scrollTo(0, 0);
  const destination = location.hash;
  try { await Views[route](el, arg, false); } catch (e) { if (location.hash === destination) el.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  if (location.hash !== destination) return;
  if (name === 'post' && arg) { openPost(arg); history.replaceState(null, '', '#/inicio'); }
  App.syncNow();
}
window.addEventListener('hashchange', render);

/* ---------- notificações ---------- */
const NIC = { approved: '🎉', mention: '@', post: '📢', comment: '💬', pending: '🧑‍💻', role: '🛡️' };
async function toggleBell() {
  const ex = $('.npanel'); if (ex) { ex.remove(); return; }
  const p = document.createElement('div'); p.className = 'card npanel'; p.innerHTML = '<div class="spin" style="margin:20px auto"></div>'; document.body.appendChild(p);
  const off = e => { if (!p.contains(e.target) && !e.target.closest('#bell')) { p.remove(); document.removeEventListener('pointerdown', off, true); } }; setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  try {
    const { items } = await GET('/api/notifications');
    p.innerHTML = items.length ? `<div class="row" style="padding:6px 10px 8px"><b class="grow">Notificações</b><span class="xs mut">${items.some(i => !i.read) ? 'a marcar como lidas…' : ''}</span></div>` + items.map(n => `<div class="nitem ${n.read ? '' : 'un'}" data-l="${esc(n.link)}"><span class="ic">${NIC[n.kind] || '🔔'}</span><div class="grow"><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ''}<time>${ago(n.created_at)}</time></div></div>`).join('') : '<div class="empty" style="padding:26px">Sem notificações por agora. 🔕</div>';
    p.onclick = e => { const i = e.target.closest('[data-l]'); if (i) { p.remove(); if (i.dataset.l) location.hash = i.dataset.l; } };
    if (items.some(i => !i.read)) setTimeout(async () => { await POST('/api/notifications/read').catch(() => { }); App.unread = 0; App.updateBadges(); }, 1200);
  } catch (e) { p.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}

/* ---------- sincronização ---------- */
let timer = null, busy = false, running = false;
const wait = () => !App.user ? 0 : App.user.status !== 'active' ? 5000 : (App.route === 'chat' && Chat.cur && Chat.syncMore) ? 100 : document.hidden ? 20000 : (App.route === 'chat' && Chat.cur) ? 2500 : 6000;
function stopLoop() { running = false; clearTimeout(timer); }
function loop() { running = true; clearTimeout(timer); timer = setTimeout(async () => { await syncOnce(); if (running) loop(); }, wait() || 6000); }
App.syncNow = () => { if (!App.user) return; clearTimeout(timer); syncOnce().finally(() => { if (running) loop(); }); };
async function syncOnce() {
  if (busy || !App.user) return; busy = true;
  const viewer = App.user;
  const room = viewer.status === 'active' && App.route === 'chat' && !Chat.loading ? Chat.cur : null;
  const cursor = room ? Chat.cursor : null;
  const q = new URLSearchParams({ nafter: App.nafter }); if (room) { q.set('room', room); if (cursor) q.set('cursor', cursor); else q.set('after', Chat.after || 0); }
  try { const d = await GET('/api/sync?' + q); if (viewer === App.user) handleSync(d, room, cursor); } catch (e) { /* sem rede: tenta no próximo ciclo */ if (room === Chat.cur) Chat.syncMore = false; } finally { busy = false; }
}
function handleSync(d, room, cursor) {
  const u = App.user; if (!u) return; const was = u.status;
  if (d.me.status !== was) { u.status = d.me.status; if (d.me.status === 'active') { u.role = d.me.role; u.cargo = d.me.cargo; celebrate(); return; } return enter(); }
  if (d.me.role !== u.role || d.me.cargo !== (u.cargo || '')) { const promoted = d.me.role === 'admin' && u.role !== 'admin'; u.role = d.me.role; u.cargo = d.me.cargo; if (u.status === 'active') { buildShell(); if (promoted) toast('Agora és administrador do portal. 🛡️', 'big'); } }
  const first = App.first; App.first = false; let maxN = App.nafter;
  for (const n of d.notifs || []) { if (n.created_at > App.nafter) { maxN = Math.max(maxN, n.created_at); if (!first && u.status === 'active') { toast(n.body, n.kind === 'approved' || n.kind === 'mention' ? 'big' : '', n.title, n.link ? () => location.hash = n.link : null); notifySys(n.title, n.body, n.link); } } }
  App.nafter = maxN; App.unread = d.unread || 0;
  if (u.status !== 'active') return;
  const before = Object.values(App.roomUnread).reduce((a, b) => a + b, 0); App.roomUnread = d.rooms || {}; const after = Object.values(App.roomUnread).reduce((a, b) => a + b, 0);
  if (!first && after > before && document.hidden) notifySys('Nova mensagem no bate-papo', 'Abre o portal para ver.', '#/chat');
  App.online = new Set(d.online || []); App.pending = d.pending || 0; App.updateBadges();
  $$('.av[data-u]').forEach(a => { const on = App.online.has(a.dataset.u); const dot = $('.dot', a); if (on && !dot) a.insertAdjacentHTML('beforeend', '<i class="dot"></i>'); else if (!on && dot) dot.remove(); });
  if (d.messages && room && room === Chat.cur && App.route === 'chat' && Chat.cursor === cursor) { Chat.syncMore = !!d.more; Chat.onSync(d.messages, d.now, d); }
  if (App.route === 'chat' && Chat.cur && (App.roomUnread[Chat.cur] || 0) > 0 && Chat.atBottom) { POST(`/api/rooms/${Chat.cur}/read`).catch(() => { }); App.roomUnread[Chat.cur] = 0; App.updateBadges(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && App.user) App.syncNow(); });
addEventListener('online', () => App.user && App.syncNow());

/* ---------- arranque ---------- */
App.onAuthLost = () => { if (App.user) { App.user = null; stopLoop(); showAuth('A tua sessão expirou. Entra de novo.'); } };
(async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { });
  if (location.pathname === '/convite' && !/[?&]app/.test(location.search)) { document.body.style.overflow = 'auto'; hideBoot(); Views.convite(appEl(), true); return; }
  try { const r = await GET('/api/me'); App.user = r.user; App.unread = r.unread; await enter(); }
  catch (e) { if (e.offline) { appEl().innerHTML = '<div class="wait"><div class="card box"><h2>Sem ligação</h2><p class="mut">Verifica a internet e tenta de novo.</p><button class="btn" onclick="location.reload()">Tentar de novo</button></div></div>'; hideBoot(); } else showAuth(); }
})();
