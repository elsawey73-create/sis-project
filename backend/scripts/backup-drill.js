// Proves a logical backup can be restored on the local MySQL server.
// Refuses production and any host that is not localhost. Does not read or
// write the application database, and does not print credentials.
// Usage, from backend/: node scripts/backup-drill.js
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing the backup drill while NODE_ENV=production.');
  process.exit(1);
}

const mysql = require('mysql2/promise');
const { databaseConfig } = require('../src/config/env');

const config = databaseConfig();
const host = String(config.host || '');
if (host !== 'localhost' && host !== '127.0.0.1') {
  console.error('Refusing the backup drill because DB_HOST is not local.');
  process.exit(1);
}

const drill = 'unidex_backup_drill';
if (!/^[A-Za-z0-9_]+$/.test(drill)) process.exit(1);

function statements(sql) {
  return sql
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
}

(async () => {
  const admin = await mysql.createConnection({
    host: config.host,
    user: config.user,
    password: config.password,
    multipleStatements: false,
  });
  try {
    await admin.query(`DROP DATABASE IF EXISTS \`${drill}\``);
    await admin.query(`CREATE DATABASE \`${drill}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await admin.query(`USE \`${drill}\``);
    await admin.query('CREATE TABLE probe (id INT PRIMARY KEY, note VARCHAR(40) NOT NULL)');
    await admin.query('INSERT INTO probe (id, note) VALUES (1, ?)', ['backup-drill']);

    const [createRows] = await admin.query('SHOW CREATE TABLE probe');
    const createSql = createRows[0]['Create Table'];
    const [dataRows] = await admin.query('SELECT id, note FROM probe ORDER BY id');
    const backup = [
      `CREATE DATABASE IF NOT EXISTS \`${drill}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      `USE \`${drill}\``,
      'DROP TABLE IF EXISTS probe',
      createSql,
      ...dataRows.map((row) => `INSERT INTO probe (id, note) VALUES (${Number(row.id)}, '${String(row.note).replace(/'/g, "''")}')`),
    ].join(';\n') + ';\n';

    await admin.query(`DROP DATABASE IF EXISTS \`${drill}\``);
    const [gone] = await admin.query(
      'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?',
      [drill]
    );
    if (gone.length) throw new Error('drill database still exists after drop');

    for (const statement of statements(backup)) {
      await admin.query(statement);
    }
    await admin.query(`USE \`${drill}\``);
    const [restored] = await admin.query('SELECT note FROM probe WHERE id = 1');
    if (!restored[0] || restored[0].note !== 'backup-drill') {
      throw new Error('restored row did not match');
    }
    console.log(`backup drill restored 1 row in ${drill} on local MySQL, then removed the drill database`);
  } finally {
    try { await admin.query(`DROP DATABASE IF EXISTS \`${drill}\``); } catch { /* already gone */ }
    await admin.end();
  }
})().catch((err) => {
  console.error(err.message || 'backup drill failed');
  process.exit(1);
});
