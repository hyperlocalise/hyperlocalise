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
 * HL-2105: webhooks about a project's content: source files, strings, translations, comments,
 * queries, and files and projects that reach 100%. A receiver gets ids only, which are checked
 * against the database. The scheduled job that sends them works for every workspace, so this flow
 * is in SERIAL_FLOWS.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import {
  CONTENT_CHANGE_EVENT_MAX_IDS,
  CONTENT_CHANGE_EVENT_TYPES,
  CONTENT_PROGRESS_EVENT_TYPES,
  type ContentChangeEventPayload,
  type ContentChangeEventType,
} from "@/lib/content-change-events/content-change-events-contract";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openSelectionMenu,
  saveDraft,
  SAVED,
  seedSourceFile,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  createBranch,
  readStringRows,
  SOURCE_FILE_NAME,
  translateInEditor,
  uploadSource,
  type Strings,
} from "../helpers/project-branches";
import { requestAs } from "../helpers/person-task-fixture";
import { BACKGROUND_WORK, createApiKey, publicApiDelete } from "../helpers/public-api";
import { changeTranslation } from "../helpers/releases-fixture";
import {
  addWebhookEndpoint,
  expectSignedWith,
  openWebhookInbox,
  readWebhooks,
  sendContentWebhooks,
} from "../helpers/webhook-fixture";

const TEST_TIMEOUT = 300_000;
const FRENCH = "fr-FR";

/** Untranslated strings, by key. */
function sources(texts: Record<string, string>): Strings {
  return Object.fromEntries(
    Object.entries(texts).map(([key, sourceText]) => [
      key,
      { sourceText, text: null, status: null },
    ]),
  );
}

/** An endpoint for these events, and a reader of what arrives there. */
async function listenTo(
  owner: EmulatorIdentity,
  project: NativeProjectFixture,
  eventTypes: ContentChangeEventType[],
) {
  const inbox = await openWebhookInbox();
  const endpoint = await addWebhookEndpoint(owner, {
    url: inbox.url,
    eventTypes,
    projectId: project.projectId,
  });
  let read = 0;

  async function readNew() {
    await sendContentWebhooks(project.organizationId, [endpoint.id]);
    const all = await readWebhooks(inbox);
    return all.slice(read).map((webhook) => {
      expectSignedWith(webhook, [endpoint.secret]);
      return JSON.parse(webhook.body) as ContentChangeEventPayload;
    });
  }

  return {
    /**
     * Sends what is waiting and returns what arrived since the last call. It must be exactly these
     * events, in any order. An import can still be at work, so this waits for them.
     */
    async expectEvents(types: readonly ContentChangeEventType[]) {
      const events = await vi.waitFor(async () => {
        const arrived = await readNew();
        expect(arrived.map(({ type }) => type).sort()).toEqual([...types].sort());
        return arrived;
      }, BACKGROUND_WORK);
      read += events.length;
      return events;
    },
    /** Waits until these many different strings were sent as added, and returns every event. */
    async waitForAddedStrings(count: number) {
      const events = await vi.waitFor(async () => {
        const arrived = await readNew();
        const added = arrived.filter(({ type }) => type === "string.added");
        expect(new Set(stringIds(added)).size).toBe(count);
        expect(arrived.map(({ type }) => type)).toContain("source_file.uploaded");
        return arrived;
      }, BACKGROUND_WORK);
      read += events.length;
      return events;
    },
  };
}

function stringIds(events: readonly ContentChangeEventPayload[]) {
  return events.flatMap(({ data }) => (data.strings ?? []).map(({ id }) => id));
}

/** The whole body of an event: anything more in it, such as a text or a name, fails the test. */
function eventBody(type: ContentChangeEventType, data: ContentChangeEventPayload["data"]) {
  return { id: expect.any(String), type, createdAt: expect.any(String), data };
}

function eventOf(events: readonly ContentChangeEventPayload[], type: ContentChangeEventType) {
  return events.find((event) => event.type === type);
}

async function readFile(projectId: string, sourcePath: string, branchName = "main") {
  const { repositorySourceFiles: files, repositorySourceFileVersions: versions } = schema;
  const [file] = await db
    .select({ id: files.id, versionId: versions.id })
    .from(files)
    .innerJoin(versions, eq(versions.repositorySourceFileId, files.id))
    .where(
      and(
        eq(files.projectId, projectId),
        eq(files.sourcePath, sourcePath),
        eq(files.branchName, branchName),
      ),
    )
    .orderBy(desc(versions.createdAt))
    .limit(1);
  return file!;
}

async function readStringIds(projectId: string, branchName = "main") {
  const rows = await readStringRows(projectId, branchName);
  return Object.fromEntries(rows.map(({ key, id }) => [key, id]));
}

async function readTranslationId(translationKeyId: string) {
  const { projectTranslations: translations } = schema;
  const [translation] = await db
    .select({ id: translations.id })
    .from(translations)
    .where(
      and(
        eq(translations.translationKeyId, translationKeyId),
        eq(translations.targetLocale, FRENCH),
      ),
    );
  return translation!.id;
}

async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Content webhooks E2E");
  return { page, owner, project };
}

async function hideString(page: Page, project: NativeProjectFixture, sourceText: string) {
  await openContentEditor(page, project, SOURCE_FILE_NAME);
  await openSelectionMenu(page, [sourceText]);
  await page.getByRole("menuitem", { name: "Hide selected", exact: true }).click();
  await vi.waitFor(async () => {
    const rows = await readStringRows(project.projectId, "main");
    expect(rows.find((row) => row.sourceText === sourceText)!.isHidden).toBe(true);
  }, SAVED);
}

describe("webhooks about content", () => {
  useE2eBrowser();

  // @journey dev.hook.content
  it(
    "sends ids of uploaded files and changed strings, only to endpoints that ask for them",
    async () => {
      const { page, owner: stranger, project: strangerProject } = await provisionProject();
      const { owner, project } = await provisionProject();
      const elsewhere = await openWebhookInbox();
      const jobsOnly = await openWebhookInbox();
      const strangerEndpoint = await addWebhookEndpoint(stranger, {
        url: elsewhere.url,
        eventTypes: [...CONTENT_CHANGE_EVENT_TYPES],
      });
      const jobEndpoint = await addWebhookEndpoint(owner, { url: jobsOnly.url });
      const receiver = await listenTo(owner, project, [...CONTENT_CHANGE_EVENT_TYPES]);
      const { projectId } = project;
      const main = { id: projectId, branch: "main" };

      const texts = { cancel: "Cancel", pay: "Pay", title: "Checkout" };
      await uploadSource(page, project, "main", sources(texts));
      const uploaded = await receiver.expectEvents(["source_file.uploaded", "string.added"]);
      const ids = await readStringIds(projectId);
      const first = await readFile(projectId, SOURCE_FILE_NAME);
      const file = { id: first.id };
      expect(eventOf(uploaded, "source_file.uploaded")).toEqual(
        eventBody("source_file.uploaded", {
          project: main,
          file: { ...file, versionId: first.versionId },
        }),
      );
      const added = eventOf(uploaded, "string.added")!;
      expect(added).toEqual(
        eventBody("string.added", { project: main, file, strings: expect.any(Array) }),
      );
      expect(added.data.strings).toHaveLength(3);
      expect(added.data.strings).toEqual(
        expect.arrayContaining([{ id: ids.cancel }, { id: ids.pay }, { id: ids.title }]),
      );

      const changed = sources({ pay: "Pay now", title: "Checkout" });
      await uploadSource(page, project, "main", changed, { deleteMissing: true });
      const updated = await receiver.expectEvents([
        "source_file.uploaded",
        "string.deleted",
        "string.updated",
      ]);
      const second = await readFile(projectId, SOURCE_FILE_NAME);
      expect(second.versionId).not.toBe(first.versionId);
      expect(eventOf(updated, "source_file.uploaded")!.data.file).toEqual({
        ...file,
        versionId: second.versionId,
      });
      expect(eventOf(updated, "string.updated")).toEqual(
        eventBody("string.updated", { project: main, file, strings: [{ id: ids.pay! }] }),
      );
      expect(eventOf(updated, "string.deleted")).toEqual(
        eventBody("string.deleted", { project: main, file, strings: [{ id: ids.cancel! }] }),
      );

      const { projectId: strangerProjectId, organizationId: strangerId } = strangerProject;
      expect(strangerProjectId).not.toBe(projectId);
      await sendContentWebhooks(strangerId, [strangerEndpoint.id, jobEndpoint.id]);
      expect(await readWebhooks(elsewhere)).toEqual([]);
      expect(await readWebhooks(jobsOnly)).toEqual([]);
    },
    TEST_TIMEOUT,
  );

  // @journey dev.hook.content
  it(
    "names the language of a translation that is saved, approved or deleted",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { projectId } = project;
      await uploadSource(page, project, "main", sources({ pay: "Pay", title: "Checkout" }));
      const { secret } = await createApiKey(page, owner);
      const receiver = await listenTo(owner, project, [
        "translation.updated",
        "translation.approved",
        "translation.deleted",
      ]);
      const { pay } = await readStringIds(projectId);
      const { id: fileId } = await readFile(projectId, SOURCE_FILE_NAME);

      const state = { sourceText: "Pay", text: "Payer" };
      await translateInEditor(page, project, "main", [{ ...state, status: "draft" }]);
      const saved = await receiver.expectEvents(["translation.updated"]);
      const data = {
        project: { id: projectId, branch: "main" },
        file: { id: fileId },
        locale: FRENCH,
        translations: [{ id: await readTranslationId(pay!), stringId: pay! }],
      };
      expect(saved).toEqual([eventBody("translation.updated", data)]);

      await translateInEditor(page, project, "main", [{ ...state, status: "approved" }]);
      const approved = await receiver.expectEvents(["translation.approved"]);
      expect(approved).toEqual([eventBody("translation.approved", data)]);

      await publicApiDelete(
        secret,
        `/v1/projects/${projectId}/strings/${pay}/translations/${FRENCH}`,
      );
      const deleted = await receiver.expectEvents(["translation.deleted"]);
      expect(deleted).toEqual([eventBody("translation.deleted", data)]);
    },
    TEST_TIMEOUT,
  );

  // @journey dev.hook.content > dev.hook.finished
  it(
    "says when a file and the whole project are translated, and when they are approved",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { projectId } = project;
      await uploadSource(page, project, "main", sources({ pay: "Pay", title: "Checkout" }));
      await seedSourceFile(project, "help.json", [{ key: "help", sourceText: "Help" }]);
      const receiver = await listenTo(owner, project, [...CONTENT_PROGRESS_EVENT_TYPES]);
      const scope = { project: { id: projectId, branch: "main" }, locale: FRENCH };
      const checkout = { ...scope, file: { id: (await readFile(projectId, SOURCE_FILE_NAME)).id } };
      const help = { ...scope, file: { id: (await readFile(projectId, "help.json")).id } };

      const pay = { sourceText: "Pay", text: "Payer" };
      const title = { sourceText: "Checkout", text: "Paiement" };
      await translateInEditor(page, project, "main", [{ ...pay, status: "approved" }]);
      await receiver.expectEvents([]);
      await translateInEditor(page, project, "main", [{ ...title, status: "draft" }]);
      expect(await receiver.expectEvents(["file.translated"])).toEqual([
        eventBody("file.translated", checkout),
      ]);
      await seedTranslations(project, FRENCH, { help: { text: "Aide", status: "draft" } });
      expect(await receiver.expectEvents(["file.translated", "project.translated"])).toEqual(
        expect.arrayContaining([
          eventBody("file.translated", help),
          eventBody("project.translated", scope),
        ]),
      );

      await translateInEditor(page, project, "main", [{ ...title, status: "approved" }]);
      expect(await receiver.expectEvents(["file.approved"])).toEqual([
        eventBody("file.approved", checkout),
      ]);
      await changeTranslation(project, "help", { status: "approved" });
      expect(await receiver.expectEvents(["file.approved", "project.approved"])).toEqual(
        expect.arrayContaining([
          eventBody("file.approved", help),
          eventBody("project.approved", scope),
        ]),
      );
    },
    TEST_TIMEOUT,
  );

  // @journey dev.hook.finished
  it(
    "says it again when a new string is finished, also before the job runs in between",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { projectId } = project;
      await uploadSource(page, project, "main", sources({ pay: "Pay" }));
      const receiver = await listenTo(owner, project, [...CONTENT_PROGRESS_EVENT_TYPES]);
      await seedTranslations(project, FRENCH, { pay: { text: "Payer", status: "approved" } });
      await receiver.expectEvents(CONTENT_PROGRESS_EVENT_TYPES);

      // HL-2114: nothing runs between the upload and the translation, so the file is complete
      // both times the job counts it.
      await uploadSource(page, project, "main", sources({ pay: "Pay", total: "Total" }));
      const total = { sourceText: "Total", text: "Total", status: "approved" };
      await translateInEditor(page, project, "main", [total]);
      const scope = { project: { id: projectId, branch: "main" }, locale: FRENCH };
      const file = { id: (await readFile(projectId, SOURCE_FILE_NAME)).id };
      expect(await receiver.expectEvents(CONTENT_PROGRESS_EVENT_TYPES)).toEqual(
        expect.arrayContaining([
          eventBody("file.translated", { ...scope, file }),
          eventBody("file.approved", { ...scope, file }),
          eventBody("project.translated", scope),
          eventBody("project.approved", scope),
        ]),
      );
      await receiver.expectEvents([]);
    },
    TEST_TIMEOUT,
  );

  // @journey dev.hook.finished > editor.tick.hide
  it(
    "does not wait for a hidden string, and does not count a rejected translation",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { projectId } = project;
      await uploadSource(page, project, "main", sources({ pay: "Pay", title: "Checkout" }));
      const receiver = await listenTo(owner, project, ["string.updated", "file.translated"]);

      await hideString(page, project, "Checkout");
      const { title } = await readStringIds(projectId);
      const [hidden] = await receiver.expectEvents(["string.updated"]);
      expect(hidden!.data.strings).toEqual([{ id: title }]);

      await seedTranslations(project, FRENCH, { pay: { text: "Paye", status: "rejected" } });
      await receiver.expectEvents([]);
      await openContentEditor(page, project, SOURCE_FILE_NAME);
      await saveDraft(page, editorRow(page, "Pay"), "Payer");
      await vi.waitFor(async () => {
        const rows = await readStringRows(projectId, "main");
        expect(rows.find(({ key }) => key === "pay")!.text).toBe("Payer");
      }, SAVED);
      await receiver.expectEvents(["file.translated"]);
    },
    TEST_TIMEOUT,
  );

  // @journey dev.hook.content
  it(
    "splits a large upload into events of 100 strings, and names the branch of a change",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { projectId } = project;
      const receiver = await listenTo(owner, project, [
        "source_file.uploaded",
        "string.added",
        "string.updated",
      ]);
      const total = 250;
      const texts = Object.fromEntries(
        Array.from({ length: total }, (_, index) => [`line_${index}`, `Line ${index}`]),
      );
      await uploadSource(page, project, "main", sources(texts));
      const events = await receiver.waitForAddedStrings(total);
      const added = events.filter(({ type }) => type === "string.added");
      expect(added.length).toBeGreaterThanOrEqual(3);
      for (const event of added) {
        expect(stringIds([event]).length).toBeLessThanOrEqual(CONTENT_CHANGE_EVENT_MAX_IDS);
      }
      const saved = Object.values(await readStringIds(projectId));
      expect(stringIds(added).sort()).toEqual(saved.sort());

      await createBranch(page, project, "spring");
      const copied = await vi.waitFor(async () => {
        const ids = await readStringIds(projectId, "spring");
        expect(Object.keys(ids)).toHaveLength(total);
        return ids;
      }, BACKGROUND_WORK);
      const branchReceiver = await listenTo(owner, project, ["string.updated"]);
      await uploadSource(page, project, "spring", sources({ ...texts, line_7: "Line seven" }));
      const [change] = await branchReceiver.expectEvents(["string.updated"]);
      expect(change).toEqual(
        eventBody("string.updated", {
          project: { id: projectId, branch: "spring" },
          file: { id: (await readFile(projectId, SOURCE_FILE_NAME, "spring")).id },
          strings: [{ id: copied.line_7! }],
        }),
      );
    },
    TEST_TIMEOUT,
  );

  // @journey dev.hook.comments
  it(
    "sends the ids of new comments and queries, and nothing when they change later",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { projectId } = project;
      await uploadSource(page, project, "main", sources({ pay: "Pay", title: "Checkout" }));
      const { pay } = await readStringIds(projectId);
      const file = { id: (await readFile(projectId, SOURCE_FILE_NAME)).id };
      const receiver = await listenTo(owner, project, ["comment.added", "query.added"]);
      const onPay = { project: { id: projectId, branch: "main" }, file, locale: FRENCH };

      /** Sends what the editor or the Queries page sends, and returns what go-svc saved. */
      const write = async (method: "POST" | "PATCH", path: string, body: unknown) => {
        const saved = await requestAs(
          { identity: owner },
          method,
          `/projects/${projectId}${path}`,
          body,
        );
        expect([200, 201], JSON.stringify(saved.body)).toContain(saved.status);
        return saved.body;
      };
      const comments = "/files/detail/cat/comments";
      const writeComment = async (text: string, parentCommentId?: string) => {
        const { comment } = (await write("POST", comments, {
          sourcePath: SOURCE_FILE_NAME,
          targetLocale: FRENCH,
          externalStringId: pay,
          text,
          parentCommentId,
        })) as { comment: { externalCommentId: string } };
        return comment.externalCommentId;
      };
      const writeQuery = async (body: object) => {
        const { issue } = (await write("POST", "/issue-sheet", body)) as { issue: { id: string } };
        return issue.id;
      };

      // A comment on a string, then a reply to it.
      const questionId = await writeComment("Is this a button?");
      expect(await receiver.expectEvents(["comment.added"])).toEqual([
        eventBody("comment.added", { ...onPay, comments: [{ id: questionId, stringId: pay! }] }),
      ]);
      const replyId = await writeComment("Yes, on the last step.", questionId);
      expect(await receiver.expectEvents(["comment.added"])).toEqual([
        eventBody("comment.added", { ...onPay, comments: [{ id: replyId, stringId: pay! }] }),
      ]);

      // A query about a string, and one about the project as a whole.
      const aboutPay = await writeQuery({
        title: "Which button is this?",
        targetLocale: FRENCH,
        sourcePath: SOURCE_FILE_NAME,
        translationKeyId: pay,
      });
      expect(await receiver.expectEvents(["query.added"])).toEqual([
        eventBody("query.added", { ...onPay, queries: [{ id: aboutPay, stringId: pay! }] }),
      ]);
      const general = await writeQuery({ title: "Who reviews the French texts?" });
      expect(await receiver.expectEvents(["query.added"])).toEqual([
        eventBody("query.added", {
          project: { id: projectId, branch: null },
          queries: [{ id: general }],
        }),
      ]);

      // A comment on a query names the query.
      const { comment } = (await write("POST", `/issue-sheet/${aboutPay}/comments`, {
        body: "See the screenshot.",
      })) as { comment: { id: string } };
      expect(await receiver.expectEvents(["comment.added"])).toEqual([
        eventBody("comment.added", {
          ...onPay,
          query: { id: aboutPay },
          comments: [{ id: comment.id, stringId: pay! }],
        }),
      ]);

      await write("PATCH", `${comments}/${questionId}/resolve`, {});
      await write("PATCH", `/issue-sheet/${aboutPay}`, { status: "resolved" });
      await write("PATCH", `/issue-sheet/${aboutPay}/comments/${comment.id}`, {
        body: "See the new screenshot.",
      });
      await receiver.expectEvents([]);
    },
    TEST_TIMEOUT,
  );
});
