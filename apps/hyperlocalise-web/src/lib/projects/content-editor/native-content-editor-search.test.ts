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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { ProjectFileContentEditorQueueFilter } from "@/lib/projects/content-editor/queue-filter-schema";
import { nativeInlineTagCountSql } from "@/lib/projects/content-editor/native-content-editor-queue-filter";
import { getNativeProjectContentEditorFile } from "@/lib/projects/content-editor/native-content-editor-service";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await authFixture.cleanup();
});

describe("native CAT queue search", () => {
  async function seedProjectWithSegments() {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const [project] = await db
      .insert(schema.projects)
      .values({
        id: `project_${randomUUID()}`,
        organizationId: organization.id,
        teamId: team.id,
        createdByUserId: user.id,
        name: "Tourfinder",
        description: "",
        translationContext: "",
        sourceLocale: "en-US",
        targetLocales: ["vi-VN"],
      })
      .returning();

    const sourcePath = "lang/en-US.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project!.id,
      sourcePath,
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project!.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        { key: "nav.last", text: "Last", context: null },
        { key: "hero.title", text: "Welcome home", context: "Homepage hero" },
        { key: "cta.start", text: "Get started finally", context: null },
        { key: "settings.rate_limit", text: "Rate limit exceeded", context: null },
      ],
    });

    const keys = await db
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));

    const lastKey = keys.find((row) => row.key === "nav.last");
    expect(lastKey).toBeDefined();

    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project!.id,
      translationKeyId: lastKey!.id,
      targetLocale: "vi-VN",
      text: "cuối cùng",
      status: "draft",
    });

    return { organization, project: project!, sourcePath };
  }

  async function search(input: {
    organizationId: string;
    projectId: string;
    sourcePath: string;
    search: string;
    advancedFilter?: ContentEditorAdvancedQueueFilter;
    queueFilter?: ProjectFileContentEditorQueueFilter;
  }) {
    return getNativeProjectContentEditorFile({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      targetLocale: "vi-VN",
      canEditTranslations: true,
      organizationSlug: "tripsocial",
      pagination: {
        offset: 0,
        limit: 50,
        search: input.search,
        queueFilter: input.queueFilter ?? "all",
        advancedFilter: input.advancedFilter,
        paginated: true,
      },
    });
  }

  it("matches source text content", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const result = await search({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      search: "Welcome",
    });

    expect(result?.segments.map((segment) => segment.key)).toEqual(["hero.title"]);
    expect(result?.pagination?.totalCount).toBe(1);
  });

  it("matches multi-word source text case-insensitively", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const result = await search({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      search: "welcome HOME",
    });

    expect(result?.segments.map((segment) => segment.key)).toEqual(["hero.title"]);
  });

  it("matches context text", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const result = await search({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      search: "Homepage hero",
    });

    expect(result?.segments.map((segment) => segment.key)).toEqual(["hero.title"]);
  });

  it("matches target translation text for the active locale", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const result = await search({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      search: "cuối cùng",
    });

    expect(result?.segments.map((segment) => segment.key)).toEqual(["nav.last"]);
    expect(result?.segments[0]?.sourceText).toBe("Last");
    expect(result?.pagination?.totalCount).toBe(1);
  });

  it("matches target text typed with combining accents", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const result = await search({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      search: "cuo\u0302\u0301i cu\u0300ng",
    });

    expect(result?.segments.map((segment) => segment.key)).toEqual(["nav.last"]);
  });

  it("treats underscores in the query as literals", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const result = await search({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      search: "rate_limit",
    });

    expect(result?.segments.map((segment) => segment.key)).toEqual(["settings.rate_limit"]);
  });

  it("finds whole words only when asked to", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const find = async (text: string, wholeWord: boolean) => {
      const result = await search({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        search: text,
        advancedFilter: wholeWord ? { wholeWord } : undefined,
      });
      return result?.segments.map((segment) => segment.key).sort();
    };

    expect(await find("start", false)).toEqual(["cta.start"]);
    expect(await find("start", true)).toEqual(["cta.start"]);
    expect(await find("final", false)).toEqual(["cta.start"]);
    expect(await find("final", true)).toEqual([]);
    expect(await find("cùn", false)).toEqual(["nav.last"]);
    expect(await find("cùn", true)).toEqual([]);
    expect(await find("CÙNG", true)).toEqual(["nav.last"]);
    expect(await find("la", true)).toEqual([]);
    expect(await find("rate_limit", true)).toEqual(["settings.rate_limit"]);
  });

  it("finds strings that repeat, and strings that are only numbers", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const [sourceFile] = await db
      .select({ id: schema.repositorySourceFiles.id })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile!.id,
      entries: [
        { key: "nav.last", text: "Last", context: null },
        { key: "list.last", text: "Last", context: null },
        { key: "hero.title", text: "Welcome home", context: null },
        { key: "price", text: "$1,200.50", context: null },
        { key: "price.bold", text: "<b>25%</b>", context: null },
        { key: "weight", text: "10 kg", context: null },
        { key: "placeholder", text: "{0}", context: null },
      ],
    });
    const find = async (advancedFilter: ContentEditorAdvancedQueueFilter) => {
      const result = await search({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        search: "",
        advancedFilter,
      });
      return result?.segments.map((segment) => segment.key).sort();
    };

    const repeated = ["list.last", "nav.last"];
    const others = [
      "cta.start",
      "hero.title",
      "placeholder",
      "price",
      "price.bold",
      "settings.rate_limit",
      "weight",
    ];
    expect(await find({ repetitions: "repeated" })).toEqual(repeated);
    expect(await find({ repetitions: "not_repeated" })).toEqual(others);
    expect(await find({ numbers: "only" })).toEqual(["price", "price.bold"]);
    expect(await find({ numbers: "not_only", repetitions: "not_repeated" })).toEqual(
      others.filter((key) => !key.startsWith("price")),
    );
  });

  it("finds strings by the tags inside them, and counts the tags as go-svc does", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const [sourceFile] = await db
      .select({ id: schema.repositorySourceFiles.id })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile!.id,
      entries: [
        { key: "tag.link", text: '<a href="/a">the <i>guide</i></a>', context: null },
        { key: "tag.break", text: "One<br/>two", context: null },
        { key: "tag.quoted", text: `<img alt="1 < 2"/>`, context: null },
        {
          key: "tag.formatting",
          text: "\u001eHLHTPH_AB12_0\u001fSave\u001eHLHTPH_AB12_1\u001f",
          context: null,
        },
        { key: "plain.joined", text: "One\u001eHLJNPH_0_1\u001ftwo", context: null },
        { key: "plain.other", text: "{name}, 1 < 2 <ada@example.com>", context: null },
      ],
    });
    const find = async (inlineTags: "with" | "without") => {
      const result = await search({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        search: "",
        advancedFilter: { inlineTags },
      });
      return result?.segments.map((segment) => segment.key).sort();
    };
    expect(await find("with")).toEqual(["tag.break", "tag.formatting", "tag.link", "tag.quoted"]);
    expect(await find("without")).toEqual(expect.arrayContaining(["plain.joined", "plain.other"]));

    const counts = await db
      .select({ key: schema.projectTranslationKeys.key, tags: nativeInlineTagCountSql() })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.id));
    expect(Object.fromEntries(counts.map(({ key, tags }) => [key, tags]))).toMatchObject({
      "tag.link": 4,
      "tag.break": 1,
      "tag.quoted": 1,
      "tag.formatting": 2,
      "plain.joined": 0,
      "plain.other": 0,
    });
  });

  it("finds strings by the score of the memory match a job filled them with", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId: organization.id,
      projectId: project.id,
      kind: "translation",
      inputPayload: {},
    });
    const keys = await db
      .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.id));
    const fill = async (name: string, score: number, laterOrigin?: "human" | "machine") => {
      const key = keys.find((it) => it.key === name)!;
      const row = {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: key.id,
        targetLocale: "vi-VN",
        text: "Bản dịch",
      };
      const values = { ...row, origin: laterOrigin ?? "memory", sourceJobId: jobId } as const;
      const [translation] = await db
        .insert(schema.projectTranslations)
        .values(values)
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: values,
        })
        .returning({ id: schema.projectTranslations.id });
      const revision = {
        ...row,
        translationId: translation!.id,
        status: "needs_review",
        provenance: "agent",
        actorKind: "job",
        sourceJobId: jobId,
      } as const;
      const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 0, minute));
      await db
        .insert(schema.projectTranslationRevisions)
        .values([
          { ...revision, origin: "memory", createdAt: at(0) },
          ...(laterOrigin ? [{ ...revision, origin: laterOrigin, createdAt: at(1) }] : []),
        ]);
      await db.insert(schema.translationJobKeyInputs).values({
        jobId,
        translationKeyId: key.id,
        targetLocale: "vi-VN",
        input: { memoryMatchScore: score },
      });
    };
    await fill("cta.start", 100);
    await fill("hero.title", 88, "human");
    await fill("nav.last", 90, "machine");
    const find = async (advancedFilter: ContentEditorAdvancedQueueFilter) => {
      const result = await search({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        search: "",
        advancedFilter,
      });
      return result?.segments.map((segment) => segment.key).sort();
    };

    // A score stays when somebody edits the match, and goes when AI replaces it.
    expect(await find({ memoryMatchFrom: 85, memoryMatchTo: 94 })).toEqual(["hero.title"]);
    expect(await find({ memoryMatchFrom: 88 })).toEqual(["cta.start", "hero.title"]);
    expect(await find({ memoryMatchTo: 87 })).toEqual([]);
  });

  it("matches any of the filters, within the search", async () => {
    const { organization, project, sourcePath } = await seedProjectWithSegments();
    const find = async (text: string, advancedFilter: ContentEditorAdvancedQueueFilter) => {
      const result = await search({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        search: text,
        queueFilter: "needs_review",
        advancedFilter,
      });
      return result?.segments.map((segment) => segment.key).sort();
    };
    const untranslated = { translationStatus: "untranslated" } as const;

    expect(await find("", untranslated)).toEqual([]);
    expect(await find("", { ...untranslated, match: "any" })).toHaveLength(4);
    expect(await find("last", { ...untranslated, match: "any" })).toEqual(["nav.last"]);
    expect(await find("", { statuses: ["untranslated", "needs_review"] })).toEqual(["nav.last"]);
  });
});
