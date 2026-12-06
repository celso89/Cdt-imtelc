/* Bate-papo: canais, mensagens directas, respostas, multimédia e ajuda do portal. */
const Chat = { rooms: [], cur: null, msgs: [], after: 0, more: false, replyTo: null, editing: null, atBottom: true, newCount: 0, rec: null, mounted: false, audio: null, mention: null, archive: false, load: 0, sending: false };
const QUICK = ['👍', '❤️', '😂', '🔥', '👏', '😮', '🎉', '💡'];
const EMO = ['😀', '😂', '😅', '😍', '🥳', '😎', '🤔', '😢', '😡', '🙏', '👍', '👏', '🔥', '💡', '🚀', '🎉', '❤️', '💻', '🤖', '⚙️', '📡', '✅', '👀', '💪'];
const desktop = () => matchMedia('(min-width:900px)').matches;
const roomTitle = r => r.kind === 'bot' ? 'Assistente IMTELC' : r.kind === 'dm' ? (App.users[r.peer]?.name || 'Conversa') : '#' + r.name;
const chatRoute = id => '#/chat/' + encodeURIComponent(id);
const chatRoomURL = id => '/api/rooms/' + encodeURIComponent(id);
const chatMsgURL = id => '/api/messages/' + encodeURIComponent(id);
const chatFileURL = file => '/api/files/' + encodeURIComponent(file);
const chatKey = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const roomSort = (a, b) => (b.last_at || 0) - (a.last_at || 0) || roomTitle(a).localeCompare(roomTitle(b));
const seal = () => '<span class="chat-seal"><img src="/img/logo.png" alt=""></span>';
const chatIcon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${({ archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8m-9 4h4"/>', forward: '<path d="m15 4 5 5-5 5m5-5H10a6 6 0 0 0-6 6v3"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.6 2.5c-1.1.7-1.6 1.3-1.6 2.5m0 3h.01"/>', down: '<path d="M12 4v16m-6-6 6 6 6-6"/>', mention: '<circle cx="11" cy="12" r="4"/><path d="M15 9v5a2 2 0 0 0 4 0v-2a8 8 0 1 0-8 8h4"/>' })[n] || ''}</svg>`;
const chatButton = (id, label, icon, cls = '') => `<button type="button" class="chat-icon ${cls}" id="${id}" title="${esc(label)}" aria-label="${esc(label)}">${icon}</button>`;
const mediaLabel = kind => kind === 'image' ? 'Foto' : 'Áudio';
const isMedia = m => m.kind === 'image' || m.kind === 'audio';
const mediaExpired = m => !m.deleted && isMedia(m) && (!m.file || m.expired);
const msgSummary = m => m.deleted ? 'Mensagem apagada' : mediaExpired(m) ? mediaLabel(m.kind) + ' indisponível' : m.body || (isMedia(m) ? mediaLabel(m.kind) : 'Mensagem');
const chatEmpty = () => `<div class="nochat"><div>${seal()}<h3>A tua comunidade, numa conversa.</h3><p>Escolhe um canal do clube ou inicia uma mensagem directa.</p></div></div>`;
const stopRecording = () => Chat.rec?.cancel();
function sizeChatViewport() {
  const chat = $('#chat'), viewport = window.visualViewport;
  if (!chat) return;
  if (desktop() || !viewport || viewport.scale !== 1) chat.style.removeProperty('--chat-vh');
  else chat.style.setProperty('--chat-vh', `${Math.round(viewport.height)}px`);
}
window.visualViewport?.addEventListener('resize', sizeChatViewport);
window.addEventListener('resize', sizeChatViewport);

Views.chat = async function (el, id) {
  el.classList.add('full'); Object.assign(Chat, { mounted: true, cur: null, msgs: [], archive: false, filter: '' });
  el.innerHTML = `<div class="chat" id="chat"><aside class="rooms" id="rooms" aria-label="Conversas"><div class="spin chat-spinner" role="status" aria-label="A carregar conversas"></div></aside><section class="convo" id="convo" aria-label="Conversa">${chatEmpty()}</section></div>`;
  const chat = $('#chat');
  sizeChatViewport();
  try {
    const [r, u] = await Promise.all([GET('/api/rooms'), GET('/api/users')]);
    if (!chat.isConnected || !Chat.mounted) return;
    u.users.forEach(x => App.users[x.id] = x); Chat.rooms = r.rooms;
  } catch (e) { if (chat.isConnected) $('#rooms').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  drawRooms();
  if (!id && desktop()) id = Chat.defaultRoom();
  if (id) await Chat.open(id);
};
Chat.defaultRoom = () => (Chat.rooms.find(r => r.id === 'geral' && !r.archived && !r.removed) || Chat.rooms.find(r => !r.archived && !r.removed))?.id;
Chat.room = () => Chat.rooms.find(r => r.id === Chat.cur);
Chat.leave = () => {
  stopRecording(); Chat.audio?.pause(); Chat.audio = null;
  $$('.chat-menu').forEach(m => m.remove());
  Object.assign(Chat, { cur: null, loading: false, load: Chat.load + 1, msgs: [], mention: null, syncMore: false });
  $('#chat')?.classList.remove('open');
  const convo = $('#convo'); if (convo) convo.innerHTML = chatEmpty();
};
function chatList() {
  if (location.hash !== '#/chat') { location.hash = '#/chat'; return; }
  Chat.leave(); drawRooms();
  const id = Chat.defaultRoom(); if (desktop() && id) Chat.open(id);
}

function roomAvatar(r) {
  return r.kind === 'bot' ? seal() : r.kind === 'dm' ? avatar(App.users[r.peer] || { name: 'Conversa' }, 'md', true) : '<span class="chat-hash" aria-hidden="true">#</span>';
}
function roomItem(r) {
  const n = App.roomUnread[r.id] || 0, on = Chat.cur === r.id;
  const desc = r.kind === 'dm' ? (App.online.has(r.peer) ? 'Online agora' : '@' + (App.users[r.peer]?.username || 'membro')) : r.description || 'Canal do clube';
  return `<button type="button" class="ritem ${on ? 'on' : ''}" data-r="${esc(r.id)}" ${on ? 'aria-current="true"' : ''}>${roomAvatar(r)}<span class="chat-room-label"><b>${esc(roomTitle(r))}</b><small>${esc(desc)}</small></span><span class="badge" data-b="${esc(r.id)}" ${n ? '' : 'hidden'}>${n > 99 ? '99+' : n}</span></button>`;
}
function drawRoomItems() {
  const list = $('#chat-room-list'); if (!list) return;
  const q = chatKey(Chat.filter);
  const rooms = Chat.rooms.filter(r => !r.removed && r.kind !== 'bot' && !!r.archived === Chat.archive && (!q || chatKey([roomTitle(r), r.description, App.users[r.peer]?.username].filter(Boolean).join(' ')).includes(q)));
  const dm = rooms.filter(r => r.kind === 'dm').sort(roomSort), ch = rooms.filter(r => r.kind === 'channel');
  if (Chat.archive) {
    list.innerHTML = rooms.length ? `<div class="chat-section-title">Conversas arquivadas</div>${rooms.sort(roomSort).map(roomItem).join('')}` : `<p class="chat-side-empty">${q ? 'Nenhuma conversa encontrada.' : 'As conversas que arquivares aparecem aqui.'}</p>`;
    return;
  }
  list.innerHTML = `<div class="chat-section-title">Canais ${isAdmin() ? chatButton('nch', 'Criar canal', ic('plus')) : ''}</div>${ch.map(roomItem).join('')}
    <div class="chat-section-title">Mensagens directas ${chatButton('ndm', 'Nova conversa', ic('plus'))}</div>${dm.map(roomItem).join('') || `<p class="chat-side-empty">${q ? 'Nenhuma conversa directa encontrada.' : 'Usa + para falar com um membro.'}</p>`}`;
}
function drawRooms() {
  const box = $('#rooms'); if (!box) return;
  const count = Chat.rooms.filter(r => r.archived && !r.removed && r.kind !== 'bot').length;
  box.innerHTML = `<div class="chat-room-head"><span class="chat-overline">COMUNIDADE IMTELC</span><h2>Bate-papo</h2><span class="chat-online"><i></i><span id="chat-online-count">${App.online.size} online agora</span></span></div>
    <label class="chat-room-search">${ic('search')}<input id="chat-room-filter" type="search" placeholder="Procurar conversa" aria-label="Procurar conversa" value="${esc(Chat.filter || '')}"></label>
    <button type="button" class="chat-support" id="chat-help">${seal()}<span class="chat-room-label"><b>Assistente IMTELC</b><small>Guia rápido do portal</small></span>${ic('back', 'chat-next')}</button>
    <div class="chat-room-tabs" aria-label="Mostrar conversas"><button type="button" id="chat-active" aria-pressed="${!Chat.archive}">${ic('chat')} Activas</button><button type="button" id="chat-archived" aria-pressed="${Chat.archive}">${chatIcon('archive')} Arquivadas${count ? `<small>${count}</small>` : ''}</button></div>
    <div id="chat-room-list"></div>`;
  drawRoomItems();
  $('#chat-room-filter').oninput = e => { Chat.filter = e.target.value; drawRoomItems(); };
  box.onclick = e => {
    const room = e.target.closest('[data-r]');
    if (room) { if (location.hash !== chatRoute(room.dataset.r)) location.hash = chatRoute(room.dataset.r); else if (Chat.cur !== room.dataset.r) Chat.open(room.dataset.r); return; }
    const id = e.target.closest('button')?.id;
    if (id === 'chat-help') return openChatHelp();
    if (id === 'nch') return newChannel();
    if (id === 'ndm') return newConversation();
    if (id === 'chat-active' || id === 'chat-archived') { Chat.archive = id === 'chat-archived'; Chat.filter = ''; drawRooms(); document.getElementById(id)?.focus(); }
  };
}
async function reloadRooms() { const r = await GET('/api/rooms'); if (Chat.mounted) { Chat.rooms = r.rooms; drawRooms(); } return r.rooms; }
async function newChannel() {
  const v = await promptBox('Nome do novo canal', '', 'ex.: robotica');
  if (v?.trim()) try { const r = await POST('/api/rooms', { name: v }); if (Chat.mounted) location.hash = chatRoute(r.id); toast('Canal criado.', 'ok'); } catch (e) { toast(e.message, 'bad'); }
}
function chatPicker(title, desc, items, run) {
  const s = openSheet(`<h3>${esc(title)}</h3><p class="chat-sheet-desc">${esc(desc)}</p><label class="chat-room-search">${ic('search')}<input type="search" placeholder="Pesquisar" aria-label="Pesquisar"></label><div class="chat-picker-list"></div>`, { cls: 'chat-sheet' });
  const input = $('input', s.el), list = $('.chat-picker-list', s.el); let busy = false;
  function draw() {
    const q = chatKey(input.value);
    list.innerHTML = items.filter(x => chatKey(x.name + ' ' + x.detail).includes(q)).map(x => `<button type="button" data-pick="${esc(x.id)}">${x.pic}<span class="chat-room-label"><b>${esc(x.name)}</b><small>${esc(x.detail)}</small></span>${ic('back', 'chat-next')}</button>`).join('') || '<p class="chat-side-empty">Nenhum resultado.</p>';
  }
  list.onclick = async e => {
    const b = e.target.closest('[data-pick]'); if (!b || busy) return;
    busy = true; input.disabled = true; btnBusy(b, true);
    try { await run(b.dataset.pick); if (s.el.isConnected) s.close(); }
    catch (e) { toast(e.message, 'bad'); }
    finally { busy = false; input.disabled = false; btnBusy(b, false); }
  };
  input.oninput = draw; draw();
  if (desktop()) input.focus();
}
function newConversation() {
  const list = Object.values(App.users).filter(u => u.id !== App.user.id && u.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
  chatPicker('Nova conversa', 'Escolhe um membro para lhe escrever em privado.', list.map(u => ({ id: u.id, name: u.name, detail: '@' + u.username, pic: avatar(u, 'md', true) })), openDirect);
}
async function openDirect(user) {
  const r = await POST('/api/rooms/dm', { user });
  if (Chat.mounted) location.hash = chatRoute(r.id);
}
Chat.badges = function () {
  const box = $('#chat'); if (!box) { stopRecording(); return; }
  if (!Chat.cur) stopRecording();
  $$('[data-b]', box).forEach(b => { const n = App.roomUnread[b.dataset.b] || 0; b.hidden = !n; b.textContent = n > 99 ? '99+' : n; });
  const count = $('#chat-online-count'); if (count) count.textContent = `${App.online.size} online agora`;
  const status = $('#peerst'), room = Chat.room();
  if (status && room?.kind === 'dm') { status.classList.toggle('online', App.online.has(room.peer)); status.textContent = App.online.has(room.peer) ? 'Online agora' : 'Mensagem directa'; }
  if (!Chat.loading && (!Chat.roomsChecked || Date.now() - Chat.roomsChecked > 8000) &&
      Object.keys(App.roomUnread).some(id => App.roomUnread[id] && !Chat.rooms.some(r => r.id === id && !r.removed))) {
    Chat.roomsChecked = Date.now(); reloadRooms().catch(() => {});
  }
};

Chat.open = async function (rawId) {
  const chat = $('#chat'); if (!chat) return;
  let id; try { id = decodeURIComponent(rawId); } catch { id = rawId; }
  const seq = ++Chat.load;
  stopRecording(); Chat.audio?.pause(); Chat.audio = null;
  $$('.chat-menu').forEach(m => m.remove());
  const existing = Chat.rooms.find(r => r.id === id);
  if (!existing || existing.removed) { try { await reloadRooms(); } catch (e) { toast(e.message, 'bad'); } }
  if (!chat.isConnected || !Chat.mounted || seq !== Chat.load) return;
  const room = Chat.rooms.find(r => r.id === id);
  if (!room) {
    if (location.hash === chatRoute(id)) location.hash = '#/chat';
    else { Chat.cur = null; chat.classList.remove('open'); $('#convo').innerHTML = chatEmpty(); drawRooms(); }
    return;
  }
  Object.assign(Chat, { cur: id, msgs: [], more: false, cursor: '', beforeCursor: '', clearedAt: 0, after: 0, replyTo: null, editing: null, newCount: 0, atBottom: true, mention: null, sending: false, archive: !!room.archived, loading: true, pending: [], olderBusy: false, syncMore: false });
  chat.classList.add('open'); drawRooms();
  const online = room.kind === 'dm' && App.online.has(room.peer);
  $('#convo').innerHTML = `<header class="chead">${chatButton('cb', 'Voltar às conversas', ic('back'), 'back')}${roomAvatar(room)}
      <div class="chat-room-label"><b>${esc(roomTitle(room))}</b><small id="peerst" class="${online ? 'online' : ''}">${esc(room.kind === 'dm' ? (online ? 'Online agora' : 'Mensagem directa') : room.kind === 'bot' ? 'Conversa privada · Guia do portal' : room.description || 'Canal do clube')}</small></div><div class="chat-head-tools">${room.kind === 'bot' ? '' : chatButton('chat-head-help', 'Assistente IMTELC', chatIcon('help'))}${chatButton('chat-room-menu', 'Opções da conversa', ic('more'))}</div></header>
    ${room.archived ? `<div class="chat-archive-notice">${chatIcon('archive')} <span>Esta conversa está arquivada.</span><button type="button" id="chat-unarchive">Desarquivar</button></div>` : ''}
    ${room.kind === 'bot' ? '' : '<div class="chat-retention">' + ic('clock') + '<p>Fotos e áudios do chat são apagados automaticamente à meia-noite (hora de Luanda). <span>O texto fica.</span></p></div>'}
    <div class="chat-thread"><div class="msgs" id="msgs" role="region" aria-label="Histórico de mensagens" tabindex="0"><div class="spin chat-spinner" role="status" aria-label="A carregar mensagens"></div></div>
    <button class="jump" id="jump" type="button" aria-label="Ir para as mensagens recentes" hidden>${chatIcon('down')}<span class="badge" id="jn" hidden></span></button></div>
    <div class="compose" id="compose"><div id="rp"></div><div class="mpop card" id="mpop" hidden></div>
      <div class="cbar" id="cbar">${room.kind === 'bot' ? '' : chatButton('emo', 'Emojis', ic('smile'), 'ibtn') + chatButton('img', 'Enviar foto', ic('camera'), 'ibtn')}
        <textarea id="ta" rows="1" maxlength="2000" aria-label="Mensagem" placeholder="${room.kind === 'bot' ? 'Pergunta sobre o portal…' : 'Mensagem…'}"></textarea>
        ${room.kind === 'bot' ? '' : chatButton('mic', 'Gravar áudio', ic('mic'), 'ibtn')}${chatButton('snd', 'Enviar', ic('send'), 'ibtn send')}</div></div>`;
  $('#cb').onclick = () => { stopRecording(); Chat.audio?.pause(); chatList(); };
  if ($('#chat-head-help')) $('#chat-head-help').onclick = openChatHelp;
  $('#chat-room-menu').onclick = e => openRoomMenu(room, e.currentTarget);
  const undoArchive = $('#chat-unarchive'); if (undoArchive) undoArchive.onclick = () => manageRoom(room, 'unarchive');
  wireCompose(); wireMessages($('#msgs'));
  try {
    const r = await GET(`${chatRoomURL(id)}/messages`);
    if (Chat.cur !== id || seq !== Chat.load || !chat.isConnected) return;
    Chat.msgs = r.messages; Chat.more = r.more; Chat.after = Number(r.now) - 3000; Chat.cursor = r.cursor; Chat.beforeCursor = r.before_cursor; Chat.clearedAt = Number(r.cleared_at) || 0;
    const queued = Chat.pending; Chat.loading = false; Chat.pending = [];
    renderAll();
    if (queued.length) Chat.onSync(queued, r.now);
    scrollEnd(); markRead(); App.syncNow();
  } catch (e) {
    if (Chat.cur !== id || seq !== Chat.load || !chat.isConnected) return;
    Chat.loading = false; $('#msgs').innerHTML = `<div class="err">${esc(e.message)}</div>`;
  }
};

/* Composição e menções */
const composeIs = (id, ta) => Chat.cur === id && ta?.isConnected;
function wireCompose() {
  const ta = $('#ta'), snd = $('#snd'), mic = $('#mic'), img = $('#img'), emo = $('#emo');
  const id = Chat.cur, pop = $('#mpop');
  ta.oninput = () => {
    const has = !!ta.value.trim();
    snd.disabled = !has || Chat.sending; if (mic) { mic.hidden = has; mic.disabled = Chat.sending; }
    if (img) img.disabled = Chat.sending || !!Chat.editing;
    ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 120) + 'px';
    mentionCheck();
  };
  ta.onkeydown = e => {
    if (e.isComposing) return;
    if (Chat.mention && !pop.hidden && pop.dataset.k === 'men') {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mentionMove(e.key === 'ArrowDown' ? 1 : -1); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); mentionPick(Chat.mention.sel); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover:hover)').matches) { e.preventDefault(); sendText(); }
    if (e.key === 'Escape') { if (!pop.hidden) closeComposePop(); else cancelReply(); }
  };
  ta.onkeyup = e => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) mentionCheck(); };
  ta.onclick = mentionCheck;
  snd.onclick = () => sendText(); if (mic) mic.onclick = startRec;
  if (img) img.onclick = async () => {
    const f = await pickFile('image/*'); if (!f || !composeIs(id, ta) || Chat.sending || Chat.editing) return;
    const caption = ta.value, reply = Chat.replyTo?.id;
    Chat.sending = true; ta.oninput(); closeComposePop();
    try {
      toast('A enviar foto…'); const up = await uploadChatMedia(id, f);
      await POST(`${chatRoomURL(id)}/messages`, { kind: 'image', file: up.id, body: caption.trim(), reply_to: reply });
      if (composeIs(id, ta)) { if (ta.value === caption) ta.value = ''; Chat.replyTo = null; drawReply(); Chat.atBottom = true; }
      App.syncNow();
    } catch (e) { toast(e.message, 'bad'); }
    finally { if (composeIs(id, ta)) { Chat.sending = false; ta.oninput(); } }
  };
  if (emo) emo.onclick = () => {
    if (!pop.hidden && pop.dataset.k === 'emo') return closeComposePop();
    Chat.mention = null; pop.dataset.k = 'emo'; pop.hidden = false;
    pop.innerHTML = `<div class="chat-emoji-list">${EMO.map(e => `<button type="button" data-e="${e}">${e}</button>`).join('')}</div>`;
    pop.onclick = ev => { const b = ev.target.closest('[data-e]'); if (!b) return; ta.setRangeText(b.dataset.e, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); ta.oninput(); };
  };
  ta.oninput();
}
async function uploadChatMedia(room, blob, mime) {
  const media = mime ? blob : await shrink(blob, 1280, .8);
  return POST('/api/files', { mime: mime || 'image/jpeg', data: await readB64(media), room_id: room });
}
function closeComposePop() { const pop = $('#mpop'); if (pop) pop.hidden = true; Chat.mention = null; $('#ta')?.removeAttribute('aria-activedescendant'); }
function drawReply() {
  const rp = $('#rp'); if (!rp) return;
  const m = Chat.replyTo || Chat.editing;
  rp.innerHTML = m ? `<div class="reply">${ic(Chat.editing ? 'edit' : 'reply')}<span class="chat-room-label"><b>${Chat.editing ? 'A editar mensagem' : 'A responder a ' + esc(m.name)}</b><small>${esc(msgSummary(m))}</small></span>${chatButton('rx', 'Cancelar', ic('x'))}</div>` : '';
  if ($('#rx')) $('#rx').onclick = cancelReply;
}
function cancelReply() { const ta = $('#ta'); if (ta && Chat.editing) ta.value = ''; Chat.replyTo = null; Chat.editing = null; drawReply(); ta?.oninput(); }
async function sendText(prefill) {
  const ta = $('#ta'), id = Chat.cur; if (!ta || !id || Chat.sending) return;
  const original = ta.value, body = prefill || original.trim(); if (!body) return;
  const editing = Chat.editing, reply = Chat.replyTo;
  Chat.sending = true; ta.oninput(); closeComposePop();
  try {
    if (editing) await PUT(chatMsgURL(editing.id), { body });
    else await POST(`${chatRoomURL(id)}/messages`, { kind: 'text', body, reply_to: reply?.id });
    if (composeIs(id, ta)) { if (!prefill && ta.value === original) ta.value = ''; Chat.replyTo = null; Chat.editing = null; drawReply(); if (!editing) Chat.atBottom = true; if (desktop() && !prefill) ta.focus(); }
    App.syncNow();
  } catch (e) { toast(e.message, 'bad'); }
  finally { if (composeIs(id, ta)) { Chat.sending = false; ta.oninput(); } }
}
function mentionCheck() {
  const ta = $('#ta'), pop = $('#mpop');
  const match = isAdmin() && Chat.room()?.kind !== 'bot' && /(?:^|[\s(])@([a-z0-9_.]*)$/i.exec(ta.value.slice(0, ta.selectionStart));
  if (!match) { if (pop.dataset.k === 'men') closeComposePop(); return; }
  const q = chatKey(match[1]), room = Chat.room();
  const list = Object.values(App.users).filter(u => u.id !== App.user.id && u.status === 'active' && (room.kind !== 'dm' || room.peer === u.id) && (chatKey(u.username).startsWith(q) || chatKey(u.name).split(' ').some(w => w.startsWith(q)))).slice(0, 6);
  if (room.kind === 'channel' && 'todos'.startsWith(q)) list.unshift({ id: '*', username: 'todos', name: 'Todos os membros' });
  if (!list.length) { if (pop.dataset.k === 'men') closeComposePop(); return; }
  Chat.mention = { list, sel: 0, start: ta.selectionStart - match[1].length - 1 }; pop.dataset.k = 'men'; pop.hidden = false;
  pop.innerHTML = `<div class="chat-mention-heading">${chatIcon('mention')} Mencionar membros</div>` + list.map((u, i) => `<button type="button" id="chat-men-${i}" class="${i === 0 ? 'on' : ''}" data-i="${i}">${u.id === '*' ? '<span class="chat-hash">@</span>' : avatar(u, 'sm')}<span class="chat-room-label"><b>${esc(u.name)}</b><small>@${esc(u.username)}</small></span></button>`).join('');
  pop.onmousedown = e => { if (e.target.closest('[data-i]')) e.preventDefault(); };
  pop.onclick = e => { const b = e.target.closest('[data-i]'); if (b) mentionPick(+b.dataset.i); };
}
function mentionMove(d) {
  const m = Chat.mention; if (!m) return;
  m.sel = (m.sel + d + m.list.length) % m.list.length;
  $$('#mpop [data-i]').forEach((b, i) => { b.classList.toggle('on', i === m.sel); if (i === m.sel) b.scrollIntoView({ block: 'nearest' }); });
}
function mentionPick(i) {
  const ta = $('#ta'), m = Chat.mention, u = m?.list[i]; if (!u) return;
  if (ta.selectionStart <= m.start || !/^@[a-z0-9_.]*$/i.test(ta.value.slice(m.start, ta.selectionStart))) { closeComposePop(); return; }
  const suffix = /^[a-z0-9_.]*/i.exec(ta.value.slice(ta.selectionStart))[0];
  ta.setRangeText('@' + u.username + ' ', m.start, ta.selectionStart + suffix.length, 'end'); closeComposePop(); ta.focus(); ta.oninput();
}

/* Histórico e sincronização */
const group = (a, b) => a && a.user === b.user && !a.deleted && !b.deleted && Number(b.created_at) - Number(a.created_at) < 5 * 60e3 && sameDay(new Date(Number(a.created_at)), new Date(Number(b.created_at)));
function bars(id) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return Array.from({ length: 24 }, () => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; return 6 + (h >>> 8) % 22; }); }
function msgHTML(m, prev) {
  const me = m.user === App.user.id, cont = group(prev, m), day = !prev || !sameDay(new Date(Number(prev.created_at)), new Date(Number(m.created_at)));
  let content = '';
  if (m.deleted) content = `<div class="chat-media-note">${ic('ban')} Mensagem apagada</div>`;
  else {
    if (m.forwarded) content += `<div class="chat-forwarded">${chatIcon('forward')} Reencaminhada</div>`;
    if (m.reply) {
      const orig = Chat.msgs.find(x => x.id === m.reply.id);
      content += `<button type="button" class="quote" data-q="${esc(m.reply.id)}"><b>${esc(m.reply.name || 'Resposta')}</b><span>${esc(orig ? msgSummary(orig) : m.reply.text)}</span></button>`;
    }
    if (mediaExpired(m)) content += expiredHTML(m.kind);
    else if (m.kind === 'image') content += `<button type="button" class="chat-photo" data-zoom="${esc(chatFileURL(m.file))}" aria-label="Ver foto"> <img class="ph" src="${esc(chatFileURL(m.file))}" alt="Foto enviada no chat" loading="lazy"> </button>`;
    else if (m.kind === 'audio') content += `<div class="maud" data-au="${esc(m.file)}"><button type="button" class="pl" aria-label="Reproduzir áudio">${ic('play')}</button><div class="bar" aria-hidden="true">${bars(m.id).map(h => `<i style="height:${h}px"></i>`).join('')}</div><small>0:00</small></div>`;
    if (m.body) content += `<div class="tx">${fmtText(m.body, App.user.username)}</div>`;
  }
  const reactions = m.reactions || [];
  const rx = !m.deleted && reactions.length ? `<div class="rx">${reactions.map(r => `<button type="button" class="${r.me ? 'me' : ''}" data-rx="${esc(r.e)}" aria-pressed="${!!r.me}">${esc(r.e)} ${esc(r.n)}</button>`).join('')}</div>` : '';
  const name = m.bot ? 'Assistente IMTELC' : m.name;
  return `<div class="mw" data-id="${esc(m.id)}">${day ? `<div class="day">${fDay(Number(m.created_at))}</div>` : ''}<div class="m ${me ? 'me' : ''} ${cont ? 'cont' : ''} ${m.bot ? 'chat-bot-msg' : ''}" data-id="${esc(m.id)}">${me ? '' : m.bot ? seal() : avatar({ id: m.user, name: m.name, avatar: m.avatar }, 'sm')}
    <div class="bub ${m.deleted ? 'del' : ''}">${!me && !cont ? `<div class="nm">${esc(name)}${m.bot ? '<i>GUIA</i>' : m.cargo ? `<i>${esc(m.cargo)}</i>` : m.role === 'admin' ? '<i>Admin</i>' : ''}</div>` : ''}${content}${rx}
    <div class="tm">${m.edited && !m.deleted ? '<span>editada ·</span>' : ''}<time>${fTime(Number(m.created_at))}</time></div></div>
    <button type="button" class="mact chat-icon" data-act aria-label="Opções da mensagem">${ic('more')}</button></div></div>`;
}
function expiredHTML(kind) { return `<div class="chat-media-note">${ic('clock')} ${mediaLabel(kind)} removid${kind === 'image' ? 'a' : 'o'} automaticamente</div>`; }
const botTopics = ['Como uso o chat?', 'Como vejo a agenda?', 'Como ganho XP?', 'Como uso o cartão de membro?'];
function botWelcome() {
  return `<section class="chat-bot-welcome">${seal()}<div><span class="chat-overline">GUIA DO CLUBE</span><h3>Olá! Como posso ajudar?</h3><p>Experimenta uma das perguntas abaixo ou escreve a tua dúvida.</p><div class="chat-prompts">${botTopics.map(q => `<button type="button" data-prompt="${esc(q)}">${esc(q)}</button>`).join('')}</div></div></section>`;
}
function renderAll() {
  const box = $('#msgs'); if (!box) return;
  const bot = Chat.room()?.kind === 'bot';
  box.innerHTML = (Chat.more ? '<div class="tail"><button type="button" id="older">Carregar mensagens anteriores</button></div>' : bot ? botWelcome() : '') + (Chat.msgs.length ? Chat.msgs.map((m, i) => msgHTML(m, Chat.msgs[i - 1])).join('') : bot ? '' : `<div class="chat-thread-empty">${ic('chat')}<h3>A conversa começa aqui</h3><p>Envia a primeira mensagem para quebrar o gelo.</p></div>`);
  stopDetachedAudio();
  const o = $('#older'); if (o) o.onclick = loadOlder;
}
function findMessage(id, box = $('#msgs')) { return box?.querySelector(`.mw[data-id="${CSS.escape(String(id))}"]`); }
function captureScroll(box) {
  const bounds = box.getBoundingClientRect();
  const first = [...box.querySelectorAll('.mw')].find(w => w.getBoundingClientRect().bottom > bounds.top);
  return { id: first?.dataset.id, y: first?.getBoundingClientRect().top, height: box.scrollHeight, top: box.scrollTop };
}
function restoreScroll(box, a) {
  if (a.id) {
    const w = findMessage(a.id, box);
    if (w) { box.scrollTop += w.getBoundingClientRect().top - a.y; return; }
  }
  box.scrollTop = Math.max(0, Math.min(a.top, box.scrollHeight - box.clientHeight));
}
async function loadOlder() {
  const box = $('#msgs'), id = Chat.cur, seq = Chat.load, cursor = Chat.beforeCursor;
  if (!box || !cursor || !Chat.more || Chat.olderBusy) return false;
  Chat.olderBusy = true; const button = $('#older'); btnBusy(button, true);
  try {
    const r = await GET(`${chatRoomURL(id)}/messages?before_cursor=${encodeURIComponent(cursor)}`);
    if (!box.isConnected || Chat.load !== seq) return false;
    const a = captureScroll(box);
    Chat.msgs = [...r.messages.filter(m => !m.hidden && !Chat.msgs.some(x => x.id === m.id) && (!Chat.clearedAt || Number(m.created_at) > Chat.clearedAt)), ...Chat.msgs];
    Chat.beforeCursor = r.before_cursor; Chat.more = r.more && cursor !== r.before_cursor; renderAll(); restoreScroll(box, a);
    return true;
  } catch (e) { toast(e.message, 'bad'); return false; }
  finally { if (Chat.load === seq) Chat.olderBusy = false; btnBusy(button, false); }
}
function scrollEnd(smooth = false) {
  const b = $('#msgs'); if (!b) return;
  const motion = smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches;
  b.scrollTo({ top: b.scrollHeight, behavior: motion ? 'smooth' : 'auto' });
  Chat.newCount = 0; const j = $('#jump'); if (j) j.hidden = true;
}
let readT;
function markRead() {
  if (!Chat.cur || document.hidden || !Chat.atBottom) return;
  const id = Chat.cur, seq = Chat.load;
  clearTimeout(readT); readT = setTimeout(() => { if (seq !== Chat.load || !Chat.atBottom || document.hidden) return; POST(`${chatRoomURL(id)}/read`).catch(() => {}); App.roomUnread[id] = 0; App.updateBadges(); }, 350);
}
Chat.onSync = function (list, now, delta = {}) {
  const box = $('#msgs'); if (!box || !Chat.cur) return;
  if (Chat.loading) { if (list?.length) Chat.pending.push(...list); return; }
  if (delta.cursor != null) Chat.cursor = delta.cursor;
  if (now != null) Chat.after = Number(now) - 3000;
  const cleared = Number(delta.cleared_at) || 0;
  if (!list?.length && cleared <= Chat.clearedAt) return;
  const bottom = Chat.atBottom, anchor = bottom ? null : captureScroll(box);
  const originalLast = Chat.msgs.at(-1)?.created_at;
  const by = new Map(Chat.msgs.map(m => [m.id, m]));
  const fresh = [], affected = new Set(); let restructure = false;
  if (cleared > Chat.clearedAt) {
    Chat.clearedAt = cleared; Chat.more = false; Chat.beforeCursor = '';
    for (const m of by.values()) if (Number(m.created_at) <= cleared) by.delete(m.id);
    restructure = true;
  }
  const hidden = new Set((list || []).filter(m => m.hidden).map(m => m.id));
  for (const m of list || []) {
    if (m.hidden) { if (by.delete(m.id)) restructure = true; continue; }
    if (Chat.clearedAt && Number(m.created_at) <= Chat.clearedAt) continue;
    const prev = by.get(m.id);
    if (prev) {
      if (JSON.stringify(prev) === JSON.stringify(m)) continue;
      affected.add(m.id);
    } else if (originalLast == null || Number(m.created_at) >= Number(originalLast)) fresh.push(m);
    else if (Number(m.created_at) < Number(Chat.msgs[0]?.created_at) && Chat.more) continue;
    else restructure = true;
    by.set(m.id, m);
  }
  if (hidden.size) for (const m of by.values()) {
    if (hidden.has(m.reply?.id) && m.reply.name) {
      by.set(m.id, { ...m, reply: { id: m.reply.id, name: '', text: 'Mensagem indisponível' } });
      affected.add(m.id);
    }
  }
  Chat.msgs = [...by.values()].sort((a, b) => Number(a.created_at) - Number(b.created_at) || a.id.localeCompare(b.id));
  if (restructure || fresh.length || affected.size) {
    if (!restructure && !fresh.length) {
      for (const [i, m] of Chat.msgs.entries()) {
        if (affected.has(m.id) || affected.has(Chat.msgs[i - 1]?.id) || affected.has(m.reply?.id)) { const w = findMessage(m.id, box); if (w) w.outerHTML = msgHTML(m, Chat.msgs[i - 1]); }
      }
    } else if (!restructure && !affected.size && fresh.length && originalLast != null && fresh.every(m => Number(m.created_at) > Number(originalLast))) {
      const sorted = Chat.msgs.slice(-fresh.length), index = Chat.msgs.length - fresh.length;
      box.insertAdjacentHTML('beforeend', sorted.map((m, i) => msgHTML(m, Chat.msgs[index + i - 1])).join(''));
    } else renderAll();
    stopDetachedAudio();
    if (bottom || fresh.some(m => m.user === App.user.id)) { scrollEnd(); markRead(); }
    else if (anchor) restoreScroll(box, anchor);
  }
  const other = fresh.filter(m => m.user !== App.user.id);
  if (!bottom && other.length && !fresh.some(m => m.user === App.user.id)) {
    Chat.newCount += other.length; const j = $('#jump'), n = $('#jn'); j.hidden = false; n.hidden = false; n.textContent = Chat.newCount;
  }
  if (other.length && document.hidden) { const m = other.at(-1); notifySys(m.name, msgSummary(m), chatRoute(Chat.cur)); }
};

/* Acções de conversa e mensagem */
function openChatHelp() {
  const bot = Chat.rooms.find(r => r.kind === 'bot');
  if (!bot) return toast('O assistente não está disponível. Tenta novamente daqui a pouco.', 'bad');
  if (Chat.cur === bot.id) return;
  if (location.hash === chatRoute(bot.id)) Chat.open(bot.id); else location.hash = chatRoute(bot.id);
}
function chatMenu(anchor, html, run) {
  const menu = popMenu(anchor, html, run); menu.classList.add('chat-menu');
  menu.style.left = Math.max(8, Math.min(parseFloat(menu.style.left), innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(parseFloat(menu.style.top), innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.onkeydown = e => {
    if (e.key === 'Escape') { menu.remove(); anchor.focus({ preventScroll: true }); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const items = $$('button', menu), at = items.indexOf(document.activeElement); items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
  };
  if (desktop() && anchor.matches('button') && document.activeElement === anchor) $('button', menu)?.focus({ preventScroll: true });
  return menu;
}
const menuItem = (a, title, icon, bad = false) => `<button type="button" data-a="${a}"${bad ? ' class="dg"' : ''}>${icon}${title}</button>`;
function openRoomMenu(room, anchor) {
  chatMenu(anchor,
    (room.kind === 'bot' ? '' : menuItem(room.archived ? 'unarchive' : 'archive', room.archived ? 'Desarquivar conversa' : 'Arquivar conversa', chatIcon('archive'))) +
    menuItem('clear', 'Limpar histórico para mim', ic('trash'), true) +
    (room.kind === 'bot' ? '' : menuItem('remove', 'Eliminar conversa para mim', ic('x'), true)),
  a => manageRoom(room, a));
}
async function manageRoom(room, action) {
  const id = room.id, seq = Chat.load;
  if (action === 'clear' || action === 'remove') {
    const remove = action === 'remove';
    const okay = await confirmBox(remove ? 'Eliminar a conversa só para ti? As mensagens dos outros membros não serão afectadas.' : 'Limpar o histórico só para ti? Os outros membros continuam a ver as mensagens.', remove ? 'Eliminar' : 'Limpar');
    if (!okay) return;
  }
  try {
    if (action === 'archive' || action === 'unarchive') {
      const archived = action === 'archive';
      await POST(`${chatRoomURL(id)}/archive`, { archived }); room.archived = archived;
      if (Chat.load === seq && Chat.cur === id) {
        if (!archived) { await Chat.open(id); }
        else { Chat.archive = false; chatList(); }
      } else drawRooms();
      toast(archived ? 'Conversa arquivada.' : 'Conversa desarquivada.', 'ok');
    } else {
      const remove = action === 'remove';
      const r = await POST(`${chatRoomURL(id)}/clear`, { remove });
      if (remove) { room.removed = true; room.archived = false; }
      if (Chat.load === seq && Chat.cur === id) {
        if (remove) { Chat.archive = false; chatList(); }
        else {
          cancelReply();
          if (r.cleared_at) Chat.onSync([], Date.now(), { cleared_at: r.cleared_at }); else await Chat.open(id);
        }
      } else drawRooms();
      toast(remove ? 'Conversa eliminada só para ti.' : 'Histórico limpo só para ti.', 'ok');
    }
    App.syncNow();
  } catch (e) { toast(e.message, 'bad'); }
}
function wireMessages(box) {
  box.onscroll = () => {
    const prev = Chat.atBottom;
    Chat.atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 85;
    if (Chat.atBottom) { Chat.newCount = 0; $('#jump').hidden = true; if (!prev) markRead(); }
    else $('#jump').hidden = false;
  };
  box.onclick = msgClick;
  box.oncontextmenu = e => { const b = e.target.closest('.bub'); if (!b) return; e.preventDefault(); openMsgMenu(b.closest('.m'), b); };
  box.addEventListener('error', e => {
    const button = e.target.closest?.('[data-zoom]'); if (button) button.outerHTML = `<div class="chat-media-note">${ic('image')} Foto indisponível</div>`;
  }, true);
  let lp;
  box.addEventListener('touchstart', e => {
    const b = e.target.closest('.bub'); if (!b || e.target.closest('button,a,.maud')) return;
    lp = setTimeout(() => openMsgMenu(b.closest('.m'), b), 530);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(t => box.addEventListener(t, () => clearTimeout(lp), { passive: true }));
  $('#jump').onclick = () => scrollEnd(true);
}
async function jumpToReply(id) {
  const seq = Chat.load;
  let row = findMessage(id);
  for (let i = 0; !row && Chat.more && i < 12; i++) {
    if (!await loadOlder() || seq !== Chat.load) break;
    row = findMessage(id);
  }
  if (seq !== Chat.load) return;
  if (!row) return toast('A mensagem original já não está disponível aqui.');
  const b = $('.bub', row);
  b.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  b.classList.add('hl'); setTimeout(() => b.classList.remove('hl'), 1450);
}
function msgClick(e) {
  let b;
  if ((b = e.target.closest('[data-prompt]'))) { const ta = $('#ta'); if (ta) { if (Chat.editing || Chat.replyTo) cancelReply(); ta.value = b.dataset.prompt; ta.oninput(); return sendText(); } }
  if ((b = e.target.closest('[data-zoom]'))) return lightbox(b.dataset.zoom, 'Foto do chat');
  if ((b = e.target.closest('[data-rx]'))) return react(b.closest('.m').dataset.id, b.dataset.rx);
  if ((b = e.target.closest('[data-q]'))) return jumpToReply(b.dataset.q);
  if ((b = e.target.closest('[data-au]'))) return audioClick(b, e);
  if ((b = e.target.closest('[data-act]'))) return openMsgMenu(b.closest('.m'), b);
  if ((b = e.target.closest('.av[data-u]')) && App.users[b.dataset.u]) showMember(b.dataset.u);
}
async function react(id, emoji) { try { await POST(`${chatMsgURL(id)}/react`, { emoji }); App.syncNow(); } catch (e) { toast(e.message, 'bad'); } }
async function forwardMessage(message) {
  try {
    const all = (await GET('/api/rooms')).rooms;
    const rooms = all.filter(r => !r.removed && !r.archived && r.kind !== 'bot').sort(roomSort);
    return chatPicker('Reencaminhar mensagem', 'Escolhe a conversa de destino.', rooms.map(r => ({ id: r.id, name: roomTitle(r), detail: r.kind === 'dm' ? 'Mensagem directa' : 'Canal do clube', pic: roomAvatar(r) })), async id => {
      await POST(`${chatRoomURL(id)}/messages`, { forward_from: message.id });
      toast('Mensagem reencaminhada para ' + roomTitle(rooms.find(r => r.id === id)) + '.', 'ok'); App.syncNow();
    });
  } catch (e) { toast(e.message, 'bad'); }
}
function openMsgMenu(mEl, anchor) {
  const m = Chat.msgs.find(x => x.id === mEl?.dataset.id); if (!m) return;
  const mine = m.user === App.user.id, canAll = !m.deleted && !m.bot && (mine || isAdmin());
  const seq = Chat.load, botRoom = Chat.room()?.kind === 'bot';
  chatMenu(anchor, (!m.deleted && !botRoom ? `<div class="emo">${QUICK.map(e => `<button type="button" data-a="r:${e}" aria-label="Reagir com ${e}">${e}</button>`).join('')}</div>` : '') +
    (!m.deleted ? menuItem('reply', 'Responder', ic('reply')) : '') +
    (!m.deleted && !botRoom && !mediaExpired(m) ? menuItem('forward', 'Reencaminhar', chatIcon('forward')) : '') +
    (m.body ? menuItem('copy', 'Copiar texto', ic('copy')) : '') +
    (!m.deleted && mine && m.kind === 'text' ? menuItem('edit', 'Editar', ic('edit')) : '') +
    (!m.deleted && !m.bot && !mine && !botRoom && Chat.room()?.kind === 'channel' && App.users[m.user] ? menuItem('dm', 'Mensagem directa', ic('chat')) : '') +
    menuItem('me', 'Apagar para mim', ic('trash'), true) +
    (canAll ? menuItem('everyone', 'Apagar para todos', ic('trash'), true) : ''), async a => {
    if (a.startsWith('r:')) return react(m.id, a.slice(2));
    if (a === 'copy') return copyText(m.body);
    if (a === 'forward') return forwardMessage(m);
    if (a === 'dm') { try { await openDirect(m.user); } catch (e) { toast(e.message, 'bad'); } return; }
    if (a === 'reply' || a === 'edit') {
      if (seq !== Chat.load || !$('#ta')) return;
      const ta = $('#ta'); if (Chat.editing) cancelReply();
      if (a === 'edit') { Chat.editing = m; Chat.replyTo = null; ta.value = m.body; }
      else { Chat.editing = null; Chat.replyTo = m; }
      drawReply(); ta.oninput(); ta.focus(); return;
    }
    const every = a === 'everyone';
    if (!await confirmBox(every ? 'Apagar esta mensagem para todos?' : 'Apagar esta mensagem só para ti?', 'Apagar')) return;
    try {
      await DEL(`${chatMsgURL(m.id)}?scope=${every ? 'everyone' : 'me'}`);
      if (Chat.load === seq) {
        if (Chat.replyTo?.id === m.id || Chat.editing?.id === m.id) cancelReply();
        Chat.onSync([every ? { ...m, deleted: true, body: '', file: null, reactions: [] } : { id: m.id, hidden: true }]);
      }
      App.syncNow();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* Reprodução e gravação de áudio */
const fmtDur = s => Number.isFinite(s) ? Math.floor(s / 60) + ':' + p2(Math.floor(s % 60)) : '0:00';
function stopDetachedAudio() { if (Chat.audio && !Chat.audio._chatEl?.isConnected) { Chat.audio.pause(); Chat.audio = null; } }
function audioClick(el, e) {
  let a = el._a; const btn = $('.pl', el), wave = $$('.bar i', el), lab = $('small', el);
  const toggle = play => { btn.innerHTML = ic(play ? 'play' : 'pause'); btn.setAttribute('aria-label', play ? 'Reproduzir áudio' : 'Pausar áudio'); };
  if (!a) {
    a = el._a = new Audio(chatFileURL(el.dataset.au)); a.preload = 'metadata'; a._chatEl = el;
    a.onloadedmetadata = () => lab.textContent = fmtDur(a.duration);
    a.ontimeupdate = () => { wave.forEach((b, i) => b.classList.toggle('f', a.duration && i / wave.length < a.currentTime / a.duration)); lab.textContent = fmtDur(a.currentTime); };
    a.onended = () => { toggle(true); wave.forEach(b => b.classList.remove('f')); lab.textContent = fmtDur(a.duration); };
    a.onpause = () => toggle(true); a.onplay = () => toggle(false);
    a.onerror = () => { if (el.isConnected) el.outerHTML = `<div class="chat-media-note">${ic('mic')} Áudio indisponível</div>`; };
  }
  const bar = e.target.closest('.bar');
  if (bar && a.duration) { const r = bar.getBoundingClientRect(); a.currentTime = Math.max(0, Math.min(a.duration, ((e.clientX - r.left) / r.width) * a.duration)); if (!a.paused) return; }
  if (Chat.audio && Chat.audio !== a) Chat.audio.pause(); Chat.audio = a;
  if (a.paused) a.play().catch(() => { if (el.isConnected) toast('Não foi possível reproduzir o áudio.', 'bad'); }); else a.pause();
}
async function startRec() {
  if (Chat.rec || Chat.sending) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('O teu navegador não suporta gravação de áudio.', 'bad');
  const id = Chat.cur, ta = $('#ta'), bar = $('#cbar'), mic = $('#mic');
  if (!ta || !bar || !mic) return;
  mic.disabled = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { if (composeIs(id, ta)) toast('Permite o acesso ao microfone para gravar áudio.', 'bad'); return; }
  finally { mic.disabled = false; }
  if (!composeIs(id, ta) || Chat.rec || Chat.sending) { stream.getTracks().forEach(t => t.stop()); return; }
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  let rec;
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); }
  catch { stream.getTracks().forEach(t => t.stop()); return toast('Não foi possível iniciar a gravação.', 'bad'); }
  const t0 = Date.now(), chunks = [], saved = [...bar.childNodes]; let send = false;
  closeComposePop();
  bar.innerHTML = `${chatButton('rc', 'Cancelar gravação', ic('trash'), 'ibtn chat-rec-cancel')}<div class="rec"><i></i><b id="rt">0:00</b><span class="mut sm">A gravar…</span></div>${chatButton('rs', 'Enviar áudio', ic('send'), 'ibtn send')}`;
  const lab = $('#rt'), go = $('#rs'), cancel = $('#rc');
  const state = { cancel: () => { send = false; if (rec.state !== 'inactive') rec.stop(); } }; Chat.rec = state;
  const stop = () => {
    if (rec.state === 'inactive') return;
    send = Date.now() - t0 >= 700;
    if (!send) toast('Mantém a gravação um pouco mais.');
    rec.stop();
  };
  const tick = setInterval(() => { lab.textContent = fmtDur((Date.now() - t0) / 1000); if (Date.now() - t0 >= 180e3) stop(); }, 250);
  const reply = Chat.replyTo?.id;
  const release = () => {
    clearInterval(tick); stream.getTracks().forEach(t => t.stop());
    if (Chat.rec === state) Chat.rec = null;
    if (bar.isConnected && Chat.cur === id) { bar.replaceChildren(...saved); wireCompose(); }
  };
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    release(); if (!send || !composeIs(id, ta)) return;
    Chat.sending = true; ta.oninput();
    try {
      const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
      toast('A enviar áudio…'); const up = await uploadChatMedia(id, new Blob(chunks, { type }), type);
      await POST(`${chatRoomURL(id)}/messages`, { kind: 'audio', file: up.id, reply_to: reply });
      if (composeIs(id, ta)) { Chat.replyTo = null; drawReply(); Chat.atBottom = true; } App.syncNow();
    } catch (e) { toast(e.message, 'bad'); }
    finally { if (composeIs(id, ta)) { Chat.sending = false; ta.oninput(); } }
  };
  rec.onerror = () => { send = false; release(); toast('Não foi possível gravar este áudio.', 'bad'); };
  cancel.onclick = state.cancel; go.onclick = stop;
  try { rec.start(1000); } catch { release(); toast('Não foi possível gravar este áudio.', 'bad'); }
}
