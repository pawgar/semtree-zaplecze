<?php
require_once __DIR__ . '/../includes/header.php';
require_once __DIR__ . '/../includes/nap.php';
$napTh = 'text-secondary small text-uppercase';
?>

<ul class="nav nav-tabs mb-3" id="napTabs" role="tablist">
    <li class="nav-item">
        <button class="nav-link active" id="tab-nap-sites" data-bs-toggle="tab" data-bs-target="#pane-nap-sites" type="button"><i class="ti ti-building-store me-1"></i> Katalogi</button>
    </li>
    <li class="nav-item">
        <button class="nav-link" id="tab-nap-clients" data-bs-toggle="tab" data-bs-target="#pane-nap-clients" type="button"><i class="ti ti-id me-1"></i> Dane klientów</button>
    </li>
</ul>

<div class="tab-content">
    <!-- ═══ Katalogi ═══ -->
    <div class="tab-pane fade show active" id="pane-nap-sites">
        <div id="napDbNotice" class="alert alert-warning mb-3" style="display:none"></div>
        <div class="card mb-3">
            <div class="card-body py-2">
                <div class="row g-2 align-items-center">
                    <div class="col-auto">
                        <input type="search" class="form-control form-control-sm" id="napSiteSearch" placeholder="Szukaj katalogu..." style="min-width:200px" oninput="napRenderSites()" aria-label="Szukaj katalogu">
                    </div>
                    <div class="col-auto">
                        <select class="form-select form-select-sm" id="napClientFilter" style="min-width:220px" onchange="napRenderSites()">
                            <option value="">Bez linku do...</option>
                        </select>
                    </div>
                    <div class="col-auto">
                        <button class="btn btn-outline-primary btn-sm" id="napRefreshBtn" onclick="napRefreshSites()"><i class="ti ti-refresh me-1"></i> Odśwież statusy</button>
                    </div>
                    <div class="col-auto ms-auto">
                        <button class="btn btn-primary btn-sm" onclick="napOpenAddSite()"><i class="ti ti-plus me-1"></i> Dodaj katalog<span class="badge bg-white text-primary ms-2" id="napNewCount" style="display:none"></span></button>
                    </div>
                </div>
            </div>
        </div>
        <div class="card">
            <div class="table-responsive">
                <table class="table table-vcenter card-table table-nowrap" id="napSitesTable">
                    <thead><tr>
                        <th class="w-1 <?= $napTh ?>">#</th>
                        <th class="sortable <?= $napTh ?>" data-sort="name" onclick="napSortSites('name')">Nazwa <i class="ti ti-chevron-up"></i></th>
                        <th class="sortable <?= $napTh ?>" data-sort="company_count" onclick="napSortSites('company_count')">Firmy <i class="ti ti-arrows-sort"></i></th>
                        <th class="sortable <?= $napTh ?>" data-sort="link_count" onclick="napSortSites('link_count')">Linki klientów <i class="ti ti-arrows-sort"></i></th>
                        <th class="text-center <?= $napTh ?>">HTTP</th>
                        <th class="text-end <?= $napTh ?>">Akcje</th>
                    </tr></thead>
                    <tbody id="napSitesBody"><tr><td colspan="6" class="text-center text-secondary py-4"><div class="spinner-border spinner-border-sm me-2"></div>Ładowanie...</td></tr></tbody>
                </table>
            </div>
        </div>
    </div>

    <!-- ═══ Dane klientów ═══ -->
    <div class="tab-pane fade" id="pane-nap-clients">
        <div class="card mb-3">
            <div class="card-body py-2">
                <div class="row g-2 align-items-center">
                    <div class="col-auto">
                        <input type="search" class="form-control form-control-sm" id="napClientSearch" placeholder="Szukaj: klient, NIP, miasto..." style="min-width:220px" oninput="napRenderClients()" aria-label="Szukaj klienta">
                    </div>
                    <div class="col-auto">
                        <select class="form-select form-select-sm" id="napStateChoice" data-ss-init="1" style="min-width:200px" onchange="napRenderClients()" aria-label="Stan danych"></select>
                    </div>
                    <div class="col-auto">
                        <button class="btn btn-outline-primary btn-sm" id="napBulkBtn" onclick="napBulkFetch()" disabled><i class="ti ti-world-download me-1"></i> Pobierz ze stron (<span id="napSelCount">0</span>)</button>
                    </div>
                    <div class="col-auto ms-auto">
                        <div class="btn-list">
                            <button class="btn btn-outline-primary btn-sm" onclick="document.getElementById('napCsvFile').click()"><i class="ti ti-upload me-1"></i> Importuj CSV</button>
                            <input type="file" id="napCsvFile" accept=".csv,text/csv" style="display:none" onchange="napImportPick(this)">
                            <a class="btn btn-outline-secondary btn-sm" href="api/nap-clients.php?action=export"><i class="ti ti-download me-1"></i> Eksportuj CSV</a>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="card mb-3" id="napBulkCard" style="display:none">
            <div class="card-body">
                <div class="d-flex align-items-center mb-2">
                    <strong id="napBulkTitle"></strong>
                    <button class="btn btn-sm btn-outline-danger ms-auto" id="napBulkStop" onclick="napBulkAbort()">Przerwij</button>
                    <button class="btn btn-sm btn-outline-secondary ms-auto" id="napBulkClose" onclick="document.getElementById('napBulkCard').style.display='none'" style="display:none">Zamknij</button>
                </div>
                <div class="progress progress-sm mb-2"><div class="progress-bar" id="napBulkBar" style="width:0%"></div></div>
                <div class="small" id="napBulkLog" style="max-height:220px;overflow-y:auto"></div>
            </div>
        </div>

        <div class="card">
            <div class="table-responsive">
                <table class="table table-vcenter card-table table-nowrap" id="napClientsTable">
                    <thead><tr>
                        <th class="w-1"><input type="checkbox" class="form-check-input m-0" id="napCheckAll" onchange="napToggleAll(this.checked)" aria-label="Zaznacz widocznych"></th>
                        <th class="<?= $napTh ?>">Klient</th>
                        <th class="<?= $napTh ?>">Firma</th>
                        <th class="<?= $napTh ?>">NIP</th>
                        <th class="<?= $napTh ?>">Miejscowość</th>
                        <th class="<?= $napTh ?>">Stan</th>
                        <th class="<?= $napTh ?>">Zatwierdził</th>
                        <th class="text-end <?= $napTh ?>">Akcje</th>
                    </tr></thead>
                    <tbody id="napClientsBody"><tr><td colspan="8" class="text-center text-secondary py-4"><div class="spinner-border spinner-border-sm me-2"></div>Ładowanie...</td></tr></tbody>
                </table>
            </div>
        </div>
    </div>
</div>

<!-- Dodawanie i edycja katalogu -->
<div class="modal modal-blur fade" id="napSiteModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
            <div class="modal-header"><h5 class="modal-title" id="napSiteTitle"></h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Zamknij"></button></div>
            <div class="modal-body">
                <div id="napSiteMsg"></div>
                <div id="napSiteForm">
                    <div class="mb-3" id="napSitePickRow">
                        <label class="form-label required" for="napSitePick">Serwis z bazy katalogów</label>
                        <select class="form-select" id="napSitePick" data-ss-init="1"></select>
                    </div>
                    <div class="mb-3" id="napSiteNameRow">
                        <label class="form-label required" for="napSiteName">Nazwa</label>
                        <input type="text" class="form-control" id="napSiteName" maxlength="120">
                    </div>
                    <div class="mb-3">
                        <label class="form-label required" for="napSiteStyle">Profil stylu opisów</label>
                        <textarea class="form-control" id="napSiteStyle" rows="5" maxlength="2000" placeholder="Jak mają brzmieć opisy firm w tym katalogu: od czego zaczynać, długość zdań, ton. Każdy katalog powinien mieć inny styl."></textarea>
                    </div>
                    <label class="form-check mb-0" id="napSiteEnabledRow"><input class="form-check-input" type="checkbox" id="napSiteEnabled"><span class="form-check-label">Katalog włączony (można dodawać wpisy)</span></label>
                </div>
<?php if (isAdmin()): ?>
                <details class="mt-3" id="napEnvRow">
                    <summary class="small text-secondary">Dostęp do bazy katalogów</summary>
                    <label class="form-label mt-2" for="napEnvPath">Ścieżka pliku .env na serwerze</label>
                    <div class="input-group">
                        <input type="text" class="form-control" id="napEnvPath">
                        <button class="btn btn-outline-secondary" type="button" onclick="napSaveEnvPath()">Zapisz</button>
                    </div>
                    <div class="form-hint">Puste pole przywraca ścieżkę domyślną.</div>
                </details>
<?php endif; ?>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-link link-secondary" data-bs-dismiss="modal">Anuluj</button>
                <button type="button" class="btn btn-primary ms-auto" id="napSiteSave" onclick="napSaveSite()"><i class="ti ti-check me-1"></i> Zapisz</button>
            </div>
        </div>
    </div>
</div>

<!-- Dane klienta -->
<div class="modal modal-blur fade" id="napClientModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-xl modal-dialog-scrollable">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title"><span id="napClientTitle"></span> <span id="napClientState"></span></h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Zamknij"></button>
            </div>
            <div class="modal-body">
                <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
                    <button class="btn btn-outline-primary btn-sm" id="napFetchBtn" onclick="napFetchOne()"><i class="ti ti-world-download me-1"></i> Pobierz ze strony klienta</button>
                    <button class="btn btn-outline-primary btn-sm" id="napKrsBtn" onclick="napKrsOne()"><i class="ti ti-building-bank me-1"></i> Uzupełnij z KRS</button>
                    <span class="small text-secondary" id="napClientInfo"></span>
                </div>
                <div id="napClientMsg"></div>
                <div id="napProposal"></div>
                <div class="row g-3" id="napClientFields"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-link link-secondary" data-bs-dismiss="modal">Anuluj</button>
                <button type="button" class="btn btn-outline-primary ms-auto" id="napSaveBtn" onclick="napSaveClient(false)">Zapisz</button>
                <button type="button" class="btn btn-success" id="napApproveBtn" onclick="napSaveClient(true)"><i class="ti ti-check me-1"></i> Zapisz i zatwierdź</button>
            </div>
        </div>
    </div>
</div>

<!-- Import CSV -->
<div class="modal modal-blur fade" id="napImportModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
        <div class="modal-content">
            <div class="modal-header"><h5 class="modal-title">Import danych z CSV</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Zamknij"></button></div>
            <div class="modal-body">
                <div id="napImportSummary"></div>
                <label class="form-check mt-3" id="napImportOverwriteRow"><input class="form-check-input" type="checkbox" id="napImportOverwrite"><span class="form-check-label">Nadpisz istniejące dane wartościami z pliku. Bez zaznaczenia różnice trafią do propozycji zmian.</span></label>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-link link-secondary" data-bs-dismiss="modal">Anuluj</button>
                <button type="button" class="btn btn-primary ms-auto" id="napImportApply" onclick="napImportRun()">Importuj</button>
            </div>
        </div>
    </div>
</div>

<script>
const NAP_META = <?= json_encode([
    'fields' => NAP_FIELDS, 'required' => NAP_REQUIRED, 'states' => NAP_STATES, 'voivodeships' => NAP_VOIVODESHIPS,
    'categories' => array_map(fn($c) => $c[0], napCategories()),
], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) ?>;
</script>
<?php require_once __DIR__ . '/../includes/footer.php'; ?>
