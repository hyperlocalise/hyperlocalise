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

import { and, eq, sql } from "drizzle-orm";
import type { BrowserContext, Page, Request, Route } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { contentEditorConflictNoticeMessages as conflictMessages } from "../../packages/content-editor/working-together/conflict-notice.messages";
import { contentEditorSourceChangedMessages } from "../../packages/strings/describing-strings/source-changed-badge.messages";
import { contentEditorSegmentStatusMessages } from "../../packages/strings/describing-strings/string-status.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { persistFileJobTranslations } from "@/lib/projects/translations/project-translation-service";
import { persistKeyJobTranslations } from "@/lib/translation/key-translation-job";

import { getE2ePage, loginAsAdmin, loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  isSave,
  isSaveUrl,
  openContentEditor,
  openSecondEditor,
  pressSave,
  saveRowDraft,
  provisionEditorFixture,
  provisionFileTranslator,
  readApprovals,
  readRevisions,
  readTranslations,
  recordSaves,
  rowText,
  SAVED,
  seedTranslations,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** Long enough for a key press to have reached the server, had it sent anything. */
const NOTHING_SENT_MS = 2_000;
/** How long the slow-network case holds each save back. */
const SLOW_SAVE_MS = 5_000;
const FRENCH = "fr-FR";

const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: "Your basket", text: "Votre panier" },
  { key: "cart.open", sourceText: "Open the basket", text: "Ouvrir le panier" },
  { key: "cart.empty", sourceText: "The basket is empty" },
];
const [TITLE, OPEN, EMPTY] = STRINGS.map((string) => string.sourceText) as [string, string, string];

/**
 * A workspace owner with a project holding `STRINGS`, and a translator with a task on all of
 * them, who has the file open in the editor on the page.
 */
async function aTranslator() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, STRINGS);
  const first = await provisionFileTranslator(owner, project, file);
  await page.context().clearCookies();
  await loginAsIdentity(page, first.identity);
  await openContentEditor(page, project, file.sourcePath);
  return { page, owner, project, file, first };
}

/** `aTranslator`, and a second translator with the same task, not signed in yet. */
async function twoTranslators() {
  const setup = await aTranslator();
  const second = await provisionFileTranslator(setup.owner, setup.project, setup.file);
  return { ...setup, second };
}

/** Runs `use` with a second person's editor on the same file, and closes it afterwards. */
async function withSecondEditor<T>(
  opened: Promise<{ context: BrowserContext; page: Page }>,
  use: (page: Page) => Promise<T>,
) {
  const { context, page } = await opened;
  try {
    return await use(page);
  } finally {
    await context.close();
  }
}

/** The note under a string that asks whose text stays, or whether it still fits a new source. */
function conflictNotice(page: Page) {
  return page.getByTestId("content-editor-conflict-notice");
}

describe("two people, or a person and a job, editing the same file", () => {
  useE2eBrowser();

  describe("good paths", () => {
    // @journey editor.clash.different
    it(
      "keeps both saves when two translators change different strings",
      async () => {
        const { page, project, file, first, second } = await twoTranslators();

        await withSecondEditor(
          openSecondEditor(page, second.identity, project, file.sourcePath),
          async (other) => {
            await typeTranslation(page, editorRow(page, TITLE), "Mon panier");
            await typeTranslation(other, editorRow(other, OPEN), "Voir le panier");
            const [mine, theirs] = await Promise.all([
              saveRowDraft(page, editorRow(page, TITLE)),
              saveRowDraft(other, editorRow(other, OPEN)),
            ]);
            expect(mine.status()).toBe(200);
            expect(theirs.status()).toBe(200);

            await vi.waitFor(async () => {
              expect(await readTranslations(project.projectId)).toMatchObject({
                "cart.title": { text: "Mon panier", status: "draft" },
                "cart.open": { text: "Voir le panier", status: "draft" },
              });
            }, SAVED);
            expect(await readRevisions(file.keyIds["cart.title"]!)).toEqual([
              { actorUserId: first.userId, text: "Mon panier", status: "draft" },
            ]);
            expect(await readRevisions(file.keyIds["cart.open"]!)).toEqual([
              { actorUserId: second.userId, text: "Voir le panier", status: "draft" },
            ]);

            // The editor does not update live: each sees the other's text after a reload.
            await Promise.all([page.reload(), other.reload()]);
            await editorRow(page, OPEN)
              .filter({ hasText: "Voir le panier" })
              .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
            await editorRow(other, TITLE)
              .filter({ hasText: "Mon panier" })
              .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
          },
        );
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("bad paths", () => {
    /*
     * The rule for two people saving the same string: the second save is refused, not last save
     * wins. The editor sends the version of the text the person loaded, and the server refuses a
     * save over newer text (`stale_base`). The person keeps their typed text and is told someone
     * else changed it, so nothing is lost silently.
     */
    // @journey editor.clash
    it(
      "refuses the second save of the same string and keeps the second person's text in the box",
      async () => {
        const { page, project, file, first, second } = await twoTranslators();

        await withSecondEditor(
          openSecondEditor(page, second.identity, project, file.sourcePath),
          async (other) => {
            const theirRow = editorRow(other, TITLE);
            // Both have the string open, each on the text they loaded.
            await typeTranslation(other, theirRow, "Le panier de B");
            await typeTranslation(page, editorRow(page, TITLE), "Le panier de A");
            expect((await saveRowDraft(page, editorRow(page, TITLE))).status()).toBe(200);
            await vi.waitFor(async () => {
              expect((await readTranslations(project.projectId))["cart.title"]).toEqual({
                text: "Le panier de A",
                status: "draft",
              });
            }, SAVED);

            const refused = await saveRowDraft(other, theirRow);
            expect(refused.status()).toBe(409);
            expect(await refused.json()).toMatchObject({ error: "stale_base" });
            await conflictNotice(other).waitFor({
              state: "visible",
              timeout: UI_TIMEOUT_MS,
            });
            expect(await rowText(theirRow)).toBe("Le panier de B");

            expect((await readTranslations(project.projectId))["cart.title"]).toEqual({
              text: "Le panier de A",
              status: "draft",
            });
            expect(await readRevisions(file.keyIds["cart.title"]!)).toEqual([
              { actorUserId: first.userId, text: "Le panier de A", status: "draft" },
            ]);

            // A reload shows the second person the text that won.
            await other.reload();
            await editorRow(other, TITLE)
              .filter({ hasText: "Le panier de A" })
              .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
          },
        );
      },
      TEST_TIMEOUT_MS,
    );

    /*
     * The approval changes the string after the translator loaded it, so the first save is refused
     * as stale. The editor then loads the approved string and keeps the typed text; saving again
     * is refused because a translator may not change approved text (`cat_translation_approved`).
     */
    // @journey editor.clash.approved
    it(
      "refuses a translator's save over a string a manager approved while they typed",
      async () => {
        const { page, owner, project, file } = await aTranslator();
        const row = editorRow(page, OPEN);
        await typeTranslation(page, row, "Afficher le panier");

        await withSecondEditor(
          openSecondEditor(page, owner, project, file.sourcePath),
          async (manager) => {
            await approveTranslation(editorRow(manager, OPEN));
            await vi.waitFor(async () => {
              expect((await readApprovals(project.projectId))["cart.open"]).toMatchObject({
                text: "Ouvrir le panier",
                status: "approved",
              });
            }, SAVED);
          },
        );

        expect(await rowText(row)).toBe("Afficher le panier");
        const stale = await saveRowDraft(page, row);
        expect(stale.status()).toBe(409);
        expect(await stale.json()).toMatchObject({ error: "stale_base" });
        await conflictNotice(page)
          .filter({ hasText: "Ouvrir le panier" })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await rowText(row)).toBe("Afficher le panier");

        // The editor has loaded the approved string now; the typed text is still unsaved.
        const refused = await saveRowDraft(page, row);
        expect(refused.status()).toBe(409);
        expect(await refused.json()).toMatchObject({ error: "cat_translation_approved" });
        expect(await rowText(row)).toBe("Afficher le panier");
        expect((await readTranslations(project.projectId))["cart.open"]).toEqual({
          text: "Ouvrir le panier",
          status: "approved",
        });
      },
      TEST_TIMEOUT_MS,
    );

    /*
     * A save says which source it translates, so one made on the old source is refused. The typed
     * text stays, and the row asks whether it still fits the new source (HL-2504).
     */
    // @journey editor.clash.source
    it(
      "refuses a save made on the old source after a new source upload, and asks whether the text still fits",
      async () => {
        const page = getE2ePage();
        await page.context().clearCookies();
        const identity = await loginAsAdmin(page);
        const project = await provisionNativeProjectFixture(identity, "Source update E2E");
        const name = `cart-${randomUUID().slice(0, 8)}.json`;
        const sourceFile = (strings: Record<string, string>) => ({
          name,
          mimeType: "application/json",
          content: `${JSON.stringify(strings, null, 2)}\n`,
        });
        const firstVersion = { title: TITLE, open: OPEN };
        const secondVersion = { title: TITLE, open: "View the basket" };

        await uploadFileInBrowser(page, project, sourceFile(firstVersion));
        await vi.waitFor(async () => {
          expect(Object.keys(await readSourceTexts(project.projectId)).sort()).toEqual([
            "open",
            "title",
          ]);
        }, BACKGROUND_WORK);
        await seedTranslations(project, FRENCH, {
          title: { text: "Votre panier", status: "approved" },
          open: { text: "Ouvrir le panier", status: "approved" },
        });

        await openContentEditor(page, project, name);
        const row = editorRow(page, OPEN);
        await typeTranslation(page, row, "Afficher le panier");

        // The new source goes up from another tab, while the editor stays open.
        const uploader = await page.context().newPage();
        try {
          await uploadFileInBrowser(uploader, project, sourceFile(secondVersion));
        } finally {
          await uploader.close();
        }
        await vi.waitFor(async () => {
          expect((await readSourceTexts(project.projectId)).open).toBe(secondVersion.open);
          expect((await readApprovals(project.projectId)).open).toMatchObject({
            text: "Ouvrir le panier",
            sourceOutdated: true,
          });
        }, BACKGROUND_WORK);

        const refused = await saveRowDraft(page, row);
        expect(refused.status()).toBe(409);
        expect(await refused.json()).toMatchObject({ error: "source_changed" });
        await conflictNotice(page)
          .getByRole("button", { name: uiText(conflictMessages.stillFits) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await rowText(page.locator("[data-segment-row][data-focused]"))).toBe(
          "Afficher le panier",
        );
        expect((await readApprovals(project.projectId)).open).toMatchObject({
          text: "Ouvrir le panier",
          sourceOutdated: true,
        });

        // The editor does not update live: a reload shows the new source, and its status says
        // the source changed.
        await page.reload();
        await editorRow(page, secondVersion.open)
          .getByRole("img", {
            name: uiText(contentEditorSegmentStatusMessages.statusDotAria, {
              status: uiText(contentEditorSegmentStatusMessages.needsReview),
            }),
            exact: true,
          })
          .hover({ timeout: UI_TIMEOUT_MS });
        await page
          .locator('[data-slot="tooltip-content"]')
          .filter({ hasText: uiText(contentEditorSourceChangedMessages.badge) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      },
      TEST_TIMEOUT_MS,
    );

    /*
     * A key translation job keeps a translation someone changed after the job was planned. The
     * job's write is called directly, as its workflow step does, so the order is certain.
     */
    // @journey translate.people
    it(
      "keeps the translator's save when a key translation job planned before it writes the string",
      async () => {
        const { page, project, file } = await aTranslator();
        const { organizationId, projectId } = project;
        const jobId = `job_${randomUUID()}`;
        const workflowRunId = `wrun_${randomUUID()}`;
        await insertJobs(db, {
          values: {
            id: jobId,
            organizationId,
            projectId,
            ownerUserId: project.userId,
            assigneeType: "agent",
            kind: "translation",
            status: "running",
            workflowRunId,
            inputPayload: { sourceLocale: "en-US", targetLocales: [FRENCH] },
          },
        });
        // Database time, as the job's plan records it.
        const {
          rows: [{ now: plannedAt }],
        } = (await db.execute(sql`select now()::text as now`)) as unknown as {
          rows: Array<{ now: string }>;
        };

        await typeTranslation(page, editorRow(page, EMPTY), "Le panier est vide");
        expect((await saveRowDraft(page, editorRow(page, EMPTY))).status()).toBe(200);
        await vi.waitFor(async () => {
          expect((await readTranslations(projectId))["cart.empty"]).toEqual({
            text: "Le panier est vide",
            status: "draft",
          });
        }, SAVED);

        const written = await persistKeyJobTranslations({
          organizationId,
          projectId,
          jobId,
          workflowRunId,
          plannedAt,
          translationKeyId: file.keyIds["cart.empty"]!,
          sourceText: EMPTY,
          sourceLocale: "en-US",
          overwriteUnapproved: true,
          translations: [{ locale: FRENCH, text: "Panier vide (machine)" }],
        });
        expect(written).toEqual({ status: "saved", locales: [], repeatedLocales: [] });
        expect((await readTranslations(projectId))["cart.empty"]).toEqual({
          text: "Le panier est vide",
          status: "draft",
        });
      },
      TEST_TIMEOUT_MS,
    );

    /*
     * A file translation job keeps a translation someone changed after the job started. Its
     * write is called directly, as the sandbox workflow's step does; the Go pipeline
     * (`projecttm.PersistProjectTranslations`) follows the same rule and has its own tests.
     */
    // @journey translate.people
    it(
      "keeps the translator's save when a file translation job started before it writes the string",
      async () => {
        const { page, project, file } = await aTranslator();
        const { organizationId, projectId } = project;
        const jobId = `job_${randomUUID()}`;
        await insertJobs(db, {
          values: {
            id: jobId,
            organizationId,
            projectId,
            ownerUserId: project.userId,
            assigneeType: "agent",
            kind: "translation",
            status: "running",
            inputPayload: { sourceLocale: "en-US", targetLocales: [FRENCH] },
          },
        });

        await typeTranslation(page, editorRow(page, EMPTY), "Le panier est vide");
        expect((await saveRowDraft(page, editorRow(page, EMPTY))).status()).toBe(200);
        await vi.waitFor(async () => {
          expect((await readTranslations(projectId))["cart.empty"]).toEqual({
            text: "Le panier est vide",
            status: "draft",
          });
        }, SAVED);

        const written = await persistFileJobTranslations({
          organizationId,
          projectId,
          jobId,
          sourcePath: file.sourcePath,
          sourceLocale: "en-US",
          targetLocale: FRENCH,
          sourceEntries: { "cart.empty": EMPTY },
          targetEntries: { "cart.empty": "Panier vide (machine)" },
        });
        expect(written).toEqual({ matchedKeyCount: 1, unsavedKeys: ["cart.empty"] });
        expect((await readTranslations(projectId))["cart.empty"]).toEqual({
          text: "Le panier est vide",
          status: "draft",
        });
        expect(await readRevisions(file.keyIds["cart.empty"]!)).toHaveLength(1);
      },
      TEST_TIMEOUT_MS,
    );

    /*
     * The editor's token is held in memory, so clearing cookies alone does not end it: the save
     * route answers 401 as go-svc does for an expired session. The editor asks the person to sign
     * in again in a new tab, and keeps the text so they can save it once they have.
     */
    // @journey editor.type.failed
    it(
      "asks the person to sign in again in a new tab when the session has expired, and keeps the text",
      async () => {
        const { page, project, first } = await aTranslator();
        const before = await readTranslations(project.projectId);
        const row = editorRow(page, TITLE);
        await typeTranslation(page, row, "Mon panier");

        await page.context().clearCookies();
        const unauthorized = (route: Route) =>
          route.fulfill({
            status: 401,
            headers: { "access-control-allow-origin": "*" },
            json: { error: "unauthorized", message: "Session expired" },
          });
        await page.route(isSaveUrl, unauthorized);
        // The sign-in tab is closed whatever happens, so it never lingers into later tests.
        let signInPage: Page | undefined;
        try {
          try {
            const refused = await saveRowDraft(page, row);
            expect(refused.status()).toBe(401);
            const prompt = page
              .locator("[data-sonner-toast]")
              .filter({ hasText: uiText(useContentEditorMutationsMessages.sessionExpired) });
            await prompt.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
            expect(await rowText(row)).toBe("Mon panier");
            expect(await readTranslations(project.projectId)).toEqual(before);

            // Sign in opens in a new tab, and asks to come back to this editor.
            const isSignIn = (request: Request) =>
              new URL(request.url()).pathname === "/auth/sign-in";
            let signInRequest: Request;
            [signInPage, signInRequest] = await Promise.all([
              page.context().waitForEvent("page", { timeout: UI_TIMEOUT_MS }),
              page
                .context()
                .waitForEvent("request", { predicate: isSignIn, timeout: UI_TIMEOUT_MS }),
              prompt
                .getByRole("button", {
                  name: uiText(useContentEditorMutationsMessages.signInAgain),
                })
                .click(),
            ]);
            const returnTo = new URL(signInRequest.url()).searchParams.get("returnTo");
            expect(returnTo?.split("?")[0]).toBe(new URL(page.url()).pathname);
          } finally {
            await page.unroute(isSaveUrl, unauthorized);
          }

          // Signed in again in that tab, the text left in the editor saves.
          await loginAsIdentity(signInPage!, first.identity);
          await signInPage!.close();
          expect((await saveRowDraft(page, row)).status()).toBe(200);
          await vi.waitFor(async () => {
            expect((await readTranslations(project.projectId))["cart.title"]).toEqual({
              text: "Mon panier",
              status: "draft",
            });
          }, SAVED);
        } finally {
          if (signInPage && !signInPage.isClosed()) await signInPage.close();
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.type.failed
    it(
      "sends one save and records one revision when Mod+S is pressed twice on a slow network",
      async () => {
        const { page, project, file } = await aTranslator();
        const row = editorRow(page, EMPTY);
        await typeTranslation(page, row, "Le panier est vide");

        const slow = async (route: Route) => {
          if (!isSave(route.request())) return route.fallback();
          await new Promise((resolve) => setTimeout(resolve, SLOW_SAVE_MS));
          await route.continue();
        };
        await page.route(isSaveUrl, slow);
        const { saves, stop } = recordSaves(page);
        try {
          const [saved] = await Promise.all([
            page.waitForResponse((response) => isSave(response.request()), {
              timeout: SLOW_SAVE_MS + UI_TIMEOUT_MS,
            }),
            (async () => {
              // Press Mod+S again while the first save is on its way.
              await pressSave(row);
              await pressSave(row);
            })(),
          ]);
          expect(saved.status()).toBe(200);
          await page.waitForTimeout(NOTHING_SENT_MS);
          expect(saves).toHaveLength(1);
        } finally {
          stop();
          await page.unroute(isSaveUrl, slow);
        }
        expect((await readTranslations(project.projectId))["cart.empty"]).toEqual({
          text: "Le panier est vide",
          status: "draft",
        });
        expect(await readRevisions(file.keyIds["cart.empty"]!)).toHaveLength(1);
      },
      TEST_TIMEOUT_MS,
    );
  });
});

/** The source text of each visible string of a project, by key. */
async function readSourceTexts(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    );
  return Object.fromEntries(rows.map(({ key, sourceText }) => [key, sourceText]));
}
