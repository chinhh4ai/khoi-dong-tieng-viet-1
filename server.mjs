import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { copyFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as seed from './seed.mjs';

const PIN = process.env.TEACHER_PIN ?? '';
if (PIN.length < 6) { console.error('TEACHER_PIN phải có ít nhất 6 ký tự.'); process.exit(1); }
const DATA = process.env.DATA_DIR ?? './data';
const PUBLIC = path.join(import.meta.dirname, 'public');
mkdirSync(DATA, { recursive: true });

// Lần chạy đầu ở nơi mới: nạp dữ liệu từ initial.db. Đã có app.db thì không bao giờ ghi đè.
const DB_FILE = path.join(DATA, 'app.db');
const INITIAL = process.env.INITIAL_DB ?? path.join(import.meta.dirname, 'initial.db');
if (!existsSync(DB_FILE) && existsSync(INITIAL)) {
  copyFileSync(INITIAL, `${DB_FILE}.tmp`);
  renameSync(`${DB_FILE}.tmp`, DB_FILE);
  console.log('Đã nạp dữ liệu ban đầu từ initial.db');
}
const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS classes(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, size INTEGER NOT NULL, teams INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE, book TEXT NOT NULL, rimes TEXT NOT NULL, words TEXT NOT NULL, scene TEXT NOT NULL, caption TEXT NOT NULL, lead TEXT NOT NULL, situation TEXT NOT NULL, review_id INTEGER REFERENCES lessons(id));
CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, lesson_id INTEGER NOT NULL REFERENCES lessons(id), level INTEGER NOT NULL, prompt TEXT NOT NULL, picture TEXT NOT NULL, options TEXT NOT NULL, answer INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS flowers(id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id), team INTEGER NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, day TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id), lesson_id INTEGER NOT NULL REFERENCES lessons(id), mood INTEGER NOT NULL, day TEXT NOT NULL);
`);
const all = (sql, ...p) => db.prepare(sql).all(...p);
const get = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);

if (!get('SELECT 1 FROM lessons LIMIT 1')) {
  db.exec('BEGIN');
  for (const c of seed.classes) run('INSERT INTO classes(name,size,teams) VALUES(?,?,?)', c.name, c.size, c.teams);
  for (const l of seed.lessons) {
    const id = run('INSERT INTO lessons(title,book,rimes,words,scene,caption,lead,situation,review_id) VALUES(?,?,?,?,?,?,?,?,?)',
      l.title, l.book, JSON.stringify(l.rimes), JSON.stringify(l.words), l.scene, l.caption, l.lead, l.situation ?? '',
      l.review ? get('SELECT id FROM lessons WHERE title=?', l.review).id : null).lastInsertRowid;
    for (const q of l.questions) run('INSERT INTO questions(lesson_id,level,prompt,picture,options,answer) VALUES(?,?,?,?,?,?)',
      id, q.level, q.prompt, q.picture, JSON.stringify(q.options), q.answer);
  }
  db.exec('COMMIT');
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const text = (v, label, max, required = true) => {
  if (typeof v !== 'string') v = '';
  v = v.normalize('NFC').trim();
  if (required && !v) bad(`Hãy nhập ${label}.`);
  if (v.length > max) bad(`${label} dài quá ${max} ký tự.`);
  return v;
};
const int = (v, label, min, max) => (Number.isInteger(v) && v >= min && v <= max) ? v : bad(`${label} phải từ ${min} đến ${max}.`);
const list = (v, label, maxItems) => {
  if (!Array.isArray(v) || v.length > maxItems) bad(`${label} không hợp lệ.`);
  return [...new Set(v.map((x) => text(x, label, 40)))];
};
const row = (table, id) => get(`SELECT * FROM ${table} WHERE id=?`, Number(id) || 0) ?? (() => { throw new HttpError(404, 'Không tìm thấy dữ liệu.'); })();

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monday = () => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dayOf(d); };

const sessions = new Map();
const SESSION_MS = 12 * 3600e3;
const fails = new Map();
const digest = (s) => createHash('sha256').update(s).digest();
const sid = (req) => /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1];
const isTeacher = (req) => (sessions.get(sid(req)) ?? 0) > Date.now();

function readQuestion(b) {
  const options = list(b.options, 'Phương án', 4);
  if (options.length < 2) bad('Cần ít nhất 2 phương án khác nhau.');
  return [int(b.level, 'Mức', 1, 3), text(b.prompt, 'câu hỏi', 200), text(b.picture, 'Hình', 20, false),
    JSON.stringify(options), int(b.answer, 'Đáp án đúng', 0, options.length - 1)];
}
const readLesson = (b) => [text(b.title, 'tên bài', 80), text(b.book, 'Tập', 20, false), JSON.stringify(list(b.rimes, 'Vần', 12)),
  JSON.stringify(list(b.words, 'Tiếng', 24)), text(b.scene, 'Tranh', 40, false), text(b.caption, 'Lời tranh', 80, false),
  text(b.lead, 'Câu dẫn', 200, false), text(b.situation, 'Tình huống', 300, false), b.review_id == null ? null : row('lessons', b.review_id).id];
const readClass = (b) => [text(b.name, 'tên lớp', 20), int(b.size, 'Sĩ số', 1, 60), int(b.teams, 'Số tổ', 2, 6)];
const unique = (fn) => { try { return fn(); } catch (e) { if (/UNIQUE/.test(e.message)) bad('Tên này đã có rồi.'); throw e; } };
const lessonOut = (l) => ({ ...l, rimes: JSON.parse(l.rimes), words: JSON.parse(l.words) });
const csv = (head, rows) => '\ufeff' + [head, ...rows].map((r) => r.map((c) => {
  let s = String(c); if (typeof c === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}).join(',')).join('\r\n');
const MOODS = ['Không vui', 'Bình thường', 'Vui', 'Rất vui'];

// [method, pattern, cần đăng nhập, xử lý]
const routes = [
  ['GET', /^\/api\/health$/, false, () => (get('SELECT 1'), { ok: true })],
  ['GET', /^\/api\/bootstrap$/, false, ({ req }) => ({
    teacher: isTeacher(req), classes: all('SELECT * FROM classes ORDER BY id'), lessons: all('SELECT * FROM lessons ORDER BY id').map(lessonOut),
  })],
  ['GET', /^\/api\/lessons\/(\d+)\/questions$/, false, ({ m }) => all('SELECT * FROM questions WHERE lesson_id=? ORDER BY level,id', +m[1]).map((q) => ({ ...q, options: JSON.parse(q.options) }))],
  ['POST', /^\/api\/login$/, false, ({ req, res, body }) => {
    const ip = req.socket.remoteAddress, now = Date.now();
    const recent = (fails.get(ip) ?? []).filter((t) => t > now - 5 * 60e3);
    if (recent.length >= 5) throw new HttpError(429, 'Nhập sai nhiều lần. Hãy đợi 5 phút rồi thử lại.');
    if (!timingSafeEqual(digest(String(body.pin ?? '')), digest(PIN))) { fails.set(ip, [...recent, now]); throw new HttpError(401, 'Mã chưa đúng.'); }
    fails.delete(ip);
    for (const [k, exp] of sessions) if (exp < now) sessions.delete(k);
    const id = randomBytes(24).toString('hex');
    sessions.set(id, now + SESSION_MS);
    res.setHeader('Set-Cookie', `sid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
    return { ok: true };
  }],
  ['POST', /^\/api\/logout$/, false, ({ req, res }) => { sessions.delete(sid(req)); res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return { ok: true }; }],

  ['POST', /^\/api\/lessons$/, true, ({ body }) => ({ id: unique(() => run('INSERT INTO lessons(title,book,rimes,words,scene,caption,lead,situation,review_id) VALUES(?,?,?,?,?,?,?,?,?)', ...readLesson(body))).lastInsertRowid })],
  ['PUT', /^\/api\/lessons\/(\d+)$/, true, ({ m, body }) => { row('lessons', m[1]); unique(() => run('UPDATE lessons SET title=?,book=?,rimes=?,words=?,scene=?,caption=?,lead=?,situation=?,review_id=? WHERE id=?', ...readLesson(body), +m[1])); return { ok: true }; }],
  ['POST', /^\/api\/lessons\/(\d+)\/questions$/, true, ({ m, body }) => { row('lessons', m[1]); return { id: run('INSERT INTO questions(level,prompt,picture,options,answer,lesson_id) VALUES(?,?,?,?,?,?)', ...readQuestion(body), +m[1]).lastInsertRowid }; }],
  ['PUT', /^\/api\/questions\/(\d+)$/, true, ({ m, body }) => { row('questions', m[1]); run('UPDATE questions SET level=?,prompt=?,picture=?,options=?,answer=? WHERE id=?', ...readQuestion(body), +m[1]); return { ok: true }; }],
  ['DELETE', /^\/api\/questions\/(\d+)$/, true, ({ m }) => { row('questions', m[1]); run('DELETE FROM questions WHERE id=?', +m[1]); return { ok: true }; }],
  ['POST', /^\/api\/classes$/, true, ({ body }) => ({ id: unique(() => run('INSERT INTO classes(name,size,teams) VALUES(?,?,?)', ...readClass(body))).lastInsertRowid })],
  ['PUT', /^\/api\/classes\/(\d+)$/, true, ({ m, body }) => { row('classes', m[1]); unique(() => run('UPDATE classes SET name=?,size=?,teams=? WHERE id=?', ...readClass(body), +m[1])); return { ok: true }; }],

  ['GET', /^\/api\/classes\/(\d+)\/flowers$/, false, ({ m }) => {
    const c = row('classes', m[1]), from = monday();
    const sums = new Map(all('SELECT team, SUM(delta) s FROM flowers WHERE class_id=? AND day>=? GROUP BY team', c.id, from).map((r) => [r.team, r.s]));
    return { from, teams: Array.from({ length: c.teams }, (_, i) => ({ team: i + 1, total: sums.get(i + 1) ?? 0 })),
      log: all('SELECT id,team,delta,reason,day FROM flowers WHERE class_id=? AND day>=? ORDER BY id DESC LIMIT 8', c.id, from) };
  }],
  ['POST', /^\/api\/classes\/(\d+)\/flowers$/, true, ({ m, body }) => {
    const c = row('classes', m[1]);
    if (body.delta !== 1 && body.delta !== -1) bad('Mỗi lần chỉ cộng hoặc trừ 1 hoa.');
    run('INSERT INTO flowers(class_id,team,delta,reason,day) VALUES(?,?,?,?,?)', c.id, int(body.team, 'Tổ', 1, c.teams), body.delta, text(body.reason, 'Lí do', 80, false), dayOf(new Date()));
    return { ok: true };
  }],
  ['DELETE', /^\/api\/flowers\/(\d+)$/, true, ({ m }) => { row('flowers', m[1]); run('DELETE FROM flowers WHERE id=?', +m[1]); return { ok: true }; }],

  ['POST', /^\/api\/feedback$/, true, ({ body }) => {
    const c = row('classes', body.class_id), l = row('lessons', body.lesson_id);
    return { id: run('INSERT INTO feedback(class_id,lesson_id,mood,day) VALUES(?,?,?,?)', c.id, l.id, int(body.mood, 'Cảm xúc', 1, 4), dayOf(new Date())).lastInsertRowid };
  }],
  ['DELETE', /^\/api\/feedback\/(\d+)$/, true, ({ m }) => { row('feedback', m[1]); run('DELETE FROM feedback WHERE id=?', +m[1]); return { ok: true }; }],
  ['GET', /^\/api\/feedback$/, true, () => all(`SELECT f.day, c.name class, c.size, l.title lesson, SUM(mood=1) m1, SUM(mood=2) m2, SUM(mood=3) m3, SUM(mood=4) m4, COUNT(*) total
    FROM feedback f JOIN classes c ON c.id=f.class_id JOIN lessons l ON l.id=f.lesson_id GROUP BY f.day,f.class_id,f.lesson_id ORDER BY f.day DESC, c.name LIMIT 200`)],
  ['GET', /^\/api\/export\/phan-hoi\.csv$/, true, () => csv(['Ngày', 'Lớp', 'Bài học', 'Cảm xúc'],
    all('SELECT f.day, c.name class, l.title lesson, f.mood FROM feedback f JOIN classes c ON c.id=f.class_id JOIN lessons l ON l.id=f.lesson_id ORDER BY f.id').map((r) => [r.day, r.class, r.lesson, MOODS[r.mood - 1]]))],
  ['GET', /^\/api\/export\/bang-hoa\.csv$/, true, () => csv(['Ngày', 'Lớp', 'Tổ', 'Số hoa', 'Lí do'],
    all('SELECT f.*, c.name class FROM flowers f JOIN classes c ON c.id=f.class_id ORDER BY f.id').map((r) => [r.day, r.class, r.team, r.delta, r.reason]))],
];

async function readBody(req) {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Yêu cầu không hợp lệ.');
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > 64e3) throw new HttpError(413, 'Dữ liệu quá lớn.'); parts.push(c); }
  let b; try { b = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { bad('Yêu cầu không hợp lệ.'); }
  return b && typeof b === 'object' ? b : bad('Yêu cầu không hợp lệ.');
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

export const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.startsWith('/api/')) {
      const hits = routes.map((r) => [r, r[1].exec(p)]).filter(([, m]) => m);
      if (!hits.length) throw new HttpError(404, 'Không tìm thấy.');
      const hit = hits.find(([r]) => r[0] === req.method);
      if (!hit) throw new HttpError(405, 'Yêu cầu không hợp lệ.');
      const [[, , auth, fn], m] = hit;
      if (auth && !isTeacher(req)) throw new HttpError(401, 'Cô cần đăng nhập trước.');
      const body = req.method === 'POST' || req.method === 'PUT' ? await readBody(req) : null;
      const out = fn({ req, res, m, body });
      res.setHeader('Cache-Control', 'no-store');
      if (typeof out === 'string') { res.setHeader('Content-Disposition', 'attachment'); res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.end(out); }
      else { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(out)); }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Yêu cầu không hợp lệ.');
    const file = path.join(PUBLIC, p === '/' ? 'index.html' : p);
    if (!file.startsWith(PUBLIC + path.sep)) throw new HttpError(404, 'Không tìm thấy.');
    const data = await readFile(file).catch(() => { throw new HttpError(404, 'Không tìm thấy.'); });
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', file.endsWith('.woff2') ? 'public, max-age=31536000' : 'no-cache');
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    const status = e.status ?? (e instanceof URIError ? 400 : 500);
    if (status === 500) console.error(e);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: status === 500 ? 'Máy chủ gặp lỗi, hãy thử lại.' : e.message }));
  }
});
server.listen(Number(process.env.PORT ?? 3000), () => console.log(`Vui học Tiếng Việt 1 đang chạy ở cổng ${server.address().port}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeAllConnections(); });
