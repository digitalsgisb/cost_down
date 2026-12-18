import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../app.js';
import { createSession } from '../middleware.js';
import { fingerprint } from '../../front/src/domain.js';

test('activity deletion uses the saved department, role and version', async t => {
  const db = new PGlite();
  const auditDir = await mkdtemp(join(tmpdir(), 'costdown-delete-'));
  t.after(async () => {
    await db.close();
    await rm(auditDir, { recursive: true, force: true });
  });
  await db.exec(await readFile(new URL('../../db/create_database.sql', import.meta.url), 'utf8'));
  await db.exec(`
    INSERT INTO "user" (username, password_hash, role, d_id)
      SELECT department_name, 'unused', 'department', department_id FROM department
      WHERE department_name IN ('RnD','DTU');
    INSERT INTO "user" (username, password_hash, role)
      VALUES ('admin','unused','admin'), ('leader','unused','leader');
    INSERT INTO activity (d_id, activity_code, activity_name)
      SELECT department_id, department_code, department_name FROM department
      WHERE department_name IN ('RnD','DTU');
    INSERT INTO activity_monthly (activity_id, month, actual)
      SELECT activity_id, 1, 150 FROM activity;
  `);
  const users = await db.query('SELECT user_id,username FROM "user"');
  const tokens = Object.fromEntries(users.rows.map(u => [u.username,createSession(u.user_id)]));
  const app = createApp({ pool: db, auditDir, enableLeaderActivityWrites: true });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/activities';
  const list = async () => (await fetch(url, { headers: { Authorization: 'Bearer ' + tokens.admin } })).json();
  async function remove(user, row, version = fingerprint(row)) {
    const result = await fetch(url + '/' + row._key, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + tokens[user], 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, department: user }),
    });
    return result.status;
  }
  const rows = await list();
  const own = rows.find(row => row.department === 'RnD');
  const other = rows.find(row => row.department === 'DTU');
  assert.equal(await remove('unknown', own), 401);
  assert.equal(await remove('leader', own), 403);
  assert.equal(await remove('DTU', own), 403);
  assert.equal(await remove('RnD', own, null), 409);
  await db.query('UPDATE activity_monthly SET actual = 200 WHERE activity_id = $1', [own._key]);
  assert.equal(await remove('RnD', own), 409);
  assert.equal((await list()).length, 2);
  const fresh = (await list()).find(row => row._key === own._key);
  assert.equal(await remove('RnD', fresh), 204);
  assert.equal(await remove('RnD', fresh), 404);
  assert.deepEqual(await list(), [other]);
  const remaining = await db.query('SELECT activity_id FROM activity_monthly');
  assert.deepEqual(remaining.rows, [{activity_id:other._key}]);
  assert.equal(await remove('admin', other), 204);
  assert.deepEqual(await list(), []);
  const log = await readFile(join(auditDir, 'audit.jsonl'), 'utf8');
  assert.deepEqual(log.trim().split('\n').map(line => JSON.parse(line).actor), ['RnD', 'admin']);
});
