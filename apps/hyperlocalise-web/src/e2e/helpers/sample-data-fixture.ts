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
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { randomUUID } from "node:crypto";

import { HeadObjectCommand, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { eq, sql } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { deleteDialogMessages } from "@/components/ui/delete-dialog.messages";
import { sampleWorkspaceSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/sample-workspace-section.messages";
import { db, schema } from "@/lib/database/client";
import { SAMPLE_GUIDELINE_DOCUMENTS } from "@/lib/sample-workspace/sample-workspace-content";

import { waitForDone } from "./done-mark";
import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, openPage } from "../fixtures/browser";
import { provisionEditorFixture } from "./content-editor-fixture";
import { seedDictionary } from "./dictionary-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { attachGlossary } from "./glossary-access-fixture";
import { INDEXED } from "./guideline-fixture";
import { attachMemory, seedGlossary, seedMemory, seedMemoryEntries } from "./library-fixture";
import { uiText } from "./ui-text";

/** Time to add or remove the sample content, and to upload the guidelines. */
const SAMPLE_WORK_TIMEOUT_MS = 90_000;
/** Floci as this machine reaches it, with the only credentials it accepts. */
const HOST_S3_URL = "http://localhost:4566";
const S3_CREDENTIALS = { accessKeyId: "test", secretAccessKey: "test" };
const FILES_BUCKET = "hyperlocalise-e2e";

/** The tables that hold a workspace's content, each with the condition that picks its rows. */
const BY_ORGANIZATION = "t.organization_id = $org";
const CONTENT_TABLES = {
  projects: BY_ORGANIZATION,
  project_branches: BY_ORGANIZATION,
  project_glossaries: BY_ORGANIZATION,
  project_memories: BY_ORGANIZATION,
  project_spellcheck_word_libraries: BY_ORGANIZATION,
  stored_files: BY_ORGANIZATION,
  repository_source_files: BY_ORGANIZATION,
  repository_source_file_versions: BY_ORGANIZATION,
  project_translation_keys: BY_ORGANIZATION,
  project_translations: BY_ORGANIZATION,
  project_translation_comments: BY_ORGANIZATION,
  glossaries: BY_ORGANIZATION,
  glossary_concepts: "t.glossary_id in (select id from glossaries where organization_id = $org)",
  glossary_terms: "t.glossary_id in (select id from glossaries where organization_id = $org)",
  memories: BY_ORGANIZATION,
  memory_entries: "t.memory_id in (select id from memories where organization_id = $org)",
  spellcheck_word_libraries: BY_ORGANIZATION,
  spellcheck_word_library_words:
    "t.library_id in (select id from spellcheck_word_libraries where organization_id = $org)",
  guideline_documents: BY_ORGANIZATION,
} as const;

type ContentTable = keyof typeof CONTENT_TABLES;
type ContentRow = Record<string, unknown> & { id: string };
export type WorkspaceContent = Record<ContentTable, ContentRow[]>;

/**
 * Every row of a workspace's content with its columns, by table. The word count of a source text is
 * left out: it is filled in the background, so it can change between two reads.
 */
export async function readWorkspaceContent(organizationId: string): Promise<WorkspaceContent> {
  const tables = await Promise.all(
    Object.entries(CONTENT_TABLES).map(async ([table, condition]) => {
      const [before, ...after] = condition.split("$org");
      const where = after.reduce(
        (query, text) => sql`${query}${organizationId}${sql.raw(text)}`,
        sql.raw(before!),
      );
      const { rows } = await db.execute<{ row: ContentRow }>(
        sql`select to_jsonb(t) - 'source_word_count' as row from ${sql.identifier(table)} t where ${where} order by t.id`,
      );
      return [table, rows.map(({ row }) => row)] as const;
    }),
  );
  return Object.fromEntries(tables) as WorkspaceContent;
}

/** The rows that `after` has and `before` does not, by table. */
export function addedContent(before: WorkspaceContent, after: WorkspaceContent): WorkspaceContent {
  return Object.fromEntries(
    Object.entries(after).map(([table, rows]) => {
      const known = new Set(before[table as ContentTable].map(({ id }) => id));
      return [table, rows.filter(({ id }) => !known.has(id))];
    }),
  ) as WorkspaceContent;
}

/** The object storage keys of the files and guidelines in these rows. */
export function storedObjectKeys(content: WorkspaceContent) {
  return [...content.stored_files, ...content.guideline_documents].map((row) =>
    String(row.storage_key),
  );
}

/** Which of these objects the stack's file bucket still holds. */
export async function existingObjects(keys: readonly string[]) {
  const client = new S3Client({
    region: "us-east-1",
    endpoint: HOST_S3_URL,
    forcePathStyle: true,
    credentials: S3_CREDENTIALS,
  });
  try {
    const found = await Promise.all(
      keys.map(async (key) => {
        try {
          await client.send(new HeadObjectCommand({ Bucket: FILES_BUCKET, Key: key }));
          return true;
        } catch (error) {
          if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
            return false;
          }
          throw error;
        }
      }),
    );
    return keys.filter((_, index) => found[index]);
  } finally {
    client.destroy();
  }
}

/**
 * Gives a workspace content of its own: a translated project with a glossary, a memory and a
 * dictionary, and a guideline with the file name of a sample one. Sign in first.
 */
export async function provisionOwnContent(identity: EmulatorIdentity) {
  const { project, file } = await provisionEditorFixture(identity, [
    { key: "own.hello", sourceText: "Hello from us", text: "Bonjour de nous", status: "approved" },
  ]);
  const { organizationId } = project;
  const glossary = await seedGlossary(organizationId, {
    concepts: { basket: { "en-US": "basket", "fr-FR": "corbeille" } },
  });
  await attachGlossary(project, glossary.id);
  const memory = await seedMemory(organizationId);
  await seedMemoryEntries(memory.id, { "See you soon": "À bientôt" });
  await attachMemory(project, memory.id, { writable: true });
  await seedDictionary(organizationId, {
    words: [{ locale: "fr-FR", word: "Zorblax" }],
    projects: [project],
  });

  // The upload page gives a guideline its file name as the title.
  const { filename } = SAMPLE_GUIDELINE_DOCUMENTS[0]!;
  const content = "Our own guide, written over a downloaded sample.";
  const revisionId = randomUUID();
  await db.insert(schema.guidelineDocuments).values({
    organizationId,
    title: filename,
    filename,
    storageLocationId: "s3-files",
    storageKey: `e2e/${revisionId}/${filename}`,
    contentType: "text/markdown",
    byteSize: Buffer.byteLength(content),
    content,
    status: "ready",
    revisionId,
    indexedRevisionId: revisionId,
  });
  return { project, file, organizationId };
}

/** Opens Settings → General. */
export async function openGeneralSettings(page: Page, organizationSlug: string) {
  await openPage(page, organizationPath(organizationSlug, "/settings"), "page-settings-general");
  await dismissUpdateAnnouncer(page, 1_000);
}

/** A button of the sample data card. */
export function sampleButton(page: Page, message: MessageDescriptor) {
  return page
    .getByTestId("page-settings-general")
    .getByRole("button", { name: uiText(message), exact: true });
}

/** Waits for a message at the edge of the page. */
export async function waitForToast(page: Page, text: string) {
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: text })
    .first()
    .waitFor({ state: "visible", timeout: SAMPLE_WORK_TIMEOUT_MS });
}

/** Loads the sample data on the open settings page, and waits until it can be removed. */
export async function loadSampleData(page: Page) {
  await sampleButton(page, sampleWorkspaceSectionMessages.loadButton).click();
  await sampleButton(page, sampleWorkspaceSectionMessages.removeButton).waitFor({
    state: "visible",
    timeout: SAMPLE_WORK_TIMEOUT_MS,
  });
  await waitForDone(page, doneMarkMessages.added);
}

/** Opens the dialog that asks whether to remove the sample data. */
export async function openRemoveDialog(page: Page) {
  await sampleButton(page, sampleWorkspaceSectionMessages.removeButton).click();
  const dialog = page.getByRole("alertdialog", {
    name: uiText(sampleWorkspaceSectionMessages.removeDialogTitle),
  });
  await dialog.waitFor({ state: "visible" });
  const button = (message: MessageDescriptor) =>
    dialog.getByRole("button", { name: uiText(message), exact: true });
  return {
    dialog,
    cancel: button(deleteDialogMessages.cancel),
    confirm: button(sampleWorkspaceSectionMessages.removeDialogConfirm),
  };
}

/** Removes the sample data on the open settings page, and waits until it can be loaded again. */
export async function removeSampleData(page: Page) {
  const { dialog, confirm } = await openRemoveDialog(page);
  await confirm.click();
  await dialog.waitFor({ state: "hidden", timeout: SAMPLE_WORK_TIMEOUT_MS });
  await sampleButton(page, sampleWorkspaceSectionMessages.loadButton).waitFor({
    state: "visible",
    timeout: SAMPLE_WORK_TIMEOUT_MS,
  });
}

/** Waits until the worker has read every guideline, so their rows no longer change. */
export async function waitForGuidelines(organizationId: string) {
  const documents = schema.guidelineDocuments;
  await vi.waitFor(async () => {
    const rows = await db
      .select({
        status: documents.status,
        revisionId: documents.revisionId,
        indexedRevisionId: documents.indexedRevisionId,
      })
      .from(documents)
      .where(eq(documents.organizationId, organizationId));
    for (const { status, revisionId, indexedRevisionId } of rows) {
      expect(status).toBe("ready");
      expect(indexedRevisionId).toBe(revisionId);
    }
  }, INDEXED);
}
