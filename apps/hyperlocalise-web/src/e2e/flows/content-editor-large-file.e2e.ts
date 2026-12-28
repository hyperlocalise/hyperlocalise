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
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { listSizeMessages } from "../../packages/content-editor/filtering-strings/list-size.messages";
import { sideBySideMessages } from "../../packages/content-editor/editing-side-by-side/side-by-side.messages";
import { MAX_FILE_PARTS } from "@/components/content-editor/project-file/live-sync/content-editor-live-files";
import { contentEditorWorkspaceViewMessages } from "@/components/content-editor/workspace/content-editor-workspace.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { MAX_WHOLE_FILE_STRINGS } from "@/lib/harmonia/file-parts";
import { ScopeKind } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { contentEditorSyncStatusMessages as syncMessages } from "@/packages/content-editor/showing-unsent-edits/unsent-edits.messages";
import { contentEditorConflictNoticeMessages as conflictMessages } from "@/packages/content-editor/working-together/conflict-notice.messages";
import { contentEditorPresenceMessages as presenceMessages } from "@/packages/content-editor/working-together/presence.messages";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";
import { connectionSignMessages } from "@/packages/workspace/showing-connection/showing-connection.messages";

import {
  getE2ePage,
  loginAsAdmin,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { selectionResult } from "../helpers/done-mark";
import {
  editorRow,
  openContentEditor,
  openRow,
  openSecondEditor,
  pressSave,
  readRevisions,
  recordSaves,
  rowText,
  rowTextBox,
  SAVED,
  scrollGridToTop,
  scrollGridUpTo,
  scrollUntilNextPage,
  seedLargeSourceFile,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { controlConnection } from "../helpers/harmonia-connection";
import {
  provisionNativeProjectFixture,
  resolveIdentityOrganizationAndUser,
} from "../helpers/issue-sheet-fixture";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** HL-1355's budget for opening a large file on the Docker stack. */
const OPEN_BUDGET_MS = 10_000;
const STRING_COUNT = 5_000;
/** The editor's page of strings. */
const PAGE_SIZE = 50;
/** How long scrolling may take to show the next page. */
const NEXT_PAGE_MS = 30_000;
/** The one untranslated string, near the end of the file. */
const NEAR_END = 4_990;

/** Too many strings for live editing to follow the whole file. */
const PARTS_STRING_COUNT = MAX_WHOLE_FILE_STRINGS + 100;
/** Adding that many strings takes most of it. */
const PARTS_TEST_TIMEOUT_MS = 900_000;
/** A change reaches the other editor in about a second. More means it came some other way. */
const LIVE = { timeout: 15_000 };
const FRENCH = "fr-FR";
const TESS = "Tess Manager";

/** The counter beside the file name: `1 / 5000`. */
function counter(page: Page, position: number, total: number) {
  return page.getByText(uiText(sideBySideMessages.segmentPosition, { position, total }), {
    exact: true,
  });
}

describe("the content editor on a large file", () => {
  useE2eBrowser();

  // @journey editor.open.large
  it(
    "opens 5,000 strings in budget, loads pages on scroll, and finds a string near the end with Mod+Shift+Down",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Large file E2E");
      const file = await seedLargeSourceFile(project, STRING_COUNT, [NEAR_END]);

      // The first visit asks for a layout; time a reload, which opens the editor as people do.
      await openContentEditor(page, project, file.sourcePath);
      const started = Date.now();
      await page.reload({ waitUntil: "domcontentloaded" });
      await editorRow(page, file.sourceText(1)).waitFor({
        state: "visible",
        timeout: OPEN_BUDGET_MS,
      });
      expect(Date.now() - started).toBeLessThan(OPEN_BUDGET_MS);
      await counter(page, 1, STRING_COUNT).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(listSizeMessages.strings, { count: STRING_COUNT }), { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Scrolling to the bottom of the first page asks for the next one, whose rows join the list.
      await scrollUntilNextPage(page);
      await editorRow(page, file.sourceText(PAGE_SIZE + 1)).waitFor({
        state: "attached",
        timeout: NEXT_PAGE_MS,
      });
      // Scrolling does not move the open string: the counter still counts every string.
      await counter(page, 1, STRING_COUNT).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Mod+Shift+Down, pressed outside the translation box, looks for the one untranslated
      // string. It is too far down to load every row before it, so the editor says how far, and
      // offers to list the untranslated strings instead.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
      // How far depends on how many pages scrolling has loaded by now.
      const pages = [2, 3, 4].map((loaded) =>
        uiText(contentEditorWorkspaceViewMessages.nextUntranslatedTooFar, {
          count: NEAR_END - loaded * PAGE_SIZE,
        }),
      );
      const notice = selectionResult(page, new RegExp(pages.join("|")));
      await notice
        .getByRole("button", {
          name: uiText(contentEditorWorkspaceViewMessages.nextUntranslatedShowAll),
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await editorRow(page, file.sourceText(NEAR_END)).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await counter(page, 1, 1).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.live.large
  it(
    "keeps two people up to date in a file that is too large to follow whole",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Live large file E2E");
      const { organizationId, projectId } = project;
      // Not a translator, who would need a task on each of the strings.
      const manager = await provisionWorkspaceMember(owner, "localization_manager", {
        firstName: "Tess",
        lastName: "Manager",
      });
      const { user } = await resolveIdentityOrganizationAndUser(manager);
      for (const userId of [project.userId, user.id]) {
        await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
      }
      const file = await seedLargeSourceFile(project, PARTS_STRING_COUNT);
      const keyId = (position: number) => file.keyIds[`large.${position}`]!;
      const positionOf = new Map(
        Object.entries(file.keyIds).map(([key, id]) => [id, Number(key.split(".")[1])]),
      );
      const { secret } = await createApiKey(page, owner);
      await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);

      const rowOf = (of: Page, position: number) => editorRow(of, file.sourceText(position));
      const visible = (locator: Locator, timeout = LIVE.timeout) =>
        locator.first().waitFor({ state: "visible", timeout });
      const shows = (of: Page, position: number, text: string) =>
        visible(rowOf(of, position).filter({ hasText: text }));
      const save = async (of: Page, position: number, text: string) => {
        await typeTranslation(of, rowOf(of, position), text);
        await pressSave(rowOf(of, position));
      };
      /** What people saved of a string, oldest first. A save that is sent twice shows here. */
      const saved = (position: number, texts: string[]) =>
        vi.waitFor(async () => {
          const revisions = await readRevisions(keyId(position));
          expect(revisions.map(({ text }) => text)).toEqual(texts);
        }, SAVED);
      const notice = (of: Page) => of.getByTestId("content-editor-conflict-notice");
      const syncStatus = (of: Page) => of.getByTestId("content-editor-sync-status");

      const connection = await controlConnection(page);
      /** The strings of a page of the list, as the editor names them to the sync service. */
      const pageOf = (number: number) =>
        Array.from({ length: PAGE_SIZE }, (_, i) => keyId((number - 1) * PAGE_SIZE + i + 1))
          .toSorted()
          .join();
      /** The pages whose strings the owner's editor follows now. Fails on any other set of strings. */
      const followedPages = () =>
        connection
          .following()
          .filter(({ kind }) => kind === ScopeKind.FILE_STRINGS)
          .map(({ keyIds }) => {
            const number = Math.ceil(positionOf.get(keyIds[0]!)! / PAGE_SIZE);
            expect(keyIds.join()).toBe(pageOf(number));
            return number;
          })
          .toSorted((a, b) => a - b);
      await openContentEditor(page, project, file.sourcePath);
      await visible(rowOf(page, 1), UI_TIMEOUT_MS);
      const second = await openSecondEditor(page, manager, project, file.sourcePath);
      const tess = second.page;
      const restSaves = [recordSaves(page), recordSaves(tess)];

      try {
        // Only the strings of the page that is loaded are followed, out of more than 50,000.
        await vi.waitFor(() => expect(followedPages()).toEqual([1]), SAVED);

        // 1. Each sees who else is in the file, and on which string.
        await visible(
          page.getByRole("button", { name: uiText(presenceMessages.inFile, { names: TESS }) }),
          UI_TIMEOUT_MS,
        );
        await openRow(rowOf(tess, 2));
        await rowTextBox(rowOf(tess, 2)).click();
        await visible(
          rowOf(page, 2).locator('[data-slot="presence-marker"]').filter({ hasText: TESS }),
        );

        // 2. A save on the first page shows for the other person.
        await save(tess, 2, "Deux");
        await shows(page, 2, "Deux");
        await saved(2, ["Deux"]);

        // 3. The owner leaves text unsaved, and scrolls until the strings of the second page are
        // no longer followed. That is not a deletion, so nobody is told about one.
        await typeTranslation(page, rowOf(page, 3), "Trois (à moi)");
        for (let pages = 1; pages < MAX_FILE_PARTS + 2; pages++) {
          await scrollUntilNextPage(page);
          await rowOf(page, pages * PAGE_SIZE + 1).waitFor({
            state: "attached",
            timeout: NEXT_PAGE_MS,
          });
        }
        // The first page stays for its unsaved text, and the ones scrolled past longest ago go.
        await vi.waitFor(() => {
          const pages = followedPages();
          expect(pages).toHaveLength(MAX_FILE_PARTS);
          expect(pages).toContain(1);
          expect(pages).not.toContain(2);
        }, SAVED);
        // Its button appears once something was not saved. The rest is for screen readers.
        expect(await syncStatus(page).getByRole("button").count()).toBe(0);

        // 4. Meanwhile others change a string there, and the one with the unsaved text.
        const away = 2 * PAGE_SIZE - 10;
        await publicApiJson(
          secret,
          `/v1/projects/${projectId}/strings/${keyId(away)}/translations/${FRENCH}`,
          200,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: "Changé entre-temps", status: "needs_review" }),
          },
        );
        await save(tess, 3, "Trois (à elle)");
        await saved(3, ["Trois (à elle)"]);
        await scrollGridUpTo(page, file.sourceText(away));
        await shows(page, away, "Changé entre-temps");
        await vi.waitFor(() => expect(followedPages()).toContain(2), SAVED);
        expect(followedPages().length).toBeLessThanOrEqual(MAX_FILE_PARTS);

        // 5. Back at the top, the unsaved text is still there. Saving it is refused, and names who
        // was first. Then the owner keeps their own.
        await scrollGridToTop(page);
        await openRow(rowOf(page, 3));
        expect(await rowText(rowOf(page, 3))).toBe("Trois (à moi)");
        await visible(notice(page).filter({ hasText: uiText(conflictMessages.changed) }));
        await pressSave(rowOf(page, 3));
        const refused = notice(page).filter({
          hasText: uiText(conflictMessages.conflictBy, { name: TESS }),
        });
        await visible(refused);
        await refused
          .getByRole("button", { name: uiText(conflictMessages.keepMine), exact: true })
          .click();
        await saved(3, ["Trois (à elle)", "Trois (à moi)"]);
        await shows(tess, 3, "Trois (à moi)");

        // 6. A save without a connection waits in the browser, and is sent once.
        await connection.down();
        await save(page, 1, "Un (hors ligne)");
        await visible(
          page.getByTestId("connection-sign").getByRole("button", {
            name: uiText(connectionSignMessages.kept, { count: 1 }),
          }),
          UI_TIMEOUT_MS,
        );
        expect(await readRevisions(keyId(1))).toEqual([]);
        await connection.up();
        await shows(tess, 1, "Un (hors ligne)");
        await saved(1, ["Un (hors ligne)"]);
        // The new connection follows the same few pages again.
        await vi.waitFor(() => expect(followedPages()).toContain(1), SAVED);
        expect(followedPages().length).toBeLessThanOrEqual(MAX_FILE_PARTS);

        // 7. A string that is deleted under unsaved text is one, and the text can be copied.
        await typeTranslation(tess, rowOf(tess, 5), "Cinq");
        await db
          .delete(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.id, keyId(5)));
        await syncStatus(tess)
          .getByRole("button", { name: uiText(syncMessages.notSaved, { count: 1 }) })
          .click(LIVE);
        const lost = tess.getByRole("listitem").filter({ hasText: "Cinq" });
        await visible(lost.getByText(uiText(syncMessages.deleted)));
        await visible(lost.getByRole("button", { name: uiText(syncMessages.copy), exact: true }));

        // 8. A string that the file gains comes into the list, in its place.
        const [first] = await db
          .select()
          .from(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.id, keyId(1)));
        const added = "Large addition";
        await db.insert(schema.projectTranslationKeys).values({
          organizationId,
          projectId,
          repositorySourceFileId: first!.repositorySourceFileId,
          key: "large.added",
          sourceText: added,
          normalizedSourceText: added.toLowerCase(),
          position: 2,
        });
        await scrollGridToTop(page);
        await visible(editorRow(page, added), UI_TIMEOUT_MS);

        // All of it was live: no save went over REST, and the page never asked for the whole file,
        // also not to send what waited.
        for (const { saves, stop } of restSaves) {
          stop();
          // A save made offline can try REST first, which reaches nobody. It has no response.
          const answered = await Promise.all(saves.map((request) => request.response()));
          expect(answered.flatMap((response) => response?.url() ?? [])).toEqual([]);
        }
        const kinds = new Set(
          connection.followed
            .filter(({ fileId }) => fileId === first!.repositorySourceFileId)
            .map(({ kind }) => kind),
        );
        expect(kinds).toEqual(new Set([ScopeKind.FILE_ACTIVITY, ScopeKind.FILE_STRINGS]));
      } catch (error) {
        // The test's own artifacts show only the owner's page.
        await tess
          .screenshot({ path: "test-results/e2e/content-editor-large-file/failed-tess.png" })
          .catch(() => undefined);
        throw error;
      } finally {
        await second.context.close();
      }
    },
    PARTS_TEST_TIMEOUT_MS,
  );
});
