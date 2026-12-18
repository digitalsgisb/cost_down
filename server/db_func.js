import { readFileSync } from 'node:fs';
import pg from 'pg';
import { verifyPassword } from './auth.js';

export function createPool() {
  const file = process.env.PGPASSWORD_FILE;
  const pool = new pg.Pool({
    connectionTimeoutMillis: 4000,
    ...(file ? { password: readFileSync(file, 'utf8').trim() } : {}),
  });
  pool.on('error', error => console.error('Idle PostgreSQL connection lost:', error.message));
  return pool;
}

export async function transaction(pool, work) {
  if (typeof pool.transaction === 'function') return pool.transaction(work);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Serialize activity saves with catalog changes that can affect activity validation or IDs.
export function withActivityCatalogLock(pool, work) {
  return transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock($1)', [731001]);
    return work(db);
  });
}

// Fails at startup with a clear error if the dashboard tables and columns are missing.
export async function checkSchema(pool) {
  await pool.query('SELECT role FROM "user" LIMIT 0');
  await pool.query('SELECT department_code FROM department LIMIT 0');
  await pool.query('SELECT activity_code, saving_year, updated_on FROM activity LIMIT 0');
  await pool.query('SELECT planned, actual FROM activity_monthly LIMIT 0');
  await pool.query('SELECT 1 FROM category LIMIT 0');
}

// ---------- Validation ----------

export class InputError extends Error {}

function requireText(value, label, maxLength = 100) {
  if (typeof value !== 'string') throw new InputError(`${label} is required.`);
  const text = value.trim();
  if (!text) throw new InputError(`${label} is required.`);
  if (text.length > maxLength) throw new InputError(`${label} is too long.`);
  return text;
}

function requireId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new InputError(`${label} is not valid.`);
  return id;
}

function requireCode(value) {
  const code = requireText(value, 'Department code', 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new InputError('Department code must be 2 letters.');
  return code;
}

function cleanDepartmentPic(pic) {
  if (pic == null || (typeof pic === 'string' && !pic.trim())) return null;
  return requireText(pic, 'Department PIC');
}

// ---------- Fetching ----------

export async function getDepartments(pool) {
  const { rows } = await pool.query(
    `SELECT department_id, department_name, department_code, department_pic
       FROM department
      ORDER BY department_name`
  );
  return rows; // many results: an array, possibly empty
}

export async function getDepartmentById(pool, departmentId) {
  const id = requireId(departmentId, 'Department ID');
  const { rows } = await pool.query(
    `SELECT department_id, department_name, department_code, department_pic
       FROM department
      WHERE department_id = $1`,
    [id]
  );
  return rows[0] ?? null; // one result: the row, or null
}

export async function getTotalByDepartment(pool) {
  // LEFT JOIN keeps departments with no activities. COALESCE turns their totals into 0.
  const { rows } = await pool.query(
    `SELECT d.department_id,
            d.department_name,
            COALESCE(SUM(a.target), 0) AS total_target,
            COALESCE(SUM(a.actual), 0) AS total_actual
       FROM department d
       LEFT JOIN activity a ON a.d_id = d.department_id
      GROUP BY d.department_id, d.department_name
      ORDER BY d.department_name`
  );
  return rows;
}

// ---------- Sign-in ----------

export async function checkUserCred(pool, username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return null;

  // Find the user by name only. SQL can't compare the password with the salted hash.
  const { rows } = await pool.query(
    `SELECT user_id, username, role, d_id, password_hash
       FROM "user"
      WHERE lower(username) = lower($1)`,
    [username.trim()]
  );

  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) return null;

  const { password_hash, ...safeUser } = user; // never send the hash out
  return safeUser;
}

// ---------- Creating and deleting ----------

export async function createDepartment(pool, { name, code, pic }) {
  const cleanName = requireText(name, 'Department name');
  const cleanCode = requireCode(code);
  const cleanPic = cleanDepartmentPic(pic);

  return writeDepartment(pool,
    `INSERT INTO department (department_name, department_code, department_pic)
     VALUES ($1, $2, $3)
     RETURNING department_id, department_name, department_code, department_pic`,
    [cleanName, cleanCode, cleanPic]
  );
}

export async function updateDepartment(db, departmentId, { name, code, pic }) {
  const id = requireId(departmentId, 'Department ID');
  const cleanName = requireText(name, 'Department name');
  const cleanCode = requireCode(code);
  const department = await writeDepartment(db,
    `UPDATE department SET department_name = $1, department_code = $2,
       department_pic = CASE WHEN $4::boolean THEN $5::varchar ELSE department_pic END
     WHERE department_id = $3
     RETURNING department_id, department_name, department_code, department_pic`,
    [cleanName, cleanCode, id, pic !== undefined, cleanDepartmentPic(pic)]
  );
  if (!department) throw new InputError('Department not found.');
  return department;
}

async function writeDepartment(db, sql, values) {
  try {
    const { rows } = await db.query(sql, values);
    return rows[0];
  } catch (error) {
    if (error.code === '23505') { // unique violation
      if (error.constraint === 'department_code_unique') {
        throw new InputError('That department code is already used.');
      }
      if (error.constraint === 'department_name_unique') {
        throw new InputError('That department name already exists.');
      }
    }
    throw error; // don't hide unexpected errors
  }
}

export async function deleteDepartment(pool, departmentId) {
  const id = requireId(departmentId, 'Department ID');
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM department WHERE department_id = $1',
      [id]
    );
    if (rowCount === 0) throw new InputError('Department not found.');
  } catch (error) {
    if (error.code === '23503') { // another table still refers to it
      throw new InputError('This department is still in use, so it cannot be deleted.');
    }
    throw error;
  }
}