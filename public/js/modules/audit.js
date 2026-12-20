// AegisERP Audit Logs Trail Module v2
// Phase B: Premium Read-Only Layout, Multi-Filters, Filter Chips, Crypto-Chain Verification Drawer
// Upgrades: Saved Filters and Client-Side Pagination for large audit trails.
import { apiCall, showToast } from '../app.js';

function esc(s) { const d = document.createElement('div'); d.textContent = s ?? ''; return d.innerHTML.replaceAll(String.fromCharCode(34),'&quot;'); }

let localLogs = [];
let appliedFilters = {
  search: '',
  action: 'all',
  user: 'all',
  entity: 'all'
};

let currentPage = 1;
let pageSize = 20;

export async function render(container) {
  currentPage = 1;
  container.innerHTML = `
    <div class="page-header">
      <div class="page-header-text">
        <h1>Audit history</h1>
        <p class="muted">Review who changed records and verify the audit chain.</p>
      </div>
      <div class="page-header-actions">
        <button id="btn-verify-chain" class="btn btn-outline" style="border-color:hsl(var(--color-primary-400)); color:hsl(var(--color-primary-400));">
          Verify audit chain
        </button>
        <button id="btn-export-audit" class="btn btn-outline">
          Export Logs
        </button>
      </div>
    </div>

    <!-- Command Bar with Rich Filters & Saved Filters -->
    <div class="command-bar" style="margin-bottom:var(--space-2); display:flex; flex-wrap:wrap; gap:var(--space-3); align-items:center;">
      <div class="command-bar-search" style="flex-grow:1; min-width:240px;">
        <input type="text" id="audit-filter-search" class="form-control" placeholder="Search by details, IP, or record UUID..." style="width:100%;" />
      </div>
      <div class="command-bar-filters" style="display:flex; gap:var(--gap-sm); align-items:center; flex-wrap:wrap;">
        <select id="audit-filter-user" class="form-control" style="min-width:140px;">
          <option value="all">All Users</option>
        </select>
        <select id="audit-filter-action" class="form-control" style="min-width:140px;">
          <option value="all">All Actions</option>
          <option value="CREATE">CREATE</option>
          <option value="UPDATE">UPDATE</option>
          <option value="DELETE">DELETE</option>
          <option value="OPS_">Orders and reports</option>
          <option value="LOGIN">LOGIN/LOGOUT</option>
        </select>
        <select id="audit-filter-entity" class="form-control" style="min-width:140px;">
          <option value="all">All Categories</option>
        </select>

        <div style="display:flex; gap:4px; align-items:center; border:1px solid hsl(var(--color-border-default)); padding:4px var(--space-2); border-radius:var(--radius-md); background:hsl(var(--color-bg-surface));">
          <select id="audit-saved-filters" class="form-control" style="border:none; padding:4px; min-width:140px; background:transparent; font-size:12px; font-weight:600;">
            <!-- Rendered dynamically -->
          </select>
          <button id="btn-audit-save-filter" class="btn btn-sm btn-ghost" style="padding:4px 8px; font-size:11px; font-weight:bold; color:hsl(var(--color-primary-400));" title="Save current filter combination">+ Save</button>
          <button id="btn-audit-delete-filter" class="btn btn-sm btn-ghost" style="padding:4px; font-size:11px; color:hsl(var(--color-danger-500));" title="Delete selected filter">✕</button>
        </div>
      </div>
    </div>

    <!-- Active Filter Chips Area -->
    <div id="filter-chips-container" style="display:flex; flex-wrap:wrap; gap:var(--space-2); margin-bottom:var(--section-gap); min-height:24px;"></div>

    <!-- Audit Logs flushing container -->
    <div class="card card--flush">
      <div class="card-header">
        <h3>Recorded actions</h3>
        <span class="badge badge-neutral" id="audit-count-badge">0 entries</span>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Operator</th>
              <th>Action</th>
              <th>Category</th>
              <th>Record</th>
              <th>IP address</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody id="audit-table-body">
            <tr>
              <td colspan="7" style="text-align:center; color:hsl(var(--color-text-secondary)); padding:32px;">
                <div class="skeleton-shimmer" style="height:20px; width:60%; margin:8px auto;"></div>
                <div class="skeleton-shimmer" style="height:20px; width:40%; margin:8px auto;"></div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Pagination Controls -->
      <div id="audit-pagination-controls" style="display:flex; justify-content:space-between; align-items:center; padding:12px var(--padding-card); border-top:1px solid hsl(var(--color-border-default)); flex-wrap:wrap; gap:12px;">
        <div style="font-size:12px; color:hsl(var(--text-secondary));">
          Showing <span id="audit-page-start">0</span>–<span id="audit-page-end">0</span> of <span id="audit-page-total">0</span> entries
        </div>
        <div style="display:flex; gap:12px; align-items:center;">
          <select id="audit-page-size" class="form-control" style="padding:4px; font-size:12px; width:75px;">
            <option value="10">10 / pg</option>
            <option value="20" selected>20 / pg</option>
            <option value="50">50 / pg</option>
            <option value="100">100 / pg</option>
          </select>
          <div style="display:flex; gap:4px;">
            <button id="btn-audit-prev" class="btn btn-sm btn-outline" style="padding:4px 10px;">◀ Prev</button>
            <button id="btn-audit-next" class="btn btn-sm btn-outline" style="padding:4px 10px;">Next ▶</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export async function init() {
  appliedFilters = { search: '', action: 'all', user: 'all', entity: 'all' };
  currentPage = 1;

  localLogs=[]
  pageSize=20
  await fetchAuditTrail();

  // Filters binding
  document.getElementById('audit-filter-search').addEventListener('input', (e) => {
    appliedFilters.search = e.target.value;
    currentPage = 1;
    applyFilters();
  });
  document.getElementById('audit-filter-user').addEventListener('change', (e) => {
    appliedFilters.user = e.target.value;
    currentPage = 1;
    applyFilters();
  });
  document.getElementById('audit-filter-action').addEventListener('change', (e) => {
    appliedFilters.action = e.target.value;
    currentPage = 1;
    applyFilters();
  });
  document.getElementById('audit-filter-entity').addEventListener('change', (e) => {
    appliedFilters.entity = e.target.value;
    currentPage = 1;
    applyFilters();
  });

  // Verify chain trigger
  document.getElementById('btn-verify-chain').onclick = () => {
    runCryptographicVerification();
  };

  // Export trigger
  document.getElementById('btn-export-audit').onclick = () => {
    exportAuditLogsCSV();
  };

  // Saved Filters
  renderSavedFiltersSelect();
  document.getElementById('btn-audit-save-filter').onclick = saveCurrentFilter;
  document.getElementById('btn-audit-delete-filter').onclick = deleteSelectedFilter;
  document.getElementById('audit-saved-filters').onchange = (e) => {
    const name = e.target.value;
    if (!name || name === 'default') return;
    applySavedFilter(name);
  };

  // Pagination bounds
  document.getElementById('audit-page-size').onchange = (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    applyFilters();
  };

  document.getElementById('btn-audit-prev').onclick = () => {
    if (currentPage > 1) {
      currentPage--;
      applyFilters();
    }
  };

  document.getElementById('btn-audit-next').onclick = () => {
    const totalItems = getFilteredLogs().length;
    const maxPage = Math.ceil(totalItems / pageSize) || 1;
    if (currentPage < maxPage) {
      currentPage++;
      applyFilters();
    }
  };

  // Global search binder
  if (onSearch) window.removeEventListener('aegis-search',onSearch)
  onSearch = (e) => {
    const input = document.getElementById('audit-filter-search');
    if (input) {
      input.value = e.detail;
      appliedFilters.search = e.detail;
      currentPage = 1;
      applyFilters();
    }
  }
  window.addEventListener('aegis-search',onSearch)
}

let onSearch
function applyFilters(){
  const records=getFilteredLogs()
  const start=(currentPage-1)*pageSize
  const body=document.getElementById('audit-table-body')
  if(!body)return
  renderFilterChips()
  body.replaceChildren()
  for(const log of records.slice(start,start+pageSize)){
    const row=body.insertRow()
    const values=[new Date(log.timestamp).toLocaleString('en-GB'),log.username,log.action,log.entityType,log.entityId,log.ipAddress,log.details]
    const headers=['Timestamp','Operator','Action','Category','Record','IP address','Details']
    values.forEach((value,index)=>{
      const cell=row.insertCell()
      cell.dataset.label=headers[index]
      if(index===2){
        const badge=document.createElement('span')
        badge.className='badge '+actionBadge(log.action)
        badge.textContent=String(value).replaceAll('_',' ').toLowerCase()
        cell.append(badge)
      }else cell.textContent=value||'—'
    })
  }
  if(!records.length){
    const cell=body.insertRow().insertCell()
    cell.colSpan=7
    cell.textContent='No audit records match your filters.'
  }
  document.getElementById('audit-count-badge').textContent=records.length+(records.length===1?' entry':' entries')
  document.getElementById('audit-page-start').textContent=records.length?start+1:0
  document.getElementById('audit-page-end').textContent=Math.min(start+pageSize,records.length)
  document.getElementById('audit-page-total').textContent=records.length
  document.getElementById('btn-audit-prev').disabled=currentPage<=1
  document.getElementById('btn-audit-next').disabled=start+pageSize>=records.length
}
function filterKey(){
  return JSON.stringify(['auditFilters',document.getElementById('tenant-selector').value,document.getElementById('user-display-name').textContent])
}
function savedFilters(){
  try {return new Map(JSON.parse(sessionStorage.getItem(filterKey())||'[]'))}catch{return new Map()}
}
function renderSavedFiltersSelect(){
  const select=document.getElementById('audit-saved-filters')
  select.replaceChildren(new Option('Saved filters','default'))
  for(const name of savedFilters().keys()) select.add(new Option(name,name))
}
function saveCurrentFilter(){
  const name=prompt('Save these filters for this tab as')?.trim()
  if(!name||name==='default')return
  const saved=savedFilters()
  if(saved.has(name)&&!confirm('Replace this saved filter?'))return
  saved.set(name,appliedFilters)
  sessionStorage.setItem(filterKey(),JSON.stringify([...saved]))
  renderSavedFiltersSelect()
  document.getElementById('audit-saved-filters').value=name
}
function deleteSelectedFilter(){
  const name=document.getElementById('audit-saved-filters').value
  if(name==='default'||!confirm('Remove this saved filter?'))return
  const saved=savedFilters()
  saved.delete(name)
  sessionStorage.setItem(filterKey(),JSON.stringify([...saved]))
  renderSavedFiltersSelect()
}
function applySavedFilter(name){
  const filter=savedFilters().get(name)
  if(!filter)return
  appliedFilters=filter
  for(const key of ['user','action','entity','search'])document.getElementById('audit-filter-'+key).value=filter[key]
  currentPage=1
  applyFilters()
}

async function fetchAuditTrail() {
  try {
    localLogs = await apiCall('/api/audit');
    
    // Sort chronologically by timestamp desc (newest first for security display)
    localLogs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    populateFilterDropdowns();
    applyFilters();
  } catch (err) {
    const cell=document.querySelector('#audit-table-body td')
    if(cell)cell.textContent='Audit history unavailable. Check permissions or try again.'
  }
}

function populateFilterDropdowns() {
  const users = [...new Set(localLogs.map(l => l.username).filter(Boolean))].sort();
  const entities = [...new Set(localLogs.map(l => l.entityType).filter(Boolean))].sort();

  const userSelect = document.getElementById('audit-filter-user');
  const entitySelect = document.getElementById('audit-filter-entity');

  if (userSelect) {
    userSelect.innerHTML = '<option value="all">All Users</option>' + 
      users.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
  }

  if (entitySelect) {
    entitySelect.innerHTML = '<option value="all">All Categories</option>' + 
      entities.map(e => `<option value="${esc(e)}">${esc(e.toUpperCase())}</option>`).join('');
  }
}

function renderFilterChips() {
  const container = document.getElementById('filter-chips-container');
  if (!container) return;

  let chips = [];

  if (appliedFilters.search) {
    chips.push({ key: 'search', label: `Search: "${appliedFilters.search}"` });
  }
  if (appliedFilters.user !== 'all') {
    chips.push({ key: 'user', label: `User: ${appliedFilters.user}` });
  }
  if (appliedFilters.action !== 'all') {
    chips.push({ key: 'action', label: `Action: ${appliedFilters.action}` });
  }
  if (appliedFilters.entity !== 'all') {
    chips.push({ key: 'entity', label: `Category: ${appliedFilters.entity.toUpperCase()}` });
  }

  if (chips.length === 0) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = chips.map(chip => `
    <span class="badge badge-neutral" style="display:flex; align-items:center; gap:var(--space-2); padding:var(--space-1) var(--space-3); font-size:var(--text-xs); border-radius:var(--radius-full);">
      ${esc(chip.label)}
      <span class="chip-clear" data-key="${chip.key}" style="cursor:pointer; font-weight:700; opacity:0.6; transition:var(--ease-default);">✕</span>
    </span>
  `).join('') + `<button id="btn-clear-all-filters" class="btn btn-sm btn-ghost" style="padding:0 var(--space-2); height:22px; font-size:var(--text-xs); color:hsl(var(--color-primary-400));">Clear all</button>`;

  // Clear single chip
  container.querySelectorAll('.chip-clear').forEach(btn => {
    btn.onclick = () => {
      const key = btn.dataset.key;
      appliedFilters[key] = key === 'search' ? '' : 'all';

      // Update actual DOM elements
      if (key === 'search') document.getElementById('audit-filter-search').value = '';
      else if (key === 'user') document.getElementById('audit-filter-user').value = 'all';
      else if (key === 'action') document.getElementById('audit-filter-action').value = 'all';
      else if (key === 'entity') document.getElementById('audit-filter-entity').value = 'all';

      currentPage = 1;
      applyFilters();
    };
  });

  // Clear all button
  const clearAll = document.getElementById('btn-clear-all-filters');
  if (clearAll) {
    clearAll.onclick = () => {
      appliedFilters = { search: '', action: 'all', user: 'all', entity: 'all' };
      document.getElementById('audit-filter-search').value = '';
      document.getElementById('audit-filter-user').value = 'all';
      document.getElementById('audit-filter-action').value = 'all';
      document.getElementById('audit-filter-entity').value = 'all';
      currentPage = 1;
      applyFilters();
    };
  }
}

function actionBadge(action) {
  const a = (action || '').toUpperCase();
  if (a.includes('DELETE') || a.includes('VOID') || a.includes('TAMPER')) return 'badge-danger';
  if (a.includes('CREATE') || a.includes('APPROVE') || a.includes('REGISTER')) return 'badge-success';
  if (a.includes('LOGIN') || a.includes('MFA') || a.includes('LOGOUT')) return 'badge-warning';
  return 'badge-info';
}

function getFilteredLogs() {
  const query = (appliedFilters.search || '').toLowerCase();
  const user = appliedFilters.user;
  const action = appliedFilters.action;
  const entity = appliedFilters.entity;

  return localLogs.filter(log => {
    const matchesSearch = (log.username || '').toLowerCase().includes(query) || 
                          (log.action || '').toLowerCase().includes(query) || 
                          (log.details || '').toLowerCase().includes(query) ||
                          (log.ipAddress || '').toLowerCase().includes(query) ||
                          (log.id || '').toLowerCase().includes(query);
                          
    const matchesUser = user === 'all' || log.username === user;
    
    let matchesAction = true;
    if (action !== 'all') {
      if (action === 'LOGIN') {
        matchesAction = log.action === 'LOGIN' || log.action === 'LOGOUT';
      } else {
        matchesAction = (log.action || '').includes(action);
      }
    }

    const matchesEntity = entity === 'all' || log.entityType === entity;

    return matchesSearch && matchesUser && matchesAction && matchesEntity;
  });
}

async function runCryptographicVerification() {
  const drawer = document.getElementById('global-drawer');
  const title = document.getElementById('drawer-title');
  const body = document.getElementById('drawer-body');

  title.textContent = "Audit chain verification";
  body.innerHTML = `
    <div style="text-align:center; padding:var(--space-8) 0;">
      <div style="font-size:var(--text-3xl); margin-bottom:var(--space-4);">🔒</div>
      <h4>Requesting Security Verification...</h4>
      <p class="muted" style="margin-top:var(--space-2); max-width:280px; margin-left:auto; margin-right:auto;">Checking record hashes and their links in chronological order…</p>
      <div class="skeleton-shimmer" style="height:8px; width:80%; margin:24px auto 0; border-radius:var(--radius-full);"></div>
    </div>
  `;
  drawer.classList.add('active');

  try {
    const report = await apiCall('/api/audit/verify', 'POST');
    
    if (report.verified) {
      body.innerHTML = `
        <div style="background:hsla(var(--color-success-500), 0.08); border:1px solid hsla(var(--color-success-500), 0.3); border-radius:var(--radius-lg); padding:var(--space-4); margin-bottom:var(--space-6); display:flex; align-items:flex-start; gap:var(--space-4);">
          <div style="font-size:24px; color:hsl(var(--color-success-500)); line-height:1;">✓</div>
          <div>
            <h4 style="color:hsl(var(--color-success-500)); margin-bottom:var(--space-1);">Verification Passed Successfully</h4>
            <p class="muted" style="font-size:var(--text-sm);">No mismatches found in the stored audit chain.</p>
          </div>
        </div>

        <div class="card" style="padding:var(--space-4); margin-bottom:var(--space-6);">
          <h4 style="margin-bottom:var(--space-4);">Cryptographic Summary</h4>
          <div style="display:flex; flex-direction:column; gap:var(--space-3); font-size:var(--text-sm);">
            <div style="display:flex; justify-content:space-between;">
              <span class="muted">Integrity Signature:</span>
              <span style="color:hsl(var(--color-success-500)); font-weight:600;">ACTIVE / VERIFIED</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span class="muted">Total Verified Blocks:</span>
              <strong>${report.totalLogsVerified}</strong>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span class="muted">Tampered Records Detected:</span>
              <strong>${report.tamperedCount}</strong>
            </div>
          </div>
        </div>

        <h4 style="margin-bottom:var(--space-3);">Chained Verification Log</h4>
        <div style="max-height:280px; overflow-y:auto; border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); font-size:var(--text-xs); font-family:var(--font-mono); background:hsl(var(--color-bg-surface));">
          ${(report.details || []).map(d => `
            <div style="padding:var(--space-2) var(--space-3); border-bottom:1px solid hsl(var(--color-border-subtle)); display:flex; justify-content:space-between; align-items:center;">
              <div>
                <span class="muted">Block #${d.index}:</span>
                <strong>${esc(d.action)}</strong>
              </div>
              <span class="badge badge-success" style="font-size:10px; padding:2px 6px;">OK</span>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      body.innerHTML = `
        <div style="background:hsla(var(--color-danger-500), 0.08); border:1px solid hsla(var(--color-danger-500), 0.3); border-radius:var(--radius-lg); padding:var(--space-4); margin-bottom:var(--space-6); display:flex; align-items:flex-start; gap:var(--space-4);">
          <div style="font-size:24px; color:hsl(var(--color-danger-500)); line-height:1;">⚠️</div>
          <div>
            <h4 style="color:hsl(var(--color-danger-500)); margin-bottom:var(--space-1);">Audit chain mismatch</h4>
            <p class="muted" style="font-size:var(--text-sm);">At least one stored record or link differs from the computed hash. Review the records below.</p>
          </div>
        </div>

        <div class="card" style="padding:var(--space-4); margin-bottom:var(--space-6);">
          <h4 style="margin-bottom:var(--space-4);">Corruption Report</h4>
          <div style="display:flex; flex-direction:column; gap:var(--space-3); font-size:var(--text-sm);">
            <div style="display:flex; justify-content:space-between;">
              <span class="muted">Integrity Signature:</span>
              <span style="color:hsl(var(--color-danger-500)); font-weight:600;">MUTATED / BROKEN</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span class="muted">Total Verified Blocks:</span>
              <strong>${report.totalLogsVerified}</strong>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span class="muted">Corrupted/Tampered Blocks:</span>
              <strong style="color:hsl(var(--color-danger-500));">${report.tamperedCount}</strong>
            </div>
          </div>
        </div>

        <h4 style="margin-bottom:var(--space-3);">Tampered Blocks Ledger</h4>
        <div style="max-height:280px; overflow-y:auto; border:1px solid hsl(var(--color-border-default)); border-radius:var(--radius-md); font-size:var(--text-xs); font-family:var(--font-mono); background:hsl(var(--color-bg-surface));">
          ${(report.details || []).map(d => {
            const isTampered = d.status === 'TAMPERED';
            return `
              <div style="padding:var(--space-2) var(--space-3); border-bottom:1px solid hsl(var(--color-border-subtle)); background: ${isTampered ? 'hsla(var(--color-danger-500), 0.05)' : 'none'};">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <div>
                    <span class="muted">Block #${d.index}:</span>
                    <strong>${esc(d.action)}</strong>
                  </div>
                  <span class="badge ${isTampered ? 'badge-danger' : 'badge-success'}" style="font-size:10px; padding:2px 6px;">${d.status}</span>
                </div>
                ${isTampered ? `<div style="color:hsl(var(--color-danger-500)); margin-top:4px; font-size:10px; line-height:1.3;">Reason: ${esc(d.reason)}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }
  } catch (err) {
    console.error("Cryptographic verification crashed:", err);
    body.innerHTML = `
      <div style="background:hsla(var(--color-danger-500), 0.08); border:1px solid hsla(var(--color-danger-500), 0.3); border-radius:var(--radius-lg); padding:var(--space-4); color:hsl(var(--color-danger-500));">
        Failed to fetch verification report. Only Admins and Super-Admins have cryptographic audit trail clearance.
      </div>
    `;
  }
}

function csvQuote(val) {
  const s = String(val ?? '').replace(/^([=+@\-\t\r])/, "'$1");
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportAuditLogsCSV() {
  if (localLogs.length === 0) return;
  
  const headers = ["Timestamp", "Operator", "Action", "Category", "Record", "IP address", "Log Details"];
  const rows = getFilteredLogs().map(item => [
    csvQuote(item.timestamp),
    csvQuote(item.username),
    csvQuote(item.action),
    csvQuote(item.entityType || ''),
    csvQuote(item.entityId || ''),
    csvQuote(item.ipAddress || ''),
    csvQuote(item.details || '')
  ]);
  
  const csvContent = "data:text/csv;charset=utf-8," 
    + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
  const encodedUri = csvContent.replace(/,(.*)$/s, (_,csv)=>','+encodeURIComponent(csv));
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `security_audit_logs_${new Date().toISOString().substring(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}
