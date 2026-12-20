// AegisERP Main Client Coordinator & State Orchestrator
// Upgraded: Native IndexedDB offline queuing, multi-factor challenge renders, session controls.

// ========================================================
// 1. INDEXEDDB OFFLINE BUFFER ENGINE
// ========================================================
const DB_NAME = 'aegis_idb';
const STORE_NAME = 'offline_tx';

function initIDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
}

export async function getIDBQueue() {
  const db = await initIDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
  });
}

export async function addToIDBQueue(item) {
  const db = await initIDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(item);
    req.onsuccess = () => resolve(true);
  });
}

export async function removeFromIDBQueue(id) {
  const db = await initIDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
  });
}

// ========================================================
// 2. STATE STORE & EVENT BUS
// ========================================================
export const store = {
  state: {
    token: localStorage.getItem('aegis_token') || '',
    username: localStorage.getItem('aegis_username') || '',
    role: localStorage.getItem('aegis_role') || '',
    tenantId: localStorage.getItem('aegis_tenant') || '',
    tenants: JSON.parse(localStorage.getItem('aegis_tenants') || '[]'),
    isOnline: navigator.onLine,
    activeView: 'dashboard',
    offlineQueue: []
  },
  
  listeners: [],
  
  subscribe(callback) {
    this.listeners.push(callback);
  },
  
  setState(nextState) {
    this.state = { ...this.state, ...nextState };
    
    // Save selective states
    if (this.state.token) {
      localStorage.setItem('aegis_token', this.state.token);
      localStorage.setItem('aegis_username', this.state.username);
      localStorage.setItem('aegis_role', this.state.role);
      localStorage.setItem('aegis_tenant', this.state.tenantId);
      localStorage.setItem('aegis_tenants', JSON.stringify(this.state.tenants));
    } else {
      localStorage.removeItem('aegis_token');
      localStorage.removeItem('aegis_username');
      localStorage.removeItem('aegis_role');
      localStorage.removeItem('aegis_tenant');
      localStorage.removeItem('aegis_tenants');
    }
    
    this.listeners.forEach(fn => fn(this.state));
  }
};

// ========================================================
// 3. SECURE API & OFFLINE SYNC ENGINE
// ========================================================
export async function apiCall(endpoint, method = 'GET', body = null) {
  if (!store.state.isOnline && endpoint === '/api/operations') throw new Error('Reconnect before using operations.')
  // If offline and request mutates database, buffer it into IndexedDB
  if (!store.state.isOnline && method !== 'GET' && !endpoint.includes('/api/auth/')) {
    const queueItem = {
      id: 'tx-' + Math.random().toString(36).substr(2, 9),
      endpoint,
      method,
      body,
      timestamp: new Date().toISOString()
    };
    
    await addToIDBQueue(queueItem);
    const queue = await getIDBQueue();
    store.setState({ offlineQueue: queue });
    
    showToast(`Offline Mode: Action buffered in IndexedDB store.`, 'warning');
    renderSyncBanner();
    return { _offline: true, ...body };
  }
  
  const headers = {
    'Content-Type': 'application/json'
  };
  
  if (store.state.token) {
    headers['Authorization'] = `Bearer ${store.state.token}`;
  }
  
  const options = {
    method,
    headers
  };
  
  if (body) {
    options.body = JSON.stringify(body);
  }
  
  try {
    const response = await fetch(endpoint, options);
    
    // Handle simulated MFA Challenge
    if (response.status === 202) {
      return await response.json(); // returns challenge details
    }
    
    if (response.status === 401 && !endpoint.includes('/api/auth/')) {
      // Session expired
      store.setState({ token: '', username: '', role: '', tenantId: '', tenants: [] });
      checkAuthDisplay();
      throw new Error("Session expired. Please re-authenticate.");
    }
    
    if (!response.ok) {
      const errData = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(errData.error || "API transaction failed.");
    }
    
    return await response.json().catch(() => ({ success: true }));
  } catch (error) {
    console.error(`API Call failed: ${endpoint}`, error);
    showToast(error.message, 'danger');
    throw error;
  }
}

// Global UI Toast Notifications
export function showToast(message, type = 'success') {
  // Map old type names to new token names
  const typeMap = { success: 'success', warning: 'warning', danger: 'danger', info: 'info' };
  const resolvedType = typeMap[type] || 'info';

  let toastContainer = document.getElementById('toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast--${resolvedType}`;
  toast.setAttribute('role', 'status');
  toast.textContent = message;

  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(20px)';
    toast.style.transition = 'opacity 0.28s ease, transform 0.28s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Sync Banner UI helper
function renderSyncBanner() {
  const banner = document.getElementById('offline-sync-banner');
  const countSpan = document.getElementById('offline-pending-count');
  
  if (store.state.offlineQueue.length > 0) {
    banner.style.display = 'flex';
    countSpan.textContent = store.state.offlineQueue.length;
  } else {
    banner.style.display = 'none';
  }
}

// Background Sync Trigger
export async function syncOfflineTransactions() {
  const queue = await getIDBQueue();
  if (queue.length === 0) return;
  
  showToast("Re-establishing link. Synchronizing records...", "info");
  const remaining = [];
  
  for (const item of queue) {
    try {
      // Conflict Resolution check for updates
      if (item.method === 'PUT') {
        const serverVer = await fetch(item.endpoint, {
          headers: { 'Authorization': `Bearer ${store.state.token}` }
        }).then(r => r.json()).catch(() => null);
        
        if (serverVer && serverVer.updatedAt && new Date(serverVer.updatedAt) > new Date(item.timestamp)) {
          const resolve = await openConflictPanel(serverVer, item.body);
          if (resolve === 'server') {
            await removeFromIDBQueue(item.id);
            continue;
          }
        }
      }
      
      await apiCall(item.endpoint, item.method, item.body);
      await removeFromIDBQueue(item.id);
    } catch (err) {
      console.error("Sync error: ", err);
      remaining.push(item);
    }
  }
  
  const updatedQueue = await getIDBQueue();
  store.setState({ offlineQueue: updatedQueue });
  renderSyncBanner();
  
  if (updatedQueue.length === 0) {
    showToast("Synchronization complete. State matched.", "success");
  } else if (updatedQueue.length < queue.length) {
    showToast(`Sync completed partially. ${updatedQueue.length} items still pending.`, "warning");
  } else {
    showToast("Sync failed. Check network availability or record validation.", "danger");
  }
  router();
}

function openConflictPanel(serverData, clientData) {
  return new Promise((resolve) => {
    const drawer = document.getElementById('global-drawer');
    const title = document.getElementById('drawer-title');
    const body = document.getElementById('drawer-body');
    
    title.textContent = "Data Conflict Resolution";
    body.innerHTML = `
      <p style="margin-bottom:16px; font-size:13px; color:hsl(var(--text-secondary));">
        We detected concurrent changes. Select the correct record to reconcile.
      </p>
      
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:24px;">
        <div class="card" style="padding:16px; border-color:hsl(var(--success));">
          <h4 style="color:#34d399; margin-bottom:10px;">Server Version</h4>
          <pre style="font-size:11px; overflow-x:auto;">${JSON.stringify(serverData, null, 2)}</pre>
          <button id="btn-reconcile-server" class="btn btn-primary" style="width:100%; margin-top:16px; font-size:12px;">Accept Server</button>
        </div>
        
        <div class="card" style="padding:16px; border-color:hsl(var(--warning));">
          <h4 style="color:#fbbf24; margin-bottom:10px;">Your Offline Edit</h4>
          <pre style="font-size:11px; overflow-x:auto;">${JSON.stringify(clientData, null, 2)}</pre>
          <button id="btn-reconcile-client" class="btn btn-outline" style="width:100%; margin-top:16px; font-size:12px; border-color:#fbbf24; color:#fbbf24;">Overwrite Server</button>
        </div>
      </div>
    `;
    
    drawer.classList.add('active');
    
    document.getElementById('btn-reconcile-server').onclick = () => {
      drawer.classList.remove('active');
      resolve('server');
    };
    
    document.getElementById('btn-reconcile-client').onclick = () => {
      drawer.classList.remove('active');
      resolve('client');
    };
  });
}

// ========================================================
// 4. LAZY VIEW ROUTING ENGINE
// ========================================================
const routes = {
  dashboard: () => import('./modules/dashboard.js'),
  operations: () => import('./modules/operations.js'),
  inventory: () => import('./modules/inventory.js'),
  hr: () => import('./modules/hr.js'),
  finance: () => import('./modules/finance.js'),
  assets: () => import('./modules/assets.js'),
  audit: () => import('./modules/audit.js'),
  settings: () => import('./modules/settings.js'),
  crm: () => import('./modules/crm.js'),
  vendors: () => import('./modules/vendors.js')
};

async function router() {
  if (!store.state.token) {
    checkAuthDisplay();
    return;
  }
  
  const defaultLanding = localStorage.getItem('aegis_default_landing') || 'dashboard';
  let hash = window.location.hash || ('#/' + defaultLanding);
  let view = hash.substring(2);
  
  if (!routes[view]) {
    view = defaultLanding;
    window.location.hash = '#/' + defaultLanding;
  }
  
  store.setState({ activeView: view });
  
  document.getElementById('global-search').value=''
  // Highlight correct navigation sidebar item
  document.querySelectorAll('.nav-item').forEach(item => {
    if (item.dataset.view === view) {
      item.querySelector('a').setAttribute('aria-current','page');
      item.classList.add('active');
    } else {
      item.querySelector('a').removeAttribute('aria-current');
      item.classList.remove('active');
    }
  });
  
  const viewport = document.getElementById('app-content');
  viewport.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:var(--gap-lg);">
      <div class="skeleton" style="height:36px;width:280px;border-radius:var(--radius-md);"></div>
      <div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:var(--gap-lg);">
        <div class="skeleton" style="height:100px;border-radius:var(--radius-lg);"></div>
        <div class="skeleton" style="height:100px;border-radius:var(--radius-lg);"></div>
        <div class="skeleton" style="height:100px;border-radius:var(--radius-lg);"></div>
        <div class="skeleton" style="height:100px;border-radius:var(--radius-lg);"></div>
      </div>
      <div class="skeleton" style="height:260px;border-radius:var(--radius-lg);"></div>
    </div>
  `;
  
  try {
    const module = await routes[view]();
    viewport.innerHTML = '';
    await module.render(viewport);
    if (typeof module.init === 'function') {
      await module.init();
    }
  } catch (err) {
    console.error(`Failed to route: ${view}`, err);
    viewport.innerHTML = `
      <div class="card" style="text-align:center; padding:48px;">
        <h3 style="color:hsl(var(--danger)); margin-bottom:12px;">Failed to Load Module</h3>
        <p style="color:hsl(var(--text-secondary)); font-size:14px;">${err.message}</p>
      </div>
    `;
  }
}

// ========================================================
// 5. AUTHENTICATION & LOGIN WORKFLOW CONTROLLER
// ========================================================
function checkAuthDisplay() {
  const appRoot = document.getElementById('app-root');
  const authRoot = document.getElementById('auth-root');

  if (store.state.token) {
    appRoot.style.display = 'flex';
    authRoot.style.display = 'none';

    const initial = (store.state.username || 'A').substring(0, 1).toUpperCase();

    // Sidebar user
    const sidebarName = document.getElementById('user-display-name');
    const sidebarRole = document.getElementById('user-display-role');
    const sidebarAvatar = document.getElementById('user-avatar-initial');
    if (sidebarName) sidebarName.textContent = store.state.username;
    if (sidebarRole) sidebarRole.textContent = store.state.role;
    if (sidebarAvatar) sidebarAvatar.textContent = initial;

    // Topbar user (separate elements)
    const topbarName = document.getElementById('user-display-name-topbar');
    const topbarRole = document.getElementById('user-display-role-topbar');
    const topbarAvatar = document.getElementById('user-avatar-initial-topbar');
    if (topbarName) topbarName.textContent = store.state.username;
    if (topbarRole) topbarRole.textContent = store.state.role;
    if (topbarAvatar) topbarAvatar.textContent = initial;

    // Tenant selector
    const selector = document.getElementById('tenant-selector');
    if (selector) {
      selector.innerHTML = store.state.tenants.map(t =>
        `<option value="${t}" ${t === store.state.tenantId ? 'selected' : ''}>${t}</option>`
      ).join('');
    }
  } else {
    appRoot.style.display = 'none';
    authRoot.style.display = 'flex';
  }
}

// Form logins handler with simulated TOTP MFA Support
document.getElementById('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const alertEl = document.getElementById('auth-error-alert');
  alertEl.style.display = 'none';
  
  const username = document.getElementById('login-username').value;
  const password = document.getElementById('login-password').value;
  
  try {
    const data = await apiCall('/api/auth/login', 'POST', { username, password });
    
    if (data.mfaRequired) {
      // Prompt MFA view instead
      renderMfaChallengeView(data.mfaToken);
      return;
    }
    
    store.setState({
      token: data.token,
      username: data.username,
      role: data.role,
      tenantId: data.tenantId,
      tenants: data.tenants
    });
    showToast("Authenticated successfully. Access Granted.", "success");
    checkAuthDisplay();
    router();
  } catch (err) {
    alertEl.textContent = err.message || "Invalid credentials.";
    alertEl.style.display = 'block';
  }
});

function renderMfaChallengeView(mfaToken) {
  const card = document.querySelector('.auth-card');
  card.innerHTML = `
    <div style="text-align: center; margin-bottom: 32px;" class="fade-in">
      <div class="brand-icon" style="margin: 0 auto 16px auto; width:48px; height:48px; font-size:24px;">Æ</div>
      <h2 style="font-size: 24px; margin-bottom: 6px;">Multi-Factor Authentication</h2>
      <p style="color: hsl(var(--text-secondary)); font-size:13px;">Enter the 6-digit TOTP verification code from your device.</p>
      <div class="badge badge-warning" style="margin-top:10px; font-size:11px;">Simulated Code: <strong>123456</strong></div>
    </div>
    
    <div id="mfa-error-alert" class="badge badge-danger" style="display:none; width:100%; padding:10px; margin-bottom:20px; border-radius:var(--radius-md);">
      Invalid verification code.
    </div>
    
    <form id="form-mfa-verify">
      <div class="form-group">
        <label for="mfa-code">Verification Code</label>
        <input type="text" id="mfa-code" class="form-control" placeholder="123456" maxlength="6" required style="letter-spacing:1em; text-align:center; font-size:20px; font-weight:700;" />
      </div>
      
      <button type="submit" class="btn btn-primary" style="width: 100%; margin-top: 12px; padding: 12px;">
        Verify Identity
      </button>
    </form>
  `;

  document.getElementById('form-mfa-verify').onsubmit = async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('mfa-error-alert');
    alertEl.style.display = 'none';
    
    const code = document.getElementById('mfa-code').value;
    
    try {
      const data = await apiCall('/api/auth/mfa', 'POST', { mfaToken, code });
      store.setState({
        token: data.token,
        username: data.username,
        role: data.role,
        tenantId: data.tenantId,
        tenants: data.tenants
      });
      showToast("MFA verified. Session opened.", "success");
      
      // Reload standard page shell
      window.location.reload();
    } catch (err) {
      alertEl.textContent = err.message || "Invalid verification code.";
      alertEl.style.display = 'block';
    }
  };
}

// Logout handler
document.getElementById('btn-logout').addEventListener('click', async () => {
  await apiCall('/api/auth/logout', 'POST').catch(() => null);
  store.setState({ token: '', username: '', role: '', tenantId: '', tenants: [] });
  checkAuthDisplay();
  showToast("Logged out successfully.", "success");
});

// Tenant Switcher handler
document.getElementById('tenant-selector').addEventListener('change', async (e) => {
  const tenantId = e.target.value;
  try {
    await apiCall('/api/auth/switch-tenant', 'POST', { tenantId });
    store.setState({ tenantId });
    showToast(`Switched active workspace tenant to ${tenantId}`, "success");
    router();
  } catch (err) {
    e.target.value = store.state.tenantId;
  }
});

// Drawer close — button
document.getElementById('btn-close-drawer').onclick = () => {
  document.getElementById('global-drawer').classList.remove('active');
};

// ── Keyboard Shortcuts & Command Palette Orchestrator ──
const commandPaletteItems = [
  { text: 'Go to Dashboard', shortcut: 'go dashboard', action: () => { window.location.hash = '#/dashboard'; } },
  { text: 'Go to Inventory', shortcut: 'go inventory', action: () => { window.location.hash = '#/inventory'; } },
  { text: 'Go to CRM Customers', shortcut: 'go crm', action: () => { window.location.hash = '#/crm'; } },
  { text: 'Go to Supply Vendors', shortcut: 'go vendors', action: () => { window.location.hash = '#/vendors'; } },
  { text: 'Go to Finance & Billing', shortcut: 'go finance', action: () => { window.location.hash = '#/finance'; } },
  { text: 'Go to Asset Management', shortcut: 'go assets', action: () => { window.location.hash = '#/assets'; } },
  { text: 'Go to HR & Attendance', shortcut: 'go hr', action: () => { window.location.hash = '#/hr'; } },
  { text: 'Go to Audit Logs', shortcut: 'go audit', action: () => { window.location.hash = '#/audit'; } },
  { text: 'Go to Settings', shortcut: 'go settings', action: () => { window.location.hash = '#/settings'; } },
  { text: 'Verify Security Chain', shortcut: 'verify chain', action: () => { window.location.hash = '#/audit'; setTimeout(() => { const btn = document.getElementById('btn-verify-chain'); if (btn) btn.click(); }, 300); } },
  { text: 'Set Density: Compact', shortcut: 'density compact', action: () => { document.body.dataset.density = 'compact'; localStorage.setItem('aegis_density', 'compact'); showToast('Density updated: compact', 'success'); } },
  { text: 'Set Density: Comfortable', shortcut: 'density comfortable', action: () => { delete document.body.dataset.density; localStorage.removeItem('aegis_density'); showToast('Density updated: comfortable', 'success'); } }
];

export function renderPaletteSuggestions(query) {
  const suggestionsBox = document.getElementById('palette-suggestions');
  if (!suggestionsBox) return;
  const normalizedQuery = query.toLowerCase().trim();
  
  const filtered = commandPaletteItems.filter(item => 
    item.text.toLowerCase().includes(normalizedQuery) || 
    item.shortcut.toLowerCase().includes(normalizedQuery)
  );
  
  suggestionsBox.innerHTML = filtered.map((item, index) => `
    <div class="palette-item" data-index="${index}" style="padding:10px 14px; cursor:pointer; font-size:13px; font-weight:600; border-radius:var(--radius-sm); display:flex; justify-content:space-between; align-items:center; transition: background 0.15s ease;"
         onmouseover="this.style.background='hsl(var(--color-bg-base))'"
         onmouseout="this.style.background='transparent'">
      <span style="color:hsl(var(--text-primary));">${item.text}</span>
      <span style="font-size:11px; color:hsl(var(--color-primary-400)); background:hsl(var(--color-bg-base)); padding:2px 6px; border-radius:var(--radius-sm); font-weight:bold;">${item.shortcut}</span>
    </div>
  `).join('');
  
  if (filtered.length === 0) {
    suggestionsBox.innerHTML = `<div style="padding:14px; text-align:center; font-size:12px; color:hsl(var(--text-secondary));">No commands found</div>`;
  } else {
    const elements = suggestionsBox.querySelectorAll('.palette-item');
    elements.forEach((el, index) => {
      el.onclick = () => {
        filtered[index].action();
        document.getElementById('command-palette').classList.remove('active');
      };
    });
  }
}

// Bind input keys
document.getElementById('palette-input').addEventListener('input', (e) => {
  renderPaletteSuggestions(e.target.value);
});

document.getElementById('palette-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const query = e.target.value.toLowerCase().trim();
    const item = commandPaletteItems.find(item => 
      item.shortcut === query || item.text.toLowerCase() === query
    ) || commandPaletteItems.filter(item => 
      item.text.toLowerCase().includes(query) || 
      item.shortcut.toLowerCase().includes(query)
    )[0];
    
    if (item) {
      item.action();
      document.getElementById('command-palette').classList.remove('active');
    }
  }
});

// Close buttons for modals
document.getElementById('btn-close-shortcuts').onclick = () => {
  document.getElementById('shortcut-legend-modal').classList.remove('active');
};
document.getElementById('btn-close-palette').onclick = () => {
  document.getElementById('command-palette').classList.remove('active');
};

document.addEventListener('keydown', (e) => {
  // 1. ESC to dismiss all active modals/drawers
  if (e.key === 'Escape') {
    document.getElementById('global-drawer').classList.remove('active');
    document.getElementById('shortcut-legend-modal').classList.remove('active');
    document.getElementById('command-palette').classList.remove('active');
  }
  
  const activeEl = document.activeElement;
  const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable);
  if (isTyping && e.key !== 'Escape' && !(e.ctrlKey && e.key === 'k') && !(e.metaKey && e.key === 'k')) {
    return;
  }
  
  // 2. Ctrl+K or Cmd+K to toggle Command Palette
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    const cp = document.getElementById('command-palette');
    cp.classList.toggle('active');
    if (cp.classList.contains('active')) {
      const input = document.getElementById('palette-input');
      input.value = '';
      input.focus();
      renderPaletteSuggestions('');
    }
  }
  
  // 3. "/" to focus global search
  if (e.key === '/') {
    e.preventDefault();
    const search = document.getElementById('global-search');
    if (search) {
      search.focus();
      search.select();
    }
  }
  
  // 4. "?" to open Shortcut Legend Modal
  if (e.key === '?' || (e.shiftKey && e.key === '?')) {
    e.preventDefault();
    document.getElementById('shortcut-legend-modal').classList.add('active');
  }
});

// Drawer overlays click to close
document.getElementById('global-drawer').addEventListener('click', (e) => {
  if (e.target === document.getElementById('global-drawer')) {
    document.getElementById('global-drawer').classList.remove('active');
  }
});

document.getElementById('shortcut-legend-modal').onclick = (e) => {
  if (e.target === document.getElementById('shortcut-legend-modal')) {
    document.getElementById('shortcut-legend-modal').classList.remove('active');
  }
};

document.getElementById('command-palette').onclick = (e) => {
  if (e.target === document.getElementById('command-palette')) {
    document.getElementById('command-palette').classList.remove('active');
  }
};

// Global search quick-filtering event
document.getElementById('global-search').addEventListener('input', (e) => {
  const text = e.target.value.toLowerCase();
  window.dispatchEvent(new CustomEvent('aegis-search', { detail: text }));
});

// Network status listeners
window.addEventListener('online', () => {
  store.setState({ isOnline: true });
  document.getElementById('connection-status-badge').className = 'badge badge-success';
  document.getElementById('connection-status-badge').textContent = 'Online';
  showToast("Connection re-established. Online operations enabled.", "success");
  syncOfflineTransactions();
});

window.addEventListener('offline', () => {
  store.setState({ isOnline: false });
  document.getElementById('connection-status-badge').className = 'badge badge-warning';
  document.getElementById('connection-status-badge').textContent = 'Offline';
  showToast("Connection lost. Operating in secure offline buffer.", "warning");
  renderSyncBanner();
});

document.getElementById('btn-sync-now').onclick = () => {
  syncOfflineTransactions();
};

// Route hash listener
window.addEventListener('hashchange', router);

// Initialize boot IndexedDB loading
getIDBQueue().then(queue => {
  store.setState({ offlineQueue: queue });
  renderSyncBanner();
});

// Restore density preference on boot
const savedDensity = localStorage.getItem('aegis_density');
if (savedDensity === 'compact') document.body.dataset.density = 'compact';

// Boot sequence init
checkAuthDisplay();
if (store.state.token) {
  router();
}

const navToggle=document.getElementById('nav-toggle')
const sidebar=document.getElementById('app-sidebar')
const dismiss=document.getElementById('nav-dismiss')
function drawer(open) {
  sidebar.classList.toggle('mobile-open',open)
  navToggle.setAttribute('aria-expanded',String(open))
  dismiss.hidden=!open
  document.querySelector('.main-wrapper').inert=open
  if(open)sidebar.querySelector('.nav-item.active a')?.focus()
  else navToggle.focus()
}
navToggle.onclick=()=>drawer(true)
dismiss.onclick=()=>drawer(false)
sidebar.addEventListener('click',e=>{if(e.target.closest('a')&&!dismiss.hidden)drawer(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dismiss.hidden)drawer(false)})
matchMedia('(max-width:768px)').addEventListener('change',()=>{if(!dismiss.hidden)drawer(false)})
