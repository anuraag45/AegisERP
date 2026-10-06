// AegisERP Finance & Accounting Module v2
// Phase B: 3-Tab Layout (Invoices, Ledger, Overview), Double-Entry Accounting, Custom Printable Invoice Canvas
import { apiCall, showToast, store } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localLedger = [];
let localInvoices = [];
let localSettings = {};
let localCustomers = [];
let activeTab = 'invoices'; // invoices, ledger, overview
let selectedIds = new Set(); // For bulk selection

let ledgerPage = 1;
let ledgerPageSize = 10;

export async function render(container) {
  selectedIds.clear();
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Financial & Invoicing Controls</h1>
        <p class="muted">Track double-entry general ledger logs, issue customer invoices, and audit organization margins.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-add-ledger" class="btn btn-outline">Record Journal Entry</button>
        <button id="btn-create-invoice" class="btn btn-primary">+ Create Invoice</button>
      </div>
    </div>

    <!-- Tab Navigation -->
    <div class="tab-nav" style="margin-bottom:var(--space-6);">
      <button class="tab-nav-item ${activeTab === 'invoices' ? 'active' : ''}" data-tab="invoices">
        Issued Invoices
      </button>
      <button class="tab-nav-item ${activeTab === 'ledger' ? 'active' : ''}" data-tab="ledger">
        General Ledger
      </button>
      <button class="tab-nav-item ${activeTab === 'overview' ? 'active' : ''}" data-tab="overview">
        Margin Overview
      </button>
    </div>

    <!-- Dynamic Tab Content -->
    <div id="finance-tab-content">
      <!-- Loader Shimmer -->
      <div class="card card--flush" style="padding:var(--padding-card);">
        <div class="skeleton-shimmer" style="height:24px; width:45%; margin-bottom:16px;"></div>
        <div class="skeleton-shimmer" style="height:180px; width:100%;"></div>
      </div>
    </div>

    <!-- Printable Invoice Drawer Overlay Canvas -->
    <div id="invoice-preview-drawer" class="card card--interactive" style="display:none; padding:var(--padding-card); border:1px solid hsl(var(--color-border-default)); max-width:800px; margin:var(--space-8) auto 0; box-shadow:var(--shadow-lg);">
      <!-- Loaded dynamically on View click -->
    </div>
  `;
}

export async function init() {
  await fetchFinanceData();

  // Tab navigation bindings
  document.querySelectorAll('.tab-nav-item').forEach(btn => {
    btn.onclick = () => {
      switchTab(btn.dataset.tab);
    };
  });

  document.getElementById('btn-add-ledger').onclick = () => openAddLedgerDrawer();
  document.getElementById('btn-create-invoice').onclick = () => openCreateInvoiceDrawer();

  // Close kebab menus on click outside
  window.addEventListener('click', (e) => {
    if (!e.target.classList.contains('kebab-btn')) {
      document.querySelectorAll('.kebab-menu').forEach(m => m.style.display = 'none');
    }
  });

  switchTab(activeTab);
}

async function fetchFinanceData() {
  try {
    const [ledg, invs, sett, custs] = await Promise.all([
      apiCall('/api/finance/ledger'),
      apiCall('/api/finance/invoices'),
      apiCall('/api/settings'),
      apiCall('/api/crm/customers').catch(() => [])
    ]);

    localLedger = ledg;
    localInvoices = invs;
    localSettings = sett;
    localCustomers = custs;
  } catch (err) {
    console.error("Failed to load accounting details:", err);
  }
}

function switchTab(tabId) {
  activeTab = tabId;
  selectedIds.clear();
  ledgerPage = 1;

  document.querySelectorAll('.tab-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  const panel = document.getElementById('hr-tab-content'); // Fallback if name mismatches
  const target = document.getElementById('finance-tab-content') || panel;
  if (!target) return;

  // Render tab content
  if (tabId === 'invoices') {
    renderInvoicesTab(target);
  } else if (tabId === 'ledger') {
    renderLedgerTab(target);
  } else if (tabId === 'overview') {
    renderOverviewTab(target);
  }
}

// Get simulated status overrides from localStorage for database-less changes
function getInvoiceStatus(inv) {
  const override = localStorage.getItem(`aegis_invoice_status_${inv.id}`);
  return override || inv.status || 'Draft';
}

function setInvoiceStatus(id, status) {
  localStorage.setItem(`aegis_invoice_status_${id}`, status);
}

// ────────────────────────────────────────────────────────
// 1. INVOICES TAB
// ────────────────────────────────────────────────────────
function renderInvoicesTab(panel) {
  // Stat calculations
  let paidCount = 0, pendingCount = 0, overdueCount = 0;
  let outstandingVal = 0;
  const todayStr = new Date().toISOString().substring(0, 10);

  localInvoices.forEach(inv => {
    const status = getInvoiceStatus(inv);
    const total = (inv.amount || 0) + (inv.tax || 0);

    if (status === 'Paid') {
      paidCount++;
    } else {
      pendingCount++;
      outstandingVal += total;
      if (inv.dueDate && inv.dueDate < todayStr) {
        overdueCount++;
      }
    }
  });

  panel.innerHTML = `
    <!-- Invoice Stat Strip -->
    <div class="stat-strip" style="margin-bottom:var(--space-6); display:grid; grid-template-columns: repeat(4, 1fr); gap:var(--gap-md);">
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Invoices Paid</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-success-500));">${paidCount}</h3>
      </div>
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Pending Billing</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-warning-500));">${pendingCount}</h3>
      </div>
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Overdue Accounts</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-danger-500));">${overdueCount}</h3>
      </div>
      <div class="card" style="padding:var(--space-4); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Outstanding Receivables</span>
        <h3 style="font-size:var(--text-xl); margin-top:4px; color:hsl(var(--color-info-500));">$${outstandingVal.toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})}</h3>
      </div>
    </div>

    <!-- Bulk Action Overlay Bar -->
    <div class="bulk-action-bar" id="bulk-bar" style="display:none; margin-bottom:var(--space-4);">
      <span class="bulk-count"><span id="bulk-count-num">0</span> selected</span>
      <div style="display:flex; gap:var(--space-2); margin-left:var(--space-4);">
        <button class="btn btn-sm btn-outline" id="btn-bulk-paid">Mark Paid</button>
        <button class="btn btn-sm btn-outline" id="btn-bulk-export">Export Invoice List</button>
      </div>
      <button class="btn btn-sm btn-ghost" id="btn-bulk-deselect" style="margin-left:auto;">✕ Clear</button>
    </div>

    <!-- Filters command bar -->
    <div class="command-bar" style="margin-bottom:var(--section-gap); display:flex; flex-wrap:wrap; gap:var(--space-3); align-items:center;">
      <div class="command-bar-search" style="flex-grow:1; min-width:240px;">
        <input type="text" id="inv-filter-search" class="form-control" placeholder="Search invoices by client name or invoice number..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--space-2); align-items:center; flex-wrap:wrap;">
        <select id="inv-filter-status" class="form-control" style="min-width:160px;">
          <option value="all">All Invoices</option>
          <option value="Paid">Paid Only</option>
          <option value="Pending">Pending / Unpaid</option>
          <option value="Overdue">Overdue Invoices</option>
        </select>
        
        <div style="display:flex; gap:4px; align-items:center; border:1px solid hsl(var(--color-border-default)); padding:4px var(--space-2); border-radius:var(--radius-md); background:hsl(var(--color-bg-surface));">
          <select id="finance-saved-filters" class="form-control" style="border:none; padding:4px; min-width:140px; background:transparent; font-size:12px; font-weight:600;">
            <!-- Rendered dynamically -->
          </select>
          <button id="btn-finance-save-filter" class="btn btn-sm btn-ghost" style="padding:4px 8px; font-size:11px; font-weight:bold; color:hsl(var(--color-primary-400));" title="Save current filter combination">+ Save</button>
          <button id="btn-finance-delete-filter" class="btn btn-sm btn-ghost" style="padding:4px; font-size:11px; color:hsl(var(--color-danger-500));" title="Delete selected filter">✕</button>
        </div>
      </div>
    </div>

    <div class="card card--flush">
      <div class="card-header">
        <h3>Receivable Catalog</h3>
        <span class="badge badge-info" id="inv-count-badge">${localInvoices.length} invoices</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:40px; text-align:center;">
                <input type="checkbox" id="th-select-all-inv" style="cursor:pointer;" />
              </th>
              <th>Invoice No.</th>
              <th>Customer Client</th>
              <th>Gross Amount</th>
              <th>Sales Tax</th>
              <th>Due Date</th>
              <th>Status</th>
              <th style="width:60px; text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody id="invoices-table-body">
            <!-- Dynamic Injection -->
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('inv-filter-search').addEventListener('input', applyInvoicesFilters);
  document.getElementById('inv-filter-status').addEventListener('change', applyInvoicesFilters);

  // Checkbox select all
  document.getElementById('th-select-all-inv').onchange = (e) => {
    const visibleCbs = document.querySelectorAll('.td-inv-select');
    visibleCbs.forEach(cb => {
      cb.checked = e.target.checked;
      const id = cb.dataset.id;
      if (e.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
    });
    updateBulkActionBar();
  };

  // Bulk actions
  document.getElementById('btn-bulk-deselect').onclick = () => {
    selectedIds.clear();
    const selectAllCb = document.getElementById('th-select-all-inv');
    if (selectAllCb) selectAllCb.checked = false;
    document.querySelectorAll('.td-inv-select').forEach(cb => cb.checked = false);
    updateBulkActionBar();
  };

  document.getElementById('btn-bulk-paid').onclick = () => {
    bulkMarkPaid();
  };

  document.getElementById('btn-bulk-export').onclick = () => {
    exportSelectedInvoicesCSV();
  };

  // Saved Filters
  renderSavedFiltersSelect();
  document.getElementById('btn-finance-save-filter').onclick = saveCurrentFilter;
  document.getElementById('btn-finance-delete-filter').onclick = deleteSelectedFilter;
  document.getElementById('finance-saved-filters').onchange = (e) => {
    const name = e.target.value;
    if (!name || name === 'default') return;
    applySavedFilter(name);
  };

  applyInvoicesFilters();
}

function applyInvoicesFilters() {
  const query = document.getElementById('inv-filter-search').value.toLowerCase();
  const filterVal = document.getElementById('inv-filter-status').value;
  const tbody = document.getElementById('invoices-table-body');
  const todayStr = new Date().toISOString().substring(0, 10);

  const filtered = localInvoices.filter(inv => {
    const status = getInvoiceStatus(inv);
    const matchesSearch = (inv.invoiceNumber || '').toLowerCase().includes(query) ||
                          (inv.customerName || '').toLowerCase().includes(query);
    
    let matchesStatus = true;
    if (filterVal === 'Paid') matchesStatus = status === 'Paid';
    else if (filterVal === 'Pending') matchesStatus = status !== 'Paid';
    else if (filterVal === 'Overdue') matchesStatus = status !== 'Paid' && inv.dueDate < todayStr;

    return matchesSearch && matchesStatus;
  });

  const countBadge = document.getElementById('inv-count-badge');
  if (countBadge) countBadge.textContent = `${filtered.length} invoices`;

  // Sync selections
  const filteredIds = new Set(filtered.map(i => String(i.id)));
  selectedIds.forEach(id => {
    if (!filteredIds.has(String(id))) selectedIds.delete(id);
  });
  updateBulkActionBar();

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No invoices match current filter criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(inv => {
    const isChecked = selectedIds.has(String(inv.id));
    const status = getInvoiceStatus(inv);
    const isPaid = status === 'Paid';
    const isOverdue = !isPaid && inv.dueDate < todayStr;
    const grossVal = (inv.amount || 0) + (inv.tax || 0);

    return `
      <tr class="fade-in">
        <td style="text-align:center;">
          <input type="checkbox" class="td-inv-select" data-id="${inv.id}" ${isChecked ? 'checked' : ''} style="cursor:pointer;" />
        </td>
        <td class="mono"><strong>${esc(inv.invoiceNumber)}</strong></td>
        <td><strong>${esc(inv.customerName)}</strong></td>
        <td><strong>$${grossVal.toFixed(2)}</strong></td>
        <td class="muted">$${(inv.tax || 0).toFixed(2)}</td>
        <td class="muted mono" style="font-size:var(--text-xs);">${esc(inv.dueDate)}</td>
        <td>
          <span class="badge ${isPaid ? 'badge-success' : isOverdue ? 'badge-danger' : 'badge-warning'}">
            ${isPaid ? 'Paid' : isOverdue ? 'Overdue' : 'Unpaid'}
          </span>
        </td>
        <td style="text-align:right; position:relative;">
          <button class="btn btn-sm btn-ghost kebab-btn" data-id="${inv.id}">···</button>
          <div class="kebab-menu" id="kebab-${inv.id}" style="display:none; position:absolute; right:0; top:32px; z-index:100; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-1) 0; min-width:140px; box-shadow:var(--shadow-lg);">
            <button class="kebab-item btn-view-inv-canvas" data-id="${inv.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">View Certificate</button>
            ${!isPaid ? `
              <button class="kebab-item btn-pay-inv-trigger" data-id="${inv.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-success-500)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Mark As Paid</button>
            ` : ''}
            <button class="kebab-item btn-void-inv-compl" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-tertiary)); font-size:var(--text-sm); cursor:not-allowed; opacity:0.6;">Void Transaction</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Attach selection checkbox
  tbody.querySelectorAll('.td-inv-select').forEach(cb => {
    cb.onchange = (e) => {
      const id = e.target.dataset.id;
      if (e.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      updateBulkActionBar();
    };
  });

  // Bind kebab actions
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

  tbody.querySelectorAll('.btn-view-inv-canvas').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      renderInvoicePreview(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-pay-inv-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      markSinglePaid(btn.dataset.id);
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

function markSinglePaid(id) {
  setInvoiceStatus(id, 'Paid');
  showToast("Invoice marked paid successfully.", "success");
  fetchFinanceData().then(() => switchTab('invoices'));
}

function bulkMarkPaid() {
  if (selectedIds.size === 0) return;
  selectedIds.forEach(id => setInvoiceStatus(id, 'Paid'));
  showToast(`Successfully marked ${selectedIds.size} invoices as paid.`, "success");
  selectedIds.clear();
  fetchFinanceData().then(() => switchTab('invoices'));
}

// ────────────────────────────────────────────────────────
// 2. LEDGER TAB
// ────────────────────────────────────────────────────────
function renderLedgerTab(panel) {
  panel.innerHTML = `
    <!-- Command Bar with Ledger Filters -->
    <div class="command-bar" style="margin-bottom:var(--section-gap);">
      <div class="command-bar-search" style="flex-grow:1;">
        <input type="text" id="ledg-filter-search" class="form-control" placeholder="Search general ledger accounts, details..." style="width:100%;" />
      </div>
      <div class="command-bar-filters">
        <select id="ledg-filter-account" class="form-control" style="min-width:180px;">
          <option value="all">All Accounts</option>
          ${[...new Set(localLedger.map(l => l.account).filter(Boolean))].map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}
        </select>
      </div>
    </div>

    <!-- Ledger Roster Flush Card -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>General Double-Entry Ledger</h3>
        <span class="badge badge-info" id="ledg-count-badge">${localLedger.length} items</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Posted Date</th>
              <th>Ledger Account</th>
              <th style="text-align:right;">Debit (+)</th>
              <th style="text-align:right;">Credit (-)</th>
              <th>Memo Details</th>
            </tr>
          </thead>
          <tbody id="ledger-table-body">
            <!-- Dynamic rows -->
          </tbody>
          <tfoot>
            <tr class="table-total-row" style="border-top:2px solid hsl(var(--color-border-default)); font-weight:700; background:hsla(var(--color-border-subtle), 0.15);">
              <td style="padding:var(--table-cell-py) var(--table-cell-px);">Ledger Balance</td>
              <td style="padding:var(--table-cell-py) var(--table-cell-px);">-</td>
              <td id="ledg-tot-debit" style="padding:var(--table-cell-py) var(--table-cell-px); text-align:right; color:hsl(var(--color-success-500));">-</td>
              <td id="ledg-tot-credit" style="padding:var(--table-cell-py) var(--table-cell-px); text-align:right; color:hsl(var(--color-danger-500));">-</td>
              <td id="ledg-tot-net" style="padding:var(--table-cell-py) var(--table-cell-px); font-weight:700;">-</td>
            </tr>
          </tfoot>
        </table>
      </div>
      
      <!-- Pagination Controls -->
      <div id="ledg-pagination-controls" style="display:flex; justify-content:space-between; align-items:center; padding:12px var(--padding-card); border-top:1px solid hsl(var(--color-border-default)); flex-wrap:wrap; gap:12px;">
        <div style="font-size:12px; color:hsl(var(--text-secondary));">
          Showing <span id="ledg-page-start">0</span>–<span id="ledg-page-end">0</span> of <span id="ledg-page-total">0</span> entries
        </div>
        <div style="display:flex; gap:12px; align-items:center;">
          <select id="ledg-page-size" class="form-control" style="padding:4px; font-size:12px; width:75px;">
            <option value="10" selected>10 / pg</option>
            <option value="20">20 / pg</option>
            <option value="50">50 / pg</option>
          </select>
          <div style="display:flex; gap:4px;">
            <button id="btn-ledg-prev" class="btn btn-sm btn-outline" style="padding:4px 10px;">◀ Prev</button>
            <button id="btn-ledg-next" class="btn btn-sm btn-outline" style="padding:4px 10px;">Next ▶</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('ledg-filter-search').addEventListener('input', () => {
    ledgerPage = 1;
    applyLedgerFilters();
  });
  document.getElementById('ledg-filter-account').addEventListener('change', () => {
    ledgerPage = 1;
    applyLedgerFilters();
  });

  // Pagination controls
  document.getElementById('ledg-page-size').onchange = (e) => {
    ledgerPageSize = parseInt(e.target.value);
    ledgerPage = 1;
    applyLedgerFilters();
  };

  document.getElementById('btn-ledg-prev').onclick = () => {
    if (ledgerPage > 1) {
      ledgerPage--;
      applyLedgerFilters();
    }
  };

  document.getElementById('btn-ledg-next').onclick = () => {
    const maxPage = Math.ceil(localLedger.length / ledgerPageSize);
    if (ledgerPage < maxPage) {
      ledgerPage++;
      applyLedgerFilters();
    }
  };

  applyLedgerFilters();
}

function applyLedgerFilters() {
  const query = document.getElementById('ledg-filter-search').value.toLowerCase();
  const account = document.getElementById('ledg-filter-account').value;
  const tbody = document.getElementById('ledger-table-body');

  const filtered = localLedger.filter(item => {
    const matchesSearch = (item.account || '').toLowerCase().includes(query) ||
                          (item.description || '').toLowerCase().includes(query);
    const matchesAccount = account === 'all' || item.account === account;
    return matchesSearch && matchesAccount;
  });

  const countBadge = document.getElementById('ledg-count-badge');
  if (countBadge) countBadge.textContent = `${filtered.length} entries`;

  // Ledger totals calculation must run on all matching records, not just paged
  let totDebit = 0, totCredit = 0;
  filtered.forEach(item => {
    totDebit += (item.debit || 0);
    totCredit += (item.credit || 0);
  });
  const net = totDebit - totCredit;
  document.getElementById('ledg-tot-debit').textContent = `$${totDebit.toFixed(2)}`;
  document.getElementById('ledg-tot-credit').textContent = `$${totCredit.toFixed(2)}`;
  document.getElementById('ledg-tot-net').textContent = `Net Balance: $${net.toFixed(2)}`;
  document.getElementById('ledg-tot-net').style.color = net === 0 ? 'hsl(var(--color-success-500))' : 'hsl(var(--color-primary-400))';

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:24px;">No transaction entries found.</td></tr>`;
    document.getElementById('ledg-page-start').textContent = 0;
    document.getElementById('ledg-page-end').textContent = 0;
    document.getElementById('ledg-page-total').textContent = 0;
    return;
  }

  // Sort descending by date
  filtered.sort((a,b) => new Date(b.date) - new Date(a.date));

  // Filtered list pagination segmenting
  const totalItems = filtered.length;
  const maxPage = Math.ceil(totalItems / ledgerPageSize) || 1;
  if (ledgerPage > maxPage) ledgerPage = maxPage;

  const startIdx = (ledgerPage - 1) * ledgerPageSize;
  const endIdx = Math.min(startIdx + ledgerPageSize, totalItems);
  const pagedItems = filtered.slice(startIdx, endIdx);

  // Update Page Labels
  document.getElementById('ledg-page-start').textContent = totalItems > 0 ? startIdx + 1 : 0;
  document.getElementById('ledg-page-end').textContent = endIdx;
  document.getElementById('ledg-page-total').textContent = totalItems;

  document.getElementById('btn-ledg-prev').disabled = (ledgerPage === 1);
  document.getElementById('btn-ledg-next').disabled = (ledgerPage === maxPage);

  tbody.innerHTML = pagedItems.map(item => {
    return `
      <tr class="fade-in">
        <td class="muted mono" style="font-size:var(--text-xs);">${esc(item.date)}</td>
        <td><strong>${esc(item.account)}</strong></td>
        <td class="mono" style="text-align:right; color:hsl(var(--color-success-500));">${item.debit > 0 ? '$' + item.debit.toFixed(2) : '-'}</td>
        <td class="mono" style="text-align:right; color:hsl(var(--color-danger-500));">${item.credit > 0 ? '$' + item.credit.toFixed(2) : '-'}</td>
        <td class="muted" style="font-size:var(--text-sm);">${esc(item.description || '')}</td>
      </tr>
    `;
  }).join('');
}

// ────────────────────────────────────────────────────────
// 3. OVERVIEW TAB
// ────────────────────────────────────────────────────────
function renderOverviewTab(panel) {
  // Margin Overview stats
  let revenue = 0, expenses = 0, outstanding = 0;
  
  // Calculate total billing from paid invoices
  localInvoices.forEach(inv => {
    const status = getInvoiceStatus(inv);
    const total = (inv.amount || 0) + (inv.tax || 0);
    if (status === 'Paid') {
      revenue += inv.amount;
    } else {
      outstanding += total;
    }
  });

  // Calculate expenses from double-entry debits/credits in specific accounts
  localLedger.forEach(item => {
    const acc = (item.account || '').toLowerCase();
    if (acc.includes('expense') || acc.includes('payroll') || acc.includes('purchase')) {
      expenses += (item.debit || 0) - (item.credit || 0);
    }
  });

  const netProfit = revenue - expenses;
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

  // Bar heights calculations
  const maxVal = Math.max(revenue, expenses, 1000);
  const revHeight = (revenue / maxVal) * 160;
  const expHeight = (expenses / maxVal) * 160;

  panel.innerHTML = `
    <!-- Custom Report Builder Panel -->
    <div class="card" style="margin-bottom:var(--space-8); padding:var(--padding-card);">
      <h3>Custom Financial Report Builder</h3>
      <p class="muted" style="font-size:var(--text-xs); margin-bottom:var(--space-4);">Select parameters to generate, print, or download CSV summary reports.</p>
      
      <form id="form-finance-report" style="display:flex; flex-wrap:wrap; gap:var(--space-3); align-items:flex-end;">
        <div class="form-group" style="flex:1; min-width:180px;">
          <label style="font-size:11px; font-weight:600;">Report Type</label>
          <select id="report-type" class="form-control" style="font-size:12px;">
            <option value="invoices">Issued Invoices Summary</option>
            <option value="ledger">General Ledger Transactions</option>
            <option value="revenue">Profit & Margin Statement</option>
          </select>
        </div>
        <div class="form-group" style="width:140px;">
          <label style="font-size:11px; font-weight:600;">From Date</label>
          <input type="date" id="report-from" class="form-control" style="font-size:12px; padding:6px;" />
        </div>
        <div class="form-group" style="width:140px;">
          <label style="font-size:11px; font-weight:600;">To Date</label>
          <input type="date" id="report-to" class="form-control" style="font-size:12px; padding:6px;" />
        </div>
        <div style="display:flex; gap:8px;">
          <button type="submit" id="btn-report-export-csv" class="btn btn-outline" style="font-size:12px; padding:10px 16px;">Export CSV</button>
          <button type="button" id="btn-report-print" class="btn btn-primary" style="font-size:12px; padding:10px 16px;">Print Statement</button>
        </div>
      </form>
    </div>

    <!-- Overview Stat Strip -->
    <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:var(--gap-md); margin-bottom:var(--space-8);">
      <div class="card" style="padding:var(--space-5); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Total Revenue (Paid Invoices)</span>
        <h2 style="margin-top:var(--space-2); color:hsl(var(--color-success-500));">${formatter.format(revenue)}</h2>
      </div>
      <div class="card" style="padding:var(--space-5); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Total Expenses Ledger</span>
        <h2 style="margin-top:var(--space-2); color:hsl(var(--color-danger-500));">${formatter.format(expenses)}</h2>
      </div>
      <div class="card" style="padding:var(--space-5); text-align:center; background:hsla(var(--color-primary-500), 0.04); border-color:hsla(var(--color-primary-500), 0.25);">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Net Net Margin Profit</span>
        <h2 style="margin-top:var(--space-2); color:hsl(var(--color-primary-400));">${formatter.format(netProfit)}</h2>
      </div>
      <div class="card" style="padding:var(--space-5); text-align:center;">
        <span class="muted" style="font-size:var(--text-xs); text-transform:uppercase;">Accounts Receivable outstanding</span>
        <h2 style="margin-top:var(--space-2); color:hsl(var(--color-info-500));">${formatter.format(outstanding)}</h2>
      </div>
    </div>

    <!-- SVG margin chart visualizer -->
    <div class="card" style="padding:var(--padding-card); text-align:center; min-height:280px; display:flex; flex-direction:column; justify-content:center; align-items:center; background:hsl(var(--color-bg-surface)); border:1px solid hsl(var(--color-border-default)); position:relative;">
      <h3 style="margin-bottom:var(--space-4);">Financial Analytics Trend chart</h3>
      <svg width="400" height="240" viewBox="0 0 400 240" style="overflow:visible; display:inline-block;">
        <!-- Grid Lines -->
        <line x1="50" y1="40" x2="350" y2="40" stroke="hsl(var(--color-border-subtle))" stroke-dasharray="4" />
        <line x1="50" y1="120" x2="350" y2="120" stroke="hsl(var(--color-border-subtle))" stroke-dasharray="4" />
        <line x1="50" y1="200" x2="350" y2="200" stroke="hsl(var(--color-border-default))" stroke-width="2" />
        
        <!-- Bar: Revenue -->
        <rect x="90" y="${200 - revHeight}" width="50" height="${revHeight}" fill="hsl(var(--color-success-500))" rx="4" style="transition:all 0.3s ease; cursor:pointer;" class="finance-bar" data-val="${formatter.format(revenue)}" data-label="Revenue" />
        
        <!-- Bar: Expenses -->
        <rect x="260" y="${200 - expHeight}" width="50" height="${expHeight}" fill="hsl(var(--color-danger-500))" rx="4" style="transition:all 0.3s ease; cursor:pointer;" class="finance-bar" data-val="${formatter.format(expenses)}" data-label="Expenses" />
        
        <!-- Labels -->
        <text x="115" y="220" fill="hsl(var(--text-secondary))" font-size="12" font-weight="600" text-anchor="middle">Revenue</text>
        <text x="285" y="220" fill="hsl(var(--text-secondary))" font-size="12" font-weight="600" text-anchor="middle">Expenses</text>
        
        <!-- Y-Axis Labels -->
        <text x="45" y="45" fill="hsl(var(--text-tertiary))" font-size="10" text-anchor="end">${formatter.format(maxVal)}</text>
        <text x="45" y="125" fill="hsl(var(--text-tertiary))" font-size="10" text-anchor="end">${formatter.format(maxVal / 2)}</text>
        <text x="45" y="205" fill="hsl(var(--text-tertiary))" font-size="10" text-anchor="end">$0.00</text>
      </svg>
      <!-- Hover Tooltip div -->
      <div id="finance-chart-tooltip" style="display:none; position:absolute; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-sm); padding:6px 10px; font-size:11px; font-weight:600; box-shadow:var(--shadow-md); pointer-events:none; z-index:100; color:hsl(var(--text-primary));"></div>
    </div>
  `;

  // Bind tooltip hover events
  panel.querySelectorAll('.finance-bar').forEach(bar => {
    bar.onmouseover = (e) => {
      const tooltip = document.getElementById('finance-chart-tooltip');
      if (!tooltip) return;
      tooltip.innerHTML = `<strong>${bar.dataset.label}:</strong> ${bar.dataset.val}`;
      tooltip.style.display = 'block';
    };
    bar.onmousemove = (e) => {
      const tooltip = document.getElementById('finance-chart-tooltip');
      if (!tooltip) return;
      // Get relative position within the container
      const containerRect = panel.querySelector('.card').getBoundingClientRect();
      tooltip.style.left = (e.clientX - containerRect.left + 15) + 'px';
      tooltip.style.top = (e.clientY - containerRect.top + 260) + 'px';
    };
    bar.onmouseout = () => {
      const tooltip = document.getElementById('finance-chart-tooltip');
      if (tooltip) tooltip.style.display = 'none';
    };
  });

  // Set default report dates
  const oneMonthAgo = new Date();
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
  document.getElementById('report-from').value = oneMonthAgo.toISOString().substring(0, 10);
  document.getElementById('report-to').value = new Date().toISOString().substring(0, 10);

  // Bind report builders
  document.getElementById('form-finance-report').onsubmit = (e) => {
    e.preventDefault();
    exportCustomReportCSV();
  };

  document.getElementById('btn-report-print').onclick = () => {
    printCustomReport();
  };
}

// ────────────────────────────────────────────────────────
// DRAWER CREATION FUNCTIONS
// ────────────────────────────────────────────────────────
function openAddLedgerDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = "Record Double-Entry Journal";
  body.innerHTML = `
    <form id="form-add-ledger" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Account Target Name</label>
        <input type="text" id="ledger-account" class="form-control" placeholder="Cash, Accounts Payable, Operating Expense" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Debit Value ($)</label>
          <input type="number" step="0.01" id="ledger-debit" class="form-control" value="0.00" />
        </div>
        <div class="form-group">
          <label>Credit Value ($)</label>
          <input type="number" step="0.01" id="ledger-credit" class="form-control" value="0.00" />
        </div>
      </div>
      <div class="form-group">
        <label>Entry Description & Audit Notes</label>
        <textarea id="ledger-desc" class="form-control" placeholder="Reason details for accounting log..." rows="3" required></textarea>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Commit Journal Entry</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-add-ledger').onsubmit = async (e) => {
    e.preventDefault();
    const debit = parseFloat(document.getElementById('ledger-debit').value) || 0;
    const credit = parseFloat(document.getElementById('ledger-credit').value) || 0;
    
    if (debit === 0 && credit === 0) {
      showToast("Either Debit or Credit must possess value parameters!", "danger");
      return;
    }
    
    const payload = {
      account: document.getElementById('ledger-account').value,
      debit,
      credit,
      description: document.getElementById('ledger-desc').value,
      refType: 'Manual entry',
      refId: 'N/A'
    };

    try {
      await apiCall('/api/finance/ledger', 'POST', payload);
      showToast("Journal entry posted to ledger successfully.", 'success');
      drawer.classList.remove('active');
      await fetchFinanceData();
      switchTab(activeTab);
    } catch (err) {
      console.error(err);
    }
  };
}

function openCreateInvoiceDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  const defaultTax = localSettings.taxRateDefault || 18.0;

  title.textContent = "Draft Client Billing Invoice";
  body.innerHTML = `
    <form id="form-create-invoice" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Client Customer Name</label>
        ${localCustomers.length > 0 ? `
          <select id="inv-cust-name" class="form-control" required>
            <option value="">-- Select Active Customer --</option>
            ${localCustomers.filter(c => c.status === 'Active').map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}
          </select>
        ` : `
          <input type="text" id="inv-cust-name" class="form-control" placeholder="Weyland Consortium" required />
          <p style="color:hsl(var(--color-warning-500)); font-size:11px; margin-top:4px;">No CRM customers registered. Type a client name or visit CRM to set up partnerships.</p>
        `}
      </div>
      <div class="form-group">
        <label>Description of Deliverables</label>
        <input type="text" id="inv-desc" class="form-control" placeholder="Enterprise Software Consultancy Fees" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Pre-tax Amount ($)</label>
          <input type="number" step="0.01" id="inv-amount" class="form-control" placeholder="1000.00" required />
        </div>
        <div class="form-group">
          <label>Due Date</label>
          <input type="date" id="inv-due" class="form-control" required />
        </div>
      </div>
      <div class="form-group">
        <label>Applicable Sales Tax Rate (%)</label>
        <input type="number" step="0.1" id="inv-tax-rate" class="form-control" value="${defaultTax}" required />
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Issue Sales Invoice</button>
    </form>
  `;

  document.getElementById('inv-due').value = new Date(Date.now() + 30*24*60*60*1000).toISOString().substring(0, 10);

  drawer.classList.add('active');

  document.getElementById('form-create-invoice').onsubmit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(document.getElementById('inv-amount').value);
    const taxRate = parseFloat(document.getElementById('inv-tax-rate').value);
    const tax = amount * (taxRate / 100);

    const payload = {
      customerName: document.getElementById('inv-cust-name').value,
      amount,
      tax,
      dueDate: document.getElementById('inv-due').value,
      items: [
        {
          description: document.getElementById('inv-desc').value,
          qty: 1,
          price: amount,
          tax_rate: taxRate
        }
      ]
    };

    try {
      await apiCall('/api/finance/invoices', 'POST', payload);
      showToast("Invoice created and ledger logs updated.", 'success');
      drawer.classList.remove('active');
      await fetchFinanceData();
      switchTab('invoices');
    } catch (err) {
      console.error(err);
    }
  };
}

function renderInvoicePreview(id) {
  const inv = localInvoices.find(i => String(i.id) === String(id));
  if (!inv) return;

  const card = document.getElementById('invoice-preview-drawer');
  card.style.display = 'block';
  
  const status = getInvoiceStatus(inv);
  const isPaid = status === 'Paid';
  const total = (inv.amount || 0) + (inv.tax || 0);

  card.innerHTML = `
    <div style="border: 2px solid hsl(var(--color-border-default)); padding:var(--space-8); background:#fff; color:#000; border-radius:var(--radius-lg); font-family:var(--font-mono); font-size:var(--text-xs);">
      <div style="display:flex; justify-content:space-between; border-bottom:2px solid #000; padding-bottom:var(--space-4); margin-bottom:var(--space-4);">
        <div>
          <h2 style="margin:0; font-size:var(--text-xl); color:#000;">AEGISPRIME CORP</h2>
          <span style="color:#555;">Enterprise Operations Division</span>
        </div>
        <div style="text-align:right;">
          <h2 style="margin:0; color:hsl(215, 85%, 55%); font-size:var(--text-xl);">BILLING STATEMENT</h2>
          <strong style="font-size:var(--text-sm); color:#000;">Invoice No: ${inv.invoiceNumber}</strong>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:var(--space-6); margin-bottom:var(--space-6);">
        <div>
          <strong style="color:#000;">Billed To:</strong><br/>
          <span style="color:#333; font-weight:700;">${esc(inv.customerName)}</span>
        </div>
        <div style="text-align:right; color:#333;">
          <strong>Date Issued:</strong> ${new Date().toISOString().substring(0, 10)}<br/>
          <strong>Due Date:</strong> ${esc(inv.dueDate)}<br/>
          <strong>Status:</strong> <span style="color:${isPaid ? '#10b981' : '#ea580c'}; font-weight:700;">${status.toUpperCase()}</span>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; margin-bottom:var(--space-6); color:#000;">
        <thead>
          <tr style="border-bottom:2px solid #000; font-size:var(--text-xs);">
            <th style="text-align:left; padding:8px 0;">Description of Items</th>
            <th style="text-align:center; padding:8px 0; width:80px;">Qty</th>
            <th style="text-align:right; padding:8px 0; width:120px;">Price</th>
            <th style="text-align:right; padding:8px 0; width:120px;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${(inv.items || []).map(it => `
            <tr style="border-bottom:1px solid #ddd; font-size:var(--text-xs);">
              <td style="padding:10px 0; color:#333;">${esc(it.description)}</td>
              <td style="text-align:center; padding:10px 0; color:#333;">${it.qty}</td>
              <td style="text-align:right; padding:10px 0; color:#333;">$${it.price.toFixed(2)}</td>
              <td style="text-align:right; padding:10px 0; color:#333; font-weight:700;">$${(it.qty * it.price).toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="display:flex; justify-content:flex-end; color:#000;">
        <table style="width:300px; line-height:2.0; font-size:var(--text-xs);">
          <tr>
            <td>Subtotal Amt:</td>
            <td style="text-align:right;">$${(inv.amount || 0).toFixed(2)}</td>
          </tr>
          <tr style="border-bottom:1px solid #000; padding-bottom:8px;">
            <td>Sales Tax Withholding:</td>
            <td style="text-align:right;">$${(inv.tax || 0).toFixed(2)}</td>
          </tr>
          <tr style="font-weight:700; font-size:var(--text-sm); border-top:1px solid #000;">
            <td>Total Invoice Amount:</td>
            <td style="text-align:right; color:hsl(215, 85%, 55%); font-size:var(--text-sm);">$${total.toFixed(2)}</td>
          </tr>
        </table>
      </div>

      <div style="border-top:1px solid #ccc; margin-top:40px; padding-top:20px; font-size:10px; text-align:center; color:#666;">
        Thank you for choosing AegisPrime Corp. We value your dedicated business partnerships!
      </div>
      
      <div style="display:flex; justify-content:center; gap:var(--space-3); margin-top:var(--space-6);">
        <button id="btn-print-preview" class="btn btn-outline" style="border-color:#000; color:#000; padding:8px 24px; font-size:var(--text-xs);">Print Document</button>
        <button id="btn-close-preview" class="btn btn-primary" style="padding:8px 24px; font-size:var(--text-xs);">Close Preview</button>
      </div>
    </div>
  `;

  document.getElementById('btn-close-preview').onclick = () => {
    card.style.display = 'none';
  };

  document.getElementById('btn-print-preview').onclick = () => {
    window.print();
  };
  
  card.scrollIntoView({ behavior: 'smooth' });
}

function csvQuote(val) {
  const s = String(val ?? '');
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportSelectedInvoicesCSV() {
  if (selectedIds.size === 0) return;
  const toExport = localInvoices.filter(item => selectedIds.has(String(item.id)));
  
  const headers = ["Invoice No", "Customer Client", "Gross Total", "Due Date", "Status"];
  const rows = toExport.map(item => {
    const grossVal = (item.amount || 0) + (item.tax || 0);
    return [
      csvQuote(item.invoiceNumber),
      csvQuote(item.customerName),
      csvQuote(grossVal),
      csvQuote(item.dueDate),
      csvQuote(getInvoiceStatus(item))
    ];
  });
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `billing_invoices_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

// Custom report helpers
function getFilteredReportData() {
  const type = document.getElementById('report-type').value;
  const fromDate = document.getElementById('report-from').value;
  const toDate = document.getElementById('report-to').value;
  
  if (type === 'invoices') {
    const list = localInvoices.filter(i => {
      const d = i.dueDate || '';
      return (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
    });
    return { type, list };
  } else if (type === 'ledger') {
    const list = localLedger.filter(l => {
      const d = l.date || '';
      return (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
    });
    return { type, list };
  } else {
    let rev = 0;
    localInvoices.forEach(i => {
      const d = i.dueDate || '';
      const inRange = (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
      if (inRange && getInvoiceStatus(i) === 'Paid') {
        rev += i.amount;
      }
    });
    let exp = 0;
    localLedger.forEach(l => {
      const d = l.date || '';
      const inRange = (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
      const acc = (l.account || '').toLowerCase();
      const isExpense = acc.includes('expense') || acc.includes('payroll') || acc.includes('purchase');
      if (inRange && isExpense) {
        exp += (l.debit || 0) - (l.credit || 0);
      }
    });
    return { type, data: { revenue: rev, expenses: exp, net: rev - exp } };
  }
}

function exportCustomReportCSV() {
  const { type, list, data } = getFilteredReportData();
  let headers = [];
  let rows = [];
  
  if (type === 'invoices') {
    headers = ["Invoice No", "Customer Client", "Pre-tax Amount", "Tax", "Gross Amount", "Due Date", "Status"];
    rows = list.map(i => {
      const grossVal = (i.amount || 0) + (i.tax || 0);
      return [
        csvQuote(i.invoiceNumber),
        csvQuote(i.customerName),
        csvQuote(i.amount),
        csvQuote(i.tax),
        csvQuote(grossVal),
        csvQuote(i.dueDate),
        csvQuote(getInvoiceStatus(i))
      ];
    });
  } else if (type === 'ledger') {
    headers = ["Posted Date", "Account", "Debit (+)", "Credit (-)", "Memo Details"];
    rows = list.map(l => [
      csvQuote(l.date),
      csvQuote(l.account),
      csvQuote(l.debit || 0),
      csvQuote(l.credit || 0),
      csvQuote(l.description || '')
    ]);
  } else {
    headers = ["Metric Statement", "Financial Amount ($)"];
    rows = [
      ["Revenue (Billed Paid)", data.revenue.toFixed(2)],
      ["Expenses Ledger (Debited)", data.expenses.toFixed(2)],
      ["Net Operating Margin", data.net.toFixed(2)]
    ];
  }
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `custom_report_${type}_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function printCustomReport() {
  const { type, list, data } = getFilteredReportData();
  const fromDate = document.getElementById('report-from').value || 'All Time';
  const toDate = document.getElementById('report-to').value || 'Present';
  const card = document.getElementById('invoice-preview-drawer');
  card.style.display = 'block';

  let innerHTML = '';
  
  if (type === 'invoices') {
    innerHTML = `
      <h3 style="text-align:center; border-bottom:2px solid #000; padding-bottom:8px; margin-bottom:16px;">Custom Invoices Summary Report</h3>
      <p style="text-align:center; margin-bottom:20px;">Range: <strong>${fromDate} to ${toDate}</strong></p>
      <table style="width:100%; border-collapse:collapse; font-size:11px;">
        <thead>
          <tr style="border-bottom:2px solid #000; font-weight:bold;">
            <th style="padding:8px 0; text-align:left;">Invoice No</th>
            <th style="padding:8px 0; text-align:left;">Client</th>
            <th style="padding:8px 0; text-align:right;">Pre-Tax</th>
            <th style="padding:8px 0; text-align:right;">Tax</th>
            <th style="padding:8px 0; text-align:right;">Gross</th>
            <th style="padding:8px 0; text-align:center;">Due Date</th>
            <th style="padding:8px 0; text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(i => `
            <tr style="border-bottom:1px solid #ddd;">
              <td style="padding:8px 0;">${esc(i.invoiceNumber)}</td>
              <td style="padding:8px 0;">${esc(i.customerName)}</td>
              <td style="padding:8px 0; text-align:right;">$${(i.amount || 0).toFixed(2)}</td>
              <td style="padding:8px 0; text-align:right;">$${(i.tax || 0).toFixed(2)}</td>
              <td style="padding:8px 0; text-align:right; font-weight:bold;">$${((i.amount || 0) + (i.tax || 0)).toFixed(2)}</td>
              <td style="padding:8px 0; text-align:center;">${esc(i.dueDate)}</td>
              <td style="padding:8px 0; text-align:center;">${esc(getInvoiceStatus(i))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (type === 'ledger') {
    innerHTML = `
      <h3 style="text-align:center; border-bottom:2px solid #000; padding-bottom:8px; margin-bottom:16px;">Custom Ledger Transactions Report</h3>
      <p style="text-align:center; margin-bottom:20px;">Range: <strong>${fromDate} to ${toDate}</strong></p>
      <table style="width:100%; border-collapse:collapse; font-size:11px;">
        <thead>
          <tr style="border-bottom:2px solid #000; font-weight:bold;">
            <th style="padding:8px 0; text-align:left;">Posted Date</th>
            <th style="padding:8px 0; text-align:left;">Account</th>
            <th style="padding:8px 0; text-align:right;">Debit</th>
            <th style="padding:8px 0; text-align:right;">Credit</th>
            <th style="padding:8px 0; text-align:left;">Memo</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(l => `
            <tr style="border-bottom:1px solid #ddd;">
              <td style="padding:8px 0;">${esc(l.date)}</td>
              <td style="padding:8px 0;">${esc(l.account)}</td>
              <td style="padding:8px 0; text-align:right; color:#10b981;">${l.debit > 0 ? '$' + l.debit.toFixed(2) : '-'}</td>
              <td style="padding:8px 0; text-align:right; color:#ef4444;">${l.credit > 0 ? '$' + l.credit.toFixed(2) : '-'}</td>
              <td style="padding:8px 0;">${esc(l.description)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else {
    innerHTML = `
      <h3 style="text-align:center; border-bottom:2px solid #000; padding-bottom:8px; margin-bottom:16px;">Profit & Margin Custom Statement</h3>
      <p style="text-align:center; margin-bottom:20px;">Range: <strong>${fromDate} to ${toDate}</strong></p>
      <div style="max-width:400px; margin:0 auto; line-height:2.4; font-size:12px;">
        <div style="display:flex; justify-content:space-between; border-bottom:1px solid #ddd;">
          <span>Revenue Statement (Paid Invoices)</span>
          <strong>$${data.revenue.toFixed(2)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:1px solid #ddd;">
          <span>Expenses Statement (Ledger)</span>
          <strong style="color:#ef4444;">$${data.expenses.toFixed(2)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; border-bottom:2px solid #000; font-size:14px; font-weight:bold; margin-top:10px;">
          <span>Net Profit Margin</span>
          <strong style="color:#10b981;">$${data.net.toFixed(2)}</strong>
        </div>
      </div>
    `;
  }

  card.innerHTML = `
    <div style="border: 2px solid hsl(var(--color-border-default)); padding:var(--space-8); background:#fff; color:#000; border-radius:var(--radius-lg); font-family:var(--font-mono); font-size:var(--text-xs);">
      ${innerHTML}
      <div style="display:flex; justify-content:center; gap:var(--space-3); margin-top:var(--space-6);">
        <button id="btn-print-preview" class="btn btn-outline" style="border-color:#000; color:#000; padding:8px 24px; font-size:var(--text-xs);">Print Document</button>
        <button id="btn-close-preview" class="btn btn-primary" style="padding:8px 24px; font-size:var(--text-xs);">Close Preview</button>
      </div>
    </div>
  `;

  document.getElementById('btn-close-preview').onclick = () => {
    card.style.display = 'none';
  };
  document.getElementById('btn-print-preview').onclick = () => {
    window.print();
  };
  card.scrollIntoView({ behavior: 'smooth' });
}

// Saved Filters Local Storage functions
function getSavedFilters() {
  const raw = localStorage.getItem('aegis_saved_filters_finance');
  return raw ? JSON.parse(raw) : {};
}

function saveCurrentFilter() {
  const name = prompt("Enter a label for this billing invoice filter combo:");
  if (!name) return;
  const searchVal = document.getElementById('inv-filter-search').value;
  const statusVal = document.getElementById('inv-filter-status').value;
  
  const saved = getSavedFilters();
  saved[name] = { searchVal, statusVal };
  localStorage.setItem('aegis_saved_filters_finance', JSON.stringify(saved));
  showToast(`Finance invoice filter combo '${name}' saved.`, 'success');
  renderSavedFiltersSelect();
}

function deleteSelectedFilter() {
  const selector = document.getElementById('finance-saved-filters');
  const name = selector.value;
  if (!name || name === 'default') return;
  
  if (confirm(`Remove filter '${name}'?`)) {
    const saved = getSavedFilters();
    delete saved[name];
    localStorage.setItem('aegis_saved_filters_finance', JSON.stringify(saved));
    showToast(`Filter '${name}' deleted.`, 'success');
    renderSavedFiltersSelect();
  }
}

function renderSavedFiltersSelect() {
  const selector = document.getElementById('finance-saved-filters');
  if (!selector) return;
  const saved = getSavedFilters();
  const options = Object.keys(saved).map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join('');
  selector.innerHTML = `
    <option value="default">-- Saved Filters --</option>
    ${options}
  `;
}

function applySavedFilter(name) {
  const saved = getSavedFilters();
  const f = saved[name];
  if (!f) return;
  
  document.getElementById('inv-filter-search').value = f.searchVal || '';
  document.getElementById('inv-filter-status').value = f.statusVal || 'all';
  currentPage = 1;
  applyInvoicesFilters();
  showToast(`Applied invoice filter: '${name}'`, 'info');
}
