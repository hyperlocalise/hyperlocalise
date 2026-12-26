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
 * The web app writer of the HL-1098 concurrent-writer test: Drizzle upserts through the same
 * `writeProjectTranslations` wrapper the app uses. Run by the orchestrator in
 * apps/go-svc/internal/synclog (TestConcurrentWritersAcrossCodebases).
 */
import { writeFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";

import * as schema from "@/lib/database/schema";
import {
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  writeProjectTranslations,
} from "@/lib/projects/translations/project-translation-revisions";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const FOREIGN_KEY_VIOLATION = "23503";

const database = drizzle(requireEnv("DATABASE_URL"), { schema });
const organizationId = requireEnv("SYNC_LOG_ORG");
const projectId = requireEnv("SYNC_LOG_PROJECT");
const keys = requireEnv("SYNC_LOG_KEYS").split(",");
const writes = Number(requireEnv("SYNC_LOG_WRITES"));
const locales = ["fr", "de"];

let saved = 0;
for (let i = 0; i < writes; i++) {
  const keyId = keys[Math.floor(Math.random() * keys.length)];
  // Every third write covers both locales, so one transaction logs two changes.
  const targetLocales = i % 3 === 0 ? locales : [locales[i % 2]];
  try {
    await writeProjectTranslations(
      database,
      {
        organizationId,
        translationKeyIds: [keyId],
        targetLocales,
        actor: { actorKind: "system" },
      },
      async (tx, before) => {
        const rows = await tx
          .insert(schema.projectTranslations)
          .values(
            targetLocales.map((targetLocale) => ({
              organizationId,
              projectId,
              translationKeyId: keyId,
              targetLocale,
              text: `drizzle ${i}`,
              status: "draft" as const,
              provenance: "translation_job" as const,
              origin: "machine" as const,
            })),
          )
          .onConflictDoUpdate({
            target: [
              schema.projectTranslations.translationKeyId,
              schema.projectTranslations.targetLocale,
            ],
            set: {
              text: sql`excluded.text`,
              status: sql`excluded.status`,
              provenance: sql`excluded.provenance`,
              origin: sql`excluded.origin`,
              updatedAt: sql`now()`,
            },
          })
          .returning(projectTranslationRevisionColumns);
        await recordProjectTranslationRevisions(tx, { before, saved: rows });
        saved += rows.length;
      },
    );
  } catch (error) {
    // The public API writer deleted this key between our lock and our insert.
    const code = (error as { cause?: { code?: string } }).cause?.code;
    if (code !== FOREIGN_KEY_VIOLATION) throw error;
  }
}
writeFileSync(requireEnv("SYNC_LOG_REPORT"), String(saved));
await database.$client.end();
