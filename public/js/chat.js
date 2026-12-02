/* Bate-papo: canais, mensagens directas, menções, fotos, áudios, reacções, respostas */
const Chat = { rooms: [], cur: null, msgs: [], after: 0, more: false, replyTo: null, editing: null, atBottom: true, newCount: 0, rec: null, mounted: false, audio: null, mention: null };
const QUICK = ['👍', '❤️', '😂', '🔥', '👏', '😮', '🎉', '💡'];
const EMO = ['😀', '😂', '😅', '😍', '🥳', '😎', '🤔', '😢', '😡', '🙏', '👍', '👏', '🔥', '💡', '🚀', '🎉', '❤️', '💻', '🤖', '⚙️', '📡', '✅', '👀', '💪'];
const desktop = () => matchMedia('(min-width:900px)').matches;
const roomTitle = r => r.kind === 'dm' ? (App.users[r.peer]?.name || 'Conversa') : '#' + r.name;

Views.chat = async function (el, id) {
  el.classList.add('full'); Chat.mounted = true; Chat.cur = null; Chat.msgs = [];
  el.innerHTML = `<div class="chat ${id ? 'open' : ''}" id="chat"><aside class="rooms" id="rooms"><div class="spin" style="margin:30px auto"></div></aside><section class="convo" id="convo"><div class="nochat"><div>${mascotImg}<h3>Bate-papo do clube</h3><p>Escolhe um canal ou membro para começar a conversar.</p></div></div></section></div>`;
  try {
    const [r, u] = await Promise.all([GET('/api/rooms'), Object.keys(App.users).length > 2 ? null : GET('/api/users')]);
    if (u) u.users.forEach(x => App.users[x.id] = x); Chat.rooms = r.rooms;
  } catch (e) { el.innerHTML = `<div class="err" style="margin:16px">${esc(e.message)}</div>`; return; }
  drawRooms();
  if (!id && desktop()) id = 'geral';
  if (id) Chat.open(id);
};
function drawRooms() {
  const box = $('#rooms'); if (!box) return; const ch = Chat.rooms.filter(r => r.kind === 'channel'); const dm = Chat.rooms.filter(r => r.kind === 'dm').sort((a, b) => (b.last_at || 0) - (a.last_at || 0));
  const item = r => { const peer = r.kind === 'dm' ? App.users[r.peer] : null; const n = App.roomUnread[r.id] || 0;
    return `<button class="ritem ${Chat.cur === r.id ? 'on' : ''}" data-r="${r.id}">${peer ? avatar(peer, 'md', true) : '<span class="hash">#</span>'}<div class="grow" style="min-width:0"><b>${esc(roomTitle(r))}</b><small>${esc(r.kind === 'dm' ? (App.online.has(r.peer) ? 'online' : 'mensagem directa') : r.description || '')}</small></div><span class="badge" data-b="${r.id}" ${n ? '' : 'hidden'}>${n > 99 ? '99+' : n}</span></button>`; };
  box.innerHTML = `<div class="page-h" style="margin:2px 4px 0"><div class="grow"><h2>Bate-papo</h2><p>${App.online.size} online agora</p></div></div>
    <div class="rt"><span>Canais</span>${isAdmin() ? `<button class="ibtn" style="width:30px;height:30px;font-size:15px" id="nch" title="Novo canal">${ic('plus')}</button>` : ''}</div>${ch.map(item).join('')}
    <div class="rt"><span>Mensagens directas</span><button class="ibtn" style="width:30px;height:30px;font-size:15px" id="ndm" title="Nova conversa">${ic('plus')}</button></div>${dm.map(item).join('') || '<p class="mut xs" style="margin:4px 8px">Toca em + para falar com um membro.</p>'}`;
  box.onclick = e => { const b = e.target.closest('[data-r]'); if (b) location.hash = '#/chat/' + b.dataset.r; };
  const n = $('#nch'); if (n) n.onclick = async e => { e.stopPropagation(); const v = await promptBox('Nome do novo canal', '', 'ex.: robotica'); if (v) try { await POST('/api/rooms', { name: v }); Chat.rooms = (await GET('/api/rooms')).rooms; drawRooms(); toast('Canal criado.', 'ok'); } catch (er) { toast(er.message, 'bad'); } };
  $('#ndm').onclick = e => { e.stopPropagation(); const list = Object.values(App.users).filter(u => u.id !== App.user.id && u.status !== 'pending').sort((a, b) => a.name.localeCompare(b.name));
    const s = openSheet(`<h3>Nova conversa</h3><div class="mlist" style="grid-template-columns:1fr">${list.map(u => `<div class="card mem" data-m="${u.id}">${avatar(u, 'md', true)}<div class="grow"><b>${esc(u.name)}</b><span class="xs mut">@${esc(u.username)}</span></div></div>`).join('')}</div>`);
    s.el.onclick = async ev => { const c = ev.target.closest('[data-m]'); if (!c) return; try { const r = await POST('/api/rooms/dm', { user: c.dataset.m }); s.close(); Chat.rooms = (await GET('/api/rooms')).rooms; drawRooms(); location.hash = '#/chat/' + r.id; } catch (er) { toast(er.message, 'bad'); } }; };
}
Chat.badges = function () {
  $$('[data-b]').forEach(b => { const n = App.roomUnread[b.dataset.b] || 0; b.hidden = !n; b.textContent = n > 99 ? '99+' : n; });
  const peerOnline = $('#peerst'); if (peerOnline && Chat.room()?.kind === 'dm') peerOnline.textContent = App.online.has(Chat.room().peer) ? '🟢 online' : 'offline';
};
Chat.room = () => Chat.rooms.find(r => r.id === Chat.cur);

Chat.open = async function (id) {
  const chat = $('#chat'); if (!chat) return;
  if (!Chat.rooms.find(r => r.id === id)) { try { Chat.rooms = (await GET('/api/rooms')).rooms; } catch { } }
  const room = Chat.rooms.find(r => r.id === id); if (!room) { location.hash = '#/chat'; return; }
  Chat.cur = id; Chat.msgs = []; Chat.replyTo = null; Chat.editing = null; Chat.newCount = 0; Chat.atBottom = true; chat.classList.add('open'); drawRooms();
  const peer = room.kind === 'dm' ? App.users[room.peer] : null;
  $('#convo').innerHTML = `<div class="chead"><button class="back" id="cb">${ic('back')}</button>${peer ? avatar(peer, 'md', true) : '<span class="hash ritem" style="padding:0;width:40px;height:40px;display:grid;place-items:center;border-radius:13px;background:linear-gradient(135deg,#1e6bff55,#8a153866);color:var(--gold);font-weight:700;font-size:19px">#</span>'}
      <div class="grow" style="min-width:0"><b>${esc(roomTitle(room))}</b><small id="peerst">${peer ? (App.online.has(peer.id) ? '🟢 online' : 'offline') : esc(room.description || 'Canal do clube')}</small></div></div>
    <div class="msgs" id="msgs"><div class="spin" style="margin:auto"></div></div>
    <button class="jump" id="jump" hidden>${ic('back').replace('<svg', '<svg style="transform:rotate(-90deg)"')}<span class="badge" id="jn" hidden></span></button>
    <div class="compose" id="compose"><div id="rp"></div><div class="mpop card" id="mpop" hidden></div>
      <div class="cbar" id="cbar"><button class="ibtn" id="emo" title="Emojis">${ic('smile')}</button><button class="ibtn" id="img" title="Enviar foto">${ic('camera')}</button>
        <textarea id="ta" rows="1" maxlength="2000" placeholder="Escreve uma mensagem… usa @ para mencionar"></textarea>
        <button class="ibtn" id="mic" title="Gravar áudio">${ic('mic')}</button><button class="ibtn send" id="snd" title="Enviar" hidden>${ic('send')}</button></div></div>`;
  $('#cb').onclick = () => { location.hash = '#/chat'; };
  wireCompose();
  const box = $('#msgs');
  box.onscroll = () => { Chat.atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 90; if (Chat.atBottom) { Chat.newCount = 0; $('#jump').hidden = true; markRead(); } };
  box.onclick = msgClick; box.oncontextmenu = e => { const b = e.target.closest('.bub'); if (b) { e.preventDefault(); openMsgMenu(b.closest('.m'), b); } };
  let lp; box.addEventListener('touchstart', e => { const b = e.target.closest('.bub'); if (!b || e.target.closest('.maud,a,img')) return; lp = setTimeout(() => { navigator.vibrate && navigator.vibrate(15); openMsgMenu(b.closest('.m'), b); }, 480); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(t => box.addEventListener(t, () => clearTimeout(lp), { passive: true }));
  $('#jump').onclick = () => { scrollEnd(true); };
  try {
    const r = await GET(`/api/rooms/${id}/messages`); if (Chat.cur !== id) return; Chat.msgs = r.messages; Chat.more = r.more; Chat.after = r.now - 3000;
    renderAll(); scrollEnd(); markRead();
  } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  if (desktop()) setTimeout(() => $('#ta') && $('#ta').focus(), 100);
};

/* ---- composição ---- */
function wireCompose() {
  const ta = $('#ta'), snd = $('#snd'), mic = $('#mic');
  const toggle = () => { const has = ta.value.trim().length > 0; snd.hidden = !has; mic.hidden = has; };
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 130) + 'px'; };
  ta.oninput = () => { toggle(); grow(); mentionCheck(); };
  ta.onkeydown = e => {
    if (Chat.mention && !$('#mpop').hidden) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mentionMove(e.key === 'ArrowDown' ? 1 : -1); return; } if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); mentionPick(Chat.mention.sel); return; } if (e.key === 'Escape') { $('#mpop').hidden = true; return; } }
    if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); sendText(); }
    if (e.key === 'Escape') { Chat.replyTo = null; Chat.editing = null; drawReply(); }
  };
  snd.onclick = sendText; mic.onclick = startRec;
  $('#img').onclick = async () => { const f = await pickFile('image/*'); if (!f) return; try { toast('A enviar foto…'); const up = await uploadImage(f, 1280, .8); await POST(`/api/rooms/${Chat.cur}/messages`, { kind: 'image', file: up.id, body: ta.value.trim(), reply_to: Chat.replyTo?.id }); ta.value = ''; Chat.replyTo = null; drawReply(); toggle(); App.syncNow(); } catch (e) { toast(e.message, 'bad'); } };
  $('#emo').onclick = () => { const p = $('#mpop'); if (!p.hidden && p.dataset.k === 'emo') { p.hidden = true; return; } p.dataset.k = 'emo'; p.innerHTML = `<div class="row wrap" style="gap:2px">${EMO.map(e => `<button style="width:auto;padding:6px 8px;font-size:22px" data-e="${e}">${e}</button>`).join('')}</div>`; p.hidden = false; p.onclick = ev => { const b = ev.target.closest('[data-e]'); if (b) { ta.setRangeText(b.dataset.e, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); toggle(); } }; };
  toggle();
}
function drawReply() {
  const rp = $('#rp'); if (!rp) return; const m = Chat.replyTo || Chat.editing;
  rp.innerHTML = m ? `<div class="reply"><span>${Chat.editing ? '✏️ A editar' : '↩️ A responder a <b>' + esc(m.name) + '</b>'}</span><span class="grow mut">${esc(m.kind === 'image' ? '📷 Foto' : m.kind === 'audio' ? '🎤 Áudio' : (m.body || '').slice(0, 80))}</span><button id="rx" class="mut">${ic('x')}</button></div>` : '';
  const x = $('#rx'); if (x) x.onclick = () => { Chat.replyTo = null; if (Chat.editing) { Chat.editing = null; $('#ta').value = ''; $('#ta').oninput(); } drawReply(); };
}
async function sendText() {
  const ta = $('#ta'); const body = ta.value.trim(); if (!body) return;
  try {
    if (Chat.editing) { await PUT('/api/messages/' + Chat.editing.id, { body }); Chat.editing = null; }
    else await POST(`/api/rooms/${Chat.cur}/messages`, { kind: 'text', body, reply_to: Chat.replyTo?.id });
    ta.value = ''; ta.style.height = 'auto'; Chat.replyTo = null; drawReply(); $('#mpop').hidden = true; ta.oninput(); if (desktop()) ta.focus(); Chat.atBottom = true; App.syncNow();
  } catch (e) { toast(e.message, 'bad'); }
}

/* ---- menções ---- */
function mentionCheck() {
  const ta = $('#ta'), pop = $('#mpop'); const pre = ta.value.slice(0, ta.selectionStart); const m = /(?:^|\s)@([a-z0-9_.]*)$/i.exec(pre);
  if (!m) { Chat.mention = null; if (pop.dataset.k === 'men') pop.hidden = true; return; }
  const q = m[1].toLowerCase(); let list = Object.values(App.users).filter(u => u.id !== App.user.id && u.status !== 'pending' && (u.username.startsWith(q) || u.name.toLowerCase().split(' ').some(w => w.startsWith(q)))).slice(0, 6);
  if (isEditor() && 'todos'.startsWith(q)) list.unshift({ id: '*', username: 'todos', name: 'Todos os membros', role: 'admin' });
  if (!list.length) { pop.hidden = true; return; }
  Chat.mention = { list, sel: 0, start: ta.selectionStart - m[1].length - 1 }; pop.dataset.k = 'men'; pop.hidden = false;
  pop.innerHTML = list.map((u, i) => `<button class="${i === 0 ? 'on' : ''}" data-i="${i}">${u.id === '*' ? '<span class="av sm">@</span>' : avatar(u, 'sm')}<span><b>${esc(u.name)}</b> <span class="mut xs">@${esc(u.username)}</span></span></button>`).join('');
  pop.onclick = e => { const b = e.target.closest('[data-i]'); if (b) mentionPick(+b.dataset.i); };
}
function mentionMove(d) { const m = Chat.mention; m.sel = (m.sel + d + m.list.length) % m.list.length; $$('#mpop button').forEach((b, i) => b.classList.toggle('on', i === m.sel)); }
function mentionPick(i) { const ta = $('#ta'), m = Chat.mention; if (!m) return; const u = m.list[i]; const end = ta.selectionStart; ta.setRangeText('@' + u.username + ' ', m.start, end, 'end'); $('#mpop').hidden = true; Chat.mention = null; ta.focus(); ta.oninput(); }

/* ---- render ---- */
const sameGroup = (a, b) => a && b && a.user === b.user && !b.deleted && !a.deleted && b.created_at - a.created_at < 5 * 60e3 && sameDay(new Date(a.created_at), new Date(b.created_at));
function bars(id) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return Array.from({ length: 28 }, (_, i) => { h = (h * 1103515245 + 12345) >>> 0; return 6 + (h >> 8) % 22; }); }
function msgHTML(m, prev) {
  const me = m.user === App.user.id, cont = sameGroup(prev, m); const day = !prev || !sameDay(new Date(prev.created_at), new Date(m.created_at));
  let content = '';
  if (m.deleted) content = '<div class="tx">🚫 Mensagem apagada</div>';
  else {
    if (m.kind === 'image') content += `<img class="ph" src="/api/files/${m.file}" alt="foto" loading="lazy" data-zoom>`;
    if (m.kind === 'audio') content += `<div class="maud" data-au="${m.file}"><button class="pl">${ic('play')}</button><div class="bar">${bars(m.id).map(h => `<i style="height:${h}px"></i>`).join('')}</div><small>0:00</small></div>`;
    if (m.body) content += `<div class="tx">${fmtText(m.body, App.user.username)}</div>`;
  }
  const rx = m.reactions.length ? `<div class="rx">${m.reactions.map(r => `<button class="${r.me ? 'me' : ''}" data-rx="${r.e}">${r.e} ${r.n}</button>`).join('')}</div>` : '';
  return `<div class="mw" data-id="${m.id}" style="display:contents">${day ? `<div class="day">${fDay(m.created_at)}</div>` : ''}<div class="m ${me ? 'me' : ''} ${cont ? 'cont' : ''}" data-id="${m.id}">${me ? '' : avatar({ id: m.user, name: m.name, avatar: m.avatar }, 'sm')}
    <div class="bub ${m.deleted ? 'del' : ''}">${!me && !cont ? `<div class="nm">${esc(m.name)}${m.cargo ? `<i>${esc(m.cargo)}</i>` : m.role === 'admin' ? '<i>Admin</i>' : ''}</div>` : ''}
    ${m.reply && !m.deleted ? `<div class="quote" data-q="${m.reply.id}"><b>${esc(m.reply.name)}</b><span>${esc(m.reply.text)}</span></div>` : ''}${content}${rx}
    <div class="tm">${m.edited && !m.deleted ? '<span>editada</span>' : ''}<span>${fTime(m.created_at)}</span></div></div>
    ${m.deleted ? '' : `<button class="mact" data-act aria-label="Opções">${ic('more')}</button>`}</div></div>`;
}
function renderAll() {
  const box = $('#msgs'); if (!box) return;
  box.innerHTML = (Chat.more ? '<div class="tail"><button id="older">Carregar mensagens anteriores</button></div>' : '') + (Chat.msgs.length ? Chat.msgs.map((m, i) => msgHTML(m, Chat.msgs[i - 1])).join('') : `<div class="empty" style="margin:auto">${mascotImg}<p>Ainda não há mensagens. Diz olá! 👋</p></div>`);
  const o = $('#older'); if (o) o.onclick = loadOlder;
}
async function loadOlder() {
  const box = $('#msgs'); const first = Chat.msgs[0]; if (!first) return; const h = box.scrollHeight;
  try { const r = await GET(`/api/rooms/${Chat.cur}/messages?before=${first.created_at}`); Chat.msgs = [...r.messages, ...Chat.msgs]; Chat.more = r.more; renderAll(); box.scrollTop = box.scrollHeight - h; } catch (e) { toast(e.message, 'bad'); }
}
function scrollEnd(smooth) { const b = $('#msgs'); if (!b) return; b.scrollTo({ top: b.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); Chat.newCount = 0; const j = $('#jump'); if (j) j.hidden = true; }
let readT; function markRead() { if (!Chat.cur || document.hidden) return; clearTimeout(readT); readT = setTimeout(() => { POST(`/api/rooms/${Chat.cur}/read`).catch(() => { }); App.roomUnread[Chat.cur] = 0; App.updateBadges(); }, 400); }

/* chamado pelo ciclo de sincronização */
Chat.onSync = function (list, now) {
  Chat.after = now - 3000; if (!list || !list.length || !$('#msgs')) return;
  const box = $('#msgs'); let added = 0, mine = false, fresh = [];
  for (const m of list) {
    const i = Chat.msgs.findIndex(x => x.id === m.id);
    if (i >= 0) { if (Chat.msgs[i].updated_at === m.updated_at) continue; Chat.msgs[i] = m; const w = box.querySelector(`.mw[data-id="${m.id}"]`); if (w) w.outerHTML = msgHTML(m, Chat.msgs[i - 1]); }
    else { Chat.msgs.push(m); added++; fresh.push(m); if (m.user === App.user.id) mine = true; const empty = box.querySelector('.empty'); if (empty) empty.remove(); box.insertAdjacentHTML('beforeend', msgHTML(m, Chat.msgs[Chat.msgs.length - 2])); }
  }
  if (added) {
    if (Chat.atBottom || mine) { scrollEnd(!mine); markRead(); }
    else { Chat.newCount += fresh.filter(m => m.user !== App.user.id).length; const j = $('#jump'), n = $('#jn'); j.hidden = false; n.hidden = !Chat.newCount; n.textContent = Chat.newCount; }
    const other = fresh.filter(m => m.user !== App.user.id); if (other.length && document.hidden) notifySys(other[other.length - 1].name, other[other.length - 1].body || (other[other.length - 1].kind === 'audio' ? '🎤 Áudio' : '📷 Foto'), '#/chat/' + Chat.cur);
  }
};

/* ---- interacções ---- */
function msgClick(e) {
  const z = e.target.closest('[data-zoom]'); if (z) return lightbox(z.src, '');
  const rx = e.target.closest('[data-rx]'); if (rx) { const id = rx.closest('.m').dataset.id; return react(id, rx.dataset.rx); }
  const q = e.target.closest('[data-q]'); if (q) { const t = $(`.mw[data-id="${q.dataset.q}"] .bub`); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('hl'); setTimeout(() => t.classList.remove('hl'), 1400); } return; }
  const au = e.target.closest('[data-au]'); if (au) return audioClick(au, e);
  const act = e.target.closest('[data-act]'); if (act) { const m = act.closest('.m'); return openMsgMenu(m, act); }
  const av = e.target.closest('.av[data-u]'); if (av && App.users[av.dataset.u]) showMember(av.dataset.u);
}
async function react(id, emoji) { try { await POST(`/api/messages/${id}/react`, { emoji }); App.syncNow(); } catch (e) { toast(e.message, 'bad'); } }
function openMsgMenu(mEl, anchor) {
  const id = mEl.dataset.id; const m = Chat.msgs.find(x => x.id === id); if (!m || m.deleted) return; const mine = m.user === App.user.id;
  popMenu(anchor, `<div class="emo">${QUICK.map(e => `<button data-a="r:${e}">${e}</button>`).join('')}</div><button data-a="reply">${ic('reply')} Responder</button>${m.body ? `<button data-a="copy">${ic('copy')} Copiar texto</button>` : ''}${mine && m.kind === 'text' ? `<button data-a="edit">${ic('edit')} Editar</button>` : ''}${m.user !== App.user.id ? `<button data-a="dm">${ic('chat')} Mensagem directa</button>` : ''}${mine || isAdmin() ? `<button class="dg" data-a="del">${ic('trash')} Apagar</button>` : ''}`, async a => {
    if (a.startsWith('r:')) return react(id, a.slice(2));
    if (a === 'reply') { Chat.replyTo = m; Chat.editing = null; drawReply(); $('#ta').focus(); }
    if (a === 'copy') copyText(m.body);
    if (a === 'edit') { Chat.editing = m; Chat.replyTo = null; drawReply(); const ta = $('#ta'); ta.value = m.body; ta.oninput(); ta.focus(); }
    if (a === 'dm') { try { const r = await POST('/api/rooms/dm', { user: m.user }); Chat.rooms = (await GET('/api/rooms')).rooms; location.hash = '#/chat/' + r.id; } catch (e) { toast(e.message, 'bad'); } }
    if (a === 'del' && await confirmBox('Apagar esta mensagem?', 'Apagar')) { try { await DEL('/api/messages/' + id); App.syncNow(); } catch (e) { toast(e.message, 'bad'); } }
  });
}

/* ---- áudio: reprodução ---- */
const fmtDur = s => isFinite(s) ? Math.floor(s / 60) + ':' + p2(Math.floor(s % 60)) : '0:00';
function audioClick(el, e) {
  let a = el._a; const btn = $('.pl', el), bars = $$('.bar i', el), lab = $('small', el);
  if (!a) {
    a = el._a = new Audio('/api/files/' + el.dataset.au); a.preload = 'metadata';
    a.onloadedmetadata = () => lab.textContent = fmtDur(a.duration);
    a.ontimeupdate = () => { const f = a.duration ? a.currentTime / a.duration : 0; bars.forEach((b, i) => b.classList.toggle('f', i / bars.length < f)); lab.textContent = fmtDur(a.currentTime); };
    a.onended = () => { btn.innerHTML = ic('play'); bars.forEach(b => b.classList.remove('f')); lab.textContent = fmtDur(a.duration); };
    a.onpause = () => btn.innerHTML = ic('play'); a.onplay = () => btn.innerHTML = ic('pause');
    a.onerror = () => toast('Não foi possível reproduzir este áudio.', 'bad');
  }
  const bar = e.target.closest('.bar');
  if (bar && a.duration && !a.paused) { const r = bar.getBoundingClientRect(); a.currentTime = ((e.clientX - r.left) / r.width) * a.duration; return; }
  if (Chat.audio && Chat.audio !== a) Chat.audio.pause(); Chat.audio = a;
  if (a.paused) a.play().catch(() => toast('Não foi possível reproduzir.', 'bad')); else a.pause();
}

/* ---- áudio: gravação ---- */
async function startRec() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('O teu navegador não suporta gravação de áudio.', 'bad');
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return toast('Permite o acesso ao microfone para gravar áudio.', 'bad'); }
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); const chunks = []; const t0 = Date.now();
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const bar = $('#cbar'); const old = bar.innerHTML;
  bar.innerHTML = `<button class="ibtn" id="rc" title="Cancelar" style="color:#ff8b92">${ic('trash')}</button><div class="rec"><i></i><b id="rt">0:00</b><span class="mut sm">a gravar…</span></div><button class="ibtn send" id="rs" title="Enviar">${ic('send')}</button>`;
  const tick = setInterval(() => { const s = (Date.now() - t0) / 1000; const t = $('#rt'); if (t) t.textContent = fmtDur(s); if (s >= 180) $('#rs') && $('#rs').click(); }, 250);
  const done = () => { clearInterval(tick); stream.getTracks().forEach(t => t.stop()); const b = $('#cbar'); if (b) { b.innerHTML = old; wireCompose(); } Chat.rec = null; };
  $('#rc').onclick = () => { rec.onstop = done; rec.stop(); };
  $('#rs').onclick = () => {
    const dur = Date.now() - t0; if (dur < 700) { rec.onstop = done; rec.stop(); return toast('Mantém a gravação um pouco mais.'); }
    rec.onstop = async () => {
      const type = (rec.mimeType || mime || 'audio/webm').split(';')[0]; const blob = new Blob(chunks, { type }); done();
      try { toast('A enviar áudio…'); const up = await uploadBlob(blob, type); await POST(`/api/rooms/${Chat.cur}/messages`, { kind: 'audio', file: up.id, reply_to: Chat.replyTo?.id }); Chat.replyTo = null; drawReply(); Chat.atBottom = true; App.syncNow(); } catch (e) { toast(e.message, 'bad'); }
    }; rec.stop();
  };
  Chat.rec = rec; rec.start(1000);
}
