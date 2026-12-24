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
 * A project whose strings are used in the code of a connected GitHub repository, for the tests of
 * Find context and of the agent's replies in queries. In docker/ai-mock-e2e the agent searches the
 * clone with its own tool, so its answers have the real files and lines.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { projectRepositoriesPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-repositories-panel.messages";
import { contentEditorKeyContextEditorMessages as noteMessages } from "@/components/content-editor/intelligence/content-editor-key-context-editor.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "./done-mark";
import { organizationPath } from "../constants";
import { openPage, waitForSettledPage } from "../fixtures/browser";
import { openPanel } from "./editor-actions";
import { editorRow, openRow } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import {
  connectGithub,
  createGithubRepository,
  enableGithubRepository,
  type GithubRepository,
} from "./github-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/** Time for the agent to open a sandbox, clone the repository, search it and answer. */
export const AGENT_ANSWER = { timeout: 180_000, interval: 1_000 };

/** The button with this name in the editor's Key details. */
export function keyDetailsButton(page: Page, message: MessageDescriptor) {
  return page.getByRole("button", { name: uiText(message), exact: true });
}

/** Makes a repository with these files, connects it to the workspace and turns it on. */
export async function connectRepository(
  page: Page,
  identity: EmulatorIdentity,
  files: Record<string, string>,
): Promise<GithubRepository> {
  const repository = await createGithubRepository(files);
  await connectGithub(page, identity, repository);
  await enableGithubRepository(page, repository);
  return repository;
}

/** Adds the repository to the project in its settings, under Code repositories. */
export async function linkRepository(
  page: Page,
  project: NativeProjectFixture,
  repository: GithubRepository,
) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=repositories`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
  await page
    .getByRole("button", { name: uiText(panelMessages.addRepository), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByPlaceholder(uiText(panelMessages.searchRepositories))
    .fill(repository.fullName, { timeout: UI_TIMEOUT_MS });
  await page.getByRole("option").filter({ hasText: repository.fullName }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: uiText(panelMessages.save), exact: true }).click();
  await waitForDone(page, doneMarkMessages.saved);
  expect(
    await db
      .select({ repository: schema.projectRepositories.repositoryFullName })
      .from(schema.projectRepositories)
      .where(eq(schema.projectRepositories.projectId, project.projectId)),
  ).toEqual([{ repository: repository.fullName }]);
}

/** Opens a string in the open editor, with its Key details beside it. */
export async function openKeyDetails(page: Page, sourceText: string) {
  await openRow(editorRow(page, sourceText));
  await openPanel(page, "key");
}

/** Presses Find context for the open string. */
export async function pressFindContext(page: Page) {
  await keyDetailsButton(page, contentEditorEditorPanelMessages.findContext).click({
    timeout: UI_TIMEOUT_MS,
  });
}

/** Changes the open string's note, which must have one. */
export async function editContextNote(page: Page, note: string) {
  await keyDetailsButton(page, noteMessages.editContext).click({ timeout: UI_TIMEOUT_MS });
  const field = page.getByRole("textbox", { name: uiText(noteMessages.contextLabel) });
  await field.fill(note);
  await keyDetailsButton(page, noteMessages.save).click();
  await field.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** The answers saved for a project's strings, by key. */
export async function readSavedContexts(projectId: string) {
  const contexts = schema.projectFileStringRepositoryContexts;
  return db
    .select({
      key: contexts.stringKey,
      repository: contexts.repositoryFullName,
      status: contexts.status,
      summary: contexts.summary,
    })
    .from(contexts)
    .where(eq(contexts.projectId, projectId))
    .orderBy(asc(contexts.stringKey));
}

/** A string's note and design link as saved. */
export async function readStringNote(projectId: string, key: string) {
  const keys = schema.projectTranslationKeys;
  const [row] = await db
    .select({ context: keys.context, designUrl: keys.designUrl })
    .from(keys)
    .where(and(eq(keys.projectId, projectId), eq(keys.key, key)));
  return row;
}
