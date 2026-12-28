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
import { and, eq } from "drizzle-orm";

import {
  dictionaryHiddenFromAiSql,
  glossaryHiddenFromAiSql,
  guidelineHiddenFromAiSql,
  memoryHiddenFromAiSql,
  projectAiOffSql,
} from "@/lib/ai/ai-policy";
import { db, schema } from "@/lib/database/client";

import type { HiddenFromAi } from "./workspace-tool";

const idsOf = (rows: { id: string }[]): ReadonlySet<string> => new Set(rows.map(({ id }) => id));

/**
 * What an MCP client may not read, because AI is switched off for it. These tools call go-svc as
 * the person, and go-svc does not know that a model reads the answer, so the tools check here.
 */
export function createHiddenFromAi(organizationId: string): HiddenFromAi {
  const { projects, glossaries, memories, spellcheckDictionaries, guidelineDocuments } = schema;
  return {
    projects: async () =>
      idsOf(
        await db
          .select({ id: projects.id })
          .from(projects)
          .where(and(eq(projects.organizationId, organizationId), projectAiOffSql(projects.id))),
      ),
    glossaries: async () =>
      idsOf(
        await db
          .select({ id: glossaries.id })
          .from(glossaries)
          .where(and(eq(glossaries.organizationId, organizationId), glossaryHiddenFromAiSql())),
      ),
    memories: async () =>
      idsOf(
        await db
          .select({ id: memories.id })
          .from(memories)
          .where(and(eq(memories.organizationId, organizationId), memoryHiddenFromAiSql())),
      ),
    dictionaries: async () =>
      idsOf(
        await db
          .select({ id: spellcheckDictionaries.id })
          .from(spellcheckDictionaries)
          .where(
            and(
              eq(spellcheckDictionaries.organizationId, organizationId),
              dictionaryHiddenFromAiSql(),
            ),
          ),
      ),
    guidelines: async () =>
      idsOf(
        await db
          .select({ id: guidelineDocuments.id })
          .from(guidelineDocuments)
          .where(
            and(eq(guidelineDocuments.organizationId, organizationId), guidelineHiddenFromAiSql()),
          ),
      ),
  };
}
