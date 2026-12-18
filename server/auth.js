// Sign-in and user creation.
// Every function that uses the database takes the pool as its first argument.

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const keyLength = 64;
const minimumPasswordLength = 8;
const roles = ['admin', 'leader', 'department'];

// A problem the person can fix. Its message is safe to show them.
export class AuthError extends Error {}

// ---------- Passwords ----------

// Stored as "scrypt$salt$hash". The password itself is never saved.
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, keyLength);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [method, salt, hex] = String(stored).split('$');
  if (method !== 'scrypt' || !salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  if (expected.length !== keyLength) return false;
  return timingSafeEqual(await derive(password, salt, keyLength), expected);
}

// ---------- Sign-in ----------

// Returns the user without the password hash, or null if the sign-in is wrong.
export async function authenticateUser(pool, username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return null;

  // LEFT JOIN because admins and leaders have no department.
  const { rows } = await pool.query(
    `SELECT u.user_id, u.username, u.role, u.password_hash,
            u.d_id, d.department_name
       FROM "user" u
       LEFT JOIN department d ON d.department_id = u.d_id
      WHERE lower(u.username) = lower($1)`,
    [username.trim()]
  );

  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) return null;

  const { password_hash, ...safeUser } = user;
  return safeUser;
}

// ---------- Creating users ----------

async function findDepartmentByName(pool, departmentName) {
  if (typeof departmentName !== 'string' || !departmentName.trim()) {
    throw new AuthError('Choose a department for a department user.');
  }

  const { rows } = await pool.query(
    `SELECT department_id, department_name
       FROM department
      WHERE lower(department_name) = lower($1)`,
    [departmentName.trim()]
  );

  if (rows.length === 0) throw new AuthError('Department not found.');
  if (rows.length > 1) throw new AuthError('More than one department has that name.');
  return rows[0];
}

// This does not check who is calling. Before using it in a server route,
// confirm that the signed-in user is an admin.
export async function addUser(pool, { username, password, role = 'department', departmentName }) {
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  if (!cleanUsername) throw new AuthError('Username is required.');
  if (cleanUsername.length > 50) throw new AuthError('Username is too long.');

  if (typeof password !== 'string' || password.length < minimumPasswordLength) {
    throw new AuthError(`Password must be at least ${minimumPasswordLength} characters.`);
  }

  if (!roles.includes(role)) throw new AuthError('Role is not valid.');

  // Only department users belong to a department.
  const department = role === 'department'
    ? await findDepartmentByName(pool, departmentName)
    : null;

  const passwordHash = await hashPassword(password);

  try {
    const { rows } = await pool.query(
      `INSERT INTO "user" (username, password_hash, role, d_id)
       VALUES ($1, $2, $3, $4)
       RETURNING user_id, username, role, d_id`,
      [cleanUsername, passwordHash, role, department?.department_id ?? null]
    );
    return { ...rows[0], department_name: department?.department_name ?? null };
  } catch (error) {
    if (error.code === '23505' && /username/.test(error.constraint ?? '')) {
      throw new AuthError('That username is already taken.');
    }
    if (error.code === '23503') { // the department was deleted after we found it
      throw new AuthError('Department not found.');
    }
    throw error; // don't hide unexpected errors
  }
}

// ---------- Listing and deleting users ----------

export async function listUsers(pool) {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.username, u.role, u.d_id, d.department_name
       FROM "user" u
       LEFT JOIN department d ON d.department_id = u.d_id
      ORDER BY lower(u.username)`
  );
  return rows;
}

// Like addUser, this does not check who is calling. The route must allow admins only.
export async function deleteUser(pool, userId) {
  const id = Number(userId);
  if (!Number.isInteger(id) || id < 1) throw new AuthError('User ID is not valid.');
  const { rows } = await pool.query(
    'DELETE FROM "user" WHERE user_id = $1 RETURNING user_id, username, role',
    [id]
  );
  if (!rows[0]) throw new AuthError('User not found.');
  return rows[0];
}
