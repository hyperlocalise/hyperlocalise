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

import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { openCanvaApp } from "../helpers/canva-app";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { canvaApp, signInPlugin } from "../helpers/design-plugins";
import { readFileStrings, readVisibleSourceTexts } from "../helpers/file-settings";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, moveToTeam, setProjectTeam } from "../helpers/library-fixture";
import { changeMemberRole, openMembersPage } from "../helpers/members";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { type CanvaPage, canvaPage } from "../plugins/canva-design";

const TEST_TIMEOUT_MS = 240_000;

/** An admin signed in to our app in a Canva design, with a project chosen. */
async function provisionDesign(pages: CanvaPage[], targetLocales = ["fr-FR"]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Canva E2E", { targetLocales });
  const { accessToken } = await signInPlugin(page, canvaApp);
  // The sign-in left the browser at Canva's address, which does not answer here.
  await page.goto(e2eUrl("/api/health"));

  // Canva signs a token for each design. Without its keys, our API tells designs apart by the token.
  const design = { token: `design-${randomUUID()}`, title: "Spring sale", pages };
  const app = openCanvaApp(design, accessToken);
  const session = await app.chooseProject(project.projectId);
  expect(session.project?.id).toBe(project.projectId);
  return { page, admin, project, design, app };
}

async function waitForTexts(projectId: string, sourcePath: string, texts: string[]) {
  await vi.waitFor(async () => {
    expect((await readVisibleSourceTexts(projectId, sourcePath)).sort()).toEqual([...texts].sort());
  }, BACKGROUND_WORK);
}

/** The translation of each source text of a file that is still in the design. */
async function readTexts(projectId: string, sourcePath: string, locale?: string) {
  const strings = Object.values(await readFileStrings(projectId, sourcePath, locale));
  return Object.fromEntries(
    strings
      .filter(({ isHidden }) => !isHidden)
      .map(({ sourceText, text, status }) => [sourceText, { text, status }]),
  );
}

describe("Translating designs with the Canva app", () => {
  useE2eBrowser();

  // @journey connect.canva
  it(
    "sends a design, and writes reviewed translations back into it",
    async () => {
      const poster = canvaPage(["Spring sale", "Up to 50% off", "Shop now"]);
      const flyer = canvaPage(["Open every day"]);
      const { page, project, app } = await provisionDesign([poster, flyer]);
      const { projectId } = project;

      const [posterPath, flyerPath] = await app.upload();
      expect(posterPath).toMatch(/^canva\/designs\/spring-sale-\w+\/page-1\.json$/);
      expect(flyerPath).toBe(posterPath!.replace("page-1", "page-2"));
      await waitForTexts(projectId, posterPath!, ["Spring sale", "Up to 50% off", "Shop now"]);
      await waitForTexts(projectId, flyerPath!, ["Open every day"]);

      await app.translate("fr-FR");
      expect(await readTexts(projectId, posterPath!)).toMatchObject({
        "Shop now": { text: "[fr-FR] Shop now", status: "needs_review" },
      });
      await openContentEditor(page, project, posterPath!);
      const row = editorRow(page, "Shop now");
      await typeTranslation(page, row, "J'achète");
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect((await readTexts(projectId, posterPath!))["Shop now"]?.status).toBe("approved");
      }, SAVED);

      await app.apply("fr-FR");
      expect(poster.texts()).toEqual(["[fr-FR] Spring sale", "[fr-FR] Up to 50% off", "J'achète"]);
      expect(flyer.texts()).toEqual(["[fr-FR] Open every day"]);

      // An upload while the design shows French still sends the English text.
      await app.upload();
      await waitForTexts(projectId, posterPath!, ["Spring sale", "Up to 50% off", "Shop now"]);

      await app.apply("en-US");
      expect(poster.texts()).toEqual(["Spring sale", "Up to 50% off", "Shop now"]);
      expect(flyer.texts()).toEqual(["Open every day"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.canva
  it(
    "asks for a translation of a changed text only, and keeps special text whole",
    async () => {
      const post = canvaPage(["Hello 👋🏽", "First line\nSecond line", "مرحبا بكم", "Shop now"]);
      const { project, app } = await provisionDesign([post], ["ar", "fr-FR"]);
      const { projectId } = project;
      await app.uploadAndTranslate("fr-FR");
      const [sourcePath] = await app.upload();
      expect((await app.status("fr-FR"))?.pages).toHaveLength(1);

      await app.apply("fr-FR");
      expect(post.texts()).toEqual([
        "[fr-FR] Hello 👋🏽",
        "[fr-FR] First line\nSecond line",
        "[fr-FR] مرحبا بكم",
        "[fr-FR] Shop now",
      ]);
      await app.apply("en-US");
      expect(post.texts()).toEqual([
        "Hello 👋🏽",
        "First line\nSecond line",
        "مرحبا بكم",
        "Shop now",
      ]);

      post.retype("Shop now", "Buy today");
      await app.upload();
      await waitForTexts(projectId, sourcePath!, [
        "Hello 👋🏽",
        "First line\nSecond line",
        "مرحبا بكم",
        "Buy today",
      ]);
      const changed = await readTexts(projectId, sourcePath!);
      expect(changed["Buy today"]).toEqual({ text: null, status: null });
      expect(changed["Hello 👋🏽"]?.text).toBe("[fr-FR] Hello 👋🏽");
      await app.translate("fr-FR");
      expect((await readTexts(projectId, sourcePath!))["Buy today"]?.text).toBe(
        "[fr-FR] Buy today",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.canva
  it(
    "refuses a deleted project, and source text from someone who is now a translator",
    async () => {
      const poster = canvaPage(["Shop now"]);
      const { page, admin, project, design, app } = await provisionDesign([poster]);
      await app.uploadAndTranslate("fr-FR");
      const [sourcePath] = await app.upload();

      const manager = await provisionWorkspaceMember(admin, "localization_manager");
      await page.context().clearCookies();
      const { accessToken } = await signInPlugin(page, canvaApp, manager);
      const theirs = openCanvaApp(design, accessToken);
      expect(await theirs.upload()).toEqual([sourcePath]);
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openMembersPage(page, admin);
      await changeMemberRole(page, manager.email, "translator");
      // A translator opens only the projects of their own teams.
      const teamId = await createTeam(project.organizationId, "Design");
      await setProjectTeam(project.projectId, teamId);
      await moveToTeam((await localIds(manager)).userId, teamId);

      poster.retype("Shop now", "Buy today");
      await expect(theirs.upload()).rejects.toMatchObject({ code: "source_upload_forbidden" });
      expect(await readVisibleSourceTexts(project.projectId, sourcePath!)).toEqual(["Shop now"]);
      // A translator can still bring translations into the design.
      poster.retype("Buy today", "Shop now");
      await theirs.apply("fr-FR");
      expect(poster.texts()).toEqual(["[fr-FR] Shop now"]);

      // The admin can open every project. The translator is not in this one's new team.
      await setProjectTeam(project.projectId, await createTeam(project.organizationId, "Closed"));
      await expect(theirs.apply("fr-FR")).rejects.toMatchObject({
        code: "canva_project_not_found",
      });
      await app.apply("en-US");
      expect(poster.texts()).toEqual(["Shop now"]);

      await db.delete(schema.projects).where(eq(schema.projects.id, project.projectId));
      // Deleting the project also clears the choice, so the app asks for another project.
      await expect(app.upload()).rejects.toMatchObject({ code: "canva_project_not_bound" });
      await expect(app.apply("fr-FR")).rejects.toMatchObject({ code: "canva_project_not_bound" });
    },
    TEST_TIMEOUT_MS,
  );
});
