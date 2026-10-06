// AegisERP CRM Customers Module v2
// Phase B: Split Layout (List/Detail), Interactive Note Timeline, Persistent Tags, Drawer fallback
import { apiCall, showToast, store } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML; }

let localCustomers = [];
let selectedCustomerId = null;
let selectedIds = new Set(); // For bulk selection
let _searchHandler = null;

let currentPage = 1;
let pageSize = 10;

export async function render(container) {
  selectedIds.clear();
  selectedCustomerId = null;
  currentPage = 1;

  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Customer Relationship Management (CRM)</h1>
        <p class="muted">Oversee account portfolios, communication timelines, and corporate profiles.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-add-customer" class="btn btn-primary">
          + Add Customer
        </button>
      </div>
    </div>

    <!-- Bulk Action Overlay Bar -->
    <div class="bulk-action-bar" id="bulk-bar" style="display:none; margin-bottom:var(--space-4);">
      <span class="bulk-count"><span id="bulk-count-num">0</span> selected</span>
      <div style="display:flex; gap:var(--space-2); margin-left:var(--space-4);">
        <button class="btn btn-sm btn-outline" id="btn-bulk-export">Export Selected</button>
        <button class="btn btn-sm btn-outline" id="btn-bulk-tag" style="border-color:hsl(var(--color-primary-400)); color:hsl(var(--color-primary-400));">Tag Selected...</button>
        <button class="btn btn-sm btn-danger" id="btn-bulk-delete">Delete Selected</button>
      </div>
      <button class="btn btn-sm btn-ghost" id="btn-bulk-deselect" style="margin-left:auto;">✕ Clear</button>
    </div>

    <!-- Command Bar Search & Filter -->
    <div class="command-bar" style="margin-bottom:var(--section-gap); display:flex; flex-wrap:wrap; gap:var(--space-3); align-items:center;">
      <div class="command-bar-search" style="flex-grow:1; min-width:240px;">
        <input type="text" id="crm-filter-search" class="form-control" placeholder="Filter by customer name, email, or contact number..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--space-2); align-items:center; flex-wrap:wrap;">
        <select id="crm-filter-status" class="form-control" style="min-width:160px;">
          <option value="all">All Statuses</option>
          <option value="Active">Active Accounts</option>
          <option value="Inactive">Inactive Accounts</option>
        </select>
        
        <div style="display:flex; gap:4px; align-items:center; border:1px solid hsl(var(--color-border-default)); padding:4px var(--space-2); border-radius:var(--radius-md); background:hsl(var(--color-bg-surface));">
          <select id="crm-saved-filters" class="form-control" style="border:none; padding:4px; min-width:140px; background:transparent; font-size:12px; font-weight:600;">
            <!-- Rendered dynamically -->
          </select>
          <button id="btn-crm-save-filter" class="btn btn-sm btn-ghost" style="padding:4px 8px; font-size:11px; font-weight:bold; color:hsl(var(--color-primary-400));" title="Save current filter combination">+ Save</button>
          <button id="btn-crm-delete-filter" class="btn btn-sm btn-ghost" style="padding:4px; font-size:11px; color:hsl(var(--color-danger-500));" title="Delete selected filter">✕</button>
        </div>
      </div>
    </div>

    <!-- Split List/Detail Panel Layout -->
    <div class="split-layout" style="display:grid; grid-template-columns: 1.6fr 1fr; gap:var(--gap-lg); align-items:start;">
      
      <!-- Left Panel: Table -->
      <div class="card card--flush">
        <div class="card-header">
          <h3>Customer Index</h3>
          <span class="badge badge-info" id="crm-count-badge">0 customers</span>
        </div>
        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:40px; text-align:center;">
                  <input type="checkbox" id="th-select-all" style="cursor:pointer;" />
                </th>
                <th>Name</th>
                <th>Email Address</th>
                <th>Phone</th>
                <th>Status</th>
                <th style="width:50px; text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody id="crm-table-body">
              <tr>
                <td colspan="6" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">
                  <div class="skeleton-shimmer" style="height:20px; width:60%; margin:8px auto;"></div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        
        <!-- Pagination Controls -->
        <div id="crm-pagination-controls" style="display:flex; justify-content:space-between; align-items:center; padding:12px var(--padding-card); border-top:1px solid hsl(var(--color-border-default)); flex-wrap:wrap; gap:12px;">
          <div style="font-size:12px; color:hsl(var(--text-secondary));">
            Showing <span id="crm-page-start">0</span>–<span id="crm-page-end">0</span> of <span id="crm-page-total">0</span> entries
          </div>
          <div style="display:flex; gap:12px; align-items:center;">
            <select id="crm-page-size" class="form-control" style="padding:4px; font-size:12px; width:75px;">
              <option value="10" selected>10 / pg</option>
              <option value="20">20 / pg</option>
              <option value="50">50 / pg</option>
            </select>
            <div style="display:flex; gap:4px;">
              <button id="btn-crm-prev" class="btn btn-sm btn-outline" style="padding:4px 10px;">◀ Prev</button>
              <button id="btn-crm-next" class="btn btn-sm btn-outline" style="padding:4px 10px;">Next ▶</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Right Panel: Customer Live CRM Detail View -->
      <div class="card" id="crm-detail-panel" style="padding:var(--padding-card); position:sticky; top:24px; min-height:480px; display:flex; flex-direction:column; justify-content:center; align-items:center; border: 1px dashed hsl(var(--color-border-default)); background:hsla(var(--color-bg-surface), 0.5);">
        <div style="font-size:32px; margin-bottom:var(--space-2);">👤</div>
        <p class="muted" style="font-size:var(--text-sm);">Select a customer row to display account overview, profile logs, and communication timeline.</p>
      </div>

    </div>
  `;
}

export async function init() {
  if (_searchHandler) {
    window.removeEventListener('aegis-search', _searchHandler);
  }

  await fetchAndDisplayCustomers();

  // Search input filter binding
  document.getElementById('crm-filter-search').addEventListener('input', () => {
    currentPage = 1;
    applyFilters();
  });
  document.getElementById('crm-filter-status').addEventListener('change', () => {
    currentPage = 1;
    applyFilters();
  });

  // Global search binder
  _searchHandler = (e) => {
    const searchEl = document.getElementById('crm-filter-search');
    if (searchEl) {
      searchEl.value = e.detail;
      currentPage = 1;
      applyFilters();
    }
  };
  window.addEventListener('aegis-search', _searchHandler);

  // Add customer button
  document.getElementById('btn-add-customer').onclick = () => {
    openAddCustomerDrawer();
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
    exportSelectedCustomersCSV();
  };

  document.getElementById('btn-bulk-tag').onclick = () => {
    bulkTagCustomers();
  };

  document.getElementById('btn-bulk-delete').onclick = () => {
    deleteSelectedCustomers();
  };

  // Saved Filters
  renderSavedFiltersSelect();
  document.getElementById('btn-crm-save-filter').onclick = saveCurrentFilter;
  document.getElementById('btn-crm-delete-filter').onclick = deleteSelectedFilter;
  document.getElementById('crm-saved-filters').onchange = (e) => {
    const name = e.target.value;
    if (!name || name === 'default') return;
    applySavedFilter(name);
  };

  // Pagination controls
  document.getElementById('crm-page-size').onchange = (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    applyFilters();
  };

  document.getElementById('btn-crm-prev').onclick = () => {
    if (currentPage > 1) {
      currentPage--;
      applyFilters();
    }
  };

  document.getElementById('btn-crm-next').onclick = () => {
    const maxPage = Math.ceil(localCustomers.length / pageSize);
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

  // Responsive fallback details
  window.addEventListener('resize', handleResponsiveDetailsLayout);
}

async function fetchAndDisplayCustomers() {
  try {
    localCustomers = await apiCall('/api/crm/customers');
    applyFilters();
  } catch (err) {
    console.error("Failed to load customer profiles:", err);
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
  const query = document.getElementById('crm-filter-search').value.toLowerCase();
  const statusFilter = document.getElementById('crm-filter-status').value;
  const tbody = document.getElementById('crm-table-body');
  
  const filtered = localCustomers.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(query) || 
                          (item.email && item.email.toLowerCase().includes(query)) || 
                          (item.phone && item.phone.toLowerCase().includes(query)) ||
                          (item.address && item.address.toLowerCase().includes(query));
    
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
                         
    return matchesSearch && matchesStatus;
  });

  const countBadge = document.getElementById('crm-count-badge');
  if (countBadge) {
    countBadge.textContent = `${filtered.length} customers`;
  }

  // Filtered list pagination segmenting
  const totalItems = filtered.length;
  const maxPage = Math.ceil(totalItems / pageSize) || 1;
  if (currentPage > maxPage) currentPage = maxPage;

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pagedItems = filtered.slice(startIdx, endIdx);

  // Update Page Labels
  document.getElementById('crm-page-start').textContent = totalItems > 0 ? startIdx + 1 : 0;
  document.getElementById('crm-page-end').textContent = endIdx;
  document.getElementById('crm-page-total').textContent = totalItems;

  document.getElementById('btn-crm-prev').disabled = (currentPage === 1);
  document.getElementById('btn-crm-next').disabled = (currentPage === maxPage);

  // Sync selection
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
        <td colspan="6" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">No customers found matching criteria.</td>
      </tr>
    `;
    return;
  }

  const isAdmin = store.state.role === 'Super-Admin' || store.state.role === 'Admin';

  tbody.innerHTML = pagedItems.map(item => {
    const isActive = item.status === 'Active';
    const isChecked = selectedIds.has(String(item.id));
    const isSelected = selectedCustomerId === String(item.id);

    return `
      <tr class="fade-in crm-customer-row ${isSelected ? 'table-row-selected' : ''}" data-id="${item.id}" style="cursor:pointer;">
        <td style="text-align:center;" onclick="event.stopPropagation();">
          <input type="checkbox" class="td-row-select" data-id="${item.id}" ${isChecked ? 'checked' : ''} style="cursor:pointer;" />
        </td>
        <td><strong>${esc(item.name)}</strong></td>
        <td>${esc(item.email || 'N/A')}</td>
        <td class="muted">${esc(item.phone || 'N/A')}</td>
        <td>
          <span class="badge ${isActive ? 'badge-success' : 'badge-danger'}">
            ${esc(item.status)}
          </span>
        </td>
        <td style="text-align:right; position:relative;" onclick="event.stopPropagation();">
          <button class="btn btn-sm btn-ghost kebab-btn" data-id="${item.id}">···</button>
          <div class="kebab-menu" id="kebab-${item.id}" style="display:none; position:absolute; right:0; top:32px; z-index:100; background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); padding:var(--space-1) 0; min-width:140px; box-shadow:var(--shadow-lg);">
            <button class="kebab-item btn-edit-customer-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-text-primary)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Edit Details</button>
            ${isAdmin ? `
              <hr style="border:none; border-top:1px solid hsl(var(--color-border-subtle)); margin:4px 0;" />
              <button class="kebab-item btn-delete-customer-trigger" data-id="${item.id}" style="width:100%; text-align:left; background:none; border:none; padding:var(--space-2) var(--space-4); color:hsl(var(--color-danger-500)); font-size:var(--text-sm); cursor:pointer; transition:var(--ease-default);">Delete Record</button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Row selection checkbox handler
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

  // Row click selection
  tbody.querySelectorAll('.crm-customer-row').forEach(row => {
    row.onclick = () => {
      const id = String(row.dataset.id);
      selectCustomer(id);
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

  tbody.querySelectorAll('.btn-edit-customer-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openEditCustomerDrawer(btn.dataset.id);
    };
  });

  tbody.querySelectorAll('.btn-delete-customer-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      deleteCustomer(btn.dataset.id);
    };
  });

  // Restore details state if selectedCustomerId is still valid
  if (selectedCustomerId) {
    const valid = localCustomers.some(c => String(c.id) === selectedCustomerId);
    if (valid) {
      highlightRow(selectedCustomerId);
      displayCustomerDetails(selectedCustomerId);
    } else {
      selectedCustomerId = null;
    }
  }
}

function handleResponsiveDetailsLayout() {
  if (window.innerWidth <= 1024 && selectedCustomerId) {
    // If detail panel is open, close it and open in drawer instead
    const panel = document.getElementById('crm-detail-panel');
    if (panel) {
      panel.innerHTML = `
        <div style="text-align:center; padding:var(--space-8) 0;">
          <div style="font-size:32px; margin-bottom:var(--space-2);">👤</div>
          <p class="muted" style="font-size:var(--text-sm);">Select a customer row to display account overview, profile logs, and communication timeline.</p>
        </div>
      `;
    }
    openDetailsDrawer(selectedCustomerId);
  }
}

function selectCustomer(id) {
  selectedCustomerId = String(id);
  highlightRow(id);
  
  if (window.innerWidth <= 1024) {
    openDetailsDrawer(id);
  } else {
    displayCustomerDetails(id);
  }
}

function highlightRow(id) {
  document.querySelectorAll('.crm-customer-row').forEach(row => {
    row.classList.toggle('table-row-selected', String(row.dataset.id) === String(id));
  });
}

// Generate Notes and Tags from localStorage (schema isolation bypass)
function getLocalCustomerData(id) {
  const notesKey = `aegis_crm_notes_${id}`;
  const tagsKey = `aegis_crm_tags_${id}`;
  
  let notes = [];
  let tags = ["Key Client", "Tier 1"]; // default seed tags

  try {
    const savedNotes = localStorage.getItem(notesKey);
    if (savedNotes) notes = JSON.parse(savedNotes);
    else {
      // seed default note
      notes = [{
        timestamp: new Date(Date.now() - 86400000 * 2).toISOString(),
        author: "System Agent",
        text: "Customer account directory registered in local CRM pipeline."
      }];
      localStorage.setItem(notesKey, JSON.stringify(notes));
    }

    const savedTags = localStorage.getItem(tagsKey);
    if (savedTags) tags = JSON.parse(savedTags);
    else localStorage.setItem(tagsKey, JSON.stringify(tags));
  } catch (e) {
    console.error(e);
  }

  return { notes, tags };
}

function saveLocalCustomerData(id, data) {
  try {
    if (data.notes) localStorage.setItem(`aegis_crm_notes_${id}`, JSON.stringify(data.notes));
    if (data.tags) localStorage.setItem(`aegis_crm_tags_${id}`, JSON.stringify(data.tags));
  } catch (e) {
    console.error(e);
  }
}

function buildDetailsHTML(item, notes, tags) {
  const isActive = item.status === 'Active';
  
  const tagsHtml = tags.map(t => `
    <span class="badge badge-info" style="display:flex; align-items:center; gap:4px; font-size:var(--text-xs); padding:4px 8px;">
      ${esc(t)}
      <span class="btn-remove-tag" data-tag="${esc(t)}" style="cursor:pointer; font-weight:bold; opacity:0.6;">✕</span>
    </span>
  `).join('');

  const notesHtml = notes.map(n => {
    const timeStr = new Date(n.timestamp).toLocaleString([], {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'});
    return `
      <div style="padding:var(--space-3); background:hsl(var(--color-bg-elevated)); border:1px solid hsl(var(--color-border-subtle)); border-radius:var(--radius-md); font-size:var(--text-sm);">
        <div style="display:flex; justify-content:space-between; margin-bottom:var(--space-1); font-size:var(--text-xs);">
          <strong>${esc(n.author)}</strong>
          <span class="muted">${timeStr}</span>
        </div>
        <p style="line-height:1.4;">${esc(n.text)}</p>
      </div>
    `;
  }).reverse().join('');

  return `
    <div style="display:flex; flex-direction:column; gap:var(--space-5); width:100%; height:100%;">
      
      <!-- Detail Header -->
      <div style="border-bottom:1px solid hsl(var(--color-border-default)); padding-bottom:var(--space-4);">
        <div style="display:flex; justify-content:space-between; align-items:start; margin-bottom:var(--space-2);">
          <h3 style="font-size:var(--text-lg);">${esc(item.name)}</h3>
          <span class="badge ${isActive ? 'badge-success' : 'badge-danger'}">${esc(item.status)}</span>
        </div>
        <p class="muted" style="font-size:var(--text-sm); display:flex; flex-direction:column; gap:4px;">
          <span>📧 ${esc(item.email || 'No email registered')}</span>
          <span>📞 ${esc(item.phone || 'No phone registered')}</span>
          <span>📍 ${esc(item.address || 'No address registered')}</span>
        </p>
      </div>

      <!-- Detail Tags -->
      <div>
        <h4 style="font-size:var(--text-xs); font-weight:600; text-transform:uppercase; margin-bottom:var(--space-2); color:hsl(var(--color-text-secondary));">Profile Tags</h4>
        <div style="display:flex; flex-wrap:wrap; gap:var(--space-2); align-items:center;">
          ${tagsHtml}
          <button id="btn-add-tag-trigger" class="btn btn-sm btn-outline" style="padding:2px 8px; border-radius:var(--radius-full); font-size:11px;">+ Add Tag</button>
        </div>
      </div>

      <!-- Note Add Form -->
      <div>
        <h4 style="font-size:var(--text-xs); font-weight:600; text-transform:uppercase; margin-bottom:var(--space-2); color:hsl(var(--color-text-secondary));">Record New Interaction</h4>
        <form id="form-crm-note" style="display:flex; gap:var(--space-2);">
          <input type="text" id="crm-note-input" class="form-control" placeholder="Enter log entry or pipeline status update..." required style="flex-grow:1; font-size:var(--text-sm);" />
          <button type="submit" class="btn btn-primary" style="padding:var(--padding-btn-sm); font-size:var(--text-sm);">Log Note</button>
        </form>
      </div>

      <!-- Interaction History Timeline -->
      <div style="flex-grow:1; display:flex; flex-direction:column; min-height:0;">
        <h4 style="font-size:var(--text-xs); font-weight:600; text-transform:uppercase; margin-bottom:var(--space-3); color:hsl(var(--color-text-secondary));">Interaction Timeline (${notes.length})</h4>
        <div style="flex-grow:1; overflow-y:auto; display:flex; flex-direction:column; gap:var(--space-3); max-height:280px; padding-right:4px;">
          ${notes.length === 0 ? `<p class="muted" style="font-size:var(--text-sm); text-align:center; padding:16px;">No interactions logged yet.</p>` : notesHtml}
        </div>
      </div>

      <!-- Detail Actions Footer -->
      <div style="border-top:1px solid hsl(var(--color-border-default)); padding-top:var(--space-4); display:flex; gap:var(--space-2); margin-top:auto;">
        <button id="btn-details-edit" class="btn btn-outline" style="flex:1;">Edit Profile</button>
        <button id="btn-details-close" class="btn btn-ghost">Close</button>
      </div>

    </div>
  `;
}

function displayCustomerDetails(id) {
  const item = localCustomers.find(c => String(c.id) === String(id));
  if (!item) return;

  const panel = document.getElementById('crm-detail-panel');
  if (!panel) return;

  panel.style.border = '1px solid hsl(var(--color-border-default))';
  panel.style.background = 'hsl(var(--color-bg-surface))';
  panel.style.alignItems = 'start';
  panel.style.justifyContent = 'start';

  const { notes, tags } = getLocalCustomerData(id);
  panel.innerHTML = buildDetailsHTML(item, notes, tags);

  // Bind Detail Actions
  document.getElementById('btn-details-close').onclick = () => {
    selectedCustomerId = null;
    highlightRow(null);
    panel.style.border = '1px dashed hsl(var(--color-border-default))';
    panel.style.background = 'hsla(var(--color-bg-surface), 0.5)';
    panel.style.alignItems = 'center';
    panel.style.justifyContent = 'center';
    panel.innerHTML = `
      <div style="font-size:32px; margin-bottom:var(--space-2);">👤</div>
      <p class="muted" style="font-size:var(--text-sm);">Select a customer row to display account overview, profile logs, and communication timeline.</p>
    `;
  };

  document.getElementById('btn-details-edit').onclick = () => {
    openEditCustomerDrawer(id);
  };

  // Add Note Submit
  document.getElementById('form-crm-note').onsubmit = (e) => {
    e.preventDefault();
    const noteVal = document.getElementById('crm-note-input').value.trim();
    if (!noteVal) return;

    notes.push({
      timestamp: new Date().toISOString(),
      author: store.state.username || 'Staff Operator',
      text: noteVal
    });

    saveLocalCustomerData(id, { notes, tags });
    displayCustomerDetails(id);
    showToast("Interaction logged successfully.", "success");
  };

  // Add Tag Trigger
  document.getElementById('btn-add-tag-trigger').onclick = () => {
    const newTag = prompt("Enter tag name (e.g. Lead, VIP, Partner):");
    if (newTag) {
      const tagClean = newTag.trim();
      if (tagClean && !tags.includes(tagClean)) {
        tags.push(tagClean);
        saveLocalCustomerData(id, { notes, tags });
        displayCustomerDetails(id);
      }
    }
  };

  // Remove Tag Bindings
  panel.querySelectorAll('.btn-remove-tag').forEach(btn => {
    btn.onclick = () => {
      const t = btn.dataset.tag;
      const updatedTags = tags.filter(tag => tag !== t);
      saveLocalCustomerData(id, { notes, tags: updatedTags });
      displayCustomerDetails(id);
    };
  });
}

function openDetailsDrawer(id) {
  const item = localCustomers.find(c => String(c.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = "Customer Profile Context";
  const { notes, tags } = getLocalCustomerData(id);
  body.innerHTML = `<div id="crm-drawer-content-container" style="height:100%; display:flex; flex-direction:column;">${buildDetailsHTML(item, notes, tags)}</div>`;

  drawer.classList.add('active');

  // Bind Close inside drawer
  const closeBtn = body.querySelector('#btn-details-close');
  if (closeBtn) {
    closeBtn.onclick = () => {
      drawer.classList.remove('active');
    };
  }

  // Bind Edit inside drawer
  const editBtn = body.querySelector('#btn-details-edit');
  if (editBtn) {
    editBtn.onclick = () => {
      openEditCustomerDrawer(id);
    };
  }

  // Bind Notes inside drawer
  const noteForm = body.querySelector('#form-crm-note');
  if (noteForm) {
    noteForm.onsubmit = (e) => {
      e.preventDefault();
      const input = body.querySelector('#crm-note-input');
      const noteVal = input.value.trim();
      if (!noteVal) return;

      notes.push({
        timestamp: new Date().toISOString(),
        author: store.state.username || 'Staff Operator',
        text: noteVal
      });

      saveLocalCustomerData(id, { notes, tags });
      openDetailsDrawer(id); // Reload drawer
      showToast("Interaction logged successfully.", "success");
    };
  }

  // Bind Tag adding
  const addTagBtn = body.querySelector('#btn-add-tag-trigger');
  if (addTagBtn) {
    addTagBtn.onclick = () => {
      const newTag = prompt("Enter tag name (e.g. Lead, VIP, Partner):");
      if (newTag) {
        const tagClean = newTag.trim();
        if (tagClean && !tags.includes(tagClean)) {
          tags.push(tagClean);
          saveLocalCustomerData(id, { notes, tags });
          openDetailsDrawer(id);
        }
      }
    };
  }

  // Bind tag removal
  body.querySelectorAll('.btn-remove-tag').forEach(btn => {
    btn.onclick = () => {
      const t = btn.dataset.tag;
      const updatedTags = tags.filter(tag => tag !== t);
      saveLocalCustomerData(id, { notes, tags: updatedTags });
      openDetailsDrawer(id);
    };
  });
}

function openAddCustomerDrawer() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');
  
  title.textContent = "Register CRM Customer Profile";
  body.innerHTML = `
    <form id="form-add-customer" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Full Customer Name</label>
        <input type="text" id="add-cust-name" class="form-control" placeholder="e.g. Weyland Consortium" required />
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" id="add-cust-email" class="form-control" placeholder="contact@weyland.com" required />
      </div>
      <div class="form-group">
        <label>Phone Number</label>
        <input type="text" id="add-cust-phone" class="form-control" placeholder="e.g. +1-555-9018" required />
      </div>
      <div class="form-group">
        <label>Business Address</label>
        <input type="text" id="add-cust-address" class="form-control" placeholder="e.g. 544 Corporate Plaza, Sector 4" required />
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Register Customer</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-add-customer').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('add-cust-name').value,
      email: document.getElementById('add-cust-email').value,
      phone: document.getElementById('add-cust-phone').value,
      address: document.getElementById('add-cust-address').value
    };

    try {
      await apiCall('/api/crm/customers', 'POST', payload);
      showToast(`Customer '${payload.name}' registered successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayCustomers();
    } catch (err) {
      console.error(err);
    }
  };
}

function openEditCustomerDrawer(id) {
  const item = localCustomers.find(i => String(i.id) === String(id));
  if (!item) return;

  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = `Modify Customer Profile: ${item.name}`;
  body.innerHTML = `
    <form id="form-edit-customer" style="display:flex; flex-direction:column; gap:var(--space-4);">
      <div class="form-group">
        <label>Full Customer Name</label>
        <input type="text" id="edit-cust-name" class="form-control" value="${esc(item.name)}" required />
      </div>
      <div class="form-group">
        <label>Email Address</label>
        <input type="email" id="edit-cust-email" class="form-control" value="${esc(item.email || '')}" required />
      </div>
      <div class="form-group">
        <label>Phone Number</label>
        <input type="text" id="edit-cust-phone" class="form-control" value="${esc(item.phone || '')}" required />
      </div>
      <div class="form-group">
        <label>Business Address</label>
        <input type="text" id="edit-cust-address" class="form-control" value="${esc(item.address || '')}" required />
      </div>
      <div class="form-group">
        <label>Account Status</label>
        <select id="edit-cust-status" class="form-control">
          <option value="Active" ${item.status === 'Active' ? 'selected' : ''}>Active</option>
          <option value="Inactive" ${item.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%; padding:12px; margin-top:var(--space-4);">Update Customer Profile</button>
    </form>
  `;

  drawer.classList.add('active');

  document.getElementById('form-edit-customer').onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('edit-cust-name').value,
      email: document.getElementById('edit-cust-email').value,
      phone: document.getElementById('edit-cust-phone').value,
      address: document.getElementById('edit-cust-address').value,
      status: document.getElementById('edit-cust-status').value
    };

    try {
      await apiCall(`/api/crm/customers/${id}`, 'PUT', payload);
      showToast(`Customer profile '${payload.name}' updated successfully.`, 'success');
      drawer.classList.remove('active');
      await fetchAndDisplayCustomers();
      
      // Update details view instantly if selected
      if (selectedCustomerId === String(id)) {
        displayCustomerDetails(id);
      }
    } catch (err) {
      console.error(err);
    }
  };
}

async function deleteCustomer(id) {
  const item = localCustomers.find(i => String(i.id) === String(id));
  if (!item) return;
  if (!confirm(`Are you sure you want to delete customer '${item.name}'? This will break referential invoice tracking.`)) return;
  try {
    await apiCall(`/api/crm/customers/${id}`, 'DELETE');
    showToast("Customer record deleted from database.", "success");
    
    // Close detail panel if deleted
    if (selectedCustomerId === String(id)) {
      selectedCustomerId = null;
      const panel = document.getElementById('crm-detail-panel');
      if (panel) {
        panel.style.border = '1px dashed hsl(var(--color-border-default))';
        panel.style.background = 'hsla(var(--color-bg-surface), 0.5)';
        panel.style.alignItems = 'center';
        panel.style.justifyContent = 'center';
        panel.innerHTML = `
          <div style="font-size:32px; margin-bottom:var(--space-2);">👤</div>
          <p class="muted" style="font-size:var(--text-sm);">Select a customer row to display account overview, profile logs, and communication timeline.</p>
        `;
      }
    }

    await fetchAndDisplayCustomers();
  } catch (err) {
    console.error(err);
  }
}

async function deleteSelectedCustomers() {
  if (selectedIds.size === 0) return;
  if (!confirm(`Are you sure you want to bulk-delete the ${selectedIds.size} selected customer accounts?`)) return;
  
  try {
    let successCount = 0;
    for (const id of selectedIds) {
      await apiCall(`/api/crm/customers/${id}`, 'DELETE');
      successCount++;
      if (selectedCustomerId === String(id)) selectedCustomerId = null;
    }
    showToast(`Successfully deleted ${successCount} customer profiles.`, 'success');
    selectedIds.clear();
    await fetchAndDisplayCustomers();
  } catch (err) {
    console.error(err);
    await fetchAndDisplayCustomers();
  }
}

function csvQuote(val) {
  const s = String(val ?? '');
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportSelectedCustomersCSV() {
  if (selectedIds.size === 0) return;
  const toExport = localCustomers.filter(item => selectedIds.has(String(item.id)));
  
  const headers = ["Customer ID", "Customer Name", "Email", "Phone", "Address", "Status"];
  const rows = toExport.map(item => [
    csvQuote(item.id),
    csvQuote(item.name),
    csvQuote(item.email || ''),
    csvQuote(item.phone || ''),
    csvQuote(item.address || ''),
    csvQuote(item.status)
  ]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `crm_customer_records_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

// Saved Filters Local Storage functions
function getSavedFilters() {
  const raw = localStorage.getItem('aegis_saved_filters_crm');
  return raw ? JSON.parse(raw) : {};
}

function saveCurrentFilter() {
  const name = prompt("Enter a label for this CRM customer filter combo:");
  if (!name) return;
  const searchVal = document.getElementById('crm-filter-search').value;
  const statusVal = document.getElementById('crm-filter-status').value;
  
  const saved = getSavedFilters();
  saved[name] = { searchVal, statusVal };
  localStorage.setItem('aegis_saved_filters_crm', JSON.stringify(saved));
  showToast(`CRM filter combo '${name}' saved.`, 'success');
  renderSavedFiltersSelect();
}

function deleteSelectedFilter() {
  const selector = document.getElementById('crm-saved-filters');
  const name = selector.value;
  if (!name || name === 'default') return;
  
  if (confirm(`Remove filter '${name}'?`)) {
    const saved = getSavedFilters();
    delete saved[name];
    localStorage.setItem('aegis_saved_filters_crm', JSON.stringify(saved));
    showToast(`Filter '${name}' deleted.`, 'success');
    renderSavedFiltersSelect();
  }
}

function renderSavedFiltersSelect() {
  const selector = document.getElementById('crm-saved-filters');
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
  
  document.getElementById('crm-filter-search').value = f.searchVal || '';
  document.getElementById('crm-filter-status').value = f.statusVal || 'all';
  currentPage = 1;
  applyFilters();
  showToast(`Applied customer filter: '${name}'`, 'info');
}

// Bulk Tag Selected Customers
function bulkTagCustomers() {
  if (selectedIds.size === 0) return;
  const newTag = prompt("Enter tag to apply to all selected customer accounts (e.g. Tier-1, VIP):");
  if (!newTag) return;
  const tagClean = newTag.trim();
  if (!tagClean) return;

  let successCount = 0;
  for (const id of selectedIds) {
    const { notes, tags } = getLocalCustomerData(id);
    if (!tags.includes(tagClean)) {
      tags.push(tagClean);
      saveLocalCustomerData(id, { notes, tags });
      successCount++;
    }
  }

  showToast(`Applied tag '${tagClean}' to ${successCount} customers.`, 'success');
  selectedIds.clear();
  applyFilters();
  
  // Refresh detail view if needed
  if (selectedCustomerId) {
    displayCustomerDetails(selectedCustomerId);
  }
}
