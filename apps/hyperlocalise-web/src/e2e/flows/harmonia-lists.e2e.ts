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
 * Lists of projects, files, tasks and guidelines with the workspace-harmonia-reads flag on
 * (HL-1121): a returning person sees them at once, and they follow what others change, as does the
 * progress of files. A freelancer
 * follows their own tasks only. Without the flag nothing is kept.
 *
 * The test writes the rows that another person or service would write, and Harmonia finds them there.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { navUserMessages } from "@/components/app-shell/nav-user.messages";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { projectDialogMessages } from "@/packages/projects/editing-projects/project-dialog.messages";
import { projectsPageViewMessages } from "@/packages/projects/tracking-projects/projects-page-view.messages";
import { projectsTableMessages } from "@/packages/projects/tracking-projects/projects-table.messages";

import { e2eUrl, organizationPath, organizationProjectsPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  provisionEditorFixture,
  seedSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { guidelineRow, provisionGuidelineWorld } from "../helpers/guideline-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  jobCheckbox,
  openJobsList,
  provisionJobsBulkFixture,
  seedTask,
} from "../helpers/jobs-bulk-fixture";
import { chooseMenuItem } from "../helpers/library-fixture";
import { fileRow, gotoFilesPage } from "../helpers/project-files";
import { uiPattern, uiText } from "../helpers/ui-text";
import { seedPersonTasks } from "../helpers/person-task-fixture";
import { makeVendorTeamManager, moveToVendorTeam } from "../helpers/vendor-task-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 180_000;
const UI = { timeout: 30_000 };
/** Harmonia looks every 2 seconds, and a page reads at most every 5, after up to 2 at random. */
const LIVE = { timeout: 30_000 };
/** Longer than several looks of Harmonia and reads of a page. */
const QUIET_MS = 15_000;

const STRINGS: SeededString[] = [{ key: "cart.title", sourceText: "Your basket" }];

/** go-svc's answers to the list of projects, and to a project's list of files. */
const PROJECT_LIST = /\/v1\/orgs\/[^/]+\/projects$/;
const FILE_LIST = /\/v1\/orgs\/[^/]+\/projects\/[^/]+\/files$/;
const FILE_PROGRESS = /\/v1\/orgs\/[^/]+\/projects\/[^/]+\/file-progress$/;
const TASK_LIST = /\/v1\/orgs\/[^/]+\/jobs$/;

/** Keeps the server's answer to a list back until it is released. */
async function holdList(page: Page, list: RegExp) {
  const isList = (url: URL) => list.test(url.pathname);
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let asked = 0;
  await page.route(isList, async (route) => {
    if (route.request().method() === "GET") {
      asked++;
      await released;
    }
    // The page may have gone on without the answer.
    await route.continue().catch(() => undefined);
  });
  return {
    asked: () => asked,
    async release() {
      release();
      await page.unroute(isList);
    },
  };
}

/** Counts the page's reads of a list. */
function countReads(page: Page, list: RegExp) {
  let count = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && list.test(new URL(request.url()).pathname)) count++;
  });
  return () => count;
}

/**
 * The first part of the query of each answer that the browser keeps for the next visit to this
 * workspace. The tests share a browser, which can hold another workspace's too.
 */
function savedAnswers(page: Page, { organizationId }: { organizationId: string }) {
  return page.evaluate(async (workspace) => {
    const databases = await indexedDB.databases();
    if (!databases.some(({ name }) => name === "content-editor")) return [];
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const opening = indexedDB.open("content-editor");
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const database = opening.result;
        const reading = database.transaction("queues").objectStore("queues").getAllKeys();
        reading.onerror = () => reject(reading.error);
        reading.onsuccess = () => {
          database.close();
          resolve(reading.result);
        };
      };
    });
    // An answer's key is [user, workspace, "answer", id], and an id is [version, language, query].
    return (keys as string[][])
      .filter((key) => key[1] === workspace && key[2] === "answer")
      .map((key) => {
        const [, , query] = JSON.parse(key[3]!) as string[];
        return (JSON.parse(query!) as string[])[0]!;
      });
  }, organizationId);
}

const waitForSavedAnswer = (page: Page, project: NativeProjectFixture, query: string) =>
  vi.waitFor(async () => expect(await savedAnswers(page, project)).toContain(query), {
    timeout: UI.timeout,
    interval: 250,
  });

function projectLink(page: Page, name: string) {
  return page
    .getByRole("table", { name: uiText(projectsPageViewMessages.pageTitle) })
    .getByRole("link", { name, exact: true });
}

const openProjects = (page: Page, { organizationSlug }: NativeProjectFixture) =>
  openPage(page, organizationProjectsPath(organizationSlug), "page-projects");

const renameProject = ({ projectId }: NativeProjectFixture, name: string) =>
  db.update(schema.projects).set({ name }).where(eq(schema.projects.id, projectId));

describe("lists of projects and files, live", () => {
  useE2eBrowser();
  // The tests share one page.
  afterEach(() => getE2ePage().unrouteAll({ behavior: "ignoreErrors" }));

  async function setUp({ live }: { live: boolean }) {
    const page = getE2ePage();
    await page.context().clearCookies();
    const owner = await loginAsAdmin(page);
    const { project, file } = await provisionEditorFixture(owner, STRINGS);
    if (live) await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
    return { page, project, file };
  }

  // @journey project.find > files.tree
  it(
    "shows a returning person their projects and files before the server answers",
    async () => {
      const { page, project, file } = await setUp({ live: true });
      await openProjects(page, project);
      await projectLink(page, project.projectName).waitFor({ state: "visible", ...UI });
      await waitForSavedAnswer(page, project, "translation-projects");
      await gotoFilesPage(page, project);
      await fileRow(page, file.sourcePath).waitFor({ state: "visible", ...UI });
      await waitForSavedAnswer(page, project, "project-files");

      const files = await holdList(page, FILE_LIST);
      await page.reload({ waitUntil: "domcontentloaded" });
      await fileRow(page, file.sourcePath).waitFor({ state: "visible", ...UI });
      await vi.waitFor(() => expect(files.asked()).toBeGreaterThan(0), UI);
      await files.release();

      // What changed since the last visit shows once the server answers.
      const projects = await holdList(page, PROJECT_LIST);
      const renamed = `${project.projectName} renamed`;
      await openProjects(page, project);
      await projectLink(page, project.projectName).waitFor({ state: "visible", ...UI });
      await vi.waitFor(() => expect(projects.asked()).toBeGreaterThan(0), UI);
      await renameProject(project, renamed);
      await projects.release();
      await projectLink(page, renamed).waitFor({ state: "visible", ...LIVE });
      await projectLink(page, project.projectName).waitFor({ state: "detached", ...UI });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.find > files.tree
  it(
    "follows projects and files that change elsewhere, and reads nothing while nothing changes",
    async () => {
      const { page, project, file } = await setUp({ live: true });
      await openProjects(page, project);
      await projectLink(page, project.projectName).waitFor({ state: "visible", ...UI });
      const renamed = `${project.projectName} renamed`;
      await renameProject(project, renamed);
      await projectLink(page, renamed).waitFor({ state: "visible", ...LIVE });

      await gotoFilesPage(page, project);
      await fileRow(page, file.sourcePath).waitFor({ state: "visible", ...UI });
      const added = "locales/added-elsewhere.json";
      await seedSourceFile(project, added, STRINGS);
      await fileRow(page, added).waitFor({ state: "visible", ...LIVE });

      // Reads that the last change asked for.
      await page.waitForTimeout(QUIET_MS);
      const reads = [countReads(page, PROJECT_LIST), countReads(page, FILE_LIST)];
      await page.waitForTimeout(QUIET_MS);
      expect(reads.map((count) => count())).toEqual([0, 0]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.tree
  it(
    "counts a file's progress again when someone translates it, and does not read the files",
    async () => {
      const { page, project, file } = await setUp({ live: true });
      await gotoFilesPage(page, project);
      await fileRow(page, file.sourcePath).waitFor({ state: "visible", ...UI });
      // The reads that opening the page asks for.
      await page.waitForTimeout(QUIET_MS);

      const fileReads = countReads(page, FILE_LIST);
      const counted = page.waitForResponse(async (response) => {
        if (!FILE_PROGRESS.test(new URL(response.url()).pathname) || !response.ok()) return false;
        const { files } = (await response.json()) as {
          files: { sourcePath: string; translationProgress: number }[];
        };
        return files.some(
          ({ sourcePath, translationProgress }) =>
            sourcePath === file.sourcePath && translationProgress > 0,
        );
      }, LIVE);
      await seedTranslations(project, "fr-FR", {
        "cart.title": { text: "Votre panier", status: "approved" },
      });
      await counted;
      expect(fileReads()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit
  it(
    "keeps someone else's change when a project is edited from the last visit's list",
    async () => {
      const { page, project } = await setUp({ live: true });
      await openProjects(page, project);
      await projectLink(page, project.projectName).waitFor({ state: "visible", ...UI });
      await waitForSavedAnswer(page, project, "translation-projects");

      const targetLocales = ["fr-FR", "de-DE"];
      const projects = await holdList(page, PROJECT_LIST);
      // Leaves the page first, so that it does not hear of the change.
      await page.goto(e2eUrl("/robots.txt"));
      await db
        .update(schema.projects)
        .set({ targetLocales })
        .where(eq(schema.projects.id, project.projectId));
      await openProjects(page, project);
      await projectLink(page, project.projectName).waitFor({ state: "visible", ...UI });

      await chooseMenuItem(
        page,
        page.getByRole("button", {
          name: uiText(projectsTableMessages.actionsForProject, {
            projectName: project.projectName,
          }),
          exact: true,
        }),
        uiText(projectsTableMessages.editProject),
      );
      const dialog = page.getByRole("dialog", {
        name: uiText(projectsPageViewMessages.editProjectTitle),
      });
      const renamed = `${project.projectName} renamed`;
      await dialog
        .getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) })
        .fill(renamed);
      await dialog
        .getByRole("button", { name: uiText(projectDialogMessages.saveProject), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", ...UI });
      await projects.release();
      await projectLink(page, renamed).waitFor({ state: "visible", ...LIVE });

      const [saved] = await db
        .select({ name: schema.projects.name, targetLocales: schema.projects.targetLocales })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.projectId));
      expect(saved).toEqual({ name: renamed, targetLocales });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs
  it(
    "shows a returning person their tasks at once, and follows tasks that change elsewhere",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const fixture = await provisionJobsBulkFixture(admin);
      await enableWorkspaceFlag(admin, WORKSPACE_HARMONIA_READS_FLAG);
      const first = await seedTask(fixture, "Known task");
      await openJobsList(page, fixture.organizationSlug);
      await jobCheckbox(page, first).waitFor({ state: "visible", ...UI });

      const second = await seedTask(fixture, "Task added elsewhere");
      await jobCheckbox(page, second).waitFor({ state: "visible", ...LIVE });
      await vi.waitFor(
        async () =>
          expect(await savedAnswers(page, fixture)).toEqual(expect.arrayContaining(["jobs"])),
        { timeout: UI.timeout, interval: 250 },
      );

      const tasks = await holdList(page, TASK_LIST);
      await page.reload({ waitUntil: "domcontentloaded" });
      await jobCheckbox(page, first).waitFor({ state: "visible", ...UI });
      await vi.waitFor(() => expect(tasks.asked()).toBeGreaterThan(0), UI);
      await tasks.release();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.vendor
  it(
    "follows a freelancer's own tasks, and asks for nothing when someone else's change",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { project } = await provisionEditorFixture(admin, STRINGS);
      const add = (firstName: string) =>
        addTeammate(admin, project.organizationId, "translator", { firstName, lastName: "Lancer" });
      const freelancer = await add("Freya");
      const colleague = await add("Vera");
      const { teamId } = await makeVendorTeamManager(colleague.identity);
      await enableWorkspaceFlag(admin, WORKSPACE_HARMONIA_READS_FLAG);
      await switchTo(page, freelancer);
      await moveToVendorTeam(teamId, [freelancer.userId]);
      await openPage(page, organizationPath(project.organizationSlug, "/my-jobs"), "page-my-jobs");

      const title = "Translate the basket";
      await seedPersonTasks(project, project.userId, [{ title, ownerUserId: freelancer.userId }]);
      const row = page.getByTestId("page-my-jobs").getByText(title, { exact: true }).first();
      await row.waitFor({ state: "visible", ...LIVE });

      // Reads that the last change asked for.
      await page.waitForTimeout(QUIET_MS);
      const reads = countReads(page, TASK_LIST);
      const [theirs] = await seedPersonTasks(project, project.userId, [
        { title: "Someone else's work", ownerUserId: colleague.userId },
      ]);
      await updateJobs(db, {
        set: { status: "succeeded" },
        where: eq(schema.jobs.id, theirs!.id),
      });
      await page.waitForTimeout(QUIET_MS);
      expect(reads()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.assign
  it(
    "follows guidelines that change elsewhere",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      await enableWorkspaceFlag(world.identity, WORKSPACE_HARMONIA_READS_FLAG);
      await openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines");
      const title = "Added elsewhere.txt";
      await db.insert(schema.guidelineDocuments).values({
        organizationId: world.organizationId,
        title,
        filename: title,
        contentType: "text/plain",
        byteSize: 4,
        storageLocationId: "e2e",
        storageKey: `guidelines/${world.organizationId}/added-elsewhere`,
        content: "Text",
        status: "ready",
      });
      await guidelineRow(page, title).waitFor({ state: "visible", ...LIVE });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.signin.out
  it(
    "leaves no list in the browser after signing out",
    async () => {
      const { page, project } = await setUp({ live: true });
      await openProjects(page, project);
      await waitForSavedAnswer(page, project, "translation-projects");

      await page.getByRole("button", { name: uiPattern(navUserMessages.openAccountMenu) }).click();
      await page.getByRole("menuitem", { name: uiText(navUserMessages.logOut) }).click();
      await page.waitForURL(
        (url) => !url.pathname.includes("/org/") && !url.pathname.includes("/auth/sign-out"),
        UI,
      );
      // Signing out can end on the sign-in service, which cannot see what the app has saved.
      await page.goto(e2eUrl("/robots.txt"));
      expect(await savedAnswers(page, project)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.find
  it(
    "keeps no list and opens no live connection in a workspace without the flag",
    async () => {
      const { page, project } = await setUp({ live: false });
      const connections: string[] = [];
      page.on("websocket", (socket) => {
        if (socket.url().includes("/v1/harmonia/connect")) connections.push(socket.url());
      });
      await openProjects(page, project);
      await projectLink(page, project.projectName).waitFor({ state: "visible", ...UI });
      // Time to save the list and to connect, which it must not do.
      await page.waitForTimeout(5_000);
      expect(await savedAnswers(page, project)).toEqual([]);
      expect(connections).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
