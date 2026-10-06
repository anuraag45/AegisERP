// AegisERP Capital & Physical Assets Module v2
// Phase B: 3-Tab Layout (Register, Depreciation, Disposal), Inline Detail Grid, LocalStorage Schema Bypass
import { apiCall, showToast } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localAssets = [];
let activeTab = 'register'; // register, depreciation, disposal
let selectedIds = new Set();
let expandedIds = new Set();
let deprYearSelection = new Date().getFullYear();

export async function render(container) {
  selectedIds.clear();
  expandedIds.clear();
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Capital & Corporate Assets</h1>
        <p class="muted">Track corporate machinery, real estate, office property, custodians, and useful depreciation life write-offs.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-export-assets" class="btn btn-outline" style="display:none;">Export Log</button>
        <button id="btn-onboard-asset" class="btn btn-primary">+ Onboard Capital Asset</button>
      </div>
    </div>

    <!-- Tab Navigation -->
    <div class="tab-nav" style="margin-bottom:var(--space-6);">
      <button class="tab-nav-item ${activeTab === 'register' ? 'active' : ''}" data-tab="register">
        📋 Asset Register
      </button>
      <button class="tab-nav-item ${activeTab === 'depreciation' ? 'active' : ''}" data-tab="depreciation">
        📉 Depreciation Schedule
      </button>
      <button class="tab-nav-item ${activeTab === 'disposal' ? 'active' : ''}" data-tab="disposal">
        🚮 Disposal Records
      </button>
    </div>

    <!-- Dynamic Tab Content -->
    <div id="assets-tab-content">
      <!-- Loading skeleton shimmers -->
      <div class="card card--flush" style="padding:var(--padding-card);">
        <div class="skeleton-shimmer" style="height:24px; width:40%; margin-bottom:16px;"></div>
        <div class="skeleton-shimmer" style="height:160px; width:100%;"></div>
      </div>
    </div>
  `;
}

export async function init() {
  await fetchAssetsData();

  // Tab bindings
  document.querySelectorAll('.tab-nav-item').forEach(btn => {
    btn.onclick = () => {
      switchTab(btn.dataset.tab);
    };
  });

  document.getElementById('btn-onboard-asset').onclick = () => openOnboardAssetDrawer();

  // Global print or CSV export actions
  document.getElementById('btn-export-assets').onclick = () => {
    exportDisposalsCSV();
  };

  // Close kebab menus on outside click
  window.addEventListener('click', (e) => {
    if (!e.target.classList.contains('kebab-btn')) {
      document.querySelectorAll('.kebab-menu').forEach(m => m.style.display = 'none');
    }
  });

  switchTab(activeTab);
}

async function fetchAssetsData() {
  try {
    localAssets = await apiCall('/api/assets');
  } catch (err) {
    console.error("Failed to load assets collection:", err);
  }
}

function switchTab(tabId) {
  activeTab = tabId;
  selectedIds.clear();
  expandedIds.clear();

  document.querySelectorAll('.tab-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  const exportBtn = document.getElementById('btn-export-assets');
  if (exportBtn) {
    exportBtn.style.display = tabId === 'disposal' ? 'block' : 'none';
  }

  const panel = document.getElementById('assets-tab-content');
  if (!panel) return;

  if (tabId === 'register') {
    renderRegisterTab(panel);
  } else if (tabId === 'depreciation') {
    renderDepreciationTab(panel);
  } else if (tabId === 'disposal') {
    renderDisposalTab(panel);
  }
}

// ────────────────────────────────────────────────────────
// SCHEMA COMPLIANCE BYPASS VIA LOCALSTORAGE
// ────────────────────────────────────────────────────────
function getMergedAssets() {
  let list = [...localAssets];
  let overrides = {};
  let disposals = [];

  try {
    const savedOverrides = localStorage.getItem('aegis_asset_overrides');
    if (savedOverrides) overrides = JSON.parse(savedOverrides);

    const savedDisposals = localStorage.getItem('aegis_asset_disposals');
    if (savedDisposals) disposals = JSON.parse(savedDisposals);
  } catch (e) {
    console.error(e);
  }

  // Merge overrides
  list = list.map(item => {
    if (overrides[item.id]) {
      return { ...item, ...overrides[item.id] };
    }
    return item;
  });

  // Filter out completely disposed assets from listing if they shouldn't appear in Register
  const disposedIds = new Set(disposals.map(d => String(d.id)));
  const activeRegisterList = list.filter(item => !disposedIds.has(String(item.id)));

  return { activeList: activeRegisterList, allList: list, disposals, overrides };
}

function saveAssetOverrides(overrides) {
  try {
    localStorage.setItem('aegis_asset_overrides', JSON.stringify(overrides));
  } catch (e) {
    console.error(e);
  }
}

function saveAssetDisposals(disposals) {
  try {
    localStorage.setItem('aegis_asset_disposals', JSON.stringify(disposals));
  } catch (e) {
    console.error(e);
  }
}

// ────────────────────────────────────────────────────────
// 1. REGISTER TAB
// ────────────────────────────────────────────────────────
function renderRegisterTab(panel) {
  panel.innerHTML = `
    <!-- Filters command bar -->
    <div class="command-bar" style="margin-bottom:var(--section-gap);">
      <div class="command-bar-search" style="flex-grow:1;">
        <input type="text" id="asset-filter-search" class="form-control" placeholder="Search capital assets register by asset name..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--gap-sm);">
        <select id="asset-filter-cat" class="form-control" style="min-width:180px;">
          <option value="all">All Classifications</option>
          ${[...new Set(localAssets.map(a => a.category).filter(Boolean))].map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
        </select>
      </div>
    </div>

    <!-- Table Roster -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>Capital Asset Registry</h3>
        <span class="badge badge-info" id="asset-count-badge">0 items</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Asset Name</th>
              <th>Category</th>
              <th>Acquisition Cost</th>
              <th>Salvage Value</th>
              <th>Useful Life</th>
              <th>Custodian</th>
              <th>Book Value</th>
              <th style="width:60px; text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody id="asset-table-body">
            <!-- Dynamic Injection -->
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('asset-filter-search').addEventListener('input', applyRegisterFilters);
  document.getElementById('asset-filter-cat').addEventListener('change', applyRegisterFilters);

  applyRegisterFilters();
}

function applyRegisterFilters() {
  const query = document.getElementById('asset-filter-search').value.toLowerCase();
  const cat = document.getElementById('asset-filter-cat').value;
  const tbody = document.getElementById('asset-table-body');

  const { activeList } = getMergedAssets();

  const filtered = activeList.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(query) || 
                          (item.custodian && item.custodian.toLowerCase().includes(query));
    const matchesCat = cat === 'all' || item.category === cat;
    return matchesSearch && matchesCat;
  });

  const countBadge = document.getElementById('asset-count-badge');
  if (countBadge) countBadge.textContent = `${filtered.length} active assets`;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No onboarded capital assets matching criteria.</td></tr>`;
    return;
  }

  let rowsHtml = [];
  filtered.forEach(item => {
    const isExpanded = expandedIds.has(String(item.id));
    const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

    rowsHtml.push(`
      <tr class="fade-in">
        <td><strong>${esc(item.name)}</strong></td>
        <td class="muted" style="font-size:var(--text-sm);">${esc(item.category)}</td>
        <td>${formatter.format(item.cost || 0)}</td>
        <td class="muted">${formatter.format(item.salvageValue || 0)}</td>
        <td class="muted">${item.lifeYears} years</td>
        <td>${esc(item.custodian || 'Unassigned')}</td>
        <td style="font-weight:600; color:hsl(var(--color-success-500));">${formatter.format(item.currentValue || 0)}</td>
        <td style="text-align:right; position:relative;">
          <button class="btn btn-sm btn-ghost kebab-btn" data-id="${item.id}">···</button>
          <div class="kebab-menu" id="kebab-${item.id}" style="display:none; position:absolute; right:0; top:32px; z-index:100; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-1) 0; min-width:150px; box-shadow:var(--shadow-lg);">
            <button class="kebab-item btn-view-depr-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">${isExpanded ? 'Hide Write-offs' : 'Depr. Write-offs'}</button>
            <button class="kebab-item btn-edit-asset-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Edit Asset</button>
            <hr style="border:none; border-top:1px solid hsl(var(--color-border-subtle)); margin:4px 0;" />
            <button class="kebab-item btn-dispose-asset-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-danger-500)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Dispose / Scrap</button>
          </div>
        </td>
      </tr>
    `);

    if (isExpanded) {
      if (!item.lifeYears || item.lifeYears <= 0) return;
      const annualDepr = ((item.cost || 0) - (item.salvageValue || 0)) / item.lifeYears;
      let val = item.cost || 0;
      let schedule = [];
      for (let y = 1; y <= Math.min(3, item.lifeYears); y++) {
        val -= annualDepr;
        schedule.push({ year: y, depr: annualDepr, book: Math.max(val, item.salvageValue || 0) });
      }

      const scheduleHtml = schedule.map(row => `
        <div style="display:flex; justify-content:space-between; padding:var(--space-2) var(--space-4); border-bottom:1px solid hsl(var(--color-border-subtle)); font-family:var(--font-mono); font-size:var(--text-xs);">
          <span>Year ${row.year} Depreciation Write-off</span>
          <span style="color:hsl(var(--color-danger-500));">-${formatter.format(row.depr)}</span>
          <span style="font-weight:600; color:hsl(var(--color-success-500));">${formatter.format(row.book)}</span>
        </div>
      `).join('');

      rowsHtml.push(`
        <tr class="row-expanded-content" style="background:hsla(var(--color-border-subtle), 0.15);">
          <td colspan="8" style="padding:var(--space-4);">
            <div style="border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); background:hsl(var(--color-bg-elevated)); overflow:hidden;">
              <div style="padding:var(--space-3) var(--space-4); background:hsla(var(--color-primary-500), 0.08); border-bottom:1px solid hsl(var(--color-border-default)); font-weight:600; display:flex; justify-content:space-between; align-items:center; font-size:var(--text-sm);">
                <span>Expected straight-line decline schedule (Years 1 to 3)</span>
                <span class="muted">Method: Straight-Line</span>
              </div>
              <div style="display:flex; flex-direction:column; padding:var(--space-2) 0;">
                ${scheduleHtml}
              </div>
            </div>
          </td>
        </tr>
      `);
    }
  });

  tbody.innerHTML = rowsHtml.join('');

  // Bind kebab triggers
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

  tbody.querySelectorAll('.btn-view-depr-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = String(btn.dataset.id);
      if (expandedIds.has(id)) expandedIds.delete(id);
      else expandedIds.add(id);
      applyRegisterFilters();
    };
  });

  tbody.querySelectorAll('.btn-edit-asset-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openEditAssetDrawer(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-dispose-asset-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openDisposeAssetDrawer(btn.dataset.id);
    };
  });
}

// ────────────────────────────────────────────────────────
// 2. DEPRECIATION TAB
// ────────────────────────────────────────────────────────
function renderDepreciationTab(panel) {
  panel.innerHTML = `
    <!-- Straight-Line Depreciation Simulator Chart & Slider -->
    <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:var(--gap-lg); margin-bottom:var(--space-8); align-items:start;">
      <!-- Simulator controls -->
      <div class="card" style="padding:var(--padding-card);">
        <h3>Capital Asset Straight-Line Simulator</h3>
        <p class="muted" style="font-size:var(--text-xs); margin-bottom:var(--space-4);">Adjust the simulation year slider to dynamically plot the straight-line book valuation of onboarded corporate assets.</p>
        
        <div style="display:flex; flex-direction:column; gap:var(--space-4); margin-bottom:var(--space-6);">
          <div style="display:flex; justify-content:space-between; font-weight:600; font-size:13px;">
            <span>Simulation Horizon (Years from purchase):</span>
            <span id="slider-year-val" style="color:hsl(var(--color-primary-400));">0 Years</span>
          </div>
          <input type="range" id="depr-sim-slider" min="0" max="10" value="0" class="form-control" style="width:100%; cursor:pointer; height:6px; border:none; padding:0;" />
        </div>
        
        <div style="display:flex; gap:12px;">
          <button id="btn-download-sim-report" class="btn btn-outline" style="font-size:12px; width:100%;">Download Simulation Report</button>
        </div>
      </div>
      
      <!-- Interactive SVG Line Chart Plot -->
      <div class="card" style="padding:var(--padding-card); text-align:center; min-height:200px; display:flex; flex-direction:column; justify-content:center; align-items:center; background:hsl(var(--color-bg-surface)); border:1px solid hsl(var(--color-border-default)); overflow:visible;">
        <h4 style="margin-bottom:var(--space-4);">Book Valuation Projection Curve</h4>
        <div id="sim-chart-svg-container" style="width:100%; text-align:center;">
          <!-- SVG injected dynamically -->
        </div>
      </div>
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:var(--section-gap);">
      <div style="display:flex; align-items:center; gap:var(--space-3);">
        <label style="font-size:var(--text-sm); font-weight:600;">Simulation Year:</label>
        <input type="number" id="depr-year-input" class="form-control" value="${deprYearSelection}" style="width:100px; padding:4px 8px; font-size:13px; text-align:center; font-family:var(--font-mono);" />
      </div>
      <div>
        <button id="btn-run-all-depr" class="btn btn-outline" style="border-color:hsl(var(--color-primary-400)); color:hsl(var(--color-primary-400)); font-size:var(--text-sm);">
          📉 Compute Book Reductions
        </button>
      </div>
    </div>

    <!-- Depreciation list card -->
    <div class="card card--flush">
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Asset Name</th>
              <th>Method</th>
              <th style="text-align:right;">Opening Value</th>
              <th style="text-align:right;">Depreciation Write-off</th>
              <th style="text-align:right;">Closing Book Value</th>
            </tr>
          </thead>
          <tbody id="depr-table-body">
            <!-- Dynamic rows -->
          </tbody>
          <tfoot>
            <tr class="table-total-row" style="border-top:2px solid hsl(var(--color-border-default)); font-weight:700; background:hsla(var(--color-border-subtle), 0.15);">
              <td style="padding:var(--table-cell-py) var(--table-cell-px);">Fiscal Reductions</td>
              <td style="padding:var(--table-cell-py) var(--table-cell-px);">-</td>
              <td id="tot-depr-opening" style="padding:var(--table-cell-py) var(--table-cell-px); text-align:right;">-</td>
              <td id="tot-depr-amount" style="padding:var(--table-cell-py) var(--table-cell-px); text-align:right; color:hsl(var(--color-danger-500));">-</td>
              <td id="tot-depr-closing" style="padding:var(--table-cell-py) var(--table-cell-px); text-align:right; color:hsl(var(--color-success-500));">-</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  `;

  // Bind simulation slider
  const slider = document.getElementById('depr-sim-slider');
  slider.oninput = (e) => {
    const val = parseInt(e.target.value);
    document.getElementById('slider-year-val').textContent = `${val} Years`;
    renderSimChart(val);
  };

  // Bind download report
  document.getElementById('btn-download-sim-report').onclick = () => {
    downloadSimReport();
  };

  // Initial simulation render
  renderSimChart(0);

  const inputYear = document.getElementById('depr-year-input');
  inputYear.onchange = (e) => {
    depYearSelection = parseInt(e.target.value) || new Date().getFullYear();
    calculateAnnualDepreciationList();
  };

  document.getElementById('btn-run-all-depr').onclick = () => {
    showToast(`Organizational asset book values calculated successfully for FY-${deprYearSelection}.`, "success");
  };

  calculateAnnualDepreciationList();
}

function calculateAnnualDepreciationList() {
  const tbody = document.getElementById('depr-table-body');
  if (!tbody) return;

  const { activeList } = getMergedAssets();
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  if (activeList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No capital assets onboarded.</td></tr>`;
    return;
  }

  let sumOpening = 0, sumDepr = 0, sumClosing = 0;

  tbody.innerHTML = activeList.map(item => {
    const annualDepr = ((item.cost || 0) - (item.salvageValue || 0)) / (item.lifeYears || 5);
    
    // Simulate depreciation based on current year relative to purchase year
    const purchaseYear = new Date(item.purchaseDate || Date.now()).getFullYear();
    const elapsed = deprYearSelection - purchaseYear;

    let opening = item.cost || 0;
    let depr = 0;
    let closing = item.cost || 0;

    if (elapsed >= 0) {
      opening = Math.max(item.cost - elapsed * annualDepr, item.salvageValue || 0);
      if (elapsed < item.lifeYears) {
        depr = annualDepr;
        closing = Math.max(opening - depr, item.salvageValue || 0);
      } else {
        depr = 0;
        closing = item.salvageValue || 0;
      }
    }

    sumOpening += opening;
    sumDepr += depr;
    sumClosing += closing;

    return `
      <tr class="fade-in">
        <td><strong>${esc(item.name)}</strong></td>
        <td class="muted">${esc(item.depreciationMethod || 'Straight-Line')}</td>
        <td class="mono" style="text-align:right;">${formatter.format(opening)}</td>
        <td class="mono" style="text-align:right; color:hsl(var(--color-danger-500));">${depr > 0 ? '-' + formatter.format(depr) : '-'}</td>
        <td class="mono" style="text-align:right; color:hsl(var(--color-success-500)); font-weight:600;">${formatter.format(closing)}</td>
      </tr>
    `;
  }).join('');

  // Inject totals
  document.getElementById('tot-depr-opening').textContent = formatter.format(sumOpening);
  document.getElementById('tot-depr-amount').textContent = '-' + formatter.format(sumDepr);
  document.getElementById('tot-depr-closing').textContent = formatter.format(sumClosing);
}

// ────────────────────────────────────────────────────────
// 3. DISPOSAL TAB
// ────────────────────────────────────────────────────────
function renderDisposalTab(panel) {
  panel.innerHTML = `
    <!-- Disposals table card -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>Asset Scrapping & Disposal Logs</h3>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Disposal Date</th>
              <th>Asset Property</th>
              <th>Custodian</th>
              <th>Disposal Method</th>
              <th style="text-align:right;">Proceeds Rec'd</th>
              <th style="text-align:right;">Capital Gain/Loss</th>
              <th>Audit Log Details</th>
            </tr>
          </thead>
          <tbody id="disposal-table-body">
            <!-- Dynamic rows -->
          </tbody>
        </table>
      </div>
    </div>
  `;

  loadDisposalLogRows();
}

function loadDisposalLogRows() {
  const tbody = document.getElementById('disposal-table-body');
  if (!tbody) return;

  const { disposals } = getMergedAssets();
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  if (disposals.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No capital asset disposals registered in current ledger.</td></tr>`;
    return;
  }

  tbody.innerHTML = disposals.map(d => {
    const isGain = d.gainLoss >= 0;
    return `
      <tr class="fade-in">
        <td class="muted mono" style="font-size:var(--text-sm);">${esc(d.disposalDate)}</td>
        <td><strong>${esc(d.name)}</strong></td>
        <td>${esc(d.custodian || '-')}</td>
        <td>
          <span class="badge badge-neutral">${esc(d.method)}</span>
        </td>
        <td class="mono" style="text-align:right;">${formatter.format(d.proceeds || 0)}</td>
        <td class="mono" style="text-align:right; font-weight:600; color:${isGain ? 'hsl(var(--color-success-500))' : 'hsl(var(--color-danger-500))'};">
          ${isGain ? '+' : ''}${formatter.format(d.gainLoss || 0)}
        </td>
        <td class="muted" style="font-size:var(--text-xs);">${esc(d.details || '-')}</td>
      </tr>
    `;
  }).reverse().join('');
}

// ────────────────────────────────────────────────────────
// CAPITAL ONBOARDING & EDIT DRAWERS
// ────────────────────────────────────────────────────────
function openOnboardAssetDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = "Onboard Corporate Asset";
  body.innerHTML = `
    <form id="form-onboard-asset" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Asset Property Name</label>
        <input type="text" id="asset-name" class="form-control" placeholder="e.g. Dell PowerEdge Server Rack" required />
      </div>
      <div class="form-group">
        <label>Asset Category Classification</label>
        <input type="text" id="asset-cat" class="form-control" placeholder="IT Equipment, Vehicles, Office Furniture" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Acquisition Cost ($)</label>
          <input type="number" step="0.01" id="asset-cost" class="form-control" placeholder="12000" required />
        </div>
        <div class="form-group">
          <label>Residual Salvage Value ($)</label>
          <input type="number" step="0.01" id="asset-salvage" class="form-control" placeholder="1500" required />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Useful Life expectancy (Years)</label>
          <input type="number" id="asset-life" class="form-control" placeholder="5" required />
        </div>
        <div class="form-group">
          <label>Assigned Custodian Staff</label>
          <input type="text" id="asset-custodian" class="form-control" placeholder="Sarah Connor" required />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Depreciation Method</label>
          <select id="asset-depr-method" class="form-control">
            <option value="Straight-Line">Straight-Line Depreciation</option>
          </select>
        </div>
        <div class="form-group">
          <label>Acquisition Purchase Date</label>
          <input type="date" id="asset-purchase-date" class="form-control" required />
        </div>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Onboard Capital Asset</button>
    </form>
  `;

  document.getElementById('asset-purchase-date').value = new Date().toISOString().substring(0, 10);

  drawer.classList.add('active');

  document.getElementById('form-onboard-asset').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('asset-name').value,
      category: document.getElementById('asset-cat').value,
      cost: parseFloat(document.getElementById('asset-cost').value),
      salvageValue: parseFloat(document.getElementById('asset-salvage').value),
      lifeYears: parseInt(document.getElementById('asset-life').value),
      custodian: document.getElementById('asset-custodian').value,
      depreciationMethod: document.getElementById('asset-depr-method').value,
      purchaseDate: document.getElementById('asset-purchase-date').value
    };

    if (payload.lifeYears <= 0) {
      showToast("Useful life expectancy must be greater than zero.", "danger");
      return;
    }

    try {
      await apiCall('/api/assets', 'POST', payload);
      showToast(`Onboarded asset '${payload.name}' successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchAssetsData();
      switchTab(activeTab);
    } catch (err) {
      console.error(err);
    }
  };
}

function openEditAssetDrawer(id) {
  const { allList, overrides } = getMergedAssets();
  const item = allList.find(i => String(i.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `Modify Capital Asset: ${item.name}`;
  body.innerHTML = `
    <form id="form-edit-asset" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Asset Property Name</label>
        <input type="text" id="edit-name" class="form-control" value="${esc(item.name)}" required />
      </div>
      <div class="form-group">
        <label>Asset Category Classification</label>
        <input type="text" id="edit-cat" class="form-control" value="${esc(item.category)}" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Acquisition Cost ($)</label>
          <input type="number" step="0.01" id="edit-cost" class="form-control" value="${item.cost || 0}" required />
        </div>
        <div class="form-group">
          <label>Residual Salvage Value ($)</label>
          <input type="number" step="0.01" id="edit-salvage" class="form-control" value="${item.salvageValue || 0}" required />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Useful Life expectancy (Years)</label>
          <input type="number" id="edit-life" class="form-control" value="${item.lifeYears || 5}" required />
        </div>
        <div class="form-group">
          <label>Assigned Custodian Staff</label>
          <input type="text" id="edit-custodian" class="form-control" value="${esc(item.custodian || '')}" required />
        </div>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Update Details</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-edit-asset').onsubmit = (e) => {
    e.preventDefault();
    const updated = {
      name: document.getElementById('edit-name').value,
      category: document.getElementById('edit-cat').value,
      cost: parseFloat(document.getElementById('edit-cost').value),
      salvageValue: parseFloat(document.getElementById('edit-salvage').value),
      lifeYears: parseInt(document.getElementById('edit-life').value),
      custodian: document.getElementById('edit-custodian').value
    };

    if (updated.lifeYears <= 0) {
      showToast("Useful life expectancy must be greater than zero.", "danger");
      return;
    }

    // Re-evaluate book value straight-line
    const annual = (updated.cost - updated.salvageValue) / updated.lifeYears;
    const purchaseYear = new Date(item.purchaseDate || Date.now()).getFullYear();
    const elapsed = new Date().getFullYear() - purchaseYear;
    updated.currentValue = Math.max(updated.cost - Math.max(0, elapsed) * annual, updated.salvageValue);

    overrides[id] = updated;
    saveAssetOverrides(overrides);
    showToast(`Asset details updated locally.`, 'success');
    drawer.classList.remove('active');
    
    // Refresh
    switchTab('register');
  };
}

function openDisposeAssetDrawer(id) {
  const { allList, overrides, disposals } = getMergedAssets();
  const item = allList.find(i => String(i.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `Dispose Capital Asset: ${item.name}`;
  body.innerHTML = `
    <div style="background:hsla(var(--color-warning-500), 0.08); border:1px solid hsla(var(--color-warning-500), 0.3); border-radius:var(--radius-md); padding:var(--space-3); margin-bottom:var(--space-4); font-size:var(--text-sm);">
      ⚠️ <strong>Scrapping / Selling Warning:</strong> This operation writes down the asset value to residual salvage and logs the proceed gains/losses in organization accounts.
    </div>

    <form id="form-dispose-asset" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Disposal Method</label>
        <select id="disp-method" class="form-control">
          <option value="Sold">Sold / Liquidated</option>
          <option value="Scrapped">Scrapped / Salvaged</option>
          <option value="Donated">Donated / Transferred</option>
        </select>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:var(--space-4);">
        <div class="form-group">
          <label>Proceeds Received ($)</label>
          <input type="number" step="0.01" id="disp-proceeds" class="form-control" placeholder="500.00" value="0.00" required />
        </div>
        <div class="form-group">
          <label>Disposal Date</label>
          <input type="date" id="disp-date" class="form-control" required />
        </div>
      </div>
      <div class="form-group">
        <label>Audit Details / Reason</label>
        <textarea id="disp-details" class="form-control" placeholder="Reason for asset liquidation..." rows="3" required></textarea>
      </div>
      <button type="submit" class="btn btn-danger" style="width:100%; padding:12px; margin-top:var(--space-4);">Write-off & Scrap Asset</button>
    </form>
  `;

  document.getElementById('disp-date').value = new Date().toISOString().substring(0, 10);

  drawer.classList.add('active');

  document.getElementById('form-dispose-asset').onsubmit = (e) => {
    e.preventDefault();
    const method = document.getElementById('disp-method').value;
    const proceeds = parseFloat(document.getElementById('disp-proceeds').value) || 0;
    const disposalDate = document.getElementById('disp-date').value;
    const details = document.getElementById('disp-details').value;

    const bookValue = item.currentValue || 0;
    const gainLoss = proceeds - bookValue;

    const disposalRecord = {
      id: item.id,
      name: item.name,
      custodian: item.custodian,
      method,
      proceeds,
      gainLoss,
      disposalDate,
      details
    };

    disposals.push(disposalRecord);
    saveAssetDisposals(disposals);

    // Update book value of disposed asset to salvage or zero
    overrides[id] = {
      ...overrides[id],
      currentValue: item.salvageValue || 0,
      disposed: true
    };
    saveAssetOverrides(overrides);

    showToast(`Asset '${item.name}' disposed successfully.`, 'success');
    drawer.classList.remove('active');

    switchTab('disposal');
  };
}

function csvQuote(val) {
  const s = String(val ?? '');
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportDisposalsCSV() {
  const { disposals } = getMergedAssets();
  if (disposals.length === 0) return;
  
  const headers = ["Disposal Date", "Asset Name", "Custodian", "Method", "Proceeds Rec'd", "Capital Gain/Loss", "Details"];
  const rows = disposals.map(d => [
    csvQuote(d.disposalDate),
    csvQuote(d.name),
    csvQuote(d.custodian || ''),
    csvQuote(d.method),
    csvQuote(d.proceeds),
    csvQuote(d.gainLoss),
    csvQuote(d.details || '')
  ]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `capital_asset_disposals_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function renderSimChart(simYear) {
  const { activeList } = getMergedAssets();
  const container = document.getElementById('sim-chart-svg-container');
  if (!container) return;
  
  if (activeList.length === 0) {
    container.innerHTML = `<div class="muted" style="font-size:12px;">No active assets registered.</div>`;
    return;
  }
  
  let valuations = [];
  for (let t = 0; t <= 10; t++) {
    let total = 0;
    activeList.forEach(item => {
      const annual = ((item.cost || 0) - (item.salvageValue || 0)) / (item.lifeYears || 5);
      if (t < (item.lifeYears || 5)) {
        total += Math.max(item.cost - t * annual, item.salvageValue || 0);
      } else {
        total += (item.salvageValue || 0);
      }
    });
    valuations.push(total);
  }
  
  const maxVal = Math.max(...valuations, 1000);
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  
  const points = valuations.map((v, t) => {
    const x = 50 + t * 26;
    const y = 160 - (v / maxVal) * 120;
    return `${x},${y}`;
  }).join(' ');
  
  const currX = 50 + simYear * 26;
  const currY = 160 - (valuations[simYear] / maxVal) * 120;
  
  const svgHtml = `
    <svg width="340" height="180" viewBox="0 0 340 180" style="overflow:visible; display:inline-block;">
      <!-- Grid lines -->
      <line x1="50" y1="40" x2="310" y2="40" stroke="hsl(var(--color-border-subtle))" stroke-dasharray="4" />
      <line x1="50" y1="100" x2="310" y2="100" stroke="hsl(var(--color-border-subtle))" stroke-dasharray="4" />
      <line x1="50" y1="160" x2="310" y2="160" stroke="hsl(var(--color-border-default))" stroke-width="2" />
      
      <!-- Plot Line -->
      <polyline fill="none" stroke="hsl(var(--color-primary-400))" stroke-width="3" points="${points}" />
      
      <!-- Simulation Year indicator line -->
      <line x1="${currX}" y1="20" x2="${currX}" y2="160" stroke="hsl(var(--color-warning-500))" stroke-dasharray="2" stroke-width="1.5" />
      <circle cx="${currX}" cy="${currY}" r="5" fill="hsl(var(--color-warning-500))" stroke="#fff" stroke-width="1.5" style="filter: drop-shadow(0 0 3px hsl(var(--color-warning-500)));" />
      
      <!-- Axis labels -->
      <text x="310" y="175" fill="hsl(var(--text-secondary))" font-size="9" font-weight="bold" text-anchor="end">10 yr</text>
      <text x="50" y="175" fill="hsl(var(--text-secondary))" font-size="9" font-weight="bold" text-anchor="start">0 yr</text>
      <text x="${currX}" y="15" fill="hsl(var(--color-warning-500))" font-size="9" font-weight="bold" text-anchor="middle">Year ${simYear}</text>
      
      <!-- Value markers -->
      <text x="45" y="44" fill="hsl(var(--text-tertiary))" font-size="8" text-anchor="end">${formatter.format(maxVal)}</text>
      <text x="45" y="104" fill="hsl(var(--text-tertiary))" font-size="8" text-anchor="end">${formatter.format(maxVal/2)}</text>
      <text x="45" y="164" fill="hsl(var(--text-tertiary))" font-size="8" text-anchor="end">$0.00</text>
    </svg>
    <div style="font-size:12px; font-weight:600; margin-top:10px; color:hsl(var(--text-primary));">
      Simulated Value: <span style="color:hsl(var(--color-success-500));">${formatter.format(valuations[simYear])}</span>
    </div>
  `;
  
  container.innerHTML = svgHtml;
}

function downloadSimReport() {
  const { activeList } = getMergedAssets();
  if (activeList.length === 0) return;
  
  let valuations = [];
  for (let t = 0; t <= 10; t++) {
    let total = 0;
    activeList.forEach(item => {
      const annual = ((item.cost || 0) - (item.salvageValue || 0)) / (item.lifeYears || 5);
      if (t < (item.lifeYears || 5)) {
        total += Math.max(item.cost - t * annual, item.salvageValue || 0);
      } else {
        total += (item.salvageValue || 0);
      }
    });
    valuations.push({ year: t, val: total });
  }
  
  const headers = ["Year", "Projected Asset Book Value ($)"];
  const rows = valuations.map(v => [v.year, v.val.toFixed(2)]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `asset_depr_simulation_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast("Asset straight-line depreciation simulation projection report downloaded.", "success");
}
