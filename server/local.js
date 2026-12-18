import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from './app.js';
import { hashPassword } from './auth.js';
import { checkSchema } from './db_func.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const data = resolve(process.env.COST_DOWN_LOCAL_DATA ||
  join(process.env.LOCALAPPDATA || join(project, 'data'), 'CostDownLocal'));
const staticDir = join(project, 'front', 'dist');
const port = Number(process.env.COST_DOWN_LOCAL_PORT || 3001);
const host = process.env.COST_DOWN_LOCAL_HOST || '127.0.0.1';

async function prepareDemo(db) {
  const { rows } = await db.query("SELECT to_regclass('public.department') AS department");
  if (!rows[0].department) {
    await db.exec(await readFile(join(project, 'db', 'create_database.sql'), 'utf8'));
  }
  await db.exec(await readFile(join(project, 'db', '003_monthly_plans.sql'), 'utf8'));
  await checkSchema(db);

  const accounts = [
    { username: 'admin', password: 'admin', role: 'admin' },
    { username: 'leader', password: 'leader', role: 'leader' },
    { username: 'logistic', password: 'logistic', role: 'department' },
  ];
  await db.transaction(async tx => {
    await tx.query(
      "INSERT INTO department (department_name, department_code) VALUES ('Logistics', 'LG') " +
      'ON CONFLICT (lower(department_name)) DO NOTHING'
    );
    const { rows } = await tx.query("SELECT department_id FROM department WHERE lower(department_name) = 'logistics'");
    for (const { username, password, role } of accounts) {
      const id = role === 'department' ? rows[0].department_id : null;
      await tx.query(
        'INSERT INTO "user" (username, password_hash, role, d_id) VALUES ($1, $2, $3, $4) ' +
        'ON CONFLICT (lower(username)) DO NOTHING',
        [username, await hashPassword(password), role, id]
      );
    }
  });
}

let db;
const server = createServer((_req, res) => {
  res.writeHead(503).end('The dashboard is starting.');
});
try {
  if (!existsSync(join(staticDir, 'index.html'))) {
    throw new Error('Build the web app first with npm run build.');
  }
  server.listen(port, host);
  await once(server, 'listening');
  await mkdir(data, { recursive: true });
  db = await PGlite.create(join(data, 'database'));
  await prepareDemo(db);
  const app = createApp({ pool: db, auditDir: join(data, 'audit'), staticDir,
    enableLeaderActivityWrites: true });
  server.removeAllListeners('request').on('request', app);
  console.log('Cost Down is running at http://' + host + ':' + server.address().port);

  const stop = () => server.close(() => {
    db.close().catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  server.close();
  if (db) await db.close();
  console.error('Cannot start the localhost dashboard: ' + error.message);
  process.exitCode = 1;
}
