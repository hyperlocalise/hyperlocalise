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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  storeRepositorySourceFile: vi.fn(),
  waitForIngest: vi.fn(),
  importExistingRepositoryTranslations: vi.fn(),
  dispatchSourceBatchWhenSyncStored: vi.fn(),
}));

// Files are read in a sandbox, so `store` below puts their strings into the project instead.
vi.mock("@/lib/file-storage/upload-repository-source-files", () => ({
  storeRepositorySourceFile: mocks.storeRepositorySourceFile,
  findUnchangedRepositorySourceFile: async () => null,
}));
vi.mock("./synced-source-files", () => ({
  waitForIngest: mocks.waitForIngest,
  loadSyncReports: async () => [],
  markSyncReportsShown: async () => undefined,
}));
vi.mock("./import-existing-repository-translations", () => ({
  importExistingRepositoryTranslations: mocks.importExistingRepositoryTranslations,
}));
vi.mock("@/lib/visual-workflows/dispatch/source-batch", () => ({
  dispatchSourceBatchWhenSyncStored: mocks.dispatchSourceBatchWhenSyncStored,
}));
vi.mock("@/workflows/adapters", () => ({
  createTranslationFileImportQueue: () => ({ enqueue: vi.fn() }),
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { createContentfulConnection } from "@/lib/contentful/connections";
import { ContentfulManagementClient } from "@/lib/contentful/client";
import type { ContentfulContentType, ContentfulEntry } from "@/lib/contentful/types";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import type { ContentSyncConfig } from "./content-sync-types";
import { executeContentfulContentSync } from "./execute-contentful-content-sync";

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  mocks.storeRepositorySourceFile.mockImplementation(store);
  mocks.waitForIngest.mockResolvedValue("ingested");
  mocks.importExistingRepositoryTranslations.mockResolvedValue({
    queued: 1,
    skipped: 0,
    failed: 0,
  });
});

afterEach(async () => {
  vi.resetAllMocks();
  await authFixture.cleanup();
});

const keys = schema.projectTranslationKeys;
const files = schema.repositorySourceFiles;

/** Does what storing and reading a file does: its strings are in the project, and no others show. */
async function store(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  content: Buffer;
}) {
  const { organizationId, projectId, sourcePath } = input;
  const scope = and(eq(files.projectId, projectId), eq(files.sourcePath, sourcePath));
  const [known] = await db.select().from(files).where(scope);
  const [file] = known
    ? [known]
    : await db.insert(files).values({ organizationId, projectId, sourcePath }).returning();
  const strings = JSON.parse(input.content.toString("utf8")) as Record<string, string>;
  const existing = await db.select().from(keys).where(eq(keys.repositorySourceFileId, file!.id));
  for (const [key, sourceText] of Object.entries(strings)) {
    if (existing.some((row) => row.key === key)) continue;
    await db.insert(keys).values({
      organizationId,
      projectId,
      repositorySourceFileId: file!.id,
      key,
      sourceText,
      normalizedSourceText: sourceText,
    });
  }
  return { outcome: "uploaded", sourceFileVersionId: randomUUID(), storedFileId: randomUUID() };
}

const article: ContentfulContentType = {
  sys: { id: "article" },
  name: "Article",
  displayField: "title",
  fields: [
    { id: "title", name: "Title", type: "Symbol", localized: true },
    { id: "summary", name: "Summary", type: "Text", localized: true },
  ],
};

type Fields = ContentfulEntry["fields"];

/** A Contentful space in memory. */
function createSpace(entries: Record<string, Fields>, locales = ["en-US", "fr"]) {
  const space = {
    entries: new Map(
      Object.entries(entries).map(([id, fields]) => [
        id,
        {
          sys: {
            id,
            version: 2,
            publishedVersion: 1 as number | undefined,
            contentType: { sys: { id: "article" } },
          },
          fields,
        },
      ]),
    ),
    writes: 0,
    /** Answers the next update with this status. */
    refuseWith: null as number | null,
  };
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url);
    const id = /\/entries\/(.+)$/.exec(pathname)?.[1];
    if (id && init?.method === "PUT") {
      if (space.refuseWith) {
        return Response.json({ message: "Refused" }, { status: space.refuseWith });
      }
      const entry = space.entries.get(id)!;
      const { fields } = JSON.parse(init.body as string) as { fields: Fields };
      const saved = { sys: { ...entry.sys, version: entry.sys.version + 1 }, fields };
      space.entries.set(id, saved);
      space.writes += 1;
      return Response.json(saved);
    }
    if (pathname.endsWith("/locales")) {
      const items = locales.map((code, index) => ({ code, name: code, default: index === 0 }));
      return Response.json({ total: items.length, items });
    }
    if (pathname.endsWith("/content_types/article")) return Response.json(article);
    if (pathname.endsWith("/entries")) {
      const items = [...space.entries.values()];
      return Response.json({ total: items.length, items });
    }
    return Response.json({ message: "Not found" }, { status: 404 });
  };
  const client = new ContentfulManagementClient({
    accessToken: "token",
    spaceId: "space",
    environmentId: "master",
    fetchImpl: fetchImpl as typeof fetch,
  });
  const fieldsIn = (entryId: string, locale: string) =>
    Object.fromEntries(
      Object.entries(space.entries.get(entryId)!.fields).flatMap(([field, values]) =>
        values?.[locale] === undefined ? [] : [[field, values[locale]]],
      ),
    );
  return Object.assign(space, { client, fieldsIn });
}

async function createSync(
  space: ReturnType<typeof createSpace>,
  options: { targetLocales?: string[]; config?: Partial<ContentSyncConfig> } = {},
) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const projectId = `project_${randomUUID()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId: organization.id,
    teamId: team.id,
    createdByUserId: user.id,
    name: "Contentful",
    sourceLocale: "en-US",
    targetLocales: options.targetLocales ?? ["fr-FR"],
  });
  const { connection } = await createContentfulConnection({
    organizationId: organization.id,
    userId: user.id,
    displayName: "Marketing site",
    spaceId: "space",
    environmentId: "master",
    contentTypeIds: [],
    fieldConfig: {},
    accessToken: "token",
  });
  const syncConfig: ContentSyncConfig = {
    provider: "contentful",
    connectionId: connection.id,
    resourceKey: "Marketing site",
    providerFolder: "",
    projectFolder: "contentful/site",
    contentTypeIds: ["article"],
    ...options.config,
  };
  const [sync] = await db
    .insert(schema.projectContentSyncs)
    .values({ organizationId: organization.id, projectId, syncConfig })
    .returning();
  const run = async () => {
    const result = await executeContentfulContentSync({
      organizationId: organization.id,
      projectId,
      syncId: sync!.id,
      runId: randomUUID(),
      syncConfig,
      client: space.client,
    });
    if (!result.ok) throw new Error(result.error.message);
    return result.value;
  };
  const strings = async () => {
    const rows = await db
      .select({ path: files.sourcePath, key: keys.key, isHidden: keys.isHidden })
      .from(keys)
      .innerJoin(files, eq(files.id, keys.repositorySourceFileId))
      .where(eq(keys.projectId, projectId));
    return Object.fromEntries(rows.map(({ path, key, isHidden }) => [`${path}:${key}`, isHidden]));
  };
  const translate = async (
    key: string,
    text: string,
    status: "approved" | "needs_review" = "approved",
  ) => {
    const [row] = await db
      .select({ id: keys.id })
      .from(keys)
      .where(and(eq(keys.projectId, projectId), eq(keys.key, key)));
    const translations = schema.projectTranslations;
    await db
      .insert(translations)
      .values({
        organizationId: organization.id,
        projectId,
        translationKeyId: row!.id,
        targetLocale: "fr-FR",
        text,
        status,
      })
      .onConflictDoUpdate({
        target: [translations.translationKeyId, translations.targetLocale],
        set: { text, status },
      });
  };
  return { run, strings, translate };
}

describe("executeContentfulContentSync", () => {
  it("brings each published entry in as a file, and hides it once it is unpublished", async () => {
    const space = createSpace({
      a1: { title: { "en-US": "Summer sale" }, summary: { "en-US": "All of it" } },
      a2: { title: { "en-US": "Summer sale" } },
      draft: { title: { "en-US": "Not yet" } },
      empty: { title: { fr: "Rien" } },
    });
    space.entries.get("draft")!.sys.publishedVersion = undefined;
    const sync = await createSync(space);

    expect((await sync.run()).pulled).toMatchObject({ uploaded: 2, failed: 0, remaining: 0 });
    expect(await sync.strings()).toEqual({
      "contentful/site/article/summer-sale.json:title": false,
      "contentful/site/article/summer-sale.json:summary": false,
      "contentful/site/article/summer-sale-a2.json:title": false,
    });

    // A new title keeps the file, and with it the translations.
    space.entries.get("a1")!.fields.title!["en-US"] = "Winter sale";
    space.entries.get("a2")!.sys.publishedVersion = undefined;
    expect((await sync.run()).pulled.files).toEqual([
      {
        path: "contentful/site/article/summer-sale-a2.json",
        clashes: [],
        missingKeys: ["title"],
      },
    ]);
    expect(await sync.strings()).toEqual({
      "contentful/site/article/summer-sale.json:title": false,
      "contentful/site/article/summer-sale.json:summary": false,
      "contentful/site/article/summer-sale-a2.json:title": true,
    });
  });

  it("sends approved translations as a draft, once, and not those waiting for review", async () => {
    const space = createSpace({
      a1: { title: { "en-US": "Sale" }, summary: { "en-US": "All of it" } },
    });
    const sync = await createSync(space, { targetLocales: ["fr-FR", "vi-VN"] });
    expect((await sync.run()).pushed).toMatchObject({ written: 0, missingLocales: ["vi-VN"] });

    await sync.translate("title", "Soldes");
    await sync.translate("summary", "Tout", "needs_review");
    expect((await sync.run()).pushed).toMatchObject({ written: 1, kept: 0, remaining: 0 });
    expect(space.fieldsIn("a1", "fr")).toEqual({ title: "Soldes" });
    expect(space.fieldsIn("a1", "en-US")).toEqual({ title: "Sale", summary: "All of it" });
    expect(space.entries.get("a1")!.sys.publishedVersion).toBe(1);

    expect((await sync.run()).pushed).toMatchObject({ written: 0, kept: 0 });
    expect(space.writes).toBe(1);
  });

  it("never replaces a translation that someone wrote or changed in Contentful", async () => {
    const space = createSpace({
      a1: {
        title: { "en-US": "Sale", fr: "Les soldes" },
        summary: { "en-US": "All of it" },
      },
    });
    const sync = await createSync(space);
    await sync.run();
    await sync.translate("title", "Soldes");
    await sync.translate("summary", "Tout");
    expect((await sync.run()).pushed).toMatchObject({ written: 1, kept: 1 });
    expect(space.fieldsIn("a1", "fr")).toEqual({ title: "Les soldes", summary: "Tout" });

    // What the sync wrote itself is replaced by a newer translation, until an editor changes it.
    await sync.translate("summary", "Tout doit partir");
    expect((await sync.run()).pushed).toMatchObject({ written: 1, kept: 1 });
    space.entries.get("a1")!.fields.summary!.fr = "Vraiment tout";
    await sync.translate("summary", "Tout, tout");
    expect((await sync.run()).pushed).toMatchObject({ written: 0, kept: 2 });
    expect(space.fieldsIn("a1", "fr")).toEqual({ title: "Les soldes", summary: "Vraiment tout" });
  });

  it("imports what Contentful has when asked, and then takes later changes back", async () => {
    const space = createSpace({ a1: { title: { "en-US": "Sale", fr: "Les soldes" } } });
    const sync = await createSync(space, { config: { importExistingTranslations: true } });
    expect((await sync.run()).pulled.existingTranslations).toMatchObject({ queued: 1 });
    const [imported] = mocks.importExistingRepositoryTranslations.mock.calls[0] as [
      { files: unknown; status: string; reader: { readFile: () => Promise<{ value: Buffer }> } },
    ];
    expect(imported.status).toBe("needs_review");
    expect(JSON.parse((await imported.reader.readFile()).value.toString("utf8"))).toEqual({
      title: "Les soldes",
    });

    await sync.translate("title", "Grands soldes");
    expect((await sync.run()).pushed).toMatchObject({ written: 1, kept: 0 });
    expect(space.fieldsIn("a1", "fr")).toEqual({ title: "Grands soldes" });
  });

  it("leaves an entry that changed during the run, and reports a refusal", async () => {
    const space = createSpace({ a1: { title: { "en-US": "Sale" } } });
    const sync = await createSync(space);
    await sync.run();
    await sync.translate("title", "Soldes");

    space.refuseWith = 409;
    expect((await sync.run()).pushed).toMatchObject({ written: 0, remaining: 1 });
    space.refuseWith = 403;
    expect((await sync.run()).pushed).toMatchObject({
      written: 0,
      error: { code: "content_sync_push_failed" },
    });
    space.refuseWith = null;
    expect((await sync.run()).pushed).toMatchObject({ written: 1 });
  });

  it("counts an entry that couldn't be read, and sends nothing for it", async () => {
    const space = createSpace({
      a1: { title: { "en-US": "Sale" } },
      a2: { title: { "en-US": "News" } },
    });
    const sync = await createSync(space);
    mocks.waitForIngest.mockResolvedValueOnce("failed");
    expect((await sync.run()).pulled).toMatchObject({ uploaded: 1, failed: 1 });
  });

  it("stops when a content type is gone, so nothing is hidden", async () => {
    const space = createSpace({ a1: { title: { "en-US": "Sale" } } });
    const sync = await createSync(space, { config: { contentTypeIds: ["article", "gone"] } });
    await expect(sync.run()).rejects.toThrow("no longer has the content type gone");
    expect(await sync.strings()).toEqual({});
  });
});
