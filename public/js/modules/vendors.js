// AegisERP Supply Chain Vendors Module v2
// Phase B: Responsive Layout, Kebab Menus, Bulk Actions, Inline Expanded Supplied SKUs
import { apiCall, showToast, store } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localVendors = [];
let localInventory = [];
let selectedIds = new Set();
let expandedIds = new Set();
let catalogSearchQueries = {};
let _searchHandler = null;

let currentPage = 1;
let pageSize = 10;

export async function render(container) {
  selectedIds.clear();
  expandedIds.clear();
  catalogSearchQueries = {};
  currentPage = 1;
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Supply Chain & Vendors Directory</h1>
        <p class="muted">Audit global supply pipelines, corporate affiliations, and warehouse source routes.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-add-vendor" class="btn btn-primary">
          + Register Vendor
        </button>
      </div>
    </div>

    <!-- Bulk Action Overlay Bar -->
    <div class="bulk-action-bar" id="bulk-bar" style="display:none; margin-bottom:var(--space-4);">
      <span class="bulk-count"><span id="bulk-count-num">0</span> selected</span>
      <div style="display:flex; gap:var(--space-2); margin-left:var(--space-4);">
        <button class="btn btn-sm btn-outline" id="btn-bulk-export">Export Selected</button>
        <button class="btn btn-sm btn-outline" id="btn-bulk-active">Mark Active</button>
        <button class="btn btn-sm btn-outline" id="btn-bulk-inactive" style="color:hsl(var(--color-warning-500)); border-color:hsla(var(--color-warning-500), 0.3);">Mark Inactive</button>
        <button class="btn btn-sm btn-danger" id="btn-bulk-delete">Delete Selected</button>
      </div>
      <button class="btn btn-sm btn-ghost" id="btn-bulk-deselect" style="margin-left:auto;">✕ Clear</button>
    </div>

    <!-- Command Bar Search & Filter -->
    <div class="command-bar" style="margin-bottom:var(--section-gap); display:flex; flex-wrap:wrap; gap:var(--space-3); align-items:center;">
      <div class="command-bar-search" style="flex-grow:1; min-width:240px;">
        <input type="text" id="vendor-filter-search" class="form-control" placeholder="Filter by vendor name, company, email..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--space-2); align-items:center; flex-wrap:wrap;">
        <select id="vendor-filter-status" class="form-control" style="min-width:160px;">
          <option value="all">All Statuses</option>
          <option value="Active">Active Partnerships</option>
          <option value="Inactive">Inactive Partnerships</option>
        </select>
        
        <div style="display:flex; gap:4px; align-items:center; border:1px solid hsl(var(--color-border-default)); padding:4px var(--space-2); border-radius:var(--radius-md); background:hsl(var(--color-bg-surface));">
          <select id="vendor-saved-filters" class="form-control" style="border:none; padding:4px; min-width:140px; background:transparent; font-size:12px; font-weight:600;">
            <!-- Rendered dynamically -->
          </select>
          <button id="btn-vendor-save-filter" class="btn btn-sm btn-ghost" style="padding:4px 8px; font-size:11px; font-weight:bold; color:hsl(var(--color-primary-400));" title="Save current filter combination">+ Save</button>
          <button id="btn-vendor-delete-filter" class="btn btn-sm btn-ghost" style="padding:4px; font-size:11px; color:hsl(var(--color-danger-500));" title="Delete selected filter">✕</button>
        </div>
      </div>
    </div>

    <!-- Vendors Table Grid -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>Vendor Directory</h3>
        <span class="badge badge-info" id="vendor-count-badge">0 vendors</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:40px; text-align:center;">
                <input type="checkbox" id="th-select-all" style="cursor:pointer;" />
              </th>
              <th>Vendor ID</th>
              <th>Vendor Name</th>
              <th>Affiliated Company</th>
              <th>Email Address</th>
              <th>Contact Phone</th>
              <th>Status</th>
              <th style="width:60px; text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody id="vendors-table-body">
            <tr>
              <td colspan="8" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">
                <div class="skeleton-shimmer" style="height:20px; width:60%; margin:8px auto;"></div>
                <div class="skeleton-shimmer" style="height:20px; width:40%; margin:8px auto;"></div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      
      <!-- Pagination Controls -->
      <div id="vendor-pagination-controls" style="display:flex; justify-content:space-between; align-items:center; padding:12px var(--padding-card); border-top:1px solid hsl(var(--color-border-default)); flex-wrap:wrap; gap:12px;">
        <div style="font-size:12px; color:hsl(var(--text-secondary));">
          Showing <span id="vendor-page-start">0</span>–<span id="vendor-page-end">0</span> of <span id="vendor-page-total">0</span> entries
        </div>
        <div style="display:flex; gap:12px; align-items:center;">
          <select id="vendor-page-size" class="form-control" style="padding:4px; font-size:12px; width:75px;">
            <option value="10" selected>10 / pg</option>
            <option value="20">20 / pg</option>
            <option value="50">50 / pg</option>
          </select>
          <div style="display:flex; gap:4px;">
            <button id="btn-vendor-prev" class="btn btn-sm btn-outline" style="padding:4px 10px;">◀ Prev</button>
            <button id="btn-vendor-next" class="btn btn-sm btn-outline" style="padding:4px 10px;">Next ▶</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export async function init() {
  if (_searchHandler) {
    window.removeEventListener('aegis-search', _searchHandler);
  }

  await fetchAndDisplayVendors();

  // Search input filter binding
  document.getElementById('vendor-filter-search').addEventListener('input', () => {
    currentPage = 1;
    applyFilters();
  });
  document.getElementById('vendor-filter-status').addEventListener('change', () => {
    currentPage = 1;
    applyFilters();
  });

  // Global search binder
  _searchHandler = (e) => {
    const searchEl = document.getElementById('vendor-filter-search');
    if (searchEl) {
      searchEl.value = e.detail;
      currentPage = 1;
      applyFilters();
    }
  };
  window.addEventListener('aegis-search', _searchHandler);

  // Register vendor button
  document.getElementById('btn-add-vendor').onclick = () => {
    openAddVendorDrawer();
  };

  // Header checkbox check/uncheck all
  document.getElementById('th-select-all').onchange = (e) => {
    const visibleCheckboxes = document.querySelectorAll('.td-row-select');
    visibleCheckboxes.forEach(cb => {
      cb.checked = e.target.checked;
      const id = cb.dataset.id;
      if (e.target.checked) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
    });
    updateBulkActionBar();
  };

  // Bulk action triggers
  document.getElementById('btn-bulk-deselect').onclick = () => {
    selectedIds.clear();
    const selectAllCb = document.getElementById('th-select-all');
    if (selectAllCb) selectAllCb.checked = false;
    document.querySelectorAll('.td-row-select').forEach(cb => cb.checked = false);
    updateBulkActionBar();
  };

  document.getElementById('btn-bulk-export').onclick = () => {
    exportSelectedVendorsCSV();
  };

  document.getElementById('btn-bulk-active').onclick = () => {
    bulkUpdateStatus('Active');
  };

  document.getElementById('btn-bulk-inactive').onclick = () => {
    bulkUpdateStatus('Inactive');
  };

  document.getElementById('btn-bulk-delete').onclick = () => {
    deleteSelectedVendors();
  };

  // Saved Filters
  renderSavedFiltersSelect();
  document.getElementById('btn-vendor-save-filter').onclick = saveCurrentFilter;
  document.getElementById('btn-vendor-delete-filter').onclick = deleteSelectedFilter;
  document.getElementById('vendor-saved-filters').onchange = (e) => {
    const name = e.target.value;
    if (!name || name === 'default') return;
    applySavedFilter(name);
  };

  // Pagination controls
  document.getElementById('vendor-page-size').onchange = (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    applyFilters();
  };

  document.getElementById('btn-vendor-prev').onclick = () => {
    if (currentPage > 1) {
      currentPage--;
      applyFilters();
    }
  };

  document.getElementById('btn-vendor-next').onclick = () => {
    const maxPage = Math.ceil(localVendors.length / pageSize);
    if (currentPage < maxPage) {
      currentPage++;
      applyFilters();
    }
  };

  // Close kebab menus on outside click
  window.addEventListener('click', (e) => {
    if (!e.target.classList.contains('kebab-btn')) {
      document.querySelectorAll('.kebab-menu').forEach(m => m.style.display = 'none');
    }
  });
}

async function fetchAndDisplayVendors() {
  try {
    const [vnds, inv] = await Promise.all([
      apiCall('/api/crm/vendors'),
      apiCall('/api/inventory').catch(() => [])
    ]);
    localVendors = vnds;
    localInventory = inv;
    applyFilters();
  } catch (err) {
    console.error("Failed to load vendor registry:", err);
  }
}

function updateBulkActionBar() {
  const bar = document.getElementById('bulk-bar');
  const countNum = document.getElementById('bulk-count-num');
  
  if (selectedIds.size > 0) {
    bar.style.display = 'flex';
    countNum.textContent = selectedIds.size;
  } else {
    bar.style.display = 'none';
    const selectAllCb = document.getElementById('th-select-all');
    if (selectAllCb) selectAllCb.checked = false;
  }
}

function applyFilters() {
  const query = document.getElementById('vendor-filter-search').value.toLowerCase();
  const statusFilter = document.getElementById('vendor-filter-status').value;
  const tbody = document.getElementById('vendors-table-body');
  
  const filtered = localVendors.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(query) || 
                          (item.company && item.company.toLowerCase().includes(query)) ||
                          (item.email && item.email.toLowerCase().includes(query)) || 
                          (item.phone && item.phone.toLowerCase().includes(query));
    
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
                         
    return matchesSearch && matchesStatus;
  });

  const countBadge = document.getElementById('vendor-count-badge');
  if (countBadge) {
    countBadge.textContent = `${filtered.length} partners`;
  }

  // Filtered list pagination segmenting
  const totalItems = filtered.length;
  const maxPage = Math.ceil(totalItems / pageSize) || 1;
  if (currentPage > maxPage) currentPage = maxPage;

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pagedItems = filtered.slice(startIdx, endIdx);

  // Update Page Labels
  document.getElementById('vendor-page-start').textContent = totalItems > 0 ? startIdx + 1 : 0;
  document.getElementById('vendor-page-end').textContent = endIdx;
  document.getElementById('vendor-page-total').textContent = totalItems;

  document.getElementById('btn-vendor-prev').disabled = (currentPage === 1);
  document.getElementById('btn-vendor-next').disabled = (currentPage === maxPage);

  // Sync selection to avoid invisible deletions/updates
  const filteredIds = new Set(filtered.map(i => String(i.id)));
  selectedIds.forEach(id => {
    if (!filteredIds.has(String(id))) {
      selectedIds.delete(id);
    }
  });
  updateBulkActionBar();

  if (pagedItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">No vendors found matching criteria.</td>
      </tr>
    `;
    return;
  }

  const isAdmin = store.state.role === 'Super-Admin' || store.state.role === 'Admin';
  let rowsHtml = [];

  pagedItems.forEach(item => {
    const isActive = item.status === 'Active';
    const isChecked = selectedIds.has(String(item.id));
    const isExpanded = expandedIds.has(String(item.id));
    
    const vProducts = localInventory.filter(p => String(p.vendor_id) === String(item.id));

    rowsHtml.push(`
      <tr class="fade-in">
        <td style="text-align:center;">
          <input type="checkbox" class="td-row-select" data-id="${item.id}" ${isChecked ? 'checked' : ''} style="cursor:pointer;" />
        </td>
        <td class="mono"><code style="color:hsl(var(--color-primary-400));">${esc(String(item.id))}</code></td>
        <td><strong>${esc(item.name)}</strong></td>
        <td>${esc(item.company || 'N/A')}</td>
        <td class="muted">${esc(item.email || 'N/A')}</td>
        <td class="muted">${esc(item.phone || 'N/A')}</td>
        <td>
          <span class="badge ${isActive ? 'badge-success' : 'badge-danger'}">
            ${esc(item.status)}
          </span>
        </td>
        <td style="text-align:right; position:relative;">
          <button class="btn btn-sm btn-ghost kebab-btn" data-id="${item.id}">···</button>
          <div class="kebab-menu" id="kebab-${item.id}" style="display:none; position:absolute; right:0; top:32px; z-index:1000; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-1) 0; min-width:160px; box-shadow:var(--shadow-lg);">
            <button class="kebab-item btn-view-skus-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">${isExpanded ? 'Hide Supplied SKUs' : 'View Supplied SKUs'}</button>
            <button class="kebab-item btn-edit-vendor-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Edit Details</button>
            <button class="kebab-item btn-toggle-status-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">${isActive ? 'Suspend Partnership' : 'Activate Partnership'}</button>
            ${isAdmin ? `
              <hr style="border:none; border-top:1px solid hsl(var(--color-border-subtle)); margin:4px 0;" />
              <button class="kebab-item btn-delete-vendor-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-danger-500)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Delete Vendor</button>
            ` : ''}
          </div>
        </td>
      </tr>
    `);

    if (isExpanded) {
      const catalogQuery = (catalogSearchQueries[String(item.id)] || '').toLowerCase().trim();
      const filteredVProducts = vProducts.filter(p => 
        p.sku.toLowerCase().includes(catalogQuery) || 
        p.name.toLowerCase().includes(catalogQuery)
      );

      const prodItems = filteredVProducts.map(p => `
        <li style="display:flex; justify-content:space-between; padding:var(--space-2) var(--space-4); border-bottom:1px solid hsl(var(--color-border-subtle));">
          <span><code class="mono" style="margin-right:var(--space-2);">${esc(p.sku)}</code> — <strong>${esc(p.name)}</strong></span>
          <span class="muted">${p.quantity} units @ $${(p.price || 0).toFixed(2)}</span>
        </li>
      `).join('');

      rowsHtml.push(`
        <tr class="row-expanded-content" style="background:hsla(var(--color-border-subtle), 0.15);">
          <td></td>
          <td colspan="7" style="padding:var(--space-4);">
            <div style="border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); background:hsl(var(--color-bg-elevated)); overflow:hidden;">
              <div style="padding:var(--space-3) var(--space-4); background:hsla(var(--color-primary-500), 0.08); border-bottom:1px solid hsl(var(--color-border-default)); font-weight:600; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <span>Supplied Stock Catalog</span>
                <div style="display:flex; gap:12px; align-items:center;">
                  <input type="text" class="catalog-search-input form-control" data-vendor-id="${item.id}" placeholder="Search SKUs..." value="${esc(catalogSearchQueries[String(item.id)] || '')}" style="padding:4px 8px; font-size:12px; max-width:180px; height:28px;" />
                  <span class="badge badge-info">${filteredVProducts.length} matching of ${vProducts.length} unique SKU(s)</span>
                </div>
              </div>
              ${filteredVProducts.length === 0 ? `
                <div style="padding:var(--space-4); color:hsl(var(--color-text-secondary)); font-size:var(--text-sm); text-align:center;">No active products registered under this supplier partner.</div>
              ` : `
                <ul style="list-style:none; padding:0; margin:0; font-size:var(--text-sm);">
                  ${prodItems}
                </ul>
              `}
            </div>
          </td>
        </tr>
      `);
    }
  });

  tbody.innerHTML = rowsHtml.join('');

  // Catalog search input handler
  tbody.querySelectorAll('.catalog-search-input').forEach(input => {
    input.oninput = (e) => {
      const vId = String(input.dataset.vendorId);
      catalogSearchQueries[vId] = e.target.value;
      applyFilters();
      const refreshedInput = tbody.querySelector(`.catalog-search-input[data-vendor-id="${vId}"]`);
      if (refreshedInput) {
        refreshedInput.focus();
        refreshedInput.setSelectionRange(refreshedInput.value.length, refreshedInput.value.length);
      }
    };
    input.onclick = (e) => e.stopPropagation();
  });

  // Row selection handler
  tbody.querySelectorAll('.td-row-select').forEach(cb => {
    cb.onchange = (e) => {
      const id = e.target.dataset.id;
      if (e.target.checked) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
      updateBulkActionBar();
    };
  });

  // Kebab trigger bindings
  tbody.querySelectorAll('.kebab-btn').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const menu = document.getElementById(`kebab-${id}`);
      
      // Close other kebab menus
      document.querySelectorAll('.kebab-menu').forEach(m => {
        if (m.id !== `kebab-${id}`) m.style.display = 'none';
      });

      menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
    };
  });

  // Kebab item click handlers
  tbody.querySelectorAll('.btn-view-skus-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = String(btn.dataset.id);
      if (expandedIds.has(id)) {
        expandedIds.delete(id);
      } else {
        expandedIds.add(id);
      }
      applyFilters();
    };
  });

  tbody.querySelectorAll('.btn-edit-vendor-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openEditVendorDrawer(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-toggle-status-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      toggleVendorStatus(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-delete-vendor-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      deleteVendor(btn.dataset.id);
    };
  });
}

function openAddVendorDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');
  
  title.textContent = "Register Supply Chain Partner";
  body.innerHTML = `
    <form id="form-add-vendor" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Full Vendor Contact Name</label>
        <input type="text" id="add-vnd-name" class="form-control" placeholder="e.g. Tyrell Corporation Rep" required />
      </div>
      <div class="form-group">
        <label>Affiliated Company</label>
        <input type="text" id="add-vnd-company" class="form-control" placeholder="e.g. Tyrell Corporation" required />
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" id="add-vnd-email" class="form-control" placeholder="supplier@tyrell.com" required />
      </div>
      <div class="form-group">
        <label>Phone Number</label>
        <input type="text" id="add-vnd-phone" class="form-control" placeholder="e.g. +1-555-2019" required />
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Register Vendor Partner</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-add-vendor').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('add-vnd-name').value,
      company: document.getElementById('add-vnd-company').value,
      email: document.getElementById('add-vnd-email').value,
      phone: document.getElementById('add-vnd-phone').value
    };

    try {
      await apiCall('/api/crm/vendors', 'POST', payload);
      showToast(`Supply Vendor Partner '${payload.name}' registered successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayVendors();
    } catch (err) {
      console.error(err);
    }
  };
}

function openEditVendorDrawer(id) {
  const item = localVendors.find(i => String(i.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `Modify Vendor Partner: ${item.name}`;
  body.innerHTML = `
    <form id="form-edit-vendor" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Full Vendor Contact Name</label>
        <input type="text" id="edit-vnd-name" class="form-control" value="${esc(item.name)}" required />
      </div>
      <div class="form-group">
        <label>Affiliated Company</label>
        <input type="text" id="edit-vnd-company" class="form-control" value="${esc(item.company || '')}" required />
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" id="edit-vnd-email" class="form-control" value="${esc(item.email || '')}" required />
      </div>
      <div class="form-group">
        <label>Phone Number</label>
        <input type="text" id="edit-vnd-phone" class="form-control" value="${esc(item.phone || '')}" required />
      </div>
      <div class="form-group">
        <label>Partnership Status</label>
        <select id="edit-vnd-status" class="form-control">
          <option value="Active" ${item.status === 'Active' ? 'selected' : ''}>Active</option>
          <option value="Inactive" ${item.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Update Vendor Partner</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-edit-vendor').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('edit-vnd-name').value,
      company: document.getElementById('edit-vnd-company').value,
      email: document.getElementById('edit-vnd-email').value,
      phone: document.getElementById('edit-vnd-phone').value,
      status: document.getElementById('edit-vnd-status').value
    };

    try {
      await apiCall(`/api/crm/vendors/${id}`, 'PUT', payload);
      showToast(`Vendor Partner profile '${payload.name}' updated successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayVendors();
    } catch (err) {
      console.error(err);
    }
  };
}

async function toggleVendorStatus(id) {
  const item = localVendors.find(i => String(i.id) === String(id));
  if (!item) return;

  const targetStatus = item.status === 'Active' ? 'Inactive' : 'Active';
  try {
    await apiCall(`/api/crm/vendors/${id}`, 'PUT', {
      name: item.name,
      company: item.company,
      email: item.email,
      phone: item.phone,
      status: targetStatus
    });
    showToast(`Partnership status for '${item.company}' set to ${targetStatus}.`, 'success');
    await fetchAndDisplayVendors();
  } catch (err) {
    console.error(err);
  }
}

async function bulkUpdateStatus(statusValue) {
  if (selectedIds.size === 0) return;
  try {
    let successCount = 0;
    for (const id of selectedIds) {
      const item = localVendors.find(i => String(i.id) === String(id));
      if (item) {
        await apiCall(`/api/crm/vendors/${id}`, 'PUT', {
          name: item.name,
          company: item.company,
          email: item.email,
          phone: item.phone,
          status: statusValue
        });
        successCount++;
      }
    }
    showToast(`Bulk updated ${successCount} vendors to '${statusValue}'.`, 'success');
    selectedIds.clear();
    await fetchAndDisplayVendors();
  } catch (err) {
    console.error(err);
    await fetchAndDisplayVendors();
  }
}

async function deleteVendor(id) {
  const item = localVendors.find(i => String(i.id) === String(id));
  if (!item) return;
  if (!confirm(`Are you sure you want to delete vendor partner '${item.company}'? This will break referential SKU bindings if active.`)) return;
  try {
    await apiCall(`/api/crm/vendors/${id}`, 'DELETE');
    showToast("Vendor record deleted from database.", "success");
    await fetchAndDisplayVendors();
  } catch (err) {
    console.error(err);
  }
}

async function deleteSelectedVendors() {
  if (selectedIds.size === 0) return;
  if (!confirm(`Are you sure you want to bulk-delete the ${selectedIds.size} selected vendor partner profiles?`)) return;
  
  try {
    let successCount = 0;
    for (const id of selectedIds) {
      await apiCall(`/api/crm/vendors/${id}`, 'DELETE');
      successCount++;
    }
    showToast(`Successfully deleted ${successCount} vendor profiles.`, 'success');
    selectedIds.clear();
    await fetchAndDisplayVendors();
  } catch (err) {
    console.error(err);
    await fetchAndDisplayVendors();
  }
}

function csvQuote(val) {
  const s = String(val ?? '');
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportSelectedVendorsCSV() {
  if (selectedIds.size === 0) return;
  const toExport = localVendors.filter(item => selectedIds.has(String(item.id)));
  
  const headers = ["Vendor ID", "Contact Name", "Company", "Email", "Phone", "Status"];
  const rows = toExport.map(item => [
    csvQuote(item.id),
    csvQuote(item.name),
    csvQuote(item.company || ''),
    csvQuote(item.email || ''),
    csvQuote(item.phone || ''),
    csvQuote(item.status)
  ]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `supply_vendors_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

// Saved Filters Local Storage functions
function getSavedFilters() {
  const raw = localStorage.getItem('aegis_saved_filters_vendors');
  return raw ? JSON.parse(raw) : {};
}

function saveCurrentFilter() {
  const name = prompt("Enter a label for this supply vendor filter combo:");
  if (!name) return;
  const searchVal = document.getElementById('vendor-filter-search').value;
  const statusVal = document.getElementById('vendor-filter-status').value;
  
  const saved = getSavedFilters();
  saved[name] = { searchVal, statusVal };
  localStorage.setItem('aegis_saved_filters_vendors', JSON.stringify(saved));
  showToast(`Vendor filter combo '${name}' saved.`, 'success');
  renderSavedFiltersSelect();
}

function deleteSelectedFilter() {
  const selector = document.getElementById('vendor-saved-filters');
  const name = selector.value;
  if (!name || name === 'default') return;
  
  if (confirm(`Remove filter '${name}'?`)) {
    const saved = getSavedFilters();
    delete saved[name];
    localStorage.setItem('aegis_saved_filters_vendors', JSON.stringify(saved));
    showToast(`Filter '${name}' deleted.`, 'success');
    renderSavedFiltersSelect();
  }
}

function renderSavedFiltersSelect() {
  const selector = document.getElementById('vendor-saved-filters');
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
  
  document.getElementById('vendor-filter-search').value = f.searchVal || '';
  document.getElementById('vendor-filter-status').value = f.statusVal || 'all';
  currentPage = 1;
  applyFilters();
  showToast(`Applied vendor filter: '${name}'`, 'info');
}
