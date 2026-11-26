import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dbFile = process.env.DB_FILE || './data/platform.db';
const dir = path.dirname(dbFile);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

export const db = new Database(dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS engineers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT DEFAULT 'engineer'
);

CREATE TABLE IF NOT EXISTS raw_emails (
  id TEXT PRIMARY KEY,
  from_address TEXT NOT NULL,
  subject TEXT,
  body_text TEXT,
  received_at TEXT DEFAULT (datetime('now')),
  parsed INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  raw_email_id TEXT REFERENCES raw_emails(id),
  customer_email TEXT NOT NULL,
  title TEXT,
  parsed_summary TEXT,          -- JSON
  status TEXT NOT NULL DEFAULT 'NEW',
  assigned_engineer_id TEXT REFERENCES engineers(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deployment_specs (
  id TEXT PRIMARY KEY,
  request_id TEXT REFERENCES requests(id),
  version INTEGER NOT NULL DEFAULT 1,
  nodes TEXT NOT NULL,          -- JSON
  edges TEXT NOT NULL,          -- JSON
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  request_id TEXT REFERENCES requests(id),
  spec_id TEXT REFERENCES deployment_specs(id),
  driver TEXT NOT NULL DEFAULT 'docker',
  network_name TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  started_at TEXT,
  finished_at TEXT,
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS deployment_resources (
  id TEXT PRIMARY KEY,
  deployment_id TEXT REFERENCES deployments(id),
  node_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  external_id TEXT,
  name TEXT,
  image TEXT,
  status TEXT DEFAULT 'CREATED',
  ports TEXT,
  env TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deployment_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deployment_id TEXT REFERENCES deployments(id),
  resource_id TEXT,
  stream TEXT,
  message TEXT,
  timestamp TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_trail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  engineer_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

export default db;
