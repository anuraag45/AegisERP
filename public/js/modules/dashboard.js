// AegisERP Executive Dashboard Module v3 - Phase C Optimized
// Upgrades: Interactive SVG tooltips, customizable dashboard widgets, landing persistence.
import { apiCall, showToast } from '../app.js';

let _searchHandler = null;

// ── Helpers ──────────────────────────────────────────────────
function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

function timeAgo(isoString) {
  const diff = Math.floor((Date.now() - new Date(isoString)) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function actionDotClass(action) {
  const a = (action || '').toUpperCase();
  if (a.includes('DELETE') || a.includes('VOID')) return 'activity-dot--delete';
  if (a.includes('CREATE') || a.includes('APPROVE')) return 'activity-dot--create';
  if (a.includes('LOGIN') || a.includes('LOGOUT') || a.includes('MFA')) return 'activity-dot--auth';
  if (a.includes('BACKUP') || a.includes('VERIFY') || a.includes('SYNC')) return 'activity-dot--system';
  return 'activity-dot--update';
}

function actionBadgeClass(action) {
  const a = (action || '').toUpperCase();
  if (a.includes('DELETE') || a.includes('VOID')) return 'badge-danger';
  if (a.includes('CREATE') || a.includes('APPROVE')) return 'badge-success';
  if (a.includes('LOGIN') || a.includes('MFA')) return 'badge-warning';
  return 'badge-info';
}

// Global tooltip helpers
window.showChartTooltip = (event, date, cash) => {
  let tooltip = document.getElementById('chart-tooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'chart-tooltip';
    tooltip.style.position = 'absolute';
    tooltip.style.background = 'hsl(var(--color-bg-surface))';
    tooltip.style.border = '1px solid hsl(var(--color-border-default))';
    tooltip.style.padding = '8px 12px';
    tooltip.style.borderRadius = 'var(--radius-md)';
    tooltip.style.fontSize = '11px';
    tooltip.style.fontWeight = '600';
    tooltip.style.color = 'hsl(var(--text-primary))';
    tooltip.style.pointerEvents = 'none';
    tooltip.style.zIndex = '99999';
    tooltip.style.boxShadow = '0 10px 15px -3px rgba(0,0,0,0.5)';
    document.body.appendChild(tooltip);
  }
  
  const formatted = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cash);
  tooltip.innerHTML = `
    <div style="color:hsl(var(--color-primary-400)); font-weight:bold; margin-bottom:2px;">${date}</div>
    <div>Balance: ${formatted}</div>
  `;
  
  tooltip.style.display = 'block';
  tooltip.style.left = (event.pageX + 12) + 'px';
  tooltip.style.top = (event.pageY - 28) + 'px';
};

window.hideChartTooltip = () => {
  const tooltip = document.getElementById('chart-tooltip');
  if (tooltip) tooltip.style.display = 'none';
};

// Default widget configurations
function getWidgetPrefs() {
  const raw = localStorage.getItem('aegis_dashboard_widgets');
  if (raw) {
    try { return JSON.parse(raw); } catch (e) { }
  }
  return {
    alertStrip: true,
    kpiGrid: true,
    cashChart: true,
    warehouseStatus: true,
    quickActions: true,
    recentActivity: true
  };
}

// ── Render ────────────────────────────────────────────────────
export async function render(container) {
  const prefs = getWidgetPrefs();
  
  container.innerHTML = `
    <!-- Zone A: Page Header -->
    <div class="page-header" style="display:flex; justify-content:space-between; align-items:center;">
      <div class="page-header-text">
        <h1>Operations Dashboard</h1>
        <p>Live business performance for your active tenant.</p>
      </div>
      <button id="btn-dashboard-prefs" class="btn btn-outline" style="display:flex; align-items:center; gap:8px;">
        <svg style="width:16px;height:16px;" aria-hidden="true"><use href="#icon-settings"></use></svg>
        Preferences
      </button>
    </div>

    <!-- Operational Alert Strip -->
    <div id="alert-strip-zone" style="margin-bottom:var(--section-gap); display:${prefs.alertStrip ? 'block' : 'none'};"></div>

    <!-- KPI Grid -->
    <div class="kpi-grid" style="display:${prefs.kpiGrid ? 'grid' : 'none'};">
      <div class="card card--kpi-primary">
        <div class="kpi-label">
          <svg style="width:16px;height:16px;" aria-hidden="true"><use href="#icon-finance"></use></svg>
          Net Cash Capital
        </div>
        <div id="kpi-cash" class="kpi-value">—</div>
        <div id="kpi-cash-delta" class="kpi-delta kpi-delta--flat">Calculated from ledger</div>
      </div>

      <div class="card card--kpi">
        <div class="kpi-label">
          <svg style="width:14px;height:14px;" aria-hidden="true"><use href="#icon-inventory"></use></svg>
          Inventory SKUs
        </div>
        <div id="kpi-stock" class="kpi-value">—</div>
        <div id="kpi-stock-delta" class="kpi-delta kpi-delta--flat">Total active lines</div>
      </div>

      <div class="card card--kpi">
        <div class="kpi-label">
          <svg style="width:14px;height:14px;" aria-hidden="true"><use href="#icon-hr"></use></svg>
          Active Staff
        </div>
        <div id="kpi-staff" class="kpi-value">—</div>
        <div id="kpi-staff-delta" class="kpi-delta kpi-delta--flat">Headcount total</div>
      </div>

      <div class="card card--kpi">
        <div class="kpi-label">
          <svg style="width:14px;height:14px;" aria-hidden="true"><use href="#icon-dashboard"></use></svg>
          Pending Approvals
        </div>
        <div id="kpi-approvals" class="kpi-value">—</div>
        <div class="kpi-delta kpi-delta--flat">Leave requests</div>
      </div>
    </div>

    <!-- Chart + Status Row -->
    <div class="dashboard-grid-2">
      <div class="card card--flush" style="display:${prefs.cashChart ? 'block' : 'none'};">
        <div class="card-header">
          <h3>Cash Flow Trend</h3>
          <span class="badge badge-neutral" style="font-size:var(--text-xs);">Last 90 days (Hover for details)</span>
        </div>
        <div id="cashflow-chart-container" style="padding:var(--padding-card) var(--padding-card) var(--space-5);"></div>
      </div>

      <div id="warehouse-status-card" class="card card--status-ok" style="display:${prefs.warehouseStatus ? 'block' : 'none'};">
        <h3 style="margin-bottom:var(--space-5);">Warehouse Status</h3>
        <div id="warehouse-alert-summary" style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:200px;">
          <div class="skeleton" style="height:48px;width:80px;border-radius:var(--radius-md);margin-bottom:var(--space-3);"></div>
          <div class="skeleton" style="height:16px;width:160px;border-radius:var(--radius-sm);"></div>
        </div>
      </div>
    </div>

    <!-- Bottom Row: Quick Actions + Activity Feed -->
    <div class="dashboard-grid-bottom">
      <div class="card" style="display:${prefs.quickActions ? 'block' : 'none'};">
        <h3 style="margin-bottom:var(--space-5);">Quick Actions</h3>
        <div class="quick-actions">
          <a href="#/finance" class="btn btn-outline">+ New Invoice</a>
          <a href="#/inventory" class="btn btn-outline">+ Adjust Stock</a>
          <a href="#/hr" class="btn btn-outline">+ Hire Employee</a>
          <a href="#/assets" class="btn btn-outline">+ Register Asset</a>
        </div>
      </div>

      <div class="card card--flush" style="display:${prefs.recentActivity ? 'block' : 'none'};">
        <div class="card-header">
          <h3>Recent Activity</h3>
          <a href="#/audit" class="btn btn-sm btn-ghost">View full trail →</a>
        </div>
        <ul id="activity-feed" class="activity-feed" style="padding:var(--space-2) var(--padding-card) var(--space-4);">
          <li class="activity-feed-item">
            <div class="skeleton" style="width:8px;height:8px;border-radius:50%;margin-top:5px;flex-shrink:0;"></div>
            <div class="activity-feed-content" style="flex:1;">
              <div class="skeleton" style="height:13px;width:100%;border-radius:var(--radius-sm);margin-bottom:var(--space-1);"></div>
              <div class="skeleton" style="height:11px;width:70%;border-radius:var(--radius-sm);"></div>
            </div>
          </li>
        </ul>
      </div>
    </div>
  `;

  // Bind preferences drawer button click
  document.getElementById('btn-dashboard-prefs').onclick = () => {
    openPrefsDrawer(container);
  };
}

// Preferences side drawer builder
function openPrefsDrawer(container) {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');
  
  const prefs = getWidgetPrefs();
  const currentLanding = localStorage.getItem('aegis_default_landing') || 'dashboard';
  const currentDensity = document.body.dataset.density || 'comfortable';

  title.textContent = "Dashboard & UI Preferences";
  body.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:20px;">
      <!-- Show/Hide Widgets -->
      <div>
        <h4 style="margin-bottom:12px; font-size:13px; color:hsl(var(--text-primary)); text-transform:uppercase; letter-spacing:0.05em;">Visible Widgets</h4>
        <div style="display:flex; flex-direction:column; gap:10px;">
          <label style="display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="pref-alertStrip" ${prefs.alertStrip ? 'checked' : ''} />
            Operational Alert Strip
          </label>
          <label style="display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="pref-kpiGrid" ${prefs.kpiGrid ? 'checked' : ''} />
            Hero KPI Grid
          </label>
          <label style="display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="pref-cashChart" ${prefs.cashChart ? 'checked' : ''} />
            Cash Flow Trend Chart
          </label>
          <label style="display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="pref-warehouseStatus" ${prefs.warehouseStatus ? 'checked' : ''} />
            Warehouse Safety Status Card
          </label>
          <label style="display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="pref-quickActions" ${prefs.quickActions ? 'checked' : ''} />
            Quick Actions Shortcuts
          </label>
          <label style="display:flex; align-items:center; gap:10px; font-size:13px; cursor:pointer;">
            <input type="checkbox" id="pref-recentActivity" ${prefs.recentActivity ? 'checked' : ''} />
            Recent Activity Audit Feed
          </label>
        </div>
      </div>

      <!-- Default Landing View -->
      <div>
        <h4 style="margin-bottom:8px; font-size:13px; color:hsl(var(--text-primary)); text-transform:uppercase; letter-spacing:0.05em;">Default Workspace Landing</h4>
        <select id="pref-landing" class="form-control" style="font-size:13px; padding:6px;">
          <option value="dashboard" ${currentLanding === 'dashboard' ? 'selected' : ''}>Dashboard</option>
          <option value="inventory" ${currentLanding === 'inventory' ? 'selected' : ''}>Inventory Register</option>
          <option value="crm" ${currentLanding === 'crm' ? 'selected' : ''}>CRM Customers</option>
          <option value="vendors" ${currentLanding === 'vendors' ? 'selected' : ''}>Supply Vendors</option>
          <option value="finance" ${currentLanding === 'finance' ? 'selected' : ''}>Finance & Billing</option>
          <option value="assets" ${currentLanding === 'assets' ? 'selected' : ''}>Asset Management</option>
          <option value="hr" ${currentLanding === 'hr' ? 'selected' : ''}>HR & Attendance</option>
          <option value="audit" ${currentLanding === 'audit' ? 'selected' : ''}>Audit Logs</option>
          <option value="settings" ${currentLanding === 'settings' ? 'selected' : ''}>Settings</option>
        </select>
      </div>

      <!-- Density Settings -->
      <div>
        <h4 style="margin-bottom:8px; font-size:13px; color:hsl(var(--text-primary)); text-transform:uppercase; letter-spacing:0.05em;">Display Density Mode</h4>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <button id="pref-density-comfortable" class="btn ${currentDensity === 'comfortable' ? 'btn-primary' : 'btn-outline'}" style="font-size:12px; padding:6px;">Comfortable</button>
          <button id="pref-density-compact" class="btn ${currentDensity === 'compact' ? 'btn-primary' : 'btn-outline'}" style="font-size:12px; padding:6px;">Compact Mode</button>
        </div>
      </div>

      <button id="btn-save-prefs" class="btn btn-primary" style="margin-top:12px; padding:10px;">Save Workspace Preferences</button>
    </div>
  `;

  drawer.classList.add('active');

  // Density selectors toggle
  let selectedDensity = currentDensity;
  document.getElementById('pref-density-comfortable').onclick = () => {
    selectedDensity = 'comfortable';
    document.getElementById('pref-density-comfortable').className = 'btn btn-primary';
    document.getElementById('pref-density-compact').className = 'btn btn-outline';
  };
  document.getElementById('pref-density-compact').onclick = () => {
    selectedDensity = 'compact';
    document.getElementById('pref-density-comfortable').className = 'btn btn-outline';
    document.getElementById('pref-density-compact').className = 'btn btn-primary';
  };

  // Save actions
  document.getElementById('btn-save-prefs').onclick = () => {
    const updated = {
      alertStrip: document.getElementById('pref-alertStrip').checked,
      kpiGrid: document.getElementById('pref-kpiGrid').checked,
      cashChart: document.getElementById('pref-cashChart').checked,
      warehouseStatus: document.getElementById('pref-warehouseStatus').checked,
      quickActions: document.getElementById('pref-quickActions').checked,
      recentActivity: document.getElementById('pref-recentActivity').checked
    };

    localStorage.setItem('aegis_dashboard_widgets', JSON.stringify(updated));
    localStorage.setItem('aegis_default_landing', document.getElementById('pref-landing').value);
    
    if (selectedDensity === 'compact') {
      document.body.dataset.density = 'compact';
      localStorage.setItem('aegis_density', 'compact');
    } else {
      delete document.body.dataset.density;
      localStorage.removeItem('aegis_density');
    }

    drawer.classList.remove('active');
    showToast("Workspace preferences persistent and saved.", "success");
    render(container).then(() => init());
  };
}

// ── Init (data fetching + population) ────────────────────────
export async function init() {
  if (_searchHandler) window.removeEventListener('aegis-search', _searchHandler);
  _searchHandler = () => {}; // dashboard has no search action
  window.addEventListener('aegis-search', _searchHandler);

  const prefs = getWidgetPrefs();

  try {
    const [ledger, inventory, employees, leaves, audit] = await Promise.all([
      apiCall('/api/finance/ledger').catch(() => []),
      apiCall('/api/inventory').catch(() => []),
      apiCall('/api/hr/employees').catch(() => []),
      apiCall('/api/hr/leaves').catch(() => []),
      apiCall('/api/audit').catch(() => [])
    ]);

    // ── KPI Calculations ──────────────────────────────────────
    let netCash = 0;
    ledger.forEach(entry => {
      if ((entry.account || '').toLowerCase() === 'cash') {
        netCash += (entry.debit || 0) - (entry.credit || 0);
      }
    });

    let criticalItems = 0;
    inventory.forEach(item => {
      if ((item.quantity || 0) <= (item.min_alert_threshold || 0)) criticalItems++;
    });

    const pendingLeaves = leaves.filter(l => l.status === 'Pending').length;

    // ── Populate KPI values ──────────────────────────────────
    if (prefs.kpiGrid) {
      document.getElementById('kpi-cash').textContent =
        new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(netCash);

      document.getElementById('kpi-stock').textContent = `${inventory.length}`;
      document.getElementById('kpi-stock-delta').textContent =
        criticalItems > 0
          ? `${criticalItems} low stock alert${criticalItems > 1 ? 's' : ''}`
          : 'All levels healthy';
      document.getElementById('kpi-stock-delta').className =
        `kpi-delta ${criticalItems > 0 ? 'kpi-delta--down' : 'kpi-delta--flat'}`;

      document.getElementById('kpi-staff').textContent = `${employees.length}`;
      document.getElementById('kpi-approvals').textContent = `${pendingLeaves}`;
    }

    // ── Alert Strip ──────────────────────────────────────────
    if (prefs.alertStrip) {
      renderAlertStrip({ criticalItems, pendingLeaves });
    }

    // ── Cash Flow Chart ──────────────────────────────────────
    if (prefs.cashChart) {
      renderCashFlowChart(ledger);
    }

    // ── Warehouse Status Card ────────────────────────────────
    if (prefs.warehouseStatus) {
      const warehouseCard = document.getElementById('warehouse-status-card');
      const warehouseEl   = document.getElementById('warehouse-alert-summary');

      if (criticalItems > 0) {
        warehouseCard.className = 'card card--status-critical';
        warehouseEl.innerHTML = `
          <div style="text-align:center;">
            <div style="font-size:var(--text-3xl);font-weight:var(--weight-bold);color:hsl(var(--color-danger-500));margin-bottom:var(--space-2);">${criticalItems}</div>
            <div style="font-size:var(--text-base);font-weight:var(--weight-semibold);margin-bottom:var(--space-3);">Critical Stock Alerts</div>
            <p style="font-size:var(--text-sm);margin-bottom:var(--space-5);">Items below safety thresholds.</p>
            <a href="#/inventory" class="btn btn-danger">View Low Stock</a>
          </div>
        `;
      } else {
        warehouseCard.className = 'card card--status-ok';
        warehouseEl.innerHTML = `
          <div style="text-align:center;">
            <div style="font-size:48px;color:hsl(var(--color-success-500));margin-bottom:var(--space-2);">✓</div>
            <div style="font-size:var(--text-base);font-weight:var(--weight-semibold);margin-bottom:var(--space-2);">All Stocks Healthy</div>
            <p style="font-size:var(--text-sm);">All items above safety thresholds.</p>
          </div>
        `;
      }
    }

    // ── Activity Feed ────────────────────────────────────────
    if (prefs.recentActivity) {
      renderActivityFeed(audit.slice(0, 5));
    }

  } catch (err) {
    console.error('Dashboard init error:', err);
  }
}

// ── Alert Strip ───────────────────────────────────────────────
function renderAlertStrip({ criticalItems, pendingLeaves }) {
  const zone = document.getElementById('alert-strip-zone');
  if (!zone) return;
  const chips = [];

  if (criticalItems > 0) {
    chips.push(`<a href="#/inventory" class="alert-chip alert-chip--warn">
      ⚠ ${criticalItems} low-stock SKU${criticalItems > 1 ? 's' : ''}
    </a>`);
  }

  if (pendingLeaves > 0) {
    chips.push(`<a href="#/hr" class="alert-chip alert-chip--warn">
      ● ${pendingLeaves} pending leave${pendingLeaves > 1 ? 's' : ''}
    </a>`);
  }

  if (chips.length === 0) {
    zone.innerHTML = `
      <div class="alert-strip">
        <span class="alert-chip alert-chip--ok">✓ All operational metrics healthy</span>
      </div>
    `;
    return;
  }

  zone.innerHTML = `
    <div class="alert-strip">
      ${chips.map((c, i) =>
        i < chips.length - 1
          ? `${c}<span class="alert-strip-dot" aria-hidden="true">·</span>`
          : c
      ).join('')}
    </div>
  `;
}

// ── Activity Feed ─────────────────────────────────────────────
function renderActivityFeed(logs) {
  const feed = document.getElementById('activity-feed');
  if (!feed) return;
  if (!logs || logs.length === 0) {
    feed.innerHTML = `
      <li class="activity-feed-item">
        <div style="color:hsl(var(--color-text-tertiary));font-size:var(--text-sm);">No recent activity.</div>
      </li>
    `;
    return;
  }

  feed.innerHTML = logs.map(log => `
    <li class="activity-feed-item">
      <div class="activity-dot ${actionDotClass(log.action)}" aria-hidden="true"></div>
      <div class="activity-feed-content">
        <div class="activity-feed-main">
          <strong>${esc(log.username)}</strong>
          <span class="badge ${actionBadgeClass(log.action)}">${esc(log.action)}</span>
          <span style="color:hsl(var(--color-text-secondary));font-size:var(--text-xs);">${esc(log.entityType || '')}</span>
          <span class="activity-time">${timeAgo(log.timestamp)}</span>
        </div>
        <div class="activity-feed-detail">${esc(log.details || '')}</div>
      </div>
    </li>
  `).join('');
}

// ── Cash Flow SVG Chart ───────────────────────────────────────
function renderCashFlowChart(ledger) {
  const container = document.getElementById('cashflow-chart-container');
  if (!container) return;

  const sorted = [...ledger].sort((a, b) => new Date(a.date) - new Date(b.date));
  let runningCash = 0;
  const dataPoints = [];

  sorted.forEach(entry => {
    if ((entry.account || '').toLowerCase() === 'cash') {
      runningCash += (entry.debit || 0) - (entry.credit || 0);
      dataPoints.push({ date: entry.date, cash: runningCash });
    }
  });

  if (dataPoints.length === 0) {
    container.innerHTML = `
      <div style="color:hsl(var(--color-text-tertiary));font-size:var(--text-sm);text-align:center;padding:var(--space-8) 0;">
        No ledger transactions to chart yet.
      </div>
    `;
    return;
  }

  const width   = container.clientWidth || 480;
  const height  = 220;
  const padL    = 52;
  const padR    = 16;
  const padT    = 16;
  const padB    = 36;

  const maxVal  = Math.max(...dataPoints.map(d => d.cash), 1);
  const minVal  = Math.min(...dataPoints.map(d => d.cash), 0);
  const valRange = maxVal - minVal || 1;

  const getX = i  => padL + (i / Math.max(dataPoints.length - 1, 1)) * (width - padL - padR);
  const getY = v  => padT + (1 - (v - minVal) / valRange) * (height - padT - padB);

  let pathStr = '', areaStr = '';
  dataPoints.forEach((pt, i) => {
    const x = getX(i), y = getY(pt.cash);
    if (i === 0) { pathStr += `M ${x} ${y}`; areaStr += `M ${x} ${height - padB} L ${x} ${y}`; }
    else         { pathStr += ` L ${x} ${y}`; areaStr += ` L ${x} ${y}`; }
    if (i === dataPoints.length - 1) areaStr += ` L ${x} ${height - padB} Z`;
  });

  // Y-axis grid labels
  const gridLines = [minVal, (minVal + maxVal) / 2, maxVal].map(v => ({
    y: getY(v),
    label: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact' }).format(v)
  }));

  container.innerHTML = `
    <svg width="${width}" height="${height}" style="overflow:visible;display:block;" aria-hidden="true">
      <defs>
        <linearGradient id="areaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%"   stop-color="hsl(215,85%,55%)" stop-opacity="0.25"/>
          <stop offset="100%" stop-color="hsl(215,85%,55%)" stop-opacity="0"/>
        </linearGradient>
      </defs>

      ${gridLines.map(g => `
        <line x1="${padL}" y1="${g.y}" x2="${width - padR}" y2="${g.y}"
              stroke="rgba(255,255,255,0.06)" stroke-width="1" stroke-dasharray="4 4"/>
        <text x="${padL - 6}" y="${g.y + 4}"
              fill="hsl(215,15%,38%)" font-size="10" text-anchor="end" font-family="var(--font-mono)">${g.label}</text>
      `).join('')}

      <path d="${areaStr}" fill="url(#areaGrad)"/>
      <path d="${pathStr}" fill="none" stroke="hsl(215,85%,55%)" stroke-width="2.5"
            stroke-linecap="round" stroke-linejoin="round"/>

      ${dataPoints.map((pt, i) => `
        <circle cx="${getX(i)}" cy="${getY(pt.cash)}" r="5.5"
                fill="hsl(215,85%,55%)" stroke="hsl(222,28%,11%)" stroke-width="2"
                style="cursor:pointer;"
                onmouseover="showChartTooltip(event, '${esc(pt.date)}', ${pt.cash})"
                onmouseout="hideChartTooltip()"/>
      `).join('')}

      <text x="${padL}" y="${height - 6}"
            fill="hsl(215,15%,38%)" font-size="10" text-anchor="start">${dataPoints[0].date}</text>
      <text x="${width - padR}" y="${height - 6}"
            fill="hsl(215,15%,38%)" font-size="10" text-anchor="end">${dataPoints[dataPoints.length - 1].date}</text>
    </svg>
  `;
}
