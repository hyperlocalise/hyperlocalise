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
 * Loading and removing sample data in **Settings → General**. Each flow compares every row of the
 * workspace's content before and after, so a removal that leaves something behind or touches the
 * workspace's own content fails.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { sampleWorkspaceSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/sample-workspace-section.messages";
import { db, schema } from "@/lib/database/client";
import {
  SAMPLE_DICTIONARY,
  SAMPLE_GLOSSARY,
  SAMPLE_GUIDELINE_DOCUMENTS,
  SAMPLE_MEMORY,
  SAMPLE_PROJECTS,
} from "@/lib/sample-workspace/sample-workspace-content";

import { waitForDone } from "../helpers/done-mark";
import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { setWorkspacePlan } from "../helpers/billing";
import {
  editorRow,
  openContentEditor,
  readTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { attachMemory } from "../helpers/library-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  addedContent,
  existingObjects,
  loadSampleData,
  openGeneralSettings,
  openRemoveDialog,
  provisionOwnContent,
  readWorkspaceContent,
  removeSampleData,
  sampleButton,
  storedObjectKeys,
  waitForGuidelines,
  type WorkspaceContent,
} from "../helpers/sample-data-fixture";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const messages = sampleWorkspaceSectionMessages;
const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const SAMPLE_API_PATH = "/sample-workspace";
const APP = SAMPLE_PROJECTS[0];
const APP_FILE = "locales/en-US/common.json";
/** Roles without `workspace:update`. */
const REFUSED_ROLES = ["developer", "reviewer", "translator", "member"] as const;

const names = (rows: WorkspaceContent[keyof WorkspaceContent], column = "name") =>
  rows.map((row) => String(row[column])).sort();

/** Signs in as the admin of a workspace that has content of its own. */
async function provisionWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const own = await provisionOwnContent(identity);
  return { page, identity, slug: identity.organizationSlug, ...own };
}

/** Checks that `added` is one whole set of sample content. */
function expectOneSampleSet(
  added: WorkspaceContent,
  { guidelines = true }: { guidelines?: boolean } = {},
) {
  const files = SAMPLE_PROJECTS.flatMap((project) => project.files);
  expect(names(added.projects)).toEqual(SAMPLE_PROJECTS.map(({ name }) => name).sort());
  expect(names(added.repository_source_files, "source_path")).toEqual(
    files.map(({ sourcePath }) => sourcePath).sort(),
  );
  expect(added.stored_files).toHaveLength(files.length);
  expect(added.project_translation_keys).toHaveLength(
    files.reduce((total, file) => total + file.strings.length, 0),
  );
  expect(names(added.glossaries)).toEqual([SAMPLE_GLOSSARY.name]);
  expect(names(added.glossary_concepts, "primary_term")).toEqual(
    SAMPLE_GLOSSARY.concepts.map(({ primaryTerm }) => primaryTerm).sort(),
  );
  expect(names(added.memories)).toEqual([SAMPLE_MEMORY.name]);
  expect(added.memory_entries).toHaveLength(
    SAMPLE_MEMORY.entries.reduce(
      (total, { translations }) => total + Object.keys(translations).length,
      0,
    ),
  );
  expect(names(added.spellcheck_word_libraries)).toEqual([SAMPLE_DICTIONARY.name]);
  expect(added.spellcheck_word_library_words).toHaveLength(
    SAMPLE_DICTIONARY.locales.length * SAMPLE_DICTIONARY.words.length,
  );
  expect(names(added.guideline_documents, "title")).toEqual(
    guidelines ? SAMPLE_GUIDELINE_DOCUMENTS.map(({ title }) => title).sort() : [],
  );
}

/** The sample mobile app project, in the shape the page helpers take. */
function sampleAppProject(
  added: WorkspaceContent,
  own: { project: NativeProjectFixture },
): NativeProjectFixture {
  const row = added.projects.find(({ name }) => name === APP.name);
  return { ...own.project, projectId: row!.id, projectName: APP.name };
}

describe("sample data", () => {
  useE2eBrowser();

  // @journey people.sample
  it(
    "loads every kind of sample content, removes it with its files, and loads it again",
    async () => {
      const workspace = await provisionWorkspace();
      const { page, slug, organizationId } = workspace;
      const before = await readWorkspaceContent(organizationId);

      await openGeneralSettings(page, slug);
      await loadSampleData(page);

      const added = addedContent(before, await readWorkspaceContent(organizationId));
      expectOneSampleSet(added);
      const objects = storedObjectKeys(added);
      expect(await existingObjects(objects)).toEqual(objects);
      const project = sampleAppProject(added, workspace);
      expect(await readTranslations(project.projectId)).toEqual(
        Object.fromEntries(
          APP.files
            .flatMap((file) => file.strings)
            .map(({ key, translations }) => [
              key,
              { text: translations["fr-FR"], status: "approved" },
            ]),
        ),
      );

      await page
        .getByText(uiText(messages.openProject, { projectName: APP.name }), { exact: true })
        .click();
      await page
        .getByTestId("page-project-overview")
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(new URL(page.url()).pathname).toContain(`/projects/${project.projectId}`);
      await openContentEditor(page, project, APP_FILE);
      await editorRow(page, "Cancel")
        .filter({ hasText: "Annuler" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await openGeneralSettings(page, slug);
      await removeSampleData(page);
      expect(await readWorkspaceContent(organizationId)).toEqual(before);
      expect(await existingObjects(objects)).toEqual([]);

      await loadSampleData(page);
      expectOneSampleSet(addedContent(before, await readWorkspaceContent(organizationId)));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.sample
  it(
    "gives one set when two tabs load it at once, and refuses another load",
    async () => {
      const { page, slug, organizationId } = await provisionWorkspace();
      const before = await readWorkspaceContent(organizationId);
      const otherPage = await page.context().newPage();
      const pages = [page, otherPage];
      const sampleApi = `**/api/orgs/${slug}${SAMPLE_API_PATH}`;
      try {
        await openGeneralSettings(page, slug);
        await openGeneralSettings(otherPage, slug);

        // Hold the first load until the second is sent, so that the server gets them together.
        let held = 0;
        let release = () => {};
        const bothSent = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.context().route(sampleApi, async (route) => {
          if (route.request().method() === "POST") {
            held += 1;
            if (held === pages.length) release();
            await bothSent;
          }
          await route.continue();
        });
        const responses = pages.map((tab) =>
          tab.waitForResponse(
            (response) =>
              response.request().method() === "POST" &&
              new URL(response.url()).pathname.endsWith(SAMPLE_API_PATH),
            { timeout: 60_000 },
          ),
        );
        await Promise.all(pages.map((tab) => sampleButton(tab, messages.loadButton).click()));
        const statuses = (await Promise.all(responses)).map((response) => response.status());
        expect([...statuses].sort((a, b) => a - b)).toEqual([201, 409]);

        const winner = pages[statuses.indexOf(201)]!;
        const loser = pages[statuses.indexOf(409)]!;
        // The server writes this text.
        await expectFailure(loser, "Sample data is already loaded in this workspace.");
        await waitForDone(winner, doneMarkMessages.added);
        await waitForGuidelines(organizationId);
        const loaded = await readWorkspaceContent(organizationId);
        expectOneSampleSet(addedContent(before, loaded));

        const again = await page.request.post(e2eUrl(`/api/orgs/${slug}${SAMPLE_API_PATH}`));
        expect(again.status()).toBe(409);
        expect(await again.json()).toMatchObject({ error: "sample_workspace_exists" });
        expect(await readWorkspaceContent(organizationId)).toEqual(loaded);
      } finally {
        await page.context().unroute(sampleApi);
        await otherPage.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.sample.failed
  it(
    "deletes nothing on Cancel or when a guideline cannot be deleted, and removes all on a retry",
    async () => {
      const { page, slug, organizationId } = await provisionWorkspace();
      const before = await readWorkspaceContent(organizationId);
      await openGeneralSettings(page, slug);
      await loadSampleData(page);
      await waitForGuidelines(organizationId);
      const loaded = await readWorkspaceContent(organizationId);

      const { dialog, cancel } = await openRemoveDialog(page);
      await cancel.click();
      await dialog.waitFor({ state: "hidden" });
      await waitForSettledPage(page);
      expect(await readWorkspaceContent(organizationId)).toEqual(loaded);

      // A lost connection to go-svc, which deletes the guidelines.
      const guidelines = `**/v1/orgs/${slug}/guidelines/documents/*`;
      await page.route(guidelines, (route) =>
        route.request().method() === "DELETE" ? route.abort() : route.continue(),
      );
      const retry = await openRemoveDialog(page);
      await retry.confirm.click();
      await expectFailure(page, uiText(messages.removeFailed));
      expect(await readWorkspaceContent(organizationId)).toEqual(loaded);
      await page.unroute(guidelines);

      // The dialog stays open for another try.
      await retry.confirm.click();
      await retry.dialog.waitFor({ state: "hidden", timeout: 60_000 });
      expect(await readWorkspaceContent(organizationId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.sample.real
  it(
    "deletes a real file in a sample project, and leaves a real project that used the sample glossary and memory working",
    async () => {
      const workspace = await provisionWorkspace();
      const { page, slug, organizationId, project: ownProject, file } = workspace;
      const before = await readWorkspaceContent(organizationId);
      await openGeneralSettings(page, slug);
      await loadSampleData(page);
      const added = addedContent(before, await readWorkspaceContent(organizationId));
      const sampleProject = sampleAppProject(added, workspace);
      const glossaryId = added.glossaries[0]!.id;
      await attachGlossary(ownProject, glossaryId);
      await attachMemory(ownProject, added.memories[0]!.id);

      await uploadFileInBrowser(page, sampleProject, {
        name: "real.json",
        mimeType: "application/json",
        content: JSON.stringify({ real: "A real string" }),
      });
      const { repositorySourceFiles: files, repositorySourceFileVersions: versions } = schema;
      // Import first: the import would otherwise still write while the project is removed.
      await vi.waitFor(async () => {
        const rows = await db
          .select({ state: versions.ingestState })
          .from(versions)
          .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
          .where(
            and(eq(files.projectId, sampleProject.projectId), eq(files.sourcePath, "real.json")),
          );
        expect(rows).toEqual([{ state: "ingested" }]);
      }, BACKGROUND_WORK);
      const objects = storedObjectKeys(
        addedContent(before, await readWorkspaceContent(organizationId)),
      );
      expect(await existingObjects(objects)).toEqual(objects);

      await openGeneralSettings(page, slug);
      const { dialog, cancel } = await openRemoveDialog(page);
      await dialog
        .getByText(uiText(messages.removeDialogDescription), { exact: true })
        .waitFor({ state: "visible" });
      await cancel.click();
      await dialog.waitFor({ state: "hidden" });
      await removeSampleData(page);

      // The real file went with its sample project. The real project lost only
      // its links to the sample glossary and memory.
      expect(await readWorkspaceContent(organizationId)).toEqual(before);
      expect(await existingObjects(objects)).toEqual([]);
      await openContentEditor(page, ownProject, file.sourcePath);
      await editorRow(page, "Hello from us")
        .filter({ hasText: "Bonjour de nous" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.sample
  it(
    "skips the guidelines on a plan without them, and loads and removes the rest",
    async () => {
      const { page, slug, organizationId } = await provisionWorkspace();
      await setWorkspacePlan(organizationId, "free");
      const before = await readWorkspaceContent(organizationId);
      await openGeneralSettings(page, slug);
      await loadSampleData(page);

      const step = (label: string) => page.getByRole("listitem").filter({ hasText: label });
      const skipped = page.getByText(uiText(messages.stepSkipped), { exact: true });
      await step(uiText(messages.stepGuidelines))
        .filter({ has: skipped })
        .waitFor({ state: "visible" });
      expect(await skipped.count()).toBe(1);
      expectOneSampleSet(addedContent(before, await readWorkspaceContent(organizationId)), {
        guidelines: false,
      });

      await removeSampleData(page);
      expect(await readWorkspaceContent(organizationId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // A localization manager has `workspace:update`, as an admin does.
  // @journey people.sample.roles
  it(
    "lets a localization manager load and remove it, and refuses every role below",
    async () => {
      const { page, identity, slug, organizationId } = await provisionWorkspace();
      const before = await readWorkspaceContent(organizationId);

      await signInMember(page, identity, "localization_manager");
      await openGeneralSettings(page, slug);
      await loadSampleData(page);
      await waitForGuidelines(organizationId);
      const loaded = await readWorkspaceContent(organizationId);
      expectOneSampleSet(addedContent(before, loaded));

      for (const role of REFUSED_ROLES) {
        await signInMember(page, identity, role);
        const authorization = await openMembersPage(page, identity);
        await openGeneralSettings(page, slug);
        await waitForSettledPage(page);
        for (const message of [messages.loadButton, messages.removeButton]) {
          expect(await sampleButton(page, message).count(), role).toBe(0);
        }
        for (const method of ["GET", "POST", "DELETE"] as const) {
          const inApp = await page.request.fetch(e2eUrl(`/api/orgs/${slug}${SAMPLE_API_PATH}`), {
            method,
          });
          expect(inApp.status(), `${role} ${method} in the app`).toBe(403);
          const inGoSvc = await orgRequest(authorization, slug, method, SAMPLE_API_PATH);
          expect(inGoSvc, `${role} ${method} in go-svc`).toMatchObject({
            status: 403,
            body: { error: "forbidden" },
          });
        }
        expect(await readWorkspaceContent(organizationId), role).toEqual(loaded);
      }

      await signInMember(page, identity, "localization_manager");
      await openGeneralSettings(page, slug);
      await removeSampleData(page);
      expect(await readWorkspaceContent(organizationId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
