/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/**
 * Times one web app import of approved translations for the HL-1094 trigger-cost spike, through
 * `ProjectTranslationService.importApprovedTranslationsFromEntries`. Run by the orchestrator in
 * tools/spikes/sync-changes. Throwaway.
 */
import { writeFileSync } from "node:fs";

import { drizzle } from "drizzle-orm/node-postgres";

import * as schema from "@/lib/database/schema";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const database = drizzle(requireEnv("DATABASE_URL"), { schema });
const rows = Number(requireEnv("SPIKE_SYNC_ROWS"));
const entries: Record<string, string> = {};
for (let i = 1; i <= rows; i++) {
  entries[`key_${i}`] = `Importé ${i}`;
}

const service = new ProjectTranslationService(database);
const start = performance.now();
const counts = await service.importApprovedTranslationsFromEntries({
  organizationId: requireEnv("SPIKE_SYNC_ORG"),
  projectId: requireEnv("SPIKE_SYNC_PROJECT"),
  sourcePath: "en.json",
  targetLocale: "de",
  entries,
});
const elapsedMicros = Math.round((performance.now() - start) * 1000);
if (counts.imported !== rows) {
  throw new Error(`imported ${counts.imported} of ${rows}`);
}
writeFileSync(requireEnv("SPIKE_SYNC_REPORT"), String(elapsedMicros));
await database.$client.end();
