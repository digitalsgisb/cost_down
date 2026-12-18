import { defaultCatalog } from './catalog.js';

export const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const monthFields=months.map(m=>'actual'+m);
export const plannedFields = months.map(month => 'planned' + month);
export const savingsFields = months.flatMap((_, i) => [plannedFields[i], monthFields[i]]);
export const hasAmount = value => value !== '' && value != null;

export function savingMonthActive(row, index) {
 const { start, target, savingYear } = row;
 if (typeof start !== 'string' || typeof target !== 'string' || !start || !target || !savingYear || start > target) return false;
 const month = `${savingYear}-${String(index+1).padStart(2,'0')}`;
 return start.slice(0,7) <= month && month <= target.slice(0,7);
}

export function clearOutsideMonths(row) {
 const result = { ...row };
 months.forEach((_, i) => {
  if (!savingMonthActive(row, i)) {
   result[plannedFields[i]] = '';
   result[monthFields[i]] = '';
  }
 });
 return result;
}

export function plannedSavingForMonth(row, index) {
 return savingMonthActive(row, index) ? Number(row[plannedFields[index]] || 0) : 0;
}

export function monthlySavings(row) {
 // Legacy annual-only records keep their totals until allocated to a reporting year.
 const monthly = hasAmount(row.savingYear);
 const values = monthly ? clearOutsideMonths(row) : row;
 const total = keys => keys.reduce((sum, key) => sum + Math.round(Number(values[key] || 0) * 100), 0) / 100;
 const plan = monthly ? total(plannedFields) : Number(row.plan || 0);
 const actual = monthly ? total(monthFields) : Number(row.reported || 0);
 return {...values,plan,reported:actual,verified:actual,hod:'Approved',finance:'Verified',gap:actual-plan,achievement:plan?actual/plan*100:0};
}
export const fields = ['id','department','item','category','pic','status','start','target','plan','reported','verified','gap','achievement','hod','finance','updated','next','evidence','image','area','savingYear',...savingsFields];
export const initialStatus = 'Not Yet Started';
export const statuses = ['Completed', 'In Progress', initialStatus];
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit' }).format(new Date());
export const overdue = (r, day=today()) => !!r.target && r.target < day && r.status !== 'Completed';
export const fingerprint = r => JSON.stringify(fields.filter(k=>!['gap','achievement','verified','hod','finance'].includes(k)).map(k=>r[k]??''));
export function validate(r,catalog=defaultCatalog) {
 const errors=[];
 if(!r.start||!r.target) errors.push('Enter a start date and target date.');
 if(!Number.isInteger(Number(r.savingYear))||Number(r.savingYear)<2000||Number(r.savingYear)>2100){
  errors.push('Reporting year must be between 2000 and 2100.');
 }else if(r.start && r.target && r.start<=r.target && !months.some((_,i)=>savingMonthActive(r,i))){
  errors.push('The activity dates must include the reporting year.');
 }
 for(const key of savingsFields){
  const value=r[key];
  if(!hasAmount(value)) continue;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||Math.round(value*100)/100!==value){
   errors.push('Enter a non-negative savings amount with up to two decimal places.');
   break;
  }
 }
 for(const k of ['id','item','pic']) if(typeof r[k]!=='string'||!r[k].trim()) errors.push(`${k} is required.`);
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(r.id||'')) errors.push('ID must use letters, numbers, underscores or hyphens (max 64).');
 if(!catalog.departments.some(d=>d.name===r.department)) errors.push('Select a valid department.');
 if(!statuses.includes(r.status)) errors.push('Invalid status.');
 for(const k of ['plan','reported','verified']) if(typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0) errors.push(`${k} must be a non-negative number.`);
 for(const k of ['start','target']) if(r[k]&&(!/^\d{4}-\d{2}-\d{2}$/.test(r[k])||Number.isNaN(Date.parse(r[k]))||new Date(r[k]).toISOString().slice(0,10)!==r[k])) errors.push(`Invalid ${k} date.`);
 if(r.start&&r.target&&r.start>r.target) errors.push('Target date must follow the start date.');
 if(r.evidence) { try { if(new URL(r.evidence).protocol!=='https:') throw Error(); } catch { errors.push('Evidence must be an HTTPS URL.'); } }
 if(r.image&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(r.image)) errors.push('Invalid activity image. Attach a JPEG, PNG or WebP file.');
 for(const k of fields) if(typeof r[k]==='string'&&r[k].length>(k==='image'?45000:4000)) errors.push(`${k} is too long.`);
 return errors;
}

export function assignedActivityPic(catalog, department, previous) {
 const assigned = catalog.departments.find(entry => entry.name === department)?.pic;
 if (!assigned) return '';
 return previous?.department === department && previous?.pic ? previous.pic : assigned;
}

export const roleLabels = { admin: 'Admin', leader: 'Leader', department: 'Department' };

const canManageAllActivities = user =>
 user.role === 'admin' || (user.role === 'leader' && user.can_manage_activities === true);
export const canCreate = user => canManageAllActivities(user) ||
 (user.role === 'department' && !!user.department_name);
export const canEditRow = (user, row) =>
 canManageAllActivities(user) || (canCreate(user) && row.department === user.department_name);

// Accounts with company-wide activity access can manage every department.
// Department accounts can only change activities in their own department.
export function authorize(user, next, previous) {
 const deny=()=>{throw Object.assign(Error('Your account cannot make this change.'),{status:403});};
 if(previous&&next.id!==previous.id) deny();
 if(!canEditRow(user,next)||(previous&&!canEditRow(user,previous))) deny();
}


export const departmentCodes={'Prod RF':'RF','Prod Conv':'CV','Quality Mgmt':'QM','RnD':'RD','Mat Mgmt':'MM','Maintenance':'MT','DTU':'DT','OIS':'OS'};
export function nextActivityId(rows,department,day=today(),catalog=defaultCatalog){
 const code=catalog.departments.find(d=>d.name===department)?.code;
 if(!code)throw Object.assign(Error('Select a valid department.'),{status:400});
 const prefix=day.slice(2,4)+day.slice(5,7)+code;
 const suffixes=rows.map(r=>String(r.id||'')).filter(id=>id.startsWith(prefix)&&/^\d+$/.test(id.slice(prefix.length))).map(id=>Number(id.slice(prefix.length)));
 const next=Math.max(0,...suffixes)+1;
 return prefix+String(next).padStart(2,'0');
}
