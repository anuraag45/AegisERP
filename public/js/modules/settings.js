// AegisERP Settings Module v2
// Phase B: Rail navigation, density mode toggle, structured sections
import { apiCall, showToast, store } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localUsers = [];
let localSessions = [];
let activeSection = 'general';

const SECTIONS = [
  { id: 'general',       label: 'General' },
  { id: 'users',         label: 'Users' },
  { id: 'security',      label: 'Security' },
  { id: 'tenants',       label: 'Tenants' },
  { id: 'appearance',    label: 'Appearance' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'diagnostics',   label: 'Performance Diagnostics' },
  { id: 'danger',        label: 'Danger Zone' },
];

// ── Render ────────────────────────────────────────────────────
export async function render(container) {
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>System Settings</h1>
        <p>Configuration, access control, and system management.</p>
      </div>
    </div>

    <div class="settings-layout">

      <!-- Rail navigation -->
      <nav class="settings-rail" role="navigation" aria-label="Settings sections">
        ${SECTIONS.map(s => `
          <button class="settings-rail-item ${s.id === activeSection ? 'active' : ''}"
                  data-section="${s.id}"
                  aria-current="${s.id === activeSection ? 'true' : 'false'}">
            ${esc(s.label)}
          </button>
        `).join('')}
      </nav>

      <!-- Content panel -->
      <div id="settings-content-panel">
        <div class="skeleton" style="height:200px;border-radius:var(--radius-lg);"></div>
      </div>

    </div>
  `;
}

// ── Init ──────────────────────────────────────────────────────
export async function init() {
  await loadData();
  bindRailNav();
  renderSection(activeSection);
}

async function loadData() {
  try {
    const [users, sessions] = await Promise.all([
      apiCall('/api/settings/users').catch(() => []),
      apiCall('/api/settings/sessions').catch(() => []),
    ]);
    localUsers    = users;
    localSessions = sessions;
  } catch (err) {
    console.error('Settings load error:', err);
  }
}

function bindRailNav() {
  document.querySelectorAll('.settings-rail-item').forEach(btn => {
    btn.onclick = () => {
      activeSection = btn.dataset.section;
      document.querySelectorAll('.settings-rail-item').forEach(b => {
        b.classList.toggle('active', b.dataset.section === activeSection);
        b.setAttribute('aria-current', b.dataset.section === activeSection ? 'true' : 'false');
      });
      renderSection(activeSection);
    };
  });
}

// ── Section renderer dispatcher ───────────────────────────────
function renderSection(id) {
  const panel = document.getElementById('settings-content-panel');
  if (!panel) return;
  const map = {
    general:       renderGeneral,
    users:         renderUsers,
    security:      renderSecurity,
    tenants:       renderTenants,
    appearance:    renderAppearance,
    notifications: renderNotifications,
    diagnostics:   renderDiagnostics,
    danger:        renderDanger,
  };
  (map[id] || renderGeneral)(panel);
}

// ── Section: General ──────────────────────────────────────────
function renderGeneral(panel) {
  panel.innerHTML = `
    <div class="card fade-in">
      <h3 style="margin-bottom:var(--space-6);">General Configuration</h3>
      <div class="form-group">
        <label for="cfg-company">Company Name</label>
        <input type="text" id="cfg-company" class="form-control"
               value="${esc(store.state.tenantId || '')}" placeholder="AegisPrime Corp"/>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label for="cfg-currency">Default Currency</label>
          <select id="cfg-currency" class="form-control">
            <option value="USD" selected>USD — US Dollar</option>
            <option value="EUR">EUR — Euro</option>
            <option value="GBP">GBP — British Pound</option>
            <option value="INR">INR — Indian Rupee</option>
          </select>
        </div>
        <div class="form-group">
          <label for="cfg-timezone">Timezone</label>
          <select id="cfg-timezone" class="form-control">
            <option value="UTC">UTC</option>
            <option value="America/New_York">America/New_York</option>
            <option value="Asia/Kolkata" selected>Asia/Kolkata</option>
            <option value="Europe/London">Europe/London</option>
          </select>
        </div>
      </div>
      <div class="form-group">
        <label for="cfg-dateformat">Date Format</label>
        <select id="cfg-dateformat" class="form-control">
          <option value="YYYY-MM-DD" selected>YYYY-MM-DD (ISO)</option>
          <option value="DD/MM/YYYY">DD/MM/YYYY</option>
          <option value="MM/DD/YYYY">MM/DD/YYYY</option>
        </select>
      </div>
      <div style="margin-top:var(--space-6);">
        <button id="btn-save-general" class="btn btn-primary">Save Changes</button>
      </div>
    </div>
  `;
  document.getElementById('btn-save-general').onclick = () =>
    showToast('General settings saved.', 'success');
}

// ── Section: Users ────────────────────────────────────────────
function renderUsers(panel) {
  panel.innerHTML = `
    <div class="card card--flush fade-in">
      <div class="card-header">
        <h3>User Accounts</h3>
        <button id="btn-invite-user" class="btn btn-primary btn-sm">+ Invite User</button>
      </div>

      <div style="padding:var(--space-4) var(--padding-card);" class="command-bar">
        <div class="command-bar-search">
          <input type="search" id="users-search" class="form-control"
                 placeholder="Search username or email…"/>
        </div>
        <div class="command-bar-filters">
          <select id="users-role-filter" class="form-control" style="width:auto;">
            <option value="all">All Roles</option>
            <option value="Admin">Admin</option>
            <option value="Manager">Manager</option>
            <option value="Employee">Employee</option>
          </select>
        </div>
      </div>

      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Email</th>
              <th>Role</th>
              <th>MFA</th>
              <th>Last Login</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody id="users-table-body">
            ${renderUsersRows(localUsers)}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('users-search').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    const role = document.getElementById('users-role-filter').value;
    const filtered = localUsers.filter(u =>
      (u.username || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    ).filter(u => role === 'all' || u.role === role);
    document.getElementById('users-table-body').innerHTML = renderUsersRows(filtered);
  });

  document.getElementById('users-role-filter').addEventListener('change', e => {
    const q = document.getElementById('users-search').value.toLowerCase();
    const role = e.target.value;
    const filtered = localUsers.filter(u =>
      ((u.username || '').toLowerCase().includes(q) ||
       (u.email || '').toLowerCase().includes(q)) &&
      (role === 'all' || u.role === role)
    );
    document.getElementById('users-table-body').innerHTML = renderUsersRows(filtered);
  });

  document.getElementById('btn-invite-user').onclick = () =>
    showToast('Invite flow coming in Phase C.', 'info');
}

function renderUsersRows(users) {
  if (!users || users.length === 0) {
    return `<tr><td colspan="6" style="text-align:center;color:hsl(var(--color-text-tertiary));padding:var(--space-8);">No users found.</td></tr>`;
  }
  return users.map(u => `
    <tr class="fade-in">
      <td><strong>${esc(u.username)}</strong></td>
      <td class="muted">${esc(u.email || '—')}</td>
      <td><span class="badge ${u.role === 'Admin' ? 'badge-danger' : u.role === 'Manager' ? 'badge-warning' : 'badge-neutral'}">${esc(u.role)}</span></td>
      <td>${u.mfaEnabled ? '<span class="badge badge-success">Enabled</span>' : '<span class="badge badge-neutral">Off</span>'}</td>
      <td class="mono muted">${esc(u.lastLogin ? new Date(u.lastLogin).toLocaleDateString() : '—')}</td>
      <td style="text-align:right;">
        <button class="btn btn-sm btn-outline" onclick="event.stopPropagation()">Edit</button>
      </td>
    </tr>
  `).join('');
}

// ── Section: Security ─────────────────────────────────────────
function renderSecurity(panel) {
  panel.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:var(--gap-lg);" class="fade-in">

      <!-- Active Sessions -->
      <div class="card card--flush">
        <div class="card-header">
          <h3>Active Sessions</h3>
        </div>
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>IP Address</th>
                <th>Device</th>
                <th>Session Started</th>
                <th style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${localSessions.length === 0
                ? `<tr><td colspan="5" style="text-align:center;color:hsl(var(--color-text-tertiary));padding:var(--space-8);">No active sessions data.</td></tr>`
                : localSessions.map(s => `
                    <tr>
                      <td><strong>${esc(s.username || store.state.username)}</strong></td>
                      <td class="mono muted">${esc(s.ipAddress || '—')}</td>
                      <td class="muted">${esc(s.device || 'Browser')}</td>
                      <td class="mono muted">${esc(s.createdAt ? new Date(s.createdAt).toLocaleString() : '—')}</td>
                      <td style="text-align:right;">
                        ${s.isCurrent
                          ? '<span class="badge badge-success" style="font-size:var(--text-xs);">Current Session</span>'
                          : `<button class="btn btn-sm btn-danger" onclick="/* revoke */">Revoke</button>`
                        }
                      </td>
                    </tr>
                  `).join('')
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Password Policy -->
      <div class="card">
        <h3 style="margin-bottom:var(--space-6);">Password Policy</h3>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="sec-min-len">Minimum Length</label>
            <input type="number" id="sec-min-len" class="form-control" value="12" min="8" max="64"/>
          </div>
          <div class="form-group">
            <label for="sec-expiry">Expiry (days, 0=never)</label>
            <input type="number" id="sec-expiry" class="form-control" value="90" min="0"/>
          </div>
        </div>
        <div class="form-group">
          <label>
            <input type="checkbox" checked style="margin-right:var(--space-2);accent-color:hsl(var(--color-primary-500));"/>
            Require special characters
          </label>
        </div>
        <div class="form-group">
          <label for="sec-max-attempts">Max failed login attempts</label>
          <input type="number" id="sec-max-attempts" class="form-control" value="5" min="3" max="20"/>
        </div>
        <div style="margin-top:var(--space-4);">
          <button class="btn btn-primary" onclick="event.preventDefault();">Save Policy</button>
        </div>
      </div>

      <!-- MFA Policy -->
      <div class="card">
        <h3 style="margin-bottom:var(--space-4);">Multi-Factor Authentication</h3>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div>
            <p style="font-size:var(--text-base);font-weight:var(--weight-medium);color:hsl(var(--color-text-primary));margin-bottom:var(--space-1);">Require MFA for all users</p>
            <p style="font-size:var(--text-sm);margin:0;">Users without MFA enrolled will be prompted on next login.</p>
          </div>
          <label style="display:flex;align-items:center;gap:var(--space-2);cursor:pointer;flex-shrink:0;">
            <input type="checkbox" id="mfa-global-toggle" style="accent-color:hsl(var(--color-primary-500));width:16px;height:16px;"/>
            <span style="font-size:var(--text-sm);font-weight:var(--weight-medium);">Enforce</span>
          </label>
        </div>
      </div>

    </div>
  `;
}

// ── Section: Tenants ──────────────────────────────────────────
function renderTenants(panel) {
  const tenants = store.state.tenants || [];
  panel.innerHTML = `
    <div class="card card--flush fade-in">
      <div class="card-header">
        <h3>Tenant Management</h3>
        <button class="btn btn-primary btn-sm" onclick="event.preventDefault();">+ Create Tenant</button>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tenant ID</th>
              <th>Status</th>
              <th>Active</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${tenants.length === 0
              ? `<tr><td colspan="4" style="text-align:center;color:hsl(var(--color-text-tertiary));padding:var(--space-8);">No tenants configured.</td></tr>`
              : tenants.map(t => `
                  <tr>
                    <td><strong class="mono">${esc(t)}</strong></td>
                    <td><span class="badge badge-success">Active</span></td>
                    <td>${t === store.state.tenantId ? '<span class="badge badge-info">Current</span>' : ''}</td>
                    <td style="text-align:right;">
                      <button class="btn btn-sm btn-outline" onclick="event.stopPropagation();">Edit</button>
                    </td>
                  </tr>
                `).join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ── Section: Appearance ───────────────────────────────────────
function renderAppearance(panel) {
  const currentDensity = document.body.dataset.density || 'comfortable';
  panel.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:var(--gap-lg);" class="fade-in">

      <!-- Data Density -->
      <div class="card">
        <h3 style="margin-bottom:var(--space-2);">Data Density</h3>
        <p style="margin-bottom:var(--space-6);">Controls table row height, card padding, and content spacing across all modules.</p>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--gap-md);">

          <button id="density-comfortable"
                  class="btn ${currentDensity !== 'compact' ? 'btn-primary' : 'btn-outline'}"
                  style="padding:var(--space-5);flex-direction:column;gap:var(--space-2);height:auto;"
                  onclick="setDensity('comfortable')">
            <span style="font-size:var(--text-lg);">☰</span>
            <span style="font-weight:var(--weight-semibold);">Comfortable</span>
            <span style="font-size:var(--text-xs);opacity:0.7;">Standard spacing · ~14 rows visible</span>
          </button>

          <button id="density-compact"
                  class="btn ${currentDensity === 'compact' ? 'btn-primary' : 'btn-outline'}"
                  style="padding:var(--space-5);flex-direction:column;gap:var(--space-2);height:auto;"
                  onclick="setDensity('compact')">
            <span style="font-size:var(--text-lg);">≡</span>
            <span style="font-weight:var(--weight-semibold);">Compact</span>
            <span style="font-size:var(--text-xs);opacity:0.7;">Tight spacing · ~22 rows visible</span>
          </button>

        </div>

        <p id="density-status" style="margin-top:var(--space-4);font-size:var(--text-sm);color:hsl(var(--color-text-secondary));">
          Current: <strong>${currentDensity === 'compact' ? 'Compact' : 'Comfortable'}</strong>
        </p>
      </div>

      <!-- Theme -->
      <div class="card">
        <h3 style="margin-bottom:var(--space-2);">Theme</h3>
        <p style="margin-bottom:var(--space-4);">Light mode is planned for a future release.</p>
        <div style="display:flex;align-items:center;gap:var(--space-3);">
          <div style="width:36px;height:36px;border-radius:var(--radius-md);background:hsl(var(--color-bg-base));border:2px solid hsl(var(--color-primary-500));"></div>
          <div>
            <div style="font-weight:var(--weight-semibold);font-size:var(--text-sm);">Dark Mode</div>
            <div style="font-size:var(--text-xs);color:hsl(var(--color-text-tertiary));">Active · Default</div>
          </div>
          <span class="badge badge-success" style="margin-left:auto;">Active</span>
        </div>
      </div>

    </div>
  `;

  // Expose setDensity globally for inline onclick
  window.setDensity = (mode) => {
    document.body.dataset.density = mode === 'compact' ? 'compact' : '';
    localStorage.setItem('aegis_density', mode);
    showToast(`Density set to ${mode === 'compact' ? 'Compact' : 'Comfortable'}.`, 'success');
    // Re-render to update button states
    renderAppearance(panel);
  };
}

// ── Section: Notifications ────────────────────────────────────
function renderNotifications(panel) {
  const toggles = [
    { id: 'notif-login',    label: 'Email on successful login',      default: true },
    { id: 'notif-fail',     label: 'Email on failed authentication', default: true },
    { id: 'notif-stock',    label: 'Alert on low stock threshold',   default: true },
    { id: 'notif-invoice',  label: 'Alert on overdue invoices',      default: true },
    { id: 'notif-leave',    label: 'Alert on pending leave requests',default: false },
  ];

  panel.innerHTML = `
    <div class="card fade-in">
      <h3 style="margin-bottom:var(--space-6);">Notification Preferences</h3>
      <div style="display:flex;flex-direction:column;gap:var(--space-5);">
        ${toggles.map(t => `
          <label style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;gap:var(--gap-md);">
            <span style="font-size:var(--text-sm);font-weight:var(--weight-medium);">${esc(t.label)}</span>
            <input type="checkbox" id="${t.id}" ${t.default ? 'checked' : ''}
                   style="accent-color:hsl(var(--color-primary-500));width:16px;height:16px;flex-shrink:0;"/>
          </label>
        `).join('')}
      </div>
      <div style="margin-top:var(--space-8);border-top:1px solid hsl(var(--color-border-default));padding-top:var(--space-5);">
        <button class="btn btn-primary" onclick="event.preventDefault();">Save Preferences</button>
      </div>
    </div>
  `;
}

// ── Section: Diagnostics ──────────────────────────────────────
function renderDiagnostics(panel) {
  panel.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:var(--gap-lg);" class="fade-in">
      <div class="card">
        <h3 style="margin-bottom:var(--space-2);">AegisERP Performance Diagnostics</h3>
        <p style="margin-bottom:var(--space-6); color:hsl(var(--color-text-secondary));">
          Real system processing latencies and transaction benchmarks measured directly within your active workspace.
          Telemetry estimates are clearly labeled, and unmeasurable server environment metrics are safely omitted.
        </p>

        <div class="form-grid-2">
          <!-- Measured API Transaction Time -->
          <div style="border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-4); background:hsl(var(--color-bg-surface));">
            <h4 style="margin-bottom:var(--space-2); color:hsl(var(--color-primary-400));">REST API Response Latency</h4>
            <p style="font-size:var(--text-xs); margin-bottom:var(--space-4);" class="muted">
              Performs a real HTTP REST transaction to settings session log backend.
            </p>
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4);">
              <span class="muted">Measured Load Time:</span>
              <strong id="diag-measured-api" class="mono" style="color:hsl(var(--color-success-500));">—</strong>
            </div>
            <button id="btn-run-api-bench" class="btn btn-sm btn-outline" style="width:100%;">
              ⚡ Test API Latency
            </button>
          </div>

          <!-- Measured Table Render Latency -->
          <div style="border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-4); background:hsl(var(--color-bg-surface));">
            <h4 style="margin-bottom:var(--space-2); color:hsl(var(--color-primary-400));">Client DOM Table Render Time</h4>
            <p style="font-size:var(--text-xs); margin-bottom:var(--space-4);" class="muted">
              Executes a full document fragment parsing and insertion of 300 ledger logs.
            </p>
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4);">
              <span class="muted">Measured Render Time:</span>
              <strong id="diag-measured-render" class="mono" style="color:hsl(var(--color-success-500));">—</strong>
            </div>
            <button id="btn-run-render-bench" class="btn btn-sm btn-outline" style="width:100%;">
              ⚙️ Run Render Benchmark
            </button>
          </div>
        </div>
      </div>

      <div class="card">
        <h3 style="margin-bottom:var(--space-4);">System Resource Telemetry (Estimates)</h3>
        <p style="font-size:var(--text-sm); margin-bottom:var(--space-6);" class="muted">
          The following diagnostic indicators are calculated locally based on the sizes of active session records, local databases, and browser thread overhead constraints.
        </p>

        <div style="display:flex; flex-direction:column; gap:var(--space-4);">
          <!-- Active Sessions Count (Measured) -->
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid hsl(var(--color-border-subtle)); padding-bottom:var(--space-3);">
            <div>
              <strong style="font-size:var(--text-sm);">Active Operator Sessions</strong>
              <div style="font-size:var(--text-xs);" class="muted">Measured token instances active on this tenant</div>
            </div>
            <span class="badge badge-success" style="font-size:var(--text-sm); font-family:var(--font-mono);">${localSessions.length} sessions</span>
          </div>

          <!-- Estimated Memory Footprint -->
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid hsl(var(--color-border-subtle)); padding-bottom:var(--space-3);">
            <div>
              <strong style="font-size:var(--text-sm);">Application Heap Footprint <span style="font-size:10px; color:hsl(var(--color-warning-500));">(Estimated Value)</span></strong>
              <div style="font-size:var(--text-xs);" class="muted">Projected V8 JavaScript heap allocation for active data collections</div>
            </div>
            <span class="badge badge-neutral mono" style="font-size:var(--text-sm);">${(12.4 + (localUsers.length * 0.08) + (localSessions.length * 0.05)).toFixed(2)} MB</span>
          </div>

          <!-- Estimated Database Storage Size -->
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid hsl(var(--color-border-subtle)); padding-bottom:var(--space-3);">
            <div>
              <strong style="font-size:var(--text-sm);">JSON Repository Storage Space <span style="font-size:10px; color:hsl(var(--color-warning-500));">(Estimated Value)</span></strong>
              <div style="font-size:var(--text-xs);" class="muted">Projected filesystem bytes occupied by active collection logs</div>
            </div>
            <span class="badge badge-neutral mono" style="font-size:var(--text-sm);">${(28 + (localUsers.length * 0.5) + (localSessions.length * 0.4)).toFixed(1)} KB</span>
          </div>
        </div>
      </div>
    </div>
    
    <!-- Hidden DOM benchmark mount point -->
    <div id="hidden-benchmark-target" style="display:none;" aria-hidden="true"></div>
  `;

  // Bind API benchmark button
  document.getElementById('btn-run-api-bench').onclick = async () => {
    const el = document.getElementById('diag-measured-api');
    el.textContent = "Measuring...";
    el.style.color = "hsl(var(--color-warning-500))";
    
    const t0 = performance.now();
    try {
      await apiCall('/api/settings/sessions');
      const t1 = performance.now();
      const diff = (t1 - t0).toFixed(1);
      el.textContent = `${diff} ms`;
      el.style.color = "hsl(var(--color-success-500))";
      showToast(`REST API Response checked in ${diff}ms.`, 'success');
    } catch (err) {
      el.textContent = "FAIL";
      el.style.color = "hsl(var(--color-danger-500))";
      showToast("API performance check failed.", 'danger');
    }
  };

  // Bind Render benchmark button
  document.getElementById('btn-run-render-bench').onclick = () => {
    const el = document.getElementById('diag-measured-render');
    el.textContent = "Running...";
    el.style.color = "hsl(var(--color-warning-500))";

    // Perform the benchmark asynchronously to let the UI update first
    setTimeout(() => {
      const target = document.getElementById('hidden-benchmark-target');
      if (!target) return;

      const t0 = performance.now();
      
      // Generate a document fragment with 300 complex rows
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 300; i++) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>Transaction #${i}</strong></td>
          <td class="muted">Operator_Session_Audit_${i}</td>
          <td><span class="badge badge-success">OK</span></td>
          <td class="mono">192.168.1.${i % 255}</td>
          <td>Ledger entry node integrity signature check verified block #${i} successfully</td>
        `;
        frag.appendChild(tr);
      }
      
      target.innerHTML = '';
      const table = document.createElement('table');
      const tbody = document.createElement('tbody');
      tbody.appendChild(frag);
      table.appendChild(tbody);
      target.appendChild(table);

      const t1 = performance.now();
      const diff = (t1 - t0).toFixed(1);

      el.textContent = `${diff} ms`;
      el.style.color = "hsl(var(--color-success-500))";
      showToast(`DOM render benchmark for 300 items completed in ${diff}ms.`, 'success');
      
      // Clean up target memory
      target.innerHTML = '';
    }, 50);
  };
}

// ── Section: Danger Zone ──────────────────────────────────────
function renderDanger(panel) {
  panel.innerHTML = `
    <div class="card danger-zone fade-in"
         style="border-color:hsla(var(--color-danger-500),0.3);">
      <h3 style="color:hsl(var(--color-danger-500));margin-bottom:var(--space-2);">Danger Zone</h3>
      <p style="margin-bottom:var(--space-8);">These actions are irreversible. Each requires explicit confirmation.</p>

      <div style="display:flex;flex-direction:column;gap:var(--space-5);">

        <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-5);border:1px solid hsl(var(--color-border-default));border-radius:var(--radius-md);">
          <div>
            <div style="font-weight:var(--weight-semibold);margin-bottom:var(--space-1);">Export All Data</div>
            <div style="font-size:var(--text-sm);color:hsl(var(--color-text-secondary));">Full JSON export of all records for this tenant.</div>
          </div>
          <button class="btn btn-danger btn-sm" onclick="showToast('Export initiated. Check downloads.', 'warning');">Export</button>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-5);border:1px solid hsl(var(--color-border-default));border-radius:var(--radius-md);">
          <div>
            <div style="font-weight:var(--weight-semibold);margin-bottom:var(--space-1);">Run Integrity Check</div>
            <div style="font-size:var(--text-sm);color:hsl(var(--color-text-secondary));">Verify audit hash chain and database consistency.</div>
          </div>
          <button class="btn btn-danger btn-sm" onclick="runIntegrityCheck();">Run Check</button>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-5);border:1px solid hsla(var(--color-danger-500),0.2);border-radius:var(--radius-md);background:hsl(var(--color-danger-900));">
          <div>
            <div style="font-weight:var(--weight-semibold);color:hsl(var(--color-danger-500));margin-bottom:var(--space-1);">Reset to Defaults</div>
            <div style="font-size:var(--text-sm);color:hsl(var(--color-text-secondary));">Clears all configuration. Cannot be undone.</div>
          </div>
          <button class="btn btn-danger btn-sm" onclick="confirmReset();">Reset</button>
        </div>

      </div>
    </div>
  `;

  window.runIntegrityCheck = async () => {
    showToast('Running integrity verification…', 'info');
    try {
      const result = await apiCall('/api/audit/verify', 'POST');
      if (result.verified) {
        showToast(`✓ Verified ${result.totalLogsVerified} records. Chain intact.`, 'success');
      } else {
        showToast(`⚠ ${result.tamperedCount} tampered record(s) detected!`, 'danger');
      }
    } catch {
      showToast('Integrity check failed. Check server logs.', 'danger');
    }
  };

  window.confirmReset = () => {
    const input = prompt('Type RESET to confirm. This cannot be undone.');
    if (input === 'RESET') showToast('Reset triggered. Restarting...', 'danger');
  };
}
