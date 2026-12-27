// ── Helper ────────────────────────────────────────────────────
function api(method, url, body = null) {
    const opts = {method, headers: {'Content-Type': 'application/json'}};
    if (body) opts.body = JSON.stringify(body);
    return fetch(url, opts).then(r => r.json());
}

// ── Sidebar Toggle ───────────────────────────────────────────
function toggleSidebar() {
    const sidebar = document.getElementById('appSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (!sidebar) return;

    if (window.innerWidth < 992) {
        sidebar.classList.toggle('mobile-open');
        overlay.classList.toggle('show');
    } else {
        sidebar.classList.toggle('collapsed');
        localStorage.setItem('sidebarCollapsed', sidebar.classList.contains('collapsed') ? '1' : '0');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('appSidebar');
    if (sidebar && localStorage.getItem('sidebarCollapsed') === '1' && window.innerWidth >= 992) {
        sidebar.classList.add('collapsed');
    }
    loadSettingsPage();
});

// ── Global dropdown toggle handler ────────────────────────────
// Bootstrap's own event delegation for [data-bs-toggle="dropdown"] is silently
// swallowed by Tabler JS on this site. Wire it up manually: on every click,
// walk up to find a dropdown toggle and call Bootstrap's Dropdown.toggle().
// Works for static HTML + dynamically rendered rows (renderSites etc.).
document.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-bs-toggle="dropdown"]');
    if (!toggle || toggle.hasAttribute('data-manual-dropdown')) return;
    if (typeof bootstrap === 'undefined' || !bootstrap.Dropdown) return;
    e.preventDefault();
    e.stopPropagation();
    bootstrap.Dropdown.getOrCreateInstance(toggle).toggle();
}, true); // capture phase — fire before any other listener

// ── Toast Notifications ──────────────────────────────────────
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) { alert(message); return; }

    const icons = {
        success: 'bi-check-circle-fill',
        error: 'bi-exclamation-circle-fill',
        warning: 'bi-exclamation-triangle-fill',
        info: 'bi-info-circle-fill'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-custom toast-${type}`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `
        <div class="toast-body">
            <i class="bi ${icons[type] || icons.info} toast-icon"></i>
            <span>${message}</span>
            <button type="button" class="btn-close btn-close-sm ms-auto" data-bs-dismiss="toast"></button>
        </div>
    `;
    container.appendChild(toast);

    const bsToast = new bootstrap.Toast(toast, { delay: type === 'error' ? 6000 : 3500 });
    bsToast.show();
    toast.addEventListener('hidden.bs.toast', () => toast.remove());
}

// ── Settings Page ────────────────────────────────────────────
function loadSettingsPage() {
    if (!document.getElementById('anthropicApiKeyInput')) return;
    // Only load on settings page
    const isSettings = window.location.search.includes('page=settings');
    if (!isSettings) return;
    loadAnthropicKey();
    loadGeminiKey();
    loadRapidIndexerKey();
    loadIndexSettings();
    loadCronToken();
    loadContentSettings();
    loadGscSettings();
}

async function loadContentSettings() {
    try {
        const r1 = await api('GET', 'api/settings.php?key=ai_model');
        if (r1.value) {
            const el = document.getElementById('settingsAiModel');
            if (el) el.value = r1.value;
        }
        const r2 = await api('GET', 'api/settings.php?key=default_lang');
        if (r2.value) {
            const el = document.getElementById('settingsDefaultLang');
            if (el) el.value = r2.value;
        }
        const r3 = await api('GET', 'api/settings.php?key=ai_effort');
        const effortEl = document.getElementById('settingsAiEffort');
        if (effortEl) effortEl.value = r3.value || 'medium';
        const r4 = await api('GET', 'api/settings.php?key=serp_enabled');
        const serpEl = document.getElementById('settingsSerpEnabled');
        if (serpEl) serpEl.checked = r4.value !== '0';
        const r5 = await api('GET', 'api/settings.php?key=auto_publish_batch');
        const batchEl = document.getElementById('settingsAutoPublishBatch');
        if (batchEl) batchEl.checked = r5.value !== '0';
        const r6 = await api('GET', 'api/settings.php?key=auto_publish_backdate');
        const bdEl = document.getElementById('settingsBackdate');
        if (bdEl) bdEl.checked = r6.value !== '0';
        const r7 = await api('GET', 'api/settings.php?key=auto_publish_backdate_hours');
        const bdhEl = document.getElementById('settingsBackdateHours');
        if (bdhEl) bdhEl.value = r7.value || '12';
        const s = await api('GET', 'api/senuto-settings.php');
        const emailEl = document.getElementById('senutoEmail');
        if (emailEl) {
            emailEl.value = s.email || '';
            document.getElementById('senutoStatus').textContent = s.has_password
                ? 'Skonfigurowane' + (s.token_expires ? ', token do ' + s.token_expires.slice(0, 10) : '')
                : 'Nieskonfigurowane';
        }
    } catch (e) {}
}

async function saveSenutoSettings() {
    const email = document.getElementById('senutoEmail').value.trim();
    const password = document.getElementById('senutoPassword').value;
    const status = document.getElementById('senutoStatus');
    status.textContent = 'Zapisuję i testuję...';
    try {
        const r = await api('POST', 'api/senuto-settings.php', { email, password });
        document.getElementById('senutoPassword').value = '';
        status.textContent = r.error || r.message;
        status.className = 'small ' + (r.ok ? 'text-success' : 'text-danger');
    } catch (e) {
        status.textContent = 'Błąd: ' + e.message;
        status.className = 'small text-danger';
    }
}

async function testSenutoConnection() {
    const status = document.getElementById('senutoStatus');
    status.textContent = 'Testuję...';
    try {
        const r = await api('POST', 'api/senuto-settings.php', { action: 'test' });
        status.textContent = r.error || r.message;
        status.className = 'small ' + (r.ok ? 'text-success' : 'text-danger');
    } catch (e) {
        status.textContent = 'Błąd: ' + e.message;
        status.className = 'small text-danger';
    }
}

async function saveContentSettings() {
    const model = document.getElementById('settingsAiModel')?.value;
    const lang = document.getElementById('settingsDefaultLang')?.value;
    try {
        if (model) await api('POST', 'api/settings.php', { key: 'ai_model', value: model });
        if (lang) await api('POST', 'api/settings.php', { key: 'default_lang', value: lang });
        const effort = document.getElementById('settingsAiEffort')?.value;
        if (effort) await api('POST', 'api/settings.php', { key: 'ai_effort', value: effort });
        const serpEl = document.getElementById('settingsSerpEnabled');
        if (serpEl) await api('POST', 'api/settings.php', { key: 'serp_enabled', value: serpEl.checked ? '1' : '0' });
        const batchEl = document.getElementById('settingsAutoPublishBatch');
        if (batchEl) await api('POST', 'api/settings.php', { key: 'auto_publish_batch', value: batchEl.checked ? '1' : '0' });
        const bdEl = document.getElementById('settingsBackdate');
        if (bdEl) await api('POST', 'api/settings.php', { key: 'auto_publish_backdate', value: bdEl.checked ? '1' : '0' });
        const bdhEl = document.getElementById('settingsBackdateHours');
        if (bdhEl) {
            const h = Math.max(1, Math.min(23, parseInt(bdhEl.value, 10) || 12));
            await api('POST', 'api/settings.php', { key: 'auto_publish_backdate_hours', value: String(h) });
        }
        showToast('Ustawienia zapisane', 'success');
    } catch (e) {
        showToast('Blad zapisu: ' + e.message, 'error');
    }
}

// ── Sites (Dashboard) ────────────────────────────────────────
let sitesData = [];

let sitesSortField = 'name';
let sitesSortAsc = true;

let gscDashboardData = null;

function loadSites() {
    api('GET', 'api/sites.php').then(sites => {
        sitesData = sites;
        buildCategoryFilter();
        buildClientFilter();
        updateDashboardSummary();
        updateDashboardGscFromSites();
        filterSites();
        checkGscConnected();
        loadDashboardStats();
    });
}

async function checkGscConnected() {
    try {
        const data = await api('GET', 'api/gsc-auth.php?action=status');
        if (data.connected) {
            const btn = document.getElementById('refreshGscBtn');
            if (btn) btn.style.display = '';
        }
        if (data.revoked) showGscRevokedBanner(data.revoked_at);
    } catch(e) {}
}

function showGscRevokedBanner(revokedAt) {
    if (document.getElementById('gscRevokedBanner')) return;
    const container = document.querySelector('.content-container') || document.body;
    const banner = document.createElement('div');
    banner.id = 'gscRevokedBanner';
    banner.className = 'alert alert-danger d-flex align-items-center justify-content-between mb-3';
    banner.innerHTML = `
        <div>
            <i class="bi bi-exclamation-triangle-fill me-2"></i>
            <strong>Token Google Search Console został odwołany.</strong>
            Dane GSC nie są aktualizowane od ${revokedAt || '—'}. Połącz ponownie aby odblokować dane.
        </div>
        <a href="index.php?page=settings" class="btn btn-sm btn-danger">
            <i class="bi bi-arrow-repeat"></i> Przejdź do Ustawień
        </a>
    `;
    container.insertBefore(banner, container.firstChild);
}

function updateDashboardSummary() {
    const el = document.getElementById('dashboardSummary');
    if (!el) return;
    el.style.display = '';

    const totalSites = sitesData.length;
    const totalPosts = sitesData.reduce((sum, s) => sum + (parseInt(s.post_count) || 0), 0);
    const totalLinks = sitesData.reduce((sum, s) => sum + (parseInt(s.link_count) || 0), 0);
    const errors = sitesData.filter(s => {
        if (!s.last_status_check) return false;
        const httpBad = !(s.http_status >= 200 && s.http_status < 400);
        return httpBad || !s.api_ok;
    }).length;

    document.getElementById('sumSites').textContent = totalSites;
    document.getElementById('sumPosts').textContent = totalPosts;
    document.getElementById('sumLinks').textContent = totalLinks;
    document.getElementById('sumErrors').textContent = errors;

    const errCard = document.getElementById('sumErrorsCard');
    if (errCard) {
        const card = errCard.querySelector('.card') || errCard.querySelector('.stat-card');
        if (card) {
            card.style.boxShadow = errors > 0 ? '0 0 0 2px rgba(239,68,68,0.5)' : '';
        }
    }
}

function updateDashboardGscFromSites() {
    // Check if any site has GSC data (stored in sites table by CRON/refresh)
    const hasGsc = sitesData.some(s => s.gsc_clicks !== null && s.gsc_clicks !== undefined);
    if (!hasGsc) return;

    gscDashboardData = true; // Flag to show GSC columns

    // Show GSC cards and refresh button
    const clicksCard = document.getElementById('gscClicksCard');
    const impCard = document.getElementById('gscImpressionsCard');
    const kwCard = document.getElementById('gscKeywordsCard');
    const refreshBtn = document.getElementById('refreshGscBtn');
    if (clicksCard) clicksCard.style.display = '';
    if (impCard) impCard.style.display = '';
    if (kwCard) kwCard.style.display = '';
    if (refreshBtn) refreshBtn.style.display = '';

    // Calculate totals from sitesData (already loaded from sites.php)
    let totalClicks = 0, totalImpressions = 0, totalKeywords = 0;
    // Strony z błędem GSC (np. utrata uprawnień) mają nieaktualne liczby — nie wliczamy ich do sum
    const gscOk = sitesData.filter(s => !s.gsc_error);
    gscOk.forEach(s => {
        totalClicks += parseInt(s.gsc_clicks) || 0;
        totalImpressions += parseInt(s.gsc_impressions) || 0;
        totalKeywords += parseInt(s.gsc_keywords_count) || 0;
    });

    document.getElementById('sumGscClicks').textContent = formatNumber(totalClicks);
    document.getElementById('sumGscImpressions').textContent = formatNumber(totalImpressions);
    document.getElementById('sumGscKeywords').textContent = formatNumber(totalKeywords);

    // Calculate weighted average changes
    let clicksChange = 0, impChange = 0;
    if (totalClicks > 0) {
        gscOk.forEach(s => {
            const c = parseInt(s.gsc_clicks) || 0;
            clicksChange += (parseFloat(s.gsc_clicks_change) || 0) * c;
        });
        clicksChange /= totalClicks;
    }
    if (totalImpressions > 0) {
        gscOk.forEach(s => {
            const i = parseInt(s.gsc_impressions) || 0;
            impChange += (parseFloat(s.gsc_impressions_change) || 0) * i;
        });
        impChange /= totalImpressions;
    }

    const clicksChg = document.getElementById('sumGscClicksChange');
    const impChg = document.getElementById('sumGscImpressionsChange');
    if (clicksChg) clicksChg.innerHTML = formatChange(clicksChange);
    if (impChg) impChg.innerHTML = formatChange(impChange);

    // Show GSC columns in table
    document.querySelectorAll('.gsc-col').forEach(el => el.style.display = '');
}

async function refreshDashboardGsc() {
    const btn = document.getElementById('refreshGscBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Odświeżam...'; }
    try {
        await api('GET', 'api/gsc-data.php?action=refresh');
        // Reload sites data (now includes updated GSC columns)
        const sites = await api('GET', 'api/sites.php');
        sitesData = sites;
        updateDashboardSummary();
        updateDashboardGscFromSites();
        filterSites();
        showToast('Dane GSC odświeżone', 'success');
    } catch (e) {
        showToast('Błąd odświeżania GSC: ' + e.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-graph-up"></i> Odśwież GSC'; }
    }
}

function formatNumber(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return n.toString();
}

// Tabler-style trend indicator: bold % + tiny SVG arrow icon
function formatChange(pct) {
    if (pct === null || pct === undefined) return '';
    const cls = pct > 0 ? 'text-green' : pct < 0 ? 'text-red' : 'text-secondary';
    const ti = pct > 0 ? 'ti-trending-up' : pct < 0 ? 'ti-trending-down' : 'ti-minus';
    const rounded = Math.round(Math.abs(pct));
    return `<span class="${cls} d-inline-flex align-items-center lh-1 ms-1"><strong>${rounded}%</strong> <i class="ti ${ti} ms-1"></i></span>`;
}

function sortSites(field) {
    if (sitesSortField === field) {
        sitesSortAsc = !sitesSortAsc;
    } else {
        sitesSortField = field;
        sitesSortAsc = true;
    }
    // Update sort indicators
    document.querySelectorAll('#sitesTable th.sortable i').forEach(icon => {
        icon.className = 'bi bi-chevron-expand small';
    });
    const th = document.querySelector(`#sitesTable th[data-sort="${field}"]`);
    if (th) {
        th.querySelector('i').className = sitesSortAsc ? 'bi bi-chevron-up small' : 'bi bi-chevron-down small';
    }
    filterSites();
}

function renderSites(sites) {
    const tbody = document.getElementById('sitesBody');
    if (!tbody) return;

    const colSpan = gscDashboardData ? 9 : 7;
    if (sites.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${colSpan}" class="text-center text-secondary py-4">Brak stron. Dodaj pierwszą stronę.</td></tr>`;
        return;
    }

    // Show last status check timestamp (take the most recent across all sites)
    let latestCheck = '';
    sites.forEach(s => {
        if (s.last_status_check && s.last_status_check > latestCheck) latestCheck = s.last_status_check;
    });
    const statusText = latestCheck ? `Statusy stron odświeżone: ${formatDateLocal(latestCheck)}` : 'Statusy stron: nigdy nie odświeżane';
    const checkEl = document.getElementById('lastStatusCheck');
    if (checkEl) checkEl.textContent = statusText;
    const welcomeStatus = document.getElementById('welcomeStatusInfo');
    if (welcomeStatus) welcomeStatus.innerHTML = '<i class="ti ti-refresh me-1"></i>' + statusText;

    tbody.innerHTML = sites.map((s, i) => {
        const postCount = s.post_count !== null && s.post_count !== undefined ? s.post_count : '-';

        // HTTP status LED
        const httpOk = s.http_status >= 200 && s.http_status < 400;
        const httpLed = s.last_status_check
            ? `<span class="status-led status-led-${httpOk ? 'ok' : 'error'}" title="HTTP ${s.http_status || '?'}"></span>`
            : '<span class="status-led status-led-unknown" title="Nie sprawdzono"></span>';

        // API status LED
        const apiLed = s.last_status_check
            ? `<span class="status-led status-led-${s.api_ok ? 'ok' : 'error'}" title="${s.api_ok ? 'API OK' : 'API Failed'}"></span>`
            : '<span class="status-led status-led-unknown" title="Nie sprawdzono"></span>';

        const hasError = s.last_status_check && (!httpOk || !s.api_ok);
        const rowClass = hasError ? 'class="table-danger"' : '';

        return `
        <tr data-id="${s.id}" ${rowClass}>
            <td class="text-secondary">${i + 1}</td>
            <td><a href="index.php?page=site-card&id=${s.id}" class="text-reset" title="Karta strony">${esc(s.name)}</a></td>
            <td class="text-secondary" id="posts-${s.id}">${postCount}</td>
            <td><a href="#" class="text-reset" onclick="goToLinks(${s.id}); return false;" title="Pokaż linki">${s.link_count || 0}</a></td>
            ${gscDashboardData ? `
            ${s.gsc_error ? `<td colspan="2" class="text-end text-nowrap gsc-col"><span class="badge bg-warning-lt" title="${esc(s.gsc_error)}${s.gsc_last_update ? ' — ostatnie dane: ' + esc(s.gsc_last_update.slice(0, 10)) : ''}"><i class="ti ti-alert-triangle me-1"></i>Brak dostępu do GSC od ${esc((s.gsc_error_since || '').slice(0, 10))}</span></td>` : `
            <td class="text-end text-nowrap gsc-col">${s.gsc_clicks != null ? formatNumber(s.gsc_clicks) : '-'} ${s.gsc_clicks_change != null ? formatChange(s.gsc_clicks_change) : ''}</td>
            <td class="text-end text-nowrap gsc-col">${s.gsc_impressions != null ? formatNumber(s.gsc_impressions) : '-'} ${s.gsc_impressions_change != null ? formatChange(s.gsc_impressions_change) : ''}</td>`}
            ` : ''}
            <td class="text-center" id="status-${s.id}">${httpLed}</td>
            <td class="text-center" id="api-${s.id}">${apiLed}</td>
            <td class="text-end">
                <div class="dropdown">
                    <button class="btn btn-sm btn-ghost-secondary" data-bs-toggle="dropdown" aria-expanded="false" data-bs-strategy="fixed" data-bs-boundary="viewport" title="Akcje">
                        <i class="ti ti-dots-vertical"></i>
                    </button>
                    <div class="dropdown-menu dropdown-menu-end">
                        <a class="dropdown-item" href="${esc(s.url)}" target="_blank" rel="noopener">
                            <i class="ti ti-external-link me-2"></i>Otwórz stronę
                        </a>
                        <button class="dropdown-item" type="button" onclick="goToPublish(${s.id})">
                            <i class="ti ti-send me-2"></i>Publikuj artykuł
                        </button>
                        <button class="dropdown-item" type="button" onclick="refreshSiteStatus(${s.id})">
                            <i class="ti ti-refresh me-2"></i>Odśwież status
                        </button>
                        <button class="dropdown-item" type="button" onclick="editSite(${s.id})">
                            <i class="ti ti-pencil me-2"></i>Edytuj
                        </button>
                        <div class="dropdown-divider"></div>
                        <button class="dropdown-item text-danger" type="button" onclick="deleteSite(${s.id}, '${esc(s.name)}')">
                            <i class="ti ti-trash me-2"></i>Usuń
                        </button>
                    </div>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function saveSite() {
    const editId = document.getElementById('siteEditId').value;
    const data = {
        name: document.getElementById('siteName').value.trim(),
        url: document.getElementById('siteUrl').value.trim(),
        username: document.getElementById('siteUsername').value.trim(),
        app_password: document.getElementById('siteAppPassword').value.trim(),
        categories: document.getElementById('siteCategories').value.trim(),
    };

    if (!data.name || !data.url || !data.username || !data.app_password) {
        showToast('Wypelnij wszystkie pola');
        return;
    }

    if (editId) {
        data.id = parseInt(editId);
        api('PUT', 'api/sites.php', data).then(r => {
            if (r.error) return showToast(r.error, 'error');
            bootstrap.Modal.getInstance(document.getElementById('addSiteModal')).hide();
            loadSites();
        });
    } else {
        api('POST', 'api/sites.php', data).then(r => {
            if (r.error) return showToast(r.error, 'error');
            bootstrap.Modal.getInstance(document.getElementById('addSiteModal')).hide();
            loadSites();
        });
    }
}

function editSite(id) {
    const site = sitesData.find(s => s.id === id);
    if (!site) return;

    document.getElementById('siteModalTitle').textContent = 'Edytuj strone';
    document.getElementById('siteEditId').value = id;
    document.getElementById('siteName').value = site.name;
    document.getElementById('siteUrl').value = site.url;
    document.getElementById('siteUsername').value = site.username;
    document.getElementById('siteAppPassword').value = site.app_password;
    document.getElementById('siteCategories').value = site.categories || '';

    new bootstrap.Modal(document.getElementById('addSiteModal')).show();
}

function deleteSite(id, name) {
    if (!confirm(`Usunac strone "${name}"?`)) return;
    api('DELETE', 'api/sites.php', {id}).then(r => {
        if (r.error) return showToast(r.error, 'error');
        loadSites();
    });
}

function goToOrderWithSite() {
    const siteId = document.getElementById('publishSiteSelect')?.value;
    if (!siteId) { showToast('Najpierw wybierz stronę'); return; }
    sessionStorage.setItem('orderSiteId', siteId);
    window.location.href = 'index.php?page=order';
}

function goToPublish(siteId) {
    sessionStorage.setItem('publishSiteId', siteId);
    window.location.href = 'index.php?page=publish';
}

function goToLinks(siteId) {
    sessionStorage.setItem('linksSiteId', siteId);
    window.location.href = 'index.php?page=links';
}

// ── Category Filter ──────────────────────────────────────────
function buildCategoryFilter() {
    const sel = document.getElementById('categoryFilter');
    if (!sel) return;
    const all = new Set();
    sitesData.forEach(s => {
        (s.categories || '').split(',').map(c => c.trim()).filter(c => c).forEach(c => all.add(c));
    });
    const current = sel.value;
    sel.innerHTML = '<option value="">Wszystkie kategorie</option>' +
        [...all].sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    sel.value = current;
}

function buildClientFilter() {
    const sel = document.getElementById('clientFilter');
    if (!sel) return;
    api('GET', 'api/clients.php').then(clients => {
        const current = sel.value;
        sel.innerHTML = '<option value="">Bez linku do...</option>' +
            clients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
        sel.value = current;
        initSearchableSelects();
    });
}

function filterSites() {
    const catSel = document.getElementById('categoryFilter');
    const clientSel = document.getElementById('clientFilter');
    const cat = catSel ? catSel.value : '';
    const clientId = clientSel ? clientSel.value : '';
    let filtered = [...sitesData];
    if (cat) {
        filtered = filtered.filter(s => {
            const cats = (s.categories || '').split(',').map(c => c.trim());
            return cats.includes(cat);
        });
    }
    if (clientId) {
        filtered = filtered.filter(s => {
            const linked = (s.linked_client_ids || '').split(',').filter(id => id);
            return !linked.includes(clientId);
        });
    }
    // Sort
    filtered.sort((a, b) => {
        let va = a[sitesSortField], vb = b[sitesSortField];
        if (sitesSortField === 'post_count' || sitesSortField === 'link_count' || sitesSortField === 'gsc_clicks' || sitesSortField === 'gsc_impressions') {
            va = parseInt(va) || 0;
            vb = parseInt(vb) || 0;
        } else {
            va = (va || '').toString().toLowerCase();
            vb = (vb || '').toString().toLowerCase();
        }
        if (va < vb) return sitesSortAsc ? -1 : 1;
        if (va > vb) return sitesSortAsc ? 1 : -1;
        return 0;
    });
    renderSites(filtered);
}

// Reset modal on close
document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('addSiteModal');
    if (modal) {
        modal.addEventListener('hidden.bs.modal', () => {
            document.getElementById('siteModalTitle').textContent = 'Dodaj strone';
            document.getElementById('siteEditId').value = '';
            document.getElementById('siteName').value = '';
            document.getElementById('siteUrl').value = '';
            document.getElementById('siteUsername').value = '';
            document.getElementById('siteAppPassword').value = '';
            document.getElementById('siteCategories').value = '';
        });
    }

    // Auto-load data based on page
    if (document.getElementById('siteCardContainer')) { loadSiteCard(); }
    // GSC report: do NOT auto-load, wait for user click
    if (document.getElementById('sitesBody')) { loadSites(); loadCronToken(); }
    if (document.getElementById('usersBody')) loadUsers();
    if (document.getElementById('profileUserId')) loadProfileStats();
    if (document.getElementById('linksOverviewBody')) {
        initLinksPage();
    } else if (document.getElementById('orderSiteSearch')) {
        initOrderPage();
    } else if (document.getElementById('xlsxFile')) {
        initImportPage();
    } else if (document.getElementById('publishSiteSelect')) {
        initPublishPage();
    }

    // Init searchable selects after a short delay to let options populate
    setTimeout(initSearchableSelects, 300);

    // Claude API status check
    checkClaudeApiStatus();
    setInterval(checkClaudeApiStatus, 120000); // refresh every 2 min
});

function checkClaudeApiStatus() {
    const led = document.getElementById('claudeStatusLed');
    const label = document.getElementById('claudeStatusLabel');
    const indicator = document.getElementById('claudeStatusIndicator');
    if (!led) return;

    fetch('api/claude-status.php')
        .then(r => r.json())
        .then(data => {
            led.className = 'status-led status-led-' + (data.status || 'unknown');
            if (label) label.textContent = data.status === 'ok' ? 'API OK' : (data.description || 'API');
            if (indicator) indicator.title = data.description || 'Status nieznany';
        })
        .catch(() => {
            led.className = 'status-led status-led-unknown';
            if (label) label.textContent = 'API ?';
            if (indicator) indicator.title = 'Nie udało się sprawdzić statusu';
        });
}

// ── Status Refresh ───────────────────────────────────────────
function refreshSiteStatus(siteId) {
    const postsCell = document.getElementById('posts-' + siteId);
    const statusCell = document.getElementById('status-' + siteId);
    const apiCell = document.getElementById('api-' + siteId);
    const btn = document.getElementById('refresh-btn-' + siteId);

    if (postsCell) postsCell.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
    if (statusCell) statusCell.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
    if (apiCell) apiCell.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
    if (btn) { btn.disabled = true; btn.querySelector('i').classList.add('spin'); }

    api('POST', 'api/status.php', {id: siteId}).then(r => {
        applyStatusResult(r);
    }).catch(() => {
        applyStatusResult({ id: siteId, http_status: 0, api_ok: false, post_count: null });
    });
}

async function refreshAllStatuses() {
    const BATCH = 10;

    // Show spinners on all sites
    sitesData.forEach(s => {
        const postsCell = document.getElementById('posts-' + s.id);
        const statusCell = document.getElementById('status-' + s.id);
        const apiCell = document.getElementById('api-' + s.id);
        const btn = document.getElementById('refresh-btn-' + s.id);
        if (postsCell) postsCell.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
        if (statusCell) statusCell.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
        if (apiCell) apiCell.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
        if (btn) { btn.disabled = true; btn.querySelector('i').classList.add('spin'); }
    });

    // Process in batches of BATCH concurrent single-site requests
    for (let i = 0; i < sitesData.length; i += BATCH) {
        const batch = sitesData.slice(i, i + BATCH);
        const promises = batch.map(s =>
            api('POST', 'api/status.php', { id: s.id })
                .then(r => applyStatusResult(r))
                .catch(() => applyStatusResult({ id: s.id, http_status: 0, api_ok: false, post_count: null }))
        );
        await Promise.all(promises);
    }

    // Refresh summary counts (incl. links total)
    updateDashboardSummary();
}

function applyStatusResult(r) {
    const postsCell = document.getElementById('posts-' + r.id);
    const statusCell = document.getElementById('status-' + r.id);
    const apiCell = document.getElementById('api-' + r.id);
    const btn = document.getElementById('refresh-btn-' + r.id);

    if (postsCell) {
        postsCell.textContent = r.post_count !== null ? r.post_count : '?';
    }
    if (statusCell) {
        const httpOk = r.http_status >= 200 && r.http_status < 400;
        statusCell.innerHTML = `<span class="status-led status-led-${httpOk ? 'ok' : 'error'}" title="HTTP ${r.http_status || '?'}"></span>`;
    }
    if (apiCell) {
        apiCell.innerHTML = `<span class="status-led status-led-${r.api_ok ? 'ok' : 'error'}" title="${r.api_ok ? 'API OK' : 'API Failed'}"></span>`;
    }
    if (btn) { btn.disabled = false; btn.querySelector('i')?.classList.remove('spin'); }

    // Update timestamp display
    const checkEl = document.getElementById('lastStatusCheck');
    if (checkEl) {
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        checkEl.textContent = `Statusy z: ${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    }

    // Update link count cell if returned
    if (r.link_count !== undefined) {
        const linkCell = document.querySelector(`tr[data-id="${r.id}"] td:nth-child(6) a`);
        if (linkCell) linkCell.textContent = r.link_count;
    }

    // Update sitesData cache
    const site = sitesData.find(s => s.id === r.id);
    if (site) {
        site.post_count = r.post_count;
        site.http_status = r.http_status;
        site.api_ok = r.api_ok;
        site.last_status_check = new Date().toISOString();
        if (r.link_count !== undefined) site.link_count = r.link_count;
    }
}

// ── Cron Token ──────────────────────────────────────────────
function loadCronToken() {
    api('GET', 'api/settings.php?key=cron_token').then(r => {
        const input = document.getElementById('cronTokenInput');
        if (input && r.value) {
            input.value = r.value;
            updateCronPreview(r.value);
        }
    }).catch(() => {});
}

function saveCronToken() {
    const token = document.getElementById('cronTokenInput').value.trim();
    if (!token) { showToast('Wpisz lub wygeneruj token'); return; }
    api('POST', 'api/settings.php', { key: 'cron_token', value: token }).then(() => {
        updateCronPreview(token);
        showToast('Token zapisany');
    });
}

function generateCronToken() {
    const arr = new Uint8Array(24);
    crypto.getRandomValues(arr);
    const token = Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    document.getElementById('cronTokenInput').value = token;
    updateCronPreview(token);
}

function updateCronPreview(token) {
    const el = document.getElementById('cronCommandPreview');
    if (!el) return;
    const base = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '');
    el.textContent = `0 23 * * * curl -s "${base}/api/cron-status.php?token=${token}"`;
    const elGsc = document.getElementById('cronGscCommandPreview');
    if (elGsc) {
        elGsc.textContent = `0 6 * * * curl -s "${base}/api/cron-gsc.php?token=${token}"`;
    }
}

// ── GSC Settings ────────────────────────────────────────────
async function loadGscSettings() {
    try {
        const [r1, r2, status] = await Promise.all([
            api('GET', 'api/settings.php?key=gsc_client_id'),
            api('GET', 'api/settings.php?key=gsc_client_secret'),
            api('GET', 'api/gsc-auth.php?action=status'),
        ]);
        const idEl = document.getElementById('gscClientId');
        const secretEl = document.getElementById('gscClientSecret');
        if (idEl) idEl.value = r1.value || '';
        if (secretEl && r2.value) secretEl.value = r2.value;

        updateGscStatus(status);
    } catch (e) {}
}

function updateGscStatus(status) {
    const statusEl = document.getElementById('gscStatus');
    const connectBtn = document.getElementById('gscConnectBtn');
    const disconnectBtn = document.getElementById('gscDisconnectBtn');
    if (!statusEl) return;

    if (status.connected) {
        statusEl.innerHTML = '<span class="text-success"><i class="bi bi-check-circle-fill"></i> Połączono z Google Search Console</span>';
        if (connectBtn) connectBtn.classList.add('d-none');
        if (disconnectBtn) disconnectBtn.classList.remove('d-none');
    } else if (status.configured) {
        statusEl.innerHTML = '<span class="text-warning"><i class="bi bi-exclamation-circle"></i> Skonfigurowano, ale nie połączono. Kliknij "Połącz z Google".</span>';
        if (connectBtn) connectBtn.classList.remove('d-none');
        if (disconnectBtn) disconnectBtn.classList.add('d-none');
    } else {
        statusEl.innerHTML = '<span class="text-muted"><i class="bi bi-info-circle"></i> Wpisz Client ID i Client Secret, aby rozpocząć.</span>';
        if (connectBtn) connectBtn.classList.remove('d-none');
        if (disconnectBtn) disconnectBtn.classList.add('d-none');
    }

    // Show success/error from redirect
    const params = new URLSearchParams(window.location.search);
    if (params.get('gsc_connected') === '1') {
        showToast('Połączono z Google Search Console!', 'success');
        window.history.replaceState({}, '', window.location.pathname + '?page=settings');
    }
    if (params.get('gsc_error')) {
        showToast('Błąd GSC: ' + params.get('gsc_error'), 'error');
        window.history.replaceState({}, '', window.location.pathname + '?page=settings');
    }
}

async function saveGscCredentials() {
    const clientId = document.getElementById('gscClientId')?.value.trim();
    const clientSecret = document.getElementById('gscClientSecret')?.value.trim();
    try {
        await api('POST', 'api/settings.php', { key: 'gsc_client_id', value: clientId || '' });
        await api('POST', 'api/settings.php', { key: 'gsc_client_secret', value: clientSecret || '' });
        showToast('Dane GSC zapisane', 'success');
        loadGscSettings();
    } catch (e) {
        showToast('Błąd zapisu: ' + e.message, 'error');
    }
}

async function connectGsc() {
    try {
        // Save credentials first
        const clientId = document.getElementById('gscClientId')?.value.trim();
        const clientSecret = document.getElementById('gscClientSecret')?.value.trim();
        if (!clientId || !clientSecret) {
            showToast('Wpisz Client ID i Client Secret', 'error');
            return;
        }
        await api('POST', 'api/settings.php', { key: 'gsc_client_id', value: clientId });
        await api('POST', 'api/settings.php', { key: 'gsc_client_secret', value: clientSecret });

        const r = await api('GET', 'api/gsc-auth.php?action=connect');
        if (r.auth_url) {
            window.location.href = r.auth_url;
        } else if (r.error) {
            showToast(r.error, 'error');
        }
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

async function disconnectGsc() {
    if (!confirm('Rozłączyć Google Search Console?')) return;
    try {
        await api('GET', 'api/gsc-auth.php?action=disconnect');
        showToast('Rozłączono GSC', 'success');
        loadGscSettings();
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

// ── Change Password (all sites) ──────────────────────────────
function changeAllPasswords() {
    const password = document.getElementById('newGlobalPassword').value;
    if (!password) return showToast('Wpisz nowe haslo');
    if (password.length < 6) return showToast('Haslo musi miec co najmniej 6 znakow');
    if (!confirm(`Zmieniac haslo na ${sitesData.length} stronach?`)) return;

    const log = document.getElementById('passwordChangeLog');
    const results = document.getElementById('passwordChangeResults');
    const btn = document.getElementById('btnChangeAllPasswords');

    log.innerHTML = '';
    results.classList.remove('d-none');
    btn.disabled = true;
    btn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Zmieniam...';

    let done = 0;
    const total = sitesData.length;

    sitesData.forEach(site => {
        api('POST', 'api/password.php', {site_id: site.id, password})
            .then(r => {
                const cls = r.success ? 'pw-log-ok' : 'pw-log-fail';
                const icon = r.success ? 'check-circle' : 'x-circle';
                const msg = r.success ? 'OK' : r.error;
                log.innerHTML += `<div class="${cls}"><i class="bi bi-${icon}"></i> <strong>${esc(r.site_name)}</strong> - ${esc(msg)}</div>`;
            })
            .catch(e => {
                log.innerHTML += `<div class="pw-log-fail"><i class="bi bi-x-circle"></i> <strong>${esc(site.name)}</strong> - Blad: ${esc(e.message)}</div>`;
            })
            .finally(() => {
                done++;
                if (done === total) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="bi bi-key"></i> Zmien haslo';
                }
            });
    });
}

function togglePasswordField(inputId, btn) {
    const input = document.getElementById(inputId);
    if (input.type === 'password') {
        input.type = 'text';
        btn.innerHTML = '<i class="bi bi-eye-slash"></i>';
    } else {
        input.type = 'password';
        btn.innerHTML = '<i class="bi bi-eye"></i>';
    }
}

function toggleTablePwd(spanId) {
    const span = document.getElementById(spanId);
    if (!span) return;
    const btn = span.nextElementSibling;
    if (span.dataset.visible === '0') {
        span.textContent = span.dataset.pw;
        span.dataset.visible = '1';
        btn.innerHTML = '<i class="bi bi-eye-slash small"></i>';
    } else {
        span.textContent = '••••••••';
        span.dataset.visible = '0';
        btn.innerHTML = '<i class="bi bi-eye small"></i>';
    }
}

// ── CSV Import / Export ──────────────────────────────────────
function importCsv(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';

    const reader = new FileReader();
    reader.onload = function(e) {
        const lines = e.target.result.split('\n').map(l => l.trim()).filter(l => l);
        if (lines.length < 2) return showToast('Plik CSV jest pusty');

        const header = lines[0].split(';');
        const required = ['name', 'url', 'username', 'app_password'];
        const optional = ['categories'];
        const indices = {};
        for (const col of required) {
            const idx = header.indexOf(col);
            if (idx === -1) return showToast(`Brak kolumny: ${col}\nWymagane: ${required.join(';')}`);
            indices[col] = idx;
        }
        for (const col of optional) {
            const idx = header.indexOf(col);
            if (idx !== -1) indices[col] = idx;
        }

        let imported = 0, skipped = 0;
        const promises = [];

        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(';');
            const data = {
                name: (cols[indices.name] || '').trim(),
                url: (cols[indices.url] || '').trim(),
                username: (cols[indices.username] || '').trim(),
                app_password: (cols[indices.app_password] || '').trim(),
            };
            if (indices.categories !== undefined) {
                data.categories = (cols[indices.categories] || '').trim();
            }

            if (!data.name || !data.url || !data.username || !data.app_password) {
                skipped++;
                continue;
            }

            promises.push(
                api('POST', 'api/sites.php', data).then(r => {
                    if (r.error) skipped++; else imported++;
                })
            );
        }

        Promise.all(promises).then(() => {
            showToast(`Zaimportowano: ${imported}\nPominieto: ${skipped}`);
            loadSites();
        });
    };
    reader.readAsText(file, 'UTF-8');
}

function exportCsv() {
    if (sitesData.length === 0) return showToast('Brak stron do eksportu');

    let csv = 'name;url;username;app_password;categories\n';
    sitesData.forEach(s => {
        csv += `${s.name};${s.url};${s.username};${s.app_password};${s.categories || ''}\n`;
    });

    const blob = new Blob(['\uFEFF' + csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wordpress_sites.csv';
    a.click();
    URL.revokeObjectURL(url);
}

// ── Users Management ─────────────────────────────────────────
function loadUsers() {
    api('GET', 'api/users.php').then(users => {
        const tbody = document.getElementById('usersBody');
        if (!tbody) return;

        tbody.innerHTML = users.map((u, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>${esc(u.username)}</td>
                <td>
                    <select class="form-select form-select-sm d-inline-block" style="width:110px"
                        onchange="changeRole(${u.id}, this.value)" ${users.filter(x => x.role === 'admin').length <= 1 && u.role === 'admin' ? 'disabled' : ''}>
                        <option value="worker" ${u.role === 'worker' ? 'selected' : ''}>worker</option>
                        <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option>
                    </select>
                </td>
                <td>${u.created_at}</td>
                <td>
                    <button class="btn btn-sm btn-outline-info me-1" onclick="viewUserStats(${u.id})" title="Statystyki">
                        <i class="bi bi-bar-chart"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-warning me-1" onclick="showResetPassword(${u.id}, '${esc(u.username)}')" title="Ustaw haslo">
                        <i class="bi bi-key"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteUser(${u.id}, '${esc(u.username)}')" title="Usun">
                        <i class="bi bi-trash"></i>
                    </button>
                </td>
            </tr>
        `).join('');
    });
}

function addUser() {
    const username = document.getElementById('newUserLogin').value.trim();
    const password = document.getElementById('newUserPassword').value;

    if (!username || !password) return showToast('Wypelnij login i haslo');

    api('POST', 'api/users.php', {username, password}).then(r => {
        if (r.error) return showToast(r.error, 'error');
        bootstrap.Modal.getInstance(document.getElementById('addUserModal')).hide();
        document.getElementById('newUserLogin').value = '';
        document.getElementById('newUserPassword').value = '';
        loadUsers();
    });
}

function deleteUser(id, name) {
    if (!confirm(`Usunac uzytkownika "${name}"?`)) return;
    api('DELETE', 'api/users.php', {id}).then(r => {
        if (r.error) return showToast(r.error, 'error');
        loadUsers();
    });
}

function changeRole(id, role) {
    api('PATCH', 'api/users.php', {id, action: 'change_role', role}).then(r => {
        if (r.error) { showToast(r.error, 'error'); loadUsers(); return; }
        loadUsers();
    });
}

function showResetPassword(id, username) {
    document.getElementById('resetPasswordUserId').value = id;
    document.getElementById('resetPasswordUser').textContent = username;
    document.getElementById('resetPasswordInput').value = '';
    new bootstrap.Modal(document.getElementById('resetPasswordModal')).show();
}

function confirmResetPassword() {
    const id = parseInt(document.getElementById('resetPasswordUserId').value);
    const password = document.getElementById('resetPasswordInput').value;
    if (!password) return showToast('Wpisz nowe haslo');
    api('PATCH', 'api/users.php', {id, action: 'reset_password', password}).then(r => {
        if (r.error) return showToast(r.error, 'error');
        bootstrap.Modal.getInstance(document.getElementById('resetPasswordModal')).hide();
        showToast('Haslo zostalo zmienione');
    });
}

function viewUserStats(userId) {
    window.location.href = 'index.php?page=profile&user_id=' + userId;
}

// ── Profile ─────────────────────────────────────────────────

function changeOwnPassword() {
    const current = document.getElementById('currentPassword').value;
    const newPw = document.getElementById('newPassword').value;
    const confirm = document.getElementById('confirmPassword').value;
    const msg = document.getElementById('passwordMsg');

    if (!current || !newPw) { msg.innerHTML = '<span class="text-danger">Wypelnij wszystkie pola</span>'; return; }
    if (newPw !== confirm) { msg.innerHTML = '<span class="text-danger">Hasla nie sa identyczne</span>'; return; }
    if (newPw.length < 4) { msg.innerHTML = '<span class="text-danger">Haslo musi miec co najmniej 4 znaki</span>'; return; }

    api('POST', 'api/profile.php', {action: 'change_password', current_password: current, new_password: newPw}).then(r => {
        if (r.error) { msg.innerHTML = `<span class="text-danger">${esc(r.error)}</span>`; return; }
        msg.innerHTML = '<span class="text-success">Haslo zmienione pomyslnie</span>';
        document.getElementById('currentPassword').value = '';
        document.getElementById('newPassword').value = '';
        document.getElementById('confirmPassword').value = '';
    });
}

let allProfilePublications = [];

function loadProfileStats() {
    const userId = document.getElementById('profileUserId')?.value;
    if (!userId) return;

    api('GET', `api/profile.php?user_id=${userId}`).then(data => {
        if (data.error) return;

        // Summary cards
        const summary = document.getElementById('profileSummary');
        if (summary && data.summary) {
            summary.style.display = '';
            document.getElementById('profileTotalPubs').textContent = data.summary.total_pubs;
            document.getElementById('profileTotalLinks').textContent = data.summary.total_linked;
            document.getElementById('profileTotalSites').textContent = data.summary.unique_sites;
            document.getElementById('profileTotalClients').textContent = data.summary.unique_clients;
        }

        // Activity chart (last 12 months bar chart)
        renderProfileActivityChart(data.monthly || []);

        // Top clients
        renderProfileTopClients(data.top_clients || []);

        // Top sites
        renderProfileTopSites(data.top_sites || []);

        // Monthly stats table
        const monthlyBody = document.getElementById('monthlyStatsBody');
        if (data.monthly.length === 0) {
            monthlyBody.innerHTML = '<tr><td colspan="3" class="text-center text-muted">Brak danych</td></tr>';
        } else {
            monthlyBody.innerHTML = data.monthly.map(m => `
                <tr>
                    <td class="small">${esc(m.month)}</td>
                    <td class="text-center">${m.total_articles}</td>
                    <td class="text-center">${m.articles_with_links}</td>
                </tr>
            `).join('');
        }

        // Publications list
        allProfilePublications = data.publications || [];
        renderProfilePublications(allProfilePublications);
    });
}

function renderProfileActivityChart(monthly) {
    const container = document.getElementById('profileActivityChart');
    if (!container) return;

    // Get last 12 months (fill gaps)
    const months = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = d.toISOString().substring(0, 7);
        const label = d.toLocaleDateString('pl', { month: 'short' });
        const found = monthly.find(m => m.month === key);
        months.push({ key, label, count: found ? parseInt(found.total_articles) : 0 });
    }

    const max = Math.max(...months.map(m => m.count), 1);

    // Build Y-axis ticks (0, 25%, 50%, 75%, max)
    const ticks = [0, Math.round(max * 0.25), Math.round(max * 0.5), Math.round(max * 0.75), max];
    const uniqueTicks = [...new Set(ticks)].sort((a, b) => b - a);

    const yAxis = uniqueTicks.map(t => {
        const bottom = (t / max) * 100;
        return `<div style="position:absolute;right:4px;bottom:${bottom}%;transform:translateY(50%);font-size:0.65rem;color:#999;line-height:1">${t}</div>`;
    }).join('');

    const yLines = uniqueTicks.map(t => {
        const bottom = (t / max) * 100;
        return `<div style="position:absolute;left:0;right:0;bottom:${bottom}%;border-bottom:1px solid #eee;pointer-events:none"></div>`;
    }).join('');

    const bars = months.map(m => {
        const pct = max > 0 ? (m.count / max) * 100 : 0;
        return `<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;height:100%">
            <div style="flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center">
                <div class="profile-chart-bar" style="height:${Math.max(pct, m.count > 0 ? 3 : 0)}%;width:70%;max-width:40px" title="${m.key}: ${m.count} artykułów"></div>
            </div>
            <span style="font-size:0.65rem;color:#999;margin-top:4px;white-space:nowrap">${m.label}</span>
        </div>`;
    }).join('');

    container.innerHTML = `
        <div style="position:relative;flex:1;display:flex;height:100%;margin-left:30px">
            <div style="position:absolute;left:-30px;top:0;bottom:20px;width:28px">${yAxis}</div>
            <div style="position:absolute;left:0;right:0;top:0;bottom:20px">${yLines}</div>
            <div style="display:flex;width:100%;gap:2px;align-items:stretch">${bars}</div>
        </div>`;
}

function renderProfileTopClients(clients) {
    const container = document.getElementById('profileTopClients');
    if (!container) return;

    if (!clients.length) {
        container.innerHTML = '<div class="text-secondary small text-center py-2">Brak danych</div>';
        return;
    }

    const max = clients[0]?.link_count || 1;
    container.innerHTML = clients.map(c => `
        <div class="d-flex align-items-center gap-2 mb-2">
            <span class="status-dot" style="background:${c.color || '#6c757d'}"></span>
            <span class="small flex-fill text-truncate text-body" title="${esc(c.domain)}">${esc(c.name)}</span>
            <div class="progress flex-grow-0" style="height:6px;width:80px">
                <div class="progress-bar" style="width:${(c.link_count / max) * 100}%;background:${c.color || 'var(--tblr-primary)'}"></div>
            </div>
            <strong class="text-body small" style="min-width:24px;text-align:right">${c.link_count}</strong>
        </div>
    `).join('');
}

function renderProfileTopSites(sites) {
    const container = document.getElementById('profileTopSites');
    if (!container) return;

    if (!sites.length) {
        container.innerHTML = '<div class="text-secondary small text-center py-2">Brak danych</div>';
        return;
    }

    const max = sites[0]?.pub_count || 1;
    container.innerHTML = sites.map(s => `
        <div class="d-flex align-items-center gap-2 mb-2">
            <i class="ti ti-world text-secondary"></i>
            <span class="small flex-fill text-truncate text-body" title="${esc(s.url)}">${esc(s.name)}</span>
            <div class="progress flex-grow-0" style="height:6px;width:80px">
                <div class="progress-bar bg-blue" style="width:${(s.pub_count / max) * 100}%"></div>
            </div>
            <strong class="text-body small" style="min-width:24px;text-align:right">${s.pub_count}</strong>
        </div>
    `).join('');
}

function renderProfilePublications(pubs) {
    const pubBody = document.getElementById('publicationsBody');
    if (pubs.length === 0) {
        pubBody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Brak publikacji</td></tr>';
    } else {
        pubBody.innerHTML = pubs.map(p => `
            <tr>
                <td>${esc(p.site_name)}</td>
                <td>${p.client_domain ? esc(p.client_domain) : '<span class="text-muted">-</span>'}</td>
                <td>
                    ${p.post_url ? `<a href="${esc(p.post_url)}" target="_blank" title="${esc(p.post_title)}">${esc(truncate(p.post_title || p.post_url, 60))}</a>` : esc(p.post_title)}
                </td>
                <td>${formatDate(p.created_at)}</td>
            </tr>
        `).join('');
    }
}

function filterProfilePublications() {
    const from = document.getElementById('profileDateFrom').value;
    const to = document.getElementById('profileDateTo').value;
    if (!from && !to) { renderProfilePublications(allProfilePublications); return; }

    const filtered = allProfilePublications.filter(p => {
        const date = (p.created_at || '').substring(0, 10);
        if (from && date < from) return false;
        if (to && date > to) return false;
        return true;
    });
    renderProfilePublications(filtered);
}

function clearProfileDateFilter() {
    document.getElementById('profileDateFrom').value = '';
    document.getElementById('profileDateTo').value = '';
    renderProfilePublications(allProfilePublications);
}

// ══════════════════════════════════════════════════════════════
// ── Publish / Import Articles ────────────────────────────────
// ══════════════════════════════════════════════════════════════

let articles = [];
let wpCategories = [];
let wpAuthors = [];
let publishedUrls = [];
let importPlan = [];
let categoryMap = {};

function initPublishPage() {
    // Load sites into dropdown
    api('GET', 'api/sites.php').then(sites => {
        sitesData = sites;
        const sel = document.getElementById('publishSiteSelect');
        sites.forEach(s => {
            sel.innerHTML += `<option value="${s.id}">${esc(s.name)} (${esc(s.url)})</option>`;
        });
        // Auto-select site if navigated from dashboard
        const preselected = sessionStorage.getItem('publishSiteId');
        if (preselected) {
            sel.value = preselected;
            sessionStorage.removeItem('publishSiteId');
            sel.dispatchEvent(new Event('change'));
        }
    });

    // Auto-load WP data when site changes, reset selections
    document.getElementById('publishSiteSelect').addEventListener('change', function() {
        wpCategories = [];
        wpAuthors = [];
        fillCategorySelect('bulkCategory', []);
        fillAuthorSelect('bulkAuthor', []);
        articles.forEach(a => { a.category_id = ''; a.author_id = ''; });
        renderArticles();
        document.getElementById('wpDataStatus').textContent = '';
        const orderBtn = document.getElementById('btnOrderSingleArticle');
        if (orderBtn) orderBtn.style.display = this.value ? '' : 'none';
        if (this.value) {
            loadWpData();
        }
    });

    // Reset manual article modal on close
    const modal = document.getElementById('manualArticleModal');
    if (modal) {
        modal.addEventListener('hidden.bs.modal', () => {
            document.getElementById('manualTitle').value = '';
            document.getElementById('manualContent').value = '';
            document.getElementById('manualImage').value = '';
            document.getElementById('manualImagePreview').innerHTML = '';
            manualImageData = '';
            manualImageFilename = '';
        });
    }
}

// ── Load WP categories & authors ─────────────────────────────
function loadWpData() {
    const siteId = document.getElementById('publishSiteSelect').value;
    if (!siteId) return showToast('Wybierz strone');

    const status = document.getElementById('wpDataStatus');
    status.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Laduje...';

    const catPromise = api('GET', `api/wp-data.php?site_id=${siteId}&type=categories`).catch(() => ({ error: 'Nie udalo sie pobrac kategorii' }));
    const authPromise = api('GET', `api/wp-data.php?site_id=${siteId}&type=authors`).catch(() => ({ error: 'Nie udalo sie pobrac autorow' }));

    Promise.all([catPromise, authPromise]).then(([cats, auths]) => {
        const warnings = [];

        if (cats.error) {
            wpCategories = [];
            warnings.push('Kategorie: ' + cats.error);
        } else {
            wpCategories = cats;
        }

        if (auths.error) {
            wpAuthors = [];
            warnings.push('Autorzy: ' + auths.error);
        } else {
            wpAuthors = auths;
        }

        fillCategorySelect('bulkCategory', wpCategories);
        fillAuthorSelect('bulkAuthor', wpAuthors);
        renderArticles();

        if (warnings.length === 2) {
            status.innerHTML = `<i class="bi bi-x-circle text-danger"></i> ${warnings.join('; ')}`;
        } else if (warnings.length === 1) {
            status.innerHTML = `<i class="bi bi-exclamation-triangle text-warning"></i> Czesciowo zaladowano. ${warnings[0]}`;
        } else {
            status.innerHTML = `<i class="bi bi-check-circle text-success"></i> Zaladowano ${cats.length} kategorii, ${auths.length} autorow`;
        }

        // If on import page, update category mapping
        if (document.getElementById('categoryMapping') && importPlan.length > 0) {
            matchCategories();
        }
    });
}

function fillCategorySelect(id, cats) {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="">--</option>' + cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

function fillAuthorSelect(id, auths) {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="">--</option>' + auths.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
}

// ── Add articles ─────────────────────────────────────────────
let manualImageData = '';
let manualImageFilename = '';

async function generateManualImage() {
    const title = document.getElementById('manualTitle').value.trim();
    if (!title) return showToast('Wpisz najpierw tytul');
    const preview = document.getElementById('manualImagePreview');
    preview.innerHTML = '<i class="bi bi-arrow-clockwise spin text-primary"></i> <span class="small">Generuje obrazek...</span>';
    try {
        const r = await api('POST', 'api/gemini-generate.php', { title });
        if (r.error) { preview.innerHTML = `<span class="text-danger small">${esc(r.error)}</span>`; return; }
        manualImageData = r.image_data;
        manualImageFilename = r.image_filename;
        preview.innerHTML = `<img src="data:image/jpeg;base64,${r.image_data}" class="img-thumbnail" style="max-height:120px"> <button class="btn btn-sm btn-outline-danger ms-2" onclick="manualImageData='';manualImageFilename='';this.parentElement.innerHTML=''"><i class="bi bi-x"></i></button>`;
    } catch (e) {
        preview.innerHTML = `<span class="text-danger small">Blad: ${esc(e.message)}</span>`;
    }
}

function addManualArticle() {
    const title = document.getElementById('manualTitle').value.trim();
    const content = document.getElementById('manualContent').value;
    const imageInput = document.getElementById('manualImage');

    if (!title) return showToast('Wpisz tytul');

    const article = {
        id: Date.now(),
        title,
        content,
        slug: titleToSlug(title),
        category_id: '',
        author_id: '',
        image_data: '',
        image_filename: '',
        publish_date: '',
        status: 'draft',
    };

    if (manualImageData) {
        article.image_data = manualImageData;
        article.image_filename = manualImageFilename;
        articles.push(article);
        renderArticles();
        bootstrap.Modal.getInstance(document.getElementById('manualArticleModal')).hide();
    } else if (imageInput.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            article.image_data = e.target.result.split(',')[1]; // strip data:... prefix
            article.image_filename = imageInput.files[0].name;
            articles.push(article);
            renderArticles();
            bootstrap.Modal.getInstance(document.getElementById('manualArticleModal')).hide();
        };
        reader.readAsDataURL(imageInput.files[0]);
    } else {
        articles.push(article);
        renderArticles();
        bootstrap.Modal.getInstance(document.getElementById('manualArticleModal')).hide();
    }
}

function uploadDocxFiles(input) {
    const files = Array.from(input.files);
    if (!files.length) return;
    input.value = '';

    const status = document.getElementById('articleCount');
    status.innerHTML = `<i class="bi bi-arrow-clockwise spin"></i> Przetwarzam ${files.length} plikow...`;

    let done = 0;
    files.forEach(file => {
        const formData = new FormData();
        formData.append('file', file);

        fetch('api/upload-docx.php', {method: 'POST', body: formData})
            .then(r => r.json())
            .then(r => {
                if (r.error) {
                    showToast(`Blad parsowania ${file.name}: ${r.error}`, 'error');
                } else {
                    articles.push({
                        id: Date.now() + Math.random(),
                        title: r.title,
                        content: r.html_body,
                        slug: titleToSlug(r.title),
                        category_id: '',
                        author_id: '',
                        image_data: '',
                        image_filename: '',
                        publish_date: '',
                        status: 'draft',
                    });
                }
            })
            .catch(e => showToast(`Blad uploadu ${file.name}: ${e.message}`, 'error'))
            .finally(() => {
                done++;
                if (done === files.length) {
                    renderArticles();
                    status.textContent = '';
                }
            });
    });
}

// ── Render articles table ────────────────────────────────────
function renderArticles() {
    const tbody = document.getElementById('articlesBody');
    if (!tbody) return;

    const count = document.getElementById('articleCount');
    if (count) count.textContent = articles.length > 0 ? `${articles.length} artykulow` : '';

    if (articles.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted">Brak artykulow. Wgraj DOCX lub dodaj recznie.</td></tr>';
        return;
    }

    const catOpts = wpCategories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    const authOpts = wpAuthors.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');

    tbody.innerHTML = articles.map((a, i) => `
        <tr>
            <td>${i + 1}</td>
            <td><input type="text" class="form-control form-control-sm" value="${esc(a.title)}" onchange="articles[${i}].title=this.value; articles[${i}].slug=titleToSlug(this.value)"></td>
            <td>
                <select class="form-select form-select-sm" onchange="articles[${i}].category_id=this.value">
                    <option value="">--</option>
                    ${catOpts}
                </select>
            </td>
            <td>
                <select class="form-select form-select-sm" onchange="articles[${i}].author_id=this.value">
                    <option value="">--</option>
                    ${authOpts}
                </select>
            </td>
            <td>
                ${a.image_filename
                    ? `<span class="text-success small"><i class="bi bi-image"></i> ${esc(a.image_filename)}</span>
                       <button class="btn btn-sm btn-outline-danger p-0 ms-1" onclick="removeArticleImage(${i})" title="Usun"><i class="bi bi-x"></i></button>`
                    : `<div class="d-flex gap-1"><input type="file" class="form-control form-control-sm" accept="image/*" onchange="setArticleImage(${i}, this)" style="max-width:110px">
                       <button class="btn btn-sm btn-outline-info" onclick="generateGeminiImage(${i})" title="Generuj AI"><i class="bi bi-stars"></i></button></div>`
                }
            </td>
            <td><input type="datetime-local" class="form-control form-control-sm" value="${a.publish_date}" onchange="articles[${i}].publish_date=this.value"></td>
            <td>
                <select class="form-select form-select-sm" onchange="articles[${i}].status=this.value">
                    <option value="draft" ${a.status==='draft'?'selected':''}>Szkic</option>
                    <option value="publish" ${a.status==='publish'?'selected':''}>Publikuj</option>
                </select>
            </td>
            <td>
                <button class="btn btn-sm btn-outline-danger" onclick="removeArticle(${i})" title="Usun">
                    <i class="bi bi-x"></i>
                </button>
            </td>
        </tr>
    `).join('');

    // Set selected values for category/author dropdowns
    articles.forEach((a, i) => {
        const row = tbody.children[i];
        if (a.category_id) row.querySelector('td:nth-child(3) select').value = a.category_id;
        if (a.author_id) row.querySelector('td:nth-child(4) select').value = a.author_id;
    });
}

function setArticleImage(index, input) {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        articles[index].image_data = e.target.result.split(',')[1];
        articles[index].image_filename = file.name;
        renderArticles();
    };
    reader.readAsDataURL(file);
}

function removeArticle(index) {
    articles.splice(index, 1);
    renderArticles();
}

function removeArticleImage(index) {
    articles[index].image_data = '';
    articles[index].image_filename = '';
    delete articles[index]._media_id;
    renderArticles();
}

function clearArticles() {
    if (articles.length && !confirm('Wyczysc cala liste artykulow?')) return;
    articles = [];
    publishedUrls = [];
    renderArticles();
    document.getElementById('publishReport').classList.add('d-none');
}

// ── Bulk operations ──────────────────────────────────────────
function setBulkCategory(val) {
    if (!val) return;
    articles.forEach(a => a.category_id = val);
    renderArticles();
}

function setBulkAuthor(val) {
    if (!val) return;
    articles.forEach(a => a.author_id = val);
    renderArticles();
}

function setBulkStatus(val) {
    articles.forEach(a => a.status = val);
    renderArticles();
}

function setRandomDates() {
    const fromStr = document.getElementById('randomDateFrom').value;
    const toStr = document.getElementById('randomDateTo').value;
    if (!fromStr || !toStr) return showToast('Ustaw zakres dat (od - do)');

    const from = new Date(fromStr).getTime();
    const to = new Date(toStr).getTime();
    if (from >= to) return showToast('Data "od" musi byc wczesniejsza niz "do"');
    if (!articles.length) return showToast('Brak artykulow');

    articles.forEach(a => {
        const randomTime = from + Math.random() * (to - from);
        const d = new Date(randomTime);
        const pad = n => String(n).padStart(2, '0');
        a.publish_date = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    });
    renderArticles();
}

// ── Save/Load articles state ──────────────────────────────────
function exportArticlesJson() {
    if (!articles.length) return showToast('Brak artykulow do zapisania');
    const data = JSON.stringify(articles, null, 0);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    a.download = `artykuly-${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function importArticlesJson(input) {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = JSON.parse(e.target.result);
            if (!Array.isArray(data)) throw new Error('Plik nie zawiera tablicy artykulow');
            articles = data;
            renderArticles();

            // Show articles card + publish card if hidden
            const artCard = document.getElementById('importArticlesCard');
            const pubCard = document.getElementById('importPublishCard');
            if (artCard) artCard.classList.remove('d-none');
            if (pubCard) pubCard.classList.remove('d-none');

            const imgCount = articles.filter(a => a.image_data).length;
            const mediaCount = articles.filter(a => a._media_id).length;
            showToast(`Wczytano ${data.length} artykulow (${imgCount} z obrazkami, ${mediaCount} juz uploadowanych).`);
        } catch (err) {
            showToast('Blad wczytywania: ' + err.message);
        }
    };
    reader.readAsText(file);
    input.value = '';
}

// ── Publish all (batched image upload + sequential post creation) ──
async function publishAllArticles() {
    const siteId = document.getElementById('publishSiteSelect').value;
    if (!siteId) return showToast('Wybierz strone');
    if (!articles.length) return showToast('Dodaj artykuly');
    if (!confirm(`Opublikowac ${articles.length} artykulow?`)) return;

    const btn = document.getElementById('btnPublishAll');
    const progressWrap = document.getElementById('publishProgress');
    const progressBar = document.getElementById('publishProgressBar');
    const report = document.getElementById('publishReport');
    const log = document.getElementById('publishReportLog');

    btn.disabled = true;
    progressWrap.classList.remove('d-none');
    report.classList.remove('d-none');
    log.innerHTML = '';
    publishedUrls = [];

    const total = articles.length;

    // Phase 1: Upload images in batches of 3 (not all at once!)
    const articlesWithImages = articles.filter(a => a.image_data && !a._media_id);
    if (articlesWithImages.length > 0) {
        btn.innerHTML = `<i class="bi bi-arrow-clockwise spin"></i> Obrazki (0/${articlesWithImages.length})...`;
        progressBar.style.width = '0%';
        progressBar.textContent = `Obrazki: 0 / ${articlesWithImages.length}`;

        let uploaded = 0;
        const IMG_BATCH = 3;

        for (let i = 0; i < articlesWithImages.length; i += IMG_BATCH) {
            const batch = articlesWithImages.slice(i, i + IMG_BATCH);

            await Promise.all(batch.map(a => {
                return api('POST', 'api/upload-image.php', {
                    site_id: parseInt(siteId),
                    image_data: a.image_data,
                    image_filename: a.image_filename,
                }).then(r => {
                    uploaded++;
                    progressBar.style.width = (uploaded / articlesWithImages.length * 50) + '%';
                    progressBar.textContent = `Obrazki: ${uploaded} / ${articlesWithImages.length}`;
                    if (r.success) {
                        a._media_id = r.media_id;
                        log.innerHTML += `<div class="text-muted small"><i class="bi bi-image"></i> Obrazek "${esc(a.title)}" przeslany (media_id: ${r.media_id})</div>`;
                    } else {
                        log.innerHTML += `<div class="text-warning small"><i class="bi bi-exclamation-triangle"></i> Obrazek "${esc(a.title)}": ${esc(r.error)}</div>`;
                    }
                }).catch(e => {
                    uploaded++;
                    log.innerHTML += `<div class="text-warning small"><i class="bi bi-exclamation-triangle"></i> Obrazek "${esc(a.title)}": ${esc(e.message)}</div>`;
                });
            }));
        }

        log.innerHTML += '<hr>';
    }

    // Phase 2: Create posts sequentially
    btn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Posty...';

    for (let i = 0; i < total; i++) {
        const a = articles[i];
        progressBar.style.width = (50 + (i + 1) / total * 50) + '%';
        progressBar.textContent = `Posty: ${i + 1} / ${total}`;

        try {
            const postData = {
                site_id: parseInt(siteId),
                title: a.title,
                content: a.content,
                status: a.status,
                category_id: a.category_id ? parseInt(a.category_id) : 0,
                author_id: a.author_id ? parseInt(a.author_id) : 0,
                publish_date: a.publish_date || '',
            };

            // Use pre-uploaded media_id if available
            if (a._media_id) {
                postData.media_id = a._media_id;
            } else if (a.image_data) {
                postData.image_data = a.image_data;
                postData.image_filename = a.image_filename;
            }

            const r = await api('POST', 'api/publish.php', postData);

            if (r.success) {
                publishedUrls.push(r.post_url);
                log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> <strong>${esc(r.title)}</strong> → <a href="${esc(r.post_url)}" target="_blank">${esc(r.post_url)}</a></div>`;
                // Fire-and-forget: extract and save links
                extractAndSaveLinks(parseInt(siteId), r.post_url, r.title, a.content);
            } else {
                log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> <strong>${esc(r.title)}</strong> → ${esc(r.error)}</div>`;
            }
        } catch (e) {
            log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> <strong>${esc(a.title)}</strong> → ${esc(e.message)}</div>`;
        }

        if (i < total - 1) {
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    }

    // Indeksacja linków (Rapid URL Indexer) — jedna paczka
    const speedLinksCheck = document.getElementById('speedLinksCheck');
    if (speedLinksCheck && speedLinksCheck.checked && publishedUrls.length > 0) {
        log.innerHTML += '<hr><div class="text-info"><i class="bi bi-arrow-clockwise spin"></i> Wysylam do indeksacji (Rapid URL Indexer)...</div>';
        try {
            const slResult = await submitToRapidIndexer(publishedUrls);
            if (slResult.error) {
                log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> Rapid Indexer: ${esc(slResult.error)}</div>`;
            } else {
                let msg = `Rapid Indexer: wyslano ${slResult.submitted} URLi do indeksacji`;
                if (slResult.project_id) msg += ` (projekt #${esc(String(slResult.project_id))})`;
                log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> ${msg}</div>`;
            }
        } catch (e) {
            log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> Rapid Indexer: ${esc(e.message)}</div>`;
        }
    }

    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-send"></i> Publikuj wszystkie';
}

function copyPublishedUrls() {
    if (!publishedUrls.length) return showToast('Brak linkow do skopiowania');
    navigator.clipboard.writeText(publishedUrls.join('\n')).then(() => {
        showToast('Skopiowano ' + publishedUrls.length + ' linkow');
    });
}

// ── Gemini Image Generation ─────────────────────────────────
async function generateGeminiImage(index) {
    const a = articles[index];
    if (!a) return;

    const tbody = document.getElementById('articlesBody');
    const row = tbody.children[index];
    const imgCell = row.querySelector('td:nth-child(5)');
    imgCell.innerHTML = '<i class="bi bi-arrow-clockwise spin text-primary"></i> <span class="small">Generuje...</span>';

    try {
        const r = await api('POST', 'api/gemini-generate.php', { title: a.title });
        if (r.error) {
            imgCell.innerHTML = `<span class="text-danger small">${esc(r.error)}</span>`;
            return;
        }
        articles[index].image_data = r.image_data;
        articles[index].image_filename = r.image_filename;
        renderArticles();
    } catch (e) {
        imgCell.innerHTML = `<span class="text-danger small">Blad: ${esc(e.message)}</span>`;
    }
}

async function bulkGenerateImages() {
    const indices = articles.map((a, i) => !a.image_data ? i : -1).filter(i => i >= 0);
    if (!indices.length) return showToast('Wszystkie artykuly maja juz obrazki');
    if (!confirm(`Wygenerowac obrazki AI dla ${indices.length} artykulow?`)) return;

    const status = document.getElementById('geminiStatus');
    let success = 0;

    for (let j = 0; j < indices.length; j++) {
        status.innerHTML = `<i class="bi bi-arrow-clockwise spin"></i> Generuje ${j + 1}/${indices.length}...`;
        await generateGeminiImage(indices[j]);
        if (articles[indices[j]].image_data) success++;
        if (j < indices.length - 1) {
            await new Promise(r => setTimeout(r, 1000));
        }
    }

    status.innerHTML = `<i class="bi bi-check-circle text-success"></i> Wygenerowano ${success}/${indices.length} obrazkow`;
}

async function loadGeminiKey() {
    try {
        const r = await api('GET', 'api/settings.php?key=gemini_api_key');
        document.getElementById('geminiApiKey').value = r.value || '';
    } catch (e) {
        // ignore
    }
}

async function saveGeminiKey() {
    const key = document.getElementById('geminiApiKey').value.trim();
    try {
        await api('POST', 'api/settings.php', { key: 'gemini_api_key', value: key });
        showToast('Klucz Gemini API zapisany', 'success');
    } catch (e) {
        showToast('Blad zapisu: ' + e.message, 'error');
    }
}

// ── Rapid URL Indexer (indeksacja linków) ────────────────────
async function loadRapidIndexerKey() {
    try {
        const r = await api('GET', 'api/settings.php?key=rapid_indexer_api_key');
        document.getElementById('rapidIndexerApiKey').value = r.value || '';
    } catch (e) {
        // ignore
    }
}

async function loadIndexSettings() {
    try {
        const r = await api('GET', 'api/index-stats.php');
        const el = document.getElementById('settingsIndexAuto');
        if (el) el.checked = r.auto !== false;
        const line = document.getElementById('indexStatsLine');
        if (line && r.stats) {
            const s = r.stats;
            line.textContent = `Kolejka: ${s.queued} · zgłoszone w 7 dni: ${s.submitted_7d} · zaindeksowane (projekty z 20 dni): ${s.indexed_20d}/${s.submitted_20d}`
                + (r.credits !== null && r.credits !== undefined ? ` · kredyty Rapid: ${r.credits}` : '');
        }
    } catch (e) {}
}

async function saveIndexAuto(on) {
    try {
        await api('POST', 'api/settings.php', { key: 'index_auto', value: on ? '1' : '0' });
        showToast(on ? 'Automatyczna indeksacja włączona' : 'Automatyczna indeksacja wyłączona', 'success');
    } catch (e) {
        showToast('Blad zapisu: ' + e.message, 'error');
    }
}

async function saveRapidIndexerKey() {
    const key = document.getElementById('rapidIndexerApiKey').value.trim();
    try {
        await api('POST', 'api/settings.php', { key: 'rapid_indexer_api_key', value: key });
        showToast('Klucz Rapid URL Indexer API zapisany', 'success');
    } catch (e) {
        showToast('Blad zapisu: ' + e.message, 'error');
    }
}

// Wysyła listę URL-i jako JEDEN projekt (batch) do Rapid URL Indexer.
async function submitToRapidIndexer(urls, projectName) {
    if (!urls || urls.length === 0) return;
    try {
        const r = await api('POST', 'api/rapid-indexer.php', { urls, project_name: projectName || '' });
        return r;
    } catch (e) {
        return { error: e.message };
    }
}

// ── Slug generation ──────────────────────────────────────────
function titleToSlug(title) {
    const polish = {'ą':'a','ć':'c','ę':'e','ł':'l','ń':'n','ó':'o','ś':'s','ź':'z','ż':'z',
                    'Ą':'a','Ć':'c','Ę':'e','Ł':'l','Ń':'n','Ó':'o','Ś':'s','Ź':'z','Ż':'z'};
    return title
        .toLowerCase()
        .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, c => polish[c] || c)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

// ══════════════════════════════════════════════════════════════
// ── Import Masowy ────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════

function initImportPage() {
    // Load sites into dropdown (reuses same publishSiteSelect ID)
    api('GET', 'api/sites.php').then(sites => {
        sitesData = sites;
        const sel = document.getElementById('publishSiteSelect');
        sites.forEach(s => {
            sel.innerHTML += `<option value="${s.id}">${esc(s.name)} (${esc(s.url)})</option>`;
        });
    });

    // Auto-load WP data when site changes, reset selections
    document.getElementById('publishSiteSelect').addEventListener('change', function() {
        wpCategories = [];
        wpAuthors = [];
        fillCategorySelect('bulkCategory', []);
        fillAuthorSelect('bulkAuthor', []);
        articles.forEach(a => { a.category_id = ''; a.author_id = ''; });
        renderArticles();
        document.getElementById('wpDataStatus').textContent = '';
        if (this.value) {
            loadWpData();
        }
    });
}

// ── Parse XLSX and auto-load DOCX files ─────────────────────
async function parseXlsxFile(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';

    const status = document.getElementById('xlsxStatus');
    status.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Parsuje XLSX...';

    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch('api/parse-xlsx.php', { method: 'POST', body: formData });
        const r = await response.json();

        if (r.error) {
            status.innerHTML = `<i class="bi bi-x-circle text-danger"></i> ${esc(r.error)}`;
            return;
        }

        importPlan = r.rows;

        // Count categories
        const catCounts = {};
        importPlan.forEach(row => {
            const cat = row.category_name || '(brak)';
            catCounts[cat] = (catCounts[cat] || 0) + 1;
        });
        const catCount = Object.keys(catCounts).filter(c => c !== '(brak)').length;

        status.innerHTML = `<i class="bi bi-check-circle text-success"></i> Znaleziono ${importPlan.length} artykulow w ${catCount} kategoriach`;

        // Show category mapping
        matchCategories();

        // Show DOCX upload card
        document.getElementById('docxLoadCard').classList.remove('d-none');
    } catch (e) {
        status.innerHTML = `<i class="bi bi-x-circle text-danger"></i> Blad: ${esc(e.message)}`;
    }
}

// ── Match XLSX categories to WP categories ──────────────────
function matchCategories() {
    const container = document.getElementById('categoryMapping');
    if (!container) return;

    // Count categories from import plan
    const catCounts = {};
    importPlan.forEach(row => {
        const cat = row.category_name || '(brak)';
        catCounts[cat] = (catCounts[cat] || 0) + 1;
    });

    // Build category map (case-insensitive match)
    categoryMap = {};
    const wpCatLower = {};
    wpCategories.forEach(c => {
        wpCatLower[c.name.toLowerCase().trim()] = c;
    });

    let html = '<h6 class="mb-2"><i class="bi bi-diagram-3"></i> Mapowanie kategorii</h6>';
    html += '<table class="table table-sm table-bordered" style="max-width:700px"><thead class="table-light"><tr><th>Kategoria XLSX</th><th>Artykuly</th><th>Kategoria WP</th></tr></thead><tbody>';

    const sortedCats = Object.keys(catCounts).sort();
    let matchedCount = 0;

    sortedCats.forEach(catName => {
        if (catName === '(brak)') {
            html += `<tr class="table-warning"><td>${esc(catName)}</td><td>${catCounts[catName]}</td><td><span class="text-muted">-</span></td></tr>`;
            return;
        }

        const wpMatch = wpCatLower[catName.toLowerCase().trim()];
        if (wpMatch) {
            categoryMap[catName] = wpMatch.id;
            matchedCount++;
            html += `<tr class="table-success"><td>${esc(catName)}</td><td>${catCounts[catName]}</td><td><i class="bi bi-check-circle text-success"></i> ${esc(wpMatch.name)} (ID: ${wpMatch.id})</td></tr>`;
        } else {
            // Show dropdown to manually map
            const opts = wpCategories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
            html += `<tr class="table-warning"><td>${esc(catName)}</td><td>${catCounts[catName]}</td><td>
                <div class="d-flex gap-1 align-items-center">
                    <i class="bi bi-exclamation-triangle text-warning"></i>
                    <select class="form-select form-select-sm" style="width:200px" onchange="setCategoryMapping('${esc(catName).replace(/'/g, "\\'")}', this.value)">
                        <option value="">-- wybierz --</option>
                        ${opts}
                    </select>
                </div>
            </td></tr>`;
        }
    });

    html += '</tbody></table>';

    if (wpCategories.length === 0) {
        html += '<div class="text-muted small"><i class="bi bi-info-circle"></i> Zaladuj dane WP (krok 1), aby dopasowac kategorie automatycznie.</div>';
    } else {
        html += `<div class="small text-muted">Dopasowano automatycznie: ${matchedCount}/${sortedCats.filter(c => c !== '(brak)').length} kategorii</div>`;
    }

    container.innerHTML = html;
    container.classList.remove('d-none');
}

function setCategoryMapping(xlsxCat, wpCatId) {
    if (wpCatId) {
        categoryMap[xlsxCat] = parseInt(wpCatId);
    } else {
        delete categoryMap[xlsxCat];
    }
    // Update existing articles that use this category
    articles.forEach(a => {
        if (a._xlsx_category === xlsxCat) {
            a.category_id = wpCatId || '';
        }
    });
    renderArticles();
}

// ── Load DOCX files from local disk paths ───────────────────
function addArticleFromDocx(plan, htmlBody) {
    const catId = categoryMap[plan.category_name] || '';
    articles.push({
        id: Date.now() + Math.random(),
        title: plan.title,
        content: htmlBody,
        slug: titleToSlug(plan.title),
        category_id: catId ? String(catId) : '',
        author_id: '',
        image_data: '',
        image_filename: '',
        publish_date: '',
        status: 'draft',
        _xlsx_category: plan.category_name,
        _docx_filename: plan.docx_filename,
    });
}

async function uploadImportDocxFiles(input) {
    const files = Array.from(input.files);
    if (!files.length) return;

    const status = document.getElementById('docxMatchStatus');
    const progressWrap = document.getElementById('docxProgress');
    const progressBar = document.getElementById('docxProgressBar');

    progressWrap.classList.remove('d-none');
    status.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Wgrywam i przetwarzam pliki DOCX...';

    const total = files.length;
    let done = 0;
    let matched = 0;
    let unmatched = [];
    const BATCH_SIZE = 5;

    // Build lookup: lowercase filename -> importPlan row(s)
    const planByFilename = {};
    for (const plan of importPlan) {
        const key = (plan.docx_filename || '').toLowerCase();
        if (key) {
            if (!planByFilename[key]) planByFilename[key] = [];
            planByFilename[key].push(plan);
        }
    }

    // Build lookup: normalized title -> importPlan row (for fuzzy matching)
    const normalizeTitle = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    const planTitles = [];
    for (const plan of importPlan) {
        const norm = normalizeTitle(plan.title || '');
        if (norm) planTitles.push({ norm, words: new Set(norm.split(' ')), plan });
    }
    const planByTitle = {};
    for (const pt of planTitles) planByTitle[pt.norm] = pt.plan;

    // Fuzzy match: Jaccard + subset check
    const fuzzyMatchPlan = (docxTitleNorm) => {
        if (!docxTitleNorm) return null;
        const docxWords = new Set(docxTitleNorm.split(' '));
        let bestPlan = null, bestScore = 0;
        for (const pt of planTitles) {
            let common = 0;
            for (const w of pt.words) { if (docxWords.has(w)) common++; }
            const union = new Set([...pt.words, ...docxWords]).size;
            // 1. Jaccard similarity
            const jaccard = union > 0 ? common / union : 0;
            // 2. Subset: shorter title words contained in longer (AI expands titles)
            const smaller = Math.min(pt.words.size, docxWords.size);
            const subsetRatio = smaller > 0 ? common / smaller : 0;
            const score = Math.max(jaccard, subsetRatio);
            if (score > bestScore) { bestScore = score; bestPlan = pt.plan; }
        }
        return bestScore >= 0.5 ? bestPlan : null;
    };

    for (let i = 0; i < files.length; i += BATCH_SIZE) {
        const batch = files.slice(i, i + BATCH_SIZE);

        await Promise.all(batch.map(async (file) => {
            try {
                const fd = new FormData();
                fd.append('file', file);
                const r = await fetch('api/upload-docx.php', {
                    method: 'POST',
                    headers: { 'X-Auth': localStorage.getItem('authToken') || '' },
                    body: fd,
                }).then(res => res.json());

                if (r.error) {
                    unmatched.push(file.name + ': ' + r.error);
                } else {
                    // 1. Match by filename (case-insensitive)
                    const key = file.name.toLowerCase();
                    const plans = planByFilename[key];
                    if (plans && plans.length > 0) {
                        for (const plan of plans) {
                            addArticleFromDocx(plan, r.html_body);
                            matched++;
                        }
                    }
                    // 2. Fallback: match by title from DOCX H1 vs XLSX title
                    else {
                        const docxTitle = r.title || '';
                        const titleKey = normalizeTitle(docxTitle);
                        // Try exact match first, then fuzzy (Jaccard + subset)
                        const titlePlan = (titleKey ? planByTitle[titleKey] : null)
                            || fuzzyMatchPlan(titleKey);

                        if (titlePlan) {
                            addArticleFromDocx(titlePlan, r.html_body);
                            matched++;
                        } else {
                            // No match — add without category
                            articles.push({
                                id: Date.now() + Math.random(),
                                title: docxTitle || file.name.replace(/\.docx$/i, ''),
                                content: r.html_body,
                                slug: titleToSlug(docxTitle || file.name.replace(/\.docx$/i, '')),
                                category_id: '',
                                author_id: '',
                                image_data: '',
                                image_filename: '',
                                publish_date: '',
                                status: 'draft',
                                _xlsx_category: '',
                                _docx_filename: file.name,
                            });
                            unmatched.push(file.name + ': brak w planie XLSX (dodano bez kategorii)');
                        }
                    }
                }
            } catch (e) {
                unmatched.push(file.name + ': ' + e.message);
            } finally {
                done++;
                const pct = Math.round(done / total * 100);
                progressBar.style.width = pct + '%';
                progressBar.textContent = `${done} / ${total}`;
            }
        }));
    }

    // Results
    let statusText = `<i class="bi bi-check-circle text-success"></i> Wgrano ${done} plikow, dopasowano ${matched} do planu XLSX.`;
    if (unmatched.length > 0) {
        statusText += ` <span class="text-warning">${unmatched.length} uwag:</span> <span class="text-muted small">${unmatched.slice(0, 5).map(e => esc(e)).join('; ')}${unmatched.length > 5 ? '...' : ''}</span>`;
    }
    status.innerHTML = statusText;

    // Show articles table
    document.getElementById('importArticlesCard').classList.remove('d-none');
    document.getElementById('importPublishCard').classList.remove('d-none');

    renderArticles();

    // Reset file input
    input.value = '';
}

// ══════════════════════════════════════════════════════════════
// ── Links Tracking ───────────────────────────────────────────
// ══════════════════════════════════════════════════════════════

let linksClients = [];
let linksSites = [];
let reportLinks = []; // for CSV export of current report

function initLinksPage() {
    const preselectedSiteId = sessionStorage.getItem('linksSiteId');
    if (preselectedSiteId) sessionStorage.removeItem('linksSiteId');

    // Load sites for filter dropdowns
    api('GET', 'api/sites.php').then(sites => {
        linksSites = sites;
        // History site filter
        const hSel = document.getElementById('historySiteFilter');
        if (hSel) {
            sites.forEach(s => { hSel.innerHTML += `<option value="${s.id}">${esc(s.name)}</option>`; });

            // Auto-navigate to History tab filtered by site
            if (preselectedSiteId) {
                hSel.value = preselectedSiteId;
                const historyTab = document.getElementById('tab-history');
                if (historyTab) new bootstrap.Tab(historyTab).show();
                loadLinksHistory();
            }
        }
        initSearchableSelects();
    });

    // Load clients
    loadClients();

    // Load overview
    loadLinksOverview();

    // Tab change listeners
    document.querySelectorAll('#linksTabs button').forEach(btn => {
        btn.addEventListener('shown.bs.tab', e => {
            const target = e.target.getAttribute('data-bs-target');
            if (target === '#pane-overview') loadLinksOverview();
            if (target === '#pane-clients') loadClients();
            if (target === '#pane-history') loadLinksHistory();
            if (target === '#pane-articles') loadArticlesHistory();
            if (target === '#pane-removelinks') initSearchableSelects();
        });
    });
}

// ── Articles history ─────────────────────────────────────────
let articlesData = [];
let articlesSortField = 'created_at';
let articlesSortAsc = false;
let articlesFiltersBuilt = false;

function loadArticlesHistory() {
    const tbody = document.getElementById('articlesHistoryBody');
    if (!tbody) return;

    const siteId = document.getElementById('articlesSiteFilter')?.value || '';
    const userId = document.getElementById('articlesUserFilter')?.value || '';
    const category = document.getElementById('articlesCategoryFilter')?.value || '';
    const dateFrom = document.getElementById('articlesDateFrom')?.value || '';
    const dateTo = document.getElementById('articlesDateTo')?.value || '';

    let qs = 'limit=2000';
    if (siteId) qs += `&site_id=${siteId}`;
    if (userId) qs += `&user_id=${userId}`;
    if (category) qs += `&category=${encodeURIComponent(category)}`;
    if (dateFrom) qs += `&date_from=${dateFrom}`;
    if (dateTo) qs += `&date_to=${dateTo}`;

    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></td></tr>';

    api('GET', `api/articles-history.php?${qs}`).then(r => {
        if (r.error) { tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger">${esc(r.error)}</td></tr>`; return; }
        articlesData = r.articles || [];

        // Build filter dropdowns once (sites + users + categories with publications)
        if (!articlesFiltersBuilt) {
            const sSel = document.getElementById('articlesSiteFilter');
            (r.sites || []).forEach(s => { sSel.innerHTML += `<option value="${s.id}">${esc(s.name)}</option>`; });
            const uSel = document.getElementById('articlesUserFilter');
            (r.users || []).forEach(u => { uSel.innerHTML += `<option value="${u.id}">${esc(u.username)}</option>`; });
            const cSel = document.getElementById('articlesCategoryFilter');
            if (cSel) (r.categories || []).forEach(c => { cSel.innerHTML += `<option value="${esc(c)}">${esc(c)}</option>`; });
            articlesFiltersBuilt = true;
        }

        const count = document.getElementById('articlesCount');
        if (count) count.textContent = `${articlesData.length} z ${r.total} artykułów`;
        renderArticlesHistory();
    });
}

function renderArticlesHistory() {
    const tbody = document.getElementById('articlesHistoryBody');
    if (!tbody) return;

    if (!articlesData.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-secondary py-4">Brak artykułów.</td></tr>';
        return;
    }

    // Sort
    const sorted = [...articlesData].sort((a, b) => {
        let av = a[articlesSortField], bv = b[articlesSortField];
        if (typeof av === 'string') { av = (av || '').toLowerCase(); bv = (bv || '').toLowerCase(); }
        if (av < bv) return articlesSortAsc ? -1 : 1;
        if (av > bv) return articlesSortAsc ? 1 : -1;
        return 0;
    });

    tbody.innerHTML = sorted.map((a, i) => `
        <tr>
            <td class="text-secondary">${i + 1}</td>
            <td class="small text-nowrap">${formatDate(a.created_at)}</td>
            <td class="small">${esc(a.site_name)}</td>
            <td class="small"><a href="${esc(a.post_url)}" target="_blank" rel="noopener" title="${esc(a.post_url)}">${esc(truncate(a.post_url, 45))}</a></td>
            <td class="small">${esc(truncate(a.post_title || '—', 50))}</td>
            <td>${a.is_auto
                ? '<span class="badge bg-purple-lt"><i class="ti ti-robot me-1"></i>Auto-publikacja</span>'
                : `<span class="text-body">${esc(a.publisher)}</span>`}</td>
        </tr>
    `).join('');
}

function sortArticles(field) {
    if (articlesSortField === field) articlesSortAsc = !articlesSortAsc;
    else { articlesSortField = field; articlesSortAsc = true; }
    renderArticlesHistory();
}

function exportArticlesCsv() {
    if (!articlesData.length) { showToast('Brak danych do eksportu', 'warning'); return; }
    const rows = [['Data', 'Strona zapleczowa', 'URL artykułu', 'Tytuł artykułu', 'Publikujący']];
    articlesData.forEach(a => rows.push([a.created_at, a.site_name, a.post_url, a.post_title, a.publisher]));
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `historia-artykulow-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Wyeksportowano CSV', 'success');
}

// ── Clients ──────────────────────────────────────────────────
function filterClientsTable() {
    const query = (document.getElementById('clientsSearchInput')?.value || '').toLowerCase().trim();
    const rows = document.querySelectorAll('#clientsBody tr');
    rows.forEach(row => {
        const text = row.textContent.toLowerCase();
        row.style.display = (!query || text.includes(query)) ? '' : 'none';
    });
}

function loadClients() {
    api('GET', 'api/clients.php').then(clients => {
        linksClients = clients;

        // Render clients table
        const tbody = document.getElementById('clientsBody');
        if (!tbody) return;

        if (clients.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Brak klientow.</td></tr>';
        } else {
            tbody.innerHTML = clients.map(c => `
                <tr>
                    <td><span class="badge" style="background:${esc(c.color)};color:#fff">${esc(c.name)}</span></td>
                    <td class="small">${esc(c.domain)}</td>
                    <td>${c.link_count}</td>
                    <td>${c.site_count}</td>
                    <td class="text-nowrap">
                        <button class="btn btn-sm btn-outline-info me-1" onclick="loadLinksForClient(${c.id}, '${esc(c.name).replace(/'/g, "\\'")}')" title="Pokaz linki"><i class="bi bi-eye"></i></button>
                        <button class="btn btn-sm btn-outline-primary me-1" onclick="editClient(${c.id})" title="Edytuj"><i class="bi bi-pencil"></i></button>
                        <button class="btn btn-sm btn-outline-danger" onclick="deleteClient(${c.id}, '${esc(c.name).replace(/'/g, "\\'")}')" title="Usun"><i class="bi bi-trash"></i></button>
                    </td>
                </tr>
            `).join('');
        }

        // Fill filter dropdowns
        const hcSel = document.getElementById('historyClientFilter');
        if (hcSel) {
            const val = hcSel.value;
            hcSel.innerHTML = '<option value="">Wszyscy klienci</option>' +
                clients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
            hcSel.value = val;
        }
        const rSel = document.getElementById('reportClientSelect');
        if (rSel) {
            const val = rSel.value;
            rSel.innerHTML = '<option value="">-- wybierz klienta --</option>' +
                clients.map(c => `<option value="${c.id}">${esc(c.name)} (${esc(c.domain)})</option>`).join('');
            rSel.value = val;
        }
        const rlSel = document.getElementById('removeLinkClientSelect');
        if (rlSel) {
            const val = rlSel.value;
            rlSel.innerHTML = '<option value="">-- wybierz klienta --</option>' +
                clients.map(c => `<option value="${c.id}">${esc(c.name)} (${esc(c.domain)})</option>`).join('');
            rlSel.value = val;
        }
    });
}

function resetClientModal() {
    document.getElementById('clientModalTitle').textContent = 'Dodaj klienta';
    document.getElementById('clientEditId').value = '';
    document.getElementById('clientName').value = '';
    document.getElementById('clientDomain').value = '';
    document.getElementById('clientColor').value = '#6c757d';
}

function saveClient() {
    const editId = document.getElementById('clientEditId').value;
    const data = {
        name: document.getElementById('clientName').value.trim(),
        domain: document.getElementById('clientDomain').value.trim(),
        color: document.getElementById('clientColor').value,
    };

    if (!data.name || !data.domain) {
        showToast('Wypelnij nazwe i domene');
        return;
    }

    const method = editId ? 'PUT' : 'POST';
    if (editId) data.id = parseInt(editId);

    api(method, 'api/clients.php', data).then(r => {
        if (r.error) return showToast(r.error, 'error');
        bootstrap.Modal.getInstance(document.getElementById('clientModal')).hide();
        loadClients();
    });
}

function editClient(id) {
    const c = linksClients.find(x => x.id === id);
    if (!c) return;
    document.getElementById('clientModalTitle').textContent = 'Edytuj klienta';
    document.getElementById('clientEditId').value = id;
    document.getElementById('clientName').value = c.name;
    document.getElementById('clientDomain').value = c.domain;
    document.getElementById('clientColor').value = c.color || '#6c757d';
    new bootstrap.Modal(document.getElementById('clientModal')).show();
}

function deleteClient(id, name) {
    if (!confirm(`Usunac klienta "${name}"? Linki pozostana ale bez przypisania.`)) return;
    api('DELETE', 'api/clients.php', { id }).then(r => {
        if (r.error) return showToast(r.error, 'error');
        loadClients();
    });
}

function exportClientsCsv() {
    if (!linksClients || linksClients.length === 0) return showToast('Brak klientow do eksportu');
    let csv = 'name;domain;color\n';
    linksClients.forEach(c => {
        csv += `${c.name};${c.domain};${c.color || '#6c757d'}\n`;
    });
    const blob = new Blob(['\uFEFF' + csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'klienci.csv';
    a.click();
    URL.revokeObjectURL(url);
}

function importClientsCsv(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';

    const reader = new FileReader();
    reader.onload = function(e) {
        const lines = e.target.result.split('\n').map(l => l.trim()).filter(l => l);
        if (lines.length < 2) return showToast('Plik CSV jest pusty');

        const header = lines[0].split(';').map(h => h.trim().toLowerCase());
        const required = ['name', 'domain'];
        const optional = ['color'];
        const indices = {};

        for (const col of required) {
            const idx = header.indexOf(col);
            if (idx === -1) return showToast(`Brak kolumny: ${col}\nWymagane: ${required.join(';')}`);
            indices[col] = idx;
        }
        for (const col of optional) {
            const idx = header.indexOf(col);
            if (idx !== -1) indices[col] = idx;
        }

        let imported = 0, skipped = 0;
        const promises = [];

        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(';');
            const data = {
                name: (cols[indices.name] || '').trim(),
                domain: (cols[indices.domain] || '').trim(),
            };
            if (indices.color !== undefined) {
                data.color = (cols[indices.color] || '').trim() || '#6c757d';
            }
            if (!data.name || !data.domain) { skipped++; continue; }

            promises.push(
                api('POST', 'api/clients.php', data).then(r => {
                    if (r.error) skipped++; else imported++;
                })
            );
        }

        Promise.all(promises).then(() => {
            showToast(`Zaimportowano: ${imported}\nPominieto: ${skipped}`);
            loadClients();
        });
    };
    reader.readAsText(file, 'UTF-8');
}

function loadLinksForClient(clientId, clientName) {
    const panel = document.getElementById('clientLinksPanel');
    const title = document.getElementById('clientLinksTitle');
    const tbody = document.getElementById('clientLinksBody');

    panel.style.display = 'block';
    title.innerHTML = `<i class="bi bi-link-45deg"></i> Linki: <strong>${esc(clientName)}</strong>`;
    tbody.innerHTML = '<tr><td colspan="6" class="text-center"><i class="bi bi-arrow-clockwise spin"></i></td></tr>';

    api('GET', `api/links.php?client_id=${clientId}&limit=500`).then(r => {
        const links = r.links || [];
        if (links.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Brak linkow.</td></tr>';
            return;
        }
        tbody.innerHTML = links.map(l => `
            <tr>
                <td class="small">${esc(l.site_name)}</td>
                <td class="small"><a href="${esc(l.post_url)}" target="_blank" title="${esc(l.post_title)}">${esc(truncate(l.post_title || l.post_url, 40))}</a></td>
                <td class="small">${esc(l.anchor_text)}</td>
                <td class="small"><a href="${esc(l.target_url)}" target="_blank">${esc(truncate(l.target_url, 40))}</a></td>
                <td><span class="badge bg-${l.link_type === 'dofollow' ? 'success' : 'secondary'}">${l.link_type}</span></td>
                <td class="small text-muted">${formatDate(l.created_at)}</td>
            </tr>
        `).join('');
    });
}

// ── Overview ─────────────────────────────────────────────────
function loadLinksOverview() {
    const tbody = document.getElementById('linksOverviewBody');
    if (!tbody) return;

    api('GET', 'api/sites.php').then(sites => {
        if (sites.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Brak stron.</td></tr>';
            return;
        }

        // For each site, get link summary
        const promises = sites.map(s =>
            api('GET', `api/links.php?site_id=${s.id}&limit=1`).then(r => ({
                site: s,
                total: r.total || 0,
                lastLink: (r.links && r.links[0]) ? r.links[0] : null,
            }))
        );

        Promise.all(promises).then(results => {
            // Get unique client counts per site
            const clientPromises = results.map(r => {
                if (r.total === 0) return Promise.resolve({ ...r, clientCount: 0 });
                return api('GET', `api/links.php?site_id=${r.site.id}&limit=2000`).then(lr => {
                    const clientIds = new Set((lr.links || []).filter(l => l.client_id).map(l => l.client_id));
                    return { ...r, clientCount: clientIds.size };
                });
            });

            Promise.all(clientPromises).then(data => {
                tbody.innerHTML = data.map((d, i) => `
                    <tr>
                        <td>${i + 1}</td>
                        <td><a href="${esc(d.site.url)}" target="_blank">${esc(d.site.name)}</a></td>
                        <td><strong>${d.total}</strong></td>
                        <td>${d.clientCount}</td>
                        <td class="small text-muted">${d.lastLink ? formatDate(d.lastLink.created_at) : '-'}</td>
                        <td>
                            <button class="btn btn-sm btn-outline-primary" onclick="scanSiteLinks(${d.site.id}, this)" title="Skanuj">
                                <i class="bi bi-search"></i> Skanuj
                            </button>
                        </td>
                    </tr>
                `).join('');
            });
        });
    });
}

function scanSiteLinks(siteId, btn) {
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>';
    }

    api('POST', 'api/scan-links.php', { site_id: siteId }).then(r => {
        if (r.error) {
            showToast('Blad skanowania: ' + r.error, 'error');
        } else {
            if (btn) btn.innerHTML = `<i class="bi bi-check text-success"></i> +${r.links_inserted}`;
        }
    }).catch(e => {
        showToast('Blad: ' + e.message, 'error');
        if (btn) btn.innerHTML = '<i class="bi bi-x text-danger"></i>';
    }).finally(() => {
        if (btn) btn.disabled = false;
    });
}

function scanAllSitesLinks() {
    const status = document.getElementById('scanAllStatus');
    status.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Skanuje...';

    api('GET', 'api/sites.php').then(async sites => {
        let totalInserted = 0;
        let errors = 0;
        for (let i = 0; i < sites.length; i++) {
            status.innerHTML = `<i class="bi bi-arrow-clockwise spin"></i> ${i + 1}/${sites.length}: ${esc(sites[i].name)}...`;
            try {
                const r = await api('POST', 'api/scan-links.php', { site_id: sites[i].id });
                if (r.error) { errors++; }
                else { totalInserted += r.links_inserted; }
            } catch (e) { errors++; }
        }
        status.innerHTML = `<i class="bi bi-check-circle text-success"></i> Gotowe! Nowych linkow: ${totalInserted}${errors ? `, bledy: ${errors}` : ''}`;
        loadLinksOverview();
    });
}

// ── History ──────────────────────────────────────────────────
function loadLinksHistory() {
    const tbody = document.getElementById('linksHistoryBody');
    if (!tbody) return;

    const clientId = document.getElementById('historyClientFilter').value;
    const siteId = document.getElementById('historySiteFilter').value;
    const dateFrom = document.getElementById('historyDateFrom').value;
    const dateTo = document.getElementById('historyDateTo').value;

    let qs = 'limit=500';
    if (clientId) qs += `&client_id=${clientId}`;
    if (siteId) qs += `&site_id=${siteId}`;
    if (dateFrom) qs += `&date_from=${dateFrom}`;
    if (dateTo) qs += `&date_to=${dateTo}`;

    tbody.innerHTML = '<tr><td colspan="9" class="text-center"><i class="bi bi-arrow-clockwise spin"></i></td></tr>';

    api('GET', `api/links.php?${qs}`).then(r => {
        const links = r.links || [];
        const count = document.getElementById('historyCount');
        if (count) count.textContent = `${links.length} z ${r.total} linkow`;

        if (links.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted">Brak linkow.</td></tr>';
            return;
        }

        tbody.innerHTML = links.map((l, i) => `
            <tr>
                <td>${i + 1}</td>
                <td class="small text-muted">${formatDate(l.created_at)}</td>
                <td class="small">${esc(l.site_name)}</td>
                <td class="small"><a href="${esc(l.post_url)}" target="_blank" title="${esc(l.post_title)}">${esc(truncate(l.post_title || l.post_url, 30))}</a></td>
                <td>${l.client_name ? `<span class="badge" style="background:${esc(l.client_color || '#6c757d')};color:#fff">${esc(l.client_name)}</span>` : '<span class="text-secondary small">-</span>'}</td>
                <td class="small">${esc(l.anchor_text)}</td>
                <td class="small"><a href="${esc(l.target_url)}" target="_blank">${esc(truncate(l.target_url, 35))}</a></td>
                <td><span class="badge bg-${l.link_type === 'dofollow' ? 'success' : 'secondary'} small">${l.link_type}</span></td>
                <td>
                    <button class="btn btn-sm btn-outline-danger p-0 px-1" onclick="deleteLink(${l.id})" title="Usun"><i class="bi bi-x small"></i></button>
                </td>
            </tr>
        `).join('');
    });
}

function deleteLink(id) {
    if (!confirm('Usunac ten link?')) return;
    api('DELETE', 'api/links.php', { id }).then(r => {
        if (r.error) return showToast(r.error, 'error');
        loadLinksHistory();
    });
}

function clearAllLinks() {
    if (!confirm('UWAGA: Usunac WSZYSTKIE linki z bazy? Tej operacji nie mozna cofnac!')) return;
    if (!confirm('Na pewno? To usunie cala historie linkow.')) return;
    api('DELETE', 'api/links.php', { all: true }).then(r => {
        if (r.error) return showToast(r.error, 'error');
        showToast(`Usunieto ${r.deleted} linkow.`);
        loadLinksHistory();
        loadLinksOverview();
    });
}

function exportLinksCsv() {
    const clientId = document.getElementById('historyClientFilter').value;
    const siteId = document.getElementById('historySiteFilter').value;
    const dateFrom = document.getElementById('historyDateFrom').value;
    const dateTo = document.getElementById('historyDateTo').value;

    let qs = 'limit=2000';
    if (clientId) qs += `&client_id=${clientId}`;
    if (siteId) qs += `&site_id=${siteId}`;
    if (dateFrom) qs += `&date_from=${dateFrom}`;
    if (dateTo) qs += `&date_to=${dateTo}`;

    api('GET', `api/links.php?${qs}`).then(r => {
        const links = r.links || [];
        if (!links.length) return showToast('Brak linkow do eksportu');

        let csv = 'Data;Strona;Post URL;Post Tytul;Klient;Anchor;URL docelowy;Typ\n';
        links.forEach(l => {
            csv += `${l.created_at};${l.site_name};${l.post_url};${l.post_title};${l.client_name || ''};${l.anchor_text};${l.target_url};${l.link_type}\n`;
        });

        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'linki-historia.csv';
        a.click();
        URL.revokeObjectURL(url);
    });
}

// ── Report ───────────────────────────────────────────────────
function generateReport() {
    const clientId = document.getElementById('reportClientSelect').value;
    const dateFrom = document.getElementById('reportDateFrom').value;
    const dateTo = document.getElementById('reportDateTo').value;
    const container = document.getElementById('reportContent');

    if (!clientId) return showToast('Wybierz klienta');

    let qs = `client_id=${clientId}&limit=2000`;
    if (dateFrom) qs += `&date_from=${dateFrom}`;
    if (dateTo) qs += `&date_to=${dateTo}`;

    container.innerHTML = '<div class="text-center"><i class="bi bi-arrow-clockwise spin"></i> Generuje raport...</div>';

    api('GET', `api/links.php?${qs}`).then(r => {
        const links = r.links || [];
        reportLinks = links;
        const client = linksClients.find(c => c.id === parseInt(clientId));
        const clientName = client ? client.name : '?';
        const clientDomain = client ? client.domain : '?';

        document.getElementById('btnCopyReport').classList.remove('d-none');
        document.getElementById('btnExportReportCsv').classList.remove('d-none');

        if (links.length === 0) {
            container.innerHTML = `<div class="alert alert-info">Brak linkow dla klienta <strong>${esc(clientName)}</strong> w wybranym okresie.</div>`;
            return;
        }

        // Summary
        const uniqueSites = new Set(links.map(l => l.site_id));
        const uniquePosts = new Set(links.map(l => l.post_url));
        const dofollowCount = links.filter(l => l.link_type === 'dofollow').length;
        const nofollowCount = links.filter(l => l.link_type === 'nofollow').length;

        // By site
        const bySite = {};
        links.forEach(l => {
            if (!bySite[l.site_name]) bySite[l.site_name] = [];
            bySite[l.site_name].push(l);
        });

        // By month
        const byMonth = {};
        links.forEach(l => {
            const m = (l.created_at || '').substring(0, 7); // YYYY-MM
            if (!byMonth[m]) byMonth[m] = 0;
            byMonth[m]++;
        });

        // Anchor distribution
        const anchors = {};
        links.forEach(l => {
            const a = l.anchor_text || '(pusty)';
            if (!anchors[a]) anchors[a] = 0;
            anchors[a]++;
        });

        let html = '';

        // Summary card
        const periodStr = dateFrom || dateTo
            ? `${dateFrom || '...'} - ${dateTo || '...'}`
            : 'caly okres';

        html += `<div class="card mb-3"><div class="card-body">
            <h5><span class="badge" style="background:${esc(client?.color || '#6c757d')};color:#fff">${esc(clientName)}</span> — ${esc(clientDomain)}</h5>
            <p class="text-muted mb-2">Okres: ${esc(periodStr)}</p>
            <div class="row text-center">
                <div class="col"><h3>${links.length}</h3><small class="text-muted">Linkow</small></div>
                <div class="col"><h3>${uniqueSites.size}</h3><small class="text-muted">Stron</small></div>
                <div class="col"><h3>${uniquePosts.size}</h3><small class="text-muted">Postow</small></div>
                <div class="col"><h3>${dofollowCount}</h3><small class="text-muted">Dofollow</small></div>
                <div class="col"><h3>${nofollowCount}</h3><small class="text-muted">Nofollow</small></div>
            </div>
        </div></div>`;

        // By site
        html += `<div class="card mb-3"><div class="card-body">
            <h6>Linki per strona</h6>
            <table class="table table-sm table-striped">
                <thead><tr><th>Strona</th><th>Linki</th><th>Posty</th></tr></thead>
                <tbody>${Object.entries(bySite).sort((a, b) => b[1].length - a[1].length).map(([name, ls]) => {
                    const posts = new Set(ls.map(l => l.post_url));
                    return `<tr><td>${esc(name)}</td><td>${ls.length}</td><td>${posts.size}</td></tr>`;
                }).join('')}</tbody>
            </table>
        </div></div>`;

        // Anchors
        html += `<div class="card mb-3"><div class="card-body">
            <h6>Anchory</h6>
            <table class="table table-sm table-striped">
                <thead><tr><th>Anchor text</th><th>Ilosc</th></tr></thead>
                <tbody>${Object.entries(anchors).sort((a, b) => b[1] - a[1]).map(([text, cnt]) =>
                    `<tr><td>${esc(text)}</td><td>${cnt}</td></tr>`
                ).join('')}</tbody>
            </table>
        </div></div>`;

        // Monthly distribution
        const sortedMonths = Object.keys(byMonth).sort();
        if (sortedMonths.length > 1) {
            html += `<div class="card mb-3"><div class="card-body">
                <h6>Rozklad miesięczny</h6>
                <table class="table table-sm table-striped">
                    <thead><tr><th>Miesiac</th><th>Linki</th></tr></thead>
                    <tbody>${sortedMonths.map(m => `<tr><td>${m}</td><td>${byMonth[m]}</td></tr>`).join('')}</tbody>
                </table>
            </div></div>`;
        }

        // Full link list
        html += `<div class="card mb-3"><div class="card-body">
            <h6>Wszystkie linki (${links.length})</h6>
            <div class="table-responsive" style="max-height:400px; overflow-y:auto">
            <table class="table table-sm table-striped">
                <thead class="table-light"><tr><th>Data</th><th>Strona</th><th>Post</th><th>Anchor</th><th>URL</th><th>Typ</th></tr></thead>
                <tbody>${links.map(l => `
                    <tr>
                        <td class="small">${formatDate(l.created_at)}</td>
                        <td class="small">${esc(l.site_name)}</td>
                        <td class="small"><a href="${esc(l.post_url)}" target="_blank">${esc(truncate(l.post_title || l.post_url, 30))}</a></td>
                        <td class="small">${esc(l.anchor_text)}</td>
                        <td class="small"><a href="${esc(l.target_url)}" target="_blank">${esc(truncate(l.target_url, 35))}</a></td>
                        <td><span class="badge bg-${l.link_type === 'dofollow' ? 'success' : 'secondary'} small">${l.link_type}</span></td>
                    </tr>
                `).join('')}</tbody>
            </table>
            </div>
        </div></div>`;

        container.innerHTML = html;
    });
}

function copyReportToClipboard() {
    const container = document.getElementById('reportContent');
    if (!container || !container.textContent.trim()) return showToast('Brak raportu');

    // Build plain text version
    const client = linksClients.find(c => c.id === parseInt(document.getElementById('reportClientSelect').value));
    let text = `RAPORT LINKOW: ${client?.name || '?'} (${client?.domain || '?'})\n`;
    text += `Linkow: ${reportLinks.length}\n\n`;

    reportLinks.forEach(l => {
        text += `${l.created_at} | ${l.site_name} | ${l.post_url} | ${l.anchor_text} | ${l.target_url} | ${l.link_type}\n`;
    });

    navigator.clipboard.writeText(text).then(() => showToast('Raport skopiowany do schowka'));
}

function exportReportCsv() {
    if (!reportLinks.length) return showToast('Brak danych raportu');
    let csv = 'Data;Strona;Post URL;Post Tytul;Anchor;URL docelowy;Typ\n';
    reportLinks.forEach(l => {
        csv += `${l.created_at};${l.site_name};${l.post_url};${l.post_title};${l.anchor_text};${l.target_url};${l.link_type}\n`;
    });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'raport-linki.csv';
    a.click();
    URL.revokeObjectURL(url);
}

// ── Remove Links ─────────────────────────────────────────────
let removeLinksData = [];

function loadRemoveLinks() {
    const clientId = document.getElementById('removeLinkClientSelect')?.value;
    const tbody = document.getElementById('removeLinksBody');
    const btn = document.getElementById('btnRemoveSelected');
    if (!tbody) return;

    if (!clientId) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">Wybierz klienta</td></tr>';
        if (btn) btn.disabled = true;
        removeLinksData = [];
        return;
    }

    tbody.innerHTML = '<tr><td colspan="7" class="text-center"><i class="bi bi-arrow-clockwise spin"></i></td></tr>';

    api('GET', `api/links.php?client_id=${clientId}&limit=2000`).then(r => {
        removeLinksData = r.links || [];
        if (removeLinksData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">Brak linkow dla tego klienta</td></tr>';
            if (btn) btn.disabled = true;
            return;
        }

        if (btn) btn.disabled = false;
        document.getElementById('removeLinksCheckAll').checked = false;

        tbody.innerHTML = removeLinksData.map(l => `
            <tr id="remove-row-${l.id}">
                <td><input type="checkbox" class="remove-link-cb" value="${l.id}"></td>
                <td class="small">${esc(l.site_name)}</td>
                <td class="small"><a href="${esc(l.post_url)}" target="_blank" title="${esc(l.post_title)}">${esc(truncate(l.post_title || l.post_url, 40))}</a></td>
                <td class="small">${esc(l.anchor_text)}</td>
                <td class="small"><a href="${esc(l.target_url)}" target="_blank">${esc(truncate(l.target_url, 35))}</a></td>
                <td><span class="badge bg-${l.link_type === 'dofollow' ? 'success' : 'secondary'} small">${l.link_type}</span></td>
                <td class="small text-muted">${formatDate(l.created_at)}</td>
            </tr>
        `).join('');
    });
}

function toggleRemoveCheckAll(el) {
    document.querySelectorAll('.remove-link-cb').forEach(cb => { cb.checked = el.checked; });
}

async function removeSelectedLinks() {
    const checked = [...document.querySelectorAll('.remove-link-cb:checked')].map(cb => parseInt(cb.value));
    if (checked.length === 0) return showToast('Zaznacz linki do usuniecia');
    if (!confirm(`Usunac ${checked.length} linkow z wpisow blogowych? Wpisy pozostana, tylko linki zostana usuniete.`)) return;

    const status = document.getElementById('removeLinksStatus');
    const btn = document.getElementById('btnRemoveSelected');
    btn.disabled = true;
    let done = 0, errors = 0;

    for (const linkId of checked) {
        status.textContent = `Usuwam ${++done}/${checked.length}...`;
        try {
            const r = await api('POST', 'api/remove-links.php', { link_id: linkId });
            if (r.error) {
                errors++;
                markRow(linkId, 'danger', r.error);
            } else {
                markRow(linkId, 'success', r.warning || 'OK');
            }
        } catch (e) {
            errors++;
            markRow(linkId, 'danger', e.message);
        }
    }

    status.textContent = `Gotowe: ${done - errors} usunieto, ${errors} bledow`;
    btn.disabled = false;

    // Reload after 1s
    setTimeout(() => loadRemoveLinks(), 1000);
}

function markRow(linkId, type, msg) {
    const row = document.getElementById('remove-row-' + linkId);
    if (!row) return;
    if (type === 'success') {
        row.classList.add('table-success');
        row.querySelector('.remove-link-cb').disabled = true;
    } else {
        row.classList.add('table-danger');
        row.title = msg;
    }
}

// ── Publish hook: extract links client-side ──────────────────
function extractAndSaveLinks(siteId, postUrl, postTitle, html) {
    if (!html) return;

    // Get site domain from sitesData
    const site = sitesData.find(s => s.id === siteId);
    if (!site) return;

    let siteDomain = '';
    try {
        siteDomain = new URL(site.url).hostname.replace(/^www\./, '').toLowerCase();
    } catch (e) { return; }

    // Parse HTML with DOMParser
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const anchors = doc.querySelectorAll('a[href]');
    const links = [];

    anchors.forEach(a => {
        const href = a.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:') || href.startsWith('tel:')) return;

        let linkDomain;
        try {
            const u = new URL(href, 'https://placeholder.com');
            linkDomain = u.hostname.replace(/^www\./, '').toLowerCase();
        } catch (e) { return; }

        if (linkDomain === siteDomain) return;
        if (/\/(wp-admin|wp-content|wp-includes|wp-login)\//i.test(href)) return;

        const rel = (a.getAttribute('rel') || '').toLowerCase();
        links.push({
            post_url: postUrl,
            post_title: postTitle,
            target_url: href,
            anchor_text: a.textContent.trim(),
            link_type: rel.includes('nofollow') ? 'nofollow' : 'dofollow',
        });
    });

    if (links.length === 0) return;

    // Fire and forget
    api('POST', 'api/links.php', { site_id: siteId, links }).catch(() => {});
}

// ── Searchable Select ────────────────────────────────────────
function makeSearchable(selectEl) {
    if (!selectEl || selectEl.dataset.ssInit) return;
    selectEl.dataset.ssInit = '1';

    const wrapper = document.createElement('div');
    wrapper.className = 'searchable-select';
    wrapper.style.width = selectEl.style.width || selectEl.offsetWidth + 'px';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = selectEl.className.replace('form-select', 'form-control');
    input.placeholder = selectEl.options[0]?.text || 'Wybierz...';
    input.style.width = '100%';
    input.classList.add('ss-input', 'input-dropdown');
    input.setAttribute('autocomplete', 'new-password');
    input.setAttribute('data-lpignore', 'true');
    input.setAttribute('readonly', '');

    const dropdown = document.createElement('div');
    dropdown.className = 'ss-dropdown';

    selectEl.style.display = 'none';
    selectEl.parentNode.insertBefore(wrapper, selectEl);
    wrapper.appendChild(input);
    wrapper.appendChild(dropdown);
    wrapper.appendChild(selectEl);

    // Sync display from select value
    function syncDisplay() {
        const opt = selectEl.options[selectEl.selectedIndex];
        input.value = (opt && selectEl.value) ? opt.text : '';
        input.placeholder = selectEl.options[0]?.text || 'Wybierz...';
    }

    function buildOptions(filter) {
        const f = (filter || '').toLowerCase();
        dropdown.innerHTML = '';
        for (let i = 0; i < selectEl.options.length; i++) {
            const opt = selectEl.options[i];
            if (f && !opt.text.toLowerCase().includes(f)) continue;
            const div = document.createElement('div');
            div.className = 'ss-option' + (opt.value === selectEl.value ? ' active' : '');
            div.textContent = opt.text;
            div.dataset.value = opt.value;
            div.addEventListener('mousedown', e => {
                e.preventDefault();
                selectEl.value = opt.value;
                selectEl.dispatchEvent(new Event('change'));
                syncDisplay();
                close();
            });
            dropdown.appendChild(div);
        }
    }

    function open() {
        wrapper.classList.add('open');
        input.value = '';
        buildOptions('');
        input.focus();
    }

    function close() {
        wrapper.classList.remove('open');
        syncDisplay();
    }

    input.addEventListener('focus', () => { input.removeAttribute('readonly'); open(); });
    input.addEventListener('input', () => buildOptions(input.value));
    input.addEventListener('blur', () => { input.setAttribute('readonly', ''); setTimeout(close, 150); });
    input.addEventListener('keydown', e => {
        if (e.key === 'Escape') { close(); input.blur(); }
    });

    // Watch for external option changes (JS-rebuilt options)
    const observer = new MutationObserver(() => syncDisplay());
    observer.observe(selectEl, { childList: true, subtree: true });

    syncDisplay();
}

function initSearchableSelects() {
    document.querySelectorAll('select.form-select, select.form-select-sm').forEach(sel => {
        // Skip tiny selects (status, link_type etc.) with ≤5 static options
        if (sel.options.length <= 5 && !sel.id?.includes('Filter') && !sel.id?.includes('filter') && !sel.id?.includes('Select') && !sel.id?.includes('select')) return;
        makeSearchable(sel);
    });
}

// ── Utility ──────────────────────────────────────────────────
function truncate(str, max) {
    if (!str) return '';
    return str.length > max ? str.substring(0, max) + '...' : str;
}

function formatDate(dateStr) {
    if (!dateStr) return '-';
    return dateStr.substring(0, 16).replace('T', ' ');
}

function formatDateLocal(utcStr) {
    if (!utcStr) return '-';
    // SQLite datetime("now") is UTC — append Z so JS parses as UTC
    const d = new Date(utcStr.replace(' ', 'T') + (utcStr.includes('Z') || utcStr.includes('+') ? '' : 'Z'));
    if (isNaN(d)) return utcStr;
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function esc(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ── Order Page (Zamów i opublikuj) ──────────────────────────
let orderSites = [];
let orderCategories = [];
let orderGeneratedData = null; // {html_content, featured_image_data, featured_image_filename, inline_images: []}
let orderWpPosts = []; // existing posts for internal linking
let bulkOrderItems = [];
let bulkOrderPublishedUrls = [];

function initOrderPage() {
    api('GET', 'api/sites.php').then(sites => {
        orderSites = sites;
        // Auto-select site if navigated from publish page
        const preselected = sessionStorage.getItem('orderSiteId');
        if (preselected) {
            sessionStorage.removeItem('orderSiteId');
            const site = sites.find(s => s.id == preselected);
            if (site) {
                orderSelectSite(site.id, site.name);
            }
        }
    });
    // Toggle date range visibility
    const rdCb = document.getElementById('bulkOrderRandomDates');
    if (rdCb) {
        rdCb.addEventListener('change', () => {
            const range = document.getElementById('bulkOrderDateRange');
            if (range) range.style.cssText = rdCb.checked ? '' : 'display:none!important';
        });
    }
}

// ── Anthropic API Key ───────────────────────────────────────
async function loadAnthropicKey() {
    try {
        const r = await api('GET', 'api/settings.php?key=anthropic_api_key');
        document.getElementById('anthropicApiKeyInput').value = r.value || '';
    } catch (e) {}
}

async function saveAnthropicKey() {
    const key = document.getElementById('anthropicApiKeyInput').value.trim();
    try {
        await api('POST', 'api/settings.php', { key: 'anthropic_api_key', value: key });
        showToast('Klucz Anthropic API zapisany', 'success');
    } catch (e) {
        showToast('Blad zapisu: ' + e.message, 'error');
    }
}

// ── Site Searchable Dropdown (Single mode) ──────────────────
function orderShowSiteDropdown() {
    const dd = document.getElementById('orderSiteDropdown');
    orderRenderSiteOptions(dd, orderSites, 'orderSelectSite');
    dd.classList.add('show');
    document.addEventListener('click', function close(e) {
        if (!e.target.closest('#orderSiteSearch') && !e.target.closest('#orderSiteDropdown')) {
            dd.classList.remove('show');
            document.removeEventListener('click', close);
        }
    });
}

function orderFilterSites() {
    const q = document.getElementById('orderSiteSearch').value.toLowerCase();
    const dd = document.getElementById('orderSiteDropdown');
    const filtered = orderSites.filter(s => s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q));
    orderRenderSiteOptions(dd, filtered, 'orderSelectSite');
}

function orderRenderSiteOptions(dd, sites, fnName) {
    dd.innerHTML = sites.map(s =>
        `<a class="dropdown-item" href="#" onclick="${fnName}(${s.id}, '${esc(s.name)}'); return false;">${esc(s.name)} <small class="text-muted">${esc(s.url)}</small></a>`
    ).join('') || '<span class="dropdown-item text-muted">Brak wynikow</span>';
}

async function orderSelectSite(id, name) {
    document.getElementById('orderSiteId').value = id;
    document.getElementById('orderSiteSearch').value = name;
    document.getElementById('orderSiteDropdown').classList.remove('show');
    document.getElementById('orderSiteLabel').textContent = 'Ladowanie kategorii...';
    document.getElementById('orderFormCard').style.display = '';

    // Load categories
    try {
        const r = await api('GET', `api/wp-data.php?site_id=${id}&type=categories`);
        orderCategories = r;
        const catDD = document.getElementById('orderCategoryDropdown');
        catDD.innerHTML = r.map(c =>
            `<a class="dropdown-item" href="#" onclick="orderSelectCategory(${c.id}, '${esc(c.name)}'); return false;">${esc(c.name)}</a>`
        ).join('');
        // Also fill publish category select
        const pubCat = document.getElementById('orderPublishCategory');
        if (pubCat) {
            pubCat.innerHTML = '<option value="">-- brak --</option>' + r.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
        }
        document.getElementById('orderSiteLabel').textContent = `${r.length} kategorii`;
    } catch (e) {
        document.getElementById('orderSiteLabel').textContent = 'Blad ladowania kategorii';
    }
}

function orderShowCategoryDropdown() {
    const dd = document.getElementById('orderCategoryDropdown');
    dd.classList.add('show');
    document.addEventListener('click', function close(e) {
        if (!e.target.closest('#orderCategorySearch') && !e.target.closest('#orderCategoryDropdown')) {
            dd.classList.remove('show');
            document.removeEventListener('click', close);
        }
    });
}

function orderFilterCategories() {
    const q = document.getElementById('orderCategorySearch').value.toLowerCase();
    const dd = document.getElementById('orderCategoryDropdown');
    const filtered = orderCategories.filter(c => c.name.toLowerCase().includes(q));
    dd.innerHTML = filtered.map(c =>
        `<a class="dropdown-item" href="#" onclick="orderSelectCategory(${c.id}, '${esc(c.name)}'); return false;">${esc(c.name)}</a>`
    ).join('') || '<span class="dropdown-item text-muted">Brak wynikow</span>';
}

function orderSelectCategory(id, name) {
    document.getElementById('orderCategoryId').value = id;
    document.getElementById('orderCategorySearch').value = name;
    document.getElementById('orderCategoryDropdown').classList.remove('show');
}

// ── Generate Article (Single Mode) ──────────────────────────
// Generowanie artykułu w tle: start zadania + odpytywanie o postęp (api/generate-job.php).
// Gdy serwer nie może uruchomić procesu w tle — synchronicznie przez api/generate-article.php.
async function generateArticleRemote(payload, onProgress) {
    const start = await api('POST', 'api/generate-job.php', payload);
    if (start.error) throw new Error(start.error);
    if (start.fallback || !start.job_id) return api('POST', 'api/generate-article.php', payload);

    let shown = 0;
    const deadline = Date.now() + 30 * 60 * 1000;
    while (Date.now() < deadline) {
        await sleep(4000);
        let st;
        try {
            st = await api('GET', 'api/generate-job.php?id=' + encodeURIComponent(start.job_id));
        } catch (e) {
            continue;   // chwilowy błąd sieci — próbuj dalej
        }
        if (st.error && !st.status) throw new Error(st.error);
        (st.progress || []).slice(shown).forEach(p => onProgress && onProgress(p.msg));
        shown = (st.progress || []).length;
        if (st.status === 'done') return st.result;
        if (st.status === 'error') return { error: st.error || 'Generowanie nie powiodło się' };
    }
    return { error: 'Przekroczono czas oczekiwania na artykuł (30 min)' };
}

// Podsumowanie audytu artykułu z api/generate-article.php (checks + research)
function articleAuditSummaryHtml(article) {
    const checks = article.checks || [];
    const fails = checks.filter(c => c.status === 'FAIL');
    const warns = checks.filter(c => c.status === 'WARN');
    const sources = (article.research && article.research.sources) || [];
    let html = `<div class="small text-muted">  Research: ${sources.length ? esc(sources.join(' + ')) : 'brak (Senuto/SERP niedostępne)'}</div>`;
    if (fails.length) {
        html += `<div class="small text-warning"><i class="bi bi-exclamation-triangle"></i> Audyt: ${fails.map(c => esc(c.name + ': ' + c.message)).join('; ')}</div>`;
    } else {
        html += `<div class="small text-success"><i class="bi bi-check-circle"></i> Audyt zgodności OK${warns.length ? ' (uwagi: ' + warns.map(c => esc(c.name)).join(', ') + ')' : ''}</div>`;
    }
    (article.notes || []).forEach(n => { html += `<div class="small text-muted">  ${esc(n)}</div>`; });
    return html;
}

// Pobiera frazy wspierające z Senuto (z filtrem trafności) do pola fraz pomocniczych
async function orderFetchSenuto() {
    const mainKw = document.getElementById('orderMainKeyword').value.trim();
    const title = document.getElementById('orderTitle').value.trim();
    if (!mainKw) return showToast('Wpisz najpierw glowne slowo kluczowe', 'error');
    const btn = document.getElementById('orderSenutoBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Senuto...';
    try {
        const r = await api('POST', 'api/senuto-keywords.php', { main_keyword: mainKw, title });
        if (r.error) throw new Error(r.error);
        const field = document.getElementById('orderSecondaryKeywords');
        const existing = field.value.split(',').map(s => s.trim()).filter(Boolean);
        field.value = [...new Set([...existing, ...(r.supporting || [])])].join(', ');
        const q = (r.questions || []).length;
        showToast(`Senuto: ${(r.supporting || []).length} fraz${q ? ', ' + q + ' pytan (trafia do promptu przy generowaniu)' : ''}`, 'success');
    } catch (e) {
        showToast('Senuto: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="ti ti-search"></i> Frazy z Senuto';
    }
}

async function orderGenerate() {
    const title = document.getElementById('orderTitle').value.trim();
    const mainKw = document.getElementById('orderMainKeyword').value.trim();
    if (!title) { showToast('Wpisz tytul artykulu'); return; }
    if (!mainKw) { showToast('Wpisz glowne slowo kluczowe'); return; }
    const siteId = document.getElementById('orderSiteId').value;
    if (!siteId) { showToast('Wybierz strone zapleczowa'); return; }

    const secondaryKw = document.getElementById('orderSecondaryKeywords').value.trim();
    const notes = document.getElementById('orderNotes').value.trim();
    const lang = document.getElementById('orderLang').value;
    const wantInlineImages = document.getElementById('orderInlineImages').checked;

    const btn = document.getElementById('orderGenerateBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Generowanie...';

    document.getElementById('orderProgressCard').style.display = '';
    document.getElementById('orderEditCard').style.display = 'none';
    document.getElementById('orderResultCard').style.display = 'none';

    const bar = document.getElementById('orderProgressBar');
    const log = document.getElementById('orderProgressLog');
    log.innerHTML = '';

    orderGeneratedData = { html_content: '', featured_image_data: '', featured_image_filename: '', inline_images: [] };

    // Phase 1: Generate article text (0-40%)
    orderProgress(bar, 5, 'Generowanie tresci artykulu (Claude API)...');
    log.innerHTML += '<div><i class="bi bi-hourglass-split text-primary"></i> Generowanie tresci...</div>';

    try {
        log.innerHTML += '<div class="text-muted small">Research Senuto + analiza SERP, pisanie, audyt i korekta (kilka minut)...</div>';
        const category = (document.getElementById('orderCategorySearch')?.value || '').trim();
        const article = await generateArticleRemote({
            title, main_keyword: mainKw, secondary_keywords: secondaryKw, notes, lang, category
        }, msg => { log.innerHTML += `<div class="text-muted small">  ${esc(msg)}</div>`; });
        if (article.error) throw new Error(article.error);

        orderGeneratedData.html_content = article.html_content;
        orderGeneratedData.markdown = article.markdown;
        orderGeneratedData.proofread = !!article.proofread;
        log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> Tresc wygenerowana (${article.char_count} znakow, ~$${article.cost_usd ?? '?'})</div>`;
        log.innerHTML += articleAuditSummaryHtml(article);
        orderProgress(bar, 30, 'Tresc gotowa');
    } catch (e) {
        log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> Blad: ${esc(e.message)}</div>`;
        btn.disabled = false;
        btn.innerHTML = '<i class="bi bi-stars"></i> Generuj artykul';
        return;
    }

    // Phase 1b: Proofreading (30-40%) — pomijana, gdy pipeline zrobił już korektę
    orderProgress(bar, 32, 'Korekta ortograficzna...');
    if (!orderGeneratedData.proofread) log.innerHTML += '<div><i class="bi bi-hourglass-split text-primary"></i> Korekta ortograficzna...</div>';
    if (!orderGeneratedData.proofread) try {
        const proof = await api('POST', 'api/proofread-article.php', {
            markdown: orderGeneratedData.markdown, lang
        });
        if (!proof.error && proof.html_content) {
            orderGeneratedData.html_content = proof.html_content;
            orderGeneratedData.markdown = proof.markdown;
            log.innerHTML += '<div class="text-success"><i class="bi bi-check-circle"></i> Korekta zakonczona</div>';
        }
    } catch (e) {
        log.innerHTML += `<div class="text-warning"><i class="bi bi-exclamation-triangle"></i> Korekta: ${esc(e.message)}</div>`;
    }
    orderProgress(bar, 40, 'Korekta gotowa');

    // Phase 2: Generate featured image (40-60%)
    orderProgress(bar, 45, 'Generowanie grafiki wyrozniajacej...');
    log.innerHTML += '<div><i class="bi bi-hourglass-split text-primary"></i> Generowanie grafiki wyrozniajacej...</div>';

    try {
        const img = await api('POST', 'api/gemini-generate.php', { title });
        if (img.error) throw new Error(img.error);
        orderGeneratedData.featured_image_data = img.image_data;
        orderGeneratedData.featured_image_filename = slugifyText(title) + '.jpg';
        log.innerHTML += '<div class="text-success"><i class="bi bi-check-circle"></i> Grafika wyroznajaca wygenerowana</div>';
    } catch (e) {
        log.innerHTML += `<div class="text-warning"><i class="bi bi-exclamation-triangle"></i> Grafika: ${esc(e.message)}</div>`;
    }
    orderProgress(bar, 60, 'Grafika gotowa');

    // Phase 3: Generate inline images (60-85%)
    if (wantInlineImages && orderGeneratedData.html_content) {
        const h2Titles = extractH2Titles(orderGeneratedData.html_content);
        const toGenerate = h2Titles.slice(0, 3); // max 3 inline images

        for (let i = 0; i < toGenerate.length; i++) {
            const pct = 60 + Math.round((i + 1) / toGenerate.length * 25);
            orderProgress(bar, pct, `Grafika w tekscie ${i + 1}/${toGenerate.length}...`);
            log.innerHTML += `<div><i class="bi bi-hourglass-split text-primary"></i> Grafika: ${esc(toGenerate[i])}...</div>`;

            try {
                const img = await api('POST', 'api/generate-inline-image.php', {
                    section_title: toGenerate[i], article_title: title
                });
                if (img.error) throw new Error(img.error);
                orderGeneratedData.inline_images.push({
                    section_title: toGenerate[i],
                    image_data: img.image_data,
                    image_filename: img.image_filename,
                    alt_text: img.alt_text,
                });
                log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> Grafika: ${esc(toGenerate[i])}</div>`;
            } catch (e) {
                log.innerHTML += `<div class="text-warning"><i class="bi bi-exclamation-triangle"></i> ${esc(e.message)}</div>`;
            }

            if (i < toGenerate.length - 1) await sleep(1000);
        }
    }

    // Phase 4: Internal linking (85-100%)
    orderProgress(bar, 88, 'Finalizacja...');

    // Insert inline images into content
    if (orderGeneratedData.inline_images.length > 0) {
        orderGeneratedData.html_content = insertInlineImages(
            orderGeneratedData.html_content, orderGeneratedData.inline_images
        );
    }

    orderProgress(bar, 100, 'Gotowe!');
    log.innerHTML += '<div class="text-success fw-bold mt-2"><i class="bi bi-check-circle-fill"></i> Artykul gotowy do edycji i publikacji</div>';

    // Show edit card
    document.getElementById('orderEditCard').style.display = '';
    document.getElementById('orderEditTitle').value = title;
    document.getElementById('orderEditContent').innerHTML = orderGeneratedData.html_content;
    updateOrderCharCount();

    // Featured image preview
    if (orderGeneratedData.featured_image_data) {
        document.getElementById('orderFeaturedPreview').innerHTML =
            `<img src="data:image/jpeg;base64,${orderGeneratedData.featured_image_data}" class="img-fluid rounded">`;
    }

    // Set category if selected
    const catId = document.getElementById('orderCategoryId').value;
    if (catId) document.getElementById('orderPublishCategory').value = catId;

    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-stars"></i> Generuj artykul';
}

function orderProgress(bar, pct, text) {
    bar.style.width = pct + '%';
    bar.textContent = text || (pct + '%');
}

// ── Rich Text Editor Toolbar Functions ───────────────────────
function editorCmd(command, value) {
    document.getElementById('orderEditContent').focus();
    document.execCommand(command, false, value || null);
    updateOrderCharCount();
}

function editorHeading(tag) {
    document.getElementById('orderEditContent').focus();
    document.execCommand('formatBlock', false, '<' + tag + '>');
    updateOrderCharCount();
}

function editorInsertLink() {
    const editor = document.getElementById('orderEditContent');
    editor.focus();

    // Check if cursor is inside an existing link
    const sel = window.getSelection();
    let existingLink = null;
    if (sel.rangeCount > 0) {
        let node = sel.getRangeAt(0).commonAncestorContainer;
        while (node && node !== editor) {
            if (node.nodeName === 'A') { existingLink = node; break; }
            node = node.parentNode;
        }
    }

    const currentUrl = existingLink ? existingLink.href : '';
    const currentTarget = existingLink ? (existingLink.target || '') : '_blank';
    const selectedText = sel.toString();

    // Build a small modal-like prompt
    const url = prompt('URL linku:', currentUrl || 'https://');
    if (url === null) return; // cancelled
    if (!url.trim()) {
        // Empty URL = remove link
        if (existingLink) {
            const text = existingLink.textContent;
            existingLink.replaceWith(document.createTextNode(text));
        }
        return;
    }

    const openInNew = confirm('Otworzyc w nowej karcie? (OK = tak, Anuluj = nie)');

    if (existingLink) {
        // Update existing link
        existingLink.href = url;
        existingLink.target = openInNew ? '_blank' : '';
        if (openInNew) existingLink.rel = 'noopener noreferrer';
        else existingLink.removeAttribute('rel');
    } else {
        // Create new link
        if (!selectedText) {
            const linkText = prompt('Tekst linku:', '');
            if (!linkText) return;
            const a = document.createElement('a');
            a.href = url;
            a.textContent = linkText;
            if (openInNew) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
            const range = sel.getRangeAt(0);
            range.deleteContents();
            range.insertNode(a);
            // Move cursor after link
            range.setStartAfter(a);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
        } else {
            document.execCommand('createLink', false, url);
            // Find the newly created link and set target
            if (openInNew) {
                const links = editor.querySelectorAll('a[href="' + CSS.escape(url) + '"]');
                links.forEach(a => {
                    if (!a.target) {
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                    }
                });
            }
        }
    }
    updateOrderCharCount();
}

function editorRemoveLink() {
    const editor = document.getElementById('orderEditContent');
    editor.focus();
    const sel = window.getSelection();
    if (sel.rangeCount === 0) return;

    let node = sel.getRangeAt(0).commonAncestorContainer;
    while (node && node !== editor) {
        if (node.nodeName === 'A') {
            const text = node.textContent;
            node.replaceWith(document.createTextNode(text));
            return;
        }
        node = node.parentNode;
    }
    // Fallback: use execCommand
    document.execCommand('unlink', false, null);
}

let orderSourceMode = false;
function editorToggleSource() {
    const editor = document.getElementById('orderEditContent');
    const source = document.getElementById('orderEditSource');
    const btn = document.getElementById('orderToggleSourceBtn');

    if (!orderSourceMode) {
        // Switch to source view
        source.value = editor.innerHTML;
        editor.style.display = 'none';
        source.style.display = '';
        btn.classList.add('active');
        orderSourceMode = true;
    } else {
        // Switch back to WYSIWYG
        editor.innerHTML = source.value;
        source.style.display = 'none';
        editor.style.display = '';
        btn.classList.remove('active');
        orderSourceMode = false;
        updateOrderCharCount();
    }
}

function updateOrderCharCount() {
    const el = document.getElementById('orderEditContent');
    if (!el) return;
    const text = el.innerText || el.textContent || '';
    document.getElementById('orderCharCount').textContent = `${text.length} znakow`;
}

// Watch for content changes
document.addEventListener('input', function(e) {
    if (e.target.id === 'orderEditContent') updateOrderCharCount();
});

async function orderRegenerateFeatured() {
    const title = document.getElementById('orderEditTitle').value.trim();
    if (!title) return;
    const preview = document.getElementById('orderFeaturedPreview');
    preview.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Generowanie...';
    try {
        const img = await api('POST', 'api/gemini-generate.php', { title });
        if (img.error) throw new Error(img.error);
        orderGeneratedData.featured_image_data = img.image_data;
        orderGeneratedData.featured_image_filename = slugifyText(title) + '.jpg';
        preview.innerHTML = `<img src="data:image/jpeg;base64,${img.image_data}" class="img-fluid rounded">`;
    } catch (e) {
        preview.innerHTML = `<span class="text-danger">${esc(e.message)}</span>`;
    }
}

// ── Publish (Single Mode) ───────────────────────────────────
async function orderPublish() {
    // Sync source mode back to editor if active
    if (orderSourceMode) editorToggleSource();

    const siteId = document.getElementById('orderSiteId').value;
    const title = document.getElementById('orderEditTitle').value.trim();
    const content = sanitizeArticleHtml(document.getElementById('orderEditContent').innerHTML);
    const categoryId = document.getElementById('orderPublishCategory').value;
    const status = document.getElementById('orderPublishStatus').value;
    const publishDate = document.getElementById('orderPublishDate').value;
    const speedLinks = document.getElementById('orderSpeedLinks').checked;

    if (!title || !content) { showToast('Brak tytulu lub tresci'); return; }

    const btn = document.getElementById('orderPublishBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Publikowanie...';

    document.getElementById('orderResultCard').style.display = '';
    const log = document.getElementById('orderResultLog');
    log.innerHTML = '<div><i class="bi bi-hourglass-split text-primary"></i> Publikowanie artykulu...</div>';

    try {
        // Upload featured image first if exists
        let mediaId = 0;
        if (orderGeneratedData.featured_image_data) {
            log.innerHTML += '<div><i class="bi bi-hourglass-split text-primary"></i> Przesylanie grafiki wyrozniajacej...</div>';
            const uploadResult = await api('POST', 'api/upload-image.php', {
                site_id: parseInt(siteId),
                image_data: orderGeneratedData.featured_image_data,
                image_filename: orderGeneratedData.featured_image_filename,
                keep_filename: true,
            });
            if (uploadResult.media_id) mediaId = uploadResult.media_id;
        }

        // Upload inline images and replace src in content
        let finalContent = content;
        if (orderGeneratedData.inline_images.length > 0) {
            log.innerHTML += '<div><i class="bi bi-hourglass-split text-primary"></i> Przesylanie grafik w tekscie...</div>';
            for (let idx = 0; idx < orderGeneratedData.inline_images.length; idx++) {
                const img = orderGeneratedData.inline_images[idx];
                try {
                    const uploadResult = await api('POST', 'api/upload-image.php', {
                        site_id: parseInt(siteId),
                        image_data: img.image_data,
                        image_filename: img.image_filename,
                        keep_filename: true,
                    });
                    if (uploadResult.url) {
                        finalContent = replaceInlineImageSrc(finalContent, idx, uploadResult.url);
                    }
                } catch (e) {
                    // Continue with base64 if upload fails
                }
                await sleep(500);
            }
        }

        // Create post
        const postData = {
            site_id: parseInt(siteId),
            title,
            content: finalContent,
            status,
            category_id: parseInt(categoryId) || 0,
            publish_date: publishDate,
        };
        if (mediaId) postData.media_id = mediaId;

        const result = await api('POST', 'api/publish.php', postData);

        if (result.error) throw new Error(result.error);

        log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> Artykul opublikowany: <a href="${esc(result.post_url)}" target="_blank">${esc(result.post_url)}</a></div>`;

        // Indeksacja (Rapid URL Indexer)
        if (speedLinks && result.post_url) {
            log.innerHTML += '<div><i class="bi bi-hourglass-split text-primary"></i> Wysylanie do indeksacji (Rapid URL Indexer)...</div>';
            const slResult = await submitToRapidIndexer([result.post_url]);
            if (slResult && slResult.error) {
                log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> Rapid Indexer: ${esc(slResult.error)}</div>`;
            } else if (slResult) {
                let msg = `Rapid Indexer: wyslano do indeksacji`;
                if (slResult.project_id) msg += ` (projekt #${esc(String(slResult.project_id))})`;
                log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> ${msg}</div>`;
            }
        }

        // Extract and save links
        if (result.post_url) {
            try {
                await extractAndSaveLinks(parseInt(siteId), result.post_url, title, finalContent);
            } catch (e) {}
        }

        // Show "Publikuj kolejny" button
        log.innerHTML += `<div class="mt-3"><button class="btn btn-primary" onclick="orderReset()"><i class="bi bi-plus-lg"></i> Publikuj kolejny</button></div>`;

    } catch (e) {
        log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> Blad: ${esc(e.message)}</div>`;
    }

    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-send"></i> Opublikuj artykul';
}

function orderReset() {
    // Reset form for next article
    document.getElementById('orderTitle').value = '';
    document.getElementById('orderMainKeyword').value = '';
    document.getElementById('orderSecondaryKeywords').value = '';
    document.getElementById('orderNotes').value = '';
    document.getElementById('orderLang').value = 'pl';
    document.getElementById('orderInlineImages').checked = false;
    document.getElementById('orderProgressCard').style.display = 'none';
    document.getElementById('orderEditCard').style.display = 'none';
    document.getElementById('orderResultCard').style.display = 'none';
    document.getElementById('orderProgressLog').innerHTML = '';
    document.getElementById('orderResultLog').innerHTML = '';
    document.getElementById('orderProgressBar').style.width = '0%';
    document.getElementById('orderProgressBar').textContent = '0%';
    document.getElementById('orderFeaturedPreview').innerHTML = '<span class="text-muted">Brak</span>';
    document.getElementById('orderEditContent').innerHTML = '';
    orderGeneratedData = null;
    // Scroll to form
    document.getElementById('orderFormCard').scrollIntoView({ behavior: 'smooth' });
}

// ── Bulk Mode ───────────────────────────────────────────────
function bulkOrderShowSiteDropdown() {
    const dd = document.getElementById('bulkOrderSiteDropdown');
    orderRenderSiteOptions(dd, orderSites, 'bulkOrderSelectSite');
    dd.classList.add('show');
    document.addEventListener('click', function close(e) {
        if (!e.target.closest('#bulkOrderSiteSearch') && !e.target.closest('#bulkOrderSiteDropdown')) {
            dd.classList.remove('show');
            document.removeEventListener('click', close);
        }
    });
}

function bulkOrderFilterSites() {
    const q = document.getElementById('bulkOrderSiteSearch').value.toLowerCase();
    const dd = document.getElementById('bulkOrderSiteDropdown');
    const filtered = orderSites.filter(s => s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q));
    orderRenderSiteOptions(dd, filtered, 'bulkOrderSelectSite');
}

let bulkOrderCategories = []; // WP categories for matching
let bulkOrderAuthors = []; // WP authors

async function bulkOrderSelectSite(id, name) {
    document.getElementById('bulkOrderSiteId').value = id;
    document.getElementById('bulkOrderSiteSearch').value = name;
    document.getElementById('bulkOrderSiteDropdown').classList.remove('show');
    document.getElementById('bulkOrderUploadCard').style.display = '';

    // Load categories and authors in parallel
    const [catResult, authResult] = await Promise.allSettled([
        api('GET', `api/wp-data.php?site_id=${id}&type=categories`),
        api('GET', `api/wp-data.php?site_id=${id}&type=authors`),
    ]);

    if (catResult.status === 'fulfilled') {
        bulkOrderCategories = catResult.value;
        const sel = document.getElementById('bulkOrderFallbackCategory');
        sel.innerHTML = '<option value="">-- brak --</option>' + catResult.value.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    }

    if (authResult.status === 'fulfilled') {
        bulkOrderAuthors = authResult.value;
        const authSel = document.getElementById('bulkOrderDefaultAuthor');
        authSel.innerHTML = '<option value="">-- brak (domyślny WP) --</option>' + authResult.value.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
        // Build random author checkboxes
        const checksDiv = document.getElementById('bulkOrderRandomAuthorsChecks');
        checksDiv.innerHTML = authResult.value.map(a =>
            `<div class="form-check form-check-inline"><input class="form-check-input bulk-author-check" type="checkbox" value="${a.id}" id="bulkAuth${a.id}" checked><label class="form-check-label small" for="bulkAuth${a.id}">${esc(a.name)}</label></div>`
        ).join('');
    }
}

function matchBulkCategory(csvCategoryName) {
    if (!csvCategoryName) return { id: 0, name: '' };
    const lower = csvCategoryName.toLowerCase().trim();
    for (const cat of bulkOrderCategories) {
        if (cat.name.toLowerCase().trim() === lower) return cat;
    }
    return { id: 0, name: csvCategoryName + ' (?)' };
}

// ── Bulk file parsing (CSV + XLSX) with column mapping ──────
let bulkOrderParsedData = null; // { headers: [], rows: [] }

async function bulkOrderParseFile(input) {
    const file = input.files[0];
    if (!file) return;

    const statusEl = document.getElementById('bulkOrderFileStatus');
    statusEl.textContent = 'Wczytywanie pliku...';

    const formData = new FormData();
    formData.append('file', file);

    try {
        const resp = await fetch('api/parse-bulk-file.php', {
            method: 'POST',
            body: formData,
        });
        const data = await resp.json();
        if (data.error) { showToast(data.error, 'error'); statusEl.textContent = ''; return; }

        bulkOrderParsedData = data;
        statusEl.textContent = `${file.name} — ${data.rows.length} wierszy`;

        // Show mapping modal
        bulkOrderShowMapping(data);
    } catch (e) {
        showToast('Błąd parsowania pliku: ' + e.message, 'error');
        statusEl.textContent = '';
    }
    input.value = '';
}

function bulkOrderShowMapping(data) {
    const headers = data.headers;
    const fields = [
        { id: 'mapColTitle', patterns: ['tytuł', 'tytul', 'title', 'temat', 'nazwa'], required: true },
        { id: 'mapColMainKw', patterns: ['główne', 'glowne', 'main', 'keyword', 'słowo kluczowe', 'slowo kluczowe', 'kw'], required: true },
        { id: 'mapColSecondaryKw', patterns: ['pomocnicze', 'poboczne', 'secondary', 'dodatkowe kw', 'słowa kluczowe poboczne'], required: false },
        { id: 'mapColNotes', patterns: ['dodatkowe informacje', 'notatki', 'notes', 'info', 'wskazówki', 'wskazowki', 'opis'], required: false },
        { id: 'mapColCategory', patterns: ['kategoria', 'category', 'cat', 'katalog', 'dział', 'dzial'], required: false },
        { id: 'mapColLang', patterns: ['język', 'jezyk', 'lang', 'language'], required: false },
    ];

    // Auto-detect mapping
    for (const field of fields) {
        const sel = document.getElementById(field.id);
        sel.innerHTML = '<option value="">— pomiń —</option>' +
            headers.map((h, i) => `<option value="${i}">${esc(h)}</option>`).join('');

        // Try to auto-match by header name
        let matched = false;
        for (let i = 0; i < headers.length; i++) {
            const lower = headers[i].toLowerCase().trim();
            for (const p of field.patterns) {
                if (lower.includes(p)) {
                    sel.value = String(i);
                    matched = true;
                    break;
                }
            }
            if (matched) break;
        }
    }

    // Preview table
    const previewHead = document.querySelector('#bulkOrderPreviewTable thead tr');
    previewHead.innerHTML = headers.map(h => `<th class="small">${esc(h)}</th>`).join('');

    const previewBody = document.querySelector('#bulkOrderPreviewTable tbody');
    const previewRows = data.rows.slice(0, 5);
    previewBody.innerHTML = previewRows.map(row => {
        return '<tr>' + headers.map((_, i) => `<td class="small">${esc(truncate(row[i] || '', 80))}</td>`).join('') + '</tr>';
    }).join('');

    // Show modal
    const modal = new bootstrap.Modal(document.getElementById('bulkOrderMappingModal'));
    modal.show();
}

function bulkOrderCancelMapping() {
    bulkOrderParsedData = null;
    document.getElementById('bulkOrderFileStatus').textContent = '';
}

function bulkOrderApplyMapping() {
    if (!bulkOrderParsedData) return;

    const colTitle = document.getElementById('mapColTitle').value;
    const colMainKw = document.getElementById('mapColMainKw').value;
    const colSecKw = document.getElementById('mapColSecondaryKw').value;
    const colNotes = document.getElementById('mapColNotes').value;
    const colCategory = document.getElementById('mapColCategory').value;
    const colLang = document.getElementById('mapColLang').value;

    if (colTitle === '') { showToast('Kolumna "Tytuł" jest wymagana', 'error'); return; }
    if (colMainKw === '') { showToast('Kolumna "Główne słowo kluczowe" jest wymagana', 'error'); return; }

    bulkOrderItems = [];
    for (const row of bulkOrderParsedData.rows) {
        const title = (row[parseInt(colTitle)] || '').trim();
        if (!title) continue;

        const csvCategory = colCategory !== '' ? (row[parseInt(colCategory)] || '').trim() : '';
        const matched = matchBulkCategory(csvCategory);

        bulkOrderItems.push({
            title,
            main_keyword: (row[parseInt(colMainKw)] || '').trim(),
            secondary_keywords: colSecKw !== '' ? (row[parseInt(colSecKw)] || '').trim() : '',
            category_name: csvCategory,
            category_id: matched.id,
            category_matched: matched.id > 0,
            notes: colNotes !== '' ? (row[parseInt(colNotes)] || '').trim() : '',
            lang: colLang !== '' ? (row[parseInt(colLang)] || '').trim() : '',
            selected: true,
            publish_date: '',
            author_id: 0,
            status: 'pending',
        });
    }

    // Close modal
    const modal = bootstrap.Modal.getInstance(document.getElementById('bulkOrderMappingModal'));
    if (modal) modal.hide();
    bulkOrderParsedData = null;

    if (bulkOrderItems.length === 0) {
        showToast('Plik nie zawiera artykułów', 'warning');
        return;
    }

    showToast(`Wczytano ${bulkOrderItems.length} artykułów`, 'success');

    // Show category mapping step if there are unmapped categories from the file
    const uniqueFileCats = [...new Set(bulkOrderItems.map(i => i.category_name).filter(n => n))];
    if (uniqueFileCats.length > 0) {
        bulkOrderShowCategoryMapping(uniqueFileCats);
    } else {
        bulkOrderShowArticleTable();
    }
}

function bulkOrderShowCategoryMapping(uniqueFileCats) {
    const tbody = document.querySelector('#bulkOrderCategoryMapTable tbody');
    const wpOptions = '<option value="">-- brak --</option>' + bulkOrderCategories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');

    tbody.innerHTML = uniqueFileCats.map((catName, i) => {
        const count = bulkOrderItems.filter(it => it.category_name === catName).length;
        const matched = matchBulkCategory(catName);
        const selHtml = `<select class="form-select form-select-sm bulk-cat-map" data-file-cat="${esc(catName)}">${wpOptions}</select>`;
        return `<tr>
            <td><code>${esc(catName)}</code></td>
            <td class="text-center">${count}</td>
            <td>${selHtml}</td>
        </tr>`;
    }).join('');

    // Auto-select matched categories
    tbody.querySelectorAll('select.bulk-cat-map').forEach(sel => {
        const fileCat = sel.dataset.fileCat;
        const matched = matchBulkCategory(fileCat);
        if (matched.id > 0) sel.value = String(matched.id);
    });

    document.getElementById('bulkOrderCategoryMapCard').style.display = '';
}

function bulkOrderApplyCategoryMapping() {
    // Read mappings from the table
    document.querySelectorAll('select.bulk-cat-map').forEach(sel => {
        const fileCat = sel.dataset.fileCat;
        const wpCatId = parseInt(sel.value) || 0;
        bulkOrderItems.forEach(item => {
            if (item.category_name === fileCat) {
                item.category_id = wpCatId;
                item.category_matched = wpCatId > 0;
            }
        });
    });
    document.getElementById('bulkOrderCategoryMapCard').style.display = 'none';
    bulkOrderShowArticleTable();
}

function bulkOrderSkipCategoryMapping() {
    document.getElementById('bulkOrderCategoryMapCard').style.display = 'none';
    bulkOrderShowArticleTable();
}

function bulkOrderShowArticleTable() {
    renderBulkOrderTable();
    document.getElementById('bulkOrderTableCard').style.display = '';
}

function renderBulkOrderTable() {
    const authorMode = (document.getElementById('bulkOrderAuthorMode') || {}).value || 'default';
    const showAuthorCol = authorMode === 'manual';
    const tbody = document.querySelector('#bulkOrderTable tbody');
    tbody.innerHTML = bulkOrderItems.map((item, i) => {
        const statusBadge = {
            pending: statusDot('secondary', 'Oczekuje'),
            skipped: statusDot('secondary', 'Pominięto'),
            generating: statusDot('blue', 'Generowanie...', true),
            publishing: statusDot('blue', 'Publikowanie...', true),
            done: statusDot('green', 'Gotowe'),
            error: statusDot('red', 'Błąd'),
        }[item.status] || '';
        let catOptions = '<option value="">-- brak --</option>' + bulkOrderCategories.map(c => {
            const sel = (item.category_id && item.category_id == c.id) ? ' selected' : '';
            return `<option value="${c.id}"${sel}>${esc(c.name)}</option>`;
        }).join('');
        const catCell = `<select class="form-select form-select-sm" style="min-width:120px" onchange="bulkOrderSetCategory(${i}, this.value)">${catOptions}</select>`;

        // Author cell (manual mode)
        let authorCell = '';
        if (showAuthorCol) {
            let authOptions = '<option value="">-- domyślny --</option>' + bulkOrderAuthors.map(a => {
                const sel = (item.author_id && item.author_id == a.id) ? ' selected' : '';
                return `<option value="${a.id}"${sel}>${esc(a.name)}</option>`;
            }).join('');
            authorCell = `<td><select class="form-select form-select-sm" style="min-width:120px" onchange="bulkOrderSetAuthor(${i}, this.value)">${authOptions}</select></td>`;
        } else {
            const authorName = bulkOrderGetAuthorName(item.author_id);
            authorCell = `<td>${authorName ? `<small>${esc(authorName)}</small>` : '<span class="text-muted">dom.</span>'}</td>`;
        }

        const checked = item.selected ? 'checked' : '';
        const rowClass = item.selected ? '' : 'class="table-light text-muted"';
        const dateVal = item.publish_date || '';
        return `<tr ${rowClass}>
            <td><input type="checkbox" class="form-check-input" ${checked} onchange="bulkOrderToggleItem(${i}, this.checked)"></td>
            <td>${i + 1}</td>
            <td>${esc(item.title)}</td>
            <td>${esc(item.main_keyword)}</td>
            <td>${esc(item.secondary_keywords)}</td>
            <td>${catCell}</td>
            ${authorCell}
            <td>${item.lang ? `<small>${esc(item.lang.toUpperCase())}</small>` : '<span class="text-muted">dom.</span>'}</td>
            <td>${dateVal ? `<small>${esc(dateVal)}</small>` : '<span class="text-muted">teraz</span>'}</td>
            <td>${item.notes ? `<small>${esc(truncate(item.notes, 50))}</small>` : '<span class="text-muted">-</span>'}</td>
            <td>${statusBadge}${item.url ? ` <a href="${esc(item.url)}" target="_blank" class="small">link</a>` : ''}${item.errorMsg ? ` <small class="text-danger">${esc(item.errorMsg)}</small>` : ''}</td>
        </tr>`;
    }).join('');
    bulkOrderUpdateSelectedCount();
}

function bulkOrderGetAuthorName(authorId) {
    if (!authorId) return '';
    const a = bulkOrderAuthors.find(a => a.id == authorId);
    return a ? a.name : '';
}

function bulkOrderSetAuthor(index, authorId) {
    bulkOrderItems[index].author_id = parseInt(authorId) || 0;
}

function bulkOrderAuthorModeChanged() {
    const mode = document.getElementById('bulkOrderAuthorMode').value;
    document.getElementById('bulkOrderDefaultAuthorWrap').style.display = mode === 'default' ? '' : 'none';
    document.getElementById('bulkOrderRandomAuthorsWrap').style.display = mode === 'random' ? '' : 'none';

    // Reset author assignments when switching modes
    if (mode === 'default') {
        bulkOrderItems.forEach(item => { item.author_id = 0; });
    } else if (mode === 'random') {
        bulkOrderAssignRandomAuthors();
    } else {
        bulkOrderItems.forEach(item => { item.author_id = 0; });
    }
    renderBulkOrderTable();
}

function bulkOrderAssignRandomAuthors() {
    const checked = document.querySelectorAll('.bulk-author-check:checked');
    const authorIds = Array.from(checked).map(c => parseInt(c.value));
    if (authorIds.length === 0) { showToast('Zaznacz przynajmniej jednego autora', 'warning'); return; }
    bulkOrderItems.forEach(item => {
        item.author_id = authorIds[Math.floor(Math.random() * authorIds.length)];
    });
    renderBulkOrderTable();
}

function bulkOrderToggleItem(index, checked) {
    bulkOrderItems[index].selected = checked;
    const allChecked = bulkOrderItems.every(i => i.selected);
    const selectAllEl = document.getElementById('bulkOrderSelectAll');
    if (selectAllEl) selectAllEl.checked = allChecked;
    renderBulkOrderTable();
}

function bulkOrderToggleAll(checked) {
    bulkOrderItems.forEach(item => { item.selected = checked; });
    renderBulkOrderTable();
}

function bulkOrderSetCategory(index, catId) {
    bulkOrderItems[index].category_id = parseInt(catId) || 0;
}

function bulkOrderUpdateSelectedCount() {
    const el = document.getElementById('bulkOrderSelectedCount');
    if (!el) return;
    const selected = bulkOrderItems.filter(i => i.selected).length;
    el.textContent = `Zaznaczono: ${selected} / ${bulkOrderItems.length}`;
}

function bulkOrderAssignRandomDates() {
    const fromStr = document.getElementById('bulkOrderDateFrom').value;
    const toStr = document.getElementById('bulkOrderDateTo').value;
    if (!fromStr || !toStr) { showToast('Podaj zakres dat (Od i Do)'); return; }
    const fromMs = new Date(fromStr + 'T00:00:00').getTime();
    const toMs = new Date(toStr + 'T23:59:59').getTime();
    if (fromMs > toMs) { showToast('Data "Od" musi byc przed data "Do"'); return; }

    // Generate random timestamps, then sort chronologically
    const randomDates = bulkOrderItems.map(() => {
        const ms = fromMs + Math.random() * (toMs - fromMs);
        const d = new Date(ms);
        // Random hour 6-22
        d.setHours(6 + Math.floor(Math.random() * 16), Math.floor(Math.random() * 60));
        return d;
    });
    randomDates.sort((a, b) => a - b);

    const pad = n => String(n).padStart(2, '0');
    bulkOrderItems.forEach((item, i) => {
        const d = randomDates[i];
        item.publish_date = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    });
    renderBulkOrderTable();
}

async function bulkOrderStart() {
    const siteId = document.getElementById('bulkOrderSiteId').value;
    if (!siteId) { showToast('Wybierz strone'); return; }

    const selectedItems = bulkOrderItems.filter(i => i.selected);
    if (selectedItems.length === 0) { showToast('Zaznacz przynajmniej jeden artykul'); return; }

    const fallbackCategoryId = document.getElementById('bulkOrderFallbackCategory').value;
    const fallbackLang = document.getElementById('bulkOrderLang').value || 'pl';
    const wantInlineImages = document.getElementById('bulkOrderInlineImages').checked;
    const wantSpeedLinks = document.getElementById('bulkOrderSpeedLinks').checked;
    const globalNotes = (document.getElementById('bulkOrderGlobalNotes').value || '').trim();
    const publishStatus = (document.getElementById('bulkOrderPublishStatus') || {}).value || 'publish';

    const btn = document.getElementById('bulkOrderStartBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Generowanie...';

    document.getElementById('bulkOrderProgressCard').style.display = '';
    const bar = document.getElementById('bulkOrderProgressBar');
    const log = document.getElementById('bulkOrderLog');
    log.innerHTML = '';
    bulkOrderPublishedUrls = [];

    // Mark unselected as skipped
    bulkOrderItems.forEach(item => {
        if (!item.selected && item.status === 'pending') item.status = 'skipped';
    });
    renderBulkOrderTable();

    const total = selectedItems.length;
    let processed = 0;

    for (let i = 0; i < bulkOrderItems.length; i++) {
        const item = bulkOrderItems[i];
        if (!item.selected) continue;
        processed++;
        const pctBase = Math.round(processed / total * 100);
        bar.style.width = pctBase + '%';
        bar.textContent = `Artykul ${processed}/${total}`;

        item.status = 'generating';
        renderBulkOrderTable();
        log.innerHTML += `<div class="mt-1"><strong>${i + 1}/${total}: ${esc(item.title)}</strong></div>`;

        try {
            // 1. Generate article
            log.innerHTML += `<div class="text-muted small">  Generowanie tresci...</div>`;
            // Combine per-item notes with global notes; use per-item or fallback lang
            const itemNotes = [item.notes, globalNotes].filter(n => n).join('\n');
            const itemLang = item.lang || fallbackLang;
            const article = await generateArticleRemote({
                title: item.title,
                main_keyword: item.main_keyword,
                secondary_keywords: item.secondary_keywords,
                notes: itemNotes,
                lang: itemLang,
                category: item.category_name || '',
            }, msg => { log.innerHTML += `<div class="text-muted small">    ${esc(msg)}</div>`; });
            if (article.error) throw new Error(article.error);

            let htmlContent = article.html_content;
            let articleMarkdown = article.markdown || '';
            log.innerHTML += articleAuditSummaryHtml(article);

            // 1b. Proofreading pass — pomijana, gdy pipeline zrobił już korektę
            if (!article.proofread) log.innerHTML += `<div class="text-muted small">  Korekta ortograficzna...</div>`;
            if (!article.proofread) try {
                const proof = await api('POST', 'api/proofread-article.php', {
                    markdown: articleMarkdown, lang: itemLang
                });
                if (!proof.error && proof.html_content) {
                    htmlContent = proof.html_content;
                }
            } catch (e) {}

            // 2. Generate featured image
            log.innerHTML += `<div class="text-muted small">  Grafika wyroznajaca...</div>`;
            let featuredImageData = '', featuredImageFilename = '';
            try {
                const img = await api('POST', 'api/gemini-generate.php', { title: item.title });
                if (!img.error) {
                    featuredImageData = img.image_data;
                    featuredImageFilename = slugifyText(item.title) + '.jpg';
                }
            } catch (e) {}

            // 3. Inline images
            let inlineImgs = [];
            if (wantInlineImages) {
                const h2s = extractH2Titles(htmlContent).slice(0, 3);
                for (const h2 of h2s) {
                    try {
                        const img = await api('POST', 'api/generate-inline-image.php', {
                            section_title: h2, article_title: item.title
                        });
                        if (!img.error) {
                            inlineImgs.push({ section_title: h2, image_data: img.image_data, image_filename: img.image_filename, alt_text: img.alt_text });
                        }
                    } catch (e) {}
                    await sleep(1000);
                }
            }

            // 4. Insert inline images
            if (inlineImgs.length > 0) {
                htmlContent = insertInlineImages(htmlContent, inlineImgs);
            }

            // 6. Sanitize and publish
            htmlContent = sanitizeArticleHtml(htmlContent);
            item.status = 'publishing';
            renderBulkOrderTable();
            log.innerHTML += `<div class="text-muted small">  Publikowanie...</div>`;

            // Upload featured image
            let mediaId = 0;
            if (featuredImageData) {
                try {
                    const upResult = await api('POST', 'api/upload-image.php', {
                        site_id: parseInt(siteId), image_data: featuredImageData, image_filename: featuredImageFilename, keep_filename: true,
                    });
                    if (upResult.media_id) mediaId = upResult.media_id;
                } catch (e) {}
            }

            // Upload inline images and replace base64 with WP URLs
            for (let idx = 0; idx < inlineImgs.length; idx++) {
                const img = inlineImgs[idx];
                try {
                    const upResult = await api('POST', 'api/upload-image.php', {
                        site_id: parseInt(siteId), image_data: img.image_data, image_filename: img.image_filename, keep_filename: true,
                    });
                    if (upResult.url) {
                        htmlContent = replaceInlineImageSrc(htmlContent, idx, upResult.url);
                    }
                } catch (e) {}
                await sleep(300);
            }

            // Use per-item category if matched, otherwise fallback to global dropdown
            const itemCatId = item.category_id || parseInt(fallbackCategoryId) || 0;
            // Use future date → schedule status in WP; otherwise use selected status
            const effectiveStatus = item.publish_date ? 'future' : publishStatus;
            // Resolve author: per-item > default dropdown > 0 (WP default)
            const authorMode = (document.getElementById('bulkOrderAuthorMode') || {}).value || 'default';
            let itemAuthorId = item.author_id || 0;
            if (!itemAuthorId && authorMode === 'default') {
                itemAuthorId = parseInt(document.getElementById('bulkOrderDefaultAuthor').value) || 0;
            }
            const postData = {
                site_id: parseInt(siteId), title: item.title, content: htmlContent,
                status: effectiveStatus, category_id: itemCatId,
                publish_date: item.publish_date || '',
            };
            if (itemAuthorId) postData.author_id = itemAuthorId;
            if (mediaId) postData.media_id = mediaId;

            const result = await api('POST', 'api/publish.php', postData);
            if (result.error) throw new Error(result.error);

            item.status = 'done';
            item.url = result.post_url;
            if (result.post_url) {
                bulkOrderPublishedUrls.push(result.post_url);
            }
            log.innerHTML += `<div class="text-success small">  <i class="bi bi-check-circle"></i> <a href="${esc(result.post_url)}" target="_blank">${esc(result.post_url)}</a></div>`;

            // Extract links
            if (result.post_url) {
                try { await extractAndSaveLinks(parseInt(siteId), result.post_url, item.title, htmlContent); } catch (e) {}
            }

        } catch (e) {
            item.status = 'error';
            item.errorMsg = e.message;
            log.innerHTML += `<div class="text-danger small">  <i class="bi bi-x-circle"></i> ${esc(e.message)}</div>`;
        }

        renderBulkOrderTable();

        // Delay between articles
        if (processed < total) await sleep(5000);
    }

    // Indeksacja (Rapid URL Indexer) — jedna paczka dla całego zamówienia
    if (wantSpeedLinks && bulkOrderPublishedUrls.length > 0) {
        log.innerHTML += '<div class="mt-2"><i class="bi bi-hourglass-split text-primary"></i> Wysylanie do indeksacji (Rapid URL Indexer)...</div>';
        const slResult = await submitToRapidIndexer(bulkOrderPublishedUrls);
        if (slResult && slResult.error) {
            log.innerHTML += `<div class="text-danger"><i class="bi bi-x-circle"></i> Rapid Indexer: ${esc(slResult.error)}</div>`;
        } else if (slResult) {
            let msg = `Rapid Indexer: wyslano ${slResult.submitted || bulkOrderPublishedUrls.length} URLi`;
            if (slResult.project_id) msg += ` (projekt #${esc(String(slResult.project_id))})`;
            log.innerHTML += `<div class="text-success"><i class="bi bi-check-circle"></i> ${msg}</div>`;
        }
    }

    bar.style.width = '100%';
    bar.textContent = 'Gotowe!';
    bar.classList.remove('progress-bar-animated');

    // Show result card
    document.getElementById('bulkOrderResultCard').style.display = '';
    const resultLog = document.getElementById('bulkOrderResultLog');
    const successCount = bulkOrderItems.filter(i => i.status === 'done').length;
    const errorCount = bulkOrderItems.filter(i => i.status === 'error').length;
    const skippedCount = bulkOrderItems.filter(i => i.status === 'skipped').length;
    resultLog.innerHTML = `<div class="mb-2">Opublikowano: <strong>${successCount}/${total}</strong>${errorCount ? ` | Bledy: <strong class="text-danger">${errorCount}</strong>` : ''}${skippedCount ? ` | Pominieto: ${skippedCount}` : ''}</div>`;
    resultLog.innerHTML += bulkOrderPublishedUrls.map(u => `<div><a href="${esc(u)}" target="_blank">${esc(u)}</a></div>`).join('');

    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-play-fill"></i> Generuj i publikuj wszystko';
}

function bulkOrderCopyUrls() {
    const text = bulkOrderPublishedUrls.join('\n');
    navigator.clipboard.writeText(text).then(() => showToast('Skopiowano ' + bulkOrderPublishedUrls.length + ' linkow'));
}

// ── Helper: Extract H2 titles from HTML ─────────────────────
function extractH2Titles(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString('<div>' + html + '</div>', 'text/html');
    return Array.from(doc.querySelectorAll('h2')).map(h => h.textContent.trim());
}

// ── Helper: Insert internal links into HTML content ─────────
function insertInternalLinks(html, posts) {
    if (!posts || posts.length === 0) return html;

    // Pick 2-3 random posts
    const shuffled = [...posts].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, Math.min(3, shuffled.length));

    const parser = new DOMParser();
    const doc = parser.parseFromString('<div>' + html + '</div>', 'text/html');
    const paragraphs = doc.querySelectorAll('p');

    if (paragraphs.length < 3) return html;

    // Insert links after random paragraphs (not the first or last)
    const availableIndices = [];
    for (let i = 1; i < paragraphs.length - 1; i++) availableIndices.push(i);

    for (let i = 0; i < selected.length && availableIndices.length > 0; i++) {
        const randIdx = Math.floor(Math.random() * availableIndices.length);
        const pIdx = availableIndices.splice(randIdx, 1)[0];
        const p = paragraphs[pIdx];

        // Append link sentence at the end of paragraph
        const link = doc.createElement('a');
        link.href = selected[i].link;
        link.textContent = selected[i].title;

        // Add a natural-sounding sentence with the link
        const prefixes = [
            'Więcej na ten temat przeczytasz w artykule ',
            'Sprawdź również: ',
            'Polecamy także lekturę: ',
            'Warto przeczytać także ',
            'Zapoznaj się również z wpisem ',
        ];
        const prefix = prefixes[i % prefixes.length];
        const span = doc.createElement('span');
        span.textContent = ' ' + prefix;
        span.appendChild(link);
        span.appendChild(doc.createTextNode('.'));
        p.appendChild(span);
    }

    return doc.querySelector('div').innerHTML;
}

// ── Helper: Insert inline images into HTML after H2 sections
function insertInlineImages(html, images) {
    if (!images || images.length === 0) return html;

    const parser = new DOMParser();
    const doc = parser.parseFromString('<div>' + html + '</div>', 'text/html');
    const h2s = doc.querySelectorAll('h2');

    let imgIdx = 0;
    for (const h2 of h2s) {
        if (imgIdx >= images.length) break;

        const img = images[imgIdx];

        // Find first <p> after this h2
        let nextEl = h2.nextElementSibling;
        if (nextEl && nextEl.tagName === 'P') {
            const imgEl = doc.createElement('img');
            imgEl.src = `data:image/jpeg;base64,${img.image_data}`;
            imgEl.alt = img.alt_text || img.section_title;
            imgEl.setAttribute('data-inline-idx', imgIdx);

            const figure = doc.createElement('figure');
            figure.appendChild(imgEl);

            // Insert after the first paragraph
            nextEl.after(figure);
        }
        imgIdx++;
    }

    return doc.querySelector('div').innerHTML;
}

// Replace base64 inline images with uploaded WP URLs in content
function replaceInlineImageSrc(html, idx, wpUrl) {
    const parser = new DOMParser();
    const doc = parser.parseFromString('<div>' + html + '</div>', 'text/html');
    const img = doc.querySelector(`img[data-inline-idx="${idx}"]`);
    if (img) {
        img.src = wpUrl;
        img.removeAttribute('data-inline-idx');
        img.removeAttribute('data-filename');
    }
    return doc.querySelector('div').innerHTML;
}

// ── Helper: Slugify text (Polish chars) ─────────────────────
function slugifyText(text) {
    const pl = {'ą':'a','ć':'c','ę':'e','ł':'l','ń':'n','ó':'o','ś':'s','ź':'z','ż':'z',
                'Ą':'a','Ć':'c','Ę':'e','Ł':'l','Ń':'n','Ó':'o','Ś':'s','Ź':'z','Ż':'z'};
    let s = text.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, c => pl[c] || c);
    s = s.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/[\s-]+/g, '-').replace(/^-|-$/g, '');
    return s.substring(0, 60) || 'artykul';
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Sanitize HTML: strip styles, classes, IDs, spans, data-* ─
function sanitizeArticleHtml(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString('<div>' + html + '</div>', 'text/html');
    const root = doc.querySelector('div');

    root.querySelectorAll('*').forEach(el => {
        // Remove style, class, id attributes
        el.removeAttribute('style');
        el.removeAttribute('class');
        el.removeAttribute('id');
        // Remove data-* attributes (except data-inline-idx which is needed before upload)
        Array.from(el.attributes).forEach(attr => {
            if (attr.name.startsWith('data-') && attr.name !== 'data-inline-idx') {
                el.removeAttribute(attr.name);
            }
        });
    });

    // Unwrap <span> tags
    root.querySelectorAll('span').forEach(span => {
        while (span.firstChild) span.parentNode.insertBefore(span.firstChild, span);
        span.parentNode.removeChild(span);
    });

    // Unwrap <div> tags inside content
    root.querySelectorAll('div').forEach(div => {
        while (div.firstChild) div.parentNode.insertBefore(div.firstChild, div);
        div.parentNode.removeChild(div);
    });

    return root.innerHTML;
}

// ══════════════════════════════════════════════════════════════
// ══ Site Card Page ═══════════════════════════════════════════
// ══════════════════════════════════════════════════════════════

let siteCardChart = null;

async function loadSiteCard(force = false) {
    const siteUrl = document.getElementById('siteCardUrl')?.value;
    if (!siteUrl) return;

    const range = document.getElementById('scDateRange')?.value || '28d';
    const forceParam = force ? '&force=1' : '';

    try {
        const data = await api('GET', `api/gsc-data.php?action=site-detail&site_url=${encodeURIComponent(siteUrl)}&range=${range}${forceParam}`);

        if (data.error) {
            document.getElementById('siteCardNoGsc').style.display = '';
            return;
        }

        // Show GSC sections
        ['siteCardGscClicks', 'siteCardGscImpressions', 'siteCardGscCtr', 'siteCardGscPos',
         'siteCardGscControls', 'siteCardChart', 'siteCardTables'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = '';
        });

        // Summary cards
        const s = data.summary || {};
        const ps = data.prev_summary || {};
        document.getElementById('scClicks').textContent = formatNumber(s.clicks || 0);
        document.getElementById('scImpressions').textContent = formatNumber(s.impressions || 0);
        document.getElementById('scCtr').textContent = (s.ctr || 0).toFixed(1) + '%';
        document.getElementById('scPosition').textContent = (s.position || 0).toFixed(1);

        const clicksChg = document.getElementById('scClicksChange');
        const impChg = document.getElementById('scImpressionsChange');
        if (clicksChg) clicksChg.innerHTML = formatChange(calcChangeJs(s.clicks, ps.clicks));
        if (impChg) impChg.innerHTML = formatChange(calcChangeJs(s.impressions, ps.impressions));

        // Date info
        const dateInfo = document.getElementById('scDateInfo');
        if (dateInfo) dateInfo.textContent = `${data.date_from} — ${data.date_to}`;

        // Chart
        renderSiteCardChart(data.daily || []);

        // Keywords table
        const kwBody = document.getElementById('scKeywordsBody');
        if (kwBody) {
            const kws = data.keywords || [];
            if (kws.length === 0) {
                kwBody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Brak danych</td></tr>';
            } else {
                kwBody.innerHTML = kws.map(k => `
                    <tr>
                        <td class="text-truncate" style="max-width:250px" title="${esc(k.keyword)}">${esc(k.keyword)}</td>
                        <td class="text-end">${k.clicks}</td>
                        <td class="text-end">${k.impressions}</td>
                        <td class="text-end">${k.ctr.toFixed(1)}%</td>
                        <td class="text-end">${k.position.toFixed(1)}</td>
                    </tr>
                `).join('');
            }
        }

        // Pages table
        const pgBody = document.getElementById('scPagesBody');
        if (pgBody) {
            const pgs = data.pages || [];
            if (pgs.length === 0) {
                pgBody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Brak danych</td></tr>';
            } else {
                pgBody.innerHTML = pgs.map(p => {
                    const shortUrl = p.url.replace(/^https?:\/\/[^/]+/, '');
                    return `
                    <tr>
                        <td class="text-truncate" style="max-width:300px" title="${esc(p.url)}"><a href="${esc(p.url)}" target="_blank">${esc(shortUrl || '/')}</a></td>
                        <td class="text-end">${p.clicks}</td>
                        <td class="text-end">${p.impressions}</td>
                        <td class="text-end">${p.ctr.toFixed(1)}%</td>
                        <td class="text-end">${p.position.toFixed(1)}</td>
                    </tr>`;
                }).join('');
            }
        }
    } catch (e) {
        document.getElementById('siteCardNoGsc').style.display = '';
    }
}

function renderSiteCardChart(daily) {
    const canvas = document.getElementById('scChartCanvas');
    if (!canvas || !window.Chart) return;

    if (siteCardChart) siteCardChart.destroy();

    const labels = daily.map(d => d.date);
    siteCardChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Kliknięcia',
                    data: daily.map(d => d.clicks),
                    borderColor: '#0d6efd',
                    backgroundColor: 'rgba(13,110,253,0.1)',
                    fill: true,
                    tension: 0.3,
                    yAxisID: 'y',
                },
                {
                    label: 'Wyświetlenia',
                    data: daily.map(d => d.impressions),
                    borderColor: '#ffc107',
                    backgroundColor: 'rgba(255,193,7,0.1)',
                    fill: true,
                    tension: 0.3,
                    yAxisID: 'y1',
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: { position: 'left', title: { display: true, text: 'Kliknięcia' } },
                y1: { position: 'right', title: { display: true, text: 'Wyświetlenia' }, grid: { drawOnChartArea: false } },
                x: { ticks: { maxTicksLimit: 15 } },
            },
            plugins: { legend: { position: 'top' } },
        },
    });
}

async function refreshSiteCardGsc() {
    showToast('Odświeżam dane GSC...', 'info');
    await loadSiteCard(true);
    showToast('Dane GSC odświeżone', 'success');
}

function calcChangeJs(current, previous) {
    if (!previous || previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
}

// ══════════════════════════════════════════════════════════════
// ══ GSC Report Page ═════════════════════════════════════════
// ══════════════════════════════════════════════════════════════

// ── GSC Report ──────────────────────────────────────────────
let gscReportData = [];
let gscReportSortField = 'clicks';
let gscReportSortAsc = false;

async function loadGscReport(force = false) {
    const range = document.getElementById('gscReportRange')?.value || '28d';
    const forceParam = force ? '&force=1' : '';
    const tbody = document.getElementById('gscReportBody');
    const noData = document.getElementById('gscReportNoData');
    const initial = document.getElementById('gscReportInitial');
    const tableCard = document.getElementById('gscReportTableCard');
    const summary = document.getElementById('gscReportSummary');
    const genBtn = document.getElementById('gscReportGenerateBtn');
    if (!tbody) return;

    // Hide initial message, show loading
    if (initial) initial.style.display = 'none';
    if (tableCard) tableCard.style.display = '';
    if (genBtn) { genBtn.disabled = true; genBtn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Generuję...'; }
    tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted"><i class="bi bi-arrow-clockwise spin"></i> Pobieranie danych GSC...</td></tr>';

    try {
        const data = await api('GET', `api/gsc-data.php?action=report&range=${range}${forceParam}`);

        if (data.error) {
            tbody.innerHTML = `<tr><td colspan="10" class="text-center text-danger">${esc(data.error)}</td></tr>`;
            if (noData) noData.style.display = '';
            return;
        }

        const dateInfo = document.getElementById('gscReportDateInfo');
        if (dateInfo) dateInfo.textContent = `${data.date_from} — ${data.date_to}`;

        const skippedBox = document.getElementById('gscReportSkipped');
        if (skippedBox) {
            const sk = data.skipped || [];
            skippedBox.style.display = sk.length ? '' : 'none';
            skippedBox.innerHTML = sk.length
                ? `<strong><i class="ti ti-alert-triangle me-1"></i>Pominięte w raporcie (${sk.length}):</strong> `
                  + sk.map(x => `${esc(x.name)} <span class="text-secondary">(${esc(x.reason)})</span>`).join(', ')
                : '';
        }

        gscReportData = data.sites || [];
        if (gscReportData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted">Brak danych GSC</td></tr>';
            if (noData) noData.style.display = '';
            if (summary) summary.style.display = 'none';
            return;
        }
        if (noData) noData.style.display = 'none';

        // Show summary cards
        updateGscReportSummary();

        // Show export button
        const exportBtn = document.getElementById('gscExportBtn');
        if (exportBtn) exportBtn.style.display = '';

        // Render table
        renderGscReportTable();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center text-danger">Błąd: ${esc(e.message)}</td></tr>`;
        if (noData) noData.style.display = '';
    } finally {
        if (genBtn) { genBtn.disabled = false; genBtn.innerHTML = '<i class="bi bi-play-fill"></i> Generuj raport'; }
    }
}

function updateGscReportSummary() {
    const summary = document.getElementById('gscReportSummary');
    if (!summary || gscReportData.length === 0) return;
    summary.style.display = '';

    const sites = gscReportData;

    // Best by clicks
    const bestClicks = sites.reduce((a, b) => (b.clicks || 0) > (a.clicks || 0) ? b : a);
    document.getElementById('gscRepBestClicks').textContent = formatNumber(bestClicks.clicks || 0);
    document.getElementById('gscRepBestClicksName').textContent = bestClicks.name;

    // Best trend (highest clicks_change with at least some clicks)
    const withClicks = sites.filter(s => (s.clicks || 0) > 0);
    const bestTrend = withClicks.length > 0
        ? withClicks.reduce((a, b) => (b.clicks_change || 0) > (a.clicks_change || 0) ? b : a)
        : sites[0];
    document.getElementById('gscRepBestTrend').innerHTML = formatChange(bestTrend.clicks_change);
    document.getElementById('gscRepBestTrendName').textContent = bestTrend.name;

    // Best impressions
    const bestImp = sites.reduce((a, b) => (b.impressions || 0) > (a.impressions || 0) ? b : a);
    document.getElementById('gscRepBestImpressions').textContent = formatNumber(bestImp.impressions || 0);
    document.getElementById('gscRepBestImpressionsName').textContent = bestImp.name;

    // Best CTR (min 10 clicks)
    const withMinClicks = sites.filter(s => (s.clicks || 0) >= 10);
    const bestCtr = withMinClicks.length > 0
        ? withMinClicks.reduce((a, b) => (b.ctr || 0) > (a.ctr || 0) ? b : a)
        : (withClicks.length > 0 ? withClicks.reduce((a, b) => (b.ctr || 0) > (a.ctr || 0) ? b : a) : sites[0]);
    document.getElementById('gscRepBestCtr').textContent = (bestCtr.ctr || 0).toFixed(1) + '%';
    document.getElementById('gscRepBestCtrName').textContent = bestCtr.name;

    // Total clicks
    const totalClicks = sites.reduce((sum, s) => sum + (s.clicks || 0), 0);
    document.getElementById('gscRepTotalClicks').textContent = formatNumber(totalClicks);
    // Weighted average clicks change
    if (totalClicks > 0) {
        const avgChange = sites.reduce((sum, s) => sum + (s.clicks_change || 0) * (s.clicks || 0), 0) / totalClicks;
        document.getElementById('gscRepTotalClicksChange').innerHTML = formatChange(avgChange);
    }
}

function sortGscReport(field) {
    if (gscReportSortField === field) {
        gscReportSortAsc = !gscReportSortAsc;
    } else {
        gscReportSortField = field;
        gscReportSortAsc = field === 'name'; // name ascending, numbers descending
    }
    // Update sort indicators
    document.querySelectorAll('#gscReportTable th.sortable i').forEach(icon => {
        icon.className = 'bi bi-chevron-expand small';
    });
    const th = document.querySelector(`#gscReportTable th[data-sort="${field}"]`);
    if (th) {
        th.querySelector('i').className = gscReportSortAsc ? 'bi bi-chevron-up small' : 'bi bi-chevron-down small';
    }
    renderGscReportTable();
}

function renderGscReportTable() {
    const tbody = document.getElementById('gscReportBody');
    if (!tbody || gscReportData.length === 0) return;

    const sorted = [...gscReportData].sort((a, b) => {
        let va = a[gscReportSortField], vb = b[gscReportSortField];
        if (gscReportSortField === 'name') {
            va = (va || '').toLowerCase(); vb = (vb || '').toLowerCase();
            return gscReportSortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
        }
        va = parseFloat(va) || 0; vb = parseFloat(vb) || 0;
        return gscReportSortAsc ? va - vb : vb - va;
    });

    tbody.innerHTML = sorted.map((s, i) => {
        const sparkline = renderSparklineSvg(s.daily || [], 'clicks');
        return `
        <tr>
            <td>${i + 1}</td>
            <td><a href="index.php?page=site-card&id=${s.site_id}">${esc(s.name)}</a></td>
            <td class="text-end fw-bold">${formatNumber(s.clicks)}</td>
            <td class="text-end">${formatNumber(s.impressions)}</td>
            <td class="text-end">${(s.ctr || 0).toFixed(1)}%</td>
            <td class="text-end">${(s.position || 0).toFixed(1)}</td>
            <td class="text-end">${formatChange(s.clicks_change)}</td>
            <td class="text-end">${formatChange(s.impressions_change)}</td>
            <td>${sparkline}</td>
            <td>${renderGscGoalCell(s)}</td>
        </tr>`;
    }).join('');
}

// ── GSC goals (kolumna "Cel") ─────────────────────────────────
let gscGoalSiteId = null;

function renderGscGoalCell(s) {
    const type = s.goal_type;
    const goal = parseInt(s.goal_value) || 0;
    if (!type || goal <= 0) {
        return `<button class="btn btn-sm btn-outline-secondary" onclick="openGscGoalModal(${s.site_id})"><i class="ti ti-target me-1"></i>Ustaw cel</button>`;
    }
    const current = type === 'impressions' ? (s.impressions || 0) : (s.clicks || 0);
    const pct = goal > 0 ? Math.round(current / goal * 100) : 0;
    const barPct = Math.min(100, pct);
    const barColor = pct >= 100 ? 'bg-success' : (pct >= 50 ? 'bg-primary' : 'bg-warning');
    const typeLabel = type === 'impressions' ? 'wyświetlenia' : 'kliknięcia';
    return `
        <div style="min-width:130px; cursor:pointer" onclick="openGscGoalModal(${s.site_id})" title="Kliknij, aby edytować cel">
            <div class="d-flex justify-content-between align-items-center small mb-1">
                <span class="text-secondary">${formatNumber(current)} / ${formatNumber(goal)}</span>
                <span class="fw-bold">${pct}%</span>
            </div>
            <div class="progress" style="height:6px">
                <div class="progress-bar ${barColor}" style="width:${barPct}%"></div>
            </div>
            <div class="small text-secondary mt-1">${typeLabel}</div>
        </div>`;
}

function openGscGoalModal(siteId) {
    const s = gscReportData.find(x => x.site_id == siteId);
    if (!s) return;
    gscGoalSiteId = siteId;
    document.getElementById('gscGoalSiteName').textContent = s.name;
    document.getElementById('gscGoalType').value = s.goal_type || 'clicks';
    document.getElementById('gscGoalValue').value = s.goal_value || '';
    const clearBtn = document.getElementById('gscGoalClearBtn');
    if (clearBtn) clearBtn.style.display = (s.goal_type && s.goal_value) ? '' : 'none';
    new bootstrap.Modal(document.getElementById('gscGoalModal')).show();
}

async function saveGscGoal() {
    if (!gscGoalSiteId) return;
    const type = document.getElementById('gscGoalType').value;
    const value = parseInt(document.getElementById('gscGoalValue').value) || 0;
    if (value <= 0) { showToast('Podaj wartość docelową większą od zera', 'warning'); return; }
    try {
        await api('POST', 'api/gsc-data.php?action=set-goal', { site_id: gscGoalSiteId, goal_type: type, goal_value: value });
        const s = gscReportData.find(x => x.site_id == gscGoalSiteId);
        if (s) { s.goal_type = type; s.goal_value = value; }
        bootstrap.Modal.getInstance(document.getElementById('gscGoalModal'))?.hide();
        renderGscReportTable();
        showToast('Cel zapisany', 'success');
    } catch (e) {
        showToast('Błąd zapisu celu: ' + e.message, 'error');
    }
}

async function clearGscGoal() {
    if (!gscGoalSiteId) return;
    try {
        await api('POST', 'api/gsc-data.php?action=set-goal', { site_id: gscGoalSiteId, goal_type: '', goal_value: 0 });
        const s = gscReportData.find(x => x.site_id == gscGoalSiteId);
        if (s) { s.goal_type = null; s.goal_value = null; }
        bootstrap.Modal.getInstance(document.getElementById('gscGoalModal'))?.hide();
        renderGscReportTable();
        showToast('Cel usunięty', 'success');
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

async function refreshGscReport() {
    const btn = document.querySelector('[onclick="refreshGscReport()"]');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i> Odświeżam...'; }
    try {
        showToast('Odświeżam dane z GSC API...', 'info');
        await api('GET', 'api/gsc-data.php?action=refresh');
        await loadGscReport(true);
        showToast('Dane GSC odświeżone', 'success');
    } catch(e) {
        showToast('Błąd odświeżania: ' + e.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-arrow-clockwise"></i> Odśwież dane z GSC'; }
    }
}

function exportGscReportXlsx() {
    if (gscReportData.length === 0) { showToast('Brak danych do eksportu', 'warning'); return; }

    const dateInfo = document.getElementById('gscReportDateInfo')?.textContent || '';
    const sorted = [...gscReportData].sort((a, b) => (b.clicks || 0) - (a.clicks || 0));

    // Build CSV-like TSV for XLSX (simple approach using Blob)
    let tsv = 'Lp.\tStrona\tKliknięcia\tWyświetlenia\tCTR (%)\tŚr. pozycja\tKlik. zmiana (%)\tWyśw. zmiana (%)\n';
    sorted.forEach((s, i) => {
        tsv += `${i+1}\t${s.name}\t${s.clicks||0}\t${s.impressions||0}\t${(s.ctr||0).toFixed(1)}\t${(s.position||0).toFixed(1)}\t${(s.clicks_change||0).toFixed(1)}\t${(s.impressions_change||0).toFixed(1)}\n`;
    });

    // Create XLSX-compatible XML (SpreadsheetML)
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<?mso-application progid="Excel.Sheet"?>\n';
    xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
    xml += '<Styles><Style ss:ID="header"><Font ss:Bold="1"/><Interior ss:Color="#1a1f2e" ss:Pattern="Solid"/><Font ss:Color="#FFFFFF" ss:Bold="1"/></Style>';
    xml += '<Style ss:ID="num"><NumberFormat ss:Format="0.0"/></Style>';
    xml += '<Style ss:ID="pct"><NumberFormat ss:Format="0.0&quot;%&quot;"/></Style></Styles>\n';
    xml += `<Worksheet ss:Name="Raport GSC ${dateInfo}">\n<Table>\n`;

    // Header row
    const headers = ['#', 'Strona', 'Kliknięcia', 'Wyświetlenia', 'CTR (%)', 'Śr. pozycja', 'Klik. zmiana (%)', 'Wyśw. zmiana (%)', 'Realizacja celu (%)'];
    xml += '<Row>';
    headers.forEach(h => { xml += `<Cell ss:StyleID="header"><Data ss:Type="String">${h}</Data></Cell>`; });
    xml += '</Row>\n';

    // Data rows
    sorted.forEach((s, i) => {
        xml += '<Row>';
        xml += `<Cell><Data ss:Type="Number">${i+1}</Data></Cell>`;
        xml += `<Cell><Data ss:Type="String">${s.name}</Data></Cell>`;
        xml += `<Cell><Data ss:Type="Number">${s.clicks||0}</Data></Cell>`;
        xml += `<Cell><Data ss:Type="Number">${s.impressions||0}</Data></Cell>`;
        xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${(s.ctr||0).toFixed(1)}</Data></Cell>`;
        xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${(s.position||0).toFixed(1)}</Data></Cell>`;
        xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${(s.clicks_change||0).toFixed(1)}</Data></Cell>`;
        xml += `<Cell ss:StyleID="num"><Data ss:Type="Number">${(s.impressions_change||0).toFixed(1)}</Data></Cell>`;
        const goalPct = (s.goal_type && s.goal_value > 0)
            ? Math.round((s.goal_type === 'impressions' ? (s.impressions||0) : (s.clicks||0)) / s.goal_value * 100)
            : '';
        xml += goalPct === ''
            ? `<Cell><Data ss:Type="String"></Data></Cell>`
            : `<Cell ss:StyleID="num"><Data ss:Type="Number">${goalPct}</Data></Cell>`;
        xml += '</Row>\n';
    });

    xml += '</Table>\n</Worksheet>\n</Workbook>';

    const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `raport-gsc-${dateInfo.replace(/\s/g, '')}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Raport wyeksportowany', 'success');
}

// ══════════════════════════════════════════════════════════════
// ── Auto-Publish ─────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════
let apSitesData = [];
let apCurrentSiteId = null;
let apQueueData = [];
let apWpCategories = {};

function initAutoPublish() {
    if (!document.getElementById('apSitesTable')) return;
    loadAutoPublish();
    loadApCostStats();
}

async function loadApCostStats() {
    const body = document.getElementById('apCostBody');
    const issuesBox = document.getElementById('apIssuesBody');
    if (!body) return;
    try {
        const data = await api('GET', 'api/auto-publish.php?action=cost-stats&days=14');
        const usd = v => v ? '$' + Number(v).toFixed(2) : '<span class="text-secondary">—</span>';
        const days = data.days || [];
        body.innerHTML = days.length ? days.map(d => {
            const s = d.with_steps ? d.steps : {};
            const fixInfo = d.with_steps ? `<div class="text-secondary small">${d.with_fix}/${d.with_steps} art.</div>` : '';
            return `<tr>
                <td>${esc(d.day)}</td>
                <td class="text-end">${d.articles}</td>
                <td class="text-end fw-bold">${usd(d.cost)}</td>
                <td class="text-end">$${Number(d.avg).toFixed(3)}</td>
                <td class="text-end">${usd((s.serp || 0) + (s.filter || 0))}</td>
                <td class="text-end">${usd(s.write)}</td>
                <td class="text-end">${usd(s.fix)}${fixInfo}</td>
                <td class="text-end">${usd(s.proofread)}</td>
                <td class="text-end">${usd(s.other)}</td>
            </tr>`;
        }).join('') : '<tr><td colspan="9" class="text-center text-secondary py-3">Brak opublikowanych artykułów w tym okresie</td></tr>';

        const issues = data.issues || [];
        if (!issues.length) {
            issuesBox.innerHTML = '<div class="text-secondary small">Brak danych — pojawią się po najbliższym przebiegu.</div>';
        } else {
            const max = issues[0].count;
            issuesBox.innerHTML = issues.slice(0, 12).map(i => `
                <div class="mb-2" title="${esc((i.examples || []).join('\n'))}">
                    <div class="d-flex justify-content-between small"><span>${esc(i.name)}</span><strong>${i.count}</strong></div>
                    <div class="progress progress-sm"><div class="progress-bar bg-orange" style="width:${Math.round(i.count / max * 100)}%"></div></div>
                </div>`).join('');
        }
    } catch (e) {
        body.innerHTML = `<tr><td colspan="9" class="text-danger small py-3">Błąd: ${esc(e.message)}</td></tr>`;
        if (issuesBox) issuesBox.innerHTML = '';
    }
}

async function loadAutoPublish() {
    if (!document.getElementById('apSitesBody')) return;
    try {
        const data = await api('GET', 'api/auto-publish.php?action=sites');
        if (data.error) throw new Error(data.error);
        apSitesData = data.sites || [];
        renderApSites();
        updateApSummary();
    } catch (e) {
        showToast('Błąd ładowania: ' + e.message, 'error');
    }
}

function updateApSummary() {
    const el = document.getElementById('apSummary');
    if (!el) return;

    let totalPublished = 0, totalPending = 0, totalErrors = 0, totalQueued = 0, activeSites = 0;
    apSitesData.forEach(s => {
        const q = s.queue || {};
        totalPublished += (q.published || 0);
        totalPending += (q.pending || 0);
        totalErrors += (q.error || 0);
        totalQueued += (s.queue_total || 0);
        if (s.enabled) activeSites++;
    });

    document.getElementById('apTotalPublished').textContent = totalPublished;
    document.getElementById('apTotalPending').textContent = totalPending;
    document.getElementById('apTotalErrors').textContent = totalErrors;
    document.getElementById('apTotalQueued').textContent = totalQueued;
    document.getElementById('apTotalSites').textContent = activeSites;
    el.style.display = totalQueued > 0 ? '' : 'none';
}

function renderApSites() {
    const tbody = document.getElementById('apSitesBody');
    if (!tbody) return;

    if (!apSitesData.length) {
        tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">Brak stron zapleczowych</td></tr>';
        return;
    }

    tbody.innerHTML = apSitesData.map(s => {
        const q = s.queue || {};
        const total = s.queue_total || 0;
        const published = q.published || 0;
        const pending = q.pending || 0;
        const errors = q.error || 0;
        const generating = (q.generating || 0) + (q.generated || 0) + (q.batched || 0) + (q.publishing || 0);
        const pctPublished = total > 0 ? Math.round(published / total * 100) : 0;
        const pctPending = total > 0 ? Math.round(pending / total * 100) : 0;
        const pctError = total > 0 ? Math.round(errors / total * 100) : 0;
        const pctGenerating = total > 0 ? Math.round(generating / total * 100) : 0;

        const dailyLimit = s.daily_limit ?? 1;
        const useSpeedLinks = s.use_speed_links ?? 0;
        const useInlineImages = s.use_inline_images ?? 0;
        const randomAuthor = s.random_author ?? 0;
        const enabled = s.enabled ?? 1;

        return `<tr data-site-id="${s.id}">
            <td>
                <div class="fw-semibold">${esc(s.name)}</div>
                <small class="text-muted">${esc(s.url)}</small>
            </td>
            <td class="text-center">
                <input type="number" class="form-control form-control-sm text-center ap-daily-limit"
                    value="${dailyLimit}" min="1" max="50" style="width:60px;margin:0 auto"
                    data-site-id="${s.id}" onchange="saveApConfig(${s.id})">
            </td>
            <td class="text-center">
                <input type="checkbox" class="form-check-input ap-speed-links" ${useSpeedLinks ? 'checked' : ''}
                    data-site-id="${s.id}" onchange="saveApConfig(${s.id})">
            </td>
            <td class="text-center">
                <input type="checkbox" class="form-check-input ap-inline-images" ${useInlineImages ? 'checked' : ''}
                    data-site-id="${s.id}" onchange="saveApConfig(${s.id})">
            </td>
            <td class="text-center">
                <input type="checkbox" class="form-check-input ap-random-author" ${randomAuthor ? 'checked' : ''}
                    data-site-id="${s.id}" onchange="saveApConfig(${s.id})">
            </td>
            <td class="text-center">
                <div class="form-check form-switch d-flex justify-content-center mb-0">
                    <input type="checkbox" class="form-check-input ap-enabled" ${enabled ? 'checked' : ''}
                        data-site-id="${s.id}" onchange="saveApConfig(${s.id})">
                </div>
            </td>
            <td class="text-center">${apSiteStatusBadge(s)}</td>
            <td>
                ${total > 0 ? `
                    <div class="progress" style="height:18px;cursor:pointer" onclick="showApQueue(${s.id}, '${esc(s.name)}')" title="Kliknij aby zobaczyć kolejkę">
                        ${pctPublished > 0 ? `<div class="progress-bar bg-success" style="width:${pctPublished}%">${published}</div>` : ''}
                        ${pctGenerating > 0 ? `<div class="progress-bar bg-info" style="width:${pctGenerating}%">${generating}</div>` : ''}
                        ${pctPending > 0 ? `<div class="progress-bar bg-warning" style="width:${pctPending}%">${pending}</div>` : ''}
                        ${pctError > 0 ? `<div class="progress-bar bg-danger" style="width:${pctError}%">${errors}</div>` : ''}
                    </div>
                    <small class="text-muted">${published}/${total} opublikowanych</small>
                ` : '<span class="text-muted small">Brak</span>'}
            </td>
            <td>
                <input type="file" class="form-control form-control-sm" accept=".xlsx"
                    onchange="uploadApContentPlan(${s.id}, this)" id="apFile${s.id}">
            </td>
            <td class="text-center">
                <div class="btn-group btn-group-sm">
                    <button class="btn btn-outline-primary" onclick="showApQueue(${s.id}, '${esc(s.name)}')" title="Kolejka">
                        <i class="bi bi-list-check"></i>
                    </button>
                    <button class="btn btn-outline-secondary" onclick="showApCategoryMap(${s.id}, '${esc(s.name)}')" title="Mapowanie kategorii">
                        <i class="bi bi-diagram-3"></i>
                    </button>
                </div>
            </td>
        </tr>`;
    }).join('');

    // Sync header checkboxes with column state
    ['ap-speed-links', 'ap-inline-images', 'ap-random-author', 'ap-enabled'].forEach(cls => {
        const all = document.querySelectorAll(`.${cls}`);
        const thCb = document.querySelector(`th input[onchange*="${cls}"]`);
        if (thCb && all.length) thCb.checked = [...all].every(cb => cb.checked);
    });
}

// Tabler status with dot — consistent with tabler.io preview style
// color: green|orange|red|blue|azure|secondary|yellow|purple
function statusDot(color, label, animated = false) {
    const dotClass = 'status-dot' + (animated ? ' status-dot-animated' : '');
    return `<span class="status status-${color}"><span class="${dotClass}"></span>${label}</span>`;
}

function apSiteStatusBadge(s) {
    const enabled = s.enabled ?? 0;
    const pending = s.queue?.pending || 0;
    const unmapped = s.unmapped_categories || 0;
    const ready = s.ready_pending ?? pending;
    const blocked = s.blocked_pending || 0;
    const total = s.queue_total || 0;

    if (!enabled) {
        return `<span class="status status-secondary" title="Strona wyłączona"><span class="status-dot"></span>Wyłączona</span>`;
    }
    if (total === 0) {
        return `<span class="status status-orange" title="Brak wgranych artykułów — załaduj content plan"><span class="status-dot"></span>Brak planu</span>`;
    }
    if (pending === 0) {
        return `<span class="status status-azure" title="Wszystkie artykuły przetworzone"><span class="status-dot"></span>Kolejka pusta</span>`;
    }
    if (ready === 0 && unmapped > 0) {
        return `<span class="status status-orange" title="${unmapped} niezmapowanych kategorii — żaden artykuł nie pójdzie do publikacji"><span class="status-dot"></span>Mapuj (${unmapped})</span>`;
    }
    if (ready > 0 && blocked > 0) {
        return `<span class="status status-green" title="Gotowe do publikacji: ${ready}. Zablokowane: ${blocked}"><span class="status-dot status-dot-animated"></span>Gotowa (${ready}) <small class="text-warning ms-1">+${blocked}</small></span>`;
    }
    return `<span class="status status-green" title="Gotowa — CRON opublikuje ${ready} artykułów"><span class="status-dot status-dot-animated"></span>Gotowa (${ready})</span>`;
}

async function toggleAllApCheckbox(className, checked) {
    const boxes = document.querySelectorAll(`.${className}`);
    const promises = [];
    boxes.forEach(cb => {
        if (cb.checked !== checked) {
            cb.checked = checked;
            const siteId = parseInt(cb.dataset.siteId);
            if (siteId) promises.push(saveApConfig(siteId));
        }
    });
    await Promise.all(promises);
}

async function saveApConfig(siteId) {
    const row = document.querySelector(`tr[data-site-id="${siteId}"]`);
    if (!row) return;

    const dailyLimit = parseInt(row.querySelector('.ap-daily-limit').value) || 1;
    const useSpeedLinks = row.querySelector('.ap-speed-links').checked ? 1 : 0;
    const useInlineImages = row.querySelector('.ap-inline-images').checked ? 1 : 0;
    const randomAuthor = row.querySelector('.ap-random-author').checked ? 1 : 0;
    const enabled = row.querySelector('.ap-enabled').checked ? 1 : 0;

    try {
        const data = await api('POST', 'api/auto-publish.php?action=save-config', {
            site_id: siteId,
            daily_limit: dailyLimit,
            use_speed_links: useSpeedLinks,
            use_inline_images: useInlineImages,
            random_author: randomAuthor,
            enabled: enabled,
        });
        if (data.error) throw new Error(data.error);
        showToast('Konfiguracja zapisana', 'success');
    } catch (e) {
        showToast('Błąd zapisu: ' + e.message, 'error');
    }
}

async function uploadApContentPlan(siteId, input) {
    const file = input.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('site_id', siteId);
    formData.append('action', 'upload-plan');

    try {
        const resp = await fetch('api/auto-publish.php?action=upload-plan', {
            method: 'POST',
            body: formData,
        });
        const data = await resp.json();
        if (data.error) throw new Error(data.error);

        showToast(data.message || `Załadowano ${data.inserted} artykułów`, 'success');

        // Reset file input
        input.value = '';

        // If there are categories, suggest mapping
        if (data.categories && data.categories.length > 0) {
            const siteName = apSitesData.find(s => s.id === siteId)?.name || '';
            showToast(`Znaleziono ${data.categories.length} kategorii — skonfiguruj mapowanie`, 'info');
        }

        // Reload
        loadAutoPublish();
    } catch (e) {
        showToast('Błąd uploadu: ' + e.message, 'error');
        input.value = '';
    }
}

// ── Queue Modal ─────────────────────────────────────────────
async function showApQueue(siteId, siteName) {
    apCurrentSiteId = siteId;
    document.getElementById('apQueueSiteName').textContent = siteName;
    document.getElementById('apQueueFilter').value = 'all';

    const modal = new bootstrap.Modal(document.getElementById('apQueueModal'));
    modal.show();

    await loadApQueue(siteId);
}

async function loadApQueue(siteId) {
    const tbody = document.getElementById('apQueueBody');
    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-3"><div class="spinner-border spinner-border-sm"></div></td></tr>';

    try {
        const data = await api('GET', `api/auto-publish.php?action=queue&site_id=${siteId}`);
        if (data.error) throw new Error(data.error);
        apQueueData = data.items || [];
        renderApQueue();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger">${e.message}</td></tr>`;
    }
}

function renderApQueue() {
    const tbody = document.getElementById('apQueueBody');
    const filter = document.getElementById('apQueueFilter').value;

    const items = filter === 'all' ? apQueueData : apQueueData.filter(i => i.status === filter);

    if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">Brak artykułów</td></tr>';
        return;
    }

    tbody.innerHTML = items.map((item, idx) => {
        const statusBadge = {
            pending: statusDot('orange', 'Oczekuje'),
            generating: statusDot('blue', 'Generowanie', true),
            generated: statusDot('azure', 'Wygenerowany'),
            batched: statusDot('azure', 'W batchu (publikacja w kolejnym przebiegu)', true),
            publishing: statusDot('blue', 'Publikacja', true),
            published: statusDot('green', 'Opublikowany'),
            error: statusDot('red', 'Błąd'),
        }[item.status] || statusDot('secondary', item.status);

        let urlOrError = '';
        if (item.status === 'published' && item.published_url) {
            urlOrError = `<a href="${esc(item.published_url)}" target="_blank" class="small">${esc(item.published_url)}</a>`;
        } else if (item.status === 'error' && item.error_message) {
            urlOrError = `<span class="text-danger small">${esc(item.error_message)}</span>`;
        }

        return `<tr>
            <td class="text-muted">${item.id}</td>
            <td>${esc(item.title)}</td>
            <td class="small">${esc(item.main_keyword)}</td>
            <td class="small">${esc(item.category_name)}</td>
            <td class="text-center">${statusBadge}</td>
            <td>${urlOrError}</td>
        </tr>`;
    }).join('');
}

function filterApQueue() {
    renderApQueue();
}

async function clearApQueue(status) {
    if (!apCurrentSiteId) return;
    const label = status === 'all' ? 'wszystkie (bez opublikowanych)' : status === 'pending' ? 'oczekujące' : 'z błędami';
    if (!confirm(`Usunąć ${label} artykuły z kolejki?`)) return;

    try {
        const data = await api('POST', 'api/auto-publish.php?action=clear-queue', {
            site_id: apCurrentSiteId,
            status: status,
        });
        if (data.error) throw new Error(data.error);
        showToast(`Usunięto ${data.deleted} artykułów`, 'success');
        loadApQueue(apCurrentSiteId);
        loadAutoPublish();
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

// ── Category Mapping Modal ──────────────────────────────────
// Osobny stan okna mapowania: nie dzielimy go z oknem kolejki (apCurrentSiteId).
// apCatSiteId jest ustawiane dopiero, gdy wiersze TEJ domeny są wyrenderowane, więc
// zapis kliknięty w trakcie ładowania nie wyśle wierszy poprzedniej domeny.
let apCatSiteId = null;
let apCatReqId = 0;

async function showApCategoryMap(siteId, siteName) {
    const reqId = ++apCatReqId;
    apCatSiteId = null;
    document.getElementById('apCatSiteName').textContent = siteName;
    document.getElementById('apCatBody').innerHTML = '';
    document.getElementById('apCatLoading').innerHTML = '<div class="spinner-border spinner-border-sm"></div> Ładowanie...';
    document.getElementById('apCatLoading').style.display = '';
    document.getElementById('apCatContent').style.display = 'none';

    const modal = new bootstrap.Modal(document.getElementById('apCategoryModal'));
    modal.show();

    try {
        // Load category map + WP categories in parallel
        const [mapData, wpCats] = await Promise.all([
            api('GET', `api/auto-publish.php?action=category-map&site_id=${siteId}`),
            fetch(`api/wp-data.php?site_id=${siteId}&type=categories`).then(r => r.json()),
        ]);

        if (reqId !== apCatReqId) return; // otwarto już okno innej domeny
        if (mapData.error) throw new Error(mapData.error);

        const mappings = mapData.mappings || [];
        const unmapped = mapData.unmapped || [];
        const wpCategories = Array.isArray(wpCats) ? wpCats : [];
        apWpCategories[siteId] = wpCategories;

        // Combine mapped + unmapped categories
        const allCats = [];
        mappings.forEach(m => allCats.push({ name: m.category_name, wpCatId: m.wp_category_id, wpCatName: m.wp_category_name }));
        unmapped.forEach(name => allCats.push({ name, wpCatId: 0, wpCatName: '' }));

        const tbody = document.getElementById('apCatBody');
        if (!allCats.length) {
            tbody.innerHTML = '<tr><td colspan="2" class="text-center text-muted">Brak kategorii do zmapowania. Załaduj content plan.</td></tr>';
        } else {
            tbody.innerHTML = allCats.map(cat => {
                const options = wpCategories.map(wc =>
                    `<option value="${wc.id}" ${wc.id === cat.wpCatId ? 'selected' : ''}>${esc(wc.name)}</option>`
                ).join('');
                return `<tr>
                    <td><strong>${esc(cat.name)}</strong></td>
                    <td>
                        <select class="form-select form-select-sm ap-cat-select" data-cat-name="${esc(cat.name)}">
                            <option value="0">— Wybierz —</option>
                            ${options}
                        </select>
                    </td>
                </tr>`;
            }).join('');
        }

        apCatSiteId = siteId;
        document.getElementById('apCatLoading').style.display = 'none';
        document.getElementById('apCatContent').style.display = '';
    } catch (e) {
        if (reqId !== apCatReqId) return;
        document.getElementById('apCatLoading').innerHTML = `<span class="text-danger">${e.message}</span>`;
    }
}

async function saveApCategoryMap() {
    if (!apCatSiteId) {
        showToast('Poczekaj, aż kategorie się załadują', 'warning');
        return;
    }
    const siteId = apCatSiteId;

    const selects = document.querySelectorAll('.ap-cat-select');
    const mappings = [];
    const wpCats = apWpCategories[siteId] || [];

    selects.forEach(sel => {
        const catName = sel.dataset.catName;
        const wpCatId = parseInt(sel.value) || 0;
        if (wpCatId > 0) {
            const wpCat = wpCats.find(c => c.id === wpCatId);
            mappings.push({
                category_name: catName,
                wp_category_id: wpCatId,
                wp_category_name: wpCat ? wpCat.name : '',
            });
        }
    });

    if (!mappings.length) {
        showToast('Nie wybrano żadnych kategorii', 'warning');
        return;
    }

    try {
        const data = await api('POST', 'api/auto-publish.php?action=save-category-map', {
            site_id: siteId,
            mappings: mappings,
        });
        if (data.error) throw new Error(data.error);
        showToast(`Zapisano ${mappings.length} mapowań kategorii`, 'success');
        bootstrap.Modal.getInstance(document.getElementById('apCategoryModal'))?.hide();
        loadAutoPublish();
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

// ── Run Manual ──────────────────────────────────────────────
async function runAutoPublishManual() {
    // Count total pending articles to publish
    let totalPending = 0;
    apSitesData.forEach(s => {
        if (s.enabled && s.queue?.pending) {
            totalPending += Math.min(s.queue.pending, s.daily_limit || 1);
        }
    });

    if (!totalPending) {
        showToast('Brak artykułów do opublikowania', 'warning');
        return;
    }

    if (!confirm(`Uruchomić auto-publikację? Do opublikowania: ${totalPending} artykułów. Proces działa w tle — możesz zamknąć stronę.`)) return;

    const btn = document.getElementById('apRunManualBtn');
    const progressDiv = document.getElementById('apManualProgress');
    const progressBar = document.getElementById('apManualProgressBar');
    const progressLabel = document.getElementById('apManualProgressLabel');

    btn.classList.add('d-none');
    progressDiv.classList.remove('d-none');
    progressDiv.classList.add('d-flex');
    progressBar.style.width = '0%';
    progressLabel.textContent = `0/${totalPending}`;

    try {
        const data = await api('POST', 'api/auto-publish.php?action=run-manual');
        if (data.error) throw new Error(data.error);
        showToast(data.message || 'Uruchomiono w tle', 'info');
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
        progressDiv.classList.add('d-none');
        progressDiv.classList.remove('d-flex');
        btn.classList.remove('d-none');
        return;
    }

    // Poll every 8s: refresh sites + check if still running
    let published = 0;
    const startPublished = apSitesData.reduce((sum, s) => sum + (s.queue?.published || 0), 0);
    const pollInterval = setInterval(async () => {
        try {
            const [sitesData, logData] = await Promise.all([
                api('GET', 'api/auto-publish.php?action=sites'),
                api('GET', 'api/auto-publish.php?action=log-tail'),
            ]);
            if (sitesData.sites) {
                const nowPublished = sitesData.sites.reduce((sum, s) => sum + (s.queue?.published || 0), 0);
                published = nowPublished - startPublished;
                const pct = Math.min(100, Math.round(published / totalPending * 100));
                progressBar.style.width = pct + '%';
                progressLabel.textContent = `${published}/${totalPending}`;
                apSitesData = sitesData.sites;
                renderApSites();
                updateApSummary();
            }

            // If CRON finished — stop polling
            if (logData && !logData.running) {
                clearInterval(pollInterval);
                progressBar.style.width = '100%';
                progressBar.classList.remove('progress-bar-animated');
                showToast(`Zakończono: opublikowano ${published} artykułów`, published > 0 ? 'success' : 'warning');
                setTimeout(() => {
                    progressDiv.classList.add('d-none');
                    progressDiv.classList.remove('d-flex');
                    progressBar.classList.add('progress-bar-animated');
                    btn.classList.remove('d-none');
                    loadAutoPublish();
                }, 3000);
            }
        } catch (e) { /* ignore polling errors */ }
    }, 8000);
}

// ── Telegram Settings ───────────────────────────────────────
async function loadTelegramSettings() {
    try {
        const data = await api('GET', 'api/telegram.php?action=get');
        if (data.bot_token) document.getElementById('telegramBotToken').value = data.bot_token;
        if (data.chat_id) document.getElementById('telegramChatId').value = data.chat_id;
    } catch (e) { /* ignore */ }
}

async function saveTelegramSettings() {
    const botToken = document.getElementById('telegramBotToken').value.trim();
    const chatId = document.getElementById('telegramChatId').value.trim();

    try {
        const data = await api('POST', 'api/telegram.php?action=save', { bot_token: botToken, chat_id: chatId });
        if (data.error) throw new Error(data.error);
        showToast('Ustawienia Telegram zapisane', 'success');
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

async function testTelegram() {
    try {
        const data = await api('POST', 'api/telegram.php?action=test');
        if (data.error) throw new Error(data.error);
        showToast(data.message || 'Wiadomość testowa wysłana', 'success');
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

// ── Skalmar webhook (bot reply on mention) ──────────────────
async function loadSkalmarStatus() {
    const statusEl = document.getElementById('skalmarStatus');
    const enableBtn = document.getElementById('skalmarEnableBtn');
    const disableBtn = document.getElementById('skalmarDisableBtn');
    if (!statusEl) return;

    try {
        const data = await api('GET', 'api/telegram.php?action=webhook-status');
        if (data.error) throw new Error(data.error);
        if (data.enabled) {
            statusEl.innerHTML = `<span class="status status-green"><span class="status-dot status-dot-animated"></span>Skalmar aktywny</span> <span class="text-secondary">→ ${esc(data.url)}</span>`;
            enableBtn.style.display = 'none';
            disableBtn.style.display = '';
        } else {
            statusEl.innerHTML = '<span class="status status-secondary"><span class="status-dot"></span>Skalmar nieaktywny</span>';
            enableBtn.style.display = '';
            disableBtn.style.display = 'none';
        }
        if (data.last_error_message) {
            statusEl.innerHTML += `<div class="text-danger small mt-1"><i class="ti ti-alert-triangle me-1"></i>Ostatni błąd: ${esc(data.last_error_message)}</div>`;
        }
    } catch (e) {
        statusEl.innerHTML = '<span class="text-danger small">Błąd: ' + esc(e.message) + '</span>';
    }
}

async function enableSkalmar() {
    try {
        const data = await api('POST', 'api/telegram.php?action=webhook-enable');
        if (data.error) throw new Error(data.error);
        showToast('Skalmar aktywowany! Napisz coś z "Skalmar" w grupie.', 'success');
        loadSkalmarStatus();
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

async function disableSkalmar() {
    if (!confirm('Wyłączyć Skalmara? Bot przestanie odpowiadać na wiadomości.')) return;
    try {
        const data = await api('POST', 'api/telegram.php?action=webhook-disable');
        if (data.error) throw new Error(data.error);
        showToast('Skalmar wyłączony', 'info');
        loadSkalmarStatus();
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    }
}

// ── Init auto-publish on page load ──────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    if (window.location.search.includes('page=auto-publish')) {
        initAutoPublish();
    }
    if (window.location.search.includes('page=settings') && document.getElementById('telegramBotToken')) {
        loadTelegramSettings();
        loadSkalmarStatus();
    }
    if (window.location.search.includes('page=indexation')) {
        initIndexationPage();
    }
});

// ── Panel zgłoszeń do indeksacji (Rapid + kontrola GSC + mapy witryn) ──
let indexPanelData = null;

async function loadIndexPanel() {
    const tbody = document.getElementById('ipTableBody');
    if (!tbody) return;
    try {
        indexPanelData = await api('GET', 'api/index-panel.php');
        if (indexPanelData.error) throw new Error(indexPanelData.error);
        renderIndexPanelKpis();
        renderIndexPanelTable();
        renderIndexPanelProjects();
        renderIndexPanelSitemaps();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-3">Błąd: ${esc(e.message)}</td></tr>`;
    }
}

function ipRowState(r) {
    if (r.status === 'queued') return 'queued';
    if (r.status === 'skipped') return 'skipped';
    if (r.indexed_at) return 'indexed';
    const submittedAgo = (Date.now() - new Date((r.submitted_at || '') .replace(' ', 'T') + 'Z')) / 86400000;
    if (r.resubmits > 0 && submittedAgo > 14) return 'quality';
    if (r.gsc_checked_at) return 'notindexed';
    return 'waiting';
}

function renderIndexPanelKpis() {
    const k = indexPanelData.kpi || {};
    const pct = k.checked_30d ? Math.round(k.indexed_30d / k.checked_30d * 100) + '%' : '—';
    const tile = (val, label, cls = '') => `<div class="col-6 col-md-3 col-xl"><div class="h2 mb-0 ${cls}">${val}</div><div class="text-secondary small">${label}</div></div>`;
    document.getElementById('ipKpis').innerHTML =
        tile(k.credits ?? '—', 'Kredyty Rapid', (k.credits !== null && k.credits < 50) ? 'text-danger' : '') +
        tile(formatNumber(k.queued || 0), 'W kolejce') +
        tile(formatNumber(k.submitted_30d || 0), 'Zgłoszone (30 dni)') +
        tile(`${formatNumber(k.indexed_30d || 0)} <span class="small text-secondary">/ ${formatNumber(k.checked_30d || 0)}</span>`, `Zaindeksowane / sprawdzone (${pct})`) +
        tile(formatNumber(k.resubmitted || 0), 'Zgłoszone ponownie') +
        tile(formatNumber(k.quality || 0), 'Problem jakościowy', k.quality ? 'text-warning' : '') +
        tile(`${formatNumber(k.indexnow_30d || 0)} <span class="small text-secondary">· ${k.indexnow_sites || 0} stron</span>`, 'IndexNow (Bing, 30 dni)');
}

function renderIndexPanelTable() {
    const tbody = document.getElementById('ipTableBody');
    const filter = document.getElementById('ipFilter')?.value || '';
    const rows = (indexPanelData.recent || []).filter(r => !filter || ipRowState(r) === filter);
    document.getElementById('ipCount').textContent = `${rows.length} adresów (ostatnie 300 zgłoszeń)`;
    if (!rows.length) { tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">Brak adresów</td></tr>'; return; }
    const badge = {
        queued: '<span class="badge bg-secondary-lt">W kolejce</span>',
        waiting: '<span class="badge bg-blue-lt">Czeka na Google</span>',
        indexed: '<span class="badge bg-green-lt">Zaindeksowany</span>',
        notindexed: '<span class="badge bg-orange-lt">Niezaindeksowany</span>',
        quality: '<span class="badge bg-red-lt">Problem jakościowy</span>',
        skipped: '<span class="badge bg-secondary-lt">Pominięty</span>',
    };
    tbody.innerHTML = rows.map(r => {
        const st = ipRowState(r);
        const when = r.submitted_at ? r.submitted_at.slice(0, 16) : (r.status === 'queued' ? 'od ' + (r.available_at || '').slice(0, 16) : '—');
        const notes = [
            r.gsc_state && st !== 'indexed' ? esc(r.gsc_state) : '',
            r.resubmits > 0 ? 'zgłoszony ponownie' : '',
            r.indexnow_at ? 'IndexNow ✓' : '',
            r.last_reason ? esc(r.last_reason) : '',
        ].filter(Boolean).join(' · ');
        return `<tr>
            <td class="small text-truncate" style="max-width:360px"><a href="${esc(r.url)}" target="_blank">${esc(r.url.replace(/^https?:\/\//, ''))}</a></td>
            <td class="small">${esc(r.site || '')}</td>
            <td class="small">${esc(r.source || '')}</td>
            <td class="small text-nowrap">${esc(when)}</td>
            <td>${badge[st] || ''}${r.indexed_at ? `<div class="small text-secondary">${esc(r.indexed_at.slice(0, 10))}</div>` : ''}</td>
            <td class="small text-secondary">${notes}</td>
        </tr>`;
    }).join('');
}

function renderIndexPanelProjects() {
    const tbody = document.getElementById('ipProjectsBody');
    const rows = indexPanelData.projects || [];
    tbody.innerHTML = rows.length ? rows.map(p => `<tr>
        <td class="small">${esc(p.name)}<div class="text-secondary">${esc((p.created_at || '').slice(0, 16))}</div></td>
        <td class="text-end">${p.url_count}</td>
        <td class="text-end">${p.indexed}</td>
        <td class="small">${esc(p.status)}</td>
    </tr>`).join('') : '<tr><td colspan="4" class="text-center text-muted py-3">Brak projektów</td></tr>';
}

function renderIndexPanelSitemaps() {
    const tbody = document.getElementById('ipSitemapsBody');
    const rows = indexPanelData.sitemaps || [];
    tbody.innerHTML = rows.map(s => {
        let state = '<span class="text-secondary small">nie synchronizowano</span>';
        if (s.last_error) state = `<span class="text-danger small">${esc(s.last_error)}</span>`;
        else if (s.synced_at && !s.maps) state = '<span class="text-warning small">brak mapy w GSC</span>';
        else if (s.errors > 0) state = `<span class="text-danger small">${s.errors} błędów</span>`;
        else if (s.pending) state = '<span class="text-blue small">przetwarzana</span>';
        else if (s.synced_at) state = '<span class="text-success small">OK</span>';
        return `<tr>
            <td class="small">${esc(s.name)}</td>
            <td class="text-end">${s.maps || 0}</td>
            <td class="small text-nowrap">${esc((s.last_submitted || '—').slice(0, 10))}</td>
            <td class="small text-nowrap">${esc((s.last_downloaded || '—').slice(0, 10))}</td>
            <td class="text-end small">${s.urls_submitted ? formatNumber(s.urls_submitted) : '—'}</td>
            <td>${state}</td>
            <td class="small">${s.indexnow ? '<span class="text-success">✓</span>' : (s.indexnow_checked ? '<span class="text-secondary">brak pliku</span>' : '—')}</td>
        </tr>`;
    }).join('');
}

async function syncSitemapsNow() {
    const btn = document.getElementById('ipSyncBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Synchronizuję...';
    try {
        const r = await api('POST', 'api/index-panel.php', { action: 'sync-sitemaps' });
        if (r.error) throw new Error(r.error);
        showToast(`Mapy witryn: ${r.sites} stron, ${r.submitted} zgłoszeń, ${r.errors} błędów · IndexNow: ${r.indexnow_verified} stron`, r.errors ? 'warning' : 'success');
        loadIndexPanel();
    } catch (e) {
        showToast('Błąd: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="ti ti-refresh"></i> Synchronizuj teraz';
    }
}

// ── Indeksacja (zakładka Indeksacja) ─────────────────────────
let indexationData = [];
const idxSelected = new Set();

async function initIndexationPage() {
    await loadIndexationOverview();
    loadIndexationChart();
    loadIndexPanel();
}

async function loadIndexationOverview() {
    const tbody = document.getElementById('idxTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4"><i class="bi bi-arrow-clockwise spin"></i> Ładowanie...</td></tr>';
    try {
        const data = await api('GET', 'api/indexation.php?action=overview');
        if (data.error) { tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">${esc(data.error)}</td></tr>`; return; }
        indexationData = data.sites || [];
        const t = data.totals || {};
        document.getElementById('idxSummary').style.display = '';
        document.getElementById('idxTotal').textContent = formatNumber(t.total || 0);
        document.getElementById('idxIndexed').textContent = formatNumber(t.indexed || 0);
        document.getElementById('idxNotIndexed').textContent = formatNumber(t.not_indexed || 0);
        document.getElementById('idxPct').textContent = (t.pct != null ? t.pct + '%' : '—');
        renderIndexationTable();
        updateIdxSelectionUI();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">Błąd: ${esc(e.message)}</td></tr>`;
    }
}

function renderIndexationTable() {
    const tbody = document.getElementById('idxTableBody');
    if (!tbody) return;
    if (indexationData.length === 0) { tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">Brak stron</td></tr>'; return; }
    tbody.innerHTML = indexationData.map(s => {
        const scanned = s.total > 0;
        const pct = s.pct;
        const barColor = pct == null ? 'bg-secondary' : (pct >= 80 ? 'bg-success' : (pct >= 50 ? 'bg-warning' : 'bg-danger'));
        const bar = scanned
            ? `<div class="d-flex justify-content-between small"><span>${pct}%</span></div>
               <div class="progress" style="height:6px"><div class="progress-bar ${barColor}" style="width:${Math.min(100, pct)}%"></div></div>`
            : '<span class="text-secondary small">— brak skanu —</span>';
        const lastCheck = s.last_check ? esc(s.last_check.replace('T', ' ').slice(0, 16)) : '<span class="text-secondary">nigdy</span>';
        const checked = idxSelected.has(s.site_id) ? 'checked' : '';
        const notIdxBadge = s.not_indexed > 0 ? `<span class="text-danger fw-bold">${formatNumber(s.not_indexed)}</span>` : '0';
        const submittedInfo = s.submitted_pending > 0 ? `<span class="badge bg-azure-lt ms-1" title="Zgłoszone do indexera, jeszcze niezaindeksowane">${s.submitted_pending} zgł.</span>` : '';
        return `
        <tr>
            <td><input type="checkbox" class="form-check-input m-0" ${checked} onchange="idxToggleRow(${s.site_id}, this.checked)"></td>
            <td><a href="index.php?page=site-card&id=${s.site_id}">${esc(s.name)}</a><div class="small text-secondary text-truncate" style="max-width:220px">${esc(s.url)}</div></td>
            <td class="text-end">${formatNumber(s.total)}</td>
            <td class="text-end text-success">${formatNumber(s.indexed)}</td>
            <td class="text-end">${notIdxBadge}${submittedInfo}</td>
            <td>${bar}</td>
            <td class="small">${lastCheck}</td>
            <td class="text-end text-nowrap">
                <button class="btn btn-sm btn-ghost-secondary" onclick="showSiteNonIndexed(${s.site_id})" title="Pokaż niezaindeksowane" ${s.not_indexed > 0 ? '' : 'disabled'}><i class="ti ti-list"></i></button>
                <button class="btn btn-sm btn-ghost-primary" onclick="refreshSiteIndexation(${s.site_id}, this)" title="Odśwież skan tej domeny"><i class="ti ti-refresh"></i></button>
            </td>
        </tr>`;
    }).join('');
}

function idxToggleAll(checked) {
    idxSelected.clear();
    if (checked) indexationData.forEach(s => idxSelected.add(s.site_id));
    renderIndexationTable();
    updateIdxSelectionUI();
}
function idxToggleRow(siteId, checked) {
    if (checked) idxSelected.add(siteId); else idxSelected.delete(siteId);
    updateIdxSelectionUI();
    const all = document.getElementById('idxSelectAll');
    if (all) all.checked = indexationData.length > 0 && idxSelected.size === indexationData.length;
}
function updateIdxSelectionUI() {
    const n = idxSelected.size;
    const cnt = document.getElementById('idxSelectedCount'); if (cnt) cnt.textContent = n;
    const exp = document.getElementById('idxExportSelBtn'); if (exp) exp.disabled = n === 0;
    const sub = document.getElementById('idxSubmitBtn'); if (sub) sub.disabled = n === 0;
}

async function loadIndexationChart() {
    try {
        const data = await api('GET', 'api/indexation.php?action=timeseries');
        const series = (data && data.series) || [];
        const card = document.getElementById('idxChartCard');
        const holder = document.getElementById('idxChart');
        if (!holder) return;
        holder.innerHTML = renderIdxChartSvg(series);
        if (card) card.style.display = '';
    } catch (e) { /* ignore */ }
}

function renderIdxChartSvg(series) {
    if (!series || series.length < 2) {
        return '<div class="text-secondary small py-3 text-center">Za mało danych na wykres — potrzeba co najmniej 2 dni skanów (nocny CRON zapełni to z czasem).</div>';
    }
    const W = 820, H = 180, padL = 40, padR = 10, padT = 12, padB = 22;
    const n = series.length;
    const maxV = Math.max(1, ...series.map(s => s.total));
    const x = i => padL + (W - padL - padR) * (n === 1 ? 0 : i / (n - 1));
    const y = v => padT + (H - padT - padB) * (1 - v / maxV);
    const line = (key, color) => {
        const pts = series.map((s, i) => `${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');
        return `<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts}"/>`;
    };
    let grid = '';
    for (const f of [0, 0.5, 1]) {
        const gy = y(maxV * f);
        grid += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="var(--tblr-border-color)" stroke-width="1" opacity="0.5"/>`;
        grid += `<text x="4" y="${gy + 3}" font-size="9" fill="var(--tblr-body-color)" opacity="0.6">${Math.round(maxV * f)}</text>`;
    }
    const lbl = (i, anchor) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" font-size="9" fill="var(--tblr-body-color)" opacity="0.6" text-anchor="${anchor}">${esc(series[i].date.slice(5))}</text>`;
    return `
        <div class="d-flex gap-3 small mb-1">
            <span><span style="display:inline-block;width:10px;height:10px;background:#2fb344;border-radius:2px"></span> Zaindeksowane</span>
            <span><span style="display:inline-block;width:10px;height:10px;background:#d63939;border-radius:2px"></span> Niezaindeksowane</span>
        </div>
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:520px;height:auto" preserveAspectRatio="none">
            ${grid}
            ${line('indexed', '#2fb344')}
            ${line('not_indexed', '#d63939')}
            ${lbl(0, 'start')}${lbl(n - 1, 'end')}
        </svg>`;
}

async function refreshSiteIndexation(siteId, btn) {
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="bi bi-arrow-clockwise spin"></i>'; }
    showToast('Skanuję indeksację domeny… to może potrwać do minuty', 'info');
    try {
        const r = await api('POST', 'api/indexation.php?action=refresh', { site_id: siteId });
        if (r.error) { showToast('Błąd: ' + r.error, 'error'); }
        else {
            let msg = `Skan OK: ${r.name} — zaind. ${r.indexed}, niezaind. ${r.not_indexed} (sprawdzono ${r.scanned}`;
            if (r.skipped) msg += `, pominięto ${r.skipped}`;
            msg += ')' + (r.error ? ' — ' + r.error : '');
            showToast(msg, 'success');
            await loadIndexationOverview();
            loadIndexationChart();
        }
    } catch (e) { showToast('Błąd skanu: ' + e.message, 'error'); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = '<i class="ti ti-refresh"></i>'; } }
}

async function showSiteNonIndexed(siteId) {
    const body = document.getElementById('idxUrlsModalBody');
    const title = document.getElementById('idxUrlsModalTitle');
    body.innerHTML = '<div class="text-center text-muted py-3"><i class="bi bi-arrow-clockwise spin"></i> Ładowanie...</div>';
    new bootstrap.Modal(document.getElementById('idxUrlsModal')).show();
    try {
        const data = await api('GET', `api/indexation.php?action=site-detail&site_id=${siteId}`);
        title.textContent = `Niezaindeksowane: ${data.name || ''} (${(data.urls || []).length})`;
        if (!data.urls || data.urls.length === 0) {
            body.innerHTML = '<div class="text-success py-2">Wszystkie sprawdzone podstrony są zaindeksowane 🎉</div>';
        } else {
            body.innerHTML = `<div class="table-responsive"><table class="table table-sm table-vcenter">
                <thead><tr><th>URL</th><th>Stan (GSC)</th><th>Zgłoszony</th></tr></thead>
                <tbody>${data.urls.map(u => `<tr>
                    <td><a href="${esc(u.url)}" target="_blank" rel="noopener" class="text-truncate d-inline-block" style="max-width:340px">${esc(u.url)}</a></td>
                    <td class="small">${esc(u.coverage_state || u.verdict || '')}</td>
                    <td class="small">${u.submitted_at ? esc(u.submitted_at.slice(0, 10)) : '—'}</td>
                </tr>`).join('')}</tbody></table></div>`;
        }
        const submitBtn = document.getElementById('idxModalSubmitBtn');
        submitBtn.disabled = !data.urls || data.urls.length === 0;
        submitBtn.onclick = () => submitNonIndexedToRapid([siteId]);
    } catch (e) {
        body.innerHTML = `<div class="text-danger py-2">Błąd: ${esc(e.message)}</div>`;
    }
}

function exportNonIndexed(selectedOnly) {
    let param = 'all';
    if (selectedOnly) {
        if (idxSelected.size === 0) { showToast('Zaznacz domeny', 'warning'); return; }
        param = [...idxSelected].join(',');
    }
    const a = document.createElement('a');
    a.href = `api/indexation.php?action=export&site_ids=${encodeURIComponent(param)}`;
    document.body.appendChild(a); a.click(); a.remove();
}

async function submitNonIndexedToRapid(siteIds) {
    const ids = siteIds || [...idxSelected];
    if (!ids || ids.length === 0) { showToast('Zaznacz domeny', 'warning'); return; }
    if (!confirm(`Zgłosić niezaindeksowane podstrony z ${ids.length} domen(y) do Rapid URL Indexer? Zużyje kredyty (1/URL).`)) return;
    showToast('Zgłaszam do Rapid URL Indexer…', 'info');
    try {
        const r = await api('POST', 'api/indexation.php?action=submit-index', { site_ids: ids });
        if (r.error) { showToast('Błąd: ' + r.error, 'error'); return; }
        if (r.submitted === 0) { showToast(r.message || 'Brak URL-i do zgłoszenia', 'warning'); }
        else showToast(`Zgłoszono ${r.submitted} URL-i${r.project_id ? ' (projekt #' + r.project_id + ')' : ''}`, 'success');
        const m = bootstrap.Modal.getInstance(document.getElementById('idxUrlsModal')); if (m) m.hide();
        await loadIndexationOverview();
    } catch (e) { showToast('Błąd zgłoszenia: ' + e.message, 'error'); }
}

function renderSparklineSvg(daily, metric) {
    if (!daily || daily.length < 2) return '<span class="text-muted">—</span>';

    const values = daily.map(d => d[metric] || 0);
    const max = Math.max(...values, 1);
    const width = 120;
    const height = 30;

    const points = values.map((v, i) => {
        const x = (i / (values.length - 1)) * width;
        const y = height - (v / max) * (height - 4) - 2;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

    const trend = values[values.length - 1] >= values[0] ? '#198754' : '#dc3545';

    return `<svg width="${width}" height="${height}" style="display:block">
        <polyline points="${points}" fill="none" stroke="${trend}" stroke-width="1.5" />
    </svg>`;
}

// ══════════════════════════════════════════════════════════════
// ── Dashboard Redesign: stats + ApexCharts ──────────────────
// ══════════════════════════════════════════════════════════════
async function loadDashboardStats() {
    if (!document.getElementById('statTodayPubs')) return; // only on dashboard

    let data;
    try {
        data = await api('GET', 'api/dashboard-stats.php');
        if (!data.success) throw new Error(data.error || 'Błąd');
    } catch (e) {
        console.warn('[dashboard-stats]', e);
        return;
    }

    const fmt = n => new Intl.NumberFormat('pl-PL').format(n);
    const pct = (v) => {
        if (v == null) return '';
        const cls = v > 0 ? 'text-green' : v < 0 ? 'text-red' : 'text-secondary';
        const ti = v > 0 ? 'ti-trending-up' : v < 0 ? 'ti-trending-down' : 'ti-minus';
        return `<span class="${cls} d-inline-flex align-items-center lh-1"><strong>${Math.abs(Math.round(v))}%</strong><i class="ti ${ti} ms-1"></i></span>`;
    };

    // Greeting row
    setText('statTodayPubs', fmt(data.today_pubs));
    setText('statWeekPubs', fmt(data.week_pubs));
    if (data.success_rate !== null) {
        setText('statSuccessText', data.success_rate + '% (ostatnie 30 dni)');
        const bar = document.getElementById('statSuccessBar');
        if (bar) bar.style.width = data.success_rate + '%';
    } else {
        setText('statSuccessText', 'brak danych');
    }

    // GSC totals + sparklines
    setText('statGscClicks', fmt(data.gsc.total_clicks));
    setText('statGscImpressions', fmt(data.gsc.total_impressions));
    setText('statKeywords', fmt(data.gsc.total_keywords));
    setHTML('statGscClicksChange', pct(data.gsc.clicks_change));
    setHTML('statGscImpressionsChange', pct(data.gsc.impressions_change));

    // Links total from API (atomic, independent of sitesData load order)
    setText('statLinks', fmt(data.total_links || 0));

    // CRON activity section
    if (data.cron) renderCronActivity(data.cron);

    // Publications daily total
    const pubsTotal = (data.pubs_daily || []).reduce((s, x) => s + x.count, 0);
    setText('statPubsTotal', fmt(pubsTotal));

    // Info boxes
    setText('statTodayAutoPubs', fmt(data.info_boxes.today_auto_pubs));
    setText('statPendingQueue', fmt(data.info_boxes.pending_queue));
    setText('statAutoErrors', fmt(data.info_boxes.errors));
    setText('statNextCron', data.info_boxes.next_cron);

    // ApexCharts — only if loaded
    if (typeof ApexCharts === 'undefined') {
        console.warn('ApexCharts not loaded — charts skipped');
        return;
    }

    // GSC Impressions sparkline (row 1)
    renderSparkline('chartGscImpressions',
        (data.gsc.daily || []).map(d => d.impressions),
        (data.gsc.daily || []).map(d => d.date),
        '#fd7e14', 100);

    // GSC Clicks sparkline (row 2)
    renderSparkline('chartGscClicks',
        (data.gsc.daily || []).map(d => d.clicks),
        (data.gsc.daily || []).map(d => d.date),
        '#206bc4', 35);

    // Publications daily bar chart (row 2)
    renderBarChart('chartPubsDaily',
        (data.pubs_daily || []).map(d => d.count),
        (data.pubs_daily || []).map(d => d.date),
        '#2fb344');

    // Network health radial gauge (row 1)
    renderHealthGauge('chartNetwork', data.network, 'statNetworkText');
}

function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
function setHTML(id, v) { const el = document.getElementById(id); if (el) el.innerHTML = v; }

function renderSparkline(elId, data, cats, color, height) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = '';
    new ApexCharts(el, {
        chart: { type: 'area', height: height || 40, sparkline: { enabled: true }, animations: { enabled: false } },
        series: [{ name: '', data }],
        xaxis: { categories: cats, crosshairs: { width: 1 } },
        stroke: { curve: 'smooth', width: 2 },
        fill: { opacity: 0.2 },
        colors: [color],
        tooltip: { theme: 'dark', fixed: { enabled: false }, x: { show: true }, y: { formatter: v => new Intl.NumberFormat('pl-PL').format(v) }, marker: { show: false } },
    }).render();
}

function renderBarChart(elId, data, cats, color) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = '';
    new ApexCharts(el, {
        chart: { type: 'bar', height: 40, sparkline: { enabled: true }, animations: { enabled: false } },
        series: [{ name: 'Publikacje', data }],
        xaxis: { categories: cats },
        colors: [color],
        plotOptions: { bar: { columnWidth: '60%', borderRadius: 2 } },
        tooltip: { theme: 'dark', fixed: { enabled: false }, x: { show: true }, y: { formatter: v => v + ' publikacji' }, marker: { show: false } },
    }).render();
}

function renderHealthGauge(elId, net, textElId) {
    const el = document.getElementById(elId);
    if (!el) return;
    const total = net.total_sites || 1;
    const ok = Math.min(net.http_ok || 0, net.api_ok || 0);
    const pct = Math.round(ok / total * 100);
    el.innerHTML = '';
    new ApexCharts(el, {
        chart: { type: 'radialBar', height: 140, animations: { enabled: false }, sparkline: { enabled: true } },
        series: [pct],
        colors: [pct > 90 ? '#2fb344' : pct > 70 ? '#fd7e14' : '#d63939'],
        plotOptions: {
            radialBar: {
                hollow: { size: '55%' },
                track: { background: 'rgba(255,255,255,0.08)' },
                dataLabels: {
                    name: { show: false },
                    value: { fontSize: '22px', fontWeight: 700, offsetY: 6, color: '#fff', formatter: v => Math.round(v) + '%' }
                }
            }
        },
        stroke: { lineCap: 'round' },
    }).render();

    const txt = document.getElementById(textElId);
    if (txt) txt.textContent = `${ok} / ${total} stron OK (HTTP + API)`;
}

// ── CRON activity card rendering ─────────────────────────
function renderCronActivity(cron) {
    const fmtDate = (iso) => {
        if (!iso) return 'nigdy';
        const d = new Date(iso.replace(' ', 'T'));
        if (isNaN(d)) return iso;
        return d.toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    };
    const statusBadge = (lastRun, freshWindow) => {
        if (!lastRun) return statusDot('secondary', 'Nigdy');
        const ago = (Date.now() - new Date(lastRun.replace(' ', 'T')).getTime()) / 3600000;
        if (ago <= freshWindow) return statusDot('green', 'OK');
        if (ago <= freshWindow * 2) return statusDot('orange', 'Opóźniony');
        return statusDot('red', 'Nieaktualny');
    };

    // Status CRON runs daily (24h window)
    setHTML('cronStatusBadge', statusBadge(cron.status.last_run, 26));
    setText('cronStatusLast', fmtDate(cron.status.last_run));
    setText('cronStatusNext', fmtDate(cron.status.next_run));

    setHTML('cronGscBadge', statusBadge(cron.gsc.last_run, 26));
    setText('cronGscLast', fmtDate(cron.gsc.last_run));
    setText('cronGscNext', fmtDate(cron.gsc.next_run));

    setHTML('cronApBadge', statusBadge(cron.auto_publish.last_run, 26));
    setText('cronApLast', fmtDate(cron.auto_publish.last_run));
    setText('cronApNext', fmtDate(cron.auto_publish.next_run));
    setText('cronApToday', cron.auto_publish.published_today || 0);
    setText('cronApErrors', cron.auto_publish.errors_total || 0);
}

// ═══════════════════════════════════════════════════════════════
//  2FA (TOTP) — profile page wizard
// ═══════════════════════════════════════════════════════════════
let _tfaOtpauth = null;
let _tfaLastCodes = [];

async function tfaStartSetup() {
    const r = await api('POST', '/api/2fa-setup.php');
    if (r.error) { showToast(r.error, 'error'); return; }
    _tfaOtpauth = r.otpauth;
    const secretEl = document.getElementById('tfaSecretText');
    if (secretEl) secretEl.value = r.secret;
    const qrBox = document.getElementById('tfaQrBox');
    if (qrBox && typeof qrcode === 'function') {
        try {
            const qr = qrcode(0, 'M');
            qr.addData(r.otpauth);
            qr.make();
            qrBox.innerHTML = qr.createImgTag(7, 14);
        } catch (e) {
            qrBox.innerHTML = '<div class="text-danger small">Błąd generowania QR: ' + esc(e.message) + '</div>';
        }
    } else if (qrBox) {
        qrBox.innerHTML = '<div class="text-secondary small">Biblioteka QR nie załadowana — użyj sekretu poniżej</div>';
    }
    document.getElementById('tfaSetupWizard').style.display = '';
    document.getElementById('tfaSetupBtn')?.setAttribute('disabled', 'disabled');
    document.getElementById('tfaVerifyCode')?.focus();
}

function tfaCancelSetup() {
    document.getElementById('tfaSetupWizard').style.display = 'none';
    document.getElementById('tfaVerifyCode').value = '';
    document.getElementById('tfaMsg').innerHTML = '';
    document.getElementById('tfaSetupBtn')?.removeAttribute('disabled');
}

function tfaCopySecret() {
    const el = document.getElementById('tfaSecretText');
    if (!el) return;
    navigator.clipboard.writeText(el.value).then(() => showToast('Sekret skopiowany', 'success'));
}

async function tfaConfirmEnable() {
    const code = (document.getElementById('tfaVerifyCode').value || '').replace(/\D/g, '');
    const msg = document.getElementById('tfaMsg');
    if (code.length !== 6) {
        msg.innerHTML = '<div class="text-danger small">Wpisz pełny 6-cyfrowy kod.</div>';
        return;
    }
    const r = await api('POST', '/api/2fa-enable.php', {code});
    if (r.error) {
        msg.innerHTML = '<div class="text-danger small">' + esc(r.error) + '</div>';
        return;
    }
    _tfaLastCodes = r.recovery_codes || [];
    tfaCancelSetup();
    tfaShowRecoveryCodes(_tfaLastCodes);
    showToast('2FA aktywowane', 'success');
    // Update status badge in-place
    const b = document.getElementById('tfaStatusBadge');
    if (b) { b.className = 'ms-auto badge bg-green-lt'; b.textContent = 'Włączone'; }
}

async function tfaDisable() {
    const password = prompt('Aby wyłączyć 2FA, podaj swoje aktualne hasło:');
    if (!password) return;
    const r = await api('POST', '/api/2fa-disable.php', {password});
    if (r.error) { showToast(r.error, 'error'); return; }
    showToast('2FA zostało wyłączone', 'success');
    setTimeout(() => location.reload(), 600);
}

async function tfaRegenerateCodes() {
    const password = prompt('Aby wygenerować nowe kody odzyskiwania, podaj swoje aktualne hasło:');
    if (!password) return;
    const r = await api('POST', '/api/2fa-regenerate-codes.php', {password});
    if (r.error) { showToast(r.error, 'error'); return; }
    _tfaLastCodes = r.recovery_codes || [];
    tfaShowRecoveryCodes(_tfaLastCodes);
    const c = document.getElementById('tfaRecoveryCount');
    if (c) c.textContent = String(_tfaLastCodes.length);
    showToast('Wygenerowano nowe kody odzyskiwania', 'success');
}

function tfaShowRecoveryCodes(codes) {
    const list = document.getElementById('tfaCodesList');
    const box  = document.getElementById('tfaCodesBox');
    if (!list || !box) return;
    list.innerHTML = codes.map(c =>
        '<div class="col-6"><div class="border rounded px-2 py-1 text-center">' + esc(c) + '</div></div>'
    ).join('');
    box.style.display = '';
    box.scrollIntoView({behavior: 'smooth', block: 'center'});
}

function tfaHideCodes() {
    document.getElementById('tfaCodesBox').style.display = 'none';
}

function tfaCopyCodes() {
    navigator.clipboard.writeText(_tfaLastCodes.join('\n')).then(() => showToast('Kody skopiowane', 'success'));
}

function tfaDownloadCodes() {
    const text = 'Semtree Zaplecze — kody odzyskiwania 2FA\n' +
                 'Wygenerowano: ' + new Date().toISOString() + '\n\n' +
                 _tfaLastCodes.join('\n') + '\n';
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'semtree-2fa-recovery-codes.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


// ═══════════════════════════════════════════════════════════════
//  PUBLIKUJ MASOWO — bulk publish do różnych stron zapleczowych
// ═══════════════════════════════════════════════════════════════

let bulkArticles = [];          // [{id, title, content, site_id, category_id, author_id, image_data, image_filename, publish_date, status}]
let bulkSitesList = [];          // [{id, name}]
const bulkWpDataCache = {};      // bulkWpDataCache[siteId] = {categories, authors, _loadingPromise}
let bulkPublishedUrls = [];

async function initBulkPublish() {
    if (!document.getElementById('bulkArticlesTable')) return;
    try {
        const sites = await api('GET', 'api/sites.php');
        bulkSitesList = Array.isArray(sites) ? sites : (sites.sites || []);
        bulkSitesList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } catch (e) {
        showToast('Nie udalo sie zaladowac listy stron: ' + e.message, 'error');
        bulkSitesList = [];
    }
    populateBulkBulkSiteSelect();
    renderBulkTable();
}

function populateBulkBulkSiteSelect() {
    const sel = document.getElementById('bulkBulkSite');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- wybierz --</option>' +
        bulkSitesList.map(s => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('');
}

async function loadBulkWpData(siteId) {
    siteId = parseInt(siteId);
    if (!siteId) return null;
    if (bulkWpDataCache[siteId] && bulkWpDataCache[siteId].categories) {
        return bulkWpDataCache[siteId];
    }
    if (bulkWpDataCache[siteId] && bulkWpDataCache[siteId]._loadingPromise) {
        return bulkWpDataCache[siteId]._loadingPromise;
    }
    const promise = (async () => {
        try {
            const [cats, auths] = await Promise.all([
                api('GET', 'api/wp-data.php?site_id=' + siteId + '&type=categories'),
                api('GET', 'api/wp-data.php?site_id=' + siteId + '&type=authors'),
            ]);
            const data = {
                categories: Array.isArray(cats) ? cats : [],
                authors: Array.isArray(auths) ? auths : [],
            };
            bulkWpDataCache[siteId] = data;
            return data;
        } catch (e) {
            showToast('Blad WP data: ' + e.message, 'error');
            return {categories: [], authors: []};
        }
    })();
    bulkWpDataCache[siteId] = {_loadingPromise: promise};
    return promise;
}

function uploadDocxBulk(input) {
    const files = Array.from(input.files);
    if (!files.length) return;
    input.value = '';
    const status = document.getElementById('bulkArticleCount');
    status.innerHTML = '<i class="ti ti-loader spin"></i> Przetwarzam ' + files.length + ' plikow...';
    let done = 0;
    files.forEach(file => {
        const formData = new FormData();
        formData.append('file', file);
        fetch('api/upload-docx.php', {method: 'POST', body: formData, credentials: 'same-origin'})
            .then(r => r.json())
            .then(r => {
                if (r.error) {
                    showToast('Blad parsowania ' + file.name + ': ' + r.error, 'error');
                } else {
                    bulkArticles.push({
                        id: Date.now() + Math.random(),
                        title: r.title || file.name.replace(/\.docx$/i, ''),
                        content: r.html_body || '',
                        site_id: '', category_id: '', author_id: '',
                        image_data: '', image_filename: '',
                        publish_date: '', status: 'draft',
                    });
                }
            })
            .catch(e => showToast('Blad uploadu ' + file.name + ': ' + e.message, 'error'))
            .finally(() => {
                done++;
                if (done === files.length) {
                    renderBulkTable();
                    status.textContent = '';
                }
            });
    });
}

function renderBulkTable() {
    const tbody = document.getElementById('bulkArticlesBody');
    if (!tbody) return;
    const count = document.getElementById('bulkArticleCount');
    if (count) count.textContent = bulkArticles.length > 0 ? (bulkArticles.length + ' artykulow') : '';

    if (bulkArticles.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="text-center text-secondary">Brak artykulow. Wgraj DOCX lub dodaj recznie.</td></tr>';
        updateBulkBulkControls();
        return;
    }

    const siteOpts = bulkSitesList.map(s => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('');

    tbody.innerHTML = bulkArticles.map((a, i) => {
        const cache = a.site_id ? bulkWpDataCache[parseInt(a.site_id)] : null;
        const cats = (cache && cache.categories) || [];
        const auths = (cache && cache.authors) || [];
        const loading = a.site_id && cache && cache._loadingPromise && !cache.categories;

        const sitePicker =
            '<option value="">--</option>' +
            bulkSitesList.map(s => '<option value="' + s.id + '"' + (String(a.site_id) === String(s.id) ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');

        const catOpts = '<option value="">--</option>' +
            cats.map(c => '<option value="' + c.id + '"' + (String(a.category_id) === String(c.id) ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
        const authOpts = '<option value="">--</option>' +
            auths.map(au => '<option value="' + au.id + '"' + (String(a.author_id) === String(au.id) ? ' selected' : '') + '>' + esc(au.name) + '</option>').join('');

        const imgPreview = a.image_data
            ? '<img src="data:image/' + ((a.image_filename || '').toLowerCase().endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + a.image_data + '" style="height:32px;border-radius:4px" title="' + esc(a.image_filename || '') + '">'
            : '<span class="text-muted small">brak</span>';

        return '' +
            '<tr>' +
                '<td>' + (i + 1) + '</td>' +
                '<td><input type="text" class="form-control form-control-sm" value="' + esc(a.title) + '" onchange="bulkArticles[' + i + '].title=this.value"></td>' +
                '<td><select class="form-select form-select-sm" onchange="setBulkRowSite(' + i + ', this.value)">' + sitePicker + '</select></td>' +
                '<td><select class="form-select form-select-sm" onchange="bulkArticles[' + i + '].category_id=this.value"' + (a.site_id ? '' : ' disabled') + '>' + (loading ? '<option>Laduje...</option>' : catOpts) + '</select></td>' +
                '<td><select class="form-select form-select-sm" onchange="bulkArticles[' + i + '].author_id=this.value"' + (a.site_id ? '' : ' disabled') + '>' + (loading ? '<option>Laduje...</option>' : authOpts) + '</select></td>' +
                '<td><div class="d-flex align-items-center gap-1">' + imgPreview +
                    ' <button class="btn btn-outline-info btn-sm" onclick="generateBulkRowImage(' + i + ')" title="Generuj AI"><i class="ti ti-sparkles"></i></button>' +
                    ' <input type="file" id="bulkImg' + i + '" accept="image/*" style="display:none" onchange="onBulkRowImageUpload(' + i + ', this)">' +
                    ' <button class="btn btn-outline-secondary btn-sm" onclick="document.getElementById(\'bulkImg' + i + '\').click()" title="Wgraj"><i class="ti ti-upload"></i></button>' +
                '</div></td>' +
                '<td><input type="datetime-local" class="form-control form-control-sm" value="' + esc(a.publish_date || '') + '" onchange="bulkArticles[' + i + '].publish_date=this.value"></td>' +
                '<td><select class="form-select form-select-sm" onchange="bulkArticles[' + i + '].status=this.value">' +
                    '<option value="draft"' + (a.status === 'draft' ? ' selected' : '') + '>Szkic</option>' +
                    '<option value="publish"' + (a.status === 'publish' ? ' selected' : '') + '>Publikuj</option>' +
                '</select></td>' +
                '<td><button class="btn btn-sm btn-link text-danger" onclick="removeBulkRow(' + i + ')" title="Usun"><i class="ti ti-trash"></i></button></td>' +
            '</tr>';
    }).join('');

    updateBulkBulkControls();
}

function updateBulkBulkControls() {
    const catSel = document.getElementById('bulkBulkCategory');
    const authSel = document.getElementById('bulkBulkAuthor');
    if (!catSel || !authSel) return;
    if (bulkArticles.length === 0) {
        catSel.disabled = true; authSel.disabled = true;
        catSel.innerHTML = '<option value="">--</option>';
        authSel.innerHTML = '<option value="">--</option>';
        return;
    }
    const sites = [...new Set(bulkArticles.map(a => String(a.site_id)).filter(Boolean))];
    if (sites.length === 1 && bulkWpDataCache[parseInt(sites[0])] && bulkWpDataCache[parseInt(sites[0])].categories) {
        const cache = bulkWpDataCache[parseInt(sites[0])];
        catSel.disabled = false;
        catSel.innerHTML = '<option value="">--</option>' + cache.categories.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
        authSel.disabled = false;
        authSel.innerHTML = '<option value="">--</option>' + cache.authors.map(au => '<option value="' + au.id + '">' + esc(au.name) + '</option>').join('');
    } else {
        catSel.disabled = true; authSel.disabled = true;
        catSel.innerHTML = '<option value="">--</option>';
        authSel.innerHTML = '<option value="">--</option>';
    }
}

async function setBulkRowSite(i, siteId) {
    bulkArticles[i].site_id = siteId;
    bulkArticles[i].category_id = '';
    bulkArticles[i].author_id = '';
    renderBulkTable();
    if (siteId) {
        await loadBulkWpData(siteId);
        renderBulkTable();
    }
}

async function setBulkAllSites(siteId) {
    if (!siteId) return;
    if (!confirm('Ustawic te strone dla wszystkich wierszy? Skasuje wybrane kategorie i autorow.')) return;
    bulkArticles.forEach(a => {
        a.site_id = siteId;
        a.category_id = '';
        a.author_id = '';
    });
    renderBulkTable();
    await loadBulkWpData(siteId);
    renderBulkTable();
}

function setBulkAllCategory(catId) {
    if (!catId) return;
    bulkArticles.forEach(a => { if (a.site_id) a.category_id = catId; });
    renderBulkTable();
}

function setBulkAllAuthor(authId) {
    if (!authId) return;
    bulkArticles.forEach(a => { if (a.site_id) a.author_id = authId; });
    renderBulkTable();
}

function setBulkAllStatus(status) {
    bulkArticles.forEach(a => { a.status = status; });
    renderBulkTable();
}

function setBulkRandomDates() {
    const from = document.getElementById('bulkRandomDateFrom').value;
    const to = document.getElementById('bulkRandomDateTo').value;
    if (!from || !to) return showToast('Podaj zakres dat', 'error');
    const fromTs = new Date(from).getTime();
    const toTs = new Date(to).getTime();
    if (fromTs >= toTs) return showToast('Data "od" musi byc przed "do"', 'error');
    bulkArticles.forEach(a => {
        const ts = fromTs + Math.random() * (toTs - fromTs);
        a.publish_date = new Date(ts).toISOString().slice(0, 16);
    });
    renderBulkTable();
}

function removeBulkRow(i) {
    bulkArticles.splice(i, 1);
    renderBulkTable();
}

function clearBulkArticles() {
    if (!bulkArticles.length) return;
    if (!confirm('Wyczyscic cala liste?')) return;
    bulkArticles = [];
    bulkPublishedUrls = [];
    document.getElementById('bulkPublishReport').classList.add('d-none');
    renderBulkTable();
}

async function generateBulkRowImage(i) {
    const a = bulkArticles[i];
    if (!a.title) return showToast('Brak tytulu', 'error');
    showToast('Generuje obrazek...', 'info');
    try {
        const r = await api('POST', 'api/gemini-generate.php', {title: a.title});
        if (r.error) return showToast(r.error, 'error');
        a.image_data = r.image_data;
        a.image_filename = r.image_filename || 'image.jpg';
        renderBulkTable();
        showToast('Obrazek wygenerowany', 'success');
    } catch (e) {
        showToast('Blad: ' + e.message, 'error');
    }
}

function onBulkRowImageUpload(i, input) {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        bulkArticles[i].image_data = e.target.result.split(',')[1];
        bulkArticles[i].image_filename = file.name;
        renderBulkTable();
    };
    reader.readAsDataURL(file);
}

async function bulkGenerateImagesBulk() {
    const targets = bulkArticles.filter(a => !a.image_data && a.title);
    if (!targets.length) return showToast('Brak artykulow do wygenerowania', 'info');
    if (!confirm('Wygenerowac obrazki dla ' + targets.length + ' artykulow?')) return;
    const status = document.getElementById('bulkGeminiStatus');
    let done = 0;
    for (const a of targets) {
        status.innerHTML = '<i class="ti ti-loader spin"></i> Generuje ' + (done + 1) + '/' + targets.length + '...';
        try {
            const r = await api('POST', 'api/gemini-generate.php', {title: a.title});
            if (!r.error) {
                a.image_data = r.image_data;
                a.image_filename = r.image_filename || 'image.jpg';
            }
        } catch (e) { /* skip */ }
        done++;
        renderBulkTable();
    }
    status.textContent = 'Gotowe: ' + done + '/' + targets.length;
    setTimeout(() => { status.textContent = ''; }, 3000);
}

let _bulkManualImgData = '';
let _bulkManualImgName = '';

document.addEventListener('change', e => {
    if (e.target && e.target.id === 'bulkManualImage') {
        const f = e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = ev => {
            _bulkManualImgData = ev.target.result.split(',')[1];
            _bulkManualImgName = f.name;
            const prev = document.getElementById('bulkManualImagePreview');
            if (prev) prev.innerHTML = '<img src="' + ev.target.result + '" style="max-height:120px;border-radius:4px">';
        };
        r.readAsDataURL(f);
    }
});

async function generateBulkManualImage() {
    const title = document.getElementById('bulkManualTitle').value.trim();
    if (!title) return showToast('Wpisz tytul', 'error');
    showToast('Generuje...', 'info');
    try {
        const r = await api('POST', 'api/gemini-generate.php', {title: title});
        if (r.error) return showToast(r.error, 'error');
        _bulkManualImgData = r.image_data;
        _bulkManualImgName = r.image_filename || 'image.jpg';
        const prev = document.getElementById('bulkManualImagePreview');
        if (prev) prev.innerHTML = '<img src="data:image/jpeg;base64,' + r.image_data + '" style="max-height:120px;border-radius:4px">';
    } catch (e) { showToast(e.message, 'error'); }
}

function addBulkManualArticle() {
    const title = document.getElementById('bulkManualTitle').value.trim();
    const content = document.getElementById('bulkManualContent').value.trim();
    if (!title) return showToast('Wpisz tytul', 'error');
    bulkArticles.push({
        id: Date.now() + Math.random(),
        title, content,
        site_id: '', category_id: '', author_id: '',
        image_data: _bulkManualImgData, image_filename: _bulkManualImgName,
        publish_date: '', status: 'draft',
    });
    _bulkManualImgData = ''; _bulkManualImgName = '';
    document.getElementById('bulkManualTitle').value = '';
    document.getElementById('bulkManualContent').value = '';
    document.getElementById('bulkManualImage').value = '';
    document.getElementById('bulkManualImagePreview').innerHTML = '';
    const modal = document.getElementById('bulkManualModal');
    if (modal && window.bootstrap) bootstrap.Modal.getInstance(modal)?.hide();
    renderBulkTable();
}

async function publishBulkAll() {
    if (!bulkArticles.length) return showToast('Brak artykulow', 'error');
    const missing = bulkArticles.filter(a => !a.site_id);
    if (missing.length) return showToast(missing.length + ' wierszy bez przypisanej strony', 'error');
    const uniq = new Set(bulkArticles.map(a => a.site_id)).size;
    if (!confirm('Opublikowac ' + bulkArticles.length + ' artykulow na ' + uniq + ' stronach?')) return;

    const btn = document.getElementById('btnBulkPublishAll');
    const progressWrap = document.getElementById('bulkPublishProgress');
    const progressBar = document.getElementById('bulkPublishProgressBar');
    const report = document.getElementById('bulkPublishReport');
    const log = document.getElementById('bulkPublishReportLog');

    btn.disabled = true;
    progressWrap.classList.remove('d-none');
    report.classList.remove('d-none');
    log.innerHTML = '';
    bulkPublishedUrls = [];

    const total = bulkArticles.length;
    for (let i = 0; i < total; i++) {
        const a = bulkArticles[i];
        progressBar.style.width = ((i + 1) / total * 100) + '%';
        progressBar.textContent = (i + 1) + ' / ' + total;
        try {
            const postData = {
                site_id: parseInt(a.site_id),
                title: a.title,
                content: a.content,
                status: a.status || 'draft',
                category_id: a.category_id ? parseInt(a.category_id) : 0,
                author_id: a.author_id ? parseInt(a.author_id) : 0,
                publish_date: a.publish_date || '',
            };
            if (a.image_data) {
                postData.image_data = a.image_data;
                postData.image_filename = a.image_filename || 'image.jpg';
            }
            const r = await api('POST', 'api/publish.php', postData);
            if (r.success) {
                bulkPublishedUrls.push(r.post_url);
                const siteName = (bulkSitesList.find(s => String(s.id) === String(a.site_id)) || {}).name || '?';
                log.innerHTML += '<div class="text-success small"><i class="ti ti-check"></i> <strong>' + esc(r.title) + '</strong> <span class="text-muted">[' + esc(siteName) + ']</span> &rarr; <a href="' + esc(r.post_url) + '" target="_blank">' + esc(r.post_url) + '</a></div>';
            } else {
                log.innerHTML += '<div class="text-danger small"><i class="ti ti-x"></i> <strong>' + esc(a.title) + '</strong>: ' + esc(r.error || 'nieznany blad') + '</div>';
            }
        } catch (e) {
            log.innerHTML += '<div class="text-danger small"><i class="ti ti-x"></i> <strong>' + esc(a.title) + '</strong>: ' + esc(e.message) + '</div>';
        }
    }

    progressBar.style.width = '100%';
    progressBar.textContent = 'Gotowe: ' + total + '/' + total;
    btn.disabled = false;
    btn.innerHTML = '<i class="ti ti-send"></i> Publikuj wszystkie';
    showToast('Opublikowano: ' + bulkPublishedUrls.length + '/' + total, 'success');
}

function copyBulkPublishedUrls() {
    if (!bulkPublishedUrls.length) return;
    navigator.clipboard.writeText(bulkPublishedUrls.join('\n')).then(() => showToast('Linki skopiowane', 'success'));
}

function exportBulkJson() {
    if (!bulkArticles.length) return showToast('Brak artykulow', 'error');
    const stripped = bulkArticles.map(a => ({...a, image_data: a.image_data ? '__HAS_IMAGE__' : ''}));
    const blob = new Blob([JSON.stringify(stripped, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'publikuj-masowo-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importBulkJson(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const data = JSON.parse(e.target.result);
            if (!Array.isArray(data)) throw new Error('Plik nie jest tablica JSON');
            bulkArticles = data.map(a => ({
                id: a.id || (Date.now() + Math.random()),
                title: a.title || '',
                content: a.content || '',
                site_id: a.site_id || '',
                category_id: a.category_id || '',
                author_id: a.author_id || '',
                image_data: a.image_data === '__HAS_IMAGE__' ? '' : (a.image_data || ''),
                image_filename: a.image_filename || '',
                publish_date: a.publish_date || '',
                status: a.status || 'draft',
            }));
            const uniq = [...new Set(bulkArticles.map(a => a.site_id).filter(Boolean))];
            Promise.all(uniq.map(s => loadBulkWpData(s))).then(() => renderBulkTable());
            renderBulkTable();
            showToast('Wczytano ' + bulkArticles.length + ' pozycji', 'success');
        } catch (err) {
            showToast('Blad: ' + err.message, 'error');
        }
    };
    reader.readAsText(file);
}

// ══ NAP: katalogi firm, dane klientów i wpisy (?page=nap) ═══════════
let napSites = [];
let napSort = { field: 'name', asc: true };
let napAvailable = null;      // serwisy z bazy katalogów, których nie ma w panelu; null = baza niedostępna lub nie sprawdzona
let napDbError = '';
let napEditSiteId = null;
let napClients = [];
let napSelected = new Set();
let napCurrent = null;        // klient otwarty w formularzu (odpowiedź api/nap-clients.php?id=)
let napRejected = new Set();  // propozycje odrzucone w otwartym formularzu
let napBulkCtl = null;
let napImportFile = null;

// esc() nie zamienia cudzysłowów, a tu wartości (np. nazwy firm) trafiają do atrybutów
function napEsc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function napEl(id) { return document.getElementById(id); }

/** Odpowiedź z polem error zamienia na wyjątek (razem z resztą odpowiedzi w e.data). */
async function napApi(url, body = null, opts = {}) {
    const init = body instanceof FormData ? { method: 'POST', body }
        : body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    const res = await fetch(url, { ...init, ...opts });
    let data;
    try { data = await res.json(); } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw new Error('Serwer nie odpowiedział poprawnie (HTTP ' + res.status + ')');
    }
    if (data.error) { const err = new Error(data.error); err.data = data; throw err; }
    return data;
}

function napAlert(id, type, html) { napEl(id).innerHTML = html ? `<div class="alert alert-${type} mb-3">${html}</div>` : ''; }

function napInitPage() {
    const states = { '': 'Wszystkie stany', ...NAP_META.states, propozycje: 'Z propozycją zmian' };
    napEl('napStateChoice').innerHTML = Object.entries(states).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    napLoadSites().then(napSync);
    napLoadClients();
    napRefreshLinks();
    const hashes = { 'tab-nap-clients': '#klienci', 'tab-nap-links': '#linki' };
    document.querySelectorAll('#napTabs [data-bs-toggle="tab"]').forEach(b => b.addEventListener('shown.bs.tab', () => history.replaceState(null, '', hashes[b.id] || location.pathname + location.search)));
    const start = Object.keys(hashes).find(id => hashes[id] === location.hash);
    if (start) new bootstrap.Tab(napEl(start)).show();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) napSchedulePoll(); });
}

// ── Katalogi ─────────────────────────────────────────────────
async function napLoadSites() {
    try {
        const d = await napApi('api/nap-sites.php');
        napSites = d.sites;
        if (napEl('napEnvPath')) napEl('napEnvPath').value = d.env_path || '';
        napRenderSites();
    } catch (e) {
        napEl('napSitesBody').innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">${napEsc(e.message)}</td></tr>`;
    }
}

/** Liczby firm i nowe serwisy z bazy katalogów. Niedostępna baza nie przeszkadza w reszcie widoku. */
async function napSync() {
    const notice = napEl('napDbNotice');
    try {
        const d = await napApi('api/nap-sites.php', { action: 'sync' });
        napAvailable = d.available;
        napDbError = '';
        notice.style.display = d.missing.length ? '' : 'none';
        notice.textContent = d.missing.length ? 'Tych katalogów nie ma w bazie katalogów: ' + d.missing.join(', ') : '';
        await napLoadSites();
    } catch (e) {
        napAvailable = null;
        napDbError = e.message;
        notice.style.display = '';
        notice.textContent = e.message + ' Liczby firm mogą być nieaktualne, a dodawanie katalogów nie działa. Reszta zakładki działa normalnie.';
    }
    const badge = napEl('napNewCount');
    badge.style.display = napAvailable && napAvailable.length ? '' : 'none';
    badge.textContent = napAvailable ? napAvailable.length : '';
}

function napSortSites(field) {
    napSort = { field, asc: napSort.field === field ? !napSort.asc : field === 'name' };
    document.querySelectorAll('#napSitesTable th.sortable').forEach(th => {
        th.querySelector('i').className = 'ti ' + (th.dataset.sort !== field ? 'ti-arrows-sort' : napSort.asc ? 'ti-chevron-up' : 'ti-chevron-down');
    });
    napRenderSites();
}

function napRenderSites() {
    const q = napEl('napSiteSearch').value.toLowerCase().trim();
    const client = napEl('napClientFilter').value;
    const f = napSort.field;
    const rows = napSites
        .filter(s => !q || (s.name + ' ' + s.domain).toLowerCase().includes(q))
        .filter(s => !client || !(s.linked_client_ids || '').split(',').includes(client))
        .sort((a, b) => (f === 'name' ? a.name.localeCompare(b.name, 'pl') : (a[f] ?? -1) - (b[f] ?? -1)) * (napSort.asc ? 1 : -1));
    if (!rows.length) {
        napEl('napSitesBody').innerHTML = `<tr><td colspan="6" class="text-center text-secondary py-4">${napSites.length ? 'Żaden katalog nie pasuje do filtrów.' : 'Brak katalogów.'}</td></tr>`;
        return;
    }
    napEl('napSitesBody').innerHTML = rows.map((s, i) => {
        const ok = s.http_status >= 200 && s.http_status < 400;
        const led = s.last_status_check
            ? `<span class="status-led status-led-${ok ? 'ok' : 'error'}" title="HTTP ${s.http_status || 'brak odpowiedzi'}, sprawdzono ${napEsc(formatDateLocal(s.last_status_check))}"></span>`
            : '<span class="status-led status-led-unknown" title="Nie sprawdzono"></span>';
        return `<tr data-id="${s.id}" ${s.last_status_check && !ok ? 'class="table-danger"' : ''}>
            <td class="text-secondary">${i + 1}</td>
            <td><a href="https://${napEsc(s.domain)}/" target="_blank" rel="noopener" class="text-reset">${napEsc(s.name)}</a>${s.enabled ? '' : ' <span class="badge bg-secondary-lt">wyłączony</span>'}<div class="text-secondary small">${napEsc(s.domain)}</div></td>
            <td class="text-secondary">${s.company_count ?? '<span title="Baza katalogów nie podała liczby firm">-</span>'}</td>
            <td>${s.link_count}</td>
            <td class="text-center" id="nap-http-${s.id}">${led}</td>
            <td class="text-end">
                <div class="dropdown">
                    <button class="btn btn-sm btn-ghost-secondary" data-bs-toggle="dropdown" aria-expanded="false" data-bs-strategy="fixed" data-bs-boundary="viewport" title="Akcje"><i class="ti ti-dots-vertical"></i></button>
                    <div class="dropdown-menu dropdown-menu-end">
                        <a class="dropdown-item" href="https://${napEsc(s.domain)}/" target="_blank" rel="noopener"><i class="ti ti-external-link me-2"></i>Otwórz stronę</a>
                        <button class="dropdown-item" type="button" onclick="napCheckSite(${s.id})"><i class="ti ti-refresh me-2"></i>Odśwież status</button>
                        <button class="dropdown-item" type="button" onclick="napEditSite(${s.id})"><i class="ti ti-pencil me-2"></i>Edytuj</button>
                        <div class="dropdown-divider"></div>
                        <button class="dropdown-item text-danger" type="button" onclick="napDeleteSite(${s.id})"><i class="ti ti-trash me-2"></i>Usuń z panelu</button>
                    </div>
                </div>
            </td>
        </tr>`;
    }).join('');
}

async function napCheckSite(id) {
    const cell = napEl('nap-http-' + id);
    if (cell) cell.innerHTML = '<i class="ti ti-refresh spin d-inline-block"></i>';
    try {
        const r = await napApi('api/nap-sites.php', { action: 'status', id });
        Object.assign(napSites.find(s => s.id === id) || {}, r);
    } catch (e) { showToast(napEsc(e.message), 'error'); }
    napRenderSites();
}

async function napRefreshSites() {
    const btn = napEl('napRefreshBtn');
    btn.disabled = true;
    await napSync();
    await Promise.all(napSites.map(s => napCheckSite(s.id)));
    btn.disabled = false;
}

function napSiteModal(title, adding) {
    napEl('napSiteTitle').textContent = title;
    napEl('napSitePickRow').style.display = adding ? '' : 'none';
    napEl('napSiteNameRow').style.display = napEl('napSiteEnabledRow').style.display = adding ? 'none' : '';
    if (napEl('napEnvRow')) napEl('napEnvRow').style.display = adding ? '' : 'none';
    napAlert('napSiteMsg', '', '');
    napShowSiteForm(true);
    bootstrap.Modal.getOrCreateInstance(napEl('napSiteModal')).show();
}

function napShowSiteForm(show) {
    napEl('napSiteForm').style.display = show ? '' : 'none';
    napEl('napSiteSave').style.display = show ? '' : 'none';
}

async function napOpenAddSite() {
    napEditSiteId = null;
    napEl('napSiteStyle').value = '';
    napSiteModal('Dodaj katalog', true);
    await napFillAvailable();
}

async function napFillAvailable() {
    napShowSiteForm(false);
    napEl('napSiteMsg').innerHTML = '<div class="text-secondary"><span class="spinner-border spinner-border-sm me-2"></span>Sprawdzam bazę katalogów...</div>';
    await napSync();
    if (napAvailable === null) return napAlert('napSiteMsg', 'warning', napEsc(napDbError));
    if (!napAvailable.length) return napAlert('napSiteMsg', 'info', 'Wszystkie serwisy z bazy katalogów są już w panelu. Nowy serwis pojawi się tutaj po pierwszym zbudowaniu w generatorze katalogów.');
    napAlert('napSiteMsg', '', '');
    napEl('napSitePick').innerHTML = napAvailable.map(s => `<option value="${napEsc(s.domain)}">${napEsc(s.name)} (${napEsc(s.domain)}${s.company_count !== null ? ', firm: ' + s.company_count : ''}${s.status && s.status !== 'live' ? ', status: ' + napEsc(s.status) : ''})</option>`).join('');
    napShowSiteForm(true);
}

function napEditSite(id) {
    const s = napSites.find(x => x.id === id);
    if (!s) return;
    napEditSiteId = id;
    napEl('napSiteName').value = s.name;
    napEl('napSiteStyle').value = s.style_profile;
    napEl('napSiteEnabled').checked = !!s.enabled;
    napSiteModal('Edytuj katalog ' + s.domain, false);
}

async function napSaveSite() {
    const style_profile = napEl('napSiteStyle').value;
    const body = napEditSiteId
        ? { action: 'update', id: napEditSiteId, name: napEl('napSiteName').value, enabled: napEl('napSiteEnabled').checked, style_profile }
        : { action: 'add', domain: napEl('napSitePick').value, style_profile };
    const btn = napEl('napSiteSave');
    btn.disabled = true;
    try {
        const r = await napApi('api/nap-sites.php', body);
        bootstrap.Modal.getInstance(napEl('napSiteModal')).hide();
        showToast(napEditSiteId ? 'Katalog zapisany' : 'Katalog dodany', 'success');
        if (napEditSiteId) await napLoadSites();
        else { await napSync(); napCheckSite(r.id); }
    } catch (e) { napAlert('napSiteMsg', 'danger', napEsc(e.message)); }
    btn.disabled = false;
}

async function napDeleteSite(id) {
    const s = napSites.find(x => x.id === id);
    if (!s || !confirm(`Usunąć katalog ${s.domain} z panelu? Sam serwis zostaje bez zmian i można go dodać ponownie.`)) return;
    try {
        await napApi('api/nap-sites.php', { action: 'delete', id });
        await napSync();
        if (napAvailable === null) await napLoadSites();
    } catch (e) { showToast(napEsc(e.message), 'error'); }
}

async function napSaveEnvPath() {
    try {
        const r = await napApi('api/nap-sites.php', { action: 'env-path', path: napEl('napEnvPath').value });
        napEl('napEnvPath').value = r.env_path;
        await napFillAvailable();
    } catch (e) { napAlert('napSiteMsg', 'danger', napEsc(e.message)); }
}

// ── Dane klientów: lista ─────────────────────────────────────
function napStateBadge(state) {
    const color = { brak: 'secondary', niepelne: 'orange', do_zatwierdzenia: 'blue', gotowe: 'green' }[state];
    return `<span class="badge bg-${color}-lt">${napEsc(NAP_META.states[state])}</span>`;
}

async function napLoadClients() {
    try {
        napClients = (await napApi('api/nap-clients.php')).clients;
        const sel = napEl('napClientFilter');
        const cur = sel.value;
        sel.innerHTML = '<option value="">Bez linku do...</option>' + napClients.map(c => `<option value="${c.id}">${napEsc(c.client_name)}</option>`).join('');
        sel.value = cur;
        napRenderClients();
    } catch (e) {
        napEl('napClientsBody').innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">${napEsc(e.message)}</td></tr>`;
    }
}

function napVisibleClients() {
    const q = napEl('napClientSearch').value.toLowerCase().trim();
    const st = napEl('napStateChoice').value;
    return napClients.filter(c => (!st || (st === 'propozycje' ? c.proposal_count > 0 : c.state === st))
        && (!q || [c.client_name, c.domain, c.name, c.nip, c.city].join(' ').toLowerCase().includes(q)));
}

function napRenderClients() {
    const counts = {};
    napClients.forEach(c => { counts[c.state] = (counts[c.state] || 0) + 1; });
    counts.propozycje = napClients.filter(c => c.proposal_count).length;
    counts[''] = napClients.length;
    [...napEl('napStateChoice').options].forEach(o => { o.textContent = o.textContent.replace(/ \(\d+\)$/, '') + ` (${counts[o.value] || 0})`; });

    const rows = napVisibleClients();
    napEl('napClientsBody').innerHTML = rows.length ? rows.map(c => `
        <tr data-id="${c.id}">
            <td><input type="checkbox" class="form-check-input m-0" ${napSelected.has(c.id) ? 'checked' : ''} onchange="napToggle(${c.id}, this.checked)" aria-label="Zaznacz ${napEsc(c.client_name)}"></td>
            <td><a href="#" class="text-reset" onclick="napOpenClient(${c.id}); return false;">${napEsc(c.client_name)}</a>${c.domain !== c.client_name ? `<div class="text-secondary small">${napEsc(c.domain)}</div>` : ''}</td>
            <td class="text-truncate" style="max-width:260px" title="${napEsc(c.name)}">${napEsc(c.name) || '<span class="text-secondary">-</span>'}</td>
            <td>${napEsc(c.nip) || '<span class="text-secondary">-</span>'}</td>
            <td>${napEsc(c.city) || '<span class="text-secondary">-</span>'}</td>
            <td><span ${c.state === 'niepelne' ? `title="Brakuje: ${napEsc(c.missing.join(', '))}"` : ''}>${napStateBadge(c.state)}</span>${c.proposal_count ? ` <span class="badge bg-purple-lt" title="Różnice do przejrzenia w formularzu">propozycje: ${c.proposal_count}</span>` : ''}</td>
            <td class="text-secondary small">${c.approved_at ? napEsc(c.approved_by_name) + ', ' + napEsc(formatDateLocal(c.approved_at)) : '-'}</td>
            <td class="text-end"><button class="btn btn-sm btn-outline-primary" onclick="napOpenClient(${c.id})"><i class="ti ti-pencil me-1"></i>Dane</button>${c.state === 'gotowe' ? ` <button class="btn btn-sm btn-primary" onclick="napOpenWizard(${c.id})"><i class="ti ti-plus me-1"></i>Wpis</button>` : ''}</td>
        </tr>`).join('') : `<tr><td colspan="8" class="text-center text-secondary py-4">${napClients.length ? 'Żaden klient nie pasuje do filtrów.' : 'Brak klientów. Dodaj ich w zakładce Linki.'}</td></tr>`;
    napUpdateSelection();
}

function napToggle(id, on) { on ? napSelected.add(id) : napSelected.delete(id); napUpdateSelection(); }

function napToggleAll(on) {
    napVisibleClients().forEach(c => on ? napSelected.add(c.id) : napSelected.delete(c.id));
    napRenderClients();
}

function napUpdateSelection() {
    const visible = napVisibleClients();
    napEl('napCheckAll').checked = visible.length > 0 && visible.every(c => napSelected.has(c.id));
    napEl('napSelCount').textContent = napSelected.size;
    napEl('napBulkBtn').disabled = !napSelected.size || !!napBulkCtl;
}

// ── Pobieranie dla wielu klientów: po jednym, z przeglądarki ──
async function napBulkFetch() {
    const queue = napClients.filter(c => napSelected.has(c.id));
    if (!queue.length || napBulkCtl) return;
    if (!confirm(`Pobrać dane ze stron klientów: ${queue.length}? Puste pola zostaną uzupełnione, różnice trafią do propozycji. Nie zamykaj tej karty przeglądarki do końca pobierania.`)) return;
    napBulkCtl = new AbortController();
    const signal = napBulkCtl.signal;
    const log = napEl('napBulkLog');
    log.innerHTML = '';
    napEl('napBulkCard').style.display = napEl('napBulkStop').style.display = '';
    napEl('napBulkClose').style.display = 'none';
    napUpdateSelection();
    let done = 0, failed = 0, fatal = '';
    for (const c of queue) {
        if (signal.aborted) break;
        napEl('napBulkTitle').textContent = `Pobieram ${done + 1} z ${queue.length}: ${c.domain}`;
        const line = document.createElement('div');
        try {
            const d = await napApi('api/nap-clients.php', { action: 'fetch', id: c.id }, { signal });
            let text = napResultText(d.result);
            // Numer KRS ze strony: od razu uzupełnij brakujące dane rejestrowe
            if (!signal.aborted && d.data.krs) {
                try { text += ' KRS: ' + napResultText((await napApi('api/nap-clients.php', { action: 'krs', id: c.id }, { signal })).result); }
                catch (e) { if (e.name === 'AbortError') throw e; text += ' KRS: ' + e.message; }
            }
            line.textContent = `${c.domain}: ${text}`;
            napSelected.delete(c.id);
        } catch (e) {
            if (e.name === 'AbortError') break;
            failed++;
            line.className = 'text-danger';
            line.textContent = `${c.domain}: ${e.message}`;
            if (/klucza Anthropic|Nie zalogowano/.test(e.message)) fatal = e.message;
        }
        log.appendChild(line);
        log.scrollTop = log.scrollHeight;
        done++;
        napEl('napBulkBar').style.width = Math.round(done / queue.length * 100) + '%';
        if (fatal) break;
    }
    napEl('napBulkTitle').textContent = `${signal.aborted || fatal ? 'Przerwano' : 'Zakończono'}. Sprawdzono: ${done} z ${queue.length}, błędów: ${failed}.` + (signal.aborted ? ' Rozpoczęty klient mógł się jeszcze zapisać.' : '');
    napEl('napBulkStop').style.display = 'none';
    napEl('napBulkClose').style.display = '';
    napBulkCtl = null;
    napLoadClients();
}

function napBulkAbort() { if (napBulkCtl) napBulkCtl.abort(); }

function napResultText(r) {
    const parts = [`uzupełniono pól: ${r.filled.length}`];
    if (r.proposed.length) parts.push(`różnic do przejrzenia: ${r.proposed.length}`);
    if (r.rejected && r.rejected.length) parts.push(`odrzucono bez pokrycia na stronie: ${r.rejected.length}`);
    return parts.join(', ') + '.' + (r.warnings && r.warnings.length ? ' ' + r.warnings.join(' ') : '');
}

// ── Formularz klienta ────────────────────────────────────────
async function napOpenClient(id) {
    try {
        napRejected = new Set();
        napFillClient(await napApi('api/nap-clients.php?id=' + id));
        napAlert('napClientMsg', '', '');
        bootstrap.Modal.getOrCreateInstance(napEl('napClientModal')).show();
    } catch (e) { showToast(napEsc(e.message), 'error'); }
}

function napSourceHtml(src) {
    if (!src) return '';
    const label = { www: 'ze strony', krs: 'z KRS', csv: 'z CSV', reczne: 'ręcznie', kod: 'z kodu pocztowego, sprawdź' }[src.type] || src.type;
    const url = /^https?:\/\//i.test(src.url || '') ? src.url : '';
    return url ? `Źródło: <a href="${napEsc(url)}" target="_blank" rel="noopener noreferrer">${napEsc(src.type === 'krs' ? 'KRS' : url.replace(/^https?:\/\//, ''))}</a>` : 'Źródło: ' + napEsc(label + (src.by ? ' (' + src.by + ')' : ''));
}

function napFillClient(d) {
    napCurrent = d;
    napEl('napClientTitle').textContent = d.client.name;
    napEl('napClientState').innerHTML = napStateBadge(d.state);
    napEl('napClientInfo').textContent = d.state === 'gotowe' ? `Zatwierdził(a) ${d.approved_by_name}, ${formatDateLocal(d.approved_at)}`
        : d.state === 'brak' ? '' : d.missing.length ? 'Do uzupełnienia: ' + d.missing.join(', ') : 'Dane kompletne, czekają na zatwierdzenie.';
    const width = { name: 8, short_name: 4, legal_form: 3, nip: 3, regon: 3, krs: 3, street: 5, postal_code: 3, city: 4, voivodeship: 4, gmina: 4, powiat: 4, phone: 3, email: 5, pkd: 4, category: 4, target_url: 8, facts: 12 };
    napEl('napClientFields').innerHTML = Object.entries(NAP_META.fields).map(([f, label]) => {
        const v = d.data[f] || '';
        const id = `id="nap-f-${f}" data-field="${f}"`;
        let input;
        if (f === 'voivodeship' || f === 'category') {
            const opts = f === 'category' ? Object.entries(NAP_META.categories) : NAP_META.voivodeships.map(x => [x, x]);
            input = `<select class="form-select" ${id} data-ss-init="1"><option value="">${f === 'category' ? 'Według PKD' : 'Wybierz'}</option>${opts.map(([k, t]) => `<option value="${napEsc(k)}" ${k === v ? 'selected' : ''}>${napEsc(t)}</option>`).join('')}</select>`;
        } else if (f === 'facts') {
            input = `<textarea class="form-control" ${id} rows="6" placeholder="Jeden fakt w wierszu. Z nich powstaną opisy w katalogach.">${napEsc(v)}</textarea>`;
        } else {
            input = `<input type="text" class="form-control" ${id} value="${napEsc(v)}" ${f === 'target_url' ? `placeholder="https://${napEsc(d.client.domain)}/"` : ''} autocomplete="off">`;
        }
        return `<div class="col-md-${width[f]}"><label class="form-label ${NAP_META.required.includes(f) ? 'required' : ''}" for="nap-f-${f}">${napEsc(label)}</label>${input}
            <div class="invalid-feedback"></div><div class="form-hint text-truncate" id="nap-src-${f}">${v ? napSourceHtml(d.sources[f]) : ''}</div></div>`;
    }).join('');
    napRenderProposal();
}

function napFieldLabel(f, v) { return f === 'category' ? (NAP_META.categories[v] || v) : v; }

function napRenderProposal() {
    const p = napCurrent.proposal || {};
    const fields = Object.entries(p.fields || {}).filter(([f]) => !napRejected.has(f));
    let html = '';
    if (fields.length) {
        html += `<div class="card mb-3"><div class="card-header py-2"><strong>Propozycje zmian</strong><div class="ms-auto btn-list">
            <button class="btn btn-sm btn-outline-primary" type="button" onclick="napTakeAll()">Przyjmij wszystkie</button></div></div>
            <div class="table-responsive"><table class="table table-sm table-vcenter card-table mb-0"><thead><tr><th>Pole</th><th>Obecnie</th><th>Propozycja</th><th></th></tr></thead><tbody>` +
            fields.map(([f, x]) => `<tr data-prop="${f}"><td>${napEsc(NAP_META.fields[f])}</td><td class="text-secondary" style="white-space:pre-line">${napEsc(napFieldLabel(f, napCurrent.data[f])) || '-'}</td>
                <td style="white-space:pre-line">${napEsc(napFieldLabel(f, x.value))}<div class="small text-secondary">${napSourceHtml(x.source)}</div></td>
                <td class="text-end text-nowrap"><button class="btn btn-sm btn-outline-primary" type="button" onclick="napTake('${f}')">Przyjmij</button> <button class="btn btn-sm btn-ghost-secondary" type="button" onclick="napReject('${f}')">Odrzuć</button></td></tr>`).join('') +
            `</tbody></table></div><div class="card-footer py-2 small text-secondary">Przyjęte i odrzucone propozycje zapisują się razem z formularzem.</div></div>`;
    }
    const notes = [...(p.warnings || []), ...(p.rejected || []).map(r => `Odrzucono: ${NAP_META.fields[r.field] || r.field} „${r.value}”. ${r.reason}`)];
    if (notes.length) html += `<div class="alert alert-warning mb-3"><div><strong>Uwagi z pobierania</strong><ul class="mb-0">${notes.map(n => `<li>${napEsc(n)}</li>`).join('')}</ul></div></div>`;
    napEl('napProposal').innerHTML = html;
}

function napTake(f) {
    const x = napCurrent.proposal.fields[f];
    const el = napEl('nap-f-' + f);
    el.value = x.value;
    el.classList.remove('is-invalid');
    napEl('nap-src-' + f).innerHTML = napSourceHtml(x.source);
    const row = document.querySelector(`#napProposal tr[data-prop="${f}"] td:last-child`);
    if (row) row.innerHTML = '<span class="text-success small"><i class="ti ti-check"></i> w formularzu</span>';
}

function napTakeAll() { Object.keys(napCurrent.proposal.fields).filter(f => !napRejected.has(f)).forEach(napTake); }

function napReject(f) {
    napRejected.add(f);
    document.querySelector(`#napProposal tr[data-prop="${f}"]`)?.remove();
}

function napFormData() {
    const data = {};
    document.querySelectorAll('#napClientFields [data-field]').forEach(el => { data[el.dataset.field] = el.value; });
    return data;
}

function napFormDirty() {
    const data = napFormData();
    return napRejected.size > 0 || Object.keys(data).some(f => data[f] !== (napCurrent.data[f] || ''));
}

function napBusy(btn, on) {
    ['napFetchBtn', 'napKrsBtn', 'napSaveBtn', 'napApproveBtn'].forEach(id => { napEl(id).disabled = on; });
    const icon = btn.querySelector('i');
    if (icon) icon.classList.toggle('spin', on);
}

async function napSaveClient(approve) {
    document.querySelectorAll('#napClientFields .is-invalid').forEach(el => el.classList.remove('is-invalid'));
    const btn = napEl(approve ? 'napApproveBtn' : 'napSaveBtn');
    napBusy(btn, true);
    try {
        await napApi('api/nap-clients.php', { action: 'save', id: napCurrent.client.id, version: napCurrent.version, data: napFormData(), approve, rejected: [...napRejected] });
        bootstrap.Modal.getInstance(napEl('napClientModal')).hide();
        showToast(approve ? 'Dane zatwierdzone' : 'Dane zapisane', 'success');
        napLoadClients();
        napRefreshLinks();   // zmiana danych oznacza wpisy jako nieaktualne
    } catch (e) {
        napAlert('napClientMsg', 'danger', napEsc(e.message));
        Object.entries((e.data && e.data.errors) || {}).forEach(([f, msg]) => {
            const el = napEl('nap-f-' + f);
            if (!el) return;
            el.classList.add('is-invalid');
            el.parentNode.querySelector('.invalid-feedback').textContent = msg;
        });
        napEl('napClientMsg').scrollIntoView({ block: 'nearest' });
    }
    napBusy(btn, false);
}

/** Pobranie z zewnątrz zapisuje wynik na serwerze, więc niezapisane zmiany w formularzu by przepadły. */
async function napExternal(btnId, body, wait) {
    if (napFormDirty() && !confirm('Niezapisane zmiany w formularzu przepadną. Kontynuować?')) return;
    const id = napCurrent.client.id;
    const btn = napEl(btnId);
    napBusy(btn, true);
    napAlert('napClientMsg', 'info', wait);
    try {
        const d = await napApi('api/nap-clients.php', { ...body, id });
        if (napCurrent.client.id === id) {
            napRejected = new Set();
            napFillClient(d);
            napAlert('napClientMsg', 'success', napEsc('Gotowe, ' + napResultText({ ...d.result, warnings: [] })) + ' Sprawdź dane i zatwierdź.');
        }
        napLoadClients();
    } catch (e) { if (napCurrent.client.id === id) napAlert('napClientMsg', 'danger', napEsc(e.message)); }
    napBusy(btn, false);
}

function napFetchOne() { return napExternal('napFetchBtn', { action: 'fetch' }, 'Czytam stronę klienta. To może potrwać do minuty...'); }

function napKrsOne() {
    const krs = napEl('nap-f-krs').value.trim();
    // Sam wpisany numer KRS nie jest zmianą do stracenia: idzie w żądaniu i wraca z danymi
    if (krs) napCurrent.data.krs = krs;
    return napExternal('napKrsBtn', { action: 'krs', krs }, 'Pobieram dane z KRS...');
}

// ── Import CSV ───────────────────────────────────────────────
async function napImportSend(apply) {
    const fd = new FormData();
    fd.append('action', 'import');
    fd.append('file', napImportFile);
    if (apply) fd.append('apply', '1');
    if (apply && napEl('napImportOverwrite').checked) fd.append('overwrite', '1');
    return napApi('api/nap-clients.php', fd);
}

async function napImportPick(input) {
    napImportFile = input.files[0];
    input.value = '';
    if (!napImportFile) return;
    try {
        const r = await napImportSend(false);
        napEl('napImportOverwrite').checked = false;
        napEl('napImportOverwriteRow').style.display = r.changed ? '' : 'none';
        napEl('napImportApply').disabled = !(r.filled + r.changed);
        napEl('napImportSummary').innerHTML = `<p>Klientów w pliku: <strong>${r.rows}</strong><br>Pustych pól do uzupełnienia: <strong>${r.filled}</strong><br>Pól różniących się od obecnych: <strong>${r.changed}</strong><br>Klientów bez zmian: <strong>${r.unchanged}</strong></p>
            <p class="text-secondary mb-0">Zaimportowane dane trzeba potem zatwierdzić w formularzu klienta.</p>` +
            (r.errors.length ? `<div class="alert alert-warning mt-3 mb-0"><div><strong>Problemy: ${r.errors.length}</strong><ul class="mb-0">${r.errors.map(e => `<li>${napEsc(e)}</li>`).join('')}</ul></div></div>` : '');
        bootstrap.Modal.getOrCreateInstance(napEl('napImportModal')).show();
    } catch (e) { showToast(napEsc(e.message), 'error'); }
}

async function napImportRun() {
    const btn = napEl('napImportApply');
    btn.disabled = true;
    try {
        const r = await napImportSend(true);
        bootstrap.Modal.getInstance(napEl('napImportModal')).hide();
        showToast(`Zaimportowano dane klientów: ${r.rows - r.unchanged}`, 'success');
        napLoadClients();
    } catch (e) { showToast(napEsc(e.message), 'error'); }
    btn.disabled = false;
}

// ── Gdzie jest link: tabela klient × katalog ─────────────────
let napLinks = { clients: [], sites: [], entries: [], cards: [] };
let napCardMap = {};           // `${client}:${site}` => adres karty bez linku ('' = nieznany)
let napLinkMap = {};           // `${client}:${site}` => wpis
let napPollTimer = null;
let napEntryCur = null;        // wpis otwarty w oknie
let napEntryClient = null;

function napSetLinks(d) {
    napLinks = d;
    napLinkMap = {};
    d.entries.forEach(e => { napLinkMap[e.client_id + ':' + e.site_id] = e; });
    napCardMap = {};
    d.cards.forEach(c => { napCardMap[c.client_id + ':' + c.site_id] = c.url; });
    const notice = napEl('napLinksNotice');
    notice.style.display = d.catalog_error ? '' : 'none';
    notice.textContent = d.catalog_error ? d.catalog_error + ' Poniżej ostatni znany stan.' + (d.cards_checked ? '' : ' Karty bez linku nie są teraz oznaczone.') : '';
    [['napLinkSiteFilter', 'Wszystkie katalogi'], ['napLinkMissingFilter', 'Bez linku w...']].forEach(([id, first]) => {
        const sel = napEl(id);
        const html = `<option value="">${first}</option>` + d.sites.map(s => `<option value="${s.id}" ${String(s.id) === sel.value ? 'selected' : ''}>${napEsc(s.name)}</option>`).join('');
        if (sel.dataset.html !== html) { sel.dataset.html = html; sel.innerHTML = html; }
    });
    napRenderLinks();
    napSchedulePoll();
}

/** Stan z bazy panelu i świeże wyniki z kolejki katalogów. */
async function napRefreshLinks(manual = false) {
    const btn = napEl('napLinksRefresh');
    if (manual) btn.disabled = true;
    try {
        napSetLinks(await napApi('api/nap-entries.php', { action: 'refresh' }));
        if (napEntryCur && napEl('napEntryModal').classList.contains('show')) napEntrySync();
    } catch (e) {
        if (manual || !napLinks.clients.length) {
            napEl('napLinksNotice').style.display = '';
            napEl('napLinksNotice').textContent = e.message;
        }
        napSchedulePoll();
    }
    if (manual) { btn.disabled = false; napLoadSites(); }
}

/** Dopóki coś jest w toku: co 10 s. Nieudana publikacja katalogu może się naprawić sama: co minutę. Ukryta karta nie pyta. */
function napSchedulePoll() {
    clearTimeout(napPollTimer);
    if (document.hidden) return;
    const busy = napLinks.entries.some(e => e.cell === 'w_trakcie');
    const failed = napLinks.entries.some(e => e.job_state === 'build_failed');
    if (busy || failed) napPollTimer = setTimeout(async () => { await napRefreshLinks(); if (busy && !napLinks.entries.some(e => e.cell === 'w_trakcie')) napLoadSites(); }, busy ? 10000 : 60000);
}

function napHasLink(client, site) { const e = napLinkMap[client + ':' + site]; return !!e && e.status === 'published'; }

function napVisibleLinks() {
    const q = napEl('napLinkSearch').value.toLowerCase().trim();
    const site = +napEl('napLinkSiteFilter').value;
    const missing = +napEl('napLinkMissingFilter').value;
    const st = napEl('napLinkStateChoice').value;
    const sites = napLinks.sites.filter(s => !site || s.id === site);
    const clients = napLinks.clients.filter(c => {
        if (q && !(c.name + ' ' + c.domain).toLowerCase().includes(q)) return false;
        if (missing && napHasLink(c.id, missing)) return false;
        if (!st) return true;
        if (st === 'karta') return sites.some(s => (c.id + ':' + s.id) in napCardMap);
        const own = sites.map(s => napLinkMap[c.id + ':' + s.id]).filter(Boolean);
        if (st === 'zaden') return !own.some(e => e.status === 'published');
        if (st === 'nieaktualne') return own.some(e => e.outdated.length);
        if (st === 'jest') return own.some(e => e.status === 'published');
        return own.some(e => e.cell === st);
    });
    return { sites, clients };
}

function napCellHtml(c, s) {
    const e = napLinkMap[c.id + ':' + s.id];
    const more = `<button class="btn btn-sm btn-ghost-secondary btn-icon" type="button" onclick="napOpenEntry(${c.id}, ${s.id})" title="Szczegóły wpisu" aria-label="Szczegóły wpisu: ${napEsc(c.name)}, ${napEsc(s.name)}"><i class="ti ti-dots-vertical"></i></button>`;
    const url = e && /^https?:\/\//i.test(e.url || '') ? e.url : '';
    const link = (cls, text, title) => url
        ? `<a href="${napEsc(url)}" target="_blank" rel="noopener" class="badge bg-${cls}-lt text-decoration-none" title="${napEsc(title)}">${text} <i class="ti ti-external-link"></i></a>`
        : `<span class="badge bg-${cls}-lt" title="${napEsc(title)}">${text}</span>`;
    if (e && e.cell === 'w_trakcie') return `<div class="nap-cell"><span class="badge bg-blue-lt" title="${napEsc(e.label)}"><i class="ti ti-loader-2 spin d-inline-block"></i> ${e.job_action === 'remove' ? 'usuwanie' : 'w trakcie'}</span>${more}</div>`;
    if (e && e.cell === 'blad') return `<div class="nap-cell"><button type="button" class="badge bg-red-lt border-0" onclick="napOpenEntry(${c.id}, ${s.id})" title="${napEsc(e.label + '. ' + (e.error || ''))}">błąd</button>${e.status === 'published' ? link('green', 'jest', 'Wpis jest w katalogu') : ''}${more}</div>`;
    if (e && e.status === 'published') return `<div class="nap-cell">${e.outdated.length ? link('orange', 'nieaktualne', 'Zmieniły się: ' + e.outdated.join(', ')) : link('green', 'jest', 'Otwórz wpis')}${more}</div>`;
    const card = napCardMap[c.id + ':' + s.id];
    if (card !== undefined) {
        const title = 'Firma ma kartę w tym katalogu, zwykle z importu KRS, ale bez linku';
        return `<div class="nap-card-free">${/^https:\/\//.test(card) ? `<a href="${napEsc(card)}" target="_blank" rel="noopener" class="badge bg-yellow-lt text-decoration-none" title="${title}">karta bez linku <i class="ti ti-external-link"></i></a>` : `<span class="badge bg-yellow-lt" title="${title}">karta bez linku</span>`}
            ${s.enabled ? `<button class="btn btn-sm btn-ghost-primary" type="button" onclick="napOpenWizard(${c.id}, ${s.id})" aria-label="Przejmij i dodaj link: ${napEsc(c.name)}, ${napEsc(s.name)}">Przejmij i dodaj link</button>` : ''}</div>`;
    }
    if (c.deleted || !s.enabled) return '<span class="text-secondary">-</span>';
    return `<button class="btn btn-sm btn-ghost-primary" type="button" onclick="napOpenWizard(${c.id}, ${s.id})" aria-label="Dodaj wpis: ${napEsc(c.name)}, ${napEsc(s.name)}"><i class="ti ti-plus me-1"></i>Dodaj${e && e.cell === 'szkic' ? ' <span class="text-secondary ms-1">(szkic)</span>' : ''}</button>`;
}

function napRenderLinks() {
    const { sites, clients } = napVisibleLinks();
    napEl('napLinksHead').innerHTML = '<th class="text-secondary small text-uppercase">Klient</th>' + sites.map(s => `<th class="text-secondary small" title="${napEsc(s.domain)}"><div class="nap-head">${napEsc(s.name)}</div>${s.enabled ? '' : '<div class="fw-normal">wyłączony</div>'}</th>`).join('');
    const live = napLinks.entries.filter(e => e.status === 'published').length;
    const busy = napLinks.entries.filter(e => e.cell === 'w_trakcie').length;
    const bad = napLinks.entries.filter(e => e.cell === 'blad').length;
    napEl('napLinksSummary').textContent = `Klientów: ${clients.length} z ${napLinks.clients.length}. Opublikowanych wpisów: ${live}` + (busy ? `, w trakcie: ${busy}` : '') + (bad ? `, z błędem: ${bad}` : '') + (napLinks.cards.length ? `, kart bez linku: ${napLinks.cards.length}` : '') + '.';
    napEl('napLinksBody').innerHTML = clients.length ? clients.map(c => {
        const own = napLinks.entries.filter(e => e.client_id === c.id);
        const outdated = own.filter(e => e.outdated.length).length;
        const note = c.deleted ? '<div class="small text-secondary">usunięty z panelu</div>'
            : c.state !== 'gotowe' ? `<div>${napStateBadge(c.state)}</div>` : '';
        return `<tr data-id="${c.id}"><td><div class="text-truncate" title="${napEsc(c.name)}">${c.deleted ? napEsc(c.name) : `<a href="#" class="text-reset" onclick="napOpenClient(${c.id}); return false;">${napEsc(c.name)}</a>`}</div>${note}${outdated
            ? `<button class="btn btn-sm btn-outline-warning mt-1" type="button" onclick="napUpdateAll(${c.id}, this)" title="Wyślij nowe dane do wszystkich nieaktualnych wpisów">Aktualizuj (${outdated})</button>` : ''}</td>${sites.map(s => `<td>${napCellHtml(c, s)}</td>`).join('')}</tr>`;
    }).join('') : `<tr><td colspan="${sites.length + 1}" class="text-center text-secondary py-4">${napLinks.clients.length ? 'Żaden klient nie pasuje do filtrów.' : 'Brak klientów. Dodaj ich w zakładce Linki.'}</td></tr>`;
}

function napExportLinks() {
    const { sites, clients } = napVisibleLinks();
    if (!clients.length) return showToast('Nie ma czego eksportować: żaden klient nie pasuje do filtrów', 'warning');
    const p = new URLSearchParams({ action: 'export' });
    if (clients.length < napLinks.clients.length) p.set('clients', clients.map(c => c.id).join(','));
    if (sites.length < napLinks.sites.length) p.set('sites', sites.map(s => s.id).join(','));
    location.href = 'api/nap-entries.php?' + p;
}

async function napRebuildLinks() {
    if (!confirm('Odtworzyć listę wpisów z historii zleceń w bazie katalogów? Przydaje się po przywróceniu starszej kopii bazy panelu. Niczego nie publikuje ani nie usuwa.')) return;
    try {
        const r = await napApi('api/nap-entries.php', { action: 'rebuild' });
        showToast(r.added + r.fixed ? `Dopisano wpisów: ${r.added}, poprawiono: ${r.fixed}` : 'Stan się zgadza, nic nie zmieniono', 'success');
        napRefreshLinks();
    } catch (e) { showToast(napEsc(e.message), 'error'); }
}

/** Wyniki wysyłki wielu wpisów: krótki komunikat i lista błędów. */
function napSendSummary(results) {
    const n = k => results.filter(r => r.result === k).length;
    const parts = [];
    if (n('queued')) parts.push(`wysłano: ${n('queued')}`);
    if (n('unchanged')) parts.push(`bez zmian: ${n('unchanged')}`);
    if (n('error')) parts.push(`nie wysłano: ${n('error')}`);
    const name = id => (napLinks.sites.find(s => s.id === id) || {}).name || 'Katalog ' + id;
    return { text: parts.join(', '), errors: results.filter(r => r.result === 'error').map(r => `${name(r.site_id)}: ${r.error}`) };
}

async function napUpdateAll(clientId, btn) {
    const c = napLinks.clients.find(x => x.id === clientId);
    if (c.state !== 'gotowe') { showToast('Najpierw zatwierdź zmienione dane klienta', 'warning'); return napOpenClient(clientId); }
    btn.disabled = true;
    try {
        const s = napSendSummary((await napApi('api/nap-entries.php', { action: 'update-all', client_id: clientId })).results);
        showToast(napEsc('Aktualizacja: ' + (s.text || 'nie było nic do wysłania')), s.errors.length ? 'warning' : 'success');
        if (s.errors.length) alert('Tych wpisów nie wysłano. Otwórz je z tabeli i popraw opis:\n\n' + s.errors.join('\n'));
    } catch (e) { showToast(napEsc(e.message), 'error'); }
    napRefreshLinks();
}

// ── Edytor opisu (kreator i okno wpisu) ──────────────────────
function napCheckHtml(d) {
    const c = d.check;
    if (!c) return '<span class="text-secondary">Opis jest pusty.</span>';
    const list = (arr, cls) => arr.length ? `<ul class="nap-issues ${cls}">${arr.map(x => `<li>${napEsc(x)}</li>`).join('')}</ul>` : '';
    return `<div class="text-secondary">Długość: ${c.length} znaków. Największe podobieństwo do innego opisu: ${Math.round(c.similarity * 100)}%.</div>`
        + (c.errors.length ? list(c.errors, 'text-danger') : '<div class="text-success"><i class="ti ti-check"></i> Opis przeszedł kontrolę.</div>') + list(c.warnings, 'text-secondary');
}

function napPreviewHtml(text) {
    return napEsc(text).replace(/\[\[link\]\](.*?)\[\[\/link\]\]/s, '<span class="text-primary text-decoration-underline">$1</span>');
}

function napEditorHtml(d, key) {
    return `<label class="form-label" for="${key}-text">Opis</label>
        <textarea class="form-control" id="${key}-text" rows="7" oninput="napEditorInput('${key}')">${napEsc(d.description)}</textarea>
        <div class="row g-2 mt-1">
            <div class="col-md-6"><label class="form-label" for="${key}-link">Tekst linku w opisie</label><input type="text" class="form-control" id="${key}-link" maxlength="100" value="${napEsc(napLinkText(d.description))}" oninput="napEditorLink('${key}')" autocomplete="off"></div>
            <div class="col-md-6"><label class="form-label" for="${key}-anchor">Tekst linku w polu „Strona internetowa”</label><input type="text" class="form-control" id="${key}-anchor" maxlength="100" value="${napEsc(d.anchor)}" oninput="napEditorInput('${key}')" autocomplete="off"></div>
        </div>
        <details class="mt-2"><summary class="small text-secondary">Podgląd</summary><div class="border rounded p-2 mt-1" id="${key}-preview">${napPreviewHtml(d.description)}</div></details>
        <div class="small mt-2" id="${key}-check" aria-live="polite">${napCheckHtml(d)}</div>`;
}

function napLinkText(text) { const m = /\[\[link\]\](.*?)\[\[\/link\]\]/s.exec(text); return m ? m[1] : ''; }

const napEditors = {};   // klucz => { client, site, data, timer, seq, onChange }

function napEditorInput(key) {
    const ed = napEditors[key];
    const text = napEl(key + '-text').value;
    if (document.activeElement !== napEl(key + '-link')) napEl(key + '-link').value = napLinkText(text);
    napEl(key + '-preview').innerHTML = napPreviewHtml(text);
    napEl(key + '-check').innerHTML = '<span class="text-secondary">Sprawdzam...</span>';
    ed.data.check = null;
    ed.dirty = true;
    ed.onChange();
    clearTimeout(ed.timer);
    ed.timer = setTimeout(() => napEditorCheck(key), 700);
}

function napEditorLink(key) {
    const t = napEl(key + '-text');
    const v = napEl(key + '-link').value.replace(/[\[\]]/g, '');
    if (/\[\[link\]\].*?\[\[\/link\]\]/s.test(t.value)) t.value = t.value.replace(/\[\[link\]\].*?\[\[\/link\]\]/s, () => `[[link]]${v}[[/link]]`);
    else if (v) t.value = t.value.trimEnd() + ` [[link]]${v}[[/link]]`;
    napEditorInput(key);
}

/** Kontrola na serwerze. Przy szkicu od razu go zapisuje. Odpowiedź na starszą wersję tekstu jest pomijana. */
async function napEditorCheck(key) {
    const ed = napEditors[key];
    if (!ed) return;
    clearTimeout(ed.timer);
    const seq = ed.seq = (ed.seq || 0) + 1;
    try {
        const d = await napApi('api/nap-entries.php', { action: 'check', client_id: ed.client, site_id: ed.site, text: napEl(key + '-text').value, anchor: napEl(key + '-anchor').value });
        if (napEditors[key] !== ed || ed.seq !== seq) return;
        ed.data = { ...ed.data, ...d };
        ed.dirty = false;
        napEl(key + '-check').innerHTML = napCheckHtml(d);
    } catch (e) {
        if (napEditors[key] !== ed || ed.seq !== seq) return;
        napEl(key + '-check').innerHTML = `<span class="text-danger">Nie udało się sprawdzić opisu: ${napEsc(e.message)}</span>`;
    }
    ed.onChange();
}

// ── Kreator „Dodaj wpis” ─────────────────────────────────────
let napWiz = null;   // { client, entries, chosen: Set, run }

async function napOpenWizard(clientId = 0, siteId = 0) {
    napWiz = { client: null, entries: [], chosen: new Set(siteId ? [siteId] : []), run: 0 };
    if (!napClients.length) await napLoadClients();
    napEl('napWizClientSelect').innerHTML = '<option value="">Wybierz klienta</option>' + napClients.map(c => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${napEsc(c.client_name)}${c.state === 'gotowe' ? '' : ' (' + napEsc(NAP_META.states[c.state].toLowerCase()) + ')'}</option>`).join('');
    napAlert('napWizMsg', '', '');
    napEl('napWizSites').innerHTML = '';
    napWizShowPick();
    bootstrap.Modal.getOrCreateInstance(napEl('napWizModal')).show();
    if (clientId) napWizLoad(clientId);
}

function napWizShowPick() {
    napWiz.run++;   // przerywa trwające generowanie
    Object.keys(napEditors).filter(k => k.startsWith('nw')).forEach(k => { clearTimeout(napEditors[k].timer); delete napEditors[k]; });
    napEl('napWizCards').innerHTML = '';
    napEl('napWizPick').style.display = '';
    napEl('napWizBack').style.display = napEl('napWizPublish').style.display = 'none';
    napEl('napWizNext').style.display = '';
    napEl('napWizTitle').textContent = 'Dodaj wpis';
    if (napWiz.client) napWizLoad(napWiz.client.id); else napWizButtons();
}

async function napWizLoad(id) {
    const wiz = napWiz;
    if (document.activeElement) document.activeElement.blur();   // lista z wyszukiwaniem otwiera się tylko przy wejściu do pola
    wiz.client = null;
    napEl('napWizSites').innerHTML = '';
    napAlert('napWizMsg', '', '');
    napWizButtons();
    if (!id) return;
    try {
        const d = await napApi('api/nap-entries.php?wizard=' + id);
        if (napWiz !== wiz || +napEl('napWizClientSelect').value !== id) return;
        if (!d.ready) {
            return napAlert('napWizMsg', 'warning', `<div>Danych tego klienta nie zatwierdzono, więc nie można dodać wpisu.${d.missing.length ? ' Brakuje: ' + napEsc(d.missing.join(', ')) + '.' : ''}
                <div class="mt-2"><button class="btn btn-sm btn-outline-primary" type="button" onclick="napWizToClient(${id})">Otwórz dane klienta</button></div></div>`);
        }
        wiz.client = d.client;
        wiz.entries = d.entries.sort((a, b) => (b.card !== null) - (a.card !== null));   // karty do przejęcia na początku
        wiz.cardsChecked = d.cards_checked;
        wiz.chosen = new Set([...wiz.chosen].filter(s => d.entries.some(e => e.site_id === s && napWizFree(e))));
        napWizRenderSites();
    } catch (e) { napAlert('napWizMsg', 'danger', napEsc(e.message)); }
}

function napWizToClient(id) {
    const m = napEl('napWizModal');
    m.addEventListener('hidden.bs.modal', () => napOpenClient(id), { once: true });
    bootstrap.Modal.getInstance(m).hide();
}

function napWizFree(e) { return !!e.enabled && !e.in_catalog && !e.in_flight; }

function napWizRenderSites() {
    const free = napWiz.entries.filter(napWizFree);
    napEl('napWizSites').innerHTML = `<div class="d-flex align-items-center mb-2"><span class="form-label mb-0">Katalogi</span>
            ${free.length ? `<label class="form-check mb-0 ms-auto"><input class="form-check-input" type="checkbox" id="napWizAll" onchange="napWizAll(this.checked)"><span class="form-check-label">Zaznacz wszystkie dostępne (${free.length})</span></label>` : ''}</div>
        <div class="list-group">${napWiz.entries.map(e => {
            const ok = napWizFree(e);
            const note = !e.enabled ? 'katalog wyłączony' : e.in_flight ? 'w trakcie' : e.in_catalog ? 'klient ma już wpis' : e.card !== null ? 'jest karta bez linku' : e.description ? 'jest szkic opisu' : '';
            return `<label class="list-group-item d-flex align-items-center gap-3 ${ok ? '' : 'disabled'}"><input class="form-check-input m-0" type="checkbox" value="${e.site_id}" ${napWiz.chosen.has(e.site_id) ? 'checked' : ''} ${ok ? '' : 'disabled'} onchange="napWizChoose(${e.site_id}, this.checked)">
                <span>${napEsc(e.site_name)}<span class="d-block small text-secondary">${napEsc(e.domain)}</span>${ok && e.card !== null ? '<span class="d-block small">Karta zachowa swój adres. Dostanie link, nowy opis i dane klienta.</span>' : ''}</span>${note ? `<span class="badge bg-${e.in_catalog && !e.in_flight ? 'green' : ok && e.card !== null ? 'yellow' : 'secondary'}-lt ms-auto">${note}</span>` : ''}</label>`;
        }).join('')}</div>${napWiz.cardsChecked ? '' : '<div class="small text-secondary mt-2">Baza katalogów nie odpowiada, więc nie wiadomo, czy firma ma już gdzieś kartę bez linku.</div>'}${free.length ? '' : '<div class="text-secondary mt-2">Ten klient ma już wpisy we wszystkich dostępnych katalogach.</div>'}`;
    napWizButtons();
}

function napWizChoose(site, on) { on ? napWiz.chosen.add(site) : napWiz.chosen.delete(site); napWizButtons(); }

function napWizAll(on) {
    napWiz.chosen = new Set(on ? napWiz.entries.filter(napWizFree).map(e => e.site_id) : []);
    napWizRenderSites();
}

function napWizReady() {
    return [...napWiz.chosen].filter(s => {
        const ed = napEditors['nw' + s];
        return ed && !ed.busy && !ed.sent && napEl(`nw${s}-on`).checked && ed.data.check && !ed.data.check.errors.length;
    });
}

function napWizButtons() {
    const n = napWiz.chosen.size;
    napEl('napWizNext').disabled = !napWiz.client || !n;
    napEl('napWizNext').textContent = n > 1 ? `Przygotuj opisy (${n})` : 'Przygotuj opis';
    const all = napEl('napWizAll');
    if (all) all.checked = n > 0 && n === napWiz.entries.filter(napWizFree).length;
    const keys = [...napWiz.chosen].filter(s => napEditors['nw' + s]);
    const ready = napWizReady().length;
    const checked = keys.filter(s => napEl(`nw${s}-on`) && napEl(`nw${s}-on`).checked && !napEditors['nw' + s].sent);
    const busy = keys.some(s => napEditors['nw' + s].busy);
    napEl('napWizPublish').disabled = napWiz.sending || busy || !ready || ready !== checked.length;
    napEl('napWizPublish').querySelector('span').textContent = `Publikuj zaznaczone (${checked.length})`;
    napEl('napWizInfo').textContent = !keys.length ? '' : busy ? 'Piszę opisy...' : checked.length && ready < checked.length ? `Do poprawy: ${checked.length - ready}. Popraw opis albo odznacz katalog.` : '';
}

/** Karty z opisami. Istniejący szkic jest pokazywany bez ponownego generowania, brakujące powstają po kolei. */
async function napWizPrepare() {
    const run = ++napWiz.run;
    const list = napWiz.entries.filter(e => napWiz.chosen.has(e.site_id));
    napEl('napWizPick').style.display = napEl('napWizNext').style.display = 'none';
    napEl('napWizBack').style.display = napEl('napWizPublish').style.display = '';
    napEl('napWizTitle').textContent = 'Opisy: ' + napWiz.client.name;
    napAlert('napWizMsg', '', '');
    napEl('napWizCards').innerHTML = list.map(e => `<div class="card mb-3" id="nw${e.site_id}-card"><div class="card-header py-2">
            <label class="form-check mb-0"><input class="form-check-input" type="checkbox" id="nw${e.site_id}-on" checked onchange="napWizButtons()"><span class="form-check-label"><strong>${napEsc(e.site_name)}</strong> <span class="text-secondary">${napEsc(e.domain)}</span></span></label>
            <button class="btn btn-sm btn-outline-primary ms-auto" type="button" id="nw${e.site_id}-gen" onclick="napWizRegenerate(${e.site_id})"><i class="ti ti-sparkles me-1"></i>Napisz od nowa</button></div>
        <div class="card-body" id="nw${e.site_id}-body"></div></div>`).join('');
    list.forEach(e => { napWizCard(e); if (!e.description) napWizBusy(e.site_id, 'Czeka w kolejce...'); });
    napWizButtons();
    for (const e of list) {
        if (e.description) continue;
        if (napWiz.run !== run) return;
        await napWizGenerate(e.site_id, run);
    }
}

function napWizCard(d) {
    const key = 'nw' + d.site_id;
    napEditors[key] = { client: napWiz.client.id, site: d.site_id, data: d, onChange: napWizButtons };
    napEl(key + '-body').innerHTML = napEditorHtml(d, key);
    napEl(key + '-gen').disabled = false;
}

function napWizBusy(site, text) {
    napEditors['nw' + site].busy = true;
    napEl(`nw${site}-gen`).disabled = true;
    napEl(`nw${site}-body`).innerHTML = `<div class="text-secondary"><span class="spinner-border spinner-border-sm me-2"></span>${napEsc(text)}</div>`;
}

async function napWizGenerate(site, run) {
    const old = napEditors['nw' + site].data;
    napWizBusy(site, 'Piszę opis...');
    napWizButtons();
    let d, error = '';
    try { d = await napApi('api/nap-entries.php', { action: 'generate', client_id: napWiz.client.id, site_id: site }); }
    catch (e) { error = e.message; }
    if (napWiz.run !== run) return;
    napWizCard(d || old);
    if (error) napEl(`nw${site}-body`).insertAdjacentHTML('afterbegin', `<div class="alert alert-warning mb-3">${napEsc(error)}</div>`);
    napWizButtons();
}

async function napWizRegenerate(site) {
    if (napEl(`nw${site}-text`).value.trim() && !confirm('Zastąpić obecny opis nowym?')) return;
    clearTimeout(napEditors['nw' + site].timer);
    await napWizGenerate(site, napWiz.run);
}

async function napWizSend() {
    const wiz = napWiz;
    const sites = napWizReady();
    if (!sites.length || wiz.sending) return;
    wiz.sending = true;
    napWizButtons();
    napAlert('napWizMsg', '', '');
    try {
        const items = sites.map(s => ({ site_id: s, text: napEl(`nw${s}-text`).value, anchor: napEl(`nw${s}-anchor`).value }));
        const r = (await napApi('api/nap-entries.php', { action: 'publish', client_id: wiz.client.id, items })).results;
        const s = napSendSummary(r);
        r.filter(x => x.result !== 'error').forEach(x => {
            napEditors['nw' + x.site_id].sent = true;
            napEl(`nw${x.site_id}-on`).disabled = napEl(`nw${x.site_id}-gen`).disabled = true;
            napEl(`nw${x.site_id}-body`).innerHTML = '<span class="text-success"><i class="ti ti-check"></i> Wysłane. Wpis pojawi się w katalogu po kilku minutach.</span>';
        });
        if (s.errors.length) napAlert('napWizMsg', 'danger', `<div>Część wpisów nie została wysłana.<ul class="mb-0">${s.errors.map(e => `<li>${napEsc(e)}</li>`).join('')}</ul></div>`);
        else {
            bootstrap.Modal.getInstance(napEl('napWizModal')).hide();
            showToast(napEsc('Wpisy ' + s.text + '. Pojawią się w katalogach po kilku minutach.'), 'success');
            napEl('napLinkSearch').value = wiz.client.domain;
            new bootstrap.Tab(napEl('tab-nap-links')).show();
        }
    } catch (e) {
        napAlert('napWizMsg', 'danger', napEsc(e.message));
        napEl('napWizMsg').scrollIntoView({ block: 'nearest' });
    }
    wiz.sending = false;
    napWizButtons();
    napRefreshLinks();
}

// ── Okno jednego wpisu: stan, aktualizacja, ponowienie, usunięcie ──
async function napOpenEntry(clientId, siteId) {
    try {
        const d = await napApi(`api/nap-entries.php?client=${clientId}&site=${siteId}`);
        napEntryClient = napLinks.clients.find(c => c.id === clientId);
        napEntryShow(d);
        napAlert('napEntryMsg', '', '');
        bootstrap.Modal.getOrCreateInstance(napEl('napEntryModal')).show();
    } catch (e) { showToast(napEsc(e.message), 'error'); }
}

function napEntryShow(d) {
    napEntryCur = d;
    delete napEditors.ne;
    napEl('napEntryTitle').textContent = `${napEntryClient.name}: ${d.site_name}`;
    const color = { jest: 'green', w_trakcie: 'blue', blad: 'red' }[d.cell] || 'secondary';
    const url = /^https?:\/\//i.test(d.url || '') ? d.url : '';
    const canEdit = !d.in_flight && !napEntryClient.deleted && d.in_catalog;
    napEl('napEntryBody').innerHTML = `<div class="mb-3"><span class="badge bg-${color}-lt">${napEsc(d.label)}</span>
            ${d.published_at ? `<span class="small text-secondary ms-2">Ostatnia publikacja: ${napEsc(formatDateLocal(d.published_at))}${d.updated_by ? ', ' + napEsc(d.updated_by) : ''}</span>` : ''}
            ${d.in_flight && d.sent_at ? `<span class="small text-secondary ms-2">Wysłano: ${napEsc(formatDateLocal(d.sent_at))}</span>` : ''}</div>
        ${d.entry_error ? `<div class="alert alert-danger mb-3"><div>${napEsc(d.entry_error)}${d.job_state === 'build_failed' ? '<div class="mt-1">Dane są zapisane w katalogu. Pojawią się na stronie przy następnej udanej publikacji, także bez ponawiania.</div>' : ''}</div></div>` : ''}
        ${d.outdated.length ? `<div class="alert alert-warning mb-3">Dane klienta zmieniły się od publikacji: ${napEsc(d.outdated.join(', '))}. ${d.ready ? 'Wyślij aktualizację.' : 'Najpierw zatwierdź dane klienta.'}</div>` : ''}
        <dl class="row mb-3">${url ? `<dt class="col-sm-3">Adres wpisu</dt><dd class="col-sm-9 text-break"><a href="${napEsc(url)}" target="_blank" rel="noopener">${napEsc(url)}</a>${d.status === 'published' ? '' : ' <span class="text-secondary">(jeszcze niewidoczny)</span>'}</dd>` : ''}
            ${d.target_url ? `<dt class="col-sm-3">Link prowadzi do</dt><dd class="col-sm-9 text-break mb-0">${napEsc(d.target_url)}</dd>` : ''}</dl>
        ${canEdit ? napEditorHtml(d, 'ne') : `<div class="form-label">Opis</div><div class="border rounded p-2">${napPreviewHtml(d.description) || '-'}</div>`}`;
    if (canEdit) napEditors.ne = { client: napEntryClient.id, site: d.site_id, data: d, onChange: napEntryButtons };
    napEntryButtons();
}

function napEntryButtons() {
    const d = napEntryCur;
    const ed = napEditors.ne;
    const show = (id, on) => { napEl(id).style.display = on ? '' : 'none'; };
    show('napEntrySend', !!ed && d.status === 'published');
    show('napEntryRetry', ['failed', 'build_failed', 'superseded'].includes(d.job_state) && !(ed && d.status === 'published' && d.job_state === 'failed' && d.job_action === 'upsert'));
    show('napEntryRemove', d.in_catalog && !d.in_flight);
    const blocked = !!ed && (!d.ready || !ed.data.check || ed.data.check.errors.length > 0);
    napEl('napEntrySend').disabled = blocked;
    napEl('napEntryRetry').disabled = blocked && d.job_action !== 'remove';   // usunięcie nie zależy od opisu ani zatwierdzenia danych
}

/** Zmiana stanu w tle: okno odświeża się samo, chyba że ktoś właśnie edytuje opis. */
async function napEntrySync() {
    const d = napEntryCur;
    const e = napLinkMap[napEntryClient.id + ':' + d.site_id];
    if (!e || (e.job_state === d.job_state && e.status === d.status) || (napEditors.ne && !d.in_flight && napEntryEdited())) return;
    try {
        const fresh = await napApi(`api/nap-entries.php?client=${napEntryClient.id}&site=${d.site_id}`);
        if (napEntryCur === d) napEntryShow(fresh);
    } catch (err) { /* następne odświeżenie spróbuje ponownie */ }
}

function napEntryEdited() { return napEl('ne-text').value !== napEntryCur.description || napEl('ne-anchor').value !== napEntryCur.anchor; }

async function napEntryAct(btnId, body) {
    const d = napEntryCur;
    const buttons = ['napEntrySend', 'napEntryRetry', 'napEntryRemove'];
    buttons.forEach(id => { napEl(id).disabled = true; });
    try {
        const r = (await napApi('api/nap-entries.php', { ...body, client_id: napEntryClient.id })).results[0];
        if (r.result === 'error') throw new Error(r.error);
        await napRefreshLinks();
        if (napEntryCur === d) napEntryShow(await napApi(`api/nap-entries.php?client=${napEntryClient.id}&site=${d.site_id}`));
        napAlert('napEntryMsg', r.result === 'unchanged' ? 'info' : 'success', r.result === 'unchanged' ? 'Wpis w katalogu jest już taki sam, nic nie wysłano.' : 'Zlecenie wysłane. Wynik pojawi się tutaj po kilku minutach.');
    } catch (e) {
        napAlert('napEntryMsg', 'danger', napEsc(e.message));
        napEl('napEntryMsg').scrollIntoView({ block: 'nearest' });
        napRefreshLinks();
    }
    buttons.forEach(id => { napEl(id).disabled = false; });
    napEntryButtons();
}

function napEntrySend() {
    return napEntryAct('napEntrySend', { action: 'update', items: [{ site_id: napEntryCur.site_id, text: napEl('ne-text').value, anchor: napEl('ne-anchor').value }] });
}

/** Ponowienie wysyła też poprawki wpisane w oknie. */
function napEntryRetry() {
    return napEntryCur.job_action !== 'remove' && napEditors.ne && napEntryEdited() ? napEntrySend() : napEntryAct('napEntryRetry', { action: 'retry', site_id: napEntryCur.site_id });
}

function napEntryRemove() {
    if (!confirm(`Usunąć wpis klienta ${napEntryClient.name} z katalogu ${napEntryCur.domain}? Strona wpisu zniknie razem z linkiem, a jej adres będzie zwracał kod 410.${napEntryCur.adopted ? '\n\nTa karta była w katalogu, zanim dodano link (zwykle z importu KRS). Zniknie cała i nie wróci do wersji z importu.' : ''}`)) return;
    return napEntryAct('napEntryRemove', { action: 'remove', items: [{ site_id: napEntryCur.site_id }] });
}

document.addEventListener('DOMContentLoaded', () => { if (napEl('napSitesBody')) napInitPage(); });
