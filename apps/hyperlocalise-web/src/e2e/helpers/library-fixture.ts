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
import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import type { EmulatorIdentity } from "./emulator-identity";

/** Imports finish on the interchange workers. The first run waits for its container to start. */
export const IMPORT_WORK = { timeout: 120_000, interval: 1_000 };

/** A glossary's concepts, by primary term, each with its terms as `locale: term`. */
export type GlossaryContent = Record<string, Record<string, string>>;

/** The workspace and user rows of a person. They must have signed in once. */
export async function localIds(identity: EmulatorIdentity) {
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, identity.organizationSlug))
    .limit(1);
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, identity.workosUserId))
    .limit(1);
  if (!organization || !user) {
    throw new Error(`E2E workspace or user not found for ${identity.organizationSlug}`);
  }
  return { organizationId: organization.id, userId: user.id };
}

/** Adds a native glossary with these concepts. Pass a team to make it a team glossary. */
export async function seedGlossary(
  organizationId: string,
  input: {
    name?: string;
    sourceLocale?: string;
    localeCoverage?: string[];
    concepts?: GlossaryContent;
    teamId?: string;
  } = {},
) {
  const [glossary] = await db
    .insert(schema.glossaries)
    .values({
      organizationId,
      name: input.name ?? `E2E glossary ${randomUUID().slice(0, 8)}`,
      sourceLocale: input.sourceLocale ?? "en-US",
      localeCoverage: input.localeCoverage ?? ["fr-FR"],
      ...(input.teamId ? { controlLevel: "team" as const, teamId: input.teamId } : {}),
    })
    .returning({ id: schema.glossaries.id, name: schema.glossaries.name });
  for (const [primaryTerm, terms] of Object.entries(input.concepts ?? {})) {
    const [concept] = await db
      .insert(schema.glossaryConcepts)
      .values({ glossaryId: glossary!.id, primaryTerm })
      .returning({ id: schema.glossaryConcepts.id });
    await db.insert(schema.glossaryTerms).values(
      Object.entries(terms).map(([locale, term]) => ({
        glossaryId: glossary!.id,
        conceptId: concept!.id,
        locale,
        term,
        sourceTerm: term,
        targetTerm: term,
      })),
    );
  }
  return glossary!;
}

/**
 * What a glossary holds now, in the shape `seedGlossary` takes. A concept with two terms in one
 * locale lists them as `locale` and `locale#2`, in the order they were added.
 */
export async function readGlossary(glossaryId: string): Promise<GlossaryContent> {
  const rows = await db
    .select({
      primaryTerm: schema.glossaryConcepts.primaryTerm,
      locale: schema.glossaryTerms.locale,
      term: schema.glossaryTerms.term,
    })
    .from(schema.glossaryConcepts)
    .innerJoin(
      schema.glossaryTerms,
      and(
        eq(schema.glossaryTerms.conceptId, schema.glossaryConcepts.id),
        isNull(schema.glossaryTerms.archivedAt),
      ),
    )
    .where(
      and(
        eq(schema.glossaryConcepts.glossaryId, glossaryId),
        isNull(schema.glossaryConcepts.archivedAt),
      ),
    )
    .orderBy(asc(schema.glossaryTerms.createdAt), asc(schema.glossaryTerms.term));
  const content: GlossaryContent = {};
  for (const { primaryTerm, locale, term } of rows) {
    const terms = (content[primaryTerm] ??= {});
    let key = locale ?? "";
    for (let copy = 2; key in terms; copy += 1) {
      key = `${locale}#${copy}`;
    }
    terms[key] = term ?? "";
  }
  return content;
}

/** Waits for a glossary import to end, completed or failed, and returns its run. */
export async function waitForGlossaryImport(runId: string) {
  return vi.waitFor(async () => {
    const [run] = await db
      .select({
        status: schema.glossaryImportRuns.status,
        mode: schema.glossaryImportRuns.mode,
        errorCode: schema.glossaryImportRuns.errorCode,
        errorMessage: schema.glossaryImportRuns.errorMessage,
      })
      .from(schema.glossaryImportRuns)
      .where(eq(schema.glossaryImportRuns.id, runId));
    expect(run?.status).toMatch(/^(completed|failed)$/);
    return run!;
  }, IMPORT_WORK);
}

/** Adds a native translation memory with no entries. */
export async function seedMemory(organizationId: string, name?: string) {
  const [memory] = await db
    .insert(schema.memories)
    .values({ organizationId, name: name ?? `E2E memory ${randomUUID().slice(0, 8)}` })
    .returning({ id: schema.memories.id, name: schema.memories.name });
  return memory!;
}

/** Adds approved entries, translation by source text, from English to French. */
export async function seedMemoryEntries(memoryId: string, entries: Record<string, string>) {
  await db.insert(schema.memoryEntries).values(
    Object.entries(entries).map(([sourceText, targetText]) => ({
      memoryId,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText,
      normalizedSourceText: normalizeTranslationMemorySourceText(sourceText),
      targetText,
    })),
  );
}

/** Attaches a memory to a project, read-only unless `writable`. */
export async function attachMemory(
  project: { organizationId: string; projectId: string },
  memoryId: string,
  { writable = false } = {},
) {
  await db.insert(schema.projectMemories).values({
    organizationId: project.organizationId,
    projectId: project.projectId,
    memoryId,
    writable,
  });
}

/** Whether a project writes to a memory, or `undefined` when the memory is not attached. */
export async function readMemoryWritable(projectId: string, memoryId: string) {
  const [attachment] = await db
    .select({ writable: schema.projectMemories.writable })
    .from(schema.projectMemories)
    .where(
      and(
        eq(schema.projectMemories.projectId, projectId),
        eq(schema.projectMemories.memoryId, memoryId),
      ),
    );
  return attachment?.writable;
}

/** A memory's entries as `source → target (review status)`, sorted. */
export async function readMemoryEntries(memoryId: string) {
  const rows = await db
    .select({
      sourceLocale: schema.memoryEntries.sourceLocale,
      targetLocale: schema.memoryEntries.targetLocale,
      sourceText: schema.memoryEntries.sourceText,
      targetText: schema.memoryEntries.targetText,
      reviewStatus: schema.memoryEntries.reviewStatus,
    })
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId));
  return rows
    .map(
      (row) =>
        `${row.sourceLocale}>${row.targetLocale}: ${row.sourceText} → ${row.targetText} (${row.reviewStatus})`,
    )
    .sort();
}

/** Waits for a memory import attempt to reach one of these statuses, and returns it. */
export async function waitForMemoryImport(attemptId: string, statuses: readonly string[]) {
  return vi.waitFor(async () => {
    const [attempt] = await db
      .select({
        status: schema.memoryImportAttempts.status,
        failureCode: schema.memoryImportAttempts.failureCode,
      })
      .from(schema.memoryImportAttempts)
      .where(eq(schema.memoryImportAttempts.id, attemptId));
    expect(statuses).toContain(attempt?.status);
    return attempt!;
  }, IMPORT_WORK);
}

/** Adds a team to a workspace. */
export async function createTeam(organizationId: string, name: string) {
  const [team] = await db
    .insert(schema.teams)
    .values({ organizationId, slug: `e2e-${randomUUID().slice(0, 8)}`, name })
    .returning({ id: schema.teams.id });
  return team!.id;
}

/** Makes this team the person's only team. They must have signed in once. */
export async function moveToTeam(userId: string, teamId: string) {
  await db.delete(schema.teamMemberships).where(eq(schema.teamMemberships.userId, userId));
  await db.insert(schema.teamMemberships).values({ teamId, userId, role: "member" });
}

/** Moves a project into a team. */
export async function setProjectTeam(projectId: string, teamId: string) {
  await db.update(schema.projects).set({ teamId }).where(eq(schema.projects.id, projectId));
}

/** A CSV file for a file input. */
export function csvFile(name: string, rows: readonly string[]) {
  return { name, mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) };
}

/**
 * Opens a page's "more actions" menu and chooses an item. The trigger renders before the page
 * hydrates, and a click that lands before hydration does nothing, so it clicks until the menu opens.
 */
export async function chooseMenuItem(page: Page, trigger: Locator, item: string) {
  const menuItem = page.getByRole("menuitem", { name: item, exact: true });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await trigger.click();
    try {
      await menuItem.waitFor({ state: "visible", timeout: 5_000 });
      break;
    } catch {
      // Retry below.
    }
  }
  await menuItem.click();
}

/** The last path segment of the page's URL once it matches, such as an import's id. */
export async function waitForPathId(page: Page, pattern: RegExp) {
  await page.waitForURL((url) => pattern.test(url.pathname), { timeout: 60_000 });
  const id = new URL(page.url()).pathname.split("/").at(-1);
  if (!id) {
    throw new Error(`No id in ${page.url()}`);
  }
  return decodeURIComponent(id);
}
