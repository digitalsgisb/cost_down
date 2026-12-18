// Translates between dashboard activity records and the activity tables.
import { initialStatus, statuses, monthFields, plannedFields, monthlySavings } from '../front/src/domain.js';

const blankToNull = value => (value === '' || value == null ? null : value);
const nullToBlank = value => value ?? '';

// Dates are read as text so that time zones cannot shift them by a day.
const select = `
  SELECT a.activity_id, a.d_id, a.activity_code, a.activity_name, a.category, a.person_in_charge,
    a.status, a.target, a.actual, a.next_action, a.evidence_link, a.image, a.area,
    a.saving_year, d.department_name,
    to_char(a.start_date, 'YYYY-MM-DD') AS start_text,
    to_char(a.end_date, 'YYYY-MM-DD') AS end_text,
    to_char(a.updated_on, 'YYYY-MM-DD') AS updated_text,
    (SELECT json_object_agg(m.month, json_build_object('planned', m.planned, 'actual', m.actual)) FROM activity_monthly m
     WHERE m.activity_id = a.activity_id) AS months
  FROM activity a
  JOIN department d ON d.department_id = a.d_id`;

function toRecord(row) {
  const record = {
    // Rows created before the dashboard have no code, so they get a stable ID from their key.
    id: row.activity_code || `ACT-${row.activity_id}`,
    department: row.department_name,
    item: nullToBlank(row.activity_name),
    category: nullToBlank(row.category),
    pic: nullToBlank(row.person_in_charge),
    // Older local copies may still contain the original status labels.
    status: statuses.includes(row.status) ? row.status :
      (['At Risk', 'On Hold'].includes(row.status) ? 'In Progress' : initialStatus),
    start: nullToBlank(row.start_text),
    target: nullToBlank(row.end_text),
    plan: row.target || 0,
    reported: row.actual || 0,
    updated: nullToBlank(row.updated_text),
    next: nullToBlank(row.next_action),
    evidence: nullToBlank(row.evidence_link),
    image: nullToBlank(row.image),
    area: nullToBlank(row.area),
    savingYear: nullToBlank(row.saving_year),
    ...Object.fromEntries(monthFields.flatMap((key, index) => {
      const month = row.months?.[index + 1];
      return [[plannedFields[index], nullToBlank(month?.planned)], [key, nullToBlank(month?.actual)]];
    })),
    _key: row.activity_id,
  };
  return monthlySavings(record);
}

export async function listActivities(db) {
  const { rows } = await db.query(`${select} ORDER BY a.activity_id`);
  return rows.map(toRecord);
}

// An activity code can be reused after deletion. Lock the exact database row.
export async function readActivityForUpdate(db, key) {
  const { rows } = await db.query(
    `${select} WHERE a.activity_id = $1 FOR UPDATE OF a`, [key],
  );
  if (!rows.length) return null;
  return { record: toRecord(rows[0]), departmentId: rows[0].d_id };
}

// Inserts a new activity, or updates `previous`. Call inside a transaction.
export async function saveActivity(db, activity, previous) {
  const record = monthlySavings(activity);
  const department = await db.query(
    'SELECT department_id FROM department WHERE department_name = $1',
    [record.department],
  );
  const columns = {
    d_id: department.rows[0].department_id,
    activity_name: record.item,
    category: record.category,
    person_in_charge: record.pic,
    status: record.status,
    start_date: blankToNull(record.start),
    end_date: blankToNull(record.target),
    target: record.plan,
    actual: record.reported,
    updated_on: blankToNull(record.updated),
    next_action: blankToNull(record.next),
    evidence_link: blankToNull(record.evidence),
    image: blankToNull(record.image),
    area: blankToNull(record.area),
    saving_year: record.savingYear,
  };
  if (!previous) columns.activity_code = record.id;

  // Column names come only from the list above; every value is sent as a parameter.
  const names = Object.keys(columns);
  const values = Object.values(columns);
  let key = previous?._key;
  if (previous) {
    const assignments = names.map((name, i) => `${name} = $${i + 1}`).join(', ');
    await db.query(`UPDATE activity SET ${assignments} WHERE activity_id = $${names.length + 1}`, [...values, key]);
  } else {
    const placeholders = names.map((_, i) => `$${i + 1}`).join(', ');
    const inserted = await db.query(
      `INSERT INTO activity (${names.join(', ')}) VALUES (${placeholders}) RETURNING activity_id`,
      values,
    );
    key = inserted.rows[0].activity_id;
  }

  await db.query('DELETE FROM activity_monthly WHERE activity_id = $1', [key]);
  for (const [index, field] of monthFields.entries()) {
    const planned = blankToNull(record[plannedFields[index]]);
    const actual = blankToNull(record[field]);
    if (planned === null && actual === null) continue;
    await db.query(
      'INSERT INTO activity_monthly (activity_id, month, planned, actual) VALUES ($1, $2, $3, $4)',
      [key, index + 1, planned, actual],
    );
  }

  // Return the same normalized values as a reload, including zero versus blank.
  const saved = await db.query(`${select} WHERE a.activity_id = $1`, [key]);
  return toRecord(saved.rows[0]);
}
