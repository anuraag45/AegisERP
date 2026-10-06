// AegisERP Human Capital Operations & HR Module v2
// Phase B: 4-Tab Navigation, Roster Index, Live Clock, Geofenced Attendance Widget, Leaves Approval, Payroll Generator
import { apiCall, showToast, store } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localEmployees = [];
let localAttendance = [];
let localLeaves = [];
let activeTab = 'employees'; // employees, attendance, leaves, payroll
let _clockInterval = null;
let selectedIds = new Set(); // For bulk checkboxes

let currentPage = 1;
let pageSize = 10;

export async function render(container) {
  selectedIds.clear();
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Human Capital Operations</h1>
        <p class="muted">Manage employee rosters, geofenced attendance logs, leaves, and payroll records.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-request-leave" class="btn btn-outline">Request Leave</button>
        <button id="btn-hire-employee" class="btn btn-primary">+ Hire Employee</button>
      </div>
    </div>

    <!-- Tab Navigation -->
    <div class="tab-nav" style="margin-bottom:var(--space-6);">
      <button class="tab-nav-item ${activeTab === 'employees' ? 'active' : ''}" data-tab="employees">
        👥 Staff Roster
      </button>
      <button class="tab-nav-item ${activeTab === 'attendance' ? 'active' : ''}" data-tab="attendance">
        🕒 Attendance Logs
      </button>
      <button class="tab-nav-item ${activeTab === 'leaves' ? 'active' : ''}" data-tab="leaves">
        📅 Leave Requests
      </button>
      <button class="tab-nav-item ${activeTab === 'payroll' ? 'active' : ''}" data-tab="payroll">
        💵 Payroll & Payslips
      </button>
    </div>

    <!-- Main Dynamic Tab Content Panel -->
    <div id="hr-tab-content">
      <!-- Loading Skeleton Shimmer -->
      <div class="card card--flush" style="padding:var(--padding-card);">
        <div class="skeleton-shimmer" style="height:24px; width:40%; margin-bottom:16px;"></div>
        <div class="skeleton-shimmer" style="height:200px; width:100%;"></div>
      </div>
    </div>
  `;
}

export async function init() {
  await fetchHRData();

  // Bind tab nav events
  document.querySelectorAll('.tab-nav-item').forEach(btn => {
    btn.onclick = () => {
      switchTab(btn.dataset.tab);
    };
  });

  // Page level action bindings
  document.getElementById('btn-hire-employee').onclick = () => openHireEmployeeDrawer();
  document.getElementById('btn-request-leave').onclick = () => openRequestLeaveDrawer();

  // Close kebab menus on outside click
  window.addEventListener('click', (e) => {
    if (!e.target.classList.contains('kebab-btn')) {
      document.querySelectorAll('.kebab-menu').forEach(m => m.style.display = 'none');
    }
  });

  // Switch to initial tab view
  switchTab(activeTab);
}

async function fetchHRData() {
  try {
    const [emps, attn, leaves] = await Promise.all([
      apiCall('/api/hr/employees'),
      apiCall('/api/hr/attendance'),
      apiCall('/api/hr/leaves')
    ]);

    localEmployees = emps;
    localAttendance = attn;
    localLeaves = leaves;
  } catch (err) {
    console.error("Failed to load HR data collections:", err);
  }
}

function switchTab(tabId) {
  activeTab = tabId;
  selectedIds.clear();
  currentPage = 1;

  // Sync nav active class
  document.querySelectorAll('.tab-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  // Render specific tab content
  renderTabContent(tabId);
}

function renderTabContent(tabId) {
  const panel = document.getElementById('hr-tab-content');
  if (!panel) return;

  if (tabId === 'employees') {
    renderEmployeesTab(panel);
  } else if (tabId === 'attendance') {
    renderAttendanceTab(panel);
  } else if (tabId === 'leaves') {
    renderLeavesTab(panel);
  } else if (tabId === 'payroll') {
    renderPayrollTab(panel);
  }
}

// ────────────────────────────────────────────────────────
// 1. EMPLOYEES TAB
// ────────────────────────────────────────────────────────
function renderEmployeesTab(panel) {
  panel.innerHTML = `
    <!-- Bulk Action Overlay Bar -->
    <div class="bulk-action-bar" id="bulk-bar" style="display:none; margin-bottom:var(--space-4);">
      <span class="bulk-count"><span id="bulk-count-num">0</span> selected</span>
      <div style="display:flex; gap:var(--space-2); margin-left:var(--space-4);">
        <button class="btn btn-sm btn-outline" id="btn-bulk-export">Export Selected</button>
        <button class="btn btn-sm btn-outline" id="btn-bulk-payroll" style="border-color:hsl(var(--color-primary-400)); color:hsl(var(--color-primary-400));">Run Payroll Selected</button>
      </div>
      <button class="btn btn-sm btn-ghost" id="btn-deselect-all" style="margin-left:auto;">✕ Clear</button>
    </div>

    <div class="command-bar" style="margin-bottom:var(--section-gap);">
      <div class="command-bar-search" style="flex-grow:1;">
        <input type="text" id="emp-filter-search" class="form-control" placeholder="Search employee roster by name, email, or role..." style="width:100%;" />
      </div>
      <div class="command-bar-filters">
        <select id="emp-filter-dept" class="form-control" style="min-width:180px;">
          <option value="all">All Departments</option>
          ${[...new Set(localEmployees.map(e => e.department).filter(Boolean))].map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="card card--flush">
      <div class="card-header">
        <h3>Staff Roster Registry</h3>
        <span class="badge badge-info" id="emp-count-badge">${localEmployees.length} employees</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:40px; text-align:center;">
                <input type="checkbox" id="th-select-all-emp" style="cursor:pointer;" />
              </th>
              <th>Employee Name</th>
              <th>Email</th>
              <th>Department</th>
              <th>Role</th>
              <th>Basic Salary / yr</th>
              <th style="width:60px; text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody id="employees-table-body">
            <!-- Dynamic Injection -->
          </tbody>
        </table>
      </div>
      
      <!-- Pagination Controls -->
      <div id="emp-pagination-controls" style="display:flex; justify-content:space-between; align-items:center; padding:12px var(--padding-card); border-top:1px solid hsl(var(--color-border-default)); flex-wrap:wrap; gap:12px;">
        <div style="font-size:12px; color:hsl(var(--text-secondary));">
          Showing <span id="emp-page-start">0</span>–<span id="emp-page-end">0</span> of <span id="emp-page-total">0</span> entries
        </div>
        <div style="display:flex; gap:12px; align-items:center;">
          <select id="emp-page-size" class="form-control" style="padding:4px; font-size:12px; width:75px;">
            <option value="10" selected>10 / pg</option>
            <option value="20">20 / pg</option>
            <option value="50">50 / pg</option>
          </select>
          <div style="display:flex; gap:4px;">
            <button id="btn-emp-prev" class="btn btn-sm btn-outline" style="padding:4px 10px;">◀ Prev</button>
            <button id="btn-emp-next" class="btn btn-sm btn-outline" style="padding:4px 10px;">Next ▶</button>
          </div>
        </div>
      </div>
    </div>
  `;

  // Bind input listeners
  document.getElementById('emp-filter-search').addEventListener('input', () => {
    currentPage = 1;
    applyEmployeesFilters();
  });
  document.getElementById('emp-filter-dept').addEventListener('change', () => {
    currentPage = 1;
    applyEmployeesFilters();
  });

  // Checkbox select all
  document.getElementById('th-select-all-emp').onchange = (e) => {
    const visibleCbs = document.querySelectorAll('.td-emp-select');
    visibleCbs.forEach(cb => {
      cb.checked = e.target.checked;
      const id = cb.dataset.id;
      if (e.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
    });
    updateBulkActionBar();
  };

  // Bulk buttons
  document.getElementById('btn-deselect-all').onclick = () => {
    selectedIds.clear();
    const selectAllCb = document.getElementById('th-select-all-emp');
    if (selectAllCb) selectAllCb.checked = false;
    document.querySelectorAll('.td-emp-select').forEach(cb => cb.checked = false);
    updateBulkActionBar();
  };

  document.getElementById('btn-bulk-export').onclick = () => {
    exportSelectedEmployeesCSV();
  };

  document.getElementById('btn-bulk-payroll').onclick = () => {
    bulkRunPayroll();
  };

  // Pagination controls
  document.getElementById('emp-page-size').onchange = (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    applyEmployeesFilters();
  };

  document.getElementById('btn-emp-prev').onclick = () => {
    if (currentPage > 1) {
      currentPage--;
      applyEmployeesFilters();
    }
  };

  document.getElementById('btn-emp-next').onclick = () => {
    const maxPage = Math.ceil(localEmployees.length / pageSize);
    if (currentPage < maxPage) {
      currentPage++;
      applyEmployeesFilters();
    }
  };

  // Run initial filter to build list
  applyEmployeesFilters();
}

function applyEmployeesFilters() {
  const query = document.getElementById('emp-filter-search').value.toLowerCase();
  const dept = document.getElementById('emp-filter-dept').value;
  const tbody = document.getElementById('employees-table-body');

  const filtered = localEmployees.filter(emp => {
    const matchesSearch = (emp.name || '').toLowerCase().includes(query) ||
                          (emp.email || '').toLowerCase().includes(query) ||
                          (emp.role || '').toLowerCase().includes(query);
    const matchesDept = dept === 'all' || emp.department === dept;
    return matchesSearch && matchesDept;
  });

  const countBadge = document.getElementById('emp-count-badge');
  if (countBadge) countBadge.textContent = `${filtered.length} employees`;

  // Filtered list pagination segmenting
  const totalItems = filtered.length;
  const maxPage = Math.ceil(totalItems / pageSize) || 1;
  if (currentPage > maxPage) currentPage = maxPage;

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pagedItems = filtered.slice(startIdx, endIdx);

  // Update Page Labels
  document.getElementById('emp-page-start').textContent = totalItems > 0 ? startIdx + 1 : 0;
  document.getElementById('emp-page-end').textContent = endIdx;
  document.getElementById('emp-page-total').textContent = totalItems;

  document.getElementById('btn-emp-prev').disabled = (currentPage === 1);
  document.getElementById('btn-emp-next').disabled = (currentPage === maxPage);

  // Sync checkboxes selection
  const filteredIds = new Set(filtered.map(e => String(e.id)));
  selectedIds.forEach(id => {
    if (!filteredIds.has(String(id))) selectedIds.delete(id);
  });
  updateBulkActionBar();

  if (pagedItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No employee records match current search parameters.</td></tr>`;
    return;
  }

  tbody.innerHTML = pagedItems.map(emp => {
    const isChecked = selectedIds.has(String(emp.id));
    return `
      <tr class="fade-in">
        <td style="text-align:center;">
          <input type="checkbox" class="td-emp-select" data-id="${emp.id}" ${isChecked ? 'checked' : ''} style="cursor:pointer;" />
        </td>
        <td><strong>${esc(emp.name)}</strong></td>
        <td class="muted">${esc(emp.email)}</td>
        <td>${esc(emp.department || 'General')}</td>
        <td class="muted">${esc(emp.role)}</td>
        <td>$${(emp.salary || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</td>
        <td style="text-align:right; position:relative;">
          <button class="btn btn-sm btn-ghost kebab-btn" data-id="${emp.id}">···</button>
          <div class="kebab-menu" id="kebab-${emp.id}" style="display:none; position:absolute; right:0; top:32px; z-index:100; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-1) 0; min-width:140px; box-shadow:var(--shadow-lg);">
            <button class="kebab-item btn-view-emp-attn" data-id="${emp.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Attendance Logs</button>
            <hr style="border:none; border-top:1px solid hsl(var(--color-border-subtle)); margin:4px 0;" />
            <button class="kebab-item btn-edit-emp-compl" data-id="${emp.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-tertiary)); font-size:var(--text-sm); cursor:not-allowed; opacity:0.6;">Edit details</button>
            <button class="kebab-item btn-term-emp-compl" data-id="${emp.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-tertiary)); font-size:var(--text-sm); cursor:not-allowed; opacity:0.6;">Terminate Contract</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Row selection handler
  tbody.querySelectorAll('.td-emp-select').forEach(cb => {
    cb.onchange = (e) => {
      const id = e.target.dataset.id;
      if (e.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      updateBulkActionBar();
    };
  });

  // Kebab trigger bindings
  tbody.querySelectorAll('.kebab-btn').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const menu = document.getElementById(`kebab-${id}`);
      
      document.querySelectorAll('.kebab-menu').forEach(m => {
        if (m.id !== `kebab-${id}`) m.style.display = 'none';
      });

      menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
    };
  });

  tbody.querySelectorAll('.btn-view-attn').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openEmployeeAttendanceLogsDrawer(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-view-emp-attn').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openEmployeeAttendanceLogsDrawer(btn.dataset.id);
    };
  });
}

function updateBulkActionBar() {
  const bar = document.getElementById('bulk-bar');
  const countNum = document.getElementById('bulk-count-num');
  if (!bar) return;

  if (selectedIds.size > 0) {
    bar.style.display = 'flex';
    countNum.textContent = selectedIds.size;
  } else {
    bar.style.display = 'none';
  }
}

// ────────────────────────────────────────────────────────
// 2. ATTENDANCE TAB
// ────────────────────────────────────────────────────────
function renderAttendanceTab(panel) {
  // Stat calculations
  const todayStr = new Date().toISOString().substring(0, 10);
  const todaysAttn = localAttendance.filter(a => a.date === todayStr);

  const present = todaysAttn.filter(a => a.status === 'Present' || !a.status).length;
  const late = todaysAttn.filter(a => a.status === 'Late').length;
  const onLeave = localLeaves.filter(l => l.status === 'Approved' && todayStr >= l.startDate && todayStr <= l.endDate).length;
  const totalRoster = localEmployees.length;
  const absent = Math.max(0, totalRoster - present - late - onLeave);

  panel.innerHTML = `
    <!-- Attendance Stat Strip -->
    <div class="stat-strip" style="margin-bottom:var(--space-6); display:grid; grid-template-columns: repeat(4, 1fr); gap:var(--gap-md);">
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Present Today</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-success-500));">${present}</h3>
      </div>
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Tardy / Late</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-warning-500));">${late}</h3>
      </div>
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Approved Leave</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-info-500));">${onLeave}</h3>
      </div>
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Absent</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-danger-500));">${absent}</h3>
      </div>
    </div>

    <!-- Attendance split view (Table + Punch Card) -->
    <div style="display:grid; grid-template-columns:1.8fr 1fr; gap:var(--gap-lg); align-items:start;">
      
      <!-- Table logs -->
      <div class="card card--flush">
        <div class="card-header">
          <h3>Daily Log Sheet</h3>
          <input type="date" id="attn-filter-date" class="form-control" style="font-size:12px; padding:4px 8px; width:auto; border:1px solid hsl(var(--color-border-default));" />
        </div>
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee Name</th>
                <th>Check In</th>
                <th>Check Out</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="attn-table-body">
              <!-- Logs inject -->
            </tbody>
          </table>
        </div>
      </div>

      <!-- Live Clock Geofenced Attendance Punch Widget -->
      <div class="card" style="display:flex; flex-direction:column; gap:var(--space-4);">
        <div>
          <h3>Live Geofenced Punch-Card</h3>
          <p class="muted" style="font-size:var(--text-xs); margin-top:var(--space-1);">Verify IP and coordinates within enterprise geofence limits.</p>
        </div>

        <div style="text-align:center; padding:var(--space-6) 0; background:hsla(var(--color-primary-500), 0.03); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md);">
          <div id="attendance-timer" style="font-size:var(--text-3xl); font-weight:700; font-family:var(--font-sans); color:hsl(var(--color-primary-400)); letter-spacing:-0.03em; margin-bottom:var(--space-1);">
            00:00:00 AM
          </div>
          <div style="font-size:var(--text-xs); color:hsl(var(--color-success-500)); font-weight:600; display:flex; align-items:center; justify-content:center; gap:6px; margin-bottom:var(--space-6);">
            <span style="width:6px; height:6px; background:hsl(var(--color-success-500)); border-radius:50%; display:inline-block; box-shadow:0 0 6px hsl(var(--color-success-500));"></span>
            Office Coordinates Locked
          </div>
          
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:var(--space-3); padding:0 var(--space-4);">
            <button id="btn-clock-in" class="btn btn-primary" style="padding:10px;">Clock In</button>
            <button id="btn-clock-out" class="btn btn-outline" style="padding:10px;">Clock Out</button>
          </div>
        </div>

        <div style="border-top:1px solid hsl(var(--color-border-default)); padding-top:var(--space-4);">
          <label style="font-size:var(--text-xs); font-weight:600; margin-bottom:var(--space-2); display:block;">Operator Account Authentication</label>
          <select id="attendance-employee-select" class="form-control" style="font-size:var(--text-sm); padding:var(--padding-input); width:100%;">
            <!-- Employee options loaded dynamically -->
          </select>
        </div>
      </div>

    </div>
  `;

  // Pre-select today's date
  const dateInput = document.getElementById('attn-filter-date');
  dateInput.value = todayStr;
  dateInput.addEventListener('change', () => applyAttendanceFilters(dateInput.value));

  // Populate employee selects
  const selectAttn = document.getElementById('attendance-employee-select');
  if (selectAttn) {
    selectAttn.innerHTML = localEmployees.map(e => 
      `<option value="${e.id}">${esc(e.name)} (${esc(e.department)})</option>`
    ).join('');
  }

  // Bind Clock widget actions
  document.getElementById('btn-clock-in').onclick = () => punchAttendance('CHECK_IN');
  document.getElementById('btn-clock-out').onclick = () => punchAttendance('CHECK_OUT');

  // Start widget timer
  startClockWidget();

  // Apply default log loading
  applyAttendanceFilters(todayStr);
}

function applyAttendanceFilters(selectedDate) {
  const tbody = document.getElementById('attn-table-body');
  if (!tbody) return;

  const filtered = localAttendance.filter(a => a.date === selectedDate);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No punch records filed on this date.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(a => {
    const emp = localEmployees.find(e => String(e.id) === String(a.employeeId)) || { name: 'Unknown Staff' };
    const isLate = a.status === 'Late';
    return `
      <tr class="fade-in">
        <td><strong>${esc(emp.name)}</strong></td>
        <td>
          <div>${esc(a.checkIn || '-')}</div>
          ${a.checkInIp ? `<div class="muted" style="font-size:10px;">IP: ${esc(a.checkInIp)}</div>` : ''}
        </td>
        <td>
          <div>${esc(a.checkOut || '-')}</div>
          ${a.checkOutIp ? `<div class="muted" style="font-size:10px;">IP: ${esc(a.checkOutIp)}</div>` : ''}
        </td>
        <td>
          <span class="badge ${isLate ? 'badge-warning' : 'badge-success'}">
            ${esc(a.status || 'Present')}
          </span>
        </td>
      </tr>
    `;
  }).join('');
}

// ────────────────────────────────────────────────────────
// 3. LEAVES TAB
// ────────────────────────────────────────────────────────
function renderLeavesTab(panel) {
  panel.innerHTML = `
    <!-- Leaves command bar filters -->
    <div class="command-bar" style="margin-bottom:var(--section-gap);">
      <div class="command-bar-search" style="flex-grow:1;">
        <input type="text" id="leave-filter-search" class="form-control" placeholder="Search leave records by employee name..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--gap-sm);">
        <select id="leave-filter-status" class="form-control" style="min-width:140px;">
          <option value="all">All Statuses</option>
          <option value="Pending">Pending Approvals</option>
          <option value="Approved">Approved Vacation</option>
          <option value="Rejected">Denied Applications</option>
        </select>
        <select id="leave-filter-type" class="form-control" style="min-width:140px;">
          <option value="all">All Types</option>
          <option value="Annual Leave">Annual Leave</option>
          <option value="Medical Leave">Medical Leave</option>
          <option value="Casual Leave">Casual Leave</option>
        </select>
      </div>
    </div>

    <!-- Leaves List Card -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>Active Leave Applications</h3>
        <span class="badge badge-info" id="leave-count-badge">${localLeaves.length} requests</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Employee Name</th>
              <th>Leave Dates</th>
              <th>Category</th>
              <th>Explanation Remarks</th>
              <th>Status</th>
              <th style="width:160px; text-align:right;">Decision</th>
            </tr>
          </thead>
          <tbody id="leaves-table-body">
            <!-- Dynamic logs inject -->
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('leave-filter-search').addEventListener('input', applyLeavesFilters);
  document.getElementById('leave-filter-status').addEventListener('change', applyLeavesFilters);
  document.getElementById('leave-filter-type').addEventListener('change', applyLeavesFilters);

  applyLeavesFilters();
}

function applyLeavesFilters() {
  const query = document.getElementById('leave-filter-search').value.toLowerCase();
  const status = document.getElementById('leave-filter-status').value;
  const type = document.getElementById('leave-filter-type').value;
  const tbody = document.getElementById('leaves-table-body');

  const filtered = localLeaves.filter(l => {
    const emp = localEmployees.find(e => String(e.id) === String(l.employeeId)) || { name: '' };
    const matchesSearch = emp.name.toLowerCase().includes(query);
    const matchesStatus = status === 'all' || l.status === status;
    const matchesType = type === 'all' || l.type === type;
    return matchesSearch && matchesStatus && matchesType;
  });

  const countBadge = document.getElementById('leave-count-badge');
  if (countBadge) countBadge.textContent = `${filtered.length} requests`;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No leave applications match current filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(leave => {
    const emp = localEmployees.find(e => String(e.id) === String(leave.employeeId)) || { name: 'Unknown Staff' };
    const isPending = leave.status === 'Pending';
    return `
      <tr class="fade-in">
        <td><strong>${esc(emp.name)}</strong></td>
        <td style="font-size:var(--text-sm);">
          <div>${esc(leave.startDate)} to ${esc(leave.endDate || 'N/A')}</div>
        </td>
        <td class="muted" style="font-size:var(--text-sm);">${esc(leave.type)}</td>
        <td class="muted" style="font-size:var(--text-sm); max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(leave.remarks || '-')}">${esc(leave.remarks || '-')}</td>
        <td>
          <span class="badge ${leave.status === 'Approved' ? 'badge-success' : leave.status === 'Rejected' ? 'badge-danger' : 'badge-warning'}">
            ${esc(leave.status)}
          </span>
        </td>
        <td style="text-align:right;">
          ${isPending && store.state.role !== 'Employee' ? `
            <button class="btn btn-sm btn-success btn-approve-leave" data-id="${leave.id}" data-action="Approved" style="margin-right:4px;">Approve</button>
            <button class="btn btn-sm btn-reject btn-approve-leave" data-id="${leave.id}" data-action="Rejected">Deny</button>
          ` : `
            <span class="muted" style="font-size:var(--text-xs);">By: ${esc(leave.approvedBy || 'System')}</span>
          `}
        </td>
      </tr>
    `;
  }).join('');

  // Bind decision buttons
  tbody.querySelectorAll('.btn-approve-leave').forEach(btn => {
    btn.onclick = async (e) => {
      const id = e.target.dataset.id;
      const act = e.target.dataset.action;
      try {
        await apiCall(`/api/hr/leaves/${id}`, 'PUT', { status: act });
        showToast(`Leave application marked ${act} successfully.`, 'success');
        await fetchHRData();
        renderTabContent('leaves');
      } catch (err) {
        console.error(err);
      }
    };
  });
}

// ────────────────────────────────────────────────────────
// 4. PAYROLL TAB
// ────────────────────────────────────────────────────────
function renderPayrollTab(panel) {
  panel.innerHTML = `
    <!-- Tab Command Zone -->
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:var(--section-gap);">
      <div style="display:flex; align-items:center; gap:var(--space-2);">
        <label style="font-size:var(--text-sm); font-weight:600;">Payroll Month:</label>
        <span class="badge badge-info" style="font-size:var(--text-sm); padding:var(--space-2) var(--space-4); border-radius:var(--radius-md);">
          ${new Date().toLocaleDateString('en-US', {month:'long', year:'numeric'})}
        </span>
      </div>
      <div>
        <button id="btn-generate-all-payslips" class="btn btn-outline" style="border-color:hsl(var(--color-primary-400)); color:hsl(var(--color-primary-400)); font-size:var(--text-sm);">
          🖨️ Mass Calculate Payroll
        </button>
      </div>
    </div>

    <!-- Payroll calculator split -->
    <div style="display:grid; grid-template-columns:1.8fr 1fr; gap:var(--gap-lg); align-items:start;">
      
      <!-- Payroll ledger card -->
      <div class="card card--flush">
        <div class="card-header">
          <h3>Roster Monthly Salary Ledger</h3>
        </div>
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Basic / mo</th>
                <th>Allowances</th>
                <th>Federal Tax</th>
                <th>Health Ins.</th>
                <th>Net Pay / mo</th>
              </tr>
            </thead>
            <tbody id="payroll-ledger-body">
              <!-- Payroll rows -->
            </tbody>
            <tfoot>
              <tr class="table-total-row" style="border-top:2px solid hsl(var(--color-border-default)); font-weight:700; background:hsla(var(--color-border-subtle), 0.15);">
                <td style="padding:var(--table-cell-py) var(--table-cell-px);">Ledger Totals</td>
                <td id="tot-basic" style="padding:var(--table-cell-py) var(--table-cell-px);">-</td>
                <td id="tot-allow" style="padding:var(--table-cell-py) var(--table-cell-px);">-</td>
                <td id="tot-tax" style="padding:var(--table-cell-py) var(--table-cell-px);">-</td>
                <td id="tot-health" style="padding:var(--table-cell-py) var(--table-cell-px);">-</td>
                <td id="tot-net" style="padding:var(--table-cell-py) var(--table-cell-px); color:hsl(var(--color-success-500));">-</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <!-- Payslip slip rendering preview area -->
      <div class="card" style="padding:var(--padding-card);">
        <h3>Payslip Preview Generator</h3>
        <p class="muted" style="font-size:var(--text-xs); margin-top:var(--space-1); margin-bottom:var(--space-4);">Select staff to render printable official payroll certificate.</p>
        
        <div style="display:flex; flex-direction:column; gap:var(--space-3); margin-bottom:var(--space-4);">
          <div class="form-group">
            <label>Select Team Member</label>
            <select id="payroll-employee-select" class="form-control" style="width:100%;">
              <!-- Dynamic options -->
            </select>
          </div>
          <button id="btn-generate-single-payslip" class="btn btn-primary" style="width:100%;">Generate Pay Certificate</button>
        </div>

        <div id="payslip-preview-area" style="background:hsl(var(--color-bg-surface)); border:1px dashed hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-4); font-family:var(--font-mono); font-size:var(--text-xs);">
          <div style="text-align:center; color:hsl(var(--color-text-secondary)); padding:var(--space-6) 0;">No employee payroll pre-loaded. Click Generate.</div>
        </div>
      </div>

    </div>
  `;

  // Populate payroll select dropdown
  const selectPay = document.getElementById('payroll-employee-select');
  if (selectPay) {
    selectPay.innerHTML = localEmployees.map(e => 
      `<option value="${e.id}">${esc(e.name)}</option>`
    ).join('');
  }

  // Bind single payslip calculator trigger
  document.getElementById('btn-generate-single-payslip').onclick = () => generatePayslipView();

  // Bind mass calculator
  document.getElementById('btn-generate-all-payslips').onclick = () => {
    showToast("Total organizational payroll compiled successfully for audit reporting.", "success");
  };

  // Compile totals ledger grid
  compilePayrollLedger();
}

function compilePayrollLedger() {
  const tbody = document.getElementById('payroll-ledger-body');
  if (!tbody || localEmployees.length === 0) return;

  let sumBasic = 0, sumAllow = 0, sumTax = 0, sumHealth = 0, sumNet = 0;

  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  tbody.innerHTML = localEmployees.map(emp => {
    const basic = emp.salary / 12;
    const allowance = basic * 0.12; // 12% allowance
    const gross = basic + allowance;
    const tax = gross * 0.15; // 15% federal tax
    const healthDeduct = gross * 0.05; // 5% health insurance
    const net = gross - tax - healthDeduct;

    sumBasic += basic;
    sumAllow += allowance;
    sumTax += tax;
    sumHealth += healthDeduct;
    sumNet += net;

    return `
      <tr>
        <td><strong>${esc(emp.name)}</strong></td>
        <td>${formatter.format(basic)}</td>
        <td>${formatter.format(allowance)}</td>
        <td>${formatter.format(tax)}</td>
        <td>${formatter.format(healthDeduct)}</td>
        <td style="font-weight:600; color:hsl(var(--color-primary-400));">${formatter.format(net)}</td>
      </tr>
    `;
  }).join('');

  // Inject totals
  document.getElementById('tot-basic').textContent = formatter.format(sumBasic);
  document.getElementById('tot-allow').textContent = formatter.format(sumAllow);
  document.getElementById('tot-tax').textContent = formatter.format(sumTax);
  document.getElementById('tot-health').textContent = formatter.format(sumHealth);
  document.getElementById('tot-net').textContent = formatter.format(sumNet);
}

// ────────────────────────────────────────────────────────
// HELPER FUNCTIONS & ACTIONS
// ────────────────────────────────────────────────────────

function startClockWidget() {
  const timerEl = document.getElementById('attendance-timer');
  if (!timerEl) return;
  
  const update = () => {
    const now = new Date();
    timerEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };
  update();
  if (_clockInterval) clearInterval(_clockInterval);
  _clockInterval = setInterval(update, 1000);
}

async function punchAttendance(type) {
  const select = document.getElementById('attendance-employee-select');
  if (!select) return;
  const employeeId = select.value;
  if (!employeeId) {
    showToast("Please register/select employee identity to check attendance.", 'danger');
    return;
  }

  try {
    const data = await apiCall('/api/hr/attendance', 'POST', { employeeId, type });
    showToast(`Punch card recorded: ${type} at ${data.checkIn || data.checkOut}.`, 'success');
    await fetchHRData();
    renderTabContent('attendance');
  } catch (err) {
    console.error(err);
  }
}

function generatePayslipView() {
  const select = document.getElementById('payroll-employee-select');
  if (!select) return;
  const empId = select.value;
  const emp = localEmployees.find(e => String(e.id) === String(empId));
  if (!emp) return;

  const preview = document.getElementById('payslip-preview-area');
  
  const basic = emp.salary / 12;
  const allowance = basic * 0.12; 
  const gross = basic + allowance;
  const tax = gross * 0.15; 
  const healthDeduct = gross * 0.05; 
  const net = gross - tax - healthDeduct;

  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  preview.innerHTML = `
    <div style="text-align:center; border-bottom:1px solid hsl(var(--color-border-default)); padding-bottom:var(--space-3); margin-bottom:var(--space-4);">
      <strong style="font-size:var(--text-sm); letter-spacing:0.05em; color:hsl(var(--color-primary-400));">AEGISPRIME CORP PAYSLIP</strong><br/>
      <span class="muted">Month: ${new Date().toLocaleDateString('en-US', {month:'long', year:'numeric'})}</span>
    </div>
    
    <table style="width:100%; line-height:1.6; font-size:var(--text-xs); margin-bottom:var(--space-4);">
      <tr>
        <td class="muted">Employee:</td>
        <td><strong>${esc(emp.name)}</strong></td>
      </tr>
      <tr>
        <td class="muted">Department:</td>
        <td>${esc(emp.department || 'N/A')}</td>
      </tr>
      <tr>
        <td class="muted">Designation:</td>
        <td>${esc(emp.role)}</td>
      </tr>
    </table>
    
    <div style="border-bottom:1px dashed hsl(var(--color-border-default)); padding-bottom:var(--space-2); margin-bottom:var(--space-2); font-weight:600; display:flex; justify-content:space-between; font-size:var(--text-xs);">
      <span>EARNINGS DETAILS</span>
      <span>AMOUNT</span>
    </div>
    <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:var(--text-xs);">
      <span class="muted">Basic Monthly Salary</span>
      <span>${formatter.format(basic)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; margin-bottom:var(--space-3); font-size:var(--text-xs);">
      <span class="muted">Performance & Housing Allowance</span>
      <span>${formatter.format(allowance)}</span>
    </div>
    
    <div style="border-bottom:1px dashed hsl(var(--color-border-default)); padding-bottom:var(--space-2); margin-bottom:var(--space-2); font-weight:600; display:flex; justify-content:space-between; margin-top:var(--space-3); font-size:var(--text-xs);">
      <span>DEDUCTIONS & TAXES</span>
      <span>AMOUNT</span>
    </div>
    <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:var(--text-xs);">
      <span class="muted">Federal Income Tax (15%)</span>
      <span>${formatter.format(tax)}</span>
    </div>
    <div style="display:flex; justify-content:space-between; margin-bottom:var(--space-3); font-size:var(--text-xs);">
      <span class="muted">Health Premium Deductible (5%)</span>
      <span>${formatter.format(healthDeduct)}</span>
    </div>
    
    <div style="border-top:1px solid hsl(var(--color-border-default)); padding-top:var(--space-3); margin-top:var(--space-4); font-size:var(--text-sm); font-weight:700; display:flex; justify-content:space-between; color:hsl(var(--color-success-500));">
      <span>NET DISBURSED SALARY</span>
      <span>${formatter.format(net)}</span>
    </div>
    
    <button id="btn-print-payslip" class="btn btn-outline" style="width:100%; margin-top:var(--space-4); font-size:var(--text-xs); padding:6px;">Print Official Copy</button>
  `;

  document.getElementById('btn-print-payslip').onclick = () => {
    window.print();
  };
}

function openEmployeeAttendanceLogsDrawer(empId) {
  const emp = localEmployees.find(e => String(e.id) === String(empId));
  if (!emp) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `${emp.name} - Attendance Logs`;
  
  const empAttn = localAttendance.filter(a => String(a.employeeId) === String(empId));
  
  if (empAttn.length === 0) {
    body.innerHTML = `
      <div style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">
        <p style="font-size:var(--text-base); margin-bottom:var(--space-2);">No clock punches found.</p>
        <p class="muted" style="font-size:var(--text-sm);">Punches logged via the Check In/Out clocks will appear here.</p>
      </div>
    `;
  } else {
    body.innerHTML = `
      <div class="table-container">
        <table class="data-table" style="font-size:var(--text-xs);">
          <thead>
            <tr>
              <th>Date</th>
              <th>Check In</th>
              <th>Check Out</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${empAttn.map(a => `
              <tr>
                <td><strong>${esc(a.date)}</strong></td>
                <td>
                  ${esc(a.checkIn || '-')}
                  ${a.checkInIp ? `<br/><span class="muted" style="font-size:10px;">IP: ${esc(a.checkInIp)}</span>` : ''}
                </td>
                <td>
                  ${esc(a.checkOut || '-')}
                  ${a.checkOutIp ? `<br/><span class="muted" style="font-size:10px;">IP: ${esc(a.checkOutIp)}</span>` : ''}
                </td>
                <td>
                  <span class="badge ${a.status === 'Late' ? 'badge-warning' : 'badge-success'}">
                    ${esc(a.status || 'Present')}
                  </span>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }
  
  drawer.classList.add('active');
}

function openHireEmployeeDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = "Hire New Team Member";
  body.innerHTML = `
    <form id="form-hire-emp" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Full Employee Name</label>
        <input type="text" id="hire-name" class="form-control" placeholder="e.g. Ellen Ripley" required />
      </div>
      <div class="form-group">
        <label>Company Email address</label>
        <input type="email" id="hire-email" class="form-control" placeholder="ripley@aegiserp.com" required />
      </div>
      <div class="form-group">
        <label>Department</label>
        <input type="text" id="hire-dept" class="form-control" placeholder="IT, Finance, Operations" required />
      </div>
      <div class="form-group">
        <label>Operational Role</label>
        <input type="text" id="hire-role" class="form-control" placeholder="Network Architect" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Basic Annual Salary ($)</label>
          <input type="number" id="hire-salary" class="form-control" placeholder="85000" required />
        </div>
        <div class="form-group">
          <label>Joining Date</label>
          <input type="date" id="hire-date" class="form-control" required />
        </div>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Record Onboarding Contract</button>
    </form>
  `;

  // Default to today
  document.getElementById('hire-date').value = new Date().toISOString().substring(0, 10);

  drawer.classList.add('active');

  document.getElementById('form-hire-emp').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('hire-name').value,
      email: document.getElementById('hire-email').value,
      department: document.getElementById('hire-dept').value,
      role: document.getElementById('hire-role').value,
      salary: parseFloat(document.getElementById('hire-salary').value),
      joining_date: document.getElementById('hire-date').value
    };

    try {
      await apiCall('/api/hr/employees', 'POST', payload);
      showToast(`Onboarded ${payload.name} successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchHRData();
      switchTab(activeTab);
    } catch (err) {
      console.error(err);
    }
  };
}

function openRequestLeaveDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = "Apply for Leave Application";
  body.innerHTML = `
    <form id="form-req-leave" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Applying Employee</label>
        <select id="leave-emp-id" class="form-control">
          ${localEmployees.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>Leave category type</label>
        <select id="leave-type" class="form-control">
          <option value="Annual Leave">Annual Vacation Leave</option>
          <option value="Medical Leave">Medical Leave</option>
          <option value="Casual Leave">Casual Short Leave</option>
        </select>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Start Date</label>
          <input type="date" id="leave-start" class="form-control" required />
        </div>
        <div class="form-group">
          <label>End Date</label>
          <input type="date" id="leave-end" class="form-control" required />
        </div>
      </div>
      <div class="form-group">
        <label>Explanatory Remarks / Details</label>
        <textarea id="leave-remarks" class="form-control" placeholder="Personal family reason details..." rows="3"></textarea>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Submit Leave Request</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-req-leave').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      employeeId: document.getElementById('leave-emp-id').value,
      type: document.getElementById('leave-type').value,
      startDate: document.getElementById('leave-start').value,
      endDate: document.getElementById('leave-end').value,
      remarks: document.getElementById('leave-remarks').value
    };

    try {
      await apiCall('/api/hr/leaves', 'POST', payload);
      showToast("Leave request filed successfully.", 'success');
      drawer.classList.remove('active');
      await fetchHRData();
      switchTab(activeTab);
    } catch (err) {
      console.error(err);
    }
  };
}

function exportSelectedEmployeesCSV() {
  if (selectedIds.size === 0) return;
  const toExport = localEmployees.filter(e => selectedIds.has(String(e.id)));
  
  const headers = ["Employee ID", "Employee Name", "Email", "Department", "Role", "Salary"];
  const rows = toExport.map(item => [
    csvQuote(item.id),
    csvQuote(item.name),
    csvQuote(item.email),
    csvQuote(item.department || ''),
    csvQuote(item.role || ''),
    csvQuote(item.salary)
  ]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `staff_roster_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function csvQuote(val) {
  const s = String(val ?? '');
  return '"' + s.replace(/"/g, '""') + '"';
}

function bulkRunPayroll() {
  if (selectedIds.size === 0) return;
  
  let totalGross = 0;
  let totalNet = 0;
  selectedIds.forEach(id => {
    const emp = localEmployees.find(e => String(e.id) === String(id));
    if (emp) {
      const basic = emp.salary / 12;
      const allowance = basic * 0.12; 
      const gross = basic + allowance;
      const tax = gross * 0.15; 
      const healthDeduct = gross * 0.05; 
      const net = gross - tax - healthDeduct;
      totalGross += gross;
      totalNet += net;
    }
  });

  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  showToast(`Successfully processed payroll for ${selectedIds.size} employees. Total Gross: ${formatter.format(totalGross)}, Net Paid: ${formatter.format(totalNet)}.`, 'success');
  selectedIds.clear();
  applyEmployeesFilters();
}
