/* Núcleo: estado, API, utilitários e componentes de interface */
const App = { user: null, users: {}, online: new Set(), unread: 0, roomUnread: {}, pending: 0, notifs: [], nafter: 0, route: '', serverSkew: 0 };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  heart: '<path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.7l8.8-8.7a5.2 5.2 0 0 0 0-7.4z"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="14" r="3.5"/>',
  send: '<path d="m22 2-11 11M22 2l-7 20-4-9-9-4z"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>', back: '<path d="m15 18-6-6 6-6"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v3"/>', more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  check: '<path d="m5 12 5 5 9-10"/>', play: '<path d="M7 4v16l13-8z" fill="currentColor"/>', pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h3M20 17v4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  megaphone: '<path d="m3 11 14-6v14L3 13z"/><path d="M7 14v4a2 2 0 0 0 4 0v-2"/>', zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9.5v.01M15 9.5v.01"/>', copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>', download: '<path d="M12 3v12m-5-5 5 5 5-5M4 21h16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>', ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---- API ---- */
async function api(method, url, body) {
  let res;
  try { res = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-cdt': '1' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { const e = new Error('Sem ligação à internet.'); e.offline = true; throw e; }
  let j = {}; try { j = await res.json(); } catch { }
  if (!res.ok) { const e = new Error(j.error || 'Erro inesperado.'); e.status = res.status; if (res.status === 401 && App.onAuthLost) App.onAuthLost(); throw e; }
  return j;
}
const GET = u => api('GET', u), POST = (u, b = {}) => api('POST', u, b), PUT = (u, b = {}) => api('PUT', u, b), DEL = u => api('DELETE', u);

/* ---- tempo (pt) ---- */
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const p2 = n => String(n).padStart(2, '0');
const fTime = t => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function fDay(t) { const d = new Date(t), n = new Date(); if (sameDay(d, n)) return 'Hoje'; if (sameDay(d, new Date(n - 864e5))) return 'Ontem'; return `${d.getDate()} de ${MESES[d.getMonth()]}${d.getFullYear() !== n.getFullYear() ? ' de ' + d.getFullYear() : ''}`; }
const fFull = t => { const d = new Date(t); return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()} às ${fTime(t)}`; };
function ago(t) { const s = Math.max(1, (Date.now() - t) / 1000); if (s < 60) return 'agora mesmo'; if (s < 3600) return `há ${Math.floor(s / 60)} min`; if (s < 86400) return `há ${Math.floor(s / 3600)} h`; if (s < 172800) return 'ontem'; return `há ${Math.floor(s / 86400)} dias`; }
const toLocalInput = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/* ---- texto com menções e ligações ---- */
function fmtText(t, selfUser) {
  let s = esc(t);
  s = s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  return s.replace(/(^|[\s(])@([a-z0-9_.]{2,30})/gi, (m, a, n) => `${a}<span class="mn ${selfUser && n.toLowerCase() === selfUser ? 'self' : ''}">@${n}</span>`);
}
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
function avatar(u, cls = '', dot = false) {
  u = u || {}; const on = dot && App.online.has(u.id);
  return `<span class="av ${cls}" data-u="${esc(u.id || '')}">${u.avatar ? `<img src="/api/files/${esc(u.avatar)}" alt="" loading="lazy">` : esc(initials(u.name))}${on ? '<i class="dot"></i>' : ''}</span>`;
}
const roleLabel = r => ({ admin: 'Admin', editor: 'Editor', member: 'Membro' }[r] || r);
const isEditor = () => App.user && (App.user.role === 'admin' || App.user.role === 'editor');
const isAdmin = () => App.user && App.user.role === 'admin';

/* ---- interface: toasts, folhas, menus ---- */
function toast(msg, type = '', title = '', onclick) {
  const el = document.createElement('div'); el.className = 'toast ' + type; el.innerHTML = (title ? `<b>${esc(title)}</b>` : '') + esc(msg);
  if (onclick) el.onclick = () => { onclick(); el.remove(); }; else el.onclick = () => el.remove();
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), type === 'big' ? 9000 : 4200);
}
const sheets = [];
function openSheet(html, opts = {}) {
  const ov = document.createElement('div'); ov.className = 'ov ' + (opts.ov || '');
  ov.innerHTML = `<div class="sheet ${opts.cls || ''}">${opts.noGrab ? '' : '<div class="grab"></div>'}${opts.noX ? '' : '<button class="x" aria-label="Fechar">✕</button>'}${html}</div>`;
  const api_ = { el: ov, sheet: $('.sheet', ov), close() { const i = sheets.indexOf(api_); if (i >= 0) sheets.splice(i, 1); ov.remove(); opts.onClose && opts.onClose(); } };
  ov.addEventListener('mousedown', e => { if (e.target === ov) api_.close(); });
  const x = $('.x', ov); if (x) x.onclick = api_.close;
  $('#layer').appendChild(ov); sheets.push(api_); return api_;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheets.length) sheets[sheets.length - 1].close(); });
function confirmBox(msg, okLabel = 'Confirmar', danger = true) {
  return new Promise(res => {
    const s = openSheet(`<h3>${esc(msg)}</h3><div class="row"><button class="btn ghost grow" data-n>Cancelar</button><button class="btn ${danger ? 'danger' : ''} grow" data-y>${esc(okLabel)}</button></div>`, { noX: true, onClose: () => res(false) });
    $('[data-n]', s.el).onclick = () => s.close(); $('[data-y]', s.el).onclick = () => { s.opts = 1; res(true); const i = sheets.indexOf(s); if (i >= 0) sheets.splice(i, 1); s.el.remove(); };
  });
}
function promptBox(title, value = '', placeholder = '', type = 'text') {
  return new Promise(res => {
    let done = false; const s = openSheet(`<h3>${esc(title)}</h3><input class="in" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" style="margin-bottom:14px"><div class="row"><button class="btn ghost grow" data-n>Cancelar</button><button class="btn grow" data-y>Guardar</button></div>`, { noX: true, onClose: () => { if (!done) res(null); } });
    const inp = $('input', s.el); setTimeout(() => inp.focus(), 60);
    const ok = () => { done = true; res(inp.value); s.close(); }; $('[data-n]', s.el).onclick = () => s.close(); $('[data-y]', s.el).onclick = ok; inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
  });
}
function popMenu(anchor, html, onPick) {
  $$('.menu').forEach(m => m.remove());
  const m = document.createElement('div'); m.className = 'menu'; m.innerHTML = html; document.body.appendChild(m);
  const r = anchor.getBoundingClientRect(); const w = m.offsetWidth, h = m.offsetHeight;
  let x = Math.min(Math.max(8, r.left), innerWidth - w - 8), y = r.bottom + 6; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  const off = e => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  m.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { m.remove(); document.removeEventListener('pointerdown', off, true); onPick(b.dataset.a, b); } };
  return m;
}
function btnBusy(btn, on, label) { if (!btn) return; if (on) { btn._l = btn.innerHTML; btn.disabled = true; btn.innerHTML = label || '<span class="spin" style="width:18px;height:18px;border-width:2px"></span>'; } else { btn.disabled = false; if (btn._l != null) btn.innerHTML = btn._l; } }

/* ---- imagens e ficheiros ---- */
function readB64(blob) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); }); }
async function shrink(file, max = 1280, q = 0.82) {
  if (!file.type.startsWith('image/')) throw new Error('Escolhe uma imagem.');
  let bmp; try { bmp = await createImageBitmap(file); } catch { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
}
async function uploadBlob(blob, mime) { const data = await readB64(blob); return await POST('/api/files', { mime: mime || blob.type, data }); }
async function uploadImage(file, max, q) { return uploadBlob(await shrink(file, max, q), 'image/jpeg'); }
function pickFile(accept, capture) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; if (capture) i.capture = capture; i.onchange = () => res(i.files[0] || null); i.oncancel = () => res(null); i.click(); }); }
function lightbox(src, title = '', caption = '', tools = '') {
  const s = openSheet(`<img src="${esc(src)}" alt="${esc(title)}">${title || caption ? `<div class="cp">${title ? `<h3 style="margin:0">${esc(title)}</h3>` : ''}${caption ? `<p>${esc(caption)}</p>` : ''}</div>` : ''}${tools ? `<div class="tools">${tools}</div>` : ''}<button class="btn ghost sm" style="margin-top:14px" data-cl>Fechar</button>`, { ov: 'lb', noGrab: true, noX: true, cls: 'lbs' });
  s.sheet.style.cssText = 'background:none;border:0;box-shadow:none;display:flex;flex-direction:column;align-items:center;max-width:720px;overflow:visible'; $('[data-cl]', s.el).onclick = s.close; return s;
}
function confetti() {
  const cols = ['#ffd21f', '#e0262f', '#1e6bff', '#2fd0ff', '#1fb554', '#fff'];
  for (let i = 0; i < 70; i++) { const d = document.createElement('i'); d.className = 'cf'; d.style.cssText = `left:${Math.random() * 100}vw;background:${cols[i % 6]};animation-duration:${2.2 + Math.random() * 2.4}s;animation-delay:${Math.random() * .8}s;border-radius:${Math.random() > .5 ? '50%' : '2px'}`; document.body.appendChild(d); setTimeout(() => d.remove(), 5600); }
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); } toast('Copiado!', 'ok'); }
function notifySys(title, body, link) {
  try { if ('Notification' in window && Notification.permission === 'granted' && document.hidden) { const n = new Notification(title, { body, icon: '/img/icon-192.png', tag: link || title }); n.onclick = () => { focus(); if (link) location.hash = link; n.close(); }; } } catch { }
}
