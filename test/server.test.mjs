import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { lessons } from '../seed.mjs';

process.env.TEACHER_PIN = 'test-pin'; process.env.PORT = '0';
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'skkn-'));
const { server } = await import('../server.mjs');
if (!server.listening) await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); server.closeAllConnections(); });
let cookie = '';
const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { cookie, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); return { status: r.status, headers: r.headers, body: await r.text().then((t) => { try { return JSON.parse(t); } catch { return t; } }) }; };

const noTone = (s) => s.normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '').normalize('NFC');
test('dữ liệu mẫu: đáp án hợp lệ, câu hỏi vần chỉ có một đáp án đúng', () => {
  for (const l of lessons) for (const q of l.questions) {
    assert.ok(q.options[q.answer], q.prompt); assert.equal(new Set(q.options).size, q.options.length, q.prompt);
    const m = /^Tiếng nào có vần (\S+)\?$/.exec(q.prompt);
    if (m) assert.deepEqual(q.options.filter((o) => noTone(o).replace(/^(ngh|ng|nh|ch|gh|kh|ph|th|tr|[bcdđghklmnpqrstvx])/, '') === m[1]), [q.options[q.answer]], q.prompt);
  }
});
test('chưa đăng nhập thì không ghi được', async () => {
  for (const [m, u, b] of [['POST', '/api/classes/1/flowers', { team: 1, delta: 1 }], ['POST', '/api/feedback', { class_id: 1, lesson_id: 1, mood: 4 }], ['GET', '/api/feedback'], ['GET', '/api/export/phan-hoi.csv'], ['DELETE', '/api/questions/1']])
    assert.equal((await call(m, u, b)).status, 401, u);
});
test('không đọc được tệp ngoài thư mục công khai', async () => { for (const u of ['/..%2fserver.mjs', '/%2e%2e/seed.mjs', '/../server.mjs']) assert.equal((await fetch(base + u)).status, 404); });
test('đăng nhập, tặng hoa, hoàn tác, cảm xúc, xuất CSV', async () => {
  assert.equal((await call('POST', '/api/login', { pin: 'sai' })).status, 401);
  const r = await call('POST', '/api/login', { pin: 'test-pin' }); assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/); cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('POST', '/api/classes/1/flowers', { team: 2, delta: 1, reason: '=1+1' })).status, 200);
  assert.equal((await call('POST', '/api/classes/1/flowers', { team: 9, delta: 1 })).status, 400);
  assert.equal((await call('POST', '/api/classes/1/flowers', { team: 1, delta: 50 })).status, 400);
  let f = (await call('GET', '/api/classes/1/flowers')).body; assert.deepEqual(f.teams.map((t) => t.total), [0, 1, 0]);
  assert.match((await call('GET', '/api/export/bang-hoa.csv')).body, /"'=1\+1"/);
  await call('DELETE', `/api/flowers/${f.log[0].id}`); f = (await call('GET', '/api/classes/1/flowers')).body; assert.equal(f.teams[1].total, 0);
  await call('POST', '/api/feedback', { class_id: 1, lesson_id: 1, mood: 4 }); await call('POST', '/api/feedback', { class_id: 1, lesson_id: 1, mood: 2 });
  assert.equal((await call('POST', '/api/feedback', { class_id: 1, lesson_id: 1, mood: 7 })).status, 400);
  const [s] = (await call('GET', '/api/feedback')).body; assert.deepEqual([s.m2, s.m4, s.total], [1, 1, 2]);
});
test('soạn câu hỏi: kiểm tra dữ liệu nhập', async () => {
  const q = { level: 1, prompt: 'Thử', picture: '', options: ['a', 'b'], answer: 0 };
  assert.equal((await call('POST', '/api/lessons/1/questions', { ...q, options: ['a', 'a'] })).status, 400);
  assert.equal((await call('POST', '/api/lessons/1/questions', { ...q, answer: 5 })).status, 400);
  assert.equal((await call('POST', '/api/lessons/999/questions', q)).status, 404);
  const { id } = (await call('POST', '/api/lessons/1/questions', q)).body;
  assert.equal((await call('PUT', `/api/questions/${id}`, { ...q, prompt: 'Sửa' })).status, 200);
  assert.equal((await call('DELETE', `/api/questions/${id}`)).status, 200);
  assert.equal((await call('POST', '/api/classes', { name: '1/8', size: 30, teams: 3 })).status, 400);
});
test('nhập sai mã 5 lần thì bị chặn tạm thời', async () => { let s; for (let i = 0; i < 6; i++) s = (await call('POST', '/api/login', { pin: 'x' })).status; assert.equal(s, 429); });
