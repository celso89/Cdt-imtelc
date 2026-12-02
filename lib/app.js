'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const db = require('./db');
const { query, one, batch, uid } = db;
const scrypt = promisify(crypto.scrypt);

const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('cdt|' + (process.env.DATABASE_URL || 'dev')).digest('hex');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const VIEW = path.join(__dirname, '..', 'views', 'app.html');
const MAX_FILE = 3 * 1024 * 1024;
const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/aac', 'audio/x-m4a']);
const EMOJIS = new Set(['👍', '❤️', '😂', '🔥', '👏', '😮', '🎉', '💡']);
const CATS = ['uniformes', 'logo', 'eventos', 'projectos', 'geral'];
const TYPES = ['anuncio', 'evento', 'actividade'];

class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
const bad = (m, s = 400) => { throw new HttpError(s, m); };

/* ---------- utilitários ---------- */
const b64u = b => Buffer.from(b).toString('base64url');
function sign(p) { const d = b64u(JSON.stringify(p)); return d + '.' + crypto.createHmac('sha256', SECRET).update(d).digest('base64url'); }
function verify(t) {
  if (!t || typeof t !== 'string') return null;
  const [d, s] = t.split('.'); if (!d || !s) return null;
  const e = crypto.createHmac('sha256', SECRET).update(d).digest('base64url');
  if (e.length !== s.length || !crypto.timingSafeEqual(Buffer.from(e), Buffer.from(s))) return null;
  try { const p = JSON.parse(Buffer.from(d, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}
async function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); const h = await scrypt(pw, salt, 32); return `s1$${salt}$${h.toString('hex')}`; }
async function checkPw(pw, stored) {
  const [v, salt, hash] = String(stored).split('$'); if (v !== 's1') return false;
  const h = await scrypt(pw, salt, 32); const a = Buffer.from(hash, 'hex');
  return a.length === h.length && crypto.timingSafeEqual(a, h);
}
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split(/=(.*)/s).slice(0, 2)).filter(x => x[0]));
const isHttps = req => (req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https';
function setCookie(res, req, val, maxAge) {
  res.setHeader('Set-Cookie', `cdt=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`);
}
const origin = req => `${(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers['x-forwarded-host'] || req.headers.host}`;

const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now(); const a = (hits.get(key) || []).filter(t => now - t < ms);
  if (a.length >= max) bad('Demasiadas tentativas. Espera um pouco e tenta de novo.', 429);
  a.push(now); hits.set(key, a);
  if (hits.size > 5000) hits.clear();
}
const ip = req => (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

async function readBody(req, max = 5 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return req.body.length ? JSON.parse(req.body.toString() || '{}') : {};
    if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
    return req.body;
  }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) bad('Ficheiro demasiado grande', 413); chunks.push(c); }
  const s = Buffer.concat(chunks).toString(); return s ? JSON.parse(s) : {};
}
const send = (res, status, obj) => { const b = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); };
const str = (v, max, name = 'Campo') => { v = (v == null ? '' : String(v)).trim(); if (v.length > max) bad(`${name} demasiado longo`); return v; };
const norm = s => String(s || '').toLowerCase().trim();

const pub = (r, now = Date.now()) => ({ id: r.id, username: r.username, name: r.name, role: r.role, cargo: r.cargo || '', turma: r.turma || '', bio: r.bio || '', avatar: r.avatar || null, online: !!(r.last_seen && now - r.last_seen < 70000), last_seen: r.last_seen || 0, status: r.status, created_at: r.created_at });
const isEditor = u => u.role === 'admin' || u.role === 'editor';

async function notify(userId, kind, title, body, link) {
  await query('INSERT INTO notifications(id,user_id,kind,title,body,link,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)', [uid('n'), userId, kind, title, body || '', link || '', Date.now()]);
}
async function notifyAllActive(exceptId, kind, title, body, link) {
  await query(`INSERT INTO notifications(id,user_id,kind,title,body,link,created_at) SELECT CAST($1 AS TEXT) || id, id, CAST($2 AS TEXT), CAST($3 AS TEXT), CAST($4 AS TEXT), CAST($5 AS TEXT), CAST($6 AS BIGINT) FROM users WHERE status='active' AND id <> $7`,
    [uid('n'), kind, title, body || '', link || '', Date.now(), exceptId]);
}
async function notifyAdmins(kind, title, body, link, exceptId) {
  await query(`INSERT INTO notifications(id,user_id,kind,title,body,link,created_at) SELECT CAST($1 AS TEXT) || id, id, CAST($2 AS TEXT), CAST($3 AS TEXT), CAST($4 AS TEXT), CAST($5 AS TEXT), CAST($6 AS BIGINT) FROM users WHERE status='active' AND role='admin' AND id <> $7`,
    [uid('n'), kind, title, body || '', link || '', Date.now(), exceptId || '']);
}
async function mentions(text, from, roomId, roomName) {
  const names = [...new Set((String(text || '').toLowerCase().match(/@([a-z0-9_.]{2,30})/g) || []).map(s => s.slice(1)))].slice(0, 15);
  if (!names.length) return;
  const all = names.includes('todos') && isEditor(from);
  const rows = all ? await query(`SELECT id FROM users WHERE status='active' AND id<>$1`, [from.id])
    : await query(`SELECT id FROM users WHERE status='active' AND id<>$1 AND username IN (${names.map((_, i) => '$' + (i + 2)).join(',')})`, [from.id, ...names]);
  const snippet = String(text).slice(0, 120);
  for (const r of rows) await notify(r.id, 'mention', `${from.name} mencionou-te em #${roomName}`, snippet, '#/chat/' + roomId);
}

/* ---------- autenticação ---------- */
async function authUser(req) {
  const p = verify(cookies(req).cdt); if (!p) return null;
  const u = await one('SELECT * FROM users WHERE id=$1', [p.u]);
  if (!u || u.tokver !== p.v) return null;
  return u;
}
const issue = (res, req, u) => setCookie(res, req, sign({ u: u.id, v: u.tokver, exp: Date.now() + 30 * 864e5 }), 30 * 86400);

/* ---------- rotas ---------- */
const routes = [];
const R = (method, pattern, level, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), level, fn });

R('GET', '/api/public/info', 'public', async () => {
  const r = await one(`SELECT count(*) n FROM users WHERE status='active'`);
  return { name: 'Clube de Tecnologia IMTELC', members: r.n };
});

R('POST', '/api/auth/register', 'public', async ({ req, res, body }) => {
  limit('reg' + ip(req), 8, 3600e3);
  const name = str(body.name, 60, 'Nome'); const username = norm(body.username);
  const turma = str(body.turma, 40, 'Turma'); const email = str(body.email, 100, 'Email'); const pw = String(body.password || '');
  if (name.length < 3) bad('Escreve o teu nome completo.');
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) bad('O utilizador deve ter 3–24 caracteres: letras minúsculas, números, ponto ou _.');
  if (['todos', 'admin', 'everyone', 'here'].includes(username)) bad('Esse nome de utilizador está reservado.');
  if (pw.length < 6) bad('A palavra-passe deve ter pelo menos 6 caracteres.');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad('Email inválido.');
  if (await one('SELECT id FROM users WHERE username=$1', [username])) bad('Esse nome de utilizador já existe.', 409);
  const id = uid('u'); const now = Date.now(); const hash = await hashPw(pw);
  await query(`INSERT INTO users(id,username,name,email,pass,role,status,turma,created_at,approved_at,last_seen)
    SELECT CAST($1 AS TEXT),CAST($2 AS TEXT),CAST($3 AS TEXT),CAST($4 AS TEXT),CAST($5 AS TEXT),
      CASE WHEN (SELECT count(*) FROM users)=0 THEN 'admin' ELSE 'member' END,
      CASE WHEN (SELECT count(*) FROM users)=0 THEN 'active' ELSE 'pending' END,
      CAST($6 AS TEXT), CAST($7 AS BIGINT),
      CASE WHEN (SELECT count(*) FROM users)=0 THEN CAST($7 AS BIGINT) ELSE NULL END, CAST($7 AS BIGINT)`,
    [id, username, name, email, hash, turma, now]);
  const u = await one('SELECT * FROM users WHERE id=$1', [id]);
  if (u.role === 'admin') {
    await query('UPDATE users SET cargo=$1 WHERE id=$2', ['Administrador', id]);
    await query(`INSERT INTO posts(id,type,title,body,author,created_at,updated_at,pinned) VALUES($1,'anuncio',$2,$3,$4,$5,$5,1)`,
      [uid('p'), 'Bem-vindos ao portal do Clube de Tecnologia! 🚀', 'Este é o espaço oficial do clube: anúncios, eventos, actividades, galeria e bate-papo.\n\nPara entrares precisas de criar conta e aguardar a aprovação do director. Depois é só participar, partilhar ideias e construir o futuro juntos.\n\nInovar · Aprender · Construir o Futuro', id, now]);
  } else {
    await notifyAdmins('pending', 'Novo pedido de adesão', `${name} (@${username}) quer entrar no clube.`, '#/admin');
  }
  issue(res, req, u);
  return { user: pub(u) };
});

R('POST', '/api/auth/login', 'public', async ({ req, res, body }) => {
  limit('log' + ip(req), 12, 300e3);
  const id = norm(body.username); const pw = String(body.password || '');
  const u = await one('SELECT * FROM users WHERE username=$1 OR lower(email)=$1', [id]);
  if (!u || !(await checkPw(pw, u.pass))) bad('Utilizador ou palavra-passe incorrectos.', 401);
  issue(res, req, u);
  return { user: pub(u) };
});
R('POST', '/api/auth/logout', 'public', async ({ req, res }) => { setCookie(res, req, '', 0); return { ok: 1 }; });

R('GET', '/api/me', 'any', async ({ u }) => {
  const n = await one('SELECT count(*) n FROM notifications WHERE user_id=$1 AND read=0', [u.id]);
  return { user: { ...pub(u), email: u.email || '' }, unread: n.n, now: Date.now() };
});
R('PUT', '/api/me', 'active', async ({ u, body }) => {
  const name = str(body.name ?? u.name, 60, 'Nome'); if (name.length < 3) bad('Nome demasiado curto.');
  let avatar = u.avatar;
  if (body.avatar !== undefined) { if (body.avatar) { const f = await one('SELECT id,mime,owner FROM files WHERE id=$1', [body.avatar]); if (!f || f.owner !== u.id || !f.mime.startsWith('image/')) bad('Imagem inválida.'); } avatar = body.avatar || null; }
  await query('UPDATE users SET name=$1,bio=$2,turma=$3,avatar=$4,email=$5 WHERE id=$6', [name, str(body.bio ?? u.bio, 240, 'Bio'), str(body.turma ?? u.turma, 40, 'Turma'), avatar, str(body.email ?? u.email, 100, 'Email'), u.id]);
  return { user: pub(await one('SELECT * FROM users WHERE id=$1', [u.id])) };
});
R('POST', '/api/me/password', 'active', async ({ u, req, res, body }) => {
  if (!(await checkPw(String(body.old || ''), u.pass))) bad('A palavra-passe actual está errada.', 403);
  if (String(body.password || '').length < 6) bad('A nova palavra-passe deve ter pelo menos 6 caracteres.');
  await query('UPDATE users SET pass=$1, tokver=tokver+1 WHERE id=$2', [await hashPw(body.password), u.id]);
  issue(res, req, { ...u, tokver: u.tokver + 1 });
  return { ok: 1 };
});

/* sincronização (polling) */
R('GET', '/api/sync', 'any', async ({ u, q }) => {
  const now = Date.now();
  if (!u.last_seen || now - u.last_seen > 25000) query('UPDATE users SET last_seen=$1 WHERE id=$2', [now, u.id]).catch(() => {});
  const nafter = Number(q.nafter) || 0;
  const out = { now, me: { status: u.status, role: u.role, cargo: u.cargo || '', name: u.name } };
  const jobs = [
    query('SELECT id,kind,title,body,link,created_at,read FROM notifications WHERE user_id=$1 AND created_at>$2 ORDER BY created_at DESC LIMIT 30', [u.id, nafter]).then(r => out.notifs = r.reverse()),
    one('SELECT count(*) n FROM notifications WHERE user_id=$1 AND read=0', [u.id]).then(r => out.unread = r.n),
  ];
  if (u.status === 'active') {
    const since = u.approved_at || u.created_at;
    jobs.push(
      query(`SELECT m.room_id, count(*) n FROM messages m JOIN rooms r ON r.id=m.room_id
        LEFT JOIN room_reads rr ON rr.room_id=m.room_id AND rr.user_id=$1
        WHERE m.created_at > COALESCE(rr.read_at, $2) AND m.user_id<>$1 AND m.deleted=0
          AND (r.kind='channel' OR EXISTS(SELECT 1 FROM room_members x WHERE x.room_id=r.id AND x.user_id=$1)) GROUP BY m.room_id`, [u.id, since])
        .then(r => out.rooms = Object.fromEntries(r.map(x => [x.room_id, x.n]))),
      query(`SELECT id FROM users WHERE status='active' AND last_seen>$1`, [now - 70000]).then(r => out.online = r.map(x => x.id)),
    );
    if (u.role === 'admin') jobs.push(one(`SELECT count(*) n FROM users WHERE status='pending'`).then(r => out.pending = r.n));
    if (q.room && await canAccess(u, q.room)) {
      const after = Number(q.after) || 0;
      jobs.push(query(MSG_SQL + ' WHERE m.room_id=$2 AND m.updated_at>$3 ORDER BY m.created_at ASC LIMIT 200', [u.id, q.room, after]).then(async r => out.messages = await hydrate(r, u)));
    }
  }
  await Promise.all(jobs);
  return out;
});

/* notificações */
R('GET', '/api/notifications', 'any', async ({ u }) => ({ items: await query('SELECT id,kind,title,body,link,created_at,read FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 60', [u.id]) }));
R('POST', '/api/notifications/read', 'any', async ({ u }) => { await query('UPDATE notifications SET read=1 WHERE user_id=$1 AND read=0', [u.id]); return { ok: 1 }; });

/* membros */
R('GET', '/api/users', 'active', async ({ u }) => {
  const rows = await query(`SELECT id,username,name,role,cargo,turma,bio,avatar,last_seen,status,created_at FROM users WHERE status='active' ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, lower(name)`);
  const now = Date.now(); return { users: rows.map(r => pub(r, now)) };
});

/* administração */
R('GET', '/api/admin/users', 'admin', async () => {
  const rows = await query(`SELECT id,username,name,email,role,status,cargo,turma,bio,avatar,last_seen,created_at FROM users ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, created_at DESC`);
  const now = Date.now(); return { users: rows.map(r => ({ ...pub(r, now), email: r.email || '' })) };
});
R('GET', '/api/admin/stats', 'admin', async () => {
  const c = async (sql) => (await one(sql)).n;
  return {
    members: await c(`SELECT count(*) n FROM users WHERE status='active'`), pending: await c(`SELECT count(*) n FROM users WHERE status='pending'`),
    admins: await c(`SELECT count(*) n FROM users WHERE role='admin' AND status='active'`), anuncios: await c(`SELECT count(*) n FROM posts WHERE type='anuncio'`),
    eventos: await c(`SELECT count(*) n FROM posts WHERE type='evento'`), actividades: await c(`SELECT count(*) n FROM posts WHERE type='actividade'`),
    mensagens: await c(`SELECT count(*) n FROM messages WHERE deleted=0`), galeria: await c(`SELECT count(*) n FROM gallery`),
  };
});
async function target(id) { const t = await one('SELECT * FROM users WHERE id=$1', [id]); if (!t) bad('Utilizador não encontrado.', 404); return t; }
async function adminCount() { return (await one(`SELECT count(*) n FROM users WHERE role='admin' AND status='active'`)).n; }
R('POST', '/api/admin/users/:id/status', 'admin', async ({ u, params, body }) => {
  const t = await target(params.id); const st = body.status;
  if (!['active', 'rejected', 'blocked'].includes(st)) bad('Estado inválido.');
  if (t.id === u.id) bad('Não podes alterar o teu próprio estado.');
  if (t.role === 'admin' && st !== 'active' && (await adminCount()) <= 1) bad('É preciso manter pelo menos um administrador.');
  const wasPending = t.status !== 'active';
  await query('UPDATE users SET status=$1, tokver=tokver+$2, approved_at=CASE WHEN $1=\'active\' THEN $3 ELSE approved_at END, approved_by=CASE WHEN $1=\'active\' THEN $4 ELSE approved_by END WHERE id=$5',
    [st, st === 'blocked' ? 1 : 0, Date.now(), u.id, t.id]);
  if (st === 'active' && wasPending) await notify(t.id, 'approved', 'Conta aprovada! 🎉', `${u.name} aprovou a tua entrada no Clube de Tecnologia. Bem-vindo(a)!`, '#/inicio');
  return { ok: 1 };
});
R('POST', '/api/admin/users/:id/role', 'admin', async ({ u, params, body }) => {
  const t = await target(params.id); const role = body.role;
  if (!['admin', 'editor', 'member'].includes(role)) bad('Função inválida.');
  if (t.status !== 'active') bad('Aprova primeiro a conta.');
  if (t.role === 'admin' && role !== 'admin' && (await adminCount()) <= 1) bad('É preciso manter pelo menos um administrador.');
  await query('UPDATE users SET role=$1 WHERE id=$2', [role, t.id]);
  if (role === 'admin' && t.role !== 'admin') await notify(t.id, 'role', 'Agora és administrador', `${u.name} deu-te permissões de administrador.`, '#/admin');
  return { ok: 1 };
});
R('POST', '/api/admin/users/:id/cargo', 'admin', async ({ params, body }) => { const t = await target(params.id); await query('UPDATE users SET cargo=$1 WHERE id=$2', [str(body.cargo, 40, 'Cargo'), t.id]); return { ok: 1 }; });
R('POST', '/api/admin/users/:id/password', 'admin', async ({ params, body }) => {
  const t = await target(params.id); if (String(body.password || '').length < 6) bad('Mínimo 6 caracteres.');
  await query('UPDATE users SET pass=$1, tokver=tokver+1 WHERE id=$2', [await hashPw(body.password), t.id]); return { ok: 1 };
});
R('DELETE', '/api/admin/users/:id', 'admin', async ({ u, params }) => {
  const t = await target(params.id); if (t.id === u.id) bad('Não podes remover a tua própria conta.');
  if (t.role === 'admin' && t.status === 'active' && (await adminCount()) <= 1) bad('É preciso manter pelo menos um administrador.');
  await batch([['DELETE FROM notifications WHERE user_id=$1'], ['DELETE FROM room_reads WHERE user_id=$1'], ['DELETE FROM rsvps WHERE user_id=$1'], ['DELETE FROM post_likes WHERE user_id=$1'], ['DELETE FROM reactions WHERE user_id=$1'], ['DELETE FROM room_members WHERE user_id=$1'], ['DELETE FROM users WHERE id=$1']].map(([sql]) => ({ sql, params: [t.id] })));
  return { ok: 1 };
});

/* ficheiros */
R('POST', '/api/files', 'active', async ({ u, body }) => {
  const mime = String(body.mime || '').split(';')[0].toLowerCase(); const data = String(body.data || '');
  if (!MIMES.has(mime)) bad('Tipo de ficheiro não suportado.');
  const size = Math.floor(data.length * 0.75); if (!size || size > MAX_FILE) bad('Ficheiro demasiado grande (máx. 3 MB).', 413);
  const id = uid('f'); await query('INSERT INTO files(id,mime,size,data,owner,created_at) VALUES($1,$2,$3,$4,$5,$6)', [id, mime, size, data, u.id, Date.now()]);
  return { id, url: '/api/files/' + id };
});
const fileRoute = async ({ req, res, params }) => {
  const f = await one('SELECT mime,data FROM files WHERE id=$1', [params.id]); if (!f) bad('Ficheiro não encontrado.', 404);
  const buf = Buffer.from(f.data, 'base64'); const h = { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let a = m[1] ? Number(m[1]) : buf.length - Number(m[2]); let b = m[1] && m[2] ? Number(m[2]) : buf.length - 1; b = Math.min(b, buf.length - 1);
    if (a > b || a >= buf.length) { res.writeHead(416, { 'Content-Range': `bytes */${buf.length}` }); res.end(); return false; }
    res.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${b}/${buf.length}`, 'Content-Length': b - a + 1 }); res.end(buf.subarray(a, b + 1)); return false;
  }
  res.writeHead(200, { ...h, 'Content-Length': buf.length }); res.end(buf); return false;
};
R('GET', '/api/files/:id', 'active', fileRoute);
async function dropFileUrl(src) { const m = /^\/api\/files\/(.+)$/.exec(src || ''); if (m) await query('DELETE FROM files WHERE id=$1', [m[1]]); }
async function ownFile(u, id, kind = 'image/') {
  const f = await one('SELECT id,owner,mime FROM files WHERE id=$1', [id]);
  if (!f || (f.owner !== u.id && u.role !== 'admin') || !f.mime.startsWith(kind)) bad('Ficheiro inválido.'); return f;
}

/* publicações */
const POST_SQL = `SELECT p.*, u.name author_name, u.avatar author_avatar, u.cargo author_cargo,
  (SELECT count(*) FROM post_likes l WHERE l.post_id=p.id) likes,
  (SELECT count(*) FROM post_likes l WHERE l.post_id=p.id AND l.user_id=$1) liked,
  (SELECT count(*) FROM comments c WHERE c.post_id=p.id) ncom,
  (SELECT count(*) FROM rsvps r WHERE r.post_id=p.id) going,
  (SELECT count(*) FROM rsvps r WHERE r.post_id=p.id AND r.user_id=$1) im
  FROM posts p LEFT JOIN users u ON u.id=p.author`;
const postOut = r => ({ id: r.id, type: r.type, title: r.title, body: r.body || '', cover: r.cover, event_at: r.event_at, location: r.location || '', pinned: !!r.pinned, author: r.author, author_name: r.author_name || 'Ex-membro', author_avatar: r.author_avatar, author_cargo: r.author_cargo || '', created_at: r.created_at, updated_at: r.updated_at, likes: r.likes, liked: !!r.liked, comments: r.ncom, going: r.going, im: !!r.im });
R('GET', '/api/posts', 'active', async ({ u, q }) => {
  const type = TYPES.includes(q.type) ? q.type : ''; const s = norm(q.q).replace(/[%_]/g, ''); const pat = s ? `%${s}%` : '';
  const rows = await query(POST_SQL + ` WHERE ($2='' OR p.type=$2) AND ($3='' OR lower(p.title) LIKE $3 OR lower(p.body) LIKE $3 OR lower(p.location) LIKE $3) ORDER BY p.pinned DESC, p.created_at DESC LIMIT 120`, [u.id, type, pat]);
  return { posts: rows.map(postOut) };
});
R('GET', '/api/posts/:id', 'active', async ({ u, params }) => { const r = await one(POST_SQL + ' WHERE p.id=$2', [u.id, params.id]); if (!r) bad('Publicação não encontrada.', 404); return { post: postOut(r) }; });
async function postFields(u, body, old) {
  const type = body.type ?? old?.type; if (!TYPES.includes(type)) bad('Tipo inválido.');
  const title = str(body.title ?? old?.title, 140, 'Título'); if (title.length < 3) bad('Escreve um título.');
  let cover = old ? old.cover : null;
  if (body.cover !== undefined) { if (body.cover) await ownFile(u, body.cover); cover = body.cover || null; }
  let event_at = body.event_at !== undefined ? (body.event_at ? Number(body.event_at) : null) : old?.event_at ?? null;
  if (type === 'evento' && !event_at) bad('Indica a data do evento.');
  return { type, title, body: str(body.body ?? old?.body, 6000, 'Texto'), cover, event_at: type === 'anuncio' ? null : event_at, location: str(body.location ?? old?.location, 120, 'Local'), pinned: body.pinned !== undefined ? (body.pinned ? 1 : 0) : (old?.pinned ?? 0) };
}
R('POST', '/api/posts', 'editor', async ({ u, body }) => {
  const f = await postFields(u, body); const id = uid('p'); const now = Date.now();
  await query('INSERT INTO posts(id,type,title,body,cover,event_at,location,pinned,author,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)', [id, f.type, f.title, f.body, f.cover, f.event_at, f.location, f.pinned, u.id, now]);
  const label = { anuncio: 'Novo anúncio', evento: 'Novo evento', actividade: 'Nova actividade' }[f.type];
  await notifyAllActive(u.id, 'post', `${label}: ${f.title}`, f.body.slice(0, 100), '#/post/' + id);
  return { id };
});
async function ownPost(u, id) { const p = await one('SELECT * FROM posts WHERE id=$1', [id]); if (!p) bad('Publicação não encontrada.', 404); if (u.role !== 'admin' && p.author !== u.id) bad('Só podes alterar as tuas publicações.', 403); return p; }
R('PUT', '/api/posts/:id', 'editor', async ({ u, params, body }) => {
  const p = await ownPost(u, params.id); const f = await postFields(u, body, p);
  if (p.cover && p.cover !== f.cover) await query('DELETE FROM files WHERE id=$1', [p.cover]);
  await query('UPDATE posts SET type=$1,title=$2,body=$3,cover=$4,event_at=$5,location=$6,pinned=$7,updated_at=$8 WHERE id=$9', [f.type, f.title, f.body, f.cover, f.event_at, f.location, f.pinned, Date.now(), p.id]);
  return { ok: 1 };
});
R('DELETE', '/api/posts/:id', 'editor', async ({ u, params }) => {
  const p = await ownPost(u, params.id);
  await batch([['DELETE FROM post_likes WHERE post_id=$1'], ['DELETE FROM rsvps WHERE post_id=$1'], ['DELETE FROM comments WHERE post_id=$1'], ['DELETE FROM posts WHERE id=$1'], ...(p.cover ? [['DELETE FROM files WHERE id=$1', p.cover]] : [])].map(([sql, v]) => ({ sql, params: [v || p.id] })));
  return { ok: 1 };
});
async function toggle(table, u, postId) {
  const ex = await one(`SELECT 1 x FROM ${table} WHERE post_id=$1 AND user_id=$2`, [postId, u.id]);
  if (ex) await query(`DELETE FROM ${table} WHERE post_id=$1 AND user_id=$2`, [postId, u.id]); else await query(`INSERT INTO ${table}(post_id,user_id) VALUES($1,$2)`, [postId, u.id]);
  return { on: !ex, n: (await one(`SELECT count(*) n FROM ${table} WHERE post_id=$1`, [postId])).n };
}
R('POST', '/api/posts/:id/like', 'active', async ({ u, params }) => { if (!(await one('SELECT id FROM posts WHERE id=$1', [params.id]))) bad('Não encontrada.', 404); return toggle('post_likes', u, params.id); });
R('POST', '/api/posts/:id/rsvp', 'active', async ({ u, params }) => { const p = await one('SELECT type FROM posts WHERE id=$1', [params.id]); if (!p || p.type === 'anuncio') bad('Não encontrada.', 404); return toggle('rsvps', u, params.id); });
R('GET', '/api/posts/:id/going', 'active', async ({ params }) => ({ users: (await query(`SELECT u.id,u.name,u.avatar FROM rsvps r JOIN users u ON u.id=r.user_id WHERE r.post_id=$1 LIMIT 100`, [params.id])) }));
R('GET', '/api/posts/:id/comments', 'active', async ({ params }) => ({ comments: await query(`SELECT c.id,c.body,c.created_at,c.user_id,u.name,u.avatar FROM comments c LEFT JOIN users u ON u.id=c.user_id WHERE c.post_id=$1 ORDER BY c.created_at ASC LIMIT 200`, [params.id]) }));
R('POST', '/api/posts/:id/comments', 'active', async ({ u, params, body }) => {
  const p = await one('SELECT id,title,author FROM posts WHERE id=$1', [params.id]); if (!p) bad('Não encontrada.', 404);
  const text = str(body.body, 600, 'Comentário'); if (!text) bad('Escreve algo.');
  await query('INSERT INTO comments(id,post_id,user_id,body,created_at) VALUES($1,$2,$3,$4,$5)', [uid('c'), p.id, u.id, text, Date.now()]);
  if (p.author && p.author !== u.id) await notify(p.author, 'comment', `${u.name} comentou «${p.title.slice(0, 50)}»`, text.slice(0, 100), '#/post/' + p.id);
  return { ok: 1 };
});
R('DELETE', '/api/comments/:id', 'active', async ({ u, params }) => {
  const c = await one('SELECT * FROM comments WHERE id=$1', [params.id]); if (!c) bad('Não encontrado.', 404);
  if (c.user_id !== u.id && u.role !== 'admin') bad('Sem permissão.', 403); await query('DELETE FROM comments WHERE id=$1', [c.id]); return { ok: 1 };
});

/* galeria */
R('GET', '/api/gallery', 'active', async () => ({ items: await query('SELECT g.id,g.title,g.caption,g.category,g.src,g.created_at,u.name author_name FROM gallery g LEFT JOIN users u ON u.id=g.author ORDER BY g.sort DESC') }));
async function gallerySrc(u, body) {
  if (body.file) { await ownFile(u, body.file); return '/api/files/' + body.file; } return null;
}
R('POST', '/api/gallery', 'editor', async ({ u, body }) => {
  const src = await gallerySrc(u, body); if (!src) bad('Escolhe uma imagem.');
  const cat = CATS.includes(body.category) ? body.category : 'geral'; const title = str(body.title, 100, 'Título'); if (!title) bad('Escreve um título.');
  const id = uid('g'); const now = Date.now();
  await query('INSERT INTO gallery(id,title,caption,category,src,sort,author,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$6)', [id, title, str(body.caption, 400, 'Legenda'), cat, src, now, u.id]);
  return { id };
});
R('PUT', '/api/gallery/:id', 'editor', async ({ u, params, body }) => {
  const g = await one('SELECT * FROM gallery WHERE id=$1', [params.id]); if (!g) bad('Não encontrada.', 404);
  const src = (await gallerySrc(u, body)) || g.src; if (src !== g.src) await dropFileUrl(g.src);
  const title = str(body.title ?? g.title, 100, 'Título'); if (!title) bad('Escreve um título.');
  await query('UPDATE gallery SET title=$1,caption=$2,category=$3,src=$4 WHERE id=$5', [title, str(body.caption ?? g.caption, 400, 'Legenda'), CATS.includes(body.category) ? body.category : g.category, src, g.id]);
  return { ok: 1 };
});
R('DELETE', '/api/gallery/:id', 'editor', async ({ params }) => {
  const g = await one('SELECT * FROM gallery WHERE id=$1', [params.id]); if (!g) bad('Não encontrada.', 404);
  await query('DELETE FROM gallery WHERE id=$1', [g.id]); await dropFileUrl(g.src); return { ok: 1 };
});

/* chat */
async function canAccess(u, roomId) {
  const r = await one('SELECT id,kind FROM rooms WHERE id=$1', [roomId]); if (!r) return null;
  if (r.kind === 'channel') return r;
  return (await one('SELECT 1 x FROM room_members WHERE room_id=$1 AND user_id=$2', [roomId, u.id])) ? r : null;
}
const MSG_SQL = `SELECT CAST($1 AS TEXT) viewer,m.id,m.room_id,m.user_id,m.kind,m.body,m.file_id,m.reply_to,m.created_at,m.updated_at,m.edited,m.deleted,
  u.name uname,u.username uusername,u.avatar uavatar,u.role urole,u.cargo ucargo,
  rm.body rbody, rm.kind rkind, rm.deleted rdel, ru.name rname
  FROM messages m LEFT JOIN users u ON u.id=m.user_id LEFT JOIN messages rm ON rm.id=m.reply_to LEFT JOIN users ru ON ru.id=rm.user_id`;
async function hydrate(rows, u) {
  if (!rows.length) return [];
  const ids = rows.map(r => r.id);
  const re = await query(`SELECT msg_id, emoji, count(*) n, max(CASE WHEN user_id=$1 THEN 1 ELSE 0 END) me FROM reactions WHERE msg_id IN (${ids.map((_, i) => '$' + (i + 2)).join(',')}) GROUP BY msg_id, emoji`, [u.id, ...ids]);
  const by = {}; for (const x of re) (by[x.msg_id] ||= []).push({ e: x.emoji, n: x.n, me: !!x.me });
  return rows.map(r => ({
    id: r.id, room: r.room_id, user: r.user_id, name: r.uname || 'Ex-membro', username: r.uusername || '', avatar: r.uavatar || null, role: r.urole || 'member', cargo: r.ucargo || '',
    kind: r.kind, body: r.deleted ? '' : r.body || '', file: r.deleted ? null : r.file_id, deleted: !!r.deleted, edited: !!r.edited, created_at: r.created_at, updated_at: r.updated_at,
    reply: r.reply_to ? { id: r.reply_to, name: r.rname || 'Ex-membro', text: r.rdel ? 'Mensagem apagada' : r.rkind === 'image' ? '📷 Foto' : r.rkind === 'audio' ? '🎤 Áudio' : String(r.rbody || '').slice(0, 90) } : null,
    reactions: by[r.id] || [],
  }));
}
R('GET', '/api/rooms', 'active', async ({ u }) => {
  const rows = await query(`SELECT r.id,r.name,r.kind,r.description,r.created_at,
    (SELECT max(created_at) FROM messages m WHERE m.room_id=r.id) last_at,
    (SELECT x.user_id FROM room_members x WHERE x.room_id=r.id AND x.user_id<>$1 LIMIT 1) peer
    FROM rooms r WHERE r.kind='channel' OR EXISTS(SELECT 1 FROM room_members x WHERE x.room_id=r.id AND x.user_id=$1) ORDER BY r.kind, r.created_at`, [u.id]);
  return { rooms: rows };
});
R('POST', '/api/rooms', 'admin', async ({ u, body }) => {
  const name = norm(body.name).replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, 24); if (name.length < 2) bad('Nome do canal inválido.');
  if (await one(`SELECT id FROM rooms WHERE name=$1 AND kind='channel'`, [name])) bad('Já existe um canal com esse nome.', 409);
  const id = uid('r'); await query(`INSERT INTO rooms(id,name,kind,description,created_by,created_at) VALUES($1,$2,'channel',$3,$4,$5)`, [id, name, str(body.description, 100, 'Descrição'), u.id, Date.now()]);
  return { id };
});
R('DELETE', '/api/rooms/:id', 'admin', async ({ params }) => {
  const r = await one('SELECT * FROM rooms WHERE id=$1', [params.id]); if (!r) bad('Não encontrado.', 404); if (r.id === 'geral') bad('O canal geral não pode ser apagado.');
  await batch([[`DELETE FROM reactions WHERE msg_id IN (SELECT id FROM messages WHERE room_id=$1)`], ['DELETE FROM messages WHERE room_id=$1'], ['DELETE FROM room_reads WHERE room_id=$1'], ['DELETE FROM room_members WHERE room_id=$1'], ['DELETE FROM rooms WHERE id=$1']].map(([sql]) => ({ sql, params: [r.id] })));
  return { ok: 1 };
});
R('POST', '/api/rooms/dm', 'active', async ({ u, body }) => {
  const peer = await one(`SELECT id,name FROM users WHERE id=$1 AND status='active'`, [body.user]); if (!peer || peer.id === u.id) bad('Membro inválido.');
  const key = [u.id, peer.id].sort().join('|'); const ex = await one('SELECT id FROM rooms WHERE dm_key=$1', [key]); if (ex) return { id: ex.id };
  const id = uid('d'); await batch([
    { sql: `INSERT INTO rooms(id,name,kind,dm_key,created_by,created_at) VALUES($1,'dm','dm',$2,$3,$4)`, params: [id, key, u.id, Date.now()] },
    { sql: 'INSERT INTO room_members(room_id,user_id) VALUES($1,$2)', params: [id, u.id] }, { sql: 'INSERT INTO room_members(room_id,user_id) VALUES($1,$2)', params: [id, peer.id] }]);
  return { id };
});
R('GET', '/api/rooms/:id/messages', 'active', async ({ u, params, q }) => {
  const room = await canAccess(u, params.id); if (!room) bad('Conversa não encontrada.', 404);
  const before = Number(q.before) || 9e15; const lim = Math.min(Number(q.limit) || 40, 80);
  const rows = await query(MSG_SQL + ' WHERE m.room_id=$2 AND m.created_at<$3 ORDER BY m.created_at DESC LIMIT ' + lim, [u.id, params.id, before]);
  return { messages: await hydrate(rows.reverse(), u), more: rows.length === lim, now: Date.now() };
});
R('POST', '/api/rooms/:id/messages', 'active', async ({ u, params, body }) => {
  const room = await canAccess(u, params.id); if (!room) bad('Conversa não encontrada.', 404);
  limit('msg' + u.id, 40, 30e3);
  const kind = ['text', 'image', 'audio'].includes(body.kind) ? body.kind : 'text'; const text = str(body.body, 2000, 'Mensagem');
  let file = null; if (kind !== 'text') { const f = await ownFile(u, body.file, kind === 'image' ? 'image/' : 'audio/'); file = f.id; } else if (!text) bad('Escreve uma mensagem.');
  let reply = null; if (body.reply_to) { const r = await one('SELECT id FROM messages WHERE id=$1 AND room_id=$2', [body.reply_to, params.id]); reply = r ? r.id : null; }
  const id = uid('m'); const now = Date.now();
  await query('INSERT INTO messages(id,room_id,user_id,kind,body,file_id,reply_to,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$8)', [id, params.id, u.id, kind, text, file, reply, now]);
  await query('INSERT INTO room_reads(user_id,room_id,read_at) VALUES($1,$2,$3) ON CONFLICT(user_id,room_id) DO UPDATE SET read_at=EXCLUDED.read_at', [u.id, params.id, now]);
  if (text) await mentions(text, u, params.id, room.kind === 'dm' ? 'mensagem directa' : (await one('SELECT name FROM rooms WHERE id=$1', [params.id])).name);
  return { id };
});
R('POST', '/api/rooms/:id/read', 'active', async ({ u, params }) => {
  await query('INSERT INTO room_reads(user_id,room_id,read_at) VALUES($1,$2,$3) ON CONFLICT(user_id,room_id) DO UPDATE SET read_at=EXCLUDED.read_at', [u.id, params.id, Date.now()]); return { ok: 1 };
});
async function ownMsg(u, id, adminOk) {
  const m = await one('SELECT * FROM messages WHERE id=$1', [id]); if (!m) bad('Mensagem não encontrada.', 404);
  if (!(await canAccess(u, m.room_id))) bad('Sem acesso.', 403);
  if (m.user_id !== u.id && !(adminOk && u.role === 'admin')) bad('Só podes alterar as tuas mensagens.', 403); return m;
}
R('PUT', '/api/messages/:id', 'active', async ({ u, params, body }) => {
  const m = await ownMsg(u, params.id); if (m.kind !== 'text' || m.deleted) bad('Não é possível editar.');
  const t = str(body.body, 2000, 'Mensagem'); if (!t) bad('Mensagem vazia.');
  await query('UPDATE messages SET body=$1, edited=1, updated_at=$2 WHERE id=$3', [t, Date.now(), m.id]); return { ok: 1 };
});
R('DELETE', '/api/messages/:id', 'active', async ({ u, params }) => {
  const m = await ownMsg(u, params.id, true);
  await query('UPDATE messages SET deleted=1, body=NULL, file_id=NULL, updated_at=$1 WHERE id=$2', [Date.now(), m.id]);
  if (m.file_id) await query('DELETE FROM files WHERE id=$1', [m.file_id]); return { ok: 1 };
});
R('POST', '/api/messages/:id/react', 'active', async ({ u, params, body }) => {
  const m = await one('SELECT * FROM messages WHERE id=$1', [params.id]); if (!m || !(await canAccess(u, m.room_id))) bad('Mensagem não encontrada.', 404);
  if (!EMOJIS.has(body.emoji)) bad('Emoji inválido.');
  const ex = await one('SELECT 1 x FROM reactions WHERE msg_id=$1 AND user_id=$2 AND emoji=$3', [m.id, u.id, body.emoji]);
  if (ex) await query('DELETE FROM reactions WHERE msg_id=$1 AND user_id=$2 AND emoji=$3', [m.id, u.id, body.emoji]); else await query('INSERT INTO reactions(msg_id,user_id,emoji) VALUES($1,$2,$3)', [m.id, u.id, body.emoji]);
  await query('UPDATE messages SET updated_at=$1 WHERE id=$2', [Date.now(), m.id]); return { ok: 1 };
});

/* ---------- ficheiros estáticos e página ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico') pathname = '/img/favicon.png';
  const f = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!f.startsWith(PUBLIC_DIR) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return false;
  const ext = path.extname(f); const cache = /^\/(img|fonts)\//.test(pathname) ? 'public, max-age=604800' : 'no-cache';
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache }); fs.createReadStream(f).pipe(res); return true;
}
function servePage(req, res) {
  const o = origin(req); const html = fs.readFileSync(VIEW, 'utf8').replace(/\{\{ORIGIN\}\}/g, o);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(html);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'); const pathname = decodeURIComponent(url.pathname);
  try {
    if (!pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Método não permitido' });
      if (serveStatic(req, res, pathname)) return;
      if (/\.[a-z0-9]{2,5}$/i.test(pathname)) { res.writeHead(404); return res.end('Not found'); }
      return servePage(req, res);
    }
    await db.init();
    const route = routes.find(r => r.method === req.method && r.re.test(pathname));
    if (!route) return send(res, 404, { error: 'Rota não encontrada' });
    const params = pathname.match(route.re).groups || {};
    if (req.method !== 'GET' && req.headers['x-cdt'] !== '1') bad('Pedido inválido.', 403);
    let u = null;
    if (route.level !== 'public') {
      u = await authUser(req); if (!u) bad('Sessão expirada. Entra de novo.', 401);
      if (route.level !== 'any' && u.status !== 'active') bad('A tua conta ainda não está aprovada.', 403);
      if (route.level === 'editor' && !isEditor(u)) bad('Sem permissão.', 403);
      if (route.level === 'admin' && u.role !== 'admin') bad('Apenas administradores.', 403);
    }
    const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
    const q = Object.fromEntries(url.searchParams);
    const out = await route.fn({ req, res, u, params, q, body });
    if (out !== false) send(res, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    if (e instanceof SyntaxError) return send(res, 400, { error: 'Pedido inválido.' });
    console.error(e); send(res, 500, { error: 'Erro no servidor. Tenta novamente.' });
  }
}
module.exports = { handle };
