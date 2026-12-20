// AegisERP Inventory Module v3
// Upgrades: Bulk price adjustment calculations, client pagination controls, Saved Filters combinations.
import { apiCall, showToast } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localInventory = [];
let localVendors = [];
let selectedIds = new Set();
let _searchHandler = null;

let currentPage = 1;
let pageSize = 20;

export async function render(container) {
  selectedIds.clear();
  currentPage = 1;
  
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Inventory</h1>
        <p class="muted">Find products, update quantities and check stock against alert levels.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-export-csv" class="btn btn-outline">
          Export CSV
        </button>
        <button id="btn-add-stock" class="btn btn-primary">
          + Add Stock SKU
        </button>
      </div>
    </div>

    <!-- Bulk Action Overlay Bar -->
    <div class="bulk-action-bar" id="bulk-bar" style="display:none; margin-bottom:var(--space-4);">
      <span class="bulk-count"><span id="bulk-count-num">0</span> selected</span>
      <div style="display:flex; gap:var(--space-2); margin-left:var(--space-4);">
        <button class="btn btn-sm btn-outline" id="btn-bulk-export">Export Selected</button>
        <button class="btn btn-sm btn-outline" id="btn-bulk-price" style="border-color:hsl(var(--color-primary-400)); color:hsl(var(--color-primary-400));">Adjust Prices (%)...</button>
        <button class="btn btn-sm btn-danger" id="btn-bulk-delete">Delete Selected</button>
      </div>
      <button class="btn btn-sm btn-ghost" id="btn-bulk-deselect" style="margin-left:auto;">✕ Deselect all</button>
    </div>

    <!-- Command Bar Search & Filter zone -->
    <div class="command-bar" style="margin-bottom:var(--section-gap); display:flex; flex-wrap:wrap; gap:var(--space-3); align-items:center;">
      <div class="command-bar-search" style="flex-grow:1; min-width:240px;">
        <input type="text" id="inventory-filter-search" class="form-control" placeholder="Filter by product name, SKU, or category..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--space-2); align-items:center; flex-wrap:wrap;">
        <select id="inventory-filter-alert" class="form-control" style="min-width:160px;">
          <option value="all">All Items</option>
          <option value="low">Low Stock Alerts</option>
          <option value="good">Adequate Stocks</option>
        </select>
        
        <div style="display:flex; gap:4px; align-items:center; border:1px solid hsl(var(--color-border-default)); padding:4px var(--space-2); border-radius:var(--radius-md); background:hsl(var(--color-bg-surface));">
          <select id="inventory-saved-filters" class="form-control" style="border:none; padding:4px; min-width:140px; background:transparent; font-size:12px; font-weight:600;">
            <!-- Rendered dynamically -->
          </select>
          <button id="btn-inventory-save-filter" class="btn btn-sm btn-ghost" style="padding:4px 8px; font-size:11px; font-weight:bold; color:hsl(var(--color-primary-400));" title="Save current filter combination">+ Save</button>
          <button id="btn-inventory-delete-filter" class="btn btn-sm btn-ghost" style="padding:4px; font-size:11px; color:hsl(var(--color-danger-500));" title="Delete selected filter">✕</button>
        </div>
      </div>
    </div>

    <!-- Product Stock Table Grid -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>Stock Register</h3>
        <span class="badge badge-info" id="inventory-count-badge">0 items</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:40px; text-align:center;">
                <input type="checkbox" id="th-select-all" style="cursor:pointer;" />
              </th>
              <th>SKU</th>
              <th>Product Name</th>
              <th>Category</th>
              <th>Unit Cost</th>
              <th>Available Qty</th>
              <th>Alert Limit</th>
              <th>Status</th>
              <th style="width:60px; text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody id="inventory-table-body">
            <tr>
              <td colspan="9" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">
                <div class="skeleton-shimmer" style="height:20px; width:60%; margin:8px auto;"></div>
                <div class="skeleton-shimmer" style="height:20px; width:40%; margin:8px auto;"></div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      
      <!-- Pagination Controls -->
      <div id="inventory-pagination-controls" style="display:flex; justify-content:space-between; align-items:center; padding:12px var(--padding-card); border-top:1px solid hsl(var(--color-border-default)); flex-wrap:wrap; gap:12px;">
        <div style="font-size:12px; color:hsl(var(--text-secondary));">
          Showing <span id="inventory-page-start">0</span>–<span id="inventory-page-end">0</span> of <span id="inventory-page-total">0</span> entries
        </div>
        <div style="display:flex; gap:12px; align-items:center;">
          <select id="inventory-page-size" class="form-control" style="padding:4px; font-size:12px; width:75px;">
            <option value="10">10 / pg</option>
            <option value="20" selected>20 / pg</option>
            <option value="50">50 / pg</option>
            <option value="100">100 / pg</option>
          </select>
          <div style="display:flex; gap:4px;">
            <button id="btn-inventory-prev" class="btn btn-sm btn-outline" style="padding:4px 10px;">◀ Prev</button>
            <button id="btn-inventory-next" class="btn btn-sm btn-outline" style="padding:4px 10px;">Next ▶</button>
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

  await fetchAndDisplayInventory();

  // Search input filter binding
  document.getElementById('inventory-filter-search').addEventListener('input', () => {
    currentPage = 1;
    applyFilters();
  });
  document.getElementById('inventory-filter-alert').addEventListener('change', () => {
    currentPage = 1;
    applyFilters();
  });

  // Global search binder
  _searchHandler = (e) => {
    const searchEl = document.getElementById('inventory-filter-search');
    if (searchEl) {
      searchEl.value = e.detail;
      currentPage = 1;
      applyFilters();
    }
  };
  window.addEventListener('aegis-search', _searchHandler);

  // Primary Add Product button
  document.getElementById('btn-add-stock').onclick = () => {
    openAddStockDrawer();
  };

  // CSV Export action
  document.getElementById('btn-export-csv').onclick = () => {
    exportInventoryCSV();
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
    exportSelectedInventoryCSV();
  };

  document.getElementById('btn-bulk-delete').onclick = () => {
    deleteSelectedItems();
  };

  document.getElementById('btn-bulk-price').onclick = () => {
    adjustSelectedPrices();
  };

  // Saved Filters
  renderSavedFiltersSelect();
  document.getElementById('btn-inventory-save-filter').onclick = saveCurrentFilter;
  document.getElementById('btn-inventory-delete-filter').onclick = deleteSelectedFilter;
  document.getElementById('inventory-saved-filters').onchange = (e) => {
    const name = e.target.value;
    if (!name || name === 'default') return;
    applySavedFilter(name);
  };

  // Pagination bounds
  document.getElementById('inventory-page-size').onchange = (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    applyFilters();
  };

  document.getElementById('btn-inventory-prev').onclick = () => {
    if (currentPage > 1) {
      currentPage--;
      applyFilters();
    }
  };

  document.getElementById('btn-inventory-next').onclick = () => {
    const maxPage = Math.ceil(localInventory.length / pageSize);
    if (currentPage < maxPage) {
      currentPage++;
      applyFilters();
    }
  };

  // Outside click closes any active kebab menu
  window.addEventListener('click', (e) => {
    if (!e.target.classList.contains('kebab-btn')) {
      document.querySelectorAll('.kebab-menu').forEach(m => m.style.display = 'none');
    }
  });
}

async function fetchAndDisplayInventory() {
  try {
    const [inv, vnds] = await Promise.all([
      apiCall('/api/inventory'),
      apiCall('/api/crm/vendors').catch(() => [])
    ]);
    localInventory = inv;
    localVendors = vnds;
    applyFilters();
  } catch (err) {
    console.error("Failed to load inventory data:", err);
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
  const query = document.getElementById('inventory-filter-search').value.toLowerCase();
  const alertFilter = document.getElementById('inventory-filter-alert').value;
  const tbody = document.getElementById('inventory-table-body');
  
  const filtered = localInventory.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(query) || 
                          item.sku.toLowerCase().includes(query) || 
                          (item.category && item.category.toLowerCase().includes(query));
    
    const isLow = item.quantity <= item.min_alert_threshold;
    const matchesAlert = alertFilter === 'all' || 
                         (alertFilter === 'low' && isLow) || 
                         (alertFilter === 'good' && !isLow);
                         
    return matchesSearch && matchesAlert;
  });

  const countBadge = document.getElementById('inventory-count-badge');
  if (countBadge) {
    countBadge.textContent = `${filtered.length} items`;
  }

  // Filtered list pagination segmenting
  const totalItems = filtered.length;
  const maxPage = Math.ceil(totalItems / pageSize) || 1;
  if (currentPage > maxPage) currentPage = maxPage;

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pagedItems = filtered.slice(startIdx, endIdx);

  // Update Page Labels
  document.getElementById('inventory-page-start').textContent = totalItems > 0 ? startIdx + 1 : 0;
  document.getElementById('inventory-page-end').textContent = endIdx;
  document.getElementById('inventory-page-total').textContent = totalItems;

  document.getElementById('btn-inventory-prev').disabled = (currentPage === 1);
  document.getElementById('btn-inventory-next').disabled = (currentPage === maxPage);

  // Deselect IDs not visible anymore to prevent invisible deletions/exports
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
        <td colspan="9" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">No products match current criteria.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = pagedItems.map(item => {
    const isLow = item.quantity <= item.min_alert_threshold;
    const isChecked = selectedIds.has(String(item.id));
    return `
      <tr class="fade-in">
        <td style="text-align:center;">
          <input type="checkbox" class="td-row-select" data-id="${item.id}" ${isChecked ? 'checked' : ''} style="cursor:pointer;" />
        </td>
        <td class="mono"><strong>${esc(item.sku)}</strong></td>
        <td>${esc(item.name)}</td>
        <td class="muted">${esc(item.category || 'Uncategorized')}</td>
        <td>$${(item.price || 0).toFixed(2)}</td>
        <td><strong>${item.quantity} units</strong></td>
        <td class="muted">${item.min_alert_threshold}</td>
        <td>
          <span class="badge ${isLow ? 'badge-danger' : 'badge-success'}">
            ${isLow ? 'Low Stock' : 'Good Stock'}
          </span>
        </td>
        <td style="text-align:right; position:relative;">
          <button class="btn btn-sm btn-ghost kebab-btn" data-id="${item.id}">···</button>
          <div class="kebab-menu" id="kebab-${item.id}" style="display:none; position:absolute; right:0; top:32px; z-index:1000; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-1) 0; min-width:140px; box-shadow:var(--shadow-lg);">
            <button class="kebab-item btn-adjust-qty-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Adjust Qty</button>
            <button class="kebab-item btn-edit-sku-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Edit Details</button>
            <hr style="border:none; border-top:1px solid hsl(var(--color-border-subtle)); margin:4px 0;" />
            <button class="kebab-item btn-delete-item-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-danger-500)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Delete SKU</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const labels=['Select','SKU','Product','Category','Unit cost','Available','Alert level','Status','Actions']
  for(const row of tbody.rows) {
    Array.from(row.cells).forEach((cell,index)=>cell.dataset.label=labels[index])
    const name=row.cells[1].textContent
    row.querySelector('.td-row-select').setAttribute('aria-label','Select '+name)
    row.querySelector('.kebab-btn').setAttribute('aria-label','Actions for '+name)
  }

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
      
      // Close all others
      document.querySelectorAll('.kebab-menu').forEach(m => {
        if (m.id !== `kebab-${id}`) m.style.display = 'none';
      });

      menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
    };
  });

  // Action listeners inside kebab menu
  tbody.querySelectorAll('.btn-adjust-qty-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openAdjustQtyDrawer(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-edit-sku-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openEditStockDrawer(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-delete-item-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      deleteItem(btn.dataset.id);
    };
  });
}

// Saved Filters Local Storage functions
function getSavedFilters() {
  const raw = localStorage.getItem('aegis_saved_filters_inventory');
  return raw ? JSON.parse(raw) : {};
}

function saveCurrentFilter() {
  const name = prompt("Enter a label for this stock filter combo:");
  if (!name) return;
  const searchVal = document.getElementById('inventory-filter-search').value;
  const alertVal = document.getElementById('inventory-filter-alert').value;
  
  const saved = getSavedFilters();
  saved[name] = { searchVal, alertVal };
  localStorage.setItem('aegis_saved_filters_inventory', JSON.stringify(saved));
  showToast(`Inventory filter combo '${name}' saved.`, 'success');
  renderSavedFiltersSelect();
}

function deleteSelectedFilter() {
  const selector = document.getElementById('inventory-saved-filters');
  const name = selector.value;
  if (!name || name === 'default') return;
  
  if (confirm(`Remove filter '${name}'?`)) {
    const saved = getSavedFilters();
    delete saved[name];
    localStorage.setItem('aegis_saved_filters_inventory', JSON.stringify(saved));
    showToast(`Filter '${name}' deleted.`, 'success');
    renderSavedFiltersSelect();
  }
}

function renderSavedFiltersSelect() {
  const selector = document.getElementById('inventory-saved-filters');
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
  
  document.getElementById('inventory-filter-search').value = f.searchVal || '';
  document.getElementById('inventory-filter-alert').value = f.alertVal || 'all';
  currentPage = 1;
  applyFilters();
  showToast(`Applied stock filter: '${name}'`, 'info');
}

// Bulk price adjustment trigger (%)
async function adjustSelectedPrices() {
  if (selectedIds.size === 0) return;
  const pctStr = prompt("Enter a markup/discount percentage (e.g. +10 for markup, -5 for discount):");
  if (!pctStr) return;
  const pctVal = parseFloat(pctStr);
  if (isNaN(pctVal)) {
    showToast("Invalid percentage values provided.", "danger");
    return;
  }

  const factor = 1 + (pctVal / 100);
  try {
    let successCount = 0;
    for (const id of selectedIds) {
      const item = localInventory.find(i => String(i.id) === String(id));
      if (item) {
        const newPrice = Math.max(0.01, item.price * factor);
        await apiCall(`/api/inventory/${id}`, 'PUT', { price: newPrice });
        successCount++;
      }
    }
    showToast(`Successfully updated unit prices for ${successCount} SKUs.`, 'success');
    selectedIds.clear();
    await fetchAndDisplayInventory();
  } catch (err) {
    console.error("Batch adjust pricing failed:", err);
    await fetchAndDisplayInventory();
  }
}

function openAddStockDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');
  
  title.textContent = "Register New Stock SKU";
  body.innerHTML = `
    <form id="form-add-product" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>SKU Serial Code</label>
        <input type="text" id="add-sku" class="form-control" placeholder="e.g. HW-SRV-PX90" required />
      </div>
      <div class="form-group">
        <label>Product Name</label>
        <input type="text" id="add-name" class="form-control" placeholder="e.g. Intel PX90 Server" required />
      </div>
      <div class="form-group">
        <label>Category Group</label>
        <input type="text" id="add-category" class="form-control" placeholder="Networking, Server, Furniture" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Unit Price ($)</label>
          <input type="number" step="0.01" id="add-price" class="form-control" placeholder="100.00" required />
        </div>
        <div class="form-group">
          <label>Initial Quantity</label>
          <input type="number" id="add-qty" class="form-control" placeholder="10" required />
        </div>
      </div>
      <div class="form-group">
        <label>Low Stock Warning Limit</label>
        <input type="number" id="add-threshold" class="form-control" placeholder="5" required />
      </div>
      <div class="form-group">
        <label>Supplier Vendor Partner</label>
        <select id="add-vendor-id" class="form-control" required>
          <option value="VND-DEFAULT">Default Internal Stock (VND-DEFAULT)</option>
          ${localVendors.filter(v => v.status === 'Active').map(v => `<option value="${esc(String(v.id))}">${esc(v.company)} (${esc(v.name)})</option>`).join('')}
        </select>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Register Product</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-add-product').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      sku: document.getElementById('add-sku').value,
      name: document.getElementById('add-name').value,
      category: document.getElementById('add-category').value,
      price: parseFloat(document.getElementById('add-price').value),
      quantity: parseInt(document.getElementById('add-qty').value),
      min_alert_threshold: parseInt(document.getElementById('add-threshold').value),
      vendor_id: document.getElementById('add-vendor-id').value
    };

    try {
      await apiCall('/api/inventory', 'POST', payload);
      showToast(`SKU '${payload.sku}' registered in warehouse.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayInventory();
    } catch (err) {
      console.error(err);
    }
  };
}

function openEditStockDrawer(id) {
  const item = localInventory.find(i => String(i.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `Modify SKU: ${item.sku}`;
  body.innerHTML = `
    <form id="form-edit-product" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>SKU Serial Code (Read-only)</label>
        <input type="text" class="form-control" value="${esc(item.sku)}" disabled style="opacity:0.6;" />
      </div>
      <div class="form-group">
        <label>Product Name</label>
        <input type="text" id="edit-name" class="form-control" value="${esc(item.name)}" required />
      </div>
      <div class="form-group">
        <label>Category Group</label>
        <input type="text" id="edit-category" class="form-control" value="${esc(item.category || '')}" required />
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Unit Price ($)</label>
          <input type="number" step="0.01" id="edit-price" class="form-control" value="${item.price || 0}" required />
        </div>
        <div class="form-group">
          <label>Low Stock Warning Limit</label>
          <input type="number" id="edit-threshold" class="form-control" value="${item.min_alert_threshold || 0}" required />
        </div>
      </div>
      <div class="form-group">
        <label>Supplier Vendor Partner</label>
        <select id="edit-vendor-id" class="form-control" required>
          <option value="VND-DEFAULT" ${item.vendor_id === 'VND-DEFAULT' ? 'selected' : ''}>Default Internal Stock (VND-DEFAULT)</option>
          ${localVendors.filter(v => v.status === 'Active' || String(v.id) === String(item.vendor_id)).map(v => `<option value="${esc(String(v.id))}" ${String(v.id) === String(item.vendor_id) ? 'selected' : ''}>${esc(v.company)} (${esc(v.name)})</option>`).join('')}
        </select>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Update Details</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-edit-product').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('edit-name').value,
      category: document.getElementById('edit-category').value,
      price: parseFloat(document.getElementById('edit-price').value),
      min_alert_threshold: parseInt(document.getElementById('edit-threshold').value),
      vendor_id: document.getElementById('edit-vendor-id').value
    };

    try {
      await apiCall(`/api/inventory/${id}`, 'PUT', payload);
      showToast(`SKU '${item.sku}' details updated successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayInventory();
    } catch (err) {
      console.error(err);
    }
  };
}

function openAdjustQtyDrawer(id) {
  const item = localInventory.find(i => String(i.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `Stock Adjustment: ${item.sku}`;
  body.innerHTML = `
    <div style="margin-bottom:var(--space-4);">
      <h4>${esc(item.name)}</h4>
      <p class="muted" style="margin-top:var(--space-1);">Current Balance: <strong>${item.quantity} units</strong></p>
    </div>
    <form id="form-adjust-qty" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Adjustment Type</label>
        <select id="adjust-type" class="form-control">
          <option value="IN">Restock (+ IN)</option>
          <option value="OUT">Dispatch (- OUT)</option>
        </select>
      </div>
      <div class="form-group">
        <label>Adjustment Quantity</label>
        <input type="number" id="adjust-amount" class="form-control" placeholder="10" min="1" required />
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Record Stock Movement</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-adjust-qty').onsubmit = async (e) => {
    e.preventDefault();
    const type = document.getElementById('adjust-type').value;
    const qtyInput = parseInt(document.getElementById('adjust-amount').value);
    
    let newQty = item.quantity;
    if (type === 'IN') {
      newQty += qtyInput;
    } else {
      if (qtyInput > item.quantity) {
        showToast("Dispatch count exceeds warehouse stocks availability!", "danger");
        return;
      }
      newQty -= qtyInput;
    }

    try {
      await apiCall(`/api/inventory/${id}`, 'PUT', { quantity: newQty });
      showToast(`Quantity adjusted successfully for ${item.sku}.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayInventory();
    } catch (err) {
      console.error(err);
    }
  };
}

async function deleteItem(id) {
  const item = localInventory.find(i => String(i.id) === String(id));
  if (!item) return;
  if (!confirm(`Are you sure you want to delete the product SKU '${item.sku}'?`)) return;
  try {
    await apiCall(`/api/inventory/${id}`, 'DELETE');
    showToast("Product deleted from database records.", "success");
    await fetchAndDisplayInventory();
  } catch (err) {
    console.error(err);
  }
}

async function deleteSelectedItems() {
  if (selectedIds.size === 0) return;
  if (!confirm(`Are you sure you want to bulk-delete the ${selectedIds.size} selected stock items?`)) return;
  
  try {
    let successCount = 0;
    for (const id of selectedIds) {
      await apiCall(`/api/inventory/${id}`, 'DELETE');
      successCount++;
    }
    showToast(`Successfully deleted ${successCount} items.`, 'success');
    selectedIds.clear();
    await fetchAndDisplayInventory();
  } catch (err) {
    console.error("Failed to delete all selected items:", err);
    await fetchAndDisplayInventory();
  }
}

function csvQuote(val) {
  const s = String(val ?? '');
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportInventoryCSV() {
  exportCSVData(localInventory);
}

function exportSelectedInventoryCSV() {
  if (selectedIds.size === 0) return;
  const toExport = localInventory.filter(item => selectedIds.has(String(item.id)));
  exportCSVData(toExport);
}

function exportCSVData(dataList) {
  if (dataList.length === 0) return;
  
  const headers = ["SKU", "Name", "Category", "Price", "Quantity", "Threshold"];
  const rows = dataList.map(item => [
    csvQuote(item.sku),
    csvQuote(item.name),
    csvQuote(item.category || ''),
    csvQuote(item.price),
    csvQuote(item.quantity),
    csvQuote(item.min_alert_threshold)
  ]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `warehouse_inventory_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}
