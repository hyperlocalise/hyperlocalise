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
 *
 * With the workspace-harmonia-reads flag on, an open editor follows its strings live (HL-1107):
 * changes made through the public API, by a job or by another person appear without a refresh, and
 * a file opened before shows its strings before the server answers.
 *
 * Each step leaves a picture in test-results/e2e/content-editor-live/. go-svc must run with
 * HARMONIA_GATEWAY_ENABLED=true.
 */
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import type { Page, Request } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorLockedStringMessages } from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { persistKeyJobTranslations } from "@/lib/translation/key-translation-job";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { openPanel } from "../helpers/editor-actions";
import {
  contentEditorUrl,
  editorRow,
  lockString,
  openContentEditor,
  openRow,
  openSecondEditor,
  provisionEditorFixture,
  provisionFileTranslator,
  readTranslations,
  rowText,
  saveRowDraft,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
/** A change reaches the editor in about a second. More means it came some other way. */
const LIVE = { timeout: 10_000 };
const UI = { timeout: 30_000 };
const FRENCH = "fr-FR";
const PICTURES = "test-results/e2e/content-editor-live";

const TITLE = "Your basket";
const OPEN = "Open the basket";
const EMPTY = "The basket is empty";
const PAY = "Pay now";
const HELP = "Get help";
const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: TITLE, text: "Votre panier" },
  { key: "cart.open", sourceText: OPEN, text: "Ouvrir le panier" },
  { key: "cart.empty", sourceText: EMPTY },
  { key: "cart.pay", sourceText: PAY, text: "Payer" },
  { key: "cart.help", sourceText: HELP, text: "Aide" },
];

/** The requests that read strings, translations or comments over REST. */
function isEditorRead(request: Request) {
  const { pathname } = new URL(request.url());
  return (
    /\/files\/detail\/cat\/(queue|target|targets|comments)/.test(pathname) &&
    ["GET", "POST"].includes(request.method())
  );
}

function recordReads(page: Page) {
  const reads: string[] = [];
  page.on("request", (request) => {
    if (isEditorRead(request)) reads.push(new URL(request.url()).pathname);
  });
  return reads;
}

const picture = (page: Page, name: string) => page.screenshot({ path: `${PICTURES}/${name}.png` });

const shows = (page: Page, sourceText: string, text: string, options = LIVE) =>
  editorRow(page, sourceText)
    .filter({ hasText: text })
    .waitFor({ state: "visible", ...options });

/** Waits until the open editor follows its file. */
async function liveEditor(page: Page, open: () => Promise<unknown>) {
  const [socket] = await Promise.all([
    page.waitForEvent("websocket", {
      predicate: (candidate) => candidate.url().includes("/v1/harmonia/connect"),
      ...UI,
    }),
    open(),
  ]);
  await socket.waitForEvent("framereceived", UI).catch(() => undefined);
}

describe("an open editor that reads from Harmonia", () => {
  useE2eBrowser();

  it(
    "shows other people's changes without a refresh, and a visited file at once",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, STRINGS);
      const { organizationId, projectId } = project;
      const translator = await provisionFileTranslator(owner, project, file, {
        firstName: "Tess",
        lastName: "Translator",
      });
      const { secret } = await createApiKey(page, owner);
      await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
      const putTranslation = (key: string, text: string) =>
        publicApiJson(
          secret,
          `/v1/projects/${projectId}/strings/${file.keyIds[key]}/translations/${FRENCH}`,
          200,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, status: "needs_review" }),
          },
        );

      // 1. The file opens and its live connection starts.
      await liveEditor(page, () => openContentEditor(page, project, file.sourcePath));
      await shows(page, TITLE, "Votre panier", UI);
      await picture(page, "01-file-open");
      // Gone if anything reloads the page.
      await page.evaluate(() => Object.assign(window, { sameVisit: true }));
      const reads = recordReads(page);

      // 2. The public API.
      await putTranslation("cart.open", "Voir le panier (API)");
      await shows(page, OPEN, "Voir le panier (API)");
      await picture(page, "02-public-api-change");

      // 3. A translation job, whose write is called as its workflow step does.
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
      const {
        rows: [{ now: plannedAt }],
      } = (await db.execute(sql`select now()::text as now`)) as unknown as {
        rows: Array<{ now: string }>;
      };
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
        translations: [{ locale: FRENCH, text: "Le panier est vide (job)" }],
      });
      expect(written).toEqual({ status: "saved", locales: [FRENCH] });
      await shows(page, EMPTY, "Le panier est vide (job)");
      await picture(page, "03-job-change");

      // 4. Another person's save in their own editor, which goes over REST.
      const second = await openSecondEditor(page, translator.identity, project, file.sourcePath);
      try {
        const other = second.page;
        await typeTranslation(other, editorRow(other, PAY), "Payer maintenant");
        expect((await saveRowDraft(other, editorRow(other, PAY))).status()).toBe(200);
        await picture(other, "04a-teammate-saves");
        await shows(page, PAY, "Payer maintenant");
        await picture(page, "04b-teammate-save-arrives");
      } finally {
        await second.context.close();
      }

      // 5. A comment on the open string.
      await openRow(editorRow(page, TITLE));
      await openPanel(page, "comments");
      await db.insert(schema.projectTranslationComments).values({
        organizationId,
        projectId,
        translationKeyId: file.keyIds["cart.title"]!,
        targetLocale: FRENCH,
        type: "comment",
        text: "Is this the page title?",
        authorUserId: translator.userId,
      });
      const comments = page.locator("[data-inspector-comments]");
      const comment = comments.getByRole("listitem").filter({ hasText: "Is this the page title?" });
      await comment.first().waitFor(LIVE);
      expect(await comment.first().innerText()).toContain("Tess Translator");
      await picture(page, "05-comment-arrives");

      // 6. A lock.
      await lockString(project, file.keyIds["cart.help"]!);
      // The row's status dot names the lock when the pointer is over it.
      const lockNotice = page
        .locator('[data-slot="tooltip-content"]')
        .filter({ hasText: uiText(contentEditorLockedStringMessages.locked) });
      await vi.waitFor(async () => {
        await page.mouse.move(0, 0);
        await editorRow(page, HELP).getByRole("img").first().hover();
        await lockNotice.waitFor({ state: "visible", timeout: 1_000 });
      }, LIVE);
      await picture(page, "06-lock-arrives");

      // None of that came from a reload or from reading the list again.
      expect(await page.evaluate(() => "sameVisit" in window)).toBe(true);
      expect(reads.filter((path) => path.endsWith("/queue"))).toEqual([]);

      // 7. Text being typed is never replaced, and cannot silently overwrite the newer text.
      const typing = editorRow(page, OPEN);
      await typeTranslation(page, typing, "Mon texte en cours");
      await putTranslation("cart.open", "Voir le panier (API 2)");
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      expect(await rowText(typing)).toBe("Mon texte en cours");
      const refused = await saveRowDraft(page, typing);
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ error: "stale_base" });
      expect(await rowText(typing)).toBe("Mon texte en cours");
      expect((await readTranslations(projectId))["cart.open"]?.text).toBe("Voir le panier (API 2)");
      await picture(page, "07-typed-text-kept");

      // 8. The file is opened again. The server's list is held back, so what shows is the copy
      // kept in the browser, brought up to date by the live connection.
      page.once("dialog", (dialog) => void dialog.accept());
      await page.goto("about:blank");
      await putTranslation("cart.pay", "Régler (pendant l'absence)");
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      await page.route(
        (url) => /\/files\/detail\/cat\/(queue|target)/.test(url.pathname),
        async (route) => {
          await released;
          await route.continue().catch(() => undefined);
        },
      );
      await page.goto(contentEditorUrl(project, file.sourcePath), {
        waitUntil: "domcontentloaded",
        ...UI,
      });
      await shows(page, TITLE, "Votre panier", UI);
      await shows(page, EMPTY, "Le panier est vide (job)");
      await shows(page, PAY, "Régler (pendant l'absence)");
      await picture(page, "08-visited-file-before-server-answers");
      release();
      await page.unrouteAll({ behavior: "wait" });

      // 9. Without a socket the editor reads over REST, as before.
      await page.routeWebSocket(/\/v1\/harmonia\/connect/, (socket) => void socket.close());
      await putTranslation("cart.title", "Votre panier (sans socket)");
      await page.reload({ waitUntil: "domcontentloaded" });
      await shows(page, TITLE, "Votre panier (sans socket)", UI);
      await picture(page, "09-no-socket-falls-back");
    },
    TEST_TIMEOUT_MS,
  );
});
