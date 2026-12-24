import { closeDb, getDbInfo, initDb, privilegedQuery } from './db';

async function main() {
  const info = await getDbInfo();
  console.log(`[db:migrate] mode: ${info.mode} (${info.target})`);
  await initDb();
  const tableRows = await privilegedQuery<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
  );
  const tables = tableRows.map((row) => row.table_name);
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const quoted = `"${table.replace(/"/g, '""')}"`;
    const rows = await privilegedQuery(`select count(*)::int as n from public.${quoted}`);
    counts[table] = Number(rows[0]?.n) || 0;
  }
  console.log(`[db:migrate] migration applied.`);
  console.log(`[db:migrate] tables (${tables.length}): ${tables.join(', ')}`);
  console.log(`[db:migrate] rows: ${JSON.stringify(counts)}`);
  await closeDb();
}

main().catch((err) => {
  console.error('[db:migrate] failed:', err?.message || err);
  process.exitCode = 1;
});
