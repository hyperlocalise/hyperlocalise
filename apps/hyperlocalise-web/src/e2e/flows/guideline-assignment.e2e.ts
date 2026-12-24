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
 * A guideline document is read by the guideline worker, indexed in docker/turbopuffer-mock-e2e and
 * then used by the translations of the projects it is assigned to, and of no other. A string job
 * records the guidelines it used in `jobs.generation_provenance`.
 *
 * Each test drives one step through its page and sets up the steps before it through go-svc, so a
 * failure points at one step.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentAssignmentsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-document-assignments.messages";
import { guidelineDocumentsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { guidelineUploadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/upload/_components/guideline-upload.messages";

import { organizationPath } from "../constants";
import { dismissUpdateAnnouncer, getE2ePage, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  assignedProjectIds,
  findGuideline,
  guidelineRow,
  INDEXED,
  indexedRows,
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
  translationUses,
  waitUntilIndexed,
} from "../helpers/guideline-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const listMessages = guidelineDocumentsSectionMessages;
const TEST_TIMEOUT_MS = 300_000;

describe("Guideline assignment", () => {
  useE2eBrowser();

  // @journey guide.upload
  it(
    "uploads a guideline from the upload page, indexes it and assigns it nowhere",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);

      await openPage(
        page,
        organizationPath(world.slug, "/knowledge/upload"),
        "page-guideline-upload",
      );
      await dismissUpdateAnnouncer(page, 1_000);
      const upload = page.getByTestId("page-guideline-upload");
      const submit = upload.getByRole("button", {
        name: uiText(guidelineUploadMessages.uploadFile),
      });
      // The page renders before it hydrates, and a file chosen before that is ignored.
      await vi.waitFor(
        async () => {
          if (!(await submit.isEnabled())) {
            await upload.locator('input[type="file"]').setInputFiles({
              name: world.title,
              mimeType: "text/plain",
              buffer: Buffer.from(world.content),
            });
          }
          expect(await submit.isEnabled()).toBe(true);
        },
        { timeout: 30_000, interval: 500 },
      );
      await submit.click();

      // The page goes back to the list, which polls while the worker reads the file.
      await page.getByTestId("page-guidelines").waitFor({ state: "visible", timeout: 30_000 });
      await guidelineRow(page, world.title)
        .getByText(uiText(listMessages.ready), { exact: true })
        .waitFor({ state: "visible", timeout: INDEXED.timeout });

      const document = await findGuideline(world);
      expect(document).toMatchObject({ status: "ready", isGlobal: false });
      await waitUntilIndexed(document!.id, world.content);
      expect(await assignedProjectIds(document!.id)).toEqual([]);
      // Not assigned yet, so no project uses it.
      expect(await translationUses(world, world.projectA, document!.id)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.assign > guide.follow
  it(
    "uses a guideline only in the project it is assigned to",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await seedGuideline(auth, world);

      await openPage(
        page,
        organizationPath(world.slug, `/knowledge/${documentId}`),
        "page-guideline-document",
      );
      await dismissUpdateAnnouncer(page, 1_000);
      const assignments = page.getByTestId("guideline-document-assignments");
      await assignments.getByRole("combobox").click();
      await page.getByRole("option", { name: world.projectA.projectName, exact: true }).click();
      await assignments
        .getByRole("button", {
          name: uiText(guidelineDocumentAssignmentsMessages.assign),
          exact: true,
        })
        .click();
      await assignments
        .getByRole("link", { name: world.projectA.projectName, exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await assignedProjectIds(documentId)).toEqual([world.projectA.projectId]);

      expect(await translationUses(world, world.projectA, documentId)).toBe(true);
      expect(await translationUses(world, world.projectB, documentId)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.delete
  it(
    "stops using a guideline once it is deleted",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await seedGuideline(auth, world);
      await seedAssignment(auth, world, documentId, world.projectA);
      expect(await translationUses(world, world.projectA, documentId)).toBe(true);

      await openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines");
      await dismissUpdateAnnouncer(page, 1_000);
      const row = guidelineRow(page, world.title);
      await row.getByRole("button", { name: uiText(listMessages.delete) }).click();
      const confirm = page.getByRole("alertdialog", { name: uiPattern(listMessages.deleteTitle) });
      await confirm.waitFor({ state: "visible", timeout: 10_000 });
      await confirm.getByRole("button", { name: uiText(listMessages.deleteConfirm) }).click();
      // The open dialog hides the page behind it from role lookups, so the row alone can look gone
      // before the guideline is.
      await vi.waitFor(async () => expect(await findGuideline(world)).toBeNull(), {
        timeout: 30_000,
        interval: 250,
      });
      await confirm.waitFor({ state: "detached", timeout: 10_000 });
      await row.waitFor({ state: "detached", timeout: 30_000 });

      await vi.waitFor(async () => expect(await indexedRows(documentId)).toEqual([]), INDEXED);
      expect(await translationUses(world, world.projectA, documentId)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );
});
