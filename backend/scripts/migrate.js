// Creates the database when needed, applies sql/001_init.sql on an empty
// database, adds columns this code requires on a database that already
// has tables, then applies later sql/NNN_*.sql files that are not recorded.
// Later files must be safe to run again (CREATE TABLE IF NOT EXISTS, and so on).
// Usage: npm run db:init
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { databaseConfig } = require('../src/config/env');

const db = databaseConfig();
const dbName = db.database;
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error('DB_NAME may contain only letters, numbers, and underscores.');
  process.exit(1);
}

function statements(sql) {
  return sql
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
}

async function hasTable(conn, name) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [name]
  );
  return rows.length > 0;
}

async function hasColumn(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
}

async function addColumn(conn, table, column, definition) {
  if (!(await hasTable(conn, table))) return;
  if (await hasColumn(conn, table, column)) return;
  await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  console.log(`Added ${table}.${column}`);
}

async function hasIndex(conn, table, indexName) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [table, indexName]
  );
  return rows.length > 0;
}

async function applied(conn, id) {
  const [rows] = await conn.query('SELECT id FROM schema_migrations WHERE id = ?', [id]);
  return rows.length > 0;
}

async function mark(conn, id) {
  await conn.query('INSERT IGNORE INTO schema_migrations (id) VALUES (?)', [id]);
}

async function patchExisting(conn) {
  if (await hasTable(conn, 'users') && !(await hasColumn(conn, 'users', 'token_version'))) {
    await conn.query('ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0');
    console.log('Added users.token_version');
  }

  if (!(await hasTable(conn, 'attendance_sessions'))) return;

  if (!(await hasColumn(conn, 'attendance_sessions', 'token_ttl_seconds'))) {
    await conn.query('ALTER TABLE attendance_sessions ADD COLUMN token_ttl_seconds INT NOT NULL DEFAULT 30');
    console.log('Added attendance_sessions.token_ttl_seconds');
  } else {
    await conn.query(
      'UPDATE attendance_sessions SET token_ttl_seconds = 30 WHERE token_ttl_seconds IS NULL OR token_ttl_seconds = 0'
    );
    await conn.query('ALTER TABLE attendance_sessions MODIFY token_ttl_seconds INT NOT NULL DEFAULT 30');
  }

  if (!(await hasColumn(conn, 'attendance_sessions', 'late_after_minutes'))) {
    await conn.query('ALTER TABLE attendance_sessions ADD COLUMN late_after_minutes INT NOT NULL DEFAULT 15');
    console.log('Added attendance_sessions.late_after_minutes');
  } else {
    await conn.query(
      'UPDATE attendance_sessions SET late_after_minutes = 15 WHERE late_after_minutes IS NULL'
    );
    await conn.query('ALTER TABLE attendance_sessions MODIFY late_after_minutes INT NOT NULL DEFAULT 15');
  }
}

// Columns added after the first release. Each check is safe to repeat.
async function patchFeatures(conn) {
  await addColumn(conn, 'course_offerings', 'absence_limit_pct', 'INT NULL');
  await addColumn(conn, 'attendance_sessions', 'latitude', 'DECIMAL(9,6) NULL');
  await addColumn(conn, 'attendance_sessions', 'longitude', 'DECIMAL(9,6) NULL');
  await addColumn(conn, 'attendance_sessions', 'accuracy_m', 'DECIMAL(8,1) NULL');
  await addColumn(conn, 'attendance_sessions', 'radius_m', 'INT NULL');
  await addColumn(conn, 'attendance_sessions', 'indoor_mode', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumn(conn, 'qr_attendance_sessions', 'beacon_token', 'VARCHAR(16) NULL');
  await addColumn(conn, 'attendance_records', 'verify_method', 'VARCHAR(16) NULL');
  await addColumn(conn, 'attendance_records', 'beacon_rssi', 'SMALLINT NULL');
  await addColumn(conn, 'attendance_sessions', 'auto_close_at', 'DATETIME NULL');
  await addColumn(conn, 'attendance_records', 'photo', 'MEDIUMBLOB NULL');
  await addColumn(conn, 'attendance_records', 'photo_mime', 'VARCHAR(40) NULL');
  await addColumn(conn, 'attendance_records', 'latitude', 'DECIMAL(9,6) NULL');
  await addColumn(conn, 'attendance_records', 'longitude', 'DECIMAL(9,6) NULL');
  await addColumn(conn, 'attendance_records', 'accuracy_m', 'DECIMAL(8,1) NULL');
  await addColumn(conn, 'attendance_records', 'distance_m', 'DECIMAL(8,1) NULL');
  await addColumn(conn, 'attendance_records', 'device_id', 'VARCHAR(128) NULL');
  await addColumn(conn, 'attendance_records', 'device_signals', 'VARCHAR(128) NULL');
  await addColumn(conn, 'attendance_records', 'marked_by', 'INT NULL');
  await addColumn(conn, 'enrollments', 'approval', "ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved'");
  await addColumn(conn, 'chat_messages', 'payload_json', 'TEXT NULL');
  await addColumn(conn, 'offering_meetings', 'room_id', 'INT NULL');
  const [[roleCol]] = await conn.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`
  );
  if (roleCol && !String(roleCol.t).includes('advisor')) {
    await conn.query("ALTER TABLE users MODIFY role ENUM('student','instructor','admin','advisor') NOT NULL");
    console.log('Added users.role advisor');
  }
  if (await hasTable(conn, 'attendance_records') && !(await hasIndex(conn, 'attendance_records', 'idx_records_device'))) {
    await conn.query('ALTER TABLE attendance_records ADD KEY idx_records_device (session_id, device_id)');
    console.log('Added attendance_records.idx_records_device');
  }
}

// Columns and roles added with the ACU feature set. Safe to repeat.
async function patchAcu(conn) {
  await addColumn(conn, 'departments', 'faculty_id', 'INT NULL');
  await addColumn(conn, 'students', 'program_id', 'INT NULL');
  await addColumn(conn, 'students', 'minor_program_id', 'INT NULL');
  await addColumn(conn, 'semesters', 'drop_end', 'DATE NULL');
  await addColumn(conn, 'courses', 'grade_weights', 'VARCHAR(200) NULL');
  await addColumn(conn, 'enrollments', 'deprived', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumn(conn, 'students', 'phone', 'VARCHAR(40) NULL');
  await addColumn(conn, 'students', 'national_id', 'VARCHAR(40) NULL');
  const [[roleCol]] = await conn.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`
  );
  if (roleCol && (!String(roleCol.t).includes("'affairs'") || !String(roleCol.t).includes("'management'"))) {
    await conn.query(
      "ALTER TABLE users MODIFY role ENUM('student','instructor','admin','advisor','affairs','management') NOT NULL"
    );
    console.log('Added users.role affairs and management');
  }
}

(async () => {
  const server = await mysql.createConnection({
    host: db.host,
    user: db.user,
    password: db.password,
    multipleStatements: true,
  });
  await server.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await server.end();

  const conn = await mysql.createConnection({
    host: db.host,
    user: db.user,
    password: db.password,
    database: dbName,
    multipleStatements: true,
  });

  await conn.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(64) PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`
  );

  const usersExist = await hasTable(conn, 'users');
  if (!usersExist) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', '001_init.sql'), 'utf8');
    for (const statement of statements(sql)) await conn.query(statement);
    await mark(conn, '001_init');
    console.log('Applied sql/001_init.sql');
  } else if (!(await applied(conn, '001_init'))) {
    await mark(conn, '001_init');
    console.log('Tables already exist. Recorded 001_init without recreating them.');
  } else {
    console.log('001_init already recorded.');
  }

  await patchExisting(conn);
  await patchFeatures(conn);
  await mark(conn, '002_token_and_attendance_defaults');

  const sqlDir = path.join(__dirname, '..', 'sql');
  const later = fs
    .readdirSync(sqlDir)
    .filter((name) => /^\d{3}_.+\.sql$/.test(name) && name !== '001_init.sql')
    .sort();
  for (const filename of later) {
    const id = filename.replace(/\.sql$/, '');
    if (await applied(conn, id)) {
      console.log(`${id} already recorded.`);
      continue;
    }
    const sql = fs.readFileSync(path.join(sqlDir, filename), 'utf8');
    for (const statement of statements(sql)) await conn.query(statement);
    await mark(conn, id);
    console.log(`Applied sql/${filename}`);
  }

  await addColumn(conn, 'chat_messages', 'payload_json', 'TEXT NULL');
  await addColumn(conn, 'assignment_submissions', 'stored_name', 'VARCHAR(80) NULL');
  await addColumn(conn, 'lecture_materials', 'stored_name', 'VARCHAR(80) NULL');
  await addColumn(conn, 'admission_documents', 'stored_name', 'VARCHAR(80) NULL');
  await patchAcu(conn);

  console.log(`Database \`${dbName}\` is ready.`);
  await conn.end();
})().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
