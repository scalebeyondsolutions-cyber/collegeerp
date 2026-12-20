import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
const rootSchema = await readFile(new URL("../db.sql", import.meta.url), "utf8");
const migration = await readFile(new URL("../database/upgrade-certificate-pages.sql", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("certificate pages are seeded in both fresh schemas and the existing-install migration", () => {
  const slugs = [
    "certificate-templates", "bonofied-certificate", "income-certificate",
    "transfer-certificate", "conduct-certificate",
  ];
  assert.equal(schema, rootSchema);
  assert.match(schema, /'Certificates', 'certificates'/);
  assert.match(migration, /VALUES \('Certificates', 'certificates'/);
  for (const slug of slugs) {
    assert.ok(schema.includes(`'${slug}'`), `fresh schema is missing ${slug}`);
    assert.ok(migration.includes(`'${slug}'`), `migration is missing ${slug}`);
  }
});

test("the timetable navigation renders the declared timetable page component", () => {
  assert.match(app, /function TimetableEntriesPage\(\)/);
  assert.match(app, /activePage === "time-table-entry"\) content = <TimetableEntriesPage \/>/);
  assert.doesNotMatch(app, /content = <TimeTableEntriesPage \/>/);
});
