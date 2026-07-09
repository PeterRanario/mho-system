/* =========================================================================
   MHO MANOLO FORTICH — EMPLOYEE INFORMATION WITH DECISION SUPPORT SYSTEM
   Client-side functional prototype (in-memory data model).
   ========================================================================= */

let employees = [];
let schedules = [];
let leaveRequests = [];
let idCounter = 1000;

const today = new Date();
function fmtDate(d){ return d.toISOString().slice(0,10); }
function addDays(d, n){ const nd = new Date(d); nd.setDate(nd.getDate()+n); return nd; }
function daysBetweenInclusive(startStr, endStr){
  const s = new Date(startStr), e = new Date(endStr);
  return Math.round((e-s)/86400000) + 1;
}
function overlaps(aStart,aEnd,bStart,bEnd){
  return new Date(aStart) <= new Date(bEnd) && new Date(bStart) <= new Date(aEnd);
}
function niceDate(str){
  const d = new Date(str+"T00:00:00");
  return d.toLocaleDateString('en-US',{month:'short',day:'2-digit',year:'numeric'});
}

/* -------------------- SEED DATA & PERSISTENCE -------------------- */
function initializeData() {
  const savedData = localStorage.getItem('mho_data');
  if (savedData) {
    const data = JSON.parse(savedData);
    employees = data.employees || [];
    schedules = data.schedules || [];
    leaveRequests = data.leaveRequests || [];
    if (employees.length > 0) {
      idCounter = Math.max(...employees.map(e => e.id), ...schedules.map(s => s.id), ...leaveRequests.map(l => l.id), 1000) + 1;
    }
  } else {
    // Seed Employees
    employees = [
      {id:1, name:"Nagrampa, Bosh Dave L.", position:"Nurse", unit:"Clinical Services", SL:10, VL:15, dateHired:"2022-03-14"},
      {id:2, name:"Mijares, Francis E.", position:"Nurse", unit:"Clinical Services", SL:8, VL:11, dateHired:"2021-06-01"},
      {id:3, name:"Ranario, Peter Cruz R.", position:"Midwife", unit:"Public Health", SL:10, VL:15, dateHired:"2023-01-09"},
      {id:4, name:"Salcedo, Amabel D.", position:"Midwife", unit:"Public Health", SL:6, VL:9, dateHired:"2020-09-21"},
      {id:5, name:"Tolentino, Rey J.", position:"Administrative Staff", unit:"Administrative Support", SL:10, VL:15, dateHired:"2019-11-04"},
      {id:6, name:"Cabahug, Ella Marie V.", position:"Nurse", unit:"Environmental Health", SL:4, VL:5, dateHired:"2022-08-17"},
    ];

    // Seed Schedules
    const shifts = ["Morning (6AM-2PM)","Afternoon (2PM-10PM)","Night (10PM-6AM)"];
    for(let i=0; i<10; i++){
      const date = fmtDate(addDays(today,i));
      employees.forEach((emp, idx) => {
        if((idx + i) % 3 !== 0){
          schedules.push({id:idCounter++, employeeId:emp.id, date, shift:shifts[(idx+i)%3]});
        }
      });
    }

    // Seed Leave Requests
    leaveRequests.push({
      id: idCounter++, employeeId:2, type:"SL",
      startDate:fmtDate(addDays(today,2)), endDate:fmtDate(addDays(today,3)),
      reason:"Fever and flu symptoms", dateFiled:fmtDate(addDays(today,-1)),
      status:"Pending"
    });
    leaveRequests.push({
      id: idCounter++, employeeId:5, type:"VL",
      startDate:fmtDate(addDays(today,-6)), endDate:fmtDate(addDays(today,-4)),
      reason:"Family occasion out of town", dateFiled:fmtDate(addDays(today,-9)),
      status:"Approved"
    });
    leaveRequests.push({
      id: idCounter++, employeeId:6, type:"VL",
      startDate:fmtDate(addDays(today,4)), endDate:fmtDate(addDays(today,7)),
      reason:"Planned personal travel", dateFiled:fmtDate(addDays(today,-2)),
      status:"Pending"
    });

    persistData();
  }

  // Load registered users or maintain default accounts
  const savedUsers = localStorage.getItem('mho_users');
  if (savedUsers) {
    users = JSON.parse(savedUsers);
  } else {
    users = [
      {id:1, username:"admin.staff", password:"staff123", role:"staff", name:"Tolentino, Rey J.", employeeId: 5},
      {id:2, username:"mho.head", password:"head123", role:"head", name:"Dr. Demo Only", employeeId: null},
    ];
    localStorage.setItem('mho_users', JSON.stringify(users));
  }
}

function persistData() {
  localStorage.setItem('mho_data', JSON.stringify({ employees, schedules, leaveRequests }));
}

let session = { role: null, userId: null, name: null, employeeId: null };
let activeTab = 'dashboard';
let users = [];

/* -------------------- DECISION SUPPORT ENGINE -------------------- */
function evaluateLeaveRequest(employeeId, type, startDate, endDate){
  const emp = employees.find(e => e.id === employeeId);
  if (!emp) return { verdict: "Unknown Employee", tone: "bad", message: "" };
  
  const requestedDays = daysBetweenInclusive(startDate, endDate);
  const conflictingShifts = schedules.filter(s =>
    s.employeeId === employeeId &&
    new Date(s.date) >= new Date(startDate) &&
    new Date(s.date) <= new Date(endDate)
  );
  const hasConflict = conflictingShifts.length > 0;
  const balance = emp[type] || 0;
  const sufficientCredit = balance >= requestedDays;

  let verdict, tone, message;
  if(hasConflict && !sufficientCredit){
    verdict = "Not Recommended";
    tone = "bad";
    message = `${emp.name} has ${conflictingShifts.length} shift conflicts, and requested ${requestedDays} day(s) exceed remaining ${type} balance of ${balance}.`;
  } else if(hasConflict){
    verdict = "Flagged \u2014 Schedule Conflict";
    tone = "warn";
    message = `${emp.name} has ${conflictingShifts.length} duty shift(s) overlapping with leave dates. Reassign coverage before approval.`;
  } else if(!sufficientCredit){
    verdict = "Not Recommended \u2014 Insufficient Credit";
    tone = "bad";
    message = `Requested ${requestedDays} day(s) exceed ${emp.name}'s remaining balance of ${balance} day(s).`;
  } else {
    verdict = "Recommended for Approval";
    tone = "ok";
    message = `No conflicts detected. ${emp.name} has sufficient ${type} balance (${balance} days available).`;
  }

  return { hasConflict, sufficientCredit, requestedDays, verdict, tone, message, conflictingShifts, balance };
}

/* -------------------- AUTH: TAB SWITCHING -------------------- */
function showAuthTab(tab){
  const isLogin = tab === 'login';
  document.getElementById('login-form-view').style.display = isLogin ? '' : 'none';
  document.getElementById('register-form-view').style.display = isLogin ? 'none' : '';
  document.getElementById('tab-login-btn').classList.toggle('active', isLogin);
  document.getElementById('tab-register-btn').classList.toggle('active', !isLogin);
  document.getElementById('login-error').textContent = '';
  document.getElementById('register-error').textContent = '';
  document.getElementById('register-success').textContent = '';
}

/* -------------------- AUTH: LOGIN -------------------- */
function handleLogin() {
  const usernameInput = document.getElementById('login-username').value.trim();
  const passwordInput = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  
  errorEl.textContent = '';

  if (!usernameInput || !passwordInput) {
    errorEl.textContent = 'Please enter both username and password.';
    return;
  }

  const user = users.find(u => u.username.toLowerCase() === usernameInput.toLowerCase() && u.password === passwordInput);
  
  if (!user) {
    errorEl.textContent = 'Invalid username or password.';
    return;
  }

  enterApp(user);
}

/* -------------------- AUTH: REGISTER -------------------- */
function handleRegister(){
  const name = document.getElementById('reg-name').value.trim();
  const username = document.getElementById('reg-username').value.trim();
  const password = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;
  const role = document.getElementById('reg-role').value;
  const errorEl = document.getElementById('register-error');
  const successEl = document.getElementById('register-success');
  errorEl.textContent = '';
  successEl.textContent = '';

  if(!name || !username || !password || !confirm){
    errorEl.textContent = 'Please fill in every field.';
    return;
  }
  if(username.length < 4){
    errorEl.textContent = 'Username must be at least 4 characters.';
    return;
  }
  if(users.some(u => u.username.toLowerCase() === username.toLowerCase())){
    errorEl.textContent = 'Username is already taken.';
    return;
  }
  if(password.length < 6){
    errorEl.textContent = 'Password must be at least 6 characters.';
    return;
  }
  if(password !== confirm){
    errorEl.textContent = 'Passwords do not match.';
    return;
  }

  // Create a matched local employee profile for tracking if they register as staff
  let matchedEmpId = null;
  if(role === 'staff') {
    matchedEmpId = ++idCounter;
    employees.push({
      id: matchedEmpId,
      name: name,
      position: "Administrative Staff",
      unit: "Administrative Support",
      SL: 10,
      VL: 15,
      dateHired: fmtDate(today)
    });
    persistData();
  }

  const newUser = { id: ++idCounter, username, password, role, name, employeeId: matchedEmpId };
  users.push(newUser);
  localStorage.setItem('mho_users', JSON.stringify(users));

  successEl.textContent = 'Account created successfully! Switching to login...';
  
  document.getElementById('reg-name').value = '';
  document.getElementById('reg-username').value = '';
  document.getElementById('reg-password').value = '';
  document.getElementById('reg-confirm').value = '';

  setTimeout(()=>{
    showAuthTab('login');
    document.getElementById('login-username').value = username;
    document.getElementById('login-password').focus();
  }, 1200);

  toast('Account registered successfully.', 'success');
}

/* -------------------- AUTH: ENTER APP / LOGOUT -------------------- */
function enterApp(user){
  session.role = user.role;
  session.userId = user.id;
  session.name = user.name;
  session.employeeId = user.employeeId;

  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'block';

  // Strict UI Navigation Guards
  const staffOnly = document.querySelectorAll('#nav-file-leave, #nav-staff-label');
  const headOnly = document.querySelectorAll('#nav-dss, #nav-staffing, #nav-head-label');
  
  staffOnly.forEach(el => el.style.display = user.role === 'staff' ? '' : 'none');
  headOnly.forEach(el => el.style.display = user.role === 'head' ? '' : 'none');

  document.getElementById('userAvatar').textContent = user.name.charAt(0).toUpperCase() || 'U';
  document.getElementById('userName').textContent = user.name;
  document.getElementById('userRole').textContent = user.role === 'head' ? 'MHO Head / Officer' : 'Administrative Staff';

  activeTab = 'dashboard';
  renderNav();
  renderTab();
  toast(`Welcome back, ${user.name.split(',')[0]}.`, 'success');
}

function logout(){
  session = { role: null, userId: null, name: null, employeeId: null };
  document.getElementById('app-screen').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';

  document.getElementById('login-username').value = '';
  document.getElementById('login-password').value = '';
  document.getElementById('login-error').textContent = '';
  showAuthTab('login');
}

/* -------------------- NAV -------------------- */
document.querySelectorAll('.nav-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    activeTab = btn.dataset.tab;
    renderNav();
    renderTab();
  });
});
function renderNav(){
  document.querySelectorAll('.nav-btn').forEach(b=>{
    b.classList.toggle('active', b.dataset.tab === activeTab);
  });
}

/* -------------------- TOASTS & MODALS -------------------- */
function toast(msg, type='info'){
  const wrap = document.getElementById('toastWrap');
  if(!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (type==='success'?'success':type==='danger'?'danger':'');
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(()=>el.remove(), 3200);
}
function openModal(html){
  document.getElementById('modalBody').innerHTML = html;
  document.getElementById('modalBackdrop').classList.add('show');
}
function closeModal(){
  document.getElementById('modalBackdrop').classList.remove('show');
}
document.getElementById('modalBackdrop').addEventListener('click', (e)=>{
  if(e.target.id === 'modalBackdrop') closeModal();
});

/* -------------------- MAIN RENDER ROUTER -------------------- */
function renderTab(){
  // Security checkpoint to prevent URL/state modification exploits during presentation
  if (session.role === 'staff' && ['dss', 'staffing'].includes(activeTab)) {
    activeTab = 'dashboard';
    renderNav();
  }

  const main = document.getElementById('mainContent');
  switch(activeTab){
    case 'dashboard': main.innerHTML = viewDashboard(); break;
    case 'employees': main.innerHTML = viewEmployees(); break;
    case 'schedule': main.innerHTML = viewSchedule(); break;
    case 'credits': main.innerHTML = viewCredits(); break;
    case 'reports': main.innerHTML = viewReports(); break;
    case 'file-leave': main.innerHTML = viewFileLeave(); previewDSS(); break;
    case 'dss': main.innerHTML = viewDSS(); break;
    case 'staffing': main.innerHTML = viewStaffing(); break;
    default: main.innerHTML = viewDashboard();
  }
}

/* ================= DASHBOARD ================= */
function viewDashboard(){
  const isHead = session.role === 'head';
  
  // Filter visibility based on logged-in user
  const visibleRequests = isHead 
    ? leaveRequests 
    : leaveRequests.filter(l => l.employeeId === session.employeeId);

  const pending = visibleRequests.filter(l=>l.status==='Pending').length;
  const todayStr = fmtDate(today);
  const onDutyToday = schedules.filter(s=>s.date===todayStr).length;
  const onLeaveToday = leaveRequests.filter(l=> l.status==='Approved' && overlaps(l.startDate,l.endDate,todayStr,todayStr)).length;
  const coverage = employees.length ? Math.round((onDutyToday/employees.length)*100) : 0;

  const conflictCount = leaveRequests.filter(l=>{
    if(l.status !== 'Pending') return false;
    return evaluateLeaveRequest(l.employeeId, l.type, l.startDate, l.endDate).hasConflict;
  }).length;

  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Overview</div>
        <h2>Dashboard (${isHead ? 'MHO Head Perspective' : 'Staff Dashboard'})</h2>
      </div>
      <div class="badge today">Today &middot; ${niceDate(todayStr)}</div>
    </div>

    <div class="grid cols-4">
      <div class="card stat-card">
        <div class="stat-label">Total Staff Handled</div>
        <div class="stat-value">${isHead ? employees.length : 1}</div>
        <div class="stat-sub">Active profiles across categories</div>
      </div>
      <div class="card stat-card">
        <div class="stat-label">My Pending Applications</div>
        <div class="stat-value">${pending}</div>
        <div class="stat-sub">Awaiting executive decision</div>
      </div>
      <div class="card stat-card">
        <div class="stat-label">On Duty Today</div>
        <div class="stat-value">${onDutyToday}</div>
        <div class="stat-sub">${onLeaveToday} on approved leave slots</div>
      </div>
      <div class="card stat-card">
        <div class="stat-label">DSS Conflict Alerts</div>
        <div class="stat-value" style="color:${conflictCount>0?'#C0392B':'#1E8E5A'}">${isHead ? conflictCount : '-'}</div>
        <div class="stat-sub">${isHead ? 'Action required immediately' : 'Protected Admin Mode'}</div>
      </div>
    </div>

    <div class="section-title"><h3>Today's Staffing Coverage</h3></div>
    <div class="card">
      <div class="gauge-wrap">
        <div class="gauge">
          <svg width="86" height="86" viewBox="0 0 86 86">
            <circle cx="43" cy="43" r="36" stroke="#EAEFF4" stroke-width="10" fill="none"/>
            <circle cx="43" cy="43" r="36" stroke="${coverage>=60?'#1E8E5A':coverage>=35?'#D9A22B':'#C0392B'}" stroke-width="10" fill="none"
              stroke-dasharray="${2*Math.PI*36}" stroke-dashoffset="${2*Math.PI*36*(1-coverage/100)}" stroke-linecap="round"/>
          </svg>
          <div class="gauge-label">${coverage}%</div>
        </div>
        <div>
          <p style="font-weight:700;color:var(--navy-dark);font-size:14px;">${onDutyToday} of ${employees.length} employees scheduled today</p>
          <p class="small-muted" style="margin-top:4px;max-width:420px;">Coverage limits keep system optimization clean. Overlaps generate real-time DSS warnings.</p>
        </div>
      </div>
    </div>

    <div class="section-title"><h3>Your Historical Leave Log Activity</h3></div>
    <div class="card table-wrap">
      ${leaveRequestsTable(visibleRequests.slice().sort((a,b)=> b.id-a.id).slice(0,5))}
    </div>
  `;
}

/* ================= EMPLOYEE PROFILES ================= */
function viewEmployees() {
  const isHead = session.role === 'head';
  const displayList = isHead 
    ? employees 
    : employees.filter(e => e.id === session.employeeId);

  const rows = displayList.map(e => `
    <tr>
      <td><b>${e.name}</b><br><span class="small-muted">${e.position}</span></td>
      <td>${e.unit}</td>
      <td>${niceDate(e.dateHired)}</td>
      <td>
        <button class="btn outline sm" onclick="editEmployee(${e.id})">Edit Details</button>
        ${isHead ? `<button class="btn danger sm" style="margin-left:5px;" onclick="deleteEmployee(${e.id})">Delete</button>` : ''}
      </td>
    </tr>
  `).join('');

  return `
    <div class="topbar">
      <h2>${isHead ? 'Comprehensive Employee Registry' : 'My Core Information Profile'}</h2>
      ${isHead ? '<button class="btn gold" onclick="openEmployeeForm(null)">+ Add Staff Member</button>' : ''}
    </div>
    <div class="card table-wrap">
      <table>
        <thead><tr><th>Full Legal Name</th><th>Assigned Branch Unit</th><th>Date Hired</th><th>Action Management</th></tr></thead>
        <tbody>${rows.length ? rows : '<tr><td colspan="4" class="empty-state">No matching profiles loaded.</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

function openEmployeeForm(id){
  const emp = id ? employees.find(e=>e.id===id) : null;
  openModal(`
    <h3>${emp ? 'Modify Existing Employee Master Record' : 'Register New Employee Member Profile'}</h3>
    <div class="form-row">
      <label>Full Legal Name</label>
      <input id="f-name" value="${emp ? emp.name : ''}" placeholder="Last name, First name M.I.">
    </div>
    <div class="form-grid">
      <div class="form-row">
        <label>Job Designation Position</label>
        <select id="f-position">
          ${["Nurse","Midwife","Physician","Administrative Staff","Sanitation Inspector"].map(p=>`<option ${emp&&emp.position===p?'selected':''}>${p}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <label>Assigned Department Unit</label>
        <select id="f-unit">
          ${["Clinical Services","Public Health","Environmental Health","Administrative Support"].map(u=>`<option ${emp&&emp.unit===u?'selected':''}>${u}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="form-grid">
      <div class="form-row">
        <label>Official Date Hired</label>
        <input type="date" id="f-hired" value="${emp ? emp.dateHired : fmtDate(today)}">
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn outline" onclick="closeModal()">Cancel</button>
      <button class="btn gold" onclick="saveEmployee(${emp ? emp.id : 'null'})">Save and Sync Profile</button>
    </div>
  `);
}

function saveEmployee(id){
  const name = document.getElementById('f-name').value.trim();
  const position = document.getElementById('f-position').value;
  const unit = document.getElementById('f-unit').value;
  const hired = document.getElementById('f-hired').value;
  if(!name){ toast('Please provide a valid full string name.', 'danger'); return; }

  if(id){
    const emp = employees.find(e=>e.id===id);
    Object.assign(emp, {name, position, unit, dateHired:hired});
    toast('Employee profile saved.', 'success');
  } else {
    employees.push({id:++idCounter, name, position, unit, dateHired:hired, SL:10, VL:15});
    toast('Fresh record successfully written.', 'success');
  }
  closeModal();
  persistData();
  renderTab();
}

function editEmployee(id){ openEmployeeForm(id); }

function deleteEmployee(id){
  if(!confirm('Permanently purge employee record, related parameters, and logs?')) return;
  employees = employees.filter(e=>e.id!==id);
  schedules = schedules.filter(s=>s.employeeId!==id);
  leaveRequests = leaveRequests.filter(l=>l.employeeId!==id);
  toast('Database entity cleanly removed.', 'success');
  persistData();
  renderTab();
}

/* ================= DUTY SCHEDULE ================= */
function viewSchedule(){
  const dates = [...new Set(schedules.map(s=>s.date))].sort().slice(0,10);
  const allDates = dates.length ? dates : [fmtDate(today)];
  const isHead = session.role === 'head';

  const displayList = isHead ? employees : employees.filter(e => e.id === session.employeeId);

  const rows = displayList.map(emp=>{
    const cells = allDates.map(date=>{
      const s = schedules.find(x=>x.employeeId===emp.id && x.date===date);
      const onLeave = leaveRequests.some(l=> l.employeeId===emp.id && l.status==='Approved' && overlaps(l.startDate,l.endDate,date,date));
      
      if(onLeave) return `<td><span class="pill declined">On Leave</span></td>`;
      if(s) {
        const removeBtn = isHead ? ` <button class="icon-btn" onclick="removeShift(${s.id})" title="Remove">&times;</button>` : '';
        return `<td><span class="pill ok" title="${s.shift}">${s.shift.split(' ')[0]}</span>${removeBtn}</td>`;
      }
      return isHead 
        ? `<td><button class="btn outline sm" onclick="assignShift(${emp.id}, '${date}')">+ Assign</button></td>`
        : `<td><span class="small-muted">-</span></td>`;
    }).join('');
    return `<tr><td><b>${emp.name}</b><br><span class="small-muted">${emp.position}</span></td>${cells}</tr>`;
  }).join('');

  const headerCells = allDates.map(d=>`<th>${niceDate(d)}</th>`).join('');

  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Employee Information Module</div>
        <h2>Operational Roster Schedule Matrix</h2>
      </div>
    </div>
    <div class="card table-wrap">
      <table>
        <thead><tr><th style="min-width:180px;">Staff Element</th>${headerCells}</tr></thead>
        <tbody>${rows.length ? rows : '<tr><td colspan="12">No active timeline tracks.</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

function assignShift(employeeId, date){
  if(session.role !== 'head') return;
  openModal(`
    <h3>Allocate Duty Shift Position</h3>
    <div class="form-row"><label>Target Personnel</label><input disabled value="${employees.find(e=>e.id===employeeId).name}"></div>
    <div class="form-row"><label>Selected Date</label><input disabled value="${niceDate(date)}"></div>
    <div class="form-row">
      <label>Shift Selection</label>
      <select id="f-shift">
        <option>Morning (6AM-2PM)</option>
        <option>Afternoon (2PM-10PM)</option>
        <option>Night (10PM-6AM)</option>
      </select>
    </div>
    <div class="modal-actions">
      <button class="btn outline" onclick="closeModal()">Cancel</button>
      <button class="btn gold" onclick="confirmAssignShift(${employeeId}, '${date}')">Apply Assignment</button>
    </div>
  `);
}

function confirmAssignShift(employeeId, date){
  if(session.role !== 'head') return;
  const shift = document.getElementById('f-shift').value;
  schedules.push({id:++idCounter, employeeId, date, shift});
  toast('Duty shift logged successfully.', 'success');
  closeModal();
  persistData();
  renderTab();
}

function removeShift(id){
  if(session.role !== 'head') return;
  schedules = schedules.filter(s=>s.id!==id);
  persistData();
  renderTab();
}

/* ================= LEAVE CREDITS ================= */
function viewCredits(){
  const isHead = session.role === 'head';
  const displayList = isHead ? employees : employees.filter(e => e.id === session.employeeId);

  const rows = displayList.map(e=>{
    const slPct = Math.max(0,Math.min(100,(e.SL/10)*100));
    const vlPct = Math.max(0,Math.min(100,(e.VL/15)*100));
    const actionBtn = isHead ? `<td><button class="btn outline sm" onclick="adjustCredits(${e.id})">Adjust Metrics</button></td>` : '';

    return `
      <tr>
        <td><b>${e.name}</b><br><span class="small-muted">${e.position}</span></td>
        <td style="width:180px;">
          <div class="flex-between"><span>${e.SL} / 10 Days Remain</span></div>
          <div class="progress ${slPct<30?'low':slPct<60?'mid':''}"><div style="width:${slPct}%"></div></div>
        </td>
        <td style="width:180px;">
          <div class="flex-between"><span>${e.VL} / 15 Days Remain</span></div>
          <div class="progress ${vlPct<30?'low':vlPct<60?'mid':''}"><div style="width:${vlPct}%"></div></div>
        </td>
        ${actionBtn}
      </tr>
    `;
  }).join('');

  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Decision Support Module</div>
        <h2>Leave Credit Resource Tracking Ledger</h2>
      </div>
    </div>
    <div class="card table-wrap">
      <table>
        <thead><tr><th>Target Profile Name</th><th>Sick Leave Balance Tracking</th><th>Vacation Leave Balance Tracking</th>${isHead ? '<th>Administration Action</th>' : ''}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function adjustCredits(id) {
  if (session.role !== 'head') return;
  const emp = employees.find(e => e.id === id);
  openModal(`
    <h3>Manually Override Leave Credit Limits</h3>
    <div class="form-row"><label>Personnel Element</label><input disabled value="${emp.name}"></div>
    <div class="form-grid">
      <div class="form-row"><label>Sick Leave Value</label><input type="number" id="f-sl" value="${emp.SL}" min="0" max="10"></div>
      <div class="form-row"><label>Vacation Leave Value</label><input type="number" id="f-vl" value="${emp.VL}" min="0" max="15"></div>
    </div>
    <div class="modal-actions">
      <button class="btn outline" onclick="closeModal()">Cancel</button>
      <button class="btn gold" onclick="saveCredits(${id})">Commit Changes</button>
    </div>
  `);
}

function saveCredits(id) {
  if (session.role !== 'head') return;
  const emp = employees.find(e => e.id === id);
  emp.SL = Math.max(0, Math.min(10, parseInt(document.getElementById('f-sl').value) || 0));
  emp.VL = Math.max(0, Math.min(15, parseInt(document.getElementById('f-vl').value) || 0));
  
  toast('Ledger balances re-indexed.', 'success');
  persistData();
  closeModal();
  renderTab();
}

/* ================= LEAVE REPORTS ================= */
function leaveRequestsTable(list){
  if(!list.length) return `<div class="empty-state">No current matching document applications captured.</div>`;
  const rows = list.map(l=>{
    const emp = employees.find(e=>e.id===l.employeeId);
    const pillClass = l.status==='Approved'?'approved':l.status==='Declined'?'declined':'pending';
    return `
      <tr>
        <td><b>${emp ? emp.name : 'Unknown System Element'}</b></td>
        <td><span class="pill neutral">${l.type}</span></td>
        <td>${niceDate(l.startDate)} &rarr; ${niceDate(l.endDate)}</td>
        <td><b>${daysBetweenInclusive(l.startDate,l.endDate)} Day(s)</b></td>
        <td>${l.reason}</td>
        <td><span class="pill ${pillClass}">${l.status}</span></td>
      </tr>
    `;
  }).join('');
  return `
    <table>
      <thead><tr><th>Employee Entity</th><th>Type Category</th><th>Duration Bounds</th><th>Quantity Metrics</th><th>Justification Narrative</th><th>State Status</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function viewReports(){
  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Reporting Module</div>
        <h2>Historical Leave Audits & Reports</h2>
      </div>
      <button class="btn outline" onclick="exportCSV()">Export Data Structure to CSV</button>
    </div>
    <div class="filters">
      <select id="filter-status" onchange="renderTab()">
        <option value="All">All Status Options</option>
        <option value="Pending">Pending Validation</option>
        <option value="Approved">Approved Actions</option>
        <option value="Declined">Declined Entries</option>
      </select>
      <select id="filter-type" onchange="renderTab()">
        <option value="All">All Categories</option>
        <option value="SL">Sick Leave Tracks (SL)</option>
        <option value="VL">Vacation Leave Tracks (VL)</option>
      </select>
    </div>
    <div class="card table-wrap">
      ${leaveRequestsTable(filteredReportRows())}
    </div>
  `;
}

function filteredReportRows(){
  const statusEl = document.getElementById('filter-status');
  const typeEl = document.getElementById('filter-type');
  const status = statusEl ? statusEl.value : 'All';
  const type = typeEl ? typeEl.value : 'All';

  let rawList = session.role === 'head' ? leaveRequests : leaveRequests.filter(l => l.employeeId === session.employeeId);

  return rawList
    .filter(l => status==='All' || l.status===status)
    .filter(l => type==='All' || l.type===type)
    .slice().sort((a,b)=>b.id-a.id);
}

function exportCSV(){
  const rows = filteredReportRows();
  let csv = "Employee,Type,Start Date,End Date,Days,Reason,Status\n";
  rows.forEach(l=>{
    const emp = employees.find(e=>e.id===l.employeeId);
    csv += `"${emp?emp.name:''}",${l.type},${l.startDate},${l.endDate},${daysBetweenInclusive(l.startDate,l.endDate)},"${l.reason.replace(/"/g,'""')}",${l.status}\n`;
  });
  const blob = new Blob([csv], {type:'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'MHO_Leave_System_Audit.csv';
  a.click();
  URL.revokeObjectURL(url);
  toast('Data stream converted into spreadsheet asset.', 'success');
}

/* ================= FILE LEAVE REQUEST (Staff) ================= */
function viewFileLeave(){
  let options = "";
  if (session.role === 'head') {
    options = employees.map(e=>`<option value="${e.id}">${e.name}</option>`).join('');
  } else {
    const individual = employees.find(e => e.id === session.employeeId);
    options = individual ? `<option value="${individual.id}">${individual.name}</option>` : `<option value="">Profile Missing</option>`;
  }

  const individualHistory = leaveRequests.filter(l => l.employeeId === session.employeeId);

  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Staff Work Action</div>
        <h2>Execute Leave Application Filing</h2>
      </div>
    </div>
    <div class="grid cols-2">
      <div class="card">
        <h4 style="margin-bottom:14px;">Interactive Request Submission Terminal</h4>
        <div class="form-row">
          <label>Filing Personnel Object</label>
          <select id="lr-employee" onchange="previewDSS()">${options}</select>
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>Leave Type Specification</label>
            <select id="lr-type" onchange="previewDSS()">
              <option value="SL">Sick Leave (SL Balance)</option>
              <option value="VL">Vacation Leave (VL Balance)</option>
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>Start Boundary Date</label>
            <input type="date" id="lr-start" value="${fmtDate(addDays(today,1))}" onchange="previewDSS()">
          </div>
          <div class="form-row">
            <label>End Boundary Date</label>
            <input type="date" id="lr-end" value="${fmtDate(addDays(today,1))}" onchange="previewDSS()">
          </div>
        </div>
        <div class="form-row">
          <label>Formal Reason / Justification Narrative</label>
          <textarea id="lr-reason" rows="3" placeholder="Explain reasoning parameters precisely..."></textarea>
        </div>
        <div id="dss-preview"></div>
        <div class="modal-actions" style="justify-content:flex-start;margin-top:18px;">
          <button class="btn gold" onclick="submitLeaveRequest()">Commit Application Entry</button>
        </div>
      </div>
      <div class="card">
        <h4 style="margin-bottom:14px;">My Transmitted Requests Log Ledger</h4>
        <div class="table-wrap">${leaveRequestsTable(individualHistory.slice().sort((a,b)=>b.id-a.id))}</div>
      </div>
    </div>
  `;
}

function previewDSS(){
  const empSelect = document.getElementById('lr-employee');
  if(!empSelect || !empSelect.value) return;
  const employeeId = parseInt(empSelect.value);
  const type = document.getElementById('lr-type').value;
  const start = document.getElementById('lr-start').value;
  const end = document.getElementById('lr-end').value;
  const box = document.getElementById('dss-preview');
  if(!box) return;

  if(!start || !end || new Date(end) < new Date(start)){
    box.innerHTML = `<div class="dss-box warn"><b>DSS System Warning Boundary</b>Input appropriate dynamic dates to build telemetry.</div>`;
    return;
  }
  const r = evaluateLeaveRequest(employeeId, type, start, end);
  box.innerHTML = `<div class="dss-box ${r.tone}"><b>Automated System Diagnostic Prediction: ${r.verdict}</b>${r.message}</div>`;
}

function submitLeaveRequest(){
  const employeeId = parseInt(document.getElementById('lr-employee').value);
  const type = document.getElementById('lr-type').value;
  const start = document.getElementById('lr-start').value;
  const end = document.getElementById('lr-end').value;
  const reason = document.getElementById('lr-reason').value.trim();

  if(!employeeId) { toast('No valid profile mapped to user context.', 'danger'); return; }
  if(!start || !end || new Date(end) < new Date(start)){ toast('Selected constraints are temporal errors.', 'danger'); return; }
  if(!reason){ toast('Please fill out the narrative text argument field.', 'danger'); return; }

  leaveRequests.push({
    id: ++idCounter, employeeId, type, startDate:start, endDate:end,
    reason, dateFiled: fmtDate(today), status:"Pending"
  });
  toast('Application stacked cleanly to the execution database queue.', 'success');
  persistData();
  renderTab();
}

/* ================= DSS RECOMMENDATIONS (Head) ================= */
function viewDSS(){
  if (session.role !== 'head') return `<div class="card empty-state">Security Violation Exception.</div>`;
  const pending = leaveRequests.filter(l=>l.status==='Pending');
  if(!pending.length){
    return `
      <div class="topbar"><div class="titles"><div class="crumb">Decision Support Module</div><h2>DSS Recommendations Panel Engine</h2></div></div>
      <div class="card"><div class="empty-state">Database structure returns zero elements awaiting verification. System balanced.</div></div>
    `;
  }
  const cards = pending.map(l=>{
    const emp = employees.find(e=>e.id===l.employeeId);
    const r = evaluateLeaveRequest(l.employeeId, l.type, l.startDate, l.endDate);
    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="flex-between">
          <div>
            <b style="color:var(--navy-dark);">${emp ? emp.name : 'Unknown'}</b>
            <div class="small-muted">${emp ? emp.position : ''} &middot; Received ${niceDate(l.dateFiled)}</div>
          </div>
          <span class="pill pending">Awaiting Decision Signature</span>
        </div>
        <div class="divider"></div>
        <div class="grid cols-3" style="margin-bottom:0;">
          <div><div class="small-muted">Category Module</div><b>${l.type === 'SL' ? 'Sick Tracking' : 'Vacation Allocation'}</b></div>
          <div><div class="small-muted">Dates Requested</div><b>${niceDate(l.startDate)} &rarr; ${niceDate(l.endDate)}</b></div>
          <div><div class="small-muted">Isolated Ledger State</div><b>${r.balance} Days Left</b></div>
        </div>
        <p style="margin-top:12px;font-size:13px;"><span class="small-muted">Reason Narrative: </span>${l.reason}</p>
        <div class="dss-box ${r.tone}"><b>DSS Processing Optimization Output: ${r.verdict}</b>${r.message}</div>
        <div class="modal-actions" style="margin-top:16px;">
          <button class="btn danger sm" onclick="decideLeave(${l.id}, 'Declined')">Decline Request</button>
          <button class="btn gold sm" onclick="decideLeave(${l.id}, 'Approved')">Approve Authorization</button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Decision Support Module</div>
        <h2>DSS Machine Learning & Logic Output Core</h2>
      </div>
    </div>
    ${cards}
  `;
}

function decideLeave(id, decision){
  if(session.role !== 'head') return;

  const l = leaveRequests.find(x=>x.id===id);
  const emp = employees.find(e=>e.id===l.employeeId);
  
  if(decision === 'Approved' && emp){
    const days = daysBetweenInclusive(l.startDate, l.endDate);
    if(emp[l.type] < days){
      if(!confirm(`Exceeds ${emp.name}'s current balance pool! Proceed with forced override?`)) return;
      emp[l.type] = 0;
    } else {
      emp[l.type] -= days;
    }
  }
  
  l.status = decision;
  toast(`Action recorded: Profile transition set to ${decision}.`, decision==='Approved' ? 'success' : 'danger');
  persistData();
  renderTab();
}

/* ================= STAFFING & CONFLICTS (Head) ================= */
function viewStaffing(){
  if (session.role !== 'head') return `<div class="card empty-state">Security Violation Exception.</div>`;
  const dates = [];
  for(let i=0;i<10;i++) dates.push(fmtDate(addDays(today,i)));

  const rows = dates.map(date=>{
    const onDuty = schedules.filter(s=>s.date===date).length;
    const onLeave = leaveRequests.filter(l=>l.status==='Approved' && overlaps(l.startDate,l.endDate,date,date)).length;
    const pctCoverage = employees.length ? Math.round((onDuty/employees.length)*100) : 0;
    const risk = pctCoverage < 35 ? 'conflict' : pctCoverage < 60 ? 'pending' : 'ok';
    const riskLabel = pctCoverage < 35 ? 'Critical Staff Warning' : pctCoverage < 60 ? 'Stable Alert' : 'Nominal';
    return `<tr>
      <td><b>${niceDate(date)}</b></td>
      <td><b>${onDuty} Assigned</b> / ${employees.length} Members</td>
      <td>${onLeave} Absent Elements</td>
      <td><div class="progress ${pctCoverage<35?'low':pctCoverage<60?'mid':''}" style="width:120px;"><div style="width:${pctCoverage}%"></div></div></td>
      <td><span class="pill ${risk}">${riskLabel}</span></td>
    </tr>`;
  }).join('');

  const pendingConflicts = leaveRequests.filter(l=>{
    if(l.status !== 'Pending') return false;
    return evaluateLeaveRequest(l.employeeId, l.type, l.startDate, l.endDate).hasConflict;
  });

  const conflictRows = pendingConflicts.map(l=>{
    const emp = employees.find(e=>e.id===l.employeeId);
    const r = evaluateLeaveRequest(l.employeeId, l.type, l.startDate, l.endDate);
    return `<tr>
      <td><b>${emp ? emp.name : 'Unknown'}</b></td>
      <td>${niceDate(l.startDate)} &rarr; ${niceDate(l.endDate)}</td>
      <td><span class="pill declined">${r.conflictingShifts.length} Shift Contradictions</span></td>
    </tr>`;
  }).join('');

  return `
    <div class="topbar">
      <div class="titles">
        <div class="crumb">Decision Support Module</div>
        <h2>10-Day Operational Forecast Monitor</h2>
      </div>
    </div>
    <div class="section-title"><h3>Rolling Horizon Resource Availability Projection</h3></div>
    <div class="card table-wrap">
      <table>
        <thead><tr><th>Date Node</th><th>Active Allocation</th><th>Approved Exits</th><th>Capacity Gauge</th><th>Evaluated Risk Index</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="section-title"><h3>Identified Active Overlap Collisions</h3></div>
    <div class="card table-wrap">
      ${conflictRows ? `<table><thead><tr><th>Clashing Employee Entity</th><th>Time Bounds Selected</th><th>Conflict Metrics</th></tr></thead><tbody>${conflictRows}</tbody></table>`
      : `<div class="empty-state">No timeline constraint overlapping validation collisions recorded.</div>`}
    </div>
  `;
}

/* -------------------- INITIALIZATION LOOP -------------------- */
document.addEventListener('DOMContentLoaded', () => {
  initializeData();
  window.addEventListener('keydown', (e)=>{ if(e.key==='Escape') closeModal(); });
});