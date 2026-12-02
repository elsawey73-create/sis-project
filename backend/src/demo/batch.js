async function insertRows(db, table, columns, rows, chunkSize = 400) {
  if (!rows.length) return;
  const rowSql = `(${columns.map(() => '?').join(',')})`;
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const slice = rows.slice(offset, offset + chunkSize);
    const sql = `INSERT INTO \`${table}\` (${columns.map((column) => `\`${column}\``).join(',')}) VALUES ${slice.map(() => rowSql).join(',')}`;
    const params = [];
    for (const row of slice) {
      for (const column of columns) {
        const value = row[column];
        params.push(value === undefined ? null : value);
      }
    }
    await db.query(sql, params);
  }
}

async function selectMap(db, sql, params, key, value) {
  const [rows] = await db.query(sql, params);
  const map = new Map();
  for (const row of rows) map.set(row[key], row[value]);
  return map;
}

module.exports = { insertRows, selectMap };
