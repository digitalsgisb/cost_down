import { randomBytes } from 'node:crypto';
import { httpError } from './errors.js';

const sessions = new Map(); // token -> { userId, expires }
const sessionLength = 12 * 60 * 60 * 1000; // 12 hours

export function createSession(userId) {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { userId, expires: Date.now() + sessionLength });
  return token;
}

export const endSession = token => sessions.delete(token);

// Who are you?
export const requireLogin = pool => async (req, res, next) => {
  const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  const session = sessions.get(token);

  if (!session || session.expires < Date.now()) {
    sessions.delete(token);
    return res.status(401).json({ error: 'Please sign in.' });
  }

  // Read the user again, so deleted users and role changes take effect immediately.
  const { rows } = await pool.query(
    `SELECT u.user_id, u.username, u.role, u.d_id, d.department_name
       FROM "user" u
       LEFT JOIN department d ON d.department_id = u.d_id
      WHERE u.user_id = $1`,
    [session.userId]
  );
  if (!rows[0]) {
    sessions.delete(token);
    return res.status(401).json({ error: 'Please sign in.' });
  }

  req.user = rows[0];
  req.token = token;
  next();
};

// Are you allowed?
export const requireRole = (...allowed) => (req, res, next) => {
  if (!allowed.includes(req.user.role)) {
    return res.status(403).json({ error: 'You do not have permission.' });
  }
  next();
};

// Slows down password guessing: 5 wrong tries lock that username for 15 minutes.
export function loginLimiter(maxFailures = 5, lockTime = 15 * 60 * 1000) {
  const failures = new Map();
  return {
    check(name) {
      const entry = failures.get(name);
      if (entry && Date.now() - entry.since > lockTime) failures.delete(name);
      else if (entry && entry.count >= maxFailures) {
        throw httpError(429, 'Too many failed sign-ins. Wait 15 minutes and try again.');
      }
    },
    fail(name) {
      const entry = failures.get(name) || { count: 0, since: Date.now() };
      failures.set(name, { ...entry, count: entry.count + 1 });
    },
    clear(name) {
      failures.delete(name);
    },
  };
}
