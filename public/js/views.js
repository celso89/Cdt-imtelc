/* Vistas: início (feed), galeria, membros, perfil, administração, convite */
const TYPE = { anuncio: ['Anúncio', 'megaphone'], evento: ['Evento', 'calendar'], actividade: ['Actividade', 'zap'] };
const MES3 = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const typeTag = t => `<span class="tag ${t}">${ic(TYPE[t][1])} ${TYPE[t][0]}</span>`;
const mascotImg = '<img src="/img/mascote.jpg" alt="Mascote do clube">';
const Views = {};

/* ================= INÍCIO ================= */
const Feed = { type: '', q: '', posts: [] };
Views.inicio = async function (el) {
  const u = App.user;
  el.innerHTML = `
    <div class="card welcome"><img src="/img/logo.png" alt=""><div><h2>Olá, ${esc(u.name.split(' ')[0])}! 👋</h2><p>${u.cargo ? esc(u.cargo) + ' · ' : ''}Imaginar é o primeiro passo, inventar é o nosso desafio.</p></div></div>
    <div id="evs"></div>
    <div class="search">${ic('search')}<input class="in" id="fq" placeholder="Pesquisar anúncios, eventos, actividades…" value="${esc(Feed.q)}"></div>
    <div class="chips" id="fchips">${[['', 'Tudo'], ['anuncio', '📢 Anúncios'], ['evento', '📅 Eventos'], ['actividade', '⚡ Actividades']].map(([k, l]) => `<button class="chip ${Feed.type === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <div id="feed" class="feed"><div class="empty"><div class="spin" style="margin:0 auto"></div></div></div>
    ${isEditor() ? `<button class="fab" id="fab">${ic('plus')} Publicar</button>` : ''}`;
  $('#fchips', el).onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; Feed.type = b.dataset.t; $$('#fchips .chip').forEach(c => c.classList.toggle('on', c === b)); loadFeed(); };
  let tm; $('#fq', el).oninput = e => { clearTimeout(tm); tm = setTimeout(() => { Feed.q = e.target.value.trim(); loadFeed(); }, 350); };
  const fab = $('#fab', el); if (fab) fab.onclick = () => openComposer();
  $('#feed', el).onclick = feedClick; $('#evs', el).onclick = e => { const c = e.target.closest('[data-open]'); if (c) openPost(c.dataset.open); };
  await loadFeed();
};
async function loadFeed() {
  const box = $('#feed'); if (!box) return;
  try {
    const { posts } = await GET(`/api/posts?type=${Feed.type}&q=${encodeURIComponent(Feed.q)}`); Feed.posts = posts;
    const now = Date.now() - 36e5; const up = posts.filter(p => p.type === 'evento' && p.event_at >= now).sort((a, b) => a.event_at - b.event_at);
    const evs = $('#evs');
    if (evs) evs.innerHTML = up.length && !Feed.q && Feed.type !== 'anuncio' ? `<div class="sec-t">Próximos eventos</div><div class="evstrip">${up.slice(0, 8).map(p => { const [, month, day] = luandaInput(p.event_at).slice(0,10).split('-').map(Number); return `<div class="card evc" data-open="${p.id}"><div class="dbox"><small>${MES3[month-1]}</small><b>${day}</b></div><div class="grow"><b style="font-size:14px;line-height:1.25;display:block">${esc(p.title)}</b><span class="mut xs">${eventTime(p.event_at)}${p.location ? ' · ' + esc(p.location) : ''}</span><br><span class="xs" style="color:#4ee088">${p.going} vão participar</span></div></div>`; }).join('')}</div>` : '';
    let list = posts; if (Feed.type === 'evento') list = [...posts].sort((a, b) => (a.event_at >= now) === (b.event_at >= now) ? (a.event_at >= now ? a.event_at - b.event_at : b.event_at - a.event_at) : (a.event_at >= now ? -1 : 1));
    box.innerHTML = list.length ? list.map((p, i) => postCard(p, i)).join('') : `<div class="empty" style="grid-column:1/-1">${mascotImg}<h3>Ainda não há nada por aqui</h3><p>${Feed.q ? 'Nenhum resultado para a pesquisa.' : isEditor() ? 'Toca em «Publicar» para criar o primeiro anúncio, evento ou actividade.' : 'Em breve vais ver novidades do clube.'}</p></div>`;
  } catch (e) { box.innerHTML = `<div class="err" style="grid-column:1/-1">${esc(e.message)}</div>`; }
}
function postCard(p, i = 0) {
  const when = p.event_at ? `<span>${ic('calendar')} ${esc(eventFull(p.event_at))}</span>` : '';
  return `<article class="card post" data-open="${p.id}" style="animation-delay:${Math.min(i, 8) * 40}ms">
    ${p.cover ? `<img class="cover" src="/api/files/${p.cover}" alt="" loading="lazy">` : ''}
    <div class="pb"><div class="row">${typeTag(p.type)}${p.pinned ? '<span class="pin">📌 Fixado</span>' : ''}</div>
      <h3>${esc(p.title)}</h3>${p.body ? `<p>${esc(p.body)}</p>` : ''}
      <div class="meta">${when}${p.location ? `<span>${ic('pin')} ${esc(p.location)}</span>` : ''}</div></div>
    <div class="pf">${avatar({ id: p.author, name: p.author_name, avatar: p.author_avatar }, 'sm')}<div class="grow xs mut" style="line-height:1.3"><b style="color:var(--txt)">${esc(p.author_name)}</b><br>${ago(p.created_at)}</div>
      ${p.type !== 'anuncio' ? `<button class="act go ${p.im ? 'on' : ''}" data-rsvp="${p.id}">${ic('check')} ${p.going}</button>` : ''}
      <button class="act ${p.liked ? 'on' : ''}" data-like="${p.id}">${ic('heart')} ${p.likes}</button><span class="act">${ic('chat')} ${p.comments}</span></div></article>`;
}
async function feedClick(e) {
  const like = e.target.closest('[data-like]'), rsvp = e.target.closest('[data-rsvp]');
  if (like || rsvp) { e.stopPropagation(); const b = like || rsvp; const id = b.dataset.like || b.dataset.rsvp;
    try { const r = await POST(`/api/posts/${id}/${like ? 'like' : 'rsvp'}`); b.classList.toggle('on', r.on); b.innerHTML = `${ic(like ? 'heart' : 'check')} ${r.n}`; const p = Feed.posts.find(x => x.id === id); if (p) { if (like) { p.liked = r.on; p.likes = r.n; } else { p.im = r.on; p.going = r.n; } } if (rsvp && r.on) toast('Presença confirmada! 🎉', 'ok'); } catch (er) { toast(er.message, 'bad'); }
    return; }
  const c = e.target.closest('[data-open]'); if (c) openPost(c.dataset.open);
}
async function openPost(id) {
  let post; try { post = (await GET('/api/posts/' + id)).post; } catch (e) { return toast(e.message, 'bad'); }
  const mine = isAdmin() || post.author === App.user.id; const canEdit = isEditor() && mine;
  const s = openSheet(`<div class="detail">
    ${post.cover ? `<img class="cover" src="/api/files/${post.cover}" alt="" data-zoom>` : ''}
    <div class="row">${typeTag(post.type)}${post.pinned ? '<span class="pin">📌 Fixado</span>' : ''}</div>
    <h3 style="font-size:22px;margin:10px 0 6px">${esc(post.title)}</h3>
    <div class="row" style="margin-bottom:6px">${avatar({ id: post.author, name: post.author_name, avatar: post.author_avatar }, 'sm')}<span class="sm mut">${esc(post.author_name)} · ${ago(post.created_at)}</span></div>
    ${post.event_at || post.location ? `<div class="info">${post.event_at ? `<div>${ic('calendar')} ${esc(eventFull(post.event_at))}</div>` : ''}${post.location ? `<div>${ic('pin')} ${esc(post.location)}</div>` : ''}</div>` : ''}
    ${post.body ? `<div class="body">${fmtText(post.body, App.user.username)}</div>` : ''}
    <div class="row wrap" style="margin:14px 0"><button class="act ${post.liked ? 'on' : ''}" id="pl">${ic('heart')} <span>${post.likes}</span></button>
      ${post.type !== 'anuncio' ? `<button class="btn sm ${post.im ? '' : 'ghost'}" id="pg">${post.im ? '✓ Vou participar' : 'Vou participar'} (${post.going})</button>` : ''}
      ${canEdit ? `<span class="grow"></span><button class="ibtn" id="pe" title="Editar">${ic('edit')}</button><button class="ibtn" id="pd" title="Apagar" style="color:#ff8b92">${ic('trash')}</button>` : ''}</div>
    <div id="going"></div>
    <div class="sec-t">Comentários</div><div id="cms"><div class="spin" style="margin:14px auto"></div></div>
    <div class="row" style="margin-top:10px"><input class="in" id="ci" placeholder="Escreve um comentário…" maxlength="600"><button class="btn" id="cs">${ic('send')}</button></div></div>`, { cls: 'sh-post' });
  const q = x => $(x, s.el);
  const z = q('[data-zoom]'); if (z) z.onclick = () => lightbox(z.src, post.title);
  q('#pl').onclick = async () => { try { const r = await POST(`/api/posts/${id}/like`); q('#pl').classList.toggle('on', r.on); q('#pl span').textContent = r.n; loadFeedSoft(); } catch (e) { toast(e.message, 'bad'); } };
  const pg = q('#pg'); if (pg) pg.onclick = async () => { try { const r = await POST(`/api/posts/${id}/rsvp`); pg.className = 'btn sm ' + (r.on ? '' : 'ghost'); pg.textContent = `${r.on ? '✓ Vou participar' : 'Vou participar'} (${r.n})`; loadGoing(); loadFeedSoft(); if (r.on) toast('Presença confirmada! 🎉', 'ok'); } catch (e) { toast(e.message, 'bad'); } };
  if (canEdit) { q('#pe').onclick = () => { s.close(); openComposer(post); }; q('#pd').onclick = async () => { if (await confirmBox('Apagar esta publicação?', 'Apagar')) { try { await DEL('/api/posts/' + id); s.close(); toast('Publicação apagada.', 'ok'); loadFeedSoft(); } catch (e) { toast(e.message, 'bad'); } } }; }
  async function loadGoing() { if (post.type === 'anuncio') return; const { users } = await GET(`/api/posts/${id}/going`); q('#going').innerHTML = users.length ? `<div class="sec-t">Quem vai (${users.length})</div><div class="row wrap">${users.map(u => `<span title="${esc(u.name)}">${avatar(u, 'sm')}</span>`).join('')}</div>` : ''; }
  async function loadComments() {
    const { comments } = await GET(`/api/posts/${id}/comments`);
    q('#cms').innerHTML = comments.length ? comments.map(c => `<div class="cm">${avatar({ id: c.user_id, name: c.name, avatar: c.avatar }, 'sm')}<div class="bub"><b>${esc(c.name || 'Ex-membro')}</b> <span class="xs mut">${ago(c.created_at)}</span>${c.user_id === App.user.id || isAdmin() ? ` <button class="xs mut" data-dc="${c.id}" style="float:right">${ic('trash')}</button>` : ''}<p>${fmtText(c.body, App.user.username)}</p></div></div>`).join('') : '<p class="mut sm">Sê o primeiro a comentar.</p>';
  }
  q('#cms').onclick = async e => { const b = e.target.closest('[data-dc]'); if (b) { await DEL('/api/comments/' + b.dataset.dc); loadComments(); loadFeedSoft(); } };
  const send = async () => { const i = q('#ci'); const v = i.value.trim(); if (!v) return; try { await POST(`/api/posts/${id}/comments`, { body: v }); i.value = ''; loadComments(); loadFeedSoft(); } catch (e) { toast(e.message, 'bad'); } };
  q('#cs').onclick = send; q('#ci').onkeydown = e => { if (e.key === 'Enter') send(); };
  loadComments(); loadGoing();
}
function loadFeedSoft() { if (App.route === 'inicio') loadFeed(); }

function openComposer(post, opts = {}) {
  const edit = !!post; let type = post?.type || opts.type || 'anuncio'; let cover = post?.cover || null; let coverChanged = false; let busy = false;
  const initialDate = post?.event_at ? luandaInput(post.event_at) : opts.date ? `${opts.date}T09:00` : '';
  const s = openSheet(`<h3>${edit ? 'Editar publicação' : 'Nova publicação'}</h3>
    <div class="seg" id="seg">${Object.keys(TYPE).map(k => `<button data-k="${k}" class="${k === type ? 'on' : ''}">${TYPE[k][0]}</button>`).join('')}</div>
    <div id="err"></div>
    <label class="field"><span>Título</span><input class="in" id="t" maxlength="140" value="${esc(post?.title || '')}" placeholder="Ex.: Workshop de Arduino"></label>
    <label class="field"><span>Descrição</span><textarea class="in" id="b" maxlength="6000" placeholder="${isAdmin() ? 'Escreve os detalhes… podes mencionar membros com @utilizador' : 'Escreve os detalhes…'}">${esc(post?.body || '')}</textarea></label>
    <div id="evf"><label class="field"><span id="dl">Data e hora de Luanda</span><input class="in" type="datetime-local" id="d" value="${esc(initialDate)}"></label>
    <label class="field"><span>Local</span><input class="in" id="l" maxlength="120" value="${esc(post?.location || '')}" placeholder="Ex.: Laboratório de Informática"></label></div>
    <div class="field"><span>Imagem de capa (opcional)</span><div class="imgsel"><div class="pv" id="pv" style="${cover ? `background-image:url(/api/files/${cover})` : ''}">${cover ? '' : 'Sem imagem'}</div><button class="btn ghost sm" id="pick">Escolher</button><button class="btn ghost sm" id="rm" ${cover ? '' : 'hidden'}>Remover</button></div></div>
    <label class="row" style="margin-bottom:16px"><input type="checkbox" id="pn" ${post?.pinned ? 'checked' : ''}> <span class="sm">📌 Fixar no topo</span></label>
    <button class="btn block" id="go">${edit ? 'Guardar alterações' : 'Publicar'}</button>`);
  const q = x => $(x, s.el);
  const sync = () => { $$('#seg button', s.el).forEach(b => b.classList.toggle('on', b.dataset.k === type)); q('#evf').hidden = type === 'anuncio'; q('#dl').textContent = type === 'evento' ? 'Data e hora de Luanda (obrigatório)' : 'Data e hora de Luanda (opcional)'; };
  q('#seg').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { type = b.dataset.k; sync(); } }; sync();
  q('#pick').onclick = async () => { const f = await pickFile('image/*'); if (!f) return; try { btnBusy(q('#pick'), true, 'A enviar…'); const r = await uploadImage(f, 1400, .82); cover = r.id; coverChanged = true; q('#pv').style.backgroundImage = `url(${r.url})`; q('#pv').textContent = ''; q('#rm').hidden = false; } catch (e) { toast(e.message, 'bad'); } finally { btnBusy(q('#pick'), false); } };
  q('#rm').onclick = () => { cover = null; coverChanged = true; q('#pv').style.backgroundImage = ''; q('#pv').textContent = 'Sem imagem'; q('#rm').hidden = true; };
  q('#go').onclick = async () => {
    if (busy) return; const body = { type, title: q('#t').value.trim(), body: q('#b').value.trim(), location: q('#l').value.trim(), pinned: q('#pn').checked, event_at: type === 'anuncio' || !q('#d').value ? null : Date.parse(q('#d').value+'+01:00') };
    if (!edit || coverChanged) body.cover = cover;
    busy = true; btnBusy(q('#go'), true);
    try { if (edit) await PUT('/api/posts/' + post.id, body); else await POST('/api/posts', body); s.close(); toast(edit ? 'Publicação actualizada.' : 'Publicado! Os membros foram notificados. 🚀', 'ok'); Feed.type = ''; if (opts.onSaved && App.route === 'agenda') opts.onSaved(body); else if (App.route === 'inicio') loadFeed(); else location.hash = '#/inicio'; }
    catch (e) { q('#err').innerHTML = `<div class="err">${esc(e.message)}</div>`; busy = false; btnBusy(q('#go'), false); }
  };
}

/* ================= GALERIA ================= */
const CATS = { todos: 'Tudo', uniformes: '👕 Uniformes', logo: '🛡️ Logo', eventos: '📅 Eventos', projectos: '🛠️ Projectos', geral: '🖼️ Geral' };
const Gal = { cat: 'todos', items: [] };
Views.galeria = async function (el) {
  el.innerHTML = `<div class="page-h"><div class="grow"><h2>Galeria</h2><p>Uniformes, identidade e momentos do clube</p></div>${isEditor() ? `<button class="btn sm" id="gadd">${ic('plus')} Adicionar</button>` : ''}</div>
    <div class="chips" id="gc">${Object.entries(CATS).map(([k, l]) => `<button class="chip ${Gal.cat === k ? 'on' : ''}" data-c="${k}">${l}</button>`).join('')}</div>
    <div id="gal"><div class="empty"><div class="spin" style="margin:0 auto"></div></div></div>`;
  $('#gc', el).onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; Gal.cat = b.dataset.c; $$('#gc .chip').forEach(c => c.classList.toggle('on', c === b)); drawGal(); };
  const add = $('#gadd', el); if (add) add.onclick = () => openGalleryForm();
  try { Gal.items = (await GET('/api/gallery')).items; drawGal(); } catch (e) { $('#gal').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
};
function drawGal() {
  const box = $('#gal'); if (!box) return; const list = Gal.items.filter(i => Gal.cat === 'todos' || i.category === Gal.cat);
  box.innerHTML = list.length ? `<div class="gal">${list.map((i, k) => `<div class="gi" data-g="${i.id}" style="animation-delay:${Math.min(k, 10) * 35}ms"><span class="cat tag anuncio" style="background:#030a29cc">${esc(CATS[i.category] || i.category)}</span><img src="${esc(i.src)}" alt="${esc(i.title)}" loading="lazy"><div class="cap">${esc(i.title)}</div></div>`).join('')}</div>`
    : `<div class="empty">${mascotImg}<h3>Sem imagens nesta categoria</h3><p>${isEditor() ? 'Usa «Adicionar» para enviar fotos.' : ''}</p></div>`;
  box.onclick = e => { const g = e.target.closest('[data-g]'); if (g) showGal(g.dataset.g); };
}
function showGal(id) {
  const it = Gal.items.find(x => x.id === id); if (!it) return;
  const s = lightbox(it.src, it.title, it.caption, isEditor() ? `<button class="btn ghost sm" data-e>${ic('edit')} Editar</button><button class="btn danger sm" data-d>${ic('trash')} Remover</button>` : '');
  const e = $('[data-e]', s.el), d = $('[data-d]', s.el);
  if (e) e.onclick = () => { s.close(); openGalleryForm(it); };
  if (d) d.onclick = async () => { if (await confirmBox('Remover esta imagem da galeria?', 'Remover')) { try { await DEL('/api/gallery/' + id); s.close(); Gal.items = Gal.items.filter(x => x.id !== id); drawGal(); toast('Imagem removida.', 'ok'); } catch (er) { toast(er.message, 'bad'); } } };
}
function openGalleryForm(it) {
  const edit = !!it; let file = null;
  const s = openSheet(`<h3>${edit ? 'Editar imagem' : 'Adicionar à galeria'}</h3><div id="err"></div>
    <div class="field"><span>Imagem ${edit ? '(opcional: substituir)' : ''}</span><div class="imgsel"><div class="pv" id="pv" style="${edit ? `background-image:url(${esc(it.src)})` : ''}">${edit ? '' : 'Nenhuma'}</div><button class="btn ghost sm" id="pick">Escolher</button></div></div>
    <label class="field"><span>Título</span><input class="in" id="t" maxlength="100" value="${esc(it?.title || '')}"></label>
    <label class="field"><span>Legenda</span><textarea class="in" id="c" maxlength="400" style="min-height:80px">${esc(it?.caption || '')}</textarea></label>
    <label class="field"><span>Categoria</span><select class="in" id="k">${Object.entries(CATS).filter(([k]) => k !== 'todos').map(([k, l]) => `<option value="${k}" ${(it?.category || 'uniformes') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn block" id="go">${edit ? 'Guardar' : 'Adicionar'}</button>`);
  const q = x => $(x, s.el);
  q('#pick').onclick = async () => { const f = await pickFile('image/*'); if (!f) return; try { btnBusy(q('#pick'), true, 'A enviar…'); const r = await uploadImage(f, 1600, .84); file = r.id; q('#pv').style.backgroundImage = `url(${r.url})`; q('#pv').textContent = ''; if (!q('#t').value) q('#t').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60); } catch (e) { toast(e.message, 'bad'); } finally { btnBusy(q('#pick'), false); } };
  q('#go').onclick = async () => {
    const body = { title: q('#t').value.trim(), caption: q('#c').value.trim(), category: q('#k').value, file }; btnBusy(q('#go'), true);
    try { if (edit) await PUT('/api/gallery/' + it.id, body); else await POST('/api/gallery', body); s.close(); toast(edit ? 'Imagem actualizada.' : 'Imagem adicionada! ✨', 'ok'); Views.galeria($('#view')); }
    catch (e) { q('#err').innerHTML = `<div class="err">${esc(e.message)}</div>`; btnBusy(q('#go'), false); }
  };
}

/* ================= MEMBROS ================= */
Views.membros = async function (el) {
  el.innerHTML = `<div class="page-h"><div class="grow"><h2>Membros</h2><p id="mc">A carregar…</p></div></div><div class="search">${ic('search')}<input class="in" id="mq" placeholder="Procurar membro…"></div><div class="mlist" id="ml"></div>`;
  let list = []; const draw = () => {
    const q = $('#mq', el).value.toLowerCase().trim(); const rows = list.filter(u => !q || (u.name + ' ' + u.username + ' ' + u.turma + ' ' + u.cargo).toLowerCase().includes(q));
    $('#ml', el).innerHTML = rows.map(u => `<div class="card mem" data-m="${u.id}">${avatar(u, 'md', true)}<div class="grow"><b>${esc(u.name)}</b><span class="xs mut">@${esc(u.username)}${u.turma ? ' · ' + esc(u.turma) : ''}</span></div>${u.role !== 'member' ? `<span class="tag role ${u.role}">${u.cargo ? esc(u.cargo) : roleLabel(u.role)}</span>` : u.cargo ? `<span class="tag role editor">${esc(u.cargo)}</span>` : ''}</div>`).join('') || '<div class="empty">Nenhum membro encontrado.</div>';
  };
  try { list = (await GET('/api/users')).users; list.forEach(u => App.users[u.id] = u); $('#mc', el).textContent = `${list.length} membros aprovados · ${list.filter(u => App.online.has(u.id) || u.online).length} online`; draw(); } catch (e) { $('#ml', el).innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  $('#mq', el).oninput = draw; $('#ml', el).onclick = e => { const c = e.target.closest('[data-m]'); if (c) showMember(c.dataset.m); };
};
function showMember(id) {
  const u = App.users[id]; if (!u) return; const self = u.id === App.user.id;
  const s = openSheet(`<div class="prof">${u.avatar ? `<button data-view-avatar aria-label="Ampliar foto de perfil">${avatar(u, 'lg', true)}</button>` : avatar(u, 'lg', true)}<h3>${esc(u.name)}</h3><div class="mut sm">@${esc(u.username)}</div>
    <div class="tags"><span class="tag role ${u.role}">${roleLabel(u.role)}</span>${u.cargo ? `<span class="tag role editor">${esc(u.cargo)}</span>` : ''}${u.turma ? `<span class="tag anuncio">${esc(u.turma)}</span>` : ''}</div>
    ${u.bio ? `<p>${esc(u.bio)}</p>` : ''}<div class="xs mut">${App.online.has(u.id) ? '🟢 Online agora' : u.last_seen ? 'Visto ' + ago(u.last_seen) : ''}</div>
    ${self ? '' : `<button class="btn block" id="dm" style="margin-top:16px">${ic('chat')} Enviar mensagem</button>`}</div>`);
  const photo = $('[data-view-avatar]',s.el); if (photo) photo.onclick = () => showAvatar(u,photo);
  const b = $('#dm', s.el); if (b) b.onclick = async () => { try { const r = await POST('/api/rooms/dm', { user: u.id }); s.close(); location.hash = '#/chat/' + r.id; } catch (e) { toast(e.message, 'bad'); } };
}

/* ================= PERFIL ================= */
Views.perfil = function (el) {
  const u = App.user;
  el.innerHTML = `<div class="page-h"><div class="grow"><h2>O meu perfil</h2></div></div>
    <div class="card club-profile-hero" style="padding:18px"><div class="row" style="margin-bottom:16px"><button id="av" aria-label="${u.avatar ? 'Ampliar foto de perfil' : 'Adicionar foto de perfil'}">${avatar(u, 'lg')}</button>
      <div class="grow"><h3>${esc(u.name)}</h3><div class="mut sm">@${esc(u.username)}</div><div class="row wrap" style="margin-top:6px"><span class="tag role ${u.role}">${roleLabel(u.role)}</span>${u.cargo ? `<span class="tag role editor">${esc(u.cargo)}</span>` : ''}</div><div class="row club-profile-actions"><button class="btn ghost sm" id="av-edit">${ic('camera')} ${u.avatar ? 'Alterar foto' : 'Adicionar foto'}</button></div></div></div>
      <div id="pe"></div>
      <label class="field"><span>Nome completo</span><input class="in" id="n" value="${esc(u.name)}" maxlength="60"></label>
      <label class="field"><span>Classe / turma</span><input class="in" id="tm" value="${esc(u.turma)}" maxlength="40" placeholder="Ex.: 12.ª Informática"></label>
      <label class="field"><span>Email (opcional)</span><input class="in" id="em" type="email" value="${esc(u.email || '')}"></label>
      <label class="field"><span>Sobre mim</span><textarea class="in" id="bio" maxlength="240" style="min-height:80px" placeholder="Conta aos colegas o que gostas de fazer…">${esc(u.bio)}</textarea></label>
      <button class="btn block" id="sv">Guardar perfil</button></div>${accentControls()}
    <div class="sec-t">Mais</div>
    <div class="mlist">
      <a class="card mem" href="#/cartao" style="color:var(--txt);text-decoration:none">${ic('card')}<div class="grow"><b>Cartão de membro</b><span class="xs mut">Identificação do clube com QR verificável</span></div></a>
      <button class="card mem" id="qrb">${ic('qr')}<div class="grow" style="text-align:left"><b>Convidar para o clube</b><span class="xs mut">QR code e ligação do portal</span></div></button>
      ${isAdmin() ? `<button class="card mem" onclick="location.hash='#/admin'">${ic('shield')}<div class="grow" style="text-align:left"><b>Painel de administração</b><span class="xs mut">Aprovar membros, canais, funções</span></div></button>` : ''}
      <button class="card mem" id="nt">${ic('bell')}<div class="grow" style="text-align:left"><b>Notificações no dispositivo</b><span class="xs mut" id="nts">${'Notification' in window ? (Notification.permission === 'granted' ? 'Activadas' : 'Toca para activar') : 'Não suportado'}</span></div></button>
      <button class="card mem" id="pw">${ic('key')}<div class="grow" style="text-align:left"><b>Alterar palavra-passe</b></div></button>
      <button class="card mem" id="lo" style="color:#ff8b92">${ic('logout')}<div class="grow" style="text-align:left"><b>Terminar sessão</b></div></button></div>`;
  bindAccents(el);
  const av = $('#av', el), avEdit = $('#av-edit', el);
  avEdit.onclick = async () => { const f = await pickFile('image/*'); if (!f) return; btnBusy(avEdit,true); try { const r = await uploadImage(f, 640, .87); await PUT('/api/me', { avatar: r.id }); if (App.user?.id !== u.id) return; App.user.avatar = r.id; toast('Foto actualizada.', 'ok'); if(av.isConnected && App.route==='perfil') Views.perfil(el); App.refreshChrome(); } catch (e) { toast(e.message, 'bad'); btnBusy(avEdit,false); } };
  av.onclick = () => u.avatar ? showAvatar(u,av) : avEdit.click();
  $('#sv', el).onclick = async () => { try { btnBusy($('#sv', el), true); const r = await PUT('/api/me', { name: $('#n', el).value, turma: $('#tm', el).value, email: $('#em', el).value, bio: $('#bio', el).value }); Object.assign(App.user, r.user, { email: $('#em', el).value }); toast('Perfil guardado.', 'ok'); App.refreshChrome(); Views.perfil(el); } catch (e) { $('#pe', el).innerHTML = `<div class="err">${esc(e.message)}</div>`; btnBusy($('#sv', el), false); } };
  $('#qrb', el).onclick = () => location.hash = '#/convite';
  $('#nt', el).onclick = async () => { if (!('Notification' in window)) return toast('O teu navegador não suporta notificações.', 'bad'); const p = await Notification.requestPermission(); $('#nts', el).textContent = p === 'granted' ? 'Activadas' : 'Bloqueadas nas definições do navegador'; if (p === 'granted') toast('Vais receber avisos quando o portal estiver aberto em segundo plano.', 'ok'); };
  $('#pw', el).onclick = () => {
    const s = openSheet(`<h3>Alterar palavra-passe</h3><div id="err"></div><label class="field"><span>Palavra-passe actual</span><input class="in" type="password" id="o"></label><label class="field"><span>Nova palavra-passe</span><input class="in" type="password" id="n1" minlength="6"></label><button class="btn block" id="go">Alterar</button>`);
    $('#go', s.el).onclick = async () => { try { await POST('/api/me/password', { old: $('#o', s.el).value, password: $('#n1', s.el).value }); s.close(); toast('Palavra-passe alterada.', 'ok'); } catch (e) { $('#err', s.el).innerHTML = `<div class="err">${esc(e.message)}</div>`; } };
  };
  $('#lo', el).onclick = async () => { await POST('/api/auth/logout').catch(() => { }); location.href = '/'; };
};

/* ================= ADMIN ================= */
const Adm = { tab: 'pedidos', users: [] };
Views.admin = async function (el) {
  if (!isAdmin()) { el.innerHTML = '<div class="err">Apenas administradores.</div>'; return; }
  el.innerHTML = `<div class="page-h"><div class="grow"><h2>Administração</h2><p>Gere membros, funções e canais</p></div></div><div class="card club-admin-export"><div class="grow"><b>Exportar CSV</b><div class="xs mut">Lista de membros ou actividade pública dos últimos 30 dias.</div></div><a class="btn ghost sm" href="/api/admin/export/members.csv" download>${ic('download')} Membros</a><a class="btn ghost sm" href="/api/admin/export/activity.csv" download>${ic('download')} Actividade</a></div><div id="st" class="stats"></div>
    <div class="chips" id="at">${[['pedidos', 'Pedidos'], ['membros', 'Membros'], ['canais', 'Canais']].map(([k, l]) => `<button class="chip ${Adm.tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="ab"></div>`;
  $('#at', el).onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; Adm.tab = b.dataset.t; $$('#at .chip', el).forEach(c => c.classList.toggle('on', c === b)); drawAdm(); };
  try { const [st, us] = await Promise.all([GET('/api/admin/stats'), GET('/api/admin/users')]); Adm.users = us.users;
    $('#st', el).innerHTML = [['members', 'Membros'], ['pending', 'Pendentes'], ['admins', 'Administradores'], ['mensagens', 'Mensagens'], ['anuncios', 'Anúncios'], ['eventos', 'Eventos'], ['actividades', 'Actividades'], ['galeria', 'Imagens']].map(([k, l]) => `<div class="card stat"><b>${st[k]}</b><span>${l}</span></div>`).join('');
    drawAdm(); } catch (e) { $('#ab', el).innerHTML = `<div class="err">${esc(e.message)}</div>`; }
};
async function admAct(fn, ok) { try { await fn(); if (ok) toast(ok, 'ok'); Views.admin($('#view')); } catch (e) { toast(e.message, 'bad'); } }
async function drawAdm() {
  const box = $('#ab'); if (!box) return; Adm.users.forEach(u => App.users[u.id] = App.users[u.id] || u);
  if (Adm.tab === 'pedidos') {
    const p = Adm.users.filter(u => u.status === 'pending');
    box.innerHTML = p.length ? p.map(u => `<div class="card urow pend">${avatar(u, 'md')}<div class="who"><b>${esc(u.name)}</b><span class="xs mut">@${esc(u.username)}${u.turma ? ' · ' + esc(u.turma) : ''}<br>Pediu ${ago(u.created_at)}</span></div><div class="ops"><button class="btn sm" data-ok="${u.id}">✓ Aprovar</button><button class="btn danger sm" data-no="${u.id}">Recusar</button></div></div>`).join('')
      : `<div class="empty">${mascotImg}<h3>Sem pedidos pendentes</h3><p>Quando um aluno criar conta, aparece aqui para aprovares.</p></div>`;
    box.onclick = e => { const a = e.target.closest('[data-ok]'), n = e.target.closest('[data-no]'); if (a) admAct(() => POST(`/api/admin/users/${a.dataset.ok}/status`, { status: 'active' }), 'Membro aprovado! Foi notificado. 🎉'); if (n) admAct(() => POST(`/api/admin/users/${n.dataset.no}/status`, { status: 'rejected' }), 'Pedido recusado.'); };
  } else if (Adm.tab === 'membros') {
    const rest = Adm.users.filter(u => u.status !== 'pending');
    box.innerHTML = rest.map(u => `<div class="card urow">${avatar(u, 'md', true)}<div class="who"><b>${esc(u.name)}</b><span class="xs mut">@${esc(u.username)}${u.turma ? ' · ' + esc(u.turma) : ''}</span></div><span class="tag role ${u.status !== 'active' ? u.status : u.role}">${u.status === 'active' ? roleLabel(u.role) : ({ rejected: 'Recusado', blocked: 'Bloqueado' }[u.status])}</span>${u.id !== App.user.id ? `<button class="btn ghost sm" data-g="${u.id}">Gerir</button>` : '<span class="xs mut">(tu)</span>'}</div>`).join('');
    box.onclick = e => { const g = e.target.closest('[data-g]'); if (g) manageUser(Adm.users.find(u => u.id === g.dataset.g)); };
  } else {
    const { rooms } = await GET('/api/rooms');
    box.innerHTML = `<div class="card" style="padding:14px;margin-bottom:12px"><div class="row"><input class="in" id="rn" placeholder="novo-canal" maxlength="24"><button class="btn" id="ra">Criar</button></div><div class="hint" style="margin:8px 0 0">Nome em minúsculas, sem espaços. Todos os membros aprovados vêem o canal.</div></div>` +
      rooms.filter(r => r.kind === 'channel').map(r => `<div class="card urow"><span class="ritem" style="width:auto;padding:0"><span class="hash">#</span></span><div class="who"><b>#${esc(r.name)}</b><span class="xs mut">${esc(r.description || '')}</span></div>${r.id !== 'geral' ? `<button class="btn danger sm" data-r="${r.id}">Apagar</button>` : '<span class="xs mut">principal</span>'}</div>`).join('');
    $('#ra').onclick = () => admAct(() => POST('/api/rooms', { name: $('#rn').value }), 'Canal criado.');
    box.onclick = async e => { const b = e.target.closest('[data-r]'); if (b && await confirmBox('Apagar este canal e todas as mensagens?', 'Apagar')) admAct(() => DEL('/api/rooms/' + b.dataset.r), 'Canal apagado.'); };
  }
}
function manageUser(u) {
  const s = openSheet(`<div class="row" style="margin-bottom:14px">${avatar(u, 'md')}<div><h3 style="margin:0">${esc(u.name)}</h3><span class="xs mut">@${esc(u.username)} · ${esc(u.email || 'sem email')}</span></div></div>
    ${u.status === 'active' ? `<label class="field"><span>Função</span><select class="in" id="ro"><option value="member" ${u.role === 'member' ? 'selected' : ''}>Membro</option><option value="editor" ${u.role === 'editor' ? 'selected' : ''}>Editor — pode publicar e gerir a galeria</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Administrador — controlo total</option></select></label>
    <label class="field"><span>Cargo (aparece no perfil e no chat)</span><div class="row"><input class="in" id="cg" value="${esc(u.cargo)}" maxlength="40" placeholder="Ex.: Director, Coordenador, Tesoureiro"><button class="btn sm" id="cgs">OK</button></div></label>` : ''}
    <div class="row wrap">${u.status !== 'active' ? '<button class="btn sm" id="ac">✓ Aprovar / reactivar</button>' : '<button class="btn ghost sm" id="bl">' + ic('ban') + ' Bloquear</button>'}<button class="btn ghost sm" id="pr">${ic('key')} Repor palavra-passe</button><button class="btn danger sm" id="rm">${ic('trash')} Remover</button></div>`);
  const q = x => $(x, s.el), run = (fn, m) => admAct(async () => { await fn(); s.close(); }, m);
  const ro = q('#ro'); if (ro) ro.onchange = () => run(() => POST(`/api/admin/users/${u.id}/role`, { role: ro.value }), ro.value === 'admin' ? 'Novo administrador criado. 🛡️' : 'Função actualizada.');
  const cg = q('#cgs'); if (cg) cg.onclick = () => run(() => POST(`/api/admin/users/${u.id}/cargo`, { cargo: q('#cg').value }), 'Cargo actualizado.');
  const ac = q('#ac'); if (ac) ac.onclick = () => run(() => POST(`/api/admin/users/${u.id}/status`, { status: 'active' }), 'Conta activa.');
  const bl = q('#bl'); if (bl) bl.onclick = () => run(() => POST(`/api/admin/users/${u.id}/status`, { status: 'blocked' }), 'Conta bloqueada.');
  q('#pr').onclick = async () => { const p = await promptBox('Nova palavra-passe temporária', '', 'mínimo 6 caracteres'); if (p) run(() => POST(`/api/admin/users/${u.id}/password`, { password: p }), 'Palavra-passe redefinida. Informa o membro.'); };
  q('#rm').onclick = async () => { if (await confirmBox(`Remover ${u.name} do clube? Esta acção é definitiva.`, 'Remover')) run(() => DEL('/api/admin/users/' + u.id), 'Membro removido.'); };
}

/* ================= CONVITE / QR ================= */
Views.convite = function (el, pub = false) {
  const link = location.origin + '/';
  el.innerHTML = `<div class="invite"><img src="/img/logo.png" alt="IMTELC" style="width:92px;filter:drop-shadow(0 0 20px #2fd0ff77)">
    <h2 style="margin-top:6px">Clube de <span style="color:var(--neon)">Tecnologia</span> IMTELC</h2>
    <p class="mut" style="margin:6px 0 0">Aponta a câmara do telemóvel para entrar no portal do clube.</p>
    <div class="qrbox"><canvas id="qc"></canvas></div>
    <div class="linkbox"><span class="grow" id="lk">${esc(link)}</span><button class="btn sm" id="cp">${ic('copy')} Copiar</button></div>
    <div class="row wrap" style="justify-content:center"><button class="btn ghost sm" id="sh">${ic('share')} Partilhar</button><button class="btn ghost sm" id="dl">${ic('download')} Descarregar QR</button></div>
    <p class="hint" style="margin-top:16px">🔒 O portal é exclusivo do clube: depois de criares conta, o director aprova a tua entrada.</p>
    ${pub ? `<a class="btn block" href="/" style="margin-top:8px">Entrar / Criar conta</a>` : ''}</div>`;
  const cv = $('#qc', el); const img = new Image(); img.src = '/img/logo.png';
  const paint = () => QR.draw(cv, link, { logo: img.complete && img.naturalWidth ? img : null, size: 760 }); img.onload = paint; paint();
  $('#cp', el).onclick = () => copyText(link);
  $('#sh', el).onclick = () => navigator.share ? navigator.share({ title: 'Clube de Tecnologia IMTELC', text: 'Entra no portal do Clube de Tecnologia IMTELC', url: link }).catch(() => { }) : copyText(link);
  $('#dl', el).onclick = () => cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'qr-clube-tecnologia-imtelc.png'; a.click(); });
};
