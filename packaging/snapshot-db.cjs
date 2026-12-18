const { DatabaseSync } = require('node:sqlite');
const [source, target] = process.argv.slice(2);
if (!source || !target) throw new Error('Uso: snapshot-db.cjs ORIGEN DESTINO');
const db = new DatabaseSync(source, { readOnly: true });
try { db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`); }
finally { db.close(); }
