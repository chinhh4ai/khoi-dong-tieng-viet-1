// Xuất bản sao nhất quán của cơ sở dữ liệu ra stdout, chạy được cả khi website đang hoạt động:
//   docker compose exec -T web node export-db.mjs > initial.db
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'export-'));
const out = path.join(dir, 'initial.db');
const db = new DatabaseSync(path.join(process.env.DATA_DIR ?? './data', 'app.db'), { readOnly: true });
db.prepare('VACUUM INTO ?').run(out);
db.close();
const buf = readFileSync(out);
for (let i = 0; i < buf.length;) i += writeSync(1, buf, i);
rmSync(dir, { recursive: true });
