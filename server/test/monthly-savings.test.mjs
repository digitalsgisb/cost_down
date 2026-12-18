import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { fingerprint, monthlySavings, months, plannedSavingForMonth, savingMonthActive } from '../../front/src/domain.js';
import { listActivities, submitActivity } from '../activities.js';

const source = name => readFile(new URL('../../db/' + name, import.meta.url), 'utf8');
const example = {
  start: '2026-03-31', target: '2026-08-01', savingYear: 2026,
  item: 'Example', pic: 'Owner', status: 'In Progress', category: 'Energy', department: 'RnD',
  plannedFeb: 999, actualFeb: 111, plannedMar: 375, actualMar: 240,
  plannedApr: 21.25, actualApr: 0, actualMay: 0.11, plannedJun: 0,
  plannedAug: 0.25, plannedSep: 999, actualSep: 999, plan: 9999, reported: 9999,
};

test('months are inclusive, clipped to the reporting year and require both dates', () => {
  const active = row => months.filter((_, i) => savingMonthActive(row, i));
  assert.deepEqual(active(example), ['Mar','Apr','May','Jun','Jul','Aug']);
  assert.deepEqual(active({ ...example, target: '' }), []);
  assert.deepEqual(active({ ...example, start: '2026-08-01' }), ['Aug']);
  assert.deepEqual(active({ ...example, start: '2025-11-10', target: '2026-02-05' }), ['Jan','Feb']);
  assert.deepEqual(active({ ...example, start: '2026-11-01', target: '2027-01-10' }), ['Nov','Dec']);
  assert.equal(plannedSavingForMonth(example, 1), 0);
  assert.equal(plannedSavingForMonth(example, 2), 375);
  assert.equal(monthlySavings(example).plan, 396.5);
});

test('saves manual pairs on create and clears both sides when the date range shrinks', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await source('create_database.sql'));
  const user = { role: 'department', department_name: 'RnD' };
  const create = activity => submitActivity(db, user, { activity });
  for (const invalid of [{target:''}, {start:'2026-09-01'}, {savingYear:''}, {plannedMar:-1}, {actualMar:1.001}]) {
    await assert.rejects(create({...example, ...invalid}), {status:400});
  }
  const { saved } = await create(example);
  assert.deepEqual([saved.plan, saved.reported, saved.actualApr, saved.plannedJun], [396.5, 240.11, 0, 0]);
  assert.deepEqual([saved.plannedFeb,saved.actualFeb,saved.plannedSep,saved.actualSep], ['', '', '', '']);
  assert.deepEqual(await listActivities(db), [saved]);
  const edit = activity => submitActivity(db, user, { activity, version:fingerprint(saved) });
  const { saved: edited } = await edit({...saved,start:'2026-04-01',target:'2026-06-30',plannedApr:10.4});
  assert.deepEqual([edited.plan,edited.reported,edited.actualMar,edited.plannedAug],[10.4,0.11,'','']);
  const stored = await db.query('SELECT month,planned,actual FROM activity_monthly ORDER BY month');
  assert.deepEqual(stored.rows, [
    {month:4,planned:10.4,actual:0}, {month:5,planned:null,actual:0.11}, {month:6,planned:0,actual:null},
  ]);
  await assert.rejects(edit(saved), {status:409});
  const { saved: expanded } = await submitActivity(db, user, {activity:{...edited,start:example.start,target:example.target},version:fingerprint(edited)});
  assert.deepEqual([expanded.plannedMar,expanded.actualMar,expanded.plannedAug],['','','']);
});

test('upgrades the old monthly and one-time plans once, preserving actuals and subsequent edits', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await source('create_database.sql'));
  await db.exec(`
    ALTER TABLE activity_monthly DROP COLUMN planned;
    ALTER TABLE activity_monthly ALTER COLUMN actual SET NOT NULL;
    ALTER TABLE activity ALTER COLUMN plan_frequency SET NOT NULL;
    INSERT INTO activity(d_id, start_date, end_date, saving_year, plan_frequency, plan_monthly, plan_annual, target, actual)
      VALUES (1,'2026-10-07','2026-12-01',2026,'Monthly',20,0,60,18),
             (1,'2026-09-09','2026-11-02',2026,'Yearly',0,150,150,0);
    INSERT INTO activity_monthly VALUES(1,10,18);
  `);
  const sql = await source('003_monthly_plans.sql');
  await db.exec(sql);
  const result = await db.query('SELECT activity_id, month, planned, actual FROM activity_monthly ORDER BY activity_id,month');
  assert.deepEqual(result.rows, [
    {activity_id:1,month:10,planned:20,actual:18}, {activity_id:1,month:11,planned:20,actual:null},
    {activity_id:1,month:12,planned:20,actual:null}, {activity_id:2,month:9,planned:150,actual:null},
  ]);
  await db.exec('UPDATE activity_monthly SET planned = 123 WHERE month=12');
  await db.exec(sql);
  assert.equal((await listActivities(db))[0].plannedDec,123);
});
