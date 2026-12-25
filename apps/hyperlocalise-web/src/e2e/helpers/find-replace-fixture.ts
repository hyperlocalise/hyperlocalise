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
import type { Locator, Page, Response } from "playwright";

import { contentEditorFindReplaceMessages as messages } from "@/packages/content-editor/replacing-text/find-replace-dialog.messages";
import { contentEditorOverflowMenuMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { db, schema } from "@/lib/database/client";
import type { CatReplacePreviewResponse } from "@/lib/go-svc/go-svc-cat-replace.types";

import { openDialog } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import {
  provisionEditorFixture,
  seedSourceFile,
  seedTranslations,
  type SeededFile,
  type SeededString,
} from "./content-editor-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const FRENCH = "fr-FR";
/** How long a find or a replace may take, past the click. */
const REPLACE_TIMEOUT_MS = 60_000;

/** A file to seed: its path and strings. `de` adds German translations by string key. */
export type MultiFileSpec = {
  path: string;
  strings: readonly SeededString[];
  de?: Record<string, { text: string; status: NonNullable<SeededString["status"]> }>;
};

/**
 * A French and German project with these files. The first file is the one to open. String keys
 * must be unique across the files: German translations are added by key.
 */
export async function provisionMultiFileFixture(
  identity: EmulatorIdentity,
  files: readonly [MultiFileSpec, ...MultiFileSpec[]],
): Promise<{ project: NativeProjectFixture; files: SeededFile[] }> {
  // A project with no file of its own: each file below is seeded at the path it names.
  const { project } = await provisionEditorFixture(identity, [], {
    targetLocales: [FRENCH, "de-DE"],
  });
  const seeded: SeededFile[] = [];
  for (const spec of files) {
    seeded.push(await seedSourceFile(project, spec.path, spec.strings));
  }
  const german = Object.assign({}, ...files.map((spec) => spec.de ?? {}));
  if (Object.keys(german).length > 0) {
    await seedTranslations(project, "de-DE", german);
  }
  return { project, files: seeded };
}

/**
 * Adds a file of `count` strings whose French translations all hold `word`, inserted 500 rows at
 * a time. Keys are `bulk.0001`, `bulk.0002`…
 */
export async function seedManyMatchingStrings(
  project: NativeProjectFixture,
  sourcePath: string,
  count: number,
  word: string,
) {
  const { organizationId, projectId } = project;
  await seedSourceFile(project, sourcePath, []);
  const [sourceFile] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
      ),
    );
  const BATCH = 500;
  for (let start = 0; start < count; start += BATCH) {
    const size = Math.min(BATCH, count - start);
    const keys = await db
      .insert(schema.projectTranslationKeys)
      .values(
        Array.from({ length: size }, (_, offset) => {
          const n = start + offset + 1;
          const sourceText = `Item ${n} in the cart`;
          return {
            organizationId,
            projectId,
            repositorySourceFileId: sourceFile!.id,
            key: `bulk.${String(n).padStart(4, "0")}`,
            sourceText,
            normalizedSourceText: sourceText.toLowerCase(),
            position: n,
          };
        }),
      )
      .returning({
        id: schema.projectTranslationKeys.id,
        position: schema.projectTranslationKeys.position,
      });
    await db.insert(schema.projectTranslations).values(
      keys.map(({ id, position }) => ({
        organizationId,
        projectId,
        translationKeyId: id,
        targetLocale: FRENCH,
        text: `Article ${position} dans le ${word}`,
        status: "needs_review" as const,
      })),
    );
  }
}

/** Opens Find and replace from the editor's overflow menu, and returns the dialog. */
export async function openFindReplace(page: Page) {
  await page
    .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
    .first()
    .click();
  return openDialog(
    page,
    page.getByRole("menuitem", { name: uiText(contentEditorOverflowMenuMessages.findReplace) }),
    uiText(messages.title),
  );
}

export type FindOptions = {
  find: string;
  replace?: string;
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
  scope?: "file" | "allFiles" | "filtered";
  in?: "target" | "source";
};

const SCOPE_LABELS = {
  file: messages.scopeFile,
  allFiles: messages.scopeAllFiles,
  filtered: messages.scopeFiltered,
} as const;

function isPreview(response: Response) {
  return (
    response.request().method() === "POST" &&
    new URL(response.url()).pathname.endsWith("/cat/replace/preview")
  );
}

/** Whether a request is a replace that writes, not its preview. */
export function isReplaceApply(url: string, method: string) {
  return method === "POST" && new URL(url).pathname.endsWith("/cat/replace");
}

/** Waits for the next preview go-svc answers, and returns its body. */
export async function nextPreview(page: Page): Promise<{
  status: number;
  body: CatReplacePreviewResponse;
}> {
  const response = await page.waitForResponse(isPreview, { timeout: REPLACE_TIMEOUT_MS });
  return { status: response.status(), body: (await response.json()) as CatReplacePreviewResponse };
}

/**
 * Fills the dialog, sets its options, and clicks Find. Returns the preview go-svc answered with,
 * so a test can check exactly which strings were listed. Options left out are left as they are.
 */
export async function runFind(page: Page, dialog: Locator, options: FindOptions) {
  if (options.in) {
    await dialog.getByRole("combobox", { name: uiText(messages.findInLabel) }).click();
    await page
      .getByRole("option", {
        name: uiText(options.in === "source" ? messages.findInSource : messages.findInTarget),
      })
      .click();
  }
  await dialog
    .getByRole("textbox", { name: uiText(messages.findLabel), exact: true })
    .fill(options.find);
  if (options.replace !== undefined) {
    await dialog
      .getByRole("textbox", { name: uiText(messages.replaceLabel) })
      .fill(options.replace);
  }
  for (const [option, label] of [
    ["matchCase", messages.matchCase],
    ["wholeWord", messages.wholeWord],
    ["regex", messages.regex],
  ] as const) {
    const wanted = options[option];
    if (wanted === undefined) {
      continue;
    }
    const box = dialog.getByRole("checkbox", { name: uiText(label) });
    if ((await box.getAttribute("aria-checked")) !== String(wanted)) {
      await box.click();
    }
  }
  if (options.scope) {
    await dialog.getByRole("combobox", { name: uiText(messages.scopeLabel) }).click();
    await page.getByRole("option", { name: uiText(SCOPE_LABELS[options.scope]) }).click();
  }
  const [preview] = await Promise.all([
    nextPreview(page),
    dialog.getByRole("button", { name: uiText(messages.find), exact: true }).click(),
  ]);
  return preview;
}

/** The keys a preview listed, sorted. */
export function listedKeys(preview: CatReplacePreviewResponse) {
  return preview.matches.map((match) => match.key).toSorted();
}

/**
 * Clicks Replace all ({count}) and confirms. The dialog then finds again; that second preview is
 * returned.
 */
export async function replaceAll(page: Page, dialog: Locator, count: number) {
  await dialog.getByRole("button", { name: uiText(messages.replaceAll, { count }) }).click();
  const [, again] = await Promise.all([
    page.waitForResponse(
      (response) => isReplaceApply(response.url(), response.request().method()),
      { timeout: REPLACE_TIMEOUT_MS },
    ),
    nextPreview(page),
    page
      .getByRole("alertdialog")
      .getByRole("button", { name: uiText(messages.confirm), exact: true })
      .click(),
  ]);
  return again;
}

/** The Undo button of the result, in the dialog or, once it is closed, above the list. */
export function replaceUndoButton(page: Page) {
  return page
    .locator('[data-slot="selection-result"]')
    .getByRole("button", { name: uiText(messages.undo) });
}
