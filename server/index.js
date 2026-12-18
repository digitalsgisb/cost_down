// PostgreSQL dashboard. Native runs default to localhost and Docker publishes only loopback.
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { createApp } from './app.js';
import { checkSchema, createPool } from './db_func.js';

const pool = createPool();
const port = Number(process.env.PORT) || 3001;
const host = process.env.COST_DOWN_HOST || '127.0.0.1';
try {
  await checkSchema(pool);
  const app = createApp({
    pool,
    staticDir: fileURLToPath(new URL('../front/dist/', import.meta.url)),
    auditDir: process.env.COST_DOWN_AUDIT || 'data',
    enableLeaderActivityWrites: process.env.COST_DOWN_LEADER_WRITES === 'true',
  });
  const server = app.listen(port, host);
  await once(server, 'listening');
  console.log('Cost Down is ready on port ' + port + ' using PostgreSQL.');
  const stop = () => server.close(() => pool.end().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  }));
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch (error) {
  console.error('Cannot start the server: ' + error.message);
  if (error.code === '42P01' || error.code === '42703') {
    console.error('The database tables are not ready. See the scripts in the db folder.');
  }
  process.exitCode = 1;
  await pool.end();
}
