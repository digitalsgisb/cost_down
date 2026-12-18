import '@fontsource-variable/inter';
import sidebarLogo from './assets/sidebar-logo.png';
import {CatalogContext,useCatalog} from './CatalogContext';
import {defaultCatalog,catalogLabel} from './catalog';
import {AdminCatalog} from './AdminCatalog';
import {DepartmentSummary} from './DepartmentSummary';
import {DepartmentSavingsChart} from './DepartmentSavingsChart';
import {MonthlyPair,SavingsPair,SavingsInputs} from './MonthlySavings';
import {ActivityView} from './ActivityView';
import {ActivityImage,ImageAttachment} from './ActivityImage';
import {AdminDeleteDialog,DeleteButton} from './AdminDelete';
import {AdminUsers} from './AdminUsers';
import {useOptimisticWrite} from './useOptimisticWrite';
import React,{useState,useEffect} from 'react';import{createRoot}from'react-dom/client';
import{LayoutDashboard,Building2,ClipboardList,ShieldCheck,TrendingUp,Plus,Search,Cloud,AlertTriangle,CheckCircle2,Clock3,X,Save,LogIn,LogOut,Menu,ArrowUpRight}from'lucide-react';
import{signOut,hasSession,setSessionExpiredHandler,readActivities,readIdentity,saveActivity,removeActivity,readCatalog}from './api';import {SignIn} from './SignIn';import './style.css';import './dashboard.css';import {initialStatus,statuses,validate,overdue,today,canCreate,canEditRow,roleLabels,nextActivityId,months,savingsFields,monthlySavings,clearOutsideMonths,assignedActivityPic} from './domain.js';
import {money} from './chartUtils';
const pct=n=>`${(n||0).toFixed(1)}%`;const sum=(rows,key)=>rows.reduce((t,r)=>t+(Number(r[key])||0),0);
const statusColors = {'Completed':'green', 'In Progress':'blue', [initialStatus]:'gray'};
const empty={id:'',department:'Prod RF',item:'',category:'Material',pic:'',status:initialStatus,start:'',target:'',plan:0,reported:0,verified:0,hod:'Pending',finance:'Pending',updated:today(),next:'',image:'',area:'',savingYear:Number(today().slice(0,4)),...Object.fromEntries(savingsFields.map(k=>[k,'']))};
function tag(t){return <span className={`tag ${statusColors[t]||'gray'}`}>{t}</span>}
function gapColorClass(gap) {
 const cents = Math.round(gap * 100);
 return cents > 0 ? 'positive' : cents < 0 ? 'negative' : '';
}
function Stat({label,value,detail,icon:Icon,valueClass,meter,tone,onClick,selected}) {
 const Card=onClick?'button':'div';
 const controls=onClick?{type:'button',onClick,'aria-pressed':selected,'aria-controls':'activity-register'}:{};
 return (
  <Card className="stat" {...controls}>
   <span className="stat-top">
    <span>{label}</span>
    <i className="stat-icon" data-tone={tone} aria-hidden="true">
     {selected?<CheckCircle2 size={18}/>:<Icon size={16}/>}
    </i>
   </span>
   <strong className={valueClass}>{value}</strong>
   {meter!=null&&<div className="progress-track" aria-hidden="true"><span style={{width:Math.max(0,Math.min(100,meter))+'%'}}/></div>}
   {detail&&<small>{detail}</small>}
  </Card>
 );
}
function App({onSignOut}){const[confirmedCatalog,setCatalog]=useState(defaultCatalog);
 const {pending,write,notice,dismiss}=useOptimisticWrite();
 const catalog=pending?.catalog??confirmedCatalog;
 const departments=catalog.departments.map(d=>d.name);const label=(kind,name)=>catalogLabel(catalog,kind,name);const[identity,setIdentity]=useState(null);const[attention,setAttention]=useState('All');const[confirmedRows,setRows]=useState([]);const[page,setPage]=useState('Overview');const[departmentFilter,setDept]=useState('All Departments');const[search,setSearch]=useState('');const[filter,setFilter]=useState('All Statuses');const[editing,setEditing]=useState(null);const[message,setMessage]=useState('');const[loading,setLoading]=useState(false);const[mobile,setMobile]=useState(false);
 const [deleting,setDeleting]=useState(null);
 const [editorError,setEditorError]=useState('');
 const busy=!!pending;
 const records=pending?.records??confirmedRows;
 // A department may be temporarily renamed or removed while browsing.
 const dept=departments.includes(departmentFilter)?departmentFilter:'All Departments';
 const user=identity||{role:null};const role=user.role;
 const departmentPerformance = page === 'Departments';
 const reportingDate=today();
 const reportingYear=Number(reportingDate.slice(0,4));
 const rows=records.filter(r=>Number(r.savingYear||String(r.start||today()).slice(0,4))===reportingYear);
 const load=async()=>{setLoading(true);try{const [data,me,lists]=await Promise.all([readActivities(),readIdentity(),readCatalog()]);setCatalog(lists);setIdentity(me);setRows(data);setMessage(`Connected to PostgreSQL: ${data.length} activities loaded.`)}catch(e){setMessage(e.message)}finally{setLoading(false)}};
 useEffect(()=>{load();},[]);
 const disconnect=()=>{void signOut();onSignOut();};
 const projectCatalog = lists => {
  const names = new Map(lists.departments.map(d=>[d.id,d.name]));
  const renamed = new Map(confirmedCatalog.departments
   .filter(d=>names.has(d.id)&&names.get(d.id)!==d.name)
   .map(d=>[d.name,names.get(d.id)]));
  const records=renamed.size ? confirmedRows.map(row=>renamed.has(row.department)
   ? {...row,department:renamed.get(row.department)} : row) : confirmedRows;
  return {catalog:lists,records};
 };
 const changeCatalog = ({preview,commit,rollback,...action}) => {
  write({...action,preview:{...projectCatalog(preview),admin:true},commit:lists=>{
   setRows(projectCatalog(lists).records);
   setCatalog(lists);
   setDept('All Departments');
   commit?.(lists);
  },rollback:failure=>{
   setDept(active=>confirmedCatalog.departments.some(d=>d.name===active)?active:'All Departments');
   rollback?.(failure);
  }});
 };
 const closeEditor=()=>{setEditing(null);setEditorError('');};
 const activityActions={
  busy,
  canEdit:row=>canEditRow(user,row),
  canDelete:row=>role==='admin'||(role==='department'&&canEditRow(user,row)),
  onEdit:row=>setEditing({...row,_original:row}),
  onDelete:setDeleting,
 };
 const confirmDeletion=()=>{
  if(busy||!deleting||!activityActions.canDelete(deleting))return;
  const remaining=confirmedRows.filter(row=>row._key!==deleting._key);
  setDeleting(null);
  setMessage('');
  write({
   preview:{records:remaining},
   saving:'Deleting activity…',success:'Activity deleted.',
   request:()=>removeActivity(deleting),
   commit:()=>setRows(remaining),
  });
 };
 const onSave=draft=>{
  if(busy)return;
  const {_original:previous,...fields}=draft;
  let activity;
  try {
   const id=previous?.id??nextActivityId(records,fields.department,today(),catalog);
   activity=monthlySavings({...fields,id});
   const errors=validate(activity,catalog);
   if(errors.length)throw Error(errors.join(' '));
  }catch(error){setEditorError(error.message);return;}
  const withActivity=row=>previous
   ? confirmedRows.map(r=>r.id===previous.id?row:r)
   : [...confirmedRows,row];
  closeEditor();
  setMessage('');
  write({
   preview:{records:withActivity(activity)},
   saving:'Saving activity…',success:'Activity saved.',
   request:()=>saveActivity(activity,previous),
   commit:saved=>setRows(withActivity(saved)),
   rollback:error=>{
    setEditing(draft);
    setEditorError('Save failed. '+error.message);
   }
  });
 };
 const verified=rows.map(monthlySavings);const totalPlan=sum(rows,'plan'),totalVerified=sum(verified,'verified'),achievement=totalPlan?totalVerified/totalPlan*100:0;
 const deptStats=catalog.departments.map(({id,name:d,pic})=>{const r=rows.filter(x=>x.department===d),v=verified.filter(x=>x.department===d);const plan=sum(r,'plan'),actual=sum(v,'verified');return{id,department:d,label:label('departments',d),pic,plan,actual,gap:actual-plan,achievement:plan?actual/plan*100:0,count:r.length}});
 // Count every available status before applying the selected card to the register.
 const matching=rows.filter(r=>
  (dept==='All Departments'||r.department===dept) &&
  (attention==='All'||overdue(r)) &&
  [r.id,r.item,r.pic,r.department,r.category,r.area,label('departments',r.department),label('categories',r.category)]
   .join(' ').toLowerCase().includes(search.toLowerCase())
 );
 const filtered=filter==='All Statuses'?matching:matching.filter(r=>r.status===filter);

 // Keep the card selection independent of the register's search and filters.
 const [performanceId,setPerformanceId]=useState(null);
 const [monthlyHistory,setMonthlyHistory]=useState(false);
 const homeDepartment=catalog.departments.find(d=>d.id===user.d_id || d.name===user.department_name);
 // null opens the account default. The all-departments view is an explicit selection.
 const selectedDepartment=performanceId==='all'?null:catalog.departments.find(d=>d.id===performanceId)??homeDepartment;
 const departmentRows=selectedDepartment?rows.filter(r=>r.department===selectedDepartment.name):rows;
 const navigate=(p,departmentId=null)=>{
  if(p==='Departments')setPerformanceId(departmentId);
  setPage(p);
  setMobile(false);
 };
 const startActivity = () => {
  const department=departmentPerformance?selectedDepartment?.name:null;
  setEditing({...empty, savingYear:reportingYear, department:user.department_name || department || departments[0] || '',
   category:catalog.categories.some(c=>c.name===empty.category)?empty.category:catalog.categories[0]?.name||''});
 };
 if(!identity)return <main className="signin-page"><div className="signin-card">{loading||!message?<p role="status">Loading your account…</p>:<><p role="alert" className="signin-error">{message}</p><button className="primary" onClick={load}>Try again</button><button className="outline" onClick={disconnect}>Back to sign in</button></>}</div></main>;
 return <CatalogContext.Provider value={catalog}><div className="app"><aside className={`sidebar ${mobile?'shown':''}`}><div className="brand"><img className="brand-mark" src={sidebarLogo} alt="" width="43" height="43" /><div><b>COST DOWN</b><small>COMMAND CENTER</small></div></div><div className="section-label">WORKSPACE</div>{[['Overview',LayoutDashboard],['Departments',Building2],['Activities',ClipboardList],...(role==='admin'?[['Admin',ShieldCheck]]:[])].map(([p,Icon])=><button key={p} className={`nav ${page===p?'active':''}`} onClick={()=>navigate(p)}><Icon size={18}/>{p}</button>)}<div className="side-bottom"><div className="account"><b>{user.department_name||'All departments'}</b><small>{`${user.username} • ${roleLabels[role]}`}</small></div><button className="account-button" onClick={disconnect} disabled={loading}><LogOut size={15}/> Sign out</button><small>Digital Tranformation Unit</small></div></aside>
 <main className="main"><button aria-label="Toggle navigation" className="mobile-menu" onClick={()=>setMobile(!mobile)}><Menu size={20}/></button>
 <div className="content"><div className={departmentPerformance?"heading performance-heading":"heading"}><h1 key={page}>{page==='Admin'?'Administration':page==='Overview'?'Cost Down Overview':departmentPerformance?(selectedDepartment?.label||'Department')+' Performance':'Cost Down Activities'}</h1>
 {departmentPerformance&&<button type="button" className="outline all-departments" aria-pressed={!selectedDepartment}
  aria-controls="department-summary department-initiatives"
  onClick={()=>setPerformanceId(!selectedDepartment&&homeDepartment?null:'all')}>
  {selectedDepartment?<Building2 size={16}/>:<CheckCircle2 size={16}/>} All Departments
 </button>}
 {(page==='Activities'||page==='Departments')&&canCreate(user)&&<button className="primary" disabled={busy} onClick={startActivity}><Plus size={17}/> New Activity</button>}</div>
 {role==='admin'&&(page==='Admin'||pending?.admin)&&<div hidden={page!=='Admin'}>
  <AdminCatalog busy={busy} onChange={changeCatalog}/>
  <AdminUsers currentUserId={user.user_id} pending={pending} write={write}/>
 </div>}
 {notice&&<div className="notice write-notice" role={notice.error?'alert':'status'}>
  <Cloud size={16}/>{notice.text}
  {!busy&&<button aria-label="Dismiss notification" onClick={dismiss}><X size={15}/></button>}
 </div>}
 {message&&<div className="notice" role="status"><Cloud size={15}/>{message}<button onClick={()=>setMessage('')}><X size={15}/></button></div>}
 {page==='Activities'&&<div className="filter-line flex flex-wrap gap-3" aria-label="Module filters"><div className="search-box"><Search size={16}/><input aria-label="Search initiatives" placeholder="Search initiatives" value={search} onChange={e=>setSearch(e.target.value)}/></div><select aria-label="Department filter" value={dept} onChange={e=>setDept(e.target.value)}><option>All Departments</option>{departments.map(d=><option key={d} value={d}>{label('departments',d)}</option>)}</select><select className={statusColors[filter]} aria-label="Status filter" value={filter} onChange={e=>setFilter(e.target.value)}><option>All Statuses</option>{statuses.map(status=><option className={statusColors[status]} key={status}>{status}</option>)}</select><select aria-label="Attention filter" value={attention} onChange={e=>setAttention(e.target.value)}><option value="All">All deadlines</option><option>Overdue</option></select><button className="text-button" onClick={()=>{setDept('All Departments');setSearch('');setFilter('All Statuses');setAttention('All')}}>Clear filters</button></div>}
 {page==='Overview'&&<><div className="stats"><Stat label="Annual Planned Saving" value={money(totalPlan)} detail={`${rows.length} initiatives`} icon={ClipboardList}/><Stat label="Actual Saving" value={money(totalVerified)} detail={`Reported in ${reportingYear}`} icon={ShieldCheck}/><Stat label="Achievement vs Plan" value={pct(achievement)} meter={achievement} icon={TrendingUp}/><Stat label="Saving Gap (actual vs plan)" value={money(totalVerified-totalPlan)} valueClass={gapColorClass(totalVerified-totalPlan)} detail={totalVerified<totalPlan?'Short of annual plan':totalVerified>totalPlan?'Ahead of annual plan':'On plan'} icon={AlertTriangle}/></div>
 <DepartmentSavingsChart rows={rows} reportingDate={reportingDate}/><section className="panel"><div className="panel-header"><div><h2>Department Scorecard</h2><p>Select any department to explore its initiatives</p></div></div><DepartmentTable data={deptStats} onPick={id=>navigate('Departments',id)}/></section></>}
 {departmentPerformance&&<>
  <DepartmentSummary rows={departmentRows} name={selectedDepartment?.label||'All Departments'} year={reportingYear}/>
  <DepartmentCards stats={deptStats} home={homeDepartment} selected={selectedDepartment}
   onSelect={id=>setPerformanceId(!homeDepartment&&selectedDepartment?.id===id?null:id)}/>
  <section id="department-initiatives" className="panel">
   <div className="panel-header history-header">
    <div>
     <h2 aria-live="polite">{selectedDepartment?.label||'All Departments'} · Initiative History</h2>
     <p>{reportingYear} · {departmentRows.length} {departmentRows.length===1?'initiative':'initiatives'}</p>
    </div>
    <div className="savings-view-toggle" role="group" aria-label="Initiative history view">
     <button type="button" aria-pressed={!monthlyHistory} onClick={()=>setMonthlyHistory(false)}>Details</button>
     <button type="button" aria-pressed={monthlyHistory} onClick={()=>setMonthlyHistory(true)}>Monthly savings</button>
    </div>
   </div>
   <ActivityTable {...activityActions} showDates={!monthlyHistory} data={departmentRows}/>
  </section>
 </>}
 {page==='Activities'&&<>
  <ActivityStats rows={matching} selected={filter} onSelect={setFilter}/>
  <section id="activity-register" className="panel">
   <div className="panel-header"><h2>Activity Register</h2></div>
   <ActivityTable {...activityActions} data={filtered}/>
  </section>
 </>}
 </div></main>
 {deleting&&<AdminDeleteDialog type="activity" label={deleting.item}
  description={deleting.id+' · '+deleting.department+'. This permanently deletes the activity and all its monthly savings. This cannot be undone.'}
  onCancel={()=>setDeleting(null)} onDelete={confirmDeletion}/>}
 {editing&&(editing._original&&!canEditRow(user,editing)
  ? <ActivityView row={editing} status={tag(editing.status)} close={closeEditor}/>
  : <Editor row={editing} close={closeEditor} onSave={onSave} user={user} loading={loading} error={editorError}/>
 )}</div></CatalogContext.Provider>}
function ActivityStats({rows,selected,onSelect}) {
 const counts=Object.fromEntries(statuses.map(status=>[status,0]));
 for(const row of rows) counts[row.status]++;
 const cards=[
  {label:'Total Initiatives',status:'All Statuses',value:rows.length,icon:ClipboardList},
  {label:'Completed',value:counts.Completed,icon:CheckCircle2,tone:'green'},
  {label:'In Progress',value:counts['In Progress'],icon:TrendingUp},
  {label:initialStatus,value:counts[initialStatus],icon:Clock3,tone:'gray'},
 ];
 return (
  <div className="stats activity-stats" role="group" aria-label="Filter initiatives by status">
   {cards.map(({status,label,...props})=>{
    const choice=status??label;
    return <Stat key={choice} {...props} label={label} selected={selected===choice} onClick={()=>onSelect(choice)}/>;
   })}
  </div>
 );
}

function DepartmentCards({stats,home,selected,onSelect}) {
 const own=stats.find(d=>d.id===home?.id);
 const ordered=own?[own,...stats.filter(d=>d!==own)]:stats;
 return (
  <div className="dept-cards" role="group" aria-label="Select department for charts and history">
   {ordered.map(d=>{
    const active=selected?.id===d.id;
    return (
     <button type="button" key={d.id} className="dept-card" aria-pressed={active}
       aria-controls="department-summary department-initiatives" onClick={()=>onSelect(d.id)}>
      <span className="dept-card-top">
       <b>{d.label}</b>
       {active?<CheckCircle2 size={18} aria-hidden="true"/>:<ArrowUpRight size={18} aria-hidden="true"/>}
      </span>
      <small className="dept-card-pic">{d.pic?'PIC · '+d.pic:'PIC unassigned'}</small>
      <strong>{money(d.actual)}</strong>
      <small>of {money(d.plan)} planned</small>
      <span className="progress-track">
       <span style={{width:Math.max(0,Math.min(100,d.achievement))+'%'}}/>
      </span>
      <span className="dept-card-bottom">
       <span>{pct(d.achievement)} achieved</span>
       <span>{d.count} {d.count===1?'activity':'activities'}</span>
      </span>
     </button>
    );
   })}
  </div>
 );
}

function DepartmentTable({data,onPick}){const {label}=useCatalog();return <div className="table-scroll"><table><thead><tr><th>Department</th><th className="text-center">Annual Planned Savings</th><th>Actual Saving</th><th>Gap vs Plan</th><th>Achievement</th><th className="text-center">Initiatives</th><th></th></tr></thead><tbody>{data.map(d=><tr key={d.department}><td><b>{label('departments',d.department)}</b></td><td className="text-center">{money(d.plan)}</td><td>{money(d.actual)}</td><td className={gapColorClass(d.gap)}>{money(d.gap)}</td><td><div className="inline-progress"><span className="progress-track"><span style={{width:`${Math.max(0,Math.min(100,d.achievement))}%`}}/></span><b>{pct(d.achievement)}</b></div></td><td className="text-center">{d.count}</td><td><button className="text-button" onClick={()=>onPick(d.id)}>Info →</button></td></tr>)}</tbody></table></div>}
function ActivityTable({data,onEdit,canEdit,onDelete,canDelete,showDates=false,busy}) {
 const {label}=useCatalog();
 return (
  <div className="table-scroll">
   <table>
    <thead><tr>
     <th>Initiative</th><th>Department / PIC</th><th>AREA</th>
     <th className="month-comparison">Planned vs Actual</th>
     {showDates ? <><th>Start Date</th><th>End Date</th></> : months.map(month=><th key={month} className="month-comparison">{month}<small>Planned | Actual</small></th>)}
     <th>Status</th><th className="activity-actions">Actions</th>
    </tr></thead>
    <tbody>
     {data.length ? data.map(r=>(
      <tr key={r.id}>
       <td><b>{r.item}</b><ActivityImage value={r.image}/><small>{r.id} • {label('categories',r.category)}</small></td>
       <td>{label('departments',r.department)}<small>{r.pic}</small></td>
       <td>{r.area||'-'}</td>
       <td className="month-comparison">
        <SavingsPair plan={r.plan} actual={r.reported} format={money}/>
        <small>{r.savingYear||'Legacy total'}</small>
       </td>
       {showDates ? (
        <>
         <td>{r.start ? <time dateTime={r.start}>{r.start}</time> : '–'}</td>
         <td>{r.target ? <time dateTime={r.target}>{r.target}</time> : '–'}</td>
        </>
       ) : months.map((month,index)=><td key={month} className="month-comparison"><MonthlyPair row={r} index={index}/></td>)}
       <td>{tag(r.status)}</td>
       <td className="activity-actions">
        <div>
         <button className="text-button" disabled={busy} onClick={()=>onEdit(r)}>{canEdit(r)?'Edit':'View'}</button>
         {canDelete(r)&&<DeleteButton label={'Delete activity '+r.item+' ('+r.id+')'}
          disabled={busy} onClick={()=>onDelete(r)}/>}
        </div>
       </td>
      </tr>
     )) : (
      <tr><td colSpan={6 + (showDates ? 2 : months.length)} className="empty">No activities match your filters.</td></tr>
     )}
    </tbody>
   </table>
  </div>
 );
}
function Editor({row,close,onSave,user,loading,error}){
 const catalog=useCatalog();
 const departments=catalog.departments.map(d=>d.name);
 const [form,setForm]=useState({...row,savingYear:row.savingYear||Number(today().slice(0,4))});
 const automaticPic=assignedActivityPic(catalog,form.department,row._original);
 const exists=!!row._original;
 const editable=exists?canEditRow(user,row):canCreate(user);
 const set=(key,value)=>setForm(previous=>{
  const next={...previous,[key]:value};
  if(key==='department'&&value!==previous.department)
   next.pic=row._original?.department===value?row._original.pic:'';
  // Date inputs can be temporarily incomplete while typing. Only discard values
  // once there is a valid new interval. Incomplete dates always show blank inputs.
  if(['start','target','savingYear'].includes(key) && next.start && next.target &&
     next.start<=next.target && next.savingYear>=2000 && next.savingYear<=2100 &&
     Number.isInteger(next.savingYear) && next.start.slice(0,4)<=String(next.savingYear) && next.target.slice(0,4)>=String(next.savingYear)){
   return clearOutsideMonths(next);
  }
  return next;
 });
 const allowed=key=>editable && !(key==='savingYear'&&row._original?.savingYear)
  && !(key==='department'&&user.role==='department');
 const f=(label,key,type='text',options)=>(
  <label className="field"><span>{label}</span>
   {options ? (
    <select className={key==='status'?statusColors[form.status]:undefined} aria-label={label}
     disabled={!allowed(key)||loading} value={form[key]??''} onChange={e=>set(key,e.target.value)}>
     {options.map(x=><option className={key==='status'?statusColors[x]:undefined} key={x} value={x}>
      {key==='department'?catalog.label('departments',x):key==='category'?catalog.label('categories',x):x}
     </option>)}
    </select>
   ) : (
    <input type={type} value={key==='pic'&&automaticPic?automaticPic:form[key]??''}
     readOnly={key==='pic'&&!!automaticPic} disabled={loading||!allowed(key)}
     onChange={e=>set(key,type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value)}
     required={['item','pic','start','target','savingYear'].includes(key)}
     min={key==='savingYear'?2000:key==='target'?form.start:undefined}
     max={key==='savingYear'?2100:undefined}/>
   )}
  </label>
 );
 return <div className="modal-bg" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><form role="dialog" aria-modal="true" aria-label="Activity details" className="modal" onSubmit={e=>{e.preventDefault();if(!form.item.trim())return;onSave(monthlySavings({...form,pic:automaticPic||form.pic,updated:today()}))}}><div className="modal-head"><div><small>{!exists?'CREATE NEW ACTIVITY':editable?'EDIT EXISTING ACTIVITY':'VIEW ACTIVITY'}</small><h2>{exists?form.id:'New Cost Down Item'}</h2></div><button type="button" onClick={close}><X/></button></div><div className="modal-body">{error&&<p className="notice" role="alert">{error}</p>}
  <h3>Activity Details</h3>
  <div className="form-grid">
   {f('Department','department','text',departments)}
   {f('PIC / Owner','pic')}
   <div className="full">{f('Cost down initiative *','item')}</div>
   {f('Area','area')}
   {f('Category','category','text',[...new Set([...catalog.categories.map(c=>c.name),form.category].filter(Boolean))])}
   {f('Start Date','start','date')}
   {f('Target Date','target','date')}
   {f('Status','status','text',statuses)}
   {f('Reporting Year','savingYear','number')}
  </div>
  <h3>Monthly Savings</h3>
  {exists&&!row.savingYear&&Number(row.reported)>0&&<label className="field"><span>Previous PIC total (RM)</span><input readOnly value={money(row.reported)}/></label>}
  <SavingsInputs form={form} disabled={!editable||loading} set={set}/>
  <h3>Activity Picture (optional)</h3><ImageAttachment value={form.image} onChange={value=>set('image',value)} disabled={!allowed('image')||loading}/>
  <h3>Follow-up</h3>
  {f('Issue / Next Action (optional)','next')}
 </div>
 <div className="modal-actions"><button className="outline" type="button" onClick={close}>Cancel</button><button className="primary" disabled={!editable||loading||!form.item?.trim()}><Save size={16}/> Save Activity</button></div></form></div>}
// The dashboard is only created for someone who has signed in. Signing out removes it,
// so nothing from one account is left on screen for the next.
function Root(){
 const [signedIn,setSignedIn]=useState(hasSession());
 const [notice,setNotice]=useState('');
 useEffect(()=>{setSessionExpiredHandler(()=>{setNotice('Your session ended. Sign in again.');setSignedIn(false);});},[]);
 if(!signedIn)return <SignIn notice={notice} onSignedIn={()=>{setNotice('');setSignedIn(true);}}/>;
 return <App onSignOut={()=>{setNotice('');setSignedIn(false);}}/>;
}
createRoot(document.getElementById('root')).render(<Root/>);



