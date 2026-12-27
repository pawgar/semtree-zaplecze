<?php
require_once __DIR__ . '/config.php';

function getDb(): SQLite3 {
    static $db = null;
    if ($db !== null) {
        return $db;
    }

    $isNew = !file_exists(DB_PATH);
    $db = new SQLite3(DB_PATH);
    $db->busyTimeout(5000);
    $db->exec('PRAGMA journal_mode=WAL');
    $db->exec('PRAGMA foreign_keys=ON');

    if ($isNew) {
        initSchema($db);
    } else {
        migrateSchema($db);
    }

    return $db;
}

function initSchema(SQLite3 $db): void {
    $db->exec('
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT "worker",
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ');

    $db->exec('
        CREATE TABLE IF NOT EXISTS sites (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            url TEXT NOT NULL,
            username TEXT NOT NULL,
            app_password TEXT NOT NULL,
            categories TEXT NOT NULL DEFAULT "",
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ');

    $db->exec('
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT ""
        )
    ');

    migrateSchema($db);

    // Create default admin account
    $hash = password_hash(DEFAULT_ADMIN_PASS, PASSWORD_BCRYPT);
    $stmt = $db->prepare('INSERT OR IGNORE INTO users (username, password, role) VALUES (:u, :p, "admin")');
    $stmt->bindValue(':u', DEFAULT_ADMIN_USER, SQLITE3_TEXT);
    $stmt->bindValue(':p', $hash, SQLITE3_TEXT);
    $stmt->execute();
}

function migrateSchema(SQLite3 $db): void {
    // Add categories column if it doesn't exist
    $cols = $db->query("PRAGMA table_info(sites)");
    $hasCategories = false;
    while ($col = $cols->fetchArray(SQLITE3_ASSOC)) {
        if ($col['name'] === 'categories') {
            $hasCategories = true;
            break;
        }
    }
    if (!$hasCategories) {
        $db->exec('ALTER TABLE sites ADD COLUMN categories TEXT NOT NULL DEFAULT ""');
    }

    // Create settings table if it doesn't exist
    $db->exec('
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT ""
        )
    ');

    // Add status columns to sites
    $siteCols = [];
    $colsResult = $db->query("PRAGMA table_info(sites)");
    while ($col = $colsResult->fetchArray(SQLITE3_ASSOC)) {
        $siteCols[] = $col['name'];
    }
    if (!in_array('post_count', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN post_count INTEGER DEFAULT NULL');
    }
    if (!in_array('http_status', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN http_status INTEGER DEFAULT 0');
    }
    if (!in_array('api_ok', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN api_ok INTEGER DEFAULT 0');
    }
    if (!in_array('last_status_check', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN last_status_check DATETIME DEFAULT NULL');
    }

    // Create clients table
    $db->exec('
        CREATE TABLE IF NOT EXISTS clients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            domain TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT "#6c757d",
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ');

    // Create links table
    $db->exec('
        CREATE TABLE IF NOT EXISTS links (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            site_id INTEGER NOT NULL,
            client_id INTEGER,
            post_url TEXT NOT NULL,
            post_title TEXT NOT NULL DEFAULT "",
            target_url TEXT NOT NULL,
            anchor_text TEXT NOT NULL DEFAULT "",
            link_type TEXT NOT NULL DEFAULT "dofollow",
            notes TEXT NOT NULL DEFAULT "",
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
        )
    ');

    $db->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_links_unique ON links(site_id, post_url, target_url)');

    // Create GSC cache table
    $db->exec('
        CREATE TABLE IF NOT EXISTS gsc_cache (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            site_url TEXT NOT NULL,
            metric_type TEXT NOT NULL,
            date_from TEXT NOT NULL,
            date_to TEXT NOT NULL,
            data TEXT NOT NULL DEFAULT "{}",
            fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(site_url, metric_type, date_from, date_to)
        )
    ');

    // Create publications table — tracks who published which article
    $db->exec('
        CREATE TABLE IF NOT EXISTS publications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            site_id INTEGER NOT NULL,
            post_url TEXT NOT NULL DEFAULT "",
            post_title TEXT NOT NULL DEFAULT "",
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
        )
    ');

    // ── Auto-publish tables ──────────────────────────────────
    $db->exec('
        CREATE TABLE IF NOT EXISTS auto_publish_config (
            site_id INTEGER PRIMARY KEY,
            daily_limit INTEGER NOT NULL DEFAULT 1,
            use_speed_links INTEGER NOT NULL DEFAULT 0,
            use_inline_images INTEGER NOT NULL DEFAULT 0,
            random_author INTEGER NOT NULL DEFAULT 0,
            lang TEXT NOT NULL DEFAULT "pl",
            enabled INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
        )
    ');

    $db->exec('
        CREATE TABLE IF NOT EXISTS auto_publish_queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            site_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            main_keyword TEXT NOT NULL DEFAULT "",
            secondary_keywords TEXT NOT NULL DEFAULT "",
            category_name TEXT NOT NULL DEFAULT "",
            notes TEXT NOT NULL DEFAULT "",
            status TEXT NOT NULL DEFAULT "pending",
            wp_category_id INTEGER DEFAULT NULL,
            published_url TEXT DEFAULT NULL,
            error_message TEXT DEFAULT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            scheduled_date DATE DEFAULT NULL,
            published_at DATETIME DEFAULT NULL,
            FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
        )
    ');
    $db->exec('CREATE INDEX IF NOT EXISTS idx_apq_site_status ON auto_publish_queue(site_id, status)');

    $db->exec('
        CREATE TABLE IF NOT EXISTS auto_publish_category_map (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            site_id INTEGER NOT NULL,
            category_name TEXT NOT NULL,
            wp_category_id INTEGER NOT NULL,
            wp_category_name TEXT NOT NULL DEFAULT "",
            UNIQUE(site_id, category_name),
            FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
        )
    ');

    // ── 2FA columns on users table ─────────────────────────────
    $userCols = [];
    $colsResult = $db->query("PRAGMA table_info(users)");
    while ($col = $colsResult->fetchArray(SQLITE3_ASSOC)) {
        $userCols[] = $col['name'];
    }
    if (!in_array('totp_secret', $userCols)) {
        $db->exec('ALTER TABLE users ADD COLUMN totp_secret TEXT DEFAULT NULL');
    }
    if (!in_array('totp_enabled', $userCols)) {
        $db->exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0');
    }
    if (!in_array('totp_recovery_codes', $userCols)) {
        $db->exec('ALTER TABLE users ADD COLUMN totp_recovery_codes TEXT DEFAULT NULL');
    }
    if (!in_array('totp_enabled_at', $userCols)) {
        $db->exec('ALTER TABLE users ADD COLUMN totp_enabled_at DATETIME DEFAULT NULL');
    }
    if (!in_array('totp_failed_attempts', $userCols)) {
        $db->exec('ALTER TABLE users ADD COLUMN totp_failed_attempts INTEGER NOT NULL DEFAULT 0');
    }
    if (!in_array('totp_locked_until', $userCols)) {
        $db->exec('ALTER TABLE users ADD COLUMN totp_locked_until DATETIME DEFAULT NULL');
    }

    // One-shot: po wdrozeniu zlagodzenia polityki lockout, wyczysc istniejace blokady
    // (np. adminow ktorzy zalapali sie na stary lockout=5 prob). Idempotentne — flaga
    // w settings sprawia, ze leci tylko raz.
    $flag = $db->querySingle("SELECT value FROM settings WHERE key='lockout_purge_v1'");
    if ($flag !== '1') {
        $db->exec("UPDATE users SET totp_failed_attempts = 0, totp_locked_until = NULL");
        $db->exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('lockout_purge_v1', '1')");
    }

    // Add GSC metric columns to sites table (for instant dashboard loading)
    if (!in_array('gsc_clicks', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_clicks INTEGER DEFAULT NULL');
    }
    if (!in_array('gsc_impressions', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_impressions INTEGER DEFAULT NULL');
    }
    if (!in_array('gsc_clicks_change', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_clicks_change REAL DEFAULT NULL');
    }
    if (!in_array('gsc_impressions_change', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_impressions_change REAL DEFAULT NULL');
    }
    if (!in_array('gsc_keywords_count', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_keywords_count INTEGER DEFAULT NULL');
    }
    if (!in_array('gsc_last_update', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_last_update DATETIME DEFAULT NULL');
    }
    // Błąd pobierania z GSC (np. utrata uprawnień) — dane GSC strony są wtedy nieaktualne
    if (!in_array('gsc_error', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_error TEXT DEFAULT NULL');
    }
    if (!in_array('gsc_error_since', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_error_since DATETIME DEFAULT NULL');
    }

    // Per-site GSC goals (Raport GSC → kolumna "Cel"): target clicks/impressions + value
    if (!in_array('gsc_goal_type', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_goal_type TEXT DEFAULT NULL');
    }
    if (!in_array('gsc_goal_value', $siteCols)) {
        $db->exec('ALTER TABLE sites ADD COLUMN gsc_goal_value INTEGER DEFAULT NULL');
    }

    // Indeksacja (zakładka Indeksacja): stan per URL z GSC URL Inspection + dzienne migawki
    $db->exec('CREATE TABLE IF NOT EXISTS index_status (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        site_id INTEGER NOT NULL,
        url TEXT NOT NULL,
        verdict TEXT,
        coverage_state TEXT,
        is_indexed INTEGER DEFAULT 0,
        last_crawl TEXT,
        checked_at DATETIME,
        submitted_at DATETIME,
        UNIQUE(site_id, url)
    )');
    $db->exec('CREATE INDEX IF NOT EXISTS idx_index_status_site ON index_status(site_id)');
    $db->exec('CREATE INDEX IF NOT EXISTS idx_index_status_indexed ON index_status(site_id, is_indexed)');

    $db->exec('CREATE TABLE IF NOT EXISTS index_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        site_id INTEGER NOT NULL,
        snap_date TEXT NOT NULL,
        total INTEGER DEFAULT 0,
        indexed INTEGER DEFAULT 0,
        not_indexed INTEGER DEFAULT 0,
        UNIQUE(site_id, snap_date)
    )');

    // Research do generowania treści: cache Senuto (30 dni) i analizy SERP (14 dni)
    $db->exec('CREATE TABLE IF NOT EXISTS senuto_cache (
        cache_key TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        fetched_at DATETIME NOT NULL
    )');
    $db->exec('CREATE TABLE IF NOT EXISTS serp_cache (
        cache_key TEXT PRIMARY KEY,
        keyword TEXT NOT NULL,
        data TEXT NOT NULL,
        fetched_at DATETIME NOT NULL
    )');

    // Kolejka auto-publikacji: licznik prób (ponawianie błędów przejściowych) + raport audytu
    $apqCols = [];
    $r = $db->query('PRAGMA table_info(auto_publish_queue)');
    while ($c = $r->fetchArray(SQLITE3_ASSOC)) $apqCols[] = $c['name'];
    if (!in_array('attempts', $apqCols)) {
        $db->exec('ALTER TABLE auto_publish_queue ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
    }
    if (!in_array('quality_report', $apqCols)) {
        $db->exec('ALTER TABLE auto_publish_queue ADD COLUMN quality_report TEXT DEFAULT NULL');
    }
    if (!in_array('batch_id', $apqCols)) {
        $db->exec('ALTER TABLE auto_publish_queue ADD COLUMN batch_id TEXT DEFAULT NULL');
    }

    // Generowanie pojedyncze w tle (api/generate-job.php + bin/worker.php)
    $db->exec('CREATE TABLE IF NOT EXISTS generation_jobs (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT "queued",
        input TEXT NOT NULL,
        progress TEXT NOT NULL DEFAULT "[]",
        result TEXT DEFAULT NULL,
        error TEXT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )');

    // Indeksacja publikacji przez Rapid URL Indexer (includes/rapid_indexing.php)
    $db->exec('CREATE TABLE IF NOT EXISTS index_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL UNIQUE,
        site_id INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT "",
        status TEXT NOT NULL DEFAULT "queued",
        attempts INTEGER NOT NULL DEFAULT 0,
        available_at DATETIME NOT NULL,
        last_reason TEXT DEFAULT NULL,
        rapid_project_id TEXT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        submitted_at DATETIME DEFAULT NULL
    )');
    $db->exec('CREATE INDEX IF NOT EXISTS idx_index_queue_status ON index_queue(status, available_at)');
    $db->exec('CREATE TABLE IF NOT EXISTS rapid_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT "pending",
        indexed INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        checked_at DATETIME DEFAULT NULL
    )');

    // Kontrola po zgłoszeniu (stan z GSC) + ponowne zgłoszenie po 14 dniach
    $iqCols = [];
    $r = $db->query('PRAGMA table_info(index_queue)');
    while ($c = $r->fetchArray(SQLITE3_ASSOC)) $iqCols[] = $c['name'];
    foreach (['gsc_state TEXT DEFAULT NULL', 'gsc_checked_at DATETIME DEFAULT NULL', 'indexed_at DATETIME DEFAULT NULL', 'resubmits INTEGER NOT NULL DEFAULT 0', 'indexnow_at DATETIME DEFAULT NULL'] as $def) {
        $col = strtok($def, ' ');
        if (!in_array($col, $iqCols)) $db->exec("ALTER TABLE index_queue ADD COLUMN $def");
    }

    // Mapy witryn w GSC (synchronizacja raz na dobę przez workera)
    $db->exec('CREATE TABLE IF NOT EXISTS site_sitemaps (
        site_id INTEGER NOT NULL,
        path TEXT NOT NULL,
        last_submitted TEXT,
        last_downloaded TEXT,
        is_pending INTEGER NOT NULL DEFAULT 0,
        warnings INTEGER NOT NULL DEFAULT 0,
        errors INTEGER NOT NULL DEFAULT 0,
        submitted INTEGER NOT NULL DEFAULT 0,
        indexed INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (site_id, path)
    )');
    // IndexNow: na których domenach odpowiada plik klucza (sprawdzane raz na dobę)
    $db->exec('CREATE TABLE IF NOT EXISTS site_indexnow (
        site_id INTEGER PRIMARY KEY,
        host TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 0,
        checked_at DATETIME
    )');
    $db->exec('CREATE TABLE IF NOT EXISTS site_sitemap_status (
        site_id INTEGER PRIMARY KEY,
        gsc_property TEXT,
        synced_at DATETIME,
        last_error TEXT
    )');

    // ── NAP: wpisy klientów w katalogach firm (includes/nap.php, docs/NAP.md) ──
    $db->exec('CREATE TABLE IF NOT EXISTS client_nap (
        client_id INTEGER PRIMARY KEY,
        name TEXT NOT NULL DEFAULT "",
        short_name TEXT NOT NULL DEFAULT "",
        legal_form TEXT NOT NULL DEFAULT "",
        nip TEXT NOT NULL DEFAULT "",
        regon TEXT NOT NULL DEFAULT "",
        krs TEXT NOT NULL DEFAULT "",
        street TEXT NOT NULL DEFAULT "",
        postal_code TEXT NOT NULL DEFAULT "",
        city TEXT NOT NULL DEFAULT "",
        voivodeship TEXT NOT NULL DEFAULT "",
        gmina TEXT NOT NULL DEFAULT "",
        powiat TEXT NOT NULL DEFAULT "",
        phone TEXT NOT NULL DEFAULT "",
        email TEXT NOT NULL DEFAULT "",
        pkd TEXT NOT NULL DEFAULT "",
        category TEXT NOT NULL DEFAULT "",
        target_url TEXT NOT NULL DEFAULT "",
        facts TEXT NOT NULL DEFAULT "",
        sources TEXT NOT NULL DEFAULT "{}",
        proposal TEXT DEFAULT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        updated_by TEXT NOT NULL DEFAULT "",
        approved_by INTEGER DEFAULT NULL,
        approved_by_name TEXT NOT NULL DEFAULT "",
        approved_at DATETIME DEFAULT NULL,
        approved_hash TEXT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    )');
    $db->exec('CREATE TABLE IF NOT EXISTS nap_sites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        domain TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT "katalog",
        enabled INTEGER NOT NULL DEFAULT 1,
        style_profile TEXT NOT NULL DEFAULT "",
        company_count INTEGER DEFAULT NULL,
        http_status INTEGER NOT NULL DEFAULT 0,
        last_status_check DATETIME DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )');
    // Bez klucza obcego do clients: wpis w katalogu istnieje także po usunięciu klienta z panelu
    $db->exec('CREATE TABLE IF NOT EXISTS nap_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        client_id INTEGER NOT NULL,
        nap_site_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT "draft",
        description TEXT NOT NULL DEFAULT "",
        anchor TEXT NOT NULL DEFAULT "",
        target_url TEXT NOT NULL DEFAULT "",
        nap_snapshot TEXT DEFAULT NULL,
        job_id INTEGER DEFAULT NULL,
        entry_url TEXT DEFAULT NULL,
        error_message TEXT DEFAULT NULL,
        check_result TEXT DEFAULT NULL,
        checked_at DATETIME DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        published_at DATETIME DEFAULT NULL,
        UNIQUE(client_id, nap_site_id),
        FOREIGN KEY (nap_site_id) REFERENCES nap_sites(id)
    )');
    // status = co widać w katalogu (draft / published / removed), job_* = ostatnie zlecenie wysłane do kolejki katalogów
    $cols = [];
    $res = $db->query('PRAGMA table_info(nap_entries)');
    while ($c = $res->fetchArray(SQLITE3_ASSOC)) $cols[] = $c['name'];
    foreach (['job_state' => 'TEXT DEFAULT NULL', 'job_action' => 'TEXT DEFAULT NULL', 'request_id' => 'TEXT DEFAULT NULL', 'sent' => 'TEXT DEFAULT NULL',
        'live_hash' => 'TEXT DEFAULT NULL', 'sent_at' => 'DATETIME DEFAULT NULL', 'adopted' => 'INTEGER NOT NULL DEFAULT 0', 'updated_by' => 'TEXT NOT NULL DEFAULT ""'] as $name => $def) {
        if (!in_array($name, $cols, true)) $db->exec("ALTER TABLE nap_entries ADD COLUMN $name $def");
    }
    $db->exec('CREATE INDEX IF NOT EXISTS idx_nap_entries_site ON nap_entries(nap_site_id, status)');

    // Startowe katalogi: raz, żeby usunięty w panelu katalog nie wracał przy następnym żądaniu
    if ($db->querySingle("SELECT value FROM settings WHERE key='nap_sites_seed_v1'") !== '1') {
        $seed = [
            'przekrojfirm.pl'          => ['Przekrój Firm', 'Rzeczowy przegląd działalności: zacznij od tego, czym firma się zajmuje, potem zakres usług i obszar działania. Zdania średniej długości, bez ocen.'],
            'firmowypunkt.pl'          => ['Firmowy Punkt', 'Prosty i konkretny, od strony klienta: zacznij od potrzeby, z którą można przyjść do firmy, potem co firma oferuje i gdzie. Krótkie zdania.'],
            'atlasbiznesowy.pl'        => ['Atlas Biznesowy', 'Opis od miejsca: zacznij od lokalizacji i zasięgu firmy, potem specjalizacja i wyróżniające ją fakty. Ton spokojny, informacyjny.'],
            'indeksprzedsiebiorstw.pl' => ['Indeks Przedsiębiorstw', 'Formalny, encyklopedyczny: forma prawna i profil działalności na początku, potem oferta w porządku od ogółu do szczegółu. Bez zwrotów do czytelnika.'],
            'wizytownikfirm.pl'        => ['Wizytownik Firm', 'Zwięzła wizytówka: jedno zdanie przedstawiające firmę, potem najważniejsze usługi i doświadczenie. Ton uprzejmy, bez haseł reklamowych.'],
        ];
        $stmt = $db->prepare('INSERT OR IGNORE INTO nap_sites (domain, name, style_profile) VALUES (:d, :n, :s)');
        foreach ($seed as $domain => [$name, $style]) {
            $stmt->bindValue(':d', $domain, SQLITE3_TEXT);
            $stmt->bindValue(':n', $name, SQLITE3_TEXT);
            $stmt->bindValue(':s', $style, SQLITE3_TEXT);
            $stmt->execute();
            $stmt->reset();
        }
        $db->exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('nap_sites_seed_v1', '1')");
    }
}
