'use strict';

const { randomBytes } = require('node:crypto');
const db = require('./db');

const TIME_ZONE = 'Africa/Luanda';
const DAY_MS = 86_400_000;
const XP_PER_DAY = 10;
const NOTE_MAX = 500;
const NOTE_PAGE = 30;
const EVENT_PAGE = 150;
const RANK_LIMIT = 30;
const MAX_CSV_MEMBERS = 10_000;
const VERSION = 'participacao-v1';
const luandaDate = new Intl.DateTimeFormat('en', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

function dayKey(ms) {
  const { year, month, day } = Object.fromEntries(luandaDate.formatToParts(ms).map(part => [part.type, part.value]));
  return `${year.padStart(4, '0')}-${month}-${day}`;
}
// Luanda has a fixed UTC+01:00 offset for all modern club dates.
const startOfDay = day => Date.parse(`${day}T00:00:00+01:00`);

// Store counts, not a second copy of anyone's content. Only club-visible
// contributions are tracked; direct/private chats are deliberately excluded.
const sources = [
  { table: 'messages', member: 'user_id', count: 'messages', eligible: alias =>
    `${alias}.deleted=0 AND EXISTS(SELECT 1 FROM rooms r WHERE r.id=${alias}.room_id AND r.kind='channel')` },
  { table: 'posts', member: 'author', count: 'posts' },
  { table: 'comments', member: 'user_id', count: 'comments' },
  { table: 'club_notes', member: 'user_id', count: 'notes' },
];
const daySQL = entry => db.isPg
  ? `to_char(to_timestamp(${entry}.created_at / 1000.0) AT TIME ZONE '${TIME_ZONE}', 'YYYY-MM-DD')`
  : `strftime('%Y-%m-%d', ${entry}.created_at / 1000.0, 'unixepoch', '+1 hour')`;
const entryDay = (source, entry) => source.table === 'club_notes' ? `${entry}.day` : daySQL(entry);

const schema = [
  `CREATE TABLE IF NOT EXISTS club_migrations (name TEXT PRIMARY KEY)`,
  `CREATE TABLE IF NOT EXISTS club_activity (
    day TEXT NOT NULL, user_id TEXT NOT NULL,
    messages BIGINT NOT NULL DEFAULT 0, posts BIGINT NOT NULL DEFAULT 0,
    comments BIGINT NOT NULL DEFAULT 0, notes BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY(day,user_id))`,
  `CREATE INDEX IF NOT EXISTS club_activity_user ON club_activity(user_id)`,
  `CREATE TABLE IF NOT EXISTS club_notes (
    day TEXT NOT NULL, user_id TEXT NOT NULL,
    body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND ${NOTE_MAX}),
    created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
    PRIMARY KEY(day,user_id))`,
  `CREATE INDEX IF NOT EXISTS club_notes_today ON club_notes(day,created_at,user_id)`,
  `CREATE TABLE IF NOT EXISTS club_cards (user_id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE)`,
  `CREATE INDEX IF NOT EXISTS club_posts_event ON posts(event_at,id) WHERE type IN ('evento','actividade') AND event_at>0`,
  `CREATE INDEX IF NOT EXISTS club_posts_announcements ON posts(pinned DESC,created_at DESC,id) WHERE type='anuncio'`,
];

function recordSql(source) {
  return `INSERT INTO club_activity(day,user_id,${source.count})
    SELECT ${entryDay(source, 'NEW')},NEW.${source.member},1
    WHERE EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.${source.member} AND u.status='active')
    ${source.eligible ? `AND ${source.eligible('NEW')}` : ''}
    ON CONFLICT(day,user_id) DO UPDATE SET ${source.count}=club_activity.${source.count}+1;`;
}

function triggers() {
  const definitions = sources.map(source => [`club_count_${source.count}`, source.table, 'INSERT', recordSql(source)]);
  definitions.push(['club_erase_user', 'users', 'DELETE', `
    DELETE FROM club_notes WHERE user_id=OLD.id;
    DELETE FROM club_cards WHERE user_id=OLD.id;
    DELETE FROM club_activity WHERE user_id=OLD.id;`]);
  return definitions.flatMap(([name, table, event, sql]) => db.isPg ? [
    `CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $club$
      BEGIN ${sql} RETURN ${event === 'DELETE' ? 'OLD' : 'NEW'}; END; $club$`,
    `DROP TRIGGER IF EXISTS ${name} ON ${table}`,
    `CREATE TRIGGER ${name} AFTER ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION ${name}()`,
  ] : [`CREATE TRIGGER IF NOT EXISTS ${name} AFTER ${event} ON ${table} BEGIN ${sql} END;`]);
}

function backfillSql() {
  const entries = sources.map(source => `
    SELECT ${entryDay(source, 't')} AS day, t.${source.member} AS user_id,
      ${sources.map(s => (s === source ? 1 : 0) + ` AS ${s.count}`).join(', ')}
    FROM ${source.table} t JOIN users u ON u.id=t.${source.member}
    ${source.eligible ? `WHERE ${source.eligible('t')}` : ''}`).join(' UNION ALL ');
  return `INSERT INTO club_activity(day,user_id,messages,posts,comments,notes)
    SELECT day,user_id,SUM(messages),SUM(posts),SUM(comments),SUM(notes)
    FROM (${entries}) contributions
    WHERE day IS NOT NULL AND NOT EXISTS(SELECT 1 FROM club_migrations WHERE name='${VERSION}')
    GROUP BY day,user_id
    ON CONFLICT(day,user_id) DO NOTHING`;
}

let ready = null;
function init() {
  if (!ready) ready = (async () => {
    // Serialize the initial schema creation on Neon. Writes and the one-time
    // backfill are separated by table locks so that no contribution is counted twice.
    const migrationLock = 'SELECT pg_advisory_xact_lock(1729943518)';
    await db.batch([...(db.isPg ? [migrationLock] : []), ...schema].map(sql => ({ sql })));
    if (await db.one('SELECT name FROM club_migrations WHERE name=$1', [VERSION])) return;
    await db.batch([
      ...(db.isPg ? [migrationLock, 'LOCK TABLE users,rooms,messages,posts,comments,club_notes IN SHARE ROW EXCLUSIVE MODE'] : []),
      ...triggers(),
      backfillSql(),
      `INSERT INTO club_migrations(name) VALUES('${VERSION}') ON CONFLICT DO NOTHING`,
    ].map(sql => ({ sql })));
  })().catch(err => { ready = null; throw err; });
  return ready;
}

async function activityDays(today, days) {
  const end = startOfDay(today);
  const dates = Array.from({ length: days }, (_, i) => dayKey(end - (days - 1 - i) * DAY_MS));
  const rows = await db.query(`SELECT day, SUM(messages) AS messages, SUM(posts) AS posts,
    SUM(comments) AS comments, SUM(notes) AS notes, COUNT(*) AS contributors
    FROM club_activity WHERE day >= $1 AND day <= $2 GROUP BY day`, [dates[0], today]);
  const byDate = new Map(rows.map(({ day, ...row }) => [day, row]));
  return dates.map(date => ({ date, ...(byDate.get(date) ?? { messages: 0, posts: 0, comments: 0, notes: 0, contributors: 0 }) }));
}

const eventSQL = `SELECT p.id,p.type,p.title,p.event_at,p.location,
  (SELECT count(*) FROM rsvps r JOIN users attendee ON attendee.id=r.user_id AND attendee.status='active' WHERE r.post_id=p.id) AS going,
  (SELECT 1 FROM rsvps r WHERE r.post_id=p.id AND r.user_id=$1) AS im
  FROM posts p
  WHERE p.type IN ('evento','actividade') AND p.event_at>0 AND p.event_at >= $2 AND p.event_at < $3
  ORDER BY p.event_at,p.id`;
const eventOut = e => ({ ...e, date: dayKey(e.event_at), location: e.location || '', im: !!e.im });
const noteSQL = `SELECT n.user_id,u.name,u.username,u.avatar,n.body,n.created_at,n.updated_at
  FROM club_notes n JOIN users u ON u.id=n.user_id AND u.status='active'
  WHERE n.day=$1`;
const memberFields = 'u.id,u.name,u.username,u.avatar,u.role,u.cargo';
const memberOut = m => ({ ...m, cargo: m.cargo || '' });

let notePrune = null;
async function pruneNotes(today) {
  // Previous days' text is not useful to the daily board. The numeric activity
  // ledger and XP survive deletion of the underlying note and chat content.
  if (!notePrune || notePrune.day < today) {
    const job = db.query('DELETE FROM club_notes WHERE day < $1', [today]);
    notePrune = { day: today, job };
    job.catch(() => { if (notePrune?.job === job) notePrune = null; });
  }
  await notePrune.job;
}

function monthRange(month) {
  if (!/^(19[7-9]\d|[2-9]\d{3})-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [year, m] = month.split('-').map(Number);
  const last = Date.UTC(year, m, 1) - 3_600_000;
  return [startOfDay(`${month}-01`), last];
}

// Spreadsheet programs can interpret a cell as a formula even when quoted.
// Neutralize common formula markers (including fullwidth forms), whitespace/
// invisible-prefixed markers, and leading control characters before RFC quoting.
function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[\s\p{Cf}\p{Cc}]*[=+\-＠@＝＋－]/u.test(text) || /^[\p{Cf} ]*[\p{Cc}]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function csv(res, filename, columns, rows) {
  const output = [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end('\ufeff' + output);
  return false;
}

const timestamp = value => value == null ? '' : new Date(value).toISOString();
function integer(value, fallback, min, max, bad) {
  if (value == null) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max) bad('Limite inválido.');
  return n;
}

function register(R, bad) {
  R('GET', '/api/club/dashboard', 'active', async ({ u }) => {
    const now = Date.now();
    const today = dayKey(now);
    const [activity, [[counts], announcements, upcoming]] = await Promise.all([
      activityDays(today, 7),
      db.batch([
        { sql: `SELECT
          (SELECT COUNT(*) FROM users WHERE status='active') AS members,
          (SELECT COUNT(*) FROM users WHERE status='active' AND last_seen>$1) AS online,
          (SELECT COUNT(*) FROM posts WHERE type='anuncio') AS announcements,
          (SELECT COUNT(*) FROM posts WHERE type='evento') AS events,
          (SELECT COUNT(*) FROM posts WHERE type='actividade') AS activities,
          (SELECT COUNT(*) FROM club_notes n JOIN users u ON u.id=n.user_id AND u.status='active' WHERE n.day=$2) AS notes_today`,
          params: [now - 70_000, today] },
        { sql: `SELECT id,title,created_at,pinned FROM posts WHERE type='anuncio' ORDER BY pinned DESC,created_at DESC,id LIMIT 4` },
        { sql: eventSQL + ' LIMIT 5', params: [u.id, now, Date.UTC(10000, 0, 1) - 3_600_000] },
      ]),
    ]);
    return {
      today, time_zone: TIME_ZONE, activity,
      counts: { ...counts, channel_messages_today: activity.at(-1).messages },
      announcements: announcements.map(p => ({ ...p, pinned: !!p.pinned })),
      upcoming: upcoming.map(eventOut),
    };
  });

  R('GET', '/api/club/calendar', 'active', async ({ u, q }) => {
    const month = q.month ?? dayKey(Date.now()).slice(0, 7);
    const range = monthRange(month);
    if (!range) bad('Mês inválido. Usa AAAA-MM.');
    const rows = await db.query(eventSQL + ` LIMIT ${EVENT_PAGE + 1}`, [u.id, ...range]);
    return { month, time_zone: TIME_ZONE, events: rows.slice(0, EVENT_PAGE).map(eventOut), more: rows.length > EVENT_PAGE };
  });

  R('GET', '/api/club/ranking', 'active', async ({ u }) => {
    const rows = await db.query(`WITH scores AS (
      SELECT u.id,u.name,u.username,u.avatar,COUNT(*) AS days
      FROM users u JOIN club_activity a ON a.user_id=u.id
      WHERE u.status='active' GROUP BY u.id,u.name,u.username,u.avatar
    ), ranked AS (
      SELECT *, RANK() OVER(ORDER BY days DESC) AS rank,
        ROW_NUMBER() OVER(ORDER BY days DESC,id) AS position
      FROM scores
    ) SELECT * FROM ranked WHERE position<=${RANK_LIMIT} OR id=$1 ORDER BY position`, [u.id]);
    const rankOut = ({ position, ...r }) => ({ ...r, xp: r.days * XP_PER_DAY });
    const me = rows.find(r => r.id === u.id);
    return { leaders: rows.slice(0, RANK_LIMIT).map(rankOut), me: me ? rankOut(me) : null, xp_per_day: XP_PER_DAY };
  });

  R('GET', '/api/club/notes', 'active', async ({ u, q }) => {
    const date = dayKey(Date.now());
    const offset = integer(q.offset, 0, 0, 100_000, bad);
    await pruneNotes(date);
    const [mine, rows] = await db.batch([
      { sql: noteSQL + ' AND n.user_id=$2', params: [date, u.id] },
      { sql: noteSQL + ` ORDER BY n.created_at DESC,n.user_id LIMIT ${NOTE_PAGE + 1} OFFSET $2`, params: [date, offset] },
    ]);
    const more = rows.length > NOTE_PAGE && offset + NOTE_PAGE <= 100_000;
    return { date, time_zone: TIME_ZONE, mine: mine[0] || null, notes: rows.slice(0, NOTE_PAGE), more, next_offset: more ? offset + NOTE_PAGE : null };
  });

  R('PUT', '/api/club/notes', 'active', async ({ u, body }) => {
    const now = Date.now();
    const date = dayKey(now);
    if (typeof body?.body !== 'string' || Object.keys(body).some(key => key !== 'body' && key !== 'date')) bad('A nota só aceita texto.');
    if (body.date != null && body.date !== date) bad('Já começou um novo dia. Actualiza as notas e tenta novamente.', 409);
    const text = body.body.trim();
    if (!text || Array.from(text).length > NOTE_MAX || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) bad(`Escreve uma nota de até ${NOTE_MAX} caracteres.`);
    await pruneNotes(date);
    const [note] = await db.query(`INSERT INTO club_notes(day,user_id,body,created_at,updated_at)
      SELECT CAST($1 AS TEXT),id,CAST($3 AS TEXT),CAST($4 AS BIGINT),CAST($4 AS BIGINT) FROM users WHERE id=$2 AND status='active'
      ON CONFLICT(day,user_id) DO UPDATE SET body=EXCLUDED.body,updated_at=EXCLUDED.updated_at
      RETURNING user_id,body,created_at,updated_at`, [date, u.id, text, now]);
    if (!note) bad('A tua conta ainda não está aprovada.', 403);
    return { date, note: { ...note, name: u.name, username: u.username, avatar: u.avatar } };
  });

  R('GET', '/api/admin/export/members\\.csv', 'admin', async ({ res }) => {
    const members = await db.query(`SELECT id,username,name,role,status,cargo,turma,created_at,approved_at
      FROM users ORDER BY created_at,id LIMIT ${MAX_CSV_MEMBERS + 1}`);
    if (members.length > MAX_CSV_MEMBERS) bad('A lista excede o limite de exportação.', 413);
    return csv(res, 'membros.csv',
      ['id', 'utilizador', 'nome', 'funcao', 'estado', 'cargo', 'turma', 'criado_utc', 'aprovado_utc'],
      members.map(m => [m.id, m.username, m.name, m.role, m.status, m.cargo, m.turma, timestamp(m.created_at), timestamp(m.approved_at)]));
  });

  R('GET', '/api/admin/export/activity\\.csv', 'admin', async ({ res, q }) => {
    const days = integer(q.days, 30, 1, 366, bad);
    const rows = await activityDays(dayKey(Date.now()), days);
    return csv(res, 'actividade.csv',
      ['data_luanda', 'mensagens_em_canais', 'publicacoes', 'comentarios', 'notas', 'participantes'],
      rows.map(r => [r.date, r.messages, r.posts, r.comments, r.notes, r.contributors]));
  });

  R('POST', '/api/club/card', 'active', async ({ u }) => {
    const [, [card]] = await db.batch([
      { sql: `INSERT INTO club_cards(user_id,token)
        SELECT id,CAST($2 AS TEXT) FROM users WHERE id=$1 AND status='active'
        ON CONFLICT(user_id) DO NOTHING`, params: [u.id, randomBytes(16).toString('base64url')] },
      { sql: `SELECT c.token,${memberFields} FROM club_cards c JOIN users u ON u.id=c.user_id WHERE u.id=$1 AND u.status='active'`, params: [u.id] },
    ]);
    if (!card) bad('A tua conta ainda não está aprovada.', 403);
    const { token, ...member } = card;
    return { token, member: memberOut(member) };
  });
  R('GET', '/api/club/card/:token', 'active', async ({ params }) => {
    const token = params.token;
    if (!/^[A-Za-z0-9_-]{22}$/.test(token)) bad('Cartão inválido ou inactivo.', 404);
    const member = await db.one(`SELECT ${memberFields} FROM club_cards c
      JOIN users u ON u.id=c.user_id WHERE c.token=$1 AND u.status='active'`, [token]);
    if (!member) bad('Cartão inválido ou inactivo.', 404);
    return { valid: true, member: memberOut(member) };
  });
}

module.exports = { init, register };
