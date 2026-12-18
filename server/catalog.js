// Department and category lists for the dashboard.
import { httpError } from './errors.js';

export async function readCatalog(db) {
  const departments = await db.query(
    `SELECT department_id AS id, department_name AS name, department_name AS label,
            department_code AS code, NULLIF(BTRIM(department_pic), '') AS pic
       FROM department
      ORDER BY department_id`
  );
  const categories = await db.query('SELECT name, label FROM category ORDER BY label');
  return { departments: departments.rows, categories: categories.rows };
}

// Adds a category, or changes the display name of the one identified by `key`.
export async function saveCategory(db, { key, label } = {}) {
  const text = typeof label === 'string' ? label.trim() : '';
  if (!text || text.length > 100) {
    throw httpError(400, 'Enter a category name of up to 100 characters.');
  }

  const { categories } = await readCatalog(db);
  const current = key ? categories.find(item => item.name === key) : null;
  if (key && !current) throw httpError(404, 'This category no longer exists.');

  const wanted = text.toLowerCase();
  const taken = categories.some(item =>
    item !== current && [item.name.toLowerCase(), item.label.toLowerCase()].includes(wanted));
  if (taken) throw httpError(409, 'This category name already exists.');

  if (current) await db.query('UPDATE category SET label = $1 WHERE name = $2', [text, current.name]);
  else await db.query('INSERT INTO category (name, label) VALUES ($1, $1)', [text]);
}

// Called under the activity/catalog lock so a category cannot become used during deletion.
export async function deleteCategory(db, key) {
  const { rows } = await db.query(
    `SELECT name, label, EXISTS (
       SELECT 1 FROM activity WHERE category = category_entry.name
     ) AS in_use
     FROM category AS category_entry WHERE name = $1`,
    [key]
  );
  const category = rows[0];
  if (!category) throw httpError(404, 'This category no longer exists.');
  if (category.in_use) throw httpError(409, 'This category is used by an activity and cannot be deleted.');
  await db.query('DELETE FROM category WHERE name = $1', [key]);
  return { name: category.name, label: category.label };
}
