// All the routes.
import { appendFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import express from 'express';
import { deleteActivity, listActivities, submitActivity } from './activities.js';
import { addUser, authenticateUser, AuthError, deleteUser, listUsers } from './auth.js';
import { deleteCategory, readCatalog, saveCategory } from './catalog.js';
import { createDepartment, deleteDepartment, InputError, updateDepartment, withActivityCatalogLock } from './db_func.js';
import { httpError } from './errors.js';
import { createSession, endSession, loginLimiter, requireLogin, requireRole } from './middleware.js';

const loopbackHost = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

export function createApp({ pool, auditDir = 'data', staticDir, enableLeaderActivityWrites = false }) {
  const allowedWriters = ['admin', 'department'];
  if (enableLeaderActivityWrites) allowedWriters.push('leader');
  const withActivityAccess = user => enableLeaderActivityWrites && user.role === 'leader'
    ? { ...user, can_manage_activities: true }
    : user;
  const limiter = loginLimiter();
  const deletionPasswordLimiter = loginLimiter();

  // One line per change, so you can see who did what.
  async function audit(user, action, detail) {
    await mkdir(auditDir, { recursive: true });
    const line = JSON.stringify({ at: new Date().toISOString(), actor: user.username, action, detail });
    await appendFile(resolve(auditDir, 'audit.jsonl'), line + '\n');
  }

  const app = express();
  app.disable('x-powered-by');
  // For use on this PC only, so refuse requests addressed to any other host name.
  app.use((req, res, next) => {
    if (loopbackHost.test(req.get('host') || '')) next();
    else res.sendStatus(403);
  });
  app.use(express.json({ limit: '128kb' })); // activity pictures are sent as text
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1 FROM activity LIMIT 1');
      res.json({ database: 'ok' });
    } catch {
      res.status(503).json({ database: 'unavailable' });
    }
  });

  const loggedIn = requireLogin(pool);
  // The order matters: check sign-in first, then the role.
  const adminOnly = [loggedIn, requireRole('admin')];

  // ---------- Sign-in ----------

  app.post('/api/login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || !username.trim() ||
        typeof password !== 'string' || !password || password.length > 200) {
      throw httpError(400, 'Enter your username and password.');
    }
    const name = username.trim().toLowerCase();
    limiter.check(name);
    const user = await authenticateUser(pool, username, password);
    if (!user) {
      limiter.fail(name);
      throw httpError(401, 'Wrong username or password.');
    }
    limiter.clear(name);
    res.json({ token: createSession(user.user_id), user: withActivityAccess(user) });
  });

  app.post('/api/logout', loggedIn, (req, res) => {
    endSession(req.token);
    res.status(204).end();
  });
``
  // ---------- Reading: every signed-in user ----------

  app.get('/api/me', loggedIn, (req, res) => res.json(withActivityAccess(req.user)));
  app.get('/api/catalog', loggedIn, async (req, res) => res.json(await readCatalog(pool)));
  app.get('/api/activities', loggedIn, async (req, res) => res.json(await listActivities(pool)));

  // ---------- Activity changes ----------

  app.post('/api/activities', loggedIn, requireRole(...allowedWriters), async (req, res) => {
    const { previous, saved } = await submitActivity(pool, withActivityAccess(req.user), req.body);
    try {
      await audit(req.user, 'save activity', { before: previous, after: saved });
    } catch {
      throw httpError(503, 'Activity saved, but the audit log could not be written. Refresh before any retry.');
    }
    res.json(saved);
  });

  app.delete('/api/activities/:key', loggedIn, requireRole('admin', 'department'), async (req, res) => {
    const previous = await deleteActivity(pool, req.user, req.params.key, req.body?.version);
    try {
      await audit(req.user, 'delete activity', { before: previous });
    } catch (error) {
      // The delete has already committed. Do not restore a phantom row in the UI.
      console.error('Could not audit activity deletion', previous._key, error);
      return res.json({ warning: 'Activity deleted, but its audit entry could not be saved.' });
    }
    res.status(204).end();
  });

  // ---------- Admin ----------

  app.post('/api/departments', adminOnly, async (req, res) => {
    const department = await createDepartment(pool, req.body ?? {});
    await audit(req.user, 'add department', department);
    res.status(201).json(await readCatalog(pool));
  });

  app.patch('/api/departments/:id', adminOnly, async (req, res) => {
    const department = await withActivityCatalogLock(pool,
      db => updateDepartment(db, req.params.id, req.body ?? {}));
    await audit(req.user, 'edit department', department);
    res.json(await readCatalog(pool));
  });

  app.delete('/api/departments/:id', adminOnly, async (req, res) => {
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || !password || password.length > 200) {
      throw httpError(400, 'Enter your admin password to delete this department.');
    }

    const { user_id, username } = req.user;
    deletionPasswordLimiter.check(user_id);
    const confirmed = await authenticateUser(pool, username, password);
    if (confirmed?.user_id !== user_id || confirmed.role !== 'admin') {
      deletionPasswordLimiter.fail(user_id);
      throw httpError(403, 'Incorrect admin password.');
    }
    deletionPasswordLimiter.clear(user_id);

    await deleteDepartment(pool, req.params.id);
    await audit(req.user, 'delete department', { id: req.params.id });
    res.json(await readCatalog(pool));
  });

  app.post('/api/categories', adminOnly, async (req, res) => {
    await withActivityCatalogLock(pool, db => saveCategory(db, req.body ?? {}));
    await audit(req.user, 'save category', { key: req.body?.key, label: req.body?.label });
    res.json(await readCatalog(pool));
  });

  app.delete('/api/categories', adminOnly, async (req, res) => {
    const { key } = req.body ?? {};
    if (typeof key !== 'string' || !key) throw httpError(400, 'Choose a category to delete.');
    const category = await withActivityCatalogLock(pool, db => deleteCategory(db, key));
    await audit(req.user, 'delete category', category);
    res.json(await readCatalog(pool));
  });

  app.get('/api/users', adminOnly, async (req, res) => res.json(await listUsers(pool)));

  app.post('/api/users', adminOnly, async (req, res) => {
    const user = await addUser(pool, req.body ?? {});
    await audit(req.user, 'add user', user);
    res.status(201).json(user);
  });

  // Blocking self-deletion also means at least one admin always remains.
  app.delete('/api/users/:id', adminOnly, async (req, res) => {
    if (Number(req.params.id) === req.user.user_id) {
      throw httpError(400, 'You cannot delete your own account.');
    }
    const user = await deleteUser(pool, req.params.id);
    await audit(req.user, 'delete user', user);
    res.json(user);
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

  if (staticDir) app.use(express.static(staticDir));

  // Error handler: keep it after the routes.
  app.use((error, req, res, next) => {
    if (error instanceof AuthError || error instanceof InputError) {
      return res.status(400).json({ error: error.message });
    }
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (error.status) return res.status(error.status).json({ error: error.message });
    // PostgreSQL code 23505: a value that must be unique already exists.
    if (error.code === '23505') return res.status(409).json({ error: 'This value already exists.' });
    console.error(error);
    res.status(500).json({ error: 'Something went wrong.' });
  });

  return app;
}
