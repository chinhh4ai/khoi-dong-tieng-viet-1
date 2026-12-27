import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = path.join(import.meta.dirname, '..');
async function boot(DATA_DIR, INITIAL_DB) {
  const p = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, TEACHER_PIN: 'test-pin', PORT: '0', DATA_DIR, INITIAL_DB } });
  let log = '';
  const port = await new Promise((ok, no) => { p.stdout.on('data', (d) => { log += d; const m = /cổng (\d+)/.exec(log); if (m) ok(m[1]); }); p.on('exit', () => no(new Error(log))); });
  const data = await (await fetch(`http://127.0.0.1:${port}/api/bootstrap`)).json();
  const done = new Promise((r) => p.once('exit', r)); p.kill(); await done;
  return data;
}
const rename = (f, name) => { const d = new DatabaseSync(f); d.prepare('UPDATE classes SET name=? WHERE id=1').run(name); d.close(); };

test('nạp initial.db ở lần chạy đầu, không ghi đè dữ liệu đã có', async () => {
  const src = mkdtempSync(path.join(tmpdir(), 'src-')), dst = mkdtempSync(path.join(tmpdir(), 'dst-'));
  await boot(src, '/khong-co'); rename(path.join(src, 'app.db'), 'Lớp nguồn');
  assert.equal((await boot(dst, path.join(src, 'app.db'))).classes[0].name, 'Lớp nguồn');
  rename(path.join(dst, 'app.db'), 'Lớp mới');
  assert.equal((await boot(dst, path.join(src, 'app.db'))).classes[0].name, 'Lớp mới');
});
