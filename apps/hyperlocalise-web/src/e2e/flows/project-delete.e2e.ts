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
import { inArray } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import type { OrganizationMembershipRole } from "@/lib/database/types";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginWithRole,
  openPageWithHeading,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { provisionEditorFixture, readTranslations } from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { chooseFileAction, openFilesPage, readSourceFiles } from "../helpers/project-files";

const TEST_TIMEOUT_MS = 180_000;
const TRANSLATIONS = { "home.hello": { text: "Bonjour", status: "approved" } };

/** Signs in with this role to a workspace with a project that has one translated file. */
async function provisionProjectAs(role: OrganizationMembershipRole) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, role);
  const { project, file } = await provisionEditorFixture(identity, [
    { key: "home.hello", sourceText: "Hello", text: "Bonjour", status: "approved" },
  ]);
  return { page, identity, project, file };
}

/** Opens the Projects page and the dialog that asks for this project's name. */
async function openDeleteDialog(page: Page, project: NativeProjectFixture) {
  await openPageWithHeading(
    page,
    organizationPath(project.organizationSlug, "/projects"),
    "Projects",
  );
  await waitForSettledPage(page);
  await page.getByRole("button", { name: `Actions for ${project.projectName}` }).click();
  await page.getByRole("menuitem", { name: "Delete project..." }).click();
  const dialog = page.getByRole("alertdialog", { name: "Delete project?" });
  await dialog.waitFor({ state: "visible" });
  return {
    dialog,
    nameInput: dialog.getByRole("textbox", { name: "Project name" }),
    deleteButton: dialog.getByRole("button", { name: "Delete", exact: true }),
  };
}

/** The status the server answers the next delete of this project, or of something in it, with. */
async function nextDeleteStatus(page: Page, projectId: string, click: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "DELETE" &&
        new URL(candidate.url()).pathname.includes(`/projects/${projectId}`),
      { timeout: 30_000 },
    ),
    click(),
  ]);
  return response.status();
}

async function existingProjectIds(...projectIds: string[]) {
  const rows = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(inArray(schema.projects.id, projectIds));
  return rows.map(({ id }) => id);
}

describe("deleting a project", () => {
  useE2eBrowser();

  it(
    "deletes only the project whose exact name was typed",
    async () => {
      // A developer is the role with the fewest permissions that may delete a project.
      const { page, identity, project } = await provisionProjectAs("developer");
      const other = await provisionNativeProjectFixture(identity, "Kept E2E");
      const { dialog, nameInput, deleteButton } = await openDeleteDialog(page, project);

      const wrongNames = [
        "",
        project.projectName.slice(0, -1),
        project.projectName.toLowerCase(),
        other.projectName,
      ];
      for (const name of wrongNames) {
        await nameInput.fill(name);
        expect(await deleteButton.isDisabled()).toBe(true);
      }

      // The server checks the name too, for a caller that skips the dialog.
      const deleteUrl = `**/projects/${project.projectId}`;
      await page.route(deleteUrl, async (route) => {
        await route.continue(
          route.request().method() === "DELETE"
            ? { postData: JSON.stringify({ confirmName: project.projectName.toLowerCase() }) }
            : {},
        );
      });
      await nameInput.fill(project.projectName);
      expect(await nextDeleteStatus(page, project.projectId, () => deleteButton.click())).toBe(400);
      await page
        .getByText("Type the project name exactly to confirm deleting the project")
        .waitFor({ state: "visible" });
      expect(await existingProjectIds(project.projectId)).toEqual([project.projectId]);
      expect(await readTranslations(project.projectId)).toEqual(TRANSLATIONS);
      await page.unroute(deleteUrl);

      expect(await nextDeleteStatus(page, project.projectId, () => deleteButton.click())).toBe(204);
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });

      await openPageWithHeading(
        page,
        organizationPath(project.organizationSlug, "/projects"),
        "Projects",
      );
      await page
        .getByRole("button", { name: `Actions for ${other.projectName}` })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(
        await page.getByRole("button", { name: `Actions for ${project.projectName}` }).count(),
      ).toBe(0);
      expect(await existingProjectIds(project.projectId, other.projectId)).toEqual([
        other.projectId,
      ]);
      expect(await readSourceFiles(project.projectId)).toEqual([]);
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // The menus offer both actions to everyone, so the server's refusal is what protects the data.
  it(
    "refuses a translator who deletes a file or types the project's name",
    async () => {
      const { page, project, file } = await provisionProjectAs("translator");
      const filesBefore = await readSourceFiles(project.projectId);
      expect(filesBefore).toHaveLength(1);

      await openFilesPage(page, project, file.sourcePath);
      await chooseFileAction(page, file.sourcePath, "Delete file");
      const deleteFile = page.getByRole("alertdialog").getByRole("button", { name: "Delete file" });
      expect(await nextDeleteStatus(page, project.projectId, () => deleteFile.click())).toBe(403);
      await page.getByText("Insufficient permissions").waitFor({ state: "visible" });

      const { nameInput, deleteButton } = await openDeleteDialog(page, project);
      await nameInput.fill(project.projectName);
      expect(await nextDeleteStatus(page, project.projectId, () => deleteButton.click())).toBe(403);
      await page.getByText("Insufficient permissions").waitFor({ state: "visible" });

      expect(await existingProjectIds(project.projectId)).toEqual([project.projectId]);
      expect(await readSourceFiles(project.projectId)).toEqual(filesBefore);
      expect(await readTranslations(project.projectId)).toEqual(TRANSLATIONS);
    },
    TEST_TIMEOUT_MS,
  );
});
