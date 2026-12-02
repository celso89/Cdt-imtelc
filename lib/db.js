'use strict';
/* Base de dados: Postgres (Neon) via HTTP/fetch — sem dependências.
   Sem DATABASE_URL usa SQLite local (node:sqlite) só para desenvolvimento. */
const crypto = require('crypto');

const URL_ = process.env.DATABASE_URL || '';
const isPg = /^postgres(ql)?:\/\//i.test(URL_);
const NUMERIC = new Set([20, 21, 23, 700, 701, 1700]);

let sqlite = null;
function lite() {
  if (!sqlite) {
    const { DatabaseSync } = require('node:sqlite');
    sqlite = new DatabaseSync(process.env.SQLITE_PATH || './dev.sqlite');
    sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=OFF;');
  }
  return sqlite;
}
function liteRun(sql, params) {
  const s = sql.replace(/\$(\d+)/g, '?$1');
  const st = lite().prepare(s);
  const p = (params || []).map(v => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v));
  if (/^\s*(select|with)/i.test(s) || /\breturning\b/i.test(s)) return { rows: st.all(...p).map(r => ({ ...r })) };
  const r = st.run(...p);
  return { rows: [], rowCount: Number(r.changes) };
}

async function pgFetch(body, batch) {
  const u = new URL(URL_);
  const host = u.hostname;
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': URL_,
      ...(batch ? { 'Neon-Batch-Isolation-Level': 'ReadCommitted' } : {}),
    },
    body: JSON.stringify(body),
  });
  const txt = await res.text();
  let j; try { j = JSON.parse(txt); } catch { j = { message: txt }; }
  if (!res.ok) { const e = new Error(j.message || 'Erro na base de dados'); e.pg = j; throw e; }
  return j;
}
function fixRows(r) {
  const rows = r.rows || [];
  const num = (r.fields || []).filter(f => NUMERIC.has(f.dataTypeID)).map(f => f.name);
  if (num.length) for (const row of rows) for (const k of num) if (row[k] != null) row[k] = Number(row[k]);
  return rows;
}

async function query(sql, params = []) {
  if (!isPg) return liteRun(sql, params).rows;
  const r = await pgFetch({ query: sql, params: params.map(v => (v === undefined ? null : v)) });
  return fixRows(r);
}
async function one(sql, params) { return (await query(sql, params))[0] || null; }
async function batch(list) { // [{sql, params}] numa transacção
  if (!isPg) { const out = []; lite().exec('BEGIN'); try { for (const q of list) out.push(liteRun(q.sql, q.params).rows); lite().exec('COMMIT'); } catch (e) { lite().exec('ROLLBACK'); throw e; } return out; }
  const r = await pgFetch({ queries: list.map(q => ({ query: q.sql, params: q.params || [] })) }, true);
  return r.results.map(fixRows);
}
const uid = (p = '') => p + crypto.randomBytes(9).toString('base64url');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users(
    id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT, pass TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member', status TEXT NOT NULL DEFAULT 'pending', cargo TEXT, turma TEXT, bio TEXT,
    avatar TEXT, tokver INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, approved_at BIGINT, approved_by TEXT, last_seen BIGINT)`,
  `CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, mime TEXT NOT NULL, size INTEGER NOT NULL, data TEXT NOT NULL, owner TEXT, created_at BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS posts(
    id TEXT PRIMARY KEY, type TEXT NOT NULL, title TEXT NOT NULL, body TEXT, cover TEXT, event_at BIGINT, location TEXT,
    pinned INTEGER NOT NULL DEFAULT 0, author TEXT NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS posts_type ON posts(type, created_at)`,
  `CREATE TABLE IF NOT EXISTS post_likes(post_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY(post_id,user_id))`,
  `CREATE TABLE IF NOT EXISTS rsvps(post_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY(post_id,user_id))`,
  `CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at BIGINT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS comments_post ON comments(post_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS gallery(id TEXT PRIMARY KEY, title TEXT NOT NULL, caption TEXT, category TEXT NOT NULL DEFAULT 'geral', src TEXT NOT NULL, sort BIGINT NOT NULL, author TEXT, created_at BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'channel', description TEXT, dm_key TEXT UNIQUE, created_by TEXT, created_at BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS room_members(room_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY(room_id,user_id))`,
  `CREATE TABLE IF NOT EXISTS messages(
    id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text', body TEXT, file_id TEXT,
    reply_to TEXT, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, edited INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS messages_room ON messages(room_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS reactions(msg_id TEXT NOT NULL, user_id TEXT NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY(msg_id,user_id,emoji))`,
  `CREATE TABLE IF NOT EXISTS room_reads(user_id TEXT NOT NULL, room_id TEXT NOT NULL, read_at BIGINT NOT NULL, PRIMARY KEY(user_id,room_id))`,
  `CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT, link TEXT, created_at BIGINT NOT NULL, read INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS notif_user ON notifications(user_id, created_at)`,
];

let ready = null;
function init() {
  if (!ready) ready = (async () => {
    await batch(SCHEMA.map(sql => ({ sql })));
    const now = Date.now();
    const hasRooms = await one('SELECT id FROM rooms LIMIT 1');
    if (!hasRooms) {
      const rooms = [['geral', 'geral', 'Conversa geral do clube'], ['projectos', 'projectos', 'Ideias e projectos em curso'], ['ajuda', 'ajuda', 'Dúvidas de programação, electrónica e redes']];
      await batch(rooms.map(([id, name, d]) => ({ sql: `INSERT INTO rooms(id,name,kind,description,created_at) VALUES($1,$2,'channel',$3,$4) ON CONFLICT DO NOTHING`, params: [id, name, d, now] })));
    }
    const hasG = await one('SELECT id FROM gallery LIMIT 1');
    if (!hasG) {
      const g = [
        ['Boné oficial do clube', 'Boné trucker azul e branco com o brasão do Clube de Tecnologia IMTELC.', 'uniformes', '/img/uniforme-bone.jpg'],
        ['Camisola oficial', 'Camisola azul-marinho com o brasão no peito e circuitos neon na barra. Nas costas: «Imaginar é o primeiro passo, inventar é o nosso desafio».', 'uniformes', '/img/uniforme-camisola.jpg'],
        ['Cartão de membro e cordão', 'Cartão de identificação do membro com QR e cordão personalizado com a mascote do clube.', 'uniformes', '/img/cartao-cordao.jpg'],
        ['Brasão do clube', 'Brasão oficial: informática, electrónica, mecânica e telecomunicações. «Inovar · Aprender · Construir o Futuro».', 'logo', '/img/logo-oficial.jpg'],
      ];
      await batch(g.map(([t, c, cat, src], i) => ({ sql: `INSERT INTO gallery(id,title,caption,category,src,sort,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, params: [uid('g'), t, c, cat, src, now + i, now] })));
    }
  })().catch(e => { ready = null; throw e; });
  return ready;
}
module.exports = { query, one, batch, init, uid, isPg };
