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
 * Runs that stop early, fail halfway or overlap: imports and pushes against the database, with a
 * Notion in memory.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import type { NotionPushRecord } from "@/lib/database/schema/notion";

import { NotionError, type NotionPage } from "./client";
import { runImportNotionPages } from "./import-notion-pages";
import type { NotionContentEdit } from "./page-markdown";
import { notionSourceEntries } from "./page-source";
import { runPushNotionTranslations } from "./push-notion-translations";

const mocks = vi.hoisted(() => ({ client: {} as object, files: new Map<string, string>() }));

vi.mock("@/lib/projects/jobs/enqueue-file-translation-job", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/jobs/enqueue-file-translation-job")>()),
  createFileTranslationJob: async () => ({ ok: true, jobId: "job_1", projectId: "p" }),
  enqueueExistingFileTranslationJob: async () => ({
    ok: false,
    code: "queue_unavailable",
    message: "The queue is down.",
  }),
}));

vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  loadNotionClient: async () => mocks.client,
}));

vi.mock("./constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./constants")>()),
  NOTION_MAX_PAGES_PER_RUN: 3,
}));

vi.mock("@/lib/file-storage/records", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/file-storage/records")>()),
  getLatestRepositorySourceFileVersion: async ({ sourcePath }: { sourcePath: string }) =>
    mocks.files.has(sourcePath) ? { storedFileId: sourcePath } : null,
  getStoredFileContent: async ({ fileId }: { fileId: string }) => ({
    content: Buffer.from(mocks.files.get(fileId)!),
  }),
}));

vi.mock("@/lib/projects/files/source-file-upload-service", () => ({
  uploadSourceFile: async (input: { sourcePath: string; file: { content: Buffer } }) => {
    mocks.files.set(input.sourcePath, input.file.content.toString("utf8"));
    return {
      ok: true,
      value: { destination: "native", file: { id: "f", sourceFileVersionId: "v" } },
    };
  },
}));

vi.mock("@/lib/intercom/wait-for-source-file-ingest", () => ({
  waitForSourceFileVersionIngest: async () => "ingested",
}));

/** Every text is approved, as its source and the language. */
vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  ProjectTranslationService: class {
    async loadAsPrefilledEntries(input: { sourcePath: string; targetLocale: string }) {
      const entries = Object.entries(notionSourceEntries(mocks.files.get(input.sourcePath)!));
      return {
        prefilled: Object.fromEntries(
          entries.map(([key, text]) => [key, `${text} ${input.targetLocale}`]),
        ),
      };
    }
  },
}));

type StoredPage = { title: string; markdown: string; texts: Record<string, string>; edited: Date };

/** Notion in memory. Each request takes `requestMs` of the test's clock. */
class MemoryNotion {
  readonly pages = new Map<string, StoredPage>();
  readonly created: string[] = [];
  readonly writes: string[] = [];
  requestMs = 0;
  /** Name of the next request that fails, after Notion did half of it. */
  failNext: string | null = null;
  rows: string[] = [];

  add(title: string, markdown: string, texts: Record<string, string> = {}) {
    const id = randomUUID();
    this.pages.set(id, { title, markdown, texts, edited: new Date() });
    return id;
  }

  edit(id: string, change: Partial<StoredPage>) {
    this.pages.set(id, { ...this.pages.get(id)!, edited: new Date(), ...change });
  }

  private tick(name: string) {
    vi.setSystemTime(Date.now() + this.requestMs);
    if (this.failNext !== name) return;
    this.failNext = null;
    throw new NotionError("notion_unavailable", "Notion is down.");
  }

  async getPage(id: string): Promise<NotionPage> {
    this.tick("getPage");
    const page = this.pages.get(id)!;
    return {
      id,
      url: `https://www.notion.so/${id.replaceAll("-", "")}`,
      title: page.title,
      lastEditedAt: page.edited.toISOString(),
      trashed: false,
      icon: null,
      dataSourceId: this.rows.includes(id) ? DATABASE : null,
      properties: {
        Name: { id: "title", type: "title", title: [{ plain_text: page.title }] },
        ...Object.fromEntries(
          Object.entries(page.texts).map(([name, text]) => [
            name,
            { id: name, type: "rich_text", rich_text: text ? [{ plain_text: text }] : [] },
          ]),
        ),
      },
    } as NotionPage;
  }

  async getMarkdown(id: string) {
    this.tick("getMarkdown");
    return { markdown: this.pages.get(id)!.markdown, complete: true };
  }

  async getDataSource(id: string) {
    this.tick("getDataSource");
    return { id, title: "Products", properties: {} };
  }

  async *listRows(_: unknown, cursor = "0") {
    for (let start = Number(cursor); start < this.rows.length; start += 2) {
      const next = start + 2 < this.rows.length ? String(start + 2) : null;
      yield {
        rows: await Promise.all(this.rows.slice(start, start + 2).map((id) => this.getPage(id))),
        next,
      };
    }
  }

  async createPage() {
    this.tick("createPage");
    const id = this.add("", "", { Notes: "" });
    this.created.push(id);
    return this.getPage(id);
  }

  async updateProperties(id: string, properties: Record<string, Record<string, unknown>>) {
    const page = this.pages.get(id)!;
    const texts = { ...page.texts };
    let { title } = page;
    for (const [name, value] of Object.entries(properties)) {
      const parts = (value.title ?? value.rich_text) as Array<{ text: { content: string } }>;
      const text = parts.map((part) => part.text.content).join("");
      if (value.title) title = text;
      else texts[name] = text;
    }
    this.edit(id, { title, texts });
    this.tick("updateProperties");
  }

  async editMarkdown(id: string, edits: NotionContentEdit[]) {
    if (edits.length > 0) this.writes.push("edit");
    let { markdown } = this.pages.get(id)!;
    for (const { old_str, new_str } of edits) markdown = markdown.replace(old_str, new_str);
    this.edit(id, { markdown });
    this.tick("editMarkdown");
  }

  async copyFile() {
    this.tick("copyFile");
    return "upload";
  }

  async findParagraphs(parentId: string, texts: ReadonlySet<string>) {
    return new Map([...texts].map((text) => [text, { id: text, parentId }]));
  }

  async addFileAfter(input: { paragraph: { id: string; parentId: string }; fileUploadId: string }) {
    const { id, parentId } = input.paragraph;
    const { markdown } = this.pages.get(parentId)!;
    this.edit(parentId, { markdown: markdown.replace(id, `${id}[${input.fileUploadId}]`) });
  }

  async deleteBlock(text: string) {
    for (const [id, { markdown }] of this.pages) {
      if (markdown.includes(text)) this.edit(id, { markdown: markdown.replace(text, "") });
    }
  }

  async replaceMarkdown(id: string, markdown: string) {
    this.writes.push("replace");
    this.edit(id, { markdown });
    this.tick("replaceMarkdown");
  }
}

const DATABASE = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const fixture = createAuthTestFixture();
let notion: MemoryNotion;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  notion = new MemoryNotion();
  mocks.client = notion;
  mocks.files.clear();
});

afterEach(async () => {
  vi.useRealTimers();
  await fixture.cleanup();
});

type NotionSource = { kind: "page" | "database"; id: string; title: string };

async function automationWith(sources: NotionSource[], targetLocales = ["fr-FR"]) {
  const { user, organization } = await fixture.createLocalWorkosIdentity();
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      organizationId: organization.id,
      createdByUserId: user.id,
      name: "Notion",
      sourceLocale: "en",
      targetLocales,
    })
    .returning();
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: organization.id,
      authorUserId: user.id,
      projectId: project!.id,
      name: "Pages",
      instructions: "",
      triggerConfig: { mode: "manual" },
      toolConfig: {
        notion: {
          enabled: true,
          workosUserId: "user",
          sources,
          includeSubpages: false,
          targetLocales: [],
          overwriteRemoteChanges: false,
        },
      },
    })
    .returning();
  return {
    organizationId: organization.id,
    automation: automation as unknown as WorkspaceAutomationRecord,
  };
}

const chosen = (id: string): NotionSource => ({ kind: "page", id, title: "Chosen" });
const forget = (automationId: string) =>
  db
    .select()
    .from(schema.notionImportProgress)
    .where(eq(schema.notionImportProgress.automationId, automationId));

describe("an import that is cut short", () => {
  it.each(["pages", "rows of a database"])(
    "goes on with the other %s in the next run",
    async (kind) => {
      const ids = Array.from({ length: 8 }, (_, n) => notion.add(`Page ${n}`, `Text ${n}`));
      if (kind !== "pages") notion.rows = ids;
      const input = await automationWith(
        kind === "pages"
          ? ids.map(chosen)
          : [{ kind: "database", id: DATABASE, title: "Products" }],
      );
      const runs = [];
      for (let run = 0; run < 3; run += 1) runs.push(await runImportNotionPages(input));

      expect(runs.map(({ imported }) => imported)).toEqual([3, 3, 2]);
      expect(runs.map(({ limited }) => limited)).toEqual([true, true, true]);
      expect(mocks.files.size).toBe(8);
      // The last run had room for one more page, so it started over, and the next goes on from there.
      expect(runs[2]!.skipped).toBe(1);
    },
  );

  it("starts over when other pages are chosen, and forgets its place once it is done", async () => {
    const ids = Array.from({ length: 5 }, (_, n) => notion.add(`Page ${n}`, `Text ${n}`));
    const input = await automationWith(ids.map(chosen));
    await runImportNotionPages(input);
    expect(await forget(input.automation.id)).toHaveLength(1);

    input.automation.toolConfig.notion!.sources = [chosen(ids[0]!)];
    expect(await runImportNotionPages(input)).toMatchObject({ skipped: 1, limited: false });
    expect(await forget(input.automation.id)).toHaveLength(0);
  });
});

it("skips a chosen row that is in a target language", async () => {
  const id = notion.add("Guide", "Texte", { Language: "French" });
  notion.rows = [id];
  const input = await automationWith([chosen(id)]);
  expect(await runImportNotionPages(input)).toMatchObject({ imported: 0, skippedOtherLanguage: 1 });
});

it("fails a chosen row whose columns can't be read, and keeps its texts", async () => {
  const id = notion.add("Guide", "Text", { Notes: "Soft" });
  notion.rows = [id];
  const input = await automationWith([chosen(id)]);
  await runImportNotionPages(input);
  const [file] = mocks.files.values();
  notion.edit(id, { markdown: "New text" });
  notion.failNext = "getDataSource";
  expect(await runImportNotionPages(input)).toMatchObject({ imported: 0, failed: 1 });
  expect([...mocks.files.values()]).toEqual([file]);
});

it("names a job that AI could not start on, and makes no second one", async () => {
  const input = await automationWith([chosen(notion.add("Guide", "Text"))]);
  Object.assign(input.automation.toolConfig, {
    createNativeTmsJob: { enabled: true },
    assignTranslateWithAgent: { enabled: true },
  });
  expect(await runImportNotionPages(input)).toMatchObject({ jobsNotStarted: ["job_1"] });
  expect(await runImportNotionPages(input)).toMatchObject({ jobsCreated: 0, skipped: 1 });
});

describe("a push", () => {
  /** An imported page, ready to push. */
  async function imported(markdown: string, locales?: string[], texts?: Record<string, string>) {
    const id = notion.add("Guide", markdown, texts);
    if (texts) notion.rows = [id];
    const input = await automationWith([chosen(id)], locales);
    await runImportNotionPages(input);
    const push = () => runPushNotionTranslations(input);
    const first = async () => (await push()).outcomes[0];
    const change = async (fields: Partial<StoredPage>) => {
      notion.edit(id, fields);
      await runImportNotionPages(input);
    };
    const target = () => notion.pages.get(notion.created[0]!)!;
    const wait = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
    return { id, push, first, change, target, wait, input };
  }

  it("that failed halfway goes on later, unless someone edited the page since", async () => {
    const { first, change, target, wait } = await imported("One");
    expect(await first()).toMatchObject({ status: "translated" });

    await change({ markdown: "Two" });
    notion.failNext = "editMarkdown";
    expect(await first()).toMatchObject({ status: "failed" });
    wait(60);
    expect(await first()).toMatchObject({ status: "translated" });
    expect(target().markdown).toBe("Two fr-FR");

    await change({ markdown: "Three" });
    notion.failNext = "updateProperties";
    expect(await first()).toMatchObject({ status: "failed" });
    wait(60);
    notion.edit(notion.created[0]!, { markdown: "Mine" });
    expect(await first()).toMatchObject({ status: "skipped", reason: "changed_in_notion" });
    expect(target().markdown).toBe("Mine");
  });

  it("replaces the content when an icon changed, and edits it when only texts did", async () => {
    const callout = (icon: string, text: string) => `<callout icon="${icon}">\n${text}\n</callout>`;
    const { first, change, target } = await imported(callout("💡", "One"));
    await first();
    await change({ markdown: callout("💡", "Two") });
    await first();
    await change({ markdown: callout("⚠️", "Two") });
    await first();
    expect(notion.writes).toEqual(["replace", "edit", "replace"]);
    expect(target().markdown).toBe(callout("⚠️", "Two fr-FR"));
    expect(await first()).toMatchObject({ status: "skipped", reason: "unchanged" });
  });

  it("leaves the page as it was when a file can't be copied", async () => {
    const { first, change, target } = await imported("One");
    await first();
    await change({
      markdown: "One\n![](https://prod-files-secure.s3.us-west-2.amazonaws.com/a.png)",
    });
    notion.failNext = "copyFile";
    expect(await first()).toMatchObject({ status: "failed" });
    expect(target().markdown).toBe("One fr-FR");

    expect(await first()).toMatchObject({ status: "translated" });
    expect(target().markdown).toBe("One fr-FR\n[upload]");
  });

  it("clears a column whose source was cleared, and no other", async () => {
    const { first, change, target } = await imported("Text", undefined, { Notes: "Soft" });
    await first();
    expect(target().texts).toMatchObject({ Notes: "Soft fr-FR" });
    await change({ texts: { Notes: "" } });
    await first();
    expect(target().texts).toMatchObject({ Notes: "" });
  });

  it("makes no second page while another push works on the source", async () => {
    const { push, first } = await imported("Text");
    // The second push starts and ends while the first one makes its page.
    const createPage = notion.createPage.bind(notion);
    let second: Awaited<ReturnType<typeof first>>;
    notion.createPage = async () => {
      notion.createPage = createPage;
      second = await first();
      return createPage();
    };
    expect(await push()).toMatchObject({ pushedLocales: 1 });
    expect(second!).toMatchObject({ status: "skipped", reason: "push_in_progress" });
    expect(notion.created).toHaveLength(1);
  });

  it("fills the pages it made before its time is over, and later pushes do the rest", async () => {
    const locales = Array.from({ length: 30 }, (_, n) => `x${n}-FR`);
    const { push, id, input } = await imported("Text", locales);
    notion.requestMs = 3000;
    const first = await push();
    expect(first.limited).toBe(true);
    expect(first.pushedLocales).toBeGreaterThan(5);
    notion.requestMs = 100;
    const second = await push();
    expect(second.pushedLocales).toBe(30 - first.pushedLocales);
    expect(notion.created).toHaveLength(30);

    const [state] = await db
      .select()
      .from(schema.notionPageSyncStates)
      .where(eq(schema.notionPageSyncStates.pageId, id));
    expect(state).toMatchObject({
      automationId: input.automation.id,
      pushClaimedUntil: null,
      lastPushRunAt: expect.any(Date),
    });
    const records = Object.values(state!.pushRecords as Record<string, NotionPushRecord>);
    expect(records.filter(({ unfinishedUntil }) => unfinishedUntil)).toEqual([]);
  });
});
