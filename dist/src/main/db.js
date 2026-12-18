"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = void 0;
exports.initDB = initDB;
const electron_1 = require("electron");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const bundledBible_1 = require("./bundledBible");
const CURRENT_SCHEMA_VERSION = 8;
function hasColumn(table, column) {
    try {
        const rows = exports.db.prepare(`PRAGMA table_info(${table})`).all();
        return rows.some((row) => row.name === column);
    }
    catch {
        return false;
    }
}
function ensureColumn(table, column, definition) {
    if (!hasColumn(table, column)) {
        exports.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}
async function initDB() {
    const userDataPath = electron_1.app.getPath('userData');
    const dbPath = path_1.default.join(userDataPath, 'worshipresenter.db');
    const existingDatabase = fs_1.default.existsSync(dbPath) && fs_1.default.statSync(dbPath).size > 0;
    exports.db = new better_sqlite3_1.default(dbPath);
    let backupPath = null;
    // Snapshot an existing database before any schema DDL runs. SQLite's backup
    // API includes committed WAL data, unlike a plain file copy.
    if (existingDatabase) {
        const versionTable = exports.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_version'").get();
        const versionRow = versionTable
            ? exports.db.prepare('SELECT MAX(version) AS version FROM schema_version').get()
            : undefined;
        const currentVersion = Number(versionRow?.version || 0);
        if (currentVersion > CURRENT_SCHEMA_VERSION) {
            exports.db.close();
            throw new Error(`This database uses schema version ${currentVersion}, which is newer than this application supports (${CURRENT_SCHEMA_VERSION}). The database was left unchanged.`);
        }
        if (currentVersion < CURRENT_SCHEMA_VERSION) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            backupPath = path_1.default.join(userDataPath, `worshipresenter.pre-migration-v${currentVersion}-to-v${CURRENT_SCHEMA_VERSION}-${timestamp}.db`);
            try {
                await exports.db.backup(backupPath);
                console.info(`Created database migration backup: ${backupPath}`);
            }
            catch (error) {
                exports.db.close();
                const detail = error instanceof Error ? error.message : String(error);
                throw new Error(`Could not back up the existing database to ${backupPath}. Migration was stopped before schema changes. ${detail}`);
            }
        }
    }
    try {
        // Comprehensive schema (extensible)
        exports.db.exec(`
    CREATE TABLE IF NOT EXISTS songs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist TEXT,
      tempo INTEGER,
      key TEXT
    );
    CREATE TABLE IF NOT EXISTS song_sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      song_id INTEGER,
      type TEXT,
      content TEXT,
      order_num INTEGER,
      FOREIGN KEY(song_id) REFERENCES songs(id)
    );
    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      service_time TEXT
    );
    CREATE TABLE IF NOT EXISTS schedule_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER,
      item_type TEXT,
      content TEXT,
      order_num INTEGER,
      FOREIGN KEY(schedule_id) REFERENCES schedules(id)
    );
    CREATE TABLE IF NOT EXISTS bibles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      translation TEXT,
      name TEXT,
      language TEXT,
      path TEXT
    );
    CREATE TABLE IF NOT EXISTS verses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bible_id INTEGER,
      book TEXT,
      chapter INTEGER,
      verse INTEGER,
      text TEXT,
      FOREIGN KEY(bible_id) REFERENCES bibles(id)
    );
    CREATE TABLE IF NOT EXISTS themes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      background TEXT,
      text_style TEXT,
      backgroundImage TEXT,
      text_color TEXT,
      font_size INTEGER,
      settings_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS media_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT,
      type TEXT,
      name TEXT,
      thumbnail TEXT,
      duration INTEGER,
      folder_id INTEGER,
      FOREIGN KEY(folder_id) REFERENCES media_folders(id)
    );
    CREATE TABLE IF NOT EXISTS media_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      parent_id INTEGER,
      FOREIGN KEY(parent_id) REFERENCES media_folders(id)
    );
    CREATE TABLE IF NOT EXISTS show_projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS show_project_themes (
      project_id INTEGER PRIMARY KEY,
      theme_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_project_automation (
      project_id INTEGER PRIMARY KEY,
      config_json TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      order_num INTEGER NOT NULL DEFAULT 1,
      legacy_schedule_id INTEGER UNIQUE,
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_cues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlist_id INTEGER NOT NULL,
      cue_type TEXT NOT NULL,
      title TEXT NOT NULL,
      source_id INTEGER,
      content_json TEXT NOT NULL DEFAULT '{}',
      order_num INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      transition_json TEXT,
      actions_json TEXT NOT NULL DEFAULT '[]',
      legacy_schedule_item_id INTEGER UNIQUE,
      FOREIGN KEY(playlist_id) REFERENCES show_playlists(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_slides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      cue_id INTEGER,
      title TEXT NOT NULL DEFAULT '',
      canvas_json TEXT NOT NULL DEFAULT '{"width":1920,"height":1080}',
      transition_json TEXT,
      theme_json TEXT NOT NULL DEFAULT '{}',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      order_num INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE,
      FOREIGN KEY(cue_id) REFERENCES show_cues(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS show_layers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slide_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      visible INTEGER NOT NULL DEFAULT 1,
      locked INTEGER NOT NULL DEFAULT 0,
      opacity REAL NOT NULL DEFAULT 1,
      blend_mode TEXT NOT NULL DEFAULT 'normal',
      order_num INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY(slide_id) REFERENCES show_slides(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_elements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      layer_id INTEGER NOT NULL,
      element_type TEXT NOT NULL,
      name TEXT,
      x REAL NOT NULL DEFAULT 0,
      y REAL NOT NULL DEFAULT 0,
      width REAL NOT NULL DEFAULT 100,
      height REAL NOT NULL DEFAULT 100,
      rotation REAL NOT NULL DEFAULT 0,
      visible INTEGER NOT NULL DEFAULT 1,
      locked INTEGER NOT NULL DEFAULT 0,
      opacity REAL NOT NULL DEFAULT 1,
      content_json TEXT NOT NULL DEFAULT '{}',
      order_num INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY(layer_id) REFERENCES show_layers(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_outputs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'audience',
      display_id INTEGER,
      active INTEGER NOT NULL DEFAULT 1,
      settings_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS show_looks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      output_id INTEGER,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE,
      FOREIGN KEY(output_id) REFERENCES show_outputs(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS show_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      template_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_macros (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      actions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_timers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'countdown',
      duration_seconds INTEGER NOT NULL DEFAULT 300,
      active INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      deadline_at TEXT,
      settings_json TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_stage_layouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      output_id INTEGER,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE,
      FOREIGN KEY(output_id) REFERENCES show_outputs(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS show_project_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      before_json TEXT NOT NULL,
      after_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_project_history_state (
      project_id INTEGER PRIMARY KEY,
      cursor_id INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS show_shared_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      before_json TEXT NOT NULL,
      after_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS show_shared_history_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      cursor_id INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS scripture_collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS scripture_collection_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection_id INTEGER NOT NULL,
      book TEXT NOT NULL,
      chapter INTEGER NOT NULL,
      verse INTEGER NOT NULL,
      translation TEXT NOT NULL,
      text TEXT NOT NULL,
      secondary_translation TEXT NOT NULL DEFAULT '',
      secondary_text TEXT NOT NULL DEFAULT '',
      order_num INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY(collection_id) REFERENCES scripture_collections(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS live_scripture_sessions (
      id TEXT PRIMARY KEY,
      project_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      transcript_json TEXT NOT NULL DEFAULT '[]',
      matches_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(project_id) REFERENCES show_projects(id) ON DELETE CASCADE
    );
  `);
        // FTS5 virtual table for fast full-text verse search
        exports.db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS verses_fts USING fts5(
      text,
      content=verses,
      content_rowid=id
    );
  `);
        // Triggers to keep FTS table in sync
        exports.db.exec(`
    CREATE TRIGGER IF NOT EXISTS verses_ai AFTER INSERT ON verses BEGIN
      INSERT INTO verses_fts(rowid, text) VALUES (new.id, new.text);
    END;
    CREATE TRIGGER IF NOT EXISTS verses_ad AFTER DELETE ON verses BEGIN
      INSERT INTO verses_fts(verses_fts, rowid, text) VALUES('delete', old.id, old.text);
    END;
    CREATE TRIGGER IF NOT EXISTS verses_au AFTER UPDATE ON verses BEGIN
      INSERT INTO verses_fts(verses_fts, rowid, text) VALUES('delete', old.id, old.text);
      INSERT INTO verses_fts(rowid, text) VALUES (new.id, new.text);
    END;
  `);
        // Populate verses_fts if it is empty and verses exist
        try {
            const ftsCount = exports.db.prepare('SELECT COUNT(*) AS c FROM verses_fts').get()?.c || 0;
            const versesCount = exports.db.prepare('SELECT COUNT(*) AS c FROM verses').get()?.c || 0;
            if (ftsCount === 0 && versesCount > 0) {
                exports.db.exec('INSERT INTO verses_fts(rowid, text) SELECT id, text FROM verses');
            }
        }
        catch (e) {
            console.error('Error populating FTS index:', e);
        }
        // Performance indexes
        exports.db.exec(`
    CREATE INDEX IF NOT EXISTS idx_verses_book_chapter ON verses(book, chapter);
    CREATE INDEX IF NOT EXISTS idx_verses_bible_book_chapter ON verses(bible_id, book, chapter);
    CREATE INDEX IF NOT EXISTS idx_verses_bible_reference ON verses(bible_id, book, chapter, verse);
    CREATE INDEX IF NOT EXISTS idx_live_scripture_project ON live_scripture_sessions(project_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_song_sections_song_id ON song_sections(song_id);
    CREATE INDEX IF NOT EXISTS idx_schedule_items_schedule_id ON schedule_items(schedule_id, order_num);
    CREATE INDEX IF NOT EXISTS idx_media_assets_folder_type ON media_assets(folder_id, type);
    CREATE INDEX IF NOT EXISTS idx_scripture_collection_items_order ON scripture_collection_items(collection_id, order_num, id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_scripture_collection_items_unique ON scripture_collection_items(collection_id, book, chapter, verse, translation, secondary_translation);
  `);
        // Schema version tracking
        exports.db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
        // Schema migrations for existing databases. Keep ALTER TABLE operations in
        // one transaction so a failed upgrade cannot leave a half-applied column set.
        const migrateColumns = exports.db.transaction(() => {
            ensureColumn('themes', 'backgroundImage', 'TEXT');
            ensureColumn('show_elements', 'group_id', 'TEXT');
            ensureColumn('themes', 'text_color', 'TEXT');
            ensureColumn('themes', 'font_size', 'INTEGER');
            ensureColumn('themes', 'settings_json', "TEXT NOT NULL DEFAULT '{}'");
            ensureColumn('bibles', 'name', 'TEXT');
            ensureColumn('media_assets', 'name', 'TEXT');
            ensureColumn('media_assets', 'thumbnail', 'TEXT');
            ensureColumn('media_assets', 'folder_id', 'INTEGER');
            ensureColumn('media_assets', 'tags', "TEXT NOT NULL DEFAULT '[]'");
            ensureColumn('show_timers', 'started_at', 'TEXT');
        });
        migrateColumns();
        // Add the versioned project/show model while retaining the legacy tables and IDs.
        const latestSchemaRow = exports.db.prepare('SELECT MAX(version) AS version FROM schema_version').get();
        const latestSchemaVersion = Number(latestSchemaRow?.version || 0);
        if (latestSchemaVersion < 2) {
            const migrateShowModel = exports.db.transaction(() => {
                exports.db.prepare('INSERT OR IGNORE INTO show_projects (id, name) VALUES (1, ?)').run('Default Project');
                const schedules = exports.db.prepare('SELECT id, name FROM schedules ORDER BY id').all();
                if (!schedules.some((schedule) => schedule.id === 1)) {
                    exports.db.prepare('INSERT OR IGNORE INTO schedules (id, name, service_time) VALUES (1, ?, ?)').run('Default Service', '');
                    schedules.push({ id: 1, name: 'Default Service' });
                }
                const insertPlaylist = exports.db.prepare('INSERT OR IGNORE INTO show_playlists (project_id, name, order_num, legacy_schedule_id) VALUES (1, ?, ?, ?)');
                const getPlaylist = exports.db.prepare('SELECT id FROM show_playlists WHERE legacy_schedule_id = ?');
                const insertCue = exports.db.prepare(`
        INSERT OR IGNORE INTO show_cues
          (playlist_id, cue_type, title, content_json, order_num, legacy_schedule_item_id)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
                const getItems = exports.db.prepare('SELECT id, item_type, content, order_num FROM schedule_items WHERE schedule_id = ? ORDER BY order_num, id');
                schedules.forEach((schedule, scheduleIndex) => {
                    const playlistName = schedule.name?.trim() || (schedule.id === 1 ? 'Default Service' : `Service ${schedule.id}`);
                    insertPlaylist.run(playlistName, scheduleIndex + 1, schedule.id);
                    const playlist = getPlaylist.get(schedule.id);
                    if (!playlist)
                        return;
                    const items = getItems.all(schedule.id);
                    for (const item of items) {
                        const title = item.content || 'Untitled cue';
                        insertCue.run(playlist.id, item.item_type || 'other', title, JSON.stringify({ text: item.content || '' }), item.order_num || 1, item.id);
                    }
                });
                // Preserve any pre-existing orphan schedule items without rewriting their legacy rows.
                const fallbackPlaylist = getPlaylist.get(1);
                if (fallbackPlaylist) {
                    const orphanItems = exports.db.prepare(`
          SELECT si.id, si.item_type, si.content, si.order_num
          FROM schedule_items si
          LEFT JOIN schedules s ON s.id = si.schedule_id
          WHERE s.id IS NULL
          ORDER BY si.order_num, si.id
        `).all();
                    for (const item of orphanItems) {
                        insertCue.run(fallbackPlaylist.id, item.item_type || 'other', item.content || 'Untitled cue', JSON.stringify({ text: item.content || '' }), item.order_num || 1, item.id);
                    }
                }
                exports.db.prepare('INSERT OR IGNORE INTO show_outputs (id, name, role, active) VALUES (1, ?, ?, 1), (2, ?, ?, 1), (3, ?, ?, 0)')
                    .run('Audience Output', 'audience', 'Extended Output', 'stream', 'Stage Display', 'stage');
                exports.db.prepare('INSERT OR IGNORE INTO schema_version (version) VALUES (2)').run();
            });
            migrateShowModel();
        }
        if (latestSchemaVersion < CURRENT_SCHEMA_VERSION) {
            exports.db.prepare('INSERT OR IGNORE INTO schema_version (version) VALUES (?)').run(CURRENT_SCHEMA_VERSION);
        }
        exports.db.exec(`
    CREATE INDEX IF NOT EXISTS idx_show_playlists_project ON show_playlists(project_id, order_num);
    CREATE INDEX IF NOT EXISTS idx_show_cues_playlist ON show_cues(playlist_id, order_num);
    CREATE INDEX IF NOT EXISTS idx_show_slides_project_cue ON show_slides(project_id, cue_id, order_num);
    CREATE INDEX IF NOT EXISTS idx_show_layers_slide ON show_layers(slide_id, order_num);
    CREATE INDEX IF NOT EXISTS idx_show_elements_layer ON show_elements(layer_id, order_num);
    CREATE INDEX IF NOT EXISTS idx_show_looks_project ON show_looks(project_id, output_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_show_looks_project_output ON show_looks(project_id, output_id);
    CREATE INDEX IF NOT EXISTS idx_show_macros_project ON show_macros(project_id, name COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_show_timers_project ON show_timers(project_id, name COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_show_stage_layouts_project_output ON show_stage_layouts(project_id, output_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_show_stage_layouts_project_output_unique ON show_stage_layouts(project_id, output_id);
    CREATE INDEX IF NOT EXISTS idx_show_project_history_project ON show_project_history(project_id, id);
  `);
        // The KJV corpus is bundled so verse detection works offline without a publisher account.
        (0, bundledBible_1.ensureBundledBible)(exports.db);
        // Older builds inserted an empty NIV placeholder which looked installed. Do not remove real imports.
        exports.db.prepare("DELETE FROM bibles WHERE UPPER(translation) = 'NIV' AND path = '/osis/niv.osis' AND NOT EXISTS (SELECT 1 FROM verses WHERE bible_id = bibles.id)").run();
        // Ensure one default theme row exists for update flows
        try {
            const themeCount = exports.db.prepare('SELECT COUNT(*) AS c FROM themes').get()?.c || 0;
            if (themeCount === 0) {
                exports.db.prepare('INSERT INTO themes (name, background, text_style, backgroundImage, text_color, font_size) VALUES (?, ?, ?, ?, ?, ?)').run('Default', '#1a1a1a', 'bold', '', '#ffffff', 42);
            }
        }
        catch {
            // ignore
        }
    }
    catch (migrationError) {
        const detail = migrationError instanceof Error ? migrationError.message : String(migrationError);
        if (backupPath) {
            let rollbackError = null;
            try {
                if (exports.db.open)
                    exports.db.close();
                for (const suffix of ['-wal', '-shm']) {
                    const sidecarPath = `${dbPath}${suffix}`;
                    if (fs_1.default.existsSync(sidecarPath))
                        fs_1.default.rmSync(sidecarPath, { force: true });
                }
                fs_1.default.copyFileSync(backupPath, dbPath);
                exports.db = new better_sqlite3_1.default(dbPath);
                const quickCheck = exports.db.pragma('quick_check');
                if (!quickCheck.length || quickCheck.some((row) => row.quick_check !== 'ok'))
                    throw new Error('The restored database did not pass SQLite quick_check.');
                exports.db.close();
            }
            catch (error) {
                rollbackError = error instanceof Error ? error.message : String(error);
                try {
                    if (exports.db.open)
                        exports.db.close();
                }
                catch { /* retain the backup for manual recovery */ }
            }
            if (rollbackError)
                throw new Error(`Database migration failed: ${detail}. Automatic rollback also failed: ${rollbackError}. The pre-migration backup remains at ${backupPath}.`);
            throw new Error(`Database migration failed: ${detail}. The original database was restored from ${backupPath}; startup was stopped so the migration can be reviewed.`);
        }
        if (!existingDatabase) {
            try {
                if (exports.db.open)
                    exports.db.close();
                fs_1.default.rmSync(dbPath, { force: true });
                for (const suffix of ['-wal', '-shm'])
                    fs_1.default.rmSync(`${dbPath}${suffix}`, { force: true });
            }
            catch { /* there was no pre-existing user data to recover */ }
            throw new Error(`New database initialization failed: ${detail}. The incomplete empty database was removed.`);
        }
        try {
            if (exports.db.open)
                exports.db.close();
        }
        catch { /* preserve the current-version database file */ }
        throw new Error(`Database initialization failed: ${detail}. The existing database was left in place; no migration backup was created because no schema upgrade was pending.`);
    }
}
