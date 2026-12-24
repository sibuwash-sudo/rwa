#!/usr/bin/env node
// Emits INSERT statements for the InstaRWA demo seed, using the app's own
// seedState()/mappers (lib/db.js) so ids match what the client expects.
// Usage: node scripts/seed-sql.mjs > seed.sql
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

// lib/*.js are ESM but the repo package.json is CJS — stage copies as .mjs.
mkdirSync(".seedgen", { recursive: true });
const stage = (src, dst, rewrites = []) => {
  let t = readFileSync(src, "utf8");
  for (const [a, b] of rewrites) t = t.split(a).join(b);
  writeFileSync(dst, t);
};
stage("lib/store.js", ".seedgen/store.mjs");
stage("lib/supabase.js", ".seedgen/supabase.mjs");
stage("lib/db.js", ".seedgen/db.mjs", [
  ['from "./supabase"', 'from "./supabase.mjs"'],
  ['from "./store"', 'from "./store.mjs"'],
]);

const { seedRows } = await import(pathToFileURL(".seedgen/db.mjs").href);

const esc = (v) =>
  v === null || v === undefined
    ? "NULL"
    : typeof v === "number"
      ? String(v)
      : `'${String(v).replace(/'/g, "''")}'`;

const rows = seedRows();
const parts = [];
for (const [table, list] of Object.entries(rows)) {
  if (!list.length) continue;
  const cols = Object.keys(list[0]);
  const values = list
    .map((r) => `(${cols.map((c) => esc(r[c])).join(", ")})`)
    .join(",\n  ");
  parts.push(
    `INSERT INTO ${table} (${cols.join(", ")}) VALUES\n  ${values}\n  ON CONFLICT (id) DO NOTHING;`,
  );
}
const sql = parts.join("\n");
writeFileSync(".seedgen/seed.sql", sql);
process.stdout.write(sql + "\n");
console.error(`-- wrote .seedgen/seed.sql (${sql.length} chars, ${Object.entries(rows).map(([t, l]) => `${t}:${l.length}`).join(" ")})`);
