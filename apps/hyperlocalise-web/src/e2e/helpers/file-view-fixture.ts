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
/** Editing a file as one document in the editor's File view, and what a save there stores. */
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { showingFilesMessages } from "../../packages/content-editor/showing-files/showing-files.messages";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { provisionWorkspaceMember } from "../fixtures/browser";
import {
  editorRow,
  openSecondEditor,
  readTranslations,
  saveDraft,
  SAVED,
} from "./content-editor-fixture";
import { openUploadedDocument, showView, type UploadedSegment } from "./document-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import {
  resolveIdentityOrganizationAndUser,
  type NativeProjectFixture,
} from "./issue-sheet-fixture";
import { downloadTranslations, openFilesPage } from "./project-files";
import { uiText } from "./ui-text";

const UI = { timeout: 30_000 };
const FRENCH = "fr-FR";

export type UploadedDocument = Awaited<ReturnType<typeof openUploadedDocument>>;

export type DocumentExtension = ".md" | ".html";

export function keyOf(segments: readonly UploadedSegment[], sourceText: string) {
  const segment = segments.find((candidate) => candidate.sourceText === sourceText);
  if (!segment) throw new Error(`No string has the source "${sourceText}"`);
  return segment.key;
}

/** Waits until the project's translations in a language are these, by source text, and no others. */
export async function expectTranslations(
  { projectId, segments }: Pick<UploadedDocument, "projectId" | "segments">,
  translations: Record<string, { text: string; status: string }>,
  locale = FRENCH,
) {
  const expected = Object.fromEntries(
    Object.entries(translations).map(([source, value]) => [keyOf(segments, source), value]),
  );
  await vi.waitFor(
    async () => expect(await readTranslations(projectId, locale)).toEqual(expected),
    SAVED,
  );
}

export const draft = (text: string) => ({ text, status: "draft" as const });

/** The file in one language with drafts in it, as the Files page downloads it. */
export async function download({ page, project, sourcePath }: UploadedDocument, locale = FRENCH) {
  await openFilesPage(page, project, sourcePath);
  return (await downloadTranslations(page, sourcePath, locale)).content;
}

/** Adds a member of the owner's workspace to the team that holds its projects. */
export async function addColleague(
  owner: EmulatorIdentity,
  project: NativeProjectFixture,
  role: "admin" | "translator",
) {
  const identity = await provisionWorkspaceMember(owner, role);
  const { user } = await resolveIdentityOrganizationAndUser(identity);
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: user.id,
  });
  return { identity, userId: user.id };
}

/** Saves a string in the grid as a second person who has the same file open. */
export async function saveAsColleague(
  uploaded: UploadedDocument,
  sourceText: string,
  text: string,
) {
  const { page, identity, project, sourcePath } = uploaded;
  const colleague = await addColleague(identity, project, "admin");
  const second = await openSecondEditor(page, colleague.identity, project, sourcePath);
  try {
    await showView(second.page, "grid");
    await saveDraft(second.page, editorRow(second.page, sourceText), text);
    await vi.waitFor(async () => {
      const translations = await readTranslations(project.projectId);
      expect(translations[keyOf(uploaded.segments, sourceText)]).toEqual(draft(text));
    }, SAVED);
  } finally {
    await second.context.close();
  }
}

/** The translated document, which can be typed in. */
export function documentOn(page: Page, extension: DocumentExtension) {
  const label = uiText(showingFilesMessages.targetHeading, { locale: FRENCH });
  return extension === ".html"
    ? page.frameLocator(`iframe[title="${label}"]`).locator("body")
    : page.getByRole("region", { name: label, exact: true }).locator('[contenteditable="true"]');
}

/** Puts the caret in a paragraph of one line. */
export const clickParagraph = (page: Page, extension: DocumentExtension, text: string) =>
  documentOn(page, extension).getByText(text).click(UI);

/**
 * Selects the whole block that the caret is in, and with `next` the block after it too. Not with
 * Home and End: a narrow pane wraps a block over many lines.
 */
export async function selectLine(page: Page, { next = false } = {}) {
  await page.evaluate((next) => {
    const selection = getSelection()!;
    const node = selection.anchorNode!;
    const block = (node instanceof Element ? node : node.parentElement!).closest(
      "p, h1, h2, h3, h4, li, td, th",
    )!;
    const last = next ? block.nextElementSibling! : block;
    selection.setBaseAndExtent(block, 0, last, last.childNodes.length);
  }, next);
}

export async function replaceLine(page: Page, text: string) {
  await selectLine(page);
  await page.keyboard.type(text);
}

/** Saves at once, before the document saves itself. */
export const saveDocument = (page: Page) => page.keyboard.press("ControlOrMeta+s");
