// Rules for saving an activity.
import {
  assignedActivityPic, authorize, fingerprint, monthFields, monthlySavings, nextActivityId, today, validate,
} from '../front/src/domain.js';
import { listActivities, readActivityForUpdate, saveActivity } from './activity_store.js';
import { readCatalog } from './catalog.js';
import { withActivityCatalogLock } from './db_func.js';
import { httpError } from './errors.js';

export { listActivities };

export async function deleteActivity(pool, user, key, version) {
  if (!/^[1-9]\d*$/.test(key) || Number(key) > 2147483647) {
    throw httpError(400, 'Invalid activity ID.');
  }
  return withActivityCatalogLock(pool, async db => {
    const current = await readActivityForUpdate(db, key);
    if (!current) throw httpError(404, 'Activity no longer exists. Refresh the page.');
    const ownsActivity = user.role === 'department' && user.d_id === current.departmentId;
    if (user.role !== 'admin' && !ownsActivity) {
      throw httpError(403, 'You can only delete activities in your own department.');
    }
    if (version !== fingerprint(current.record)) {
      throw httpError(409, 'Activity changed. Refresh the page and review it before deleting.');
    }
    // The activity_monthly foreign key cascades this delete within the transaction.
    await db.query('DELETE FROM activity WHERE activity_id = $1', [key]);
    return current.record;
  });
}

// Rejects saves based on a copy of the record that is out of date.
function checkVersion(previous, version) {
  if (Boolean(previous) !== Boolean(version)) {
    throw httpError(409, 'Activity exists or was removed. Refresh before saving.');
  }
  if (previous && fingerprint(previous) !== version) {
    throw httpError(409, 'Activity has changed. Refresh before saving.');
  }
}

function checkSavingYear(activity, previous) {
  if (previous?.savingYear && Number(activity.savingYear) !== Number(previous.savingYear)) {
    throw httpError(400, 'Reporting year cannot be changed. Create a new activity for another year.');
  }
  const converting = previous && !previous.savingYear && previous.reported > 0 && activity.savingYear;
  if (converting && !monthFields.some(key => Number(activity[key]) > 0)) {
    throw httpError(400, 'Allocate the previous PIC total to the correct months before saving.');
  }
}

function checkFields(activity, previous, catalog) {
  const errors = validate(activity, catalog);
  const known = catalog.categories.some(category => category.name === activity.category);
  // An activity may keep a category it already has, even if it is no longer listed.
  if (!known && (!previous || activity.category !== previous.category)) {
    errors.push('Select a valid category.');
  }
  if (errors.length) throw httpError(400, errors.join(' '));
}

// `user` must come from the server's session. Returns the record before and after the save.
export async function submitActivity(pool, user, { activity: input, version } = {}) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Activity is required.');

  return withActivityCatalogLock(pool, async db => {
    const all = await listActivities(db);
    const previous = all.find(row => row.id === input.id);
    checkVersion(previous, version);

    const catalog = await readCatalog(db);
    let activity = input;
    if (!previous) {
      const fresh = { ...input };
      // Department users always create in their own department.
      if (user.role === 'department') fresh.department = user.department_name;
      activity = { ...fresh, id: nextActivityId(all, fresh.department, today(), catalog) };
    }
    const assignedPic = assignedActivityPic(catalog, activity.department, previous);
    if (assignedPic) activity = { ...activity, pic: assignedPic };
    if ('planFrequency' in activity) throw httpError(409, 'Refresh the dashboard to enter monthly planned savings.');
    activity = monthlySavings(activity);
    checkSavingYear(activity, previous);
    authorize(user, activity, previous);

    const next = { ...activity, updated: today() };
    checkFields(next, previous, catalog);
    return { previous, saved: await saveActivity(db, next, previous) };
  });
}
