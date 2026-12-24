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
 * Two people work in one file with the workspace-harmonia-reads flag on, from opening it to coming
 * back to it and having the flag switched off: they see each other's changes in every layout of a
 * string file (HL-1107) and where the other is (HL-1109), save and comment through Harmonia, also
 * without a connection (HL-1108), and choose when both changed a string (HL-1110).
 *
 * It is one flow, so each step starts from what the one before it left. Each step leaves a picture
 * in test-results/e2e/content-editor-live/.
 */
import { eq } from "drizzle-orm";
import type { Locator, Page, WebSocketRoute } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { navUserMessages } from "@/components/app-shell/nav-user.messages";
import { contentEditorSegmentRevisionsMessages } from "@/components/content-editor/activity-log/content-editor-segment-revisions.messages";
import { contentEditorConflictNoticeMessages as conflictMessages } from "@/components/content-editor/conflicts/content-editor-conflict-notice.messages";
import { groupMessages } from "@/components/content-editor/groups/content-editor-groups.messages";
import { contentEditorNewStringsMessages as newStringsMessages } from "@/components/content-editor/queue/content-editor-new-strings.messages";
import { contentEditorPresenceMessages as presenceMessages } from "@/components/content-editor/presence/content-editor-presence.messages";
import { contentEditorRejectionMessages } from "@/components/content-editor/project-file/live-sync/content-editor-rejection.messages";
import { contentEditorSegmentActionsMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorWorkspaceMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorSyncStatusMessages as syncMessages } from "@/components/content-editor/sync-status/content-editor-sync-status.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  chooseDisplayOption,
  chooseStringAction,
  contentEditorUrl,
  editorRow,
  filesPanelRow,
  isSaveUrl,
  lockString,
  openContentEditor,
  openRow,
  openSecondEditor,
  pressSave,
  provisionEditorFixture,
  provisionFileTranslator,
  readRevisions,
  readTranslations,
  recordSaves,
  rowText,
  rowTextBox,
  SAVED,
  saveDraft,
  showFilesPanel,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { applyLayoutPreset } from "../helpers/document-fixture";
import { commentThread, openPanel, postComment, replyAndResolve } from "../helpers/editor-actions";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";
import { disableWorkspaceFlag, enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 600_000;
/** A change reaches the other editor in about a second. More means it came some other way. */
const LIVE = { timeout: 15_000 };
const UI = { timeout: 30_000 };
const FRENCH = "fr-FR";
const PICTURES = "test-results/e2e/content-editor-live";
const WIDE = { width: 1440, height: 900 };
/** One column, with the Edit, Queue and AI tabs. */
const NARROW = { width: 950, height: 960 };

const TESS = "Tess Translator";
const TITLE = "Your basket";
const OPEN = "Open the basket";
const EMPTY = "The basket is empty";
const PAY = "Pay now";
const HELP = "Get help";
const GONE = "Old offer";
const COPY = "Save changes";
const ADDED = "Add a note";
const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: TITLE, text: "Votre panier" },
  { key: "cart.open", sourceText: OPEN, text: "Ouvrir le panier" },
  { key: "cart.empty", sourceText: EMPTY, text: "Le panier est vide" },
  { key: "cart.pay", sourceText: PAY, text: "Payer" },
  { key: "cart.help", sourceText: HELP, text: "Aide" },
  { key: "cart.gone", sourceText: GONE, text: "Ancienne offre" },
  { key: "header.save", sourceText: COPY, text: "Sauver" },
  { key: "footer.save", sourceText: COPY, text: "Sauver" },
];

const visible = (locator: Locator, options = LIVE) =>
  locator.first().waitFor({ state: "visible", ...options });
const shows = (page: Page, sourceText: string, text: string, options = LIVE) =>
  visible(editorRow(page, sourceText).filter({ hasText: text }), options);
const button = (scope: Page | Locator, message: MessageDescriptor) =>
  scope.getByRole("button", { name: uiText(message), exact: true });
const notice = (page: Page) => page.getByTestId("content-editor-conflict-notice");
const syncStatus = (page: Page) => page.getByTestId("content-editor-sync-status");
const marker = (scope: Page | Locator) =>
  scope.locator('[data-slot="presence-marker"]').filter({ hasText: TESS });

/** How many files in one language, and lists, the browser keeps for live editing. */
const savedCopies = (page: Page) =>
  page.evaluate(async () => {
    const count = (database: string, store: string) =>
      new Promise<number>((resolve, reject) => {
        const opening = indexedDB.open(database);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          if (!opening.result.objectStoreNames.contains(store)) {
            opening.result.close();
            reject(new Error(`This browser keeps no ${database}`));
            return;
          }
          const counting = opening.result.transaction(store).objectStore(store).count();
          counting.onerror = () => reject(counting.error);
          counting.onsuccess = () => {
            opening.result.close();
            resolve(counting.result);
          };
        };
      });
    return {
      files: await count("harmonia", "scopes"),
      lists: await count("content-editor", "queues"),
    };
  });

/**
 * Stands between a page and the gateway, so that a step can cut the connection or lose the
 * server's answers. Going offline alone does not close a socket that is already open.
 */
async function controlConnection(page: Page) {
  const sockets = new Set<WebSocketRoute>();
  let isDown = false;
  let losesAnswers = false;
  await page.routeWebSocket(/\/v1\/harmonia\/connect/, (socket) => {
    if (isDown) {
      void socket.close();
      return;
    }
    const server = socket.connectToServer();
    sockets.add(socket);
    server.onMessage((message) => {
      if (!losesAnswers) socket.send(message);
    });
  });
  const drop = async () => {
    const open = [...sockets];
    sockets.clear();
    await Promise.all(open.map((socket) => socket.close()));
  };
  return {
    async down() {
      isDown = true;
      await page.context().setOffline(true);
      await drop();
    },
    async up() {
      isDown = false;
      await page.context().setOffline(false);
    },
    loseAnswers() {
      losesAnswers = true;
    },
    async reconnect() {
      losesAnswers = false;
      await drop();
    },
  };
}

describe("two people in one file, live", () => {
  useE2eBrowser();

  // @journey editor.live
  it(
    "keeps both up to date, loses no text, and lets them choose when they collide",
    async () => {
      const page = getE2ePage();
      await page.setViewportSize(WIDE);
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, STRINGS);
      const { projectId } = project;
      const translator = await provisionFileTranslator(owner, project, file, {
        firstName: "Tess",
        lastName: "Translator",
      });
      const { secret } = await createApiKey(page, owner);
      await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);

      const picture = (of: Page, name: string) =>
        of.screenshot({ path: `${PICTURES}/${name}.png` });
      const stored = (key: string, text: string, status = "draft") =>
        vi.waitFor(async () => {
          expect((await readTranslations(projectId))[key]).toEqual({ text, status });
        }, SAVED);
      const save = async (of: Page, sourceText: string, text: string) => {
        await typeTranslation(of, editorRow(of, sourceText), text);
        await pressSave(editorRow(of, sourceText));
      };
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

      const connection = await controlConnection(page);
      await openContentEditor(page, project, file.sourcePath);
      const second = await openSecondEditor(page, translator.identity, project, file.sourcePath);
      const tess = second.page;
      const avatars = page.getByRole("button", {
        name: uiText(presenceMessages.inFile, { names: TESS }),
      });
      // Saves and comments of both go through Harmonia, not over REST.
      const restSaves = [recordSaves(page), recordSaves(tess)];

      try {
        // 1. Tess is in the header, and the string she opens has a border with her name.
        await visible(avatars, UI);
        await openRow(editorRow(tess, OPEN));
        await rowTextBox(editorRow(tess, OPEN)).click();
        await visible(marker(editorRow(page, OPEN)));
        await picture(page, "01-who-is-where");

        // 2. Her save shows for the owner, who has no draft there: tinted for a moment.
        const tint = editorRow(page, OPEN)
          .locator('[data-slot="change-highlight"]')
          .first()
          .waitFor({ state: "attached", ...UI });
        await save(tess, OPEN, "Voir le panier");
        await tint;
        await shows(page, OPEN, "Voir le panier");
        await picture(page, "02-save-arrives");
        await stored("cart.open", "Voir le panier");

        // 3. So does a change nobody typed in an editor.
        await putTranslation("cart.empty", "Panier vide (API)");
        await shows(page, EMPTY, "Panier vide (API)");
        await shows(tess, EMPTY, "Panier vide (API)");
        await picture(page, "03-public-api-change");

        // 4. Every layout follows her, with the border where she is.
        for (const [index, preset] of (
          ["review", "all-languages", "grid-context"] as const
        ).entries()) {
          await applyLayoutPreset(page, preset);
          const text = `Voir le panier ${index + 1}`;
          await save(tess, OPEN, text);
          await visible(page.getByText(text));
          await visible(marker(page));
          await picture(page, `04-layout-${preset}`);
        }
        await page.setViewportSize(NARROW);
        await page
          .getByRole("tab", { name: uiText(contentEditorWorkspaceMessages.tabQueue), exact: true })
          .click();
        await visible(page.getByText(uiText(presenceMessages.onString, { names: TESS, count: 1 })));
        await picture(page, "04-layout-narrow");
        await page.setViewportSize(WIDE);

        // 5. A comment, the reply to it, and its resolution.
        await postComment(tess, editorRow(tess, TITLE), "Is this the page title?");
        await openRow(editorRow(page, TITLE));
        await openPanel(page, "comments");
        await visible(commentThread(page, "Is this the page title?"));
        await replyAndResolve(page, "Is this the page title?", "Yes, on every page");
        await visible(commentThread(tess, "Yes, on every page"));
        await picture(tess, "05-comments");

        // 6. Both type in one string, and are told.
        await typeTranslation(tess, editorRow(tess, PAY), "Payer maintenant");
        await typeTranslation(page, editorRow(page, PAY), "Régler");
        await visible(
          page.getByRole("status").filter({
            hasText: uiText(presenceMessages.alsoEditing, { names: TESS, count: 1 }),
          }),
        );
        await picture(page, "06-both-editing");

        // 7. She saves first. The owner's text stays, and hers can be read.
        await pressSave(editorRow(tess, PAY));
        await visible(notice(page).filter({ hasText: uiText(conflictMessages.changed) }));
        expect(await rowText(editorRow(page, PAY))).toBe("Régler");
        await button(notice(page), conflictMessages.viewNew).click();
        await visible(notice(page).getByText("Payer maintenant"));
        await picture(page, "07-changed-under-a-draft");

        // 8. Saving now is refused, and names her. The owner keeps their own text.
        await pressSave(editorRow(page, PAY));
        const refused = notice(page).filter({
          hasText: uiText(conflictMessages.conflictBy, { name: TESS }),
        });
        await visible(refused);
        await visible(refused.getByText("Payer maintenant"));
        expect((await readTranslations(projectId))["cart.pay"]?.text).toBe("Payer maintenant");
        await picture(page, "08-save-refused");
        await button(refused, conflictMessages.keepMine).click();
        await stored("cart.pay", "Régler");
        await shows(tess, PAY, "Régler");
        await notice(page).waitFor({ state: "detached", ...LIVE });

        // 9. The next time they take hers.
        await typeTranslation(page, editorRow(page, PAY), "Payer ici");
        await save(tess, PAY, "Payer en ligne");
        await visible(notice(page));
        await pressSave(editorRow(page, PAY));
        await visible(refused);
        await button(refused, conflictMessages.takeTheirs).click();
        await notice(page).waitFor({ state: "detached", ...LIVE });
        await shows(page, PAY, "Payer en ligne");
        await stored("cart.pay", "Payer en ligne");
        await picture(page, "09-took-theirs");

        // 10. The connection drops. A save shows at once and waits in the browser.
        await openRow(editorRow(page, TITLE));
        await connection.down();
        await visible(syncStatus(page).getByRole("button"), UI);
        await save(page, TITLE, "Mon panier");
        await visible(
          syncStatus(page).getByRole("button", {
            name: uiText(syncMessages.offlineUnsynced, { count: 1 }),
          }),
        );
        await save(page, HELP, "Assistance");
        await picture(page, "10-offline");
        expect((await readTranslations(projectId))["cart.title"]?.text).toBe("Votre panier");

        // 11. Meanwhile one of the two strings is locked. Back online, the other save goes through
        // once, and the refused one keeps its text and says why.
        await lockString(project, file.keyIds["cart.help"]!);
        await connection.up();
        await stored("cart.title", "Mon panier");
        await shows(tess, TITLE, "Mon panier");
        const notSaved = syncStatus(page).getByRole("button", {
          name: uiText(syncMessages.notSaved, { count: 1 }),
        });
        await notSaved.click(UI);
        const list = page.getByRole("listitem").filter({ hasText: "Assistance" });
        await visible(list.getByText(uiText(contentEditorRejectionMessages.locked)));
        expect((await readTranslations(projectId))["cart.help"]?.text).toBe("Aide");
        await picture(page, "11-back-online");
        await button(list, syncMessages.dismiss).click();
        await notSaved.waitFor({ state: "detached", ...LIVE });
        await shows(page, HELP, "Aide");
        await page.keyboard.press("Escape");

        // 12. The server saves, and its answer is lost with the connection. The editor sends the
        // save again, which must not write it twice.
        await openRow(editorRow(page, TITLE));
        connection.loseAnswers();
        await save(page, TITLE, "Le panier");
        await stored("cart.title", "Le panier");
        await connection.reconnect();
        await syncStatus(page)
          .getByRole("button")
          .waitFor({ state: "detached", ...UI });
        const titles = (await readRevisions(file.keyIds["cart.title"]!)).map(({ text }) => text);
        expect(titles).toEqual(["Mon panier", "Le panier"]);

        // 13. A string is deleted under her unsaved text, which she can still copy.
        await typeTranslation(tess, editorRow(tess, GONE), "Offre expirée");
        await db
          .delete(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.id, file.keyIds["cart.gone"]!));
        const lost = syncStatus(tess).getByRole("button", {
          name: uiText(syncMessages.notSaved, { count: 1 }),
        });
        await visible(lost);
        await lost.click();
        const kept = tess.getByRole("listitem").filter({ hasText: "Offre expirée" });
        await visible(kept.getByText(uiText(syncMessages.deleted)));
        await visible(button(kept, syncMessages.copy));
        await picture(tess, "13-string-deleted");
        await button(kept, syncMessages.dismiss).click();
        await tess.keyboard.press("Escape");

        // 14. One save for identical strings, undone as one.
        await chooseDisplayOption(page, viewToolbarMessages.groupingLabel, "grouped");
        const merged = editorRow(page, COPY);
        // Both copies show the count for a moment before they become one row.
        await vi.waitFor(async () => {
          expect(await merged.count()).toBe(1);
          const count = uiText(groupMessages.occurrenceBadge, { count: 2 });
          expect(await merged.getByText(count).count()).toBe(1);
        }, SAVED);
        await saveDraft(page, merged, "Enregistrer");
        await stored("header.save", "Enregistrer");
        await stored("footer.save", "Enregistrer");
        await visible(tess.getByText("Enregistrer"));
        await chooseStringAction(page, merged, contentEditorSegmentActionsMessages.activity);
        await page
          .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.undo) })
          .first()
          .click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.undoConfirm) })
          .click();
        await stored("header.save", "Sauver", "needs_review");
        await stored("footer.save", "Sauver", "needs_review");
        await visible(tess.getByText("Sauver"));
        await picture(page, "14-group-save-undone");
        await page.keyboard.press("Escape");

        for (const { saves, stop } of restSaves) {
          stop();
          // A save made offline can try REST first, which reaches nobody. It has no response.
          const answered = await Promise.all(saves.map((request) => request.response()));
          expect(answered.flatMap((response) => response?.url() ?? [])).toEqual([]);
        }

        // 15. The file gains a string. The grouped list says so and shows it when asked, and the
        // file's progress follows its translation.
        const [first] = await db
          .select()
          .from(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.id, file.keyIds["cart.title"]!));
        const { organizationId, repositorySourceFileId } = first!;
        const [added] = await db
          .insert(schema.projectTranslationKeys)
          .values({
            organizationId,
            projectId,
            repositorySourceFileId,
            key: "cart.added",
            sourceText: ADDED,
            normalizedSourceText: ADDED.toLowerCase(),
            position: 3,
          })
          .returning({ id: schema.projectTranslationKeys.id });
        file.keyIds["cart.added"] = added!.id;
        const showNew = button(page, newStringsMessages.show);
        await visible(showNew);
        expect(await editorRow(page, ADDED).count()).toBe(0);
        await picture(page, "15-new-string-offered");
        await showNew.click();
        await visible(editorRow(page, ADDED));
        await showNew.waitFor({ state: "detached", ...LIVE });
        await showFilesPanel(page, file.sourcePath);
        const fileRow = filesPanelRow(page, file.sourcePath);
        // Until the count has the new string.
        await vi.waitFor(async () => expect(await fileRow.innerText()).toMatch(/\d+%/), SAVED);
        await page.waitForTimeout(12_000);
        const before = await fileRow.innerText();
        await putTranslation("cart.added", "Ajouter une note");
        await shows(page, ADDED, "Ajouter une note");
        await vi.waitFor(async () => expect(await fileRow.innerText()).not.toBe(before), SAVED);
        await picture(page, "15-progress");

        // 16. Tess signs out. Her browser keeps none of the file.
        const copies = await savedCopies(tess);
        expect(Math.min(copies.files, copies.lists)).toBeGreaterThan(0);
        tess.on("dialog", (dialog) => void dialog.accept());
        await tess
          .getByRole("button", { name: uiPattern(navUserMessages.openAccountMenu) })
          .click();
        await tess.getByRole("menuitem", { name: uiText(navUserMessages.logOut) }).click();
        await tess.waitForURL(
          (url) => !url.pathname.includes("/org/") && !url.pathname.includes("/auth/sign-out"),
          UI,
        );
        // Signing out can end on the sign-in service, which cannot see what the app has saved.
        await tess.goto(e2eUrl("/robots.txt"));
        expect(await savedCopies(tess)).toEqual({ files: 0, lists: 0 });
      } catch (error) {
        // The test's own artifacts show only the owner's page.
        await picture(tess, "failed-tess").catch(() => undefined);
        throw error;
      } finally {
        await second.context.close();
      }

      // 16. She has signed out, so she is no longer in the file.
      await avatars.waitFor({ state: "detached", ...LIVE });
      await picture(page, "16-left");

      // 17. The file is opened again. The server's list is held back, so what shows is the copy
      // kept in the browser, brought up to date by the live connection.
      page.on("dialog", (dialog) => void dialog.accept());
      await page.goto("about:blank");
      await putTranslation("cart.pay", "Régler (pendant l'absence)");
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      const isRead = (url: URL) => /\/files\/detail\/cat\/(queue|target)/.test(url.pathname);
      await page.route(isRead, async (route) => {
        await released;
        await route.continue().catch(() => undefined);
      });
      await page.goto(contentEditorUrl(project, file.sourcePath), {
        waitUntil: "domcontentloaded",
        ...UI,
      });
      await visible(page.getByText("Le panier", { exact: true }), UI);
      await visible(page.getByText("Régler (pendant l'absence)"));
      await picture(page, "17-visited-file-before-server-answers");
      release();
      await page.unroute(isRead);

      // 18. Without a socket the editor reads over REST, as before.
      await page.routeWebSocket(/\/v1\/harmonia\/connect/, (socket) => void socket.close());
      await putTranslation("cart.pay", "Régler (sans socket)");
      await page.reload({ waitUntil: "domcontentloaded" });
      await visible(page.getByText("Régler (sans socket)"), UI);
      await picture(page, "18-no-socket");

      // 19. The workspace stops using live editing while a save still waits in this browser. The
      // editor works as it did before, connects to nothing, and offers the text that was not sent.
      await page.route(/\/v1\/harmonia\//, (route) => route.abort());
      await openRow(editorRow(page, TITLE));
      await page.context().setOffline(true);
      await save(page, TITLE, "Jamais envoyé");
      await shows(page, TITLE, "Jamais envoyé");
      await disableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
      const harmoniaCalls: string[] = [];
      const note = (call: { url(): string }) => {
        if (call.url().includes("/v1/harmonia/")) harmoniaCalls.push(call.url());
      };
      page.on("request", note);
      page.on("websocket", note);
      // What the page before this one still asks for does not count.
      page.once("framenavigated", () => {
        harmoniaCalls.length = 0;
      });
      await page.context().setOffline(false);
      await page.goto(contentEditorUrl(project, file.sourcePath), {
        waitUntil: "domcontentloaded",
        ...UI,
      });
      await shows(page, TITLE, "Le panier", UI);
      const saved = page.waitForResponse((response) => isSaveUrl(new URL(response.url())));
      await saveDraft(page, editorRow(page, OPEN), "Ouvrir (sans direct)");
      expect((await saved).ok()).toBe(true);
      await stored("cart.open", "Ouvrir (sans direct)");
      // Another tab could still be sending a save this young, so it is offered after a minute.
      const unsent = syncStatus(page).getByRole("button", {
        name: uiText(syncMessages.notSaved, { count: 1 }),
      });
      await visible(unsent, { timeout: 90_000 });
      await unsent.click();
      const lostText = page.getByRole("listitem").filter({ hasText: "Jamais envoyé" });
      await visible(lostText.getByText(uiText(syncMessages.unsent)));
      await picture(page, "19-switched-off");
      await button(lostText, syncMessages.dismiss).click();
      await syncStatus(page).waitFor({ state: "detached", ...LIVE });
      expect(harmoniaCalls).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
