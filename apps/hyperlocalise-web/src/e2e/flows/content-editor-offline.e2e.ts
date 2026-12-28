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
 * Work in the editor without a connection, with the workspace-harmonia-reads flag on: approvals and
 * comments wait like saves do, a closed tab loses nothing, and a string that someone else changed
 * meanwhile is never overwritten or approved unseen. content-editor-live.e2e.ts covers saves, a
 * string locked meanwhile, and an answer that is lost.
 */
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorConflictNoticeMessages as conflictMessages } from "@/packages/content-editor/working-together/conflict-notice.messages";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/packages/content-editor/commenting-on-strings/comment-threads.messages";
import { contentEditorPresenceMessages as presenceMessages } from "@/packages/content-editor/working-together/presence.messages";
import { contentEditorRejectionMessages } from "@/components/content-editor/project-file/live-sync/content-editor-rejection.messages";
import { contentEditorSyncStatusMessages as syncMessages } from "@/packages/content-editor/showing-unsent-edits/unsent-edits.messages";
import { connectionSignMessages } from "@/packages/workspace/showing-connection/showing-connection.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  contentEditorUrl,
  editorRow,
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
  SAVED,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  commentThread,
  openPanel,
  openResolvedThread,
  postComment,
  replyAndResolve,
} from "../helpers/editor-actions";
import { controlConnection } from "../helpers/harmonia-connection";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const UI = { timeout: 30_000 };

const NOTICE = "content-editor-conflict-notice";
const TESS = "Tess Translator";
const TITLE = "Your basket";
const OPEN = "Open the basket";
const PAY = "Pay now";
const HELP = "Get help";
const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: TITLE, text: "Votre panier" },
  { key: "cart.open", sourceText: OPEN, text: "Ouvrir le panier" },
  { key: "cart.pay", sourceText: PAY, text: "Payer" },
  { key: "cart.help", sourceText: HELP, text: "Aide" },
];

const visible = (locator: Locator) => locator.first().waitFor({ state: "visible", ...UI });
const shows = (page: Page, sourceText: string, text: string) =>
  visible(editorRow(page, sourceText).filter({ hasText: text }));
const button = (scope: Page | Locator, message: MessageDescriptor) =>
  scope.getByRole("button", { name: uiText(message), exact: true });
const connectionSign = (page: Page) => page.getByTestId("connection-sign");
const syncStatus = (page: Page) => page.getByTestId("content-editor-sync-status");

/** Waits until the header says that the page is offline, with this many changes to send. */
const waits = (page: Page, count: number) =>
  visible(
    connectionSign(page).getByRole("button", {
      name: count
        ? `${uiText(connectionSignMessages.offline)} ${uiText(connectionSignMessages.kept, { count })}`
        : uiText(connectionSignMessages.offline),
      exact: true,
    }),
  );
/** Waits until the header has nothing to say: the server has every change. */
const allSent = (page: Page) =>
  connectionSign(page)
    .getByRole("button")
    .waitFor({ state: "detached", ...UI });

const save = async (page: Page, sourceText: string, text: string) => {
  await typeTranslation(page, editorRow(page, sourceText), text);
  await pressSave(editorRow(page, sourceText));
};

/** The comments on a string, oldest first. */
const readComments = (keyId: string) =>
  db
    .select({
      text: schema.projectTranslationComments.text,
      authorUserId: schema.projectTranslationComments.authorUserId,
      resolvedAt: schema.projectTranslationComments.resolvedAt,
    })
    .from(schema.projectTranslationComments)
    .where(eq(schema.projectTranslationComments.translationKeyId, keyId))
    .orderBy(asc(schema.projectTranslationComments.createdAt));

/** A workspace that edits live, its owner in one browser and Tess the translator in another. */
async function openForTwo(page: Page) {
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, STRINGS);
  const translator = await provisionFileTranslator(owner, project, file, {
    firstName: "Tess",
    lastName: "Translator",
  });
  await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
  const connection = await controlConnection(page);
  await openContentEditor(page, project, file.sourcePath);
  const other = await openSecondEditor(page, translator.identity, project, file.sourcePath);
  const second = {
    ...other,
    /** The test's own artifacts show only the owner's page. */
    picture: () =>
      other.context
        .pages()
        .at(-1)
        ?.screenshot({ path: "test-results/e2e/content-editor-offline/failed-tess.png" })
        .catch(() => undefined),
  };
  // Seeing her means that the file has arrived in this browser, so that it can go offline.
  await visible(
    page.getByRole("button", { name: uiText(presenceMessages.inFile, { names: TESS }) }),
  );
  const stored = (key: string, text: string, status = "draft") =>
    vi.waitFor(async () => {
      expect((await readTranslations(project.projectId))[key]).toEqual({ text, status });
    }, SAVED);
  return { project, file, translator, connection, second, stored };
}

describe("working without a connection", () => {
  useE2eBrowser();

  // @journey editor.offline.approve
  it(
    "keeps approvals and comments until the connection is back, and sends each once",
    async () => {
      const page = getE2ePage();
      const { project, file, translator, connection, second, stored } = await openForTwo(page);
      const tess = second.page;
      try {
        await postComment(tess, editorRow(tess, TITLE), "Is this the page title?");
        await openRow(editorRow(page, TITLE));
        await openPanel(page, "comments");
        await visible(commentThread(page, "Is this the page title?"));
        const before = await readTranslations(project.projectId);

        await connection.down();
        await waits(page, 0);
        // One is approved as it is, and one with a new text.
        await approveTranslation(editorRow(page, OPEN));
        await waits(page, 1);
        await typeTranslation(page, editorRow(page, PAY), "Régler");
        await approveTranslation(editorRow(page, PAY));
        await waits(page, 2);
        await shows(page, PAY, "Régler");
        // A new comment, then a reply and the end of Tess's thread.
        await postComment(page, editorRow(page, HELP), "Too short for the button?");
        await visible(commentThread(page, "Too short for the button?"));
        await waits(page, 3);
        await openRow(editorRow(page, TITLE));
        await replyAndResolve(page, "Is this the page title?", "Yes, on every page");
        await waits(page, 5);

        // None of it has left this browser.
        expect(await readTranslations(project.projectId)).toEqual(before);
        expect(await readComments(file.keyIds["cart.help"]!)).toEqual([]);
        expect(await readComments(file.keyIds["cart.title"]!)).toHaveLength(1);

        await connection.up();
        await stored("cart.open", "Ouvrir le panier", "approved");
        await stored("cart.pay", "Régler", "approved");
        await allSent(page);
        const [question, answer, ...others] = await readComments(file.keyIds["cart.title"]!);
        expect(question).toMatchObject({ authorUserId: translator.userId });
        expect(question!.resolvedAt).not.toBeNull();
        expect(answer!.text).toBe("Yes, on every page");
        expect(answer!.authorUserId).not.toBe(translator.userId);
        expect(others).toEqual([]);
        expect((await readComments(file.keyIds["cart.help"]!)).map(({ text }) => text)).toEqual([
          "Too short for the button?",
        ]);
        expect(
          (await readRevisions(file.keyIds["cart.pay"]!)).map(({ text, status }) => [text, status]),
        ).toEqual([["Régler", "approved"]]);

        // Tess sees all of it without a reload.
        await shows(tess, PAY, "Régler");
        await openRow(editorRow(tess, TITLE));
        const thread = commentThread(tess, "Is this the page title?");
        // It folds when it was resolved before she opened the string.
        await openResolvedThread(thread);
        await visible(thread.getByText("Yes, on every page"));
        await visible(button(thread, threadMessages.reopen));
        await openRow(editorRow(tess, HELP));
        await visible(commentThread(tess, "Too short for the button?"));
      } catch (error) {
        await second.picture();
        throw error;
      } finally {
        await second.context.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.offline.closed
  it(
    "sends what was saved before the tab was closed, once the file is opened again",
    async () => {
      const page = getE2ePage();
      const { project, file, translator, second, stored } = await openForTwo(page);
      const tess = second.page;
      try {
        const connection = await controlConnection(tess);
        // The page has a socket from before the connection could be cut.
        await tess.reload({ waitUntil: "domcontentloaded" });
        await shows(tess, TITLE, "Votre panier");
        await connection.down();
        await waits(tess, 0);
        await save(tess, TITLE, "Mon panier");
        await waits(tess, 1);
        await save(tess, OPEN, "Voir le panier");
        await postComment(tess, editorRow(tess, OPEN), "Shorter, to fit the button");
        await waits(tess, 3);
        // A later save of the same string has to arrive after the first.
        await save(tess, TITLE, "Votre panier d'achats");
        await waits(tess, 4);

        // The browser keeps the changes, so closing the tab asks nothing.
        const questions: string[] = [];
        tess.on("dialog", (dialog) => {
          questions.push(dialog.type());
          void dialog.accept();
        });
        const closed = tess.waitForEvent("close", UI);
        await tess.close({ runBeforeUnload: true });
        await closed;
        expect(questions).toEqual([]);
        expect((await readTranslations(project.projectId))["cart.title"]?.text).toBe(
          "Votre panier",
        );

        await second.context.setOffline(false);
        const again = await second.context.newPage();
        const restSaves = recordSaves(again);
        await again.goto(contentEditorUrl(project, file.sourcePath), {
          waitUntil: "domcontentloaded",
          ...UI,
        });
        await shows(again, TITLE, "Votre panier d'achats");
        await shows(again, OPEN, "Voir le panier");
        await stored("cart.title", "Votre panier d'achats");
        await stored("cart.open", "Voir le panier");
        await vi.waitFor(async () => {
          expect(await readComments(file.keyIds["cart.open"]!)).toEqual([
            {
              text: "Shorter, to fit the button",
              authorUserId: translator.userId,
              resolvedAt: null,
            },
          ]);
        }, SAVED);
        await allSent(again);
        const titles = await readRevisions(file.keyIds["cart.title"]!);
        expect(titles.map(({ text }) => text)).toEqual(["Mon panier", "Votre panier d'achats"]);
        expect(restSaves.saves).toEqual([]);
        await shows(page, TITLE, "Votre panier d'achats");

        // Nothing is left to send a second time.
        await again.reload({ waitUntil: "domcontentloaded" });
        await shows(again, TITLE, "Votre panier d'achats");
        await allSent(again);
        expect(await readRevisions(file.keyIds["cart.title"]!)).toHaveLength(2);
        expect(await readComments(file.keyIds["cart.open"]!)).toHaveLength(1);
      } catch (error) {
        await second.picture();
        throw error;
      } finally {
        await second.context.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.offline.clash
  it(
    "lets the person choose when someone else changed the string meanwhile",
    async () => {
      const page = getE2ePage();
      const { project, connection, second, stored } = await openForTwo(page);
      const tess = second.page;
      const refused = (sourceText: string, theirs: string) =>
        editorRow(page, sourceText)
          .getByTestId(NOTICE)
          .filter({ hasText: uiText(conflictMessages.conflictBy, { name: TESS }) })
          .filter({ hasText: theirs });
      try {
        await connection.down();
        await waits(page, 0);
        await save(page, PAY, "Régler");
        await waits(page, 1);
        await approveTranslation(editorRow(page, HELP));
        await waits(page, 2);
        await save(page, OPEN, "Voir le panier");
        await waits(page, 3);

        // Tess, who is online, changes two of the three.
        await save(tess, PAY, "Payer maintenant");
        await stored("cart.pay", "Payer maintenant");
        await save(tess, HELP, "Assistance");
        await stored("cart.help", "Assistance");

        await connection.up();
        // The one she left alone is saved, although the two before it are refused.
        await stored("cart.open", "Voir le panier");
        // A message says that the approval was refused. Only the save has text to choose about.
        await visible(page.getByText(uiText(contentEditorRejectionMessages.conflict)));
        await visible(
          syncStatus(page).getByRole("button", {
            name: uiText(syncMessages.notSaved, { count: 1 }),
          }),
        );
        const saved = await readTranslations(project.projectId);
        expect(saved["cart.pay"]).toEqual({ text: "Payer maintenant", status: "draft" });
        // The approval was of another text, so hers is not approved.
        expect(saved["cart.help"]).toEqual({ text: "Assistance", status: "draft" });

        // The owner sees both texts, and keeps their own for one string.
        await openRow(editorRow(page, PAY));
        await visible(refused(PAY, "Payer maintenant"));
        expect(await rowText(editorRow(page, PAY))).toBe("Régler");
        await button(refused(PAY, "Payer maintenant"), conflictMessages.keepMine).click();
        await stored("cart.pay", "Régler");
        await shows(tess, PAY, "Régler");

        // The other shows her text, which they can approve now that they have seen it.
        await shows(page, HELP, "Assistance");
        await allSent(page);
        await openRow(editorRow(page, HELP));
        expect(await rowText(editorRow(page, HELP))).toBe("Assistance");
        expect(await editorRow(page, HELP).getByTestId(NOTICE).count()).toBe(0);
        await approveTranslation(editorRow(page, HELP));
        await stored("cart.help", "Assistance", "approved");
      } catch (error) {
        await second.picture();
        throw error;
      } finally {
        await second.context.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
