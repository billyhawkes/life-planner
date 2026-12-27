CREATE TABLE projects (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo', archived INTEGER NOT NULL DEFAULT 0,
  goal_type TEXT NOT NULL DEFAULT 'minimum', goal_minutes INTEGER NOT NULL DEFAULT 0,
  weekly_goal_minutes INTEGER NOT NULL DEFAULT 0, color TEXT NOT NULL DEFAULT '#327b68',
  icon TEXT NOT NULL DEFAULT 'folder-open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL, date TEXT, type TEXT, project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX tasks_project ON tasks(project_id);
CREATE TABLE time_blocks (
  id TEXT PRIMARY KEY, label_id TEXT REFERENCES projects(id), task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  start_time TEXT NOT NULL, end_time TEXT, notes TEXT NOT NULL DEFAULT '',
  CHECK (label_id IS NULL OR task_id IS NULL), CHECK (end_time IS NULL OR end_time > start_time)
);
CREATE UNIQUE INDEX one_timer ON time_blocks((1)) WHERE end_time IS NULL;
CREATE INDEX block_start ON time_blocks(start_time);
CREATE TABLE habits (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, start_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE habit_completions (
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  date TEXT NOT NULL, completed INTEGER NOT NULL, PRIMARY KEY (habit_id, date)
);
CREATE TABLE workouts (
  id TEXT PRIMARY KEY, activity_type TEXT NOT NULL, status TEXT NOT NULL,
  start_date TEXT NOT NULL, end_date TEXT NOT NULL, duration_minutes REAL NOT NULL,
  source_name TEXT NOT NULL, indoor INTEGER NOT NULL, distance_kilometres REAL,
  active_energy_kilocalories REAL, heart_rate_average REAL, heart_rate_minimum REAL,
  heart_rate_maximum REAL, notes TEXT, imported INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX workout_start ON workouts(start_date);
CREATE TABLE budget_accounts (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, notes TEXT, url TEXT, logo_asset_id TEXT
);
CREATE UNIQUE INDEX account_name ON budget_accounts(lower(name));
CREATE TABLE budget_transactions (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES budget_accounts(id) ON DELETE CASCADE,
  posted_date TEXT NOT NULL, description TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents <> 0),
  type TEXT NOT NULL, categories TEXT NOT NULL CHECK (json_valid(categories))
);
CREATE INDEX transactions_account ON budget_transactions(account_id);
CREATE TABLE budget_receipts (id TEXT PRIMARY KEY, result TEXT NOT NULL);
CREATE TABLE assets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, mime_type TEXT NOT NULL, byte_size INTEGER NOT NULL,
  checksum TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE revisions (scope TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK(version >= 0));
