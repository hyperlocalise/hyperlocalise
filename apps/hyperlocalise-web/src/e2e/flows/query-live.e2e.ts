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
 * Queries with the workspace-harmonia-reads flag on (HL-1118): what one person does shows for
 * another without a refresh or polling, on the query's page, in the project's list and in the
 * editor. Replies and changes made without a connection are sent when it is back (HL-1121 added the
 * fields and columns). Without the flag the page saves over REST and polls, as before.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueCommentMessages } from "@/packages/queries/answering-queries/issue-comment.messages";
import { issueDetailPanelMessages } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import { issueLabelMessages } from "@/packages/queries/tracking-queries/issue-labels.messages";
import { contentEditorLinkedIssuesDialogMessages } from "@/components/content-editor/issues/content-editor-linked-issues-dialog.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";

import { getE2ePage, loginAsAdmin, loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import { newE2eContext } from "../fixtures/context";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
} from "../helpers/content-editor-fixture";
import { controlConnection } from "../helpers/harmonia-connection";
import { chooseOption } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import {
  addQuery,
  openProjectQueries,
  openQuery,
  queryField,
  readComments,
  readQuery,
  saveQuery,
  signInWithProject,
} from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
/** A change arrives in about a second. The open query's poll is every 15 seconds. */
const LIVE = { timeout: 10_000 };
/** Long enough for a page that polls. */
const POLLED = { timeout: 40_000 };
/** Longer than one poll of an open query. */
const QUIET_MS = 20_000;

const comment = (page: Page, text: string) =>
  page.getByTestId("issue-comment").filter({ hasText: text });
const sees = (page: Page, text: string, options = LIVE) =>
  comment(page, text).waitFor({ state: "visible", ...options });

/** Writes in the query's own comment box, which is the last one, and sends it. */
async function send(page: Page, text: string) {
  await page.locator(".ProseMirror").last().click();
  await page.keyboard.type(text);
  await page
    .getByRole("button", { name: uiText(issueCommentMessages.send), exact: true })
    .last()
    .click();
}

const STATUS_FIELD = issueDetailPanelMessages.fieldStatus;
const IN_PROGRESS = uiText(issueLabelMessages.statusInProgress);
const QA_FAILURE = uiText(issueLabelMessages.issueTypeQaFailure);
const showsField = (
  page: Page,
  field: Parameters<typeof queryField>[1],
  value: string,
  options = LIVE,
) =>
  queryField(page, field)
    .filter({ hasText: value })
    .waitFor({ state: "visible", ...options });

/** Counts how often the page asks go-svc for queries while the test only waits. */
async function readsWhileQuiet(page: Page) {
  // Reads that the last change asked for.
  await page.waitForTimeout(3_000);
  let count = 0;
  const onRequest = (request: { method(): string; url(): string }) => {
    if (request.method() === "GET" && new URL(request.url()).pathname.includes("/issue-sheet/"))
      count++;
  };
  page.on("request", onRequest);
  await page.waitForTimeout(QUIET_MS);
  page.off("request", onRequest);
  return count;
}

describe("queries, live", () => {
  useE2eBrowser();

  /** One query that an admin and a teammate have open, each in a browser of their own. */
  async function twoPeople(run: (people: Awaited<ReturnType<typeof open>>) => Promise<void>) {
    const people = await open();
    try {
      await run(people);
    } finally {
      await people.context.close();
    }
  }
  async function open() {
    const { page: mine, admin, project, add } = await signInWithProject();
    const teammate = await add("admin", "Tess");
    const query = await addQuery(project, { title: "Which basket is this?" });
    await enableWorkspaceFlag(admin.identity, WORKSPACE_HARMONIA_READS_FLAG);
    const context = await newE2eContext(mine.context().browser()!);
    try {
      const theirs = await context.newPage();
      const connection = await controlConnection(theirs);
      await loginAsIdentity(theirs, teammate.identity);
      await openQuery(mine, project, query);
      await openQuery(theirs, project, query);
      return { mine, theirs, admin, teammate, project, query, context, connection };
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  // @journey query.work.reply > query.work.live > query.work.offline
  it(
    "shows each other's replies and status, also those made without a connection",
    async () => {
      await twoPeople(async ({ mine, theirs, teammate, query, connection }) => {
        await send(mine, "The one in the header");
        await sees(theirs, "The one in the header");
        expect(await readsWhileQuiet(theirs)).toBe(0);

        await connection.down();
        await send(theirs, "Written on the train");
        await sees(theirs, "Written on the train");
        await chooseOption(theirs, queryField(theirs, STATUS_FIELD), IN_PROGRESS);
        await showsField(theirs, STATUS_FIELD, IN_PROGRESS);
        expect(await readComments(query.id)).toHaveLength(1);
        expect((await readQuery(query.id)).status).toBe("open");

        await connection.up();
        await sees(mine, "Written on the train", POLLED);
        await showsField(mine, STATUS_FIELD, IN_PROGRESS);
        expect((await readQuery(query.id)).status).toBe("in_progress");
        // Saved once, by the person who wrote it, and shown once to them.
        expect(
          (await readComments(query.id)).filter(({ body }) => body.includes("on the train")),
        ).toMatchObject([{ authorUserId: teammate.userId }]);
        await vi.waitFor(
          async () => expect(await comment(theirs, "Written on the train").count()).toBe(1),
          LIVE,
        );
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work > query.work.live > query.work.offline
  it(
    "keeps two people's changes to different fields, also those made without a connection",
    async () => {
      await twoPeople(async ({ mine, theirs, query, connection }) => {
        const priority = issueDetailPanelMessages.fieldPriority;
        const type = issueDetailPanelMessages.fieldType;
        await connection.down();
        await chooseOption(theirs, queryField(theirs, priority), "P1");
        await showsField(theirs, priority, "P1");
        // Meanwhile someone changes another field.
        await chooseOption(mine, queryField(mine, type), QA_FAILURE);
        await showsField(mine, type, QA_FAILURE);
        await vi.waitFor(
          async () => expect((await readQuery(query.id)).issueType).toBe("qa_failure"),
          LIVE,
        );

        await connection.up();
        await showsField(mine, priority, "P1", POLLED);
        await showsField(theirs, type, QA_FAILURE, POLLED);
        await showsField(theirs, priority, "P1");
        expect((await readQuery(query.id)).issueType).toBe("qa_failure");
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.reply > query.work.offline.closed
  it(
    "sends a reply that was written offline after its tab was closed",
    async () => {
      await twoPeople(async ({ mine, theirs, teammate, project, query, context, connection }) => {
        await connection.down();
        await send(theirs, "Sent from the tunnel");
        await sees(theirs, "Sent from the tunnel");
        await theirs.close();
        expect(await readComments(query.id)).toEqual([]);

        await context.setOffline(false);
        const again = await context.newPage();
        await openQuery(again, project, query);
        await sees(mine, "Sent from the tunnel", POLLED);
        await sees(again, "Sent from the tunnel");
        expect(await readComments(query.id)).toMatchObject([{ authorUserId: teammate.userId }]);
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work > query.work.live
  it(
    "follows a priority, a new reply and a deleted one that were saved over REST",
    async () => {
      await twoPeople(async ({ mine, teammate, project, query }) => {
        const path = `/projects/${project.projectId}/issue-sheet/${query.id}`;
        const value = { columnKey: "priority", value: "P1" };
        expect((await requestAs(teammate, "PATCH", `${path}/values`, value)).status).toBe(200);
        await showsField(mine, issueDetailPanelMessages.fieldPriority, "P1");

        const body = "Only on small screens";
        expect((await requestAs(teammate, "POST", `${path}/comments`, { body })).status).toBe(201);
        await sees(mine, body);
        const [saved] = await readComments(query.id);
        const deleted = await requestAs(teammate, "DELETE", `${path}/comments/${saved!.id}`);
        expect(deleted.status).toBe(204);
        await comment(mine, body).waitFor({ state: "hidden", ...LIVE });
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.find > query.work.live
  it(
    "adds, renames and removes queries in the project's open list",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const teammate = await add("admin", "Tess");
      await enableWorkspaceFlag(admin.identity, WORKSPACE_HARMONIA_READS_FLAG);
      await addQuery(project, { title: "Already here" });
      const list = await openProjectQueries(page, project);
      const row = (title: string) => list.getByRole("link").filter({ hasText: title }).first();
      await row("Already here").waitFor({ state: "visible", ...LIVE });

      const path = `/projects/${project.projectId}/issue-sheet`;
      const created = await requestAs(teammate, "POST", path, { title: "Is this a button?" });
      expect(created.status).toBe(201);
      await row("Is this a button?").waitFor({ state: "visible", ...LIVE });

      const { id } = (created.body as { issue: { id: string } }).issue;
      const renamed = await requestAs(teammate, "PATCH", `${path}/${id}`, {
        title: "Is this a link?",
      });
      expect(renamed.status).toBe(200);
      await row("Is this a link?").waitFor({ state: "visible", ...LIVE });

      expect((await requestAs(teammate, "DELETE", `${path}/${id}`)).status).toBeLessThan(300);
      await row("Is this a link?").waitFor({ state: "hidden", ...LIVE });
      expect(await row("Already here").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.raise
  it(
    "shows a string's new query in its open list in the editor",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const sourceText = "Your cart is empty";
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "cart.empty", sourceText },
      ]);
      await enableWorkspaceFlag(identity, WORKSPACE_HARMONIA_READS_FLAG);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, sourceText);
      await openRow(row);
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.addToIssueSheet);
      const linked = page.getByRole("dialog", {
        name: uiText(contentEditorLinkedIssuesDialogMessages.title),
        exact: true,
      });
      await linked
        .getByText(uiText(contentEditorLinkedIssuesDialogMessages.emptyLinked), { exact: true })
        .waitFor({ state: "visible", ...POLLED });

      const query = await addQuery(project, {
        title: "Who is speaking here?",
        translationKeyId: file.keyIds["cart.empty"]!,
        segmentId: file.keyIds["cart.empty"]!,
        sourcePath: file.sourcePath,
        targetLocale: "fr-FR",
        linkKind: "content_editor_segment",
      });
      await linked.getByText(query.title, { exact: true }).waitFor({ state: "visible", ...LIVE });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.reply
  it(
    "saves over REST and polls in a workspace without the flag",
    async () => {
      const { page, project, add } = await signInWithProject();
      const teammate = await add("admin", "Tess");
      const query = await addQuery(project, { title: "Which basket is this?" });
      let connections = 0;
      page.on("websocket", (socket) => {
        if (socket.url().includes("/v1/harmonia/connect")) connections++;
      });
      await openQuery(page, project, query);

      const saved = await saveQuery(page, () => send(page, "The one in the header"));
      expect(saved.status()).toBe(201);
      await sees(page, "The one in the header");
      const path = `/projects/${project.projectId}/issue-sheet/${query.id}`;
      const changed = await requestAs(teammate, "PATCH", path, { status: "in_progress" });
      expect(changed.status).toBe(200);
      await showsField(page, STATUS_FIELD, IN_PROGRESS, POLLED);
      expect(connections).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
