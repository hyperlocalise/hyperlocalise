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

import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";

import { insertStoredSourceFile } from "../public-jobs/public-jobs.fixture";
import { createProjectTestFixture } from "./project.fixture";

const mocks = vi.hoisted(() => ({
  rate: undefined as number | undefined,
  thinkRate: undefined as number | undefined,
  /** Source texts with an exact memory match. */
  inMemory: [] as string[],
  reuse: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: (options: never) =>
    globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
    globalThis.__testApiAuthContext ??
    null,
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: new Proxy(actual.env, {
      get: (target, key) =>
        key === "LARA_CUSTOMER_USD_PER_MILLION_CHARACTERS"
          ? mocks.rate
          : key === "LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS"
            ? mocks.thinkRate
            : Reflect.get(target, key),
    }),
  };
});
vi.mock("@/lib/translation/file-memory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/file-memory")>()),
  reuseFileTranslationMemoryEntries: mocks.reuse,
}));

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

type StringSpec = { text: string; fr?: string; status?: "approved" | "needs_review" };

async function projectWithFile(strings: StringSpec[]) {
  const { identity, organization, project } = await fixture.createStoredProjectFixture();
  const headers = await fixture.authHeadersFor(identity);
  const scope = { organizationId: organization.id, projectId: project!.id };
  await db
    .update(schema.projects)
    .set({ targetLocales: ["fr-FR", "de-DE"] })
    .where(eq(schema.projects.id, project!.id));
  const stored = await insertStoredSourceFile({ ...scope, filename: "en.json" });
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath: "en.json" })
    .returning({ id: schema.repositorySourceFiles.id });
  await db.insert(schema.repositorySourceFileVersions).values({
    ...scope,
    repositorySourceFileId: file!.id,
    sourcePath: "en.json",
    storedFileId: stored.id,
    sourceHash: stored.sha256,
  });
  const keys = await db
    .insert(schema.projectTranslationKeys)
    .values(
      strings.map(({ text }, index) => ({
        ...scope,
        repositorySourceFileId: file!.id,
        key: `key_${index}`,
        sourceText: text,
        normalizedSourceText: text.toLowerCase(),
      })),
    )
    .returning({
      id: schema.projectTranslationKeys.id,
      text: schema.projectTranslationKeys.sourceText,
    });
  for (const { text, fr, status = "approved" } of strings) {
    if (fr === undefined) continue;
    await db.insert(schema.projectTranslations).values({
      ...scope,
      translationKeyId: keys.find((key) => key.text === text)!.id,
      targetLocale: "fr-FR",
      text: fr,
      status,
    });
  }
  const estimate = (jobs: unknown[], asHeaders = headers, engine?: string) =>
    client.api.orgs[":organizationSlug"].projects[":projectId"][
      "machine-translation-estimates"
    ].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project!.id,
        },
        json: { jobs, ...(engine ? { engine } : {}) } as never,
      },
      { headers: asHeaders },
    );
  const fileJob = (extra: Record<string, unknown> = {}) => ({
    type: "file",
    fileInput: {
      sourceFileId: stored.id,
      fileFormat: "json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      ...extra,
    },
  });
  const read = async (jobs: unknown[], engine?: string) => {
    const response = await estimate(jobs, headers, engine);
    expect(response.status).toBe(200);
    return ((await response.json()) as { estimate: Record<string, unknown> }).estimate;
  };
  return { ...scope, identity, keys, stored, estimate, fileJob, read };
}

describe("machine translation estimates", () => {
  beforeEach(() => {
    mocks.rate = undefined;
    mocks.thinkRate = undefined;
    mocks.inMemory = [];
    mocks.reuse.mockReset();
    mocks.reuse.mockImplementation(
      async ({ sourceEntries }: { sourceEntries: Record<string, string> }) => ({
        prefilled: Object.fromEntries(
          Object.entries(sourceEntries).filter(([, text]) => mocks.inMemory.includes(text)),
        ),
        matchesByKey: {},
        scoresByKey: {},
      }),
    );
  });
  afterEach(() => fixture.cleanup());

  it("counts each string once per language it still needs, as sent", async () => {
    mocks.rate = 1_000_000;
    // 14 and 9 characters; tags count, and the emoji is one character, not two.
    const project = await projectWithFile([
      { text: "Hello <b>x</b>", fr: "Bonjour" },
      { text: "Pay now 🎉" },
    ]);

    await expect(project.read([project.fileJob()])).resolves.toEqual({
      // The first in German only, the second in both languages.
      characters: 14 + 9 * 2,
      words: expect.any(Number),
      costUsd: 14 + 9 * 2,
      memory: "excluded",
      uncountedFiles: 0,
    });
  });

  it("prices Lara Think at its own rate, and not at all without one", async () => {
    mocks.rate = 1_000_000;
    const project = await projectWithFile([{ text: "Save" }]);
    const jobs = [project.fileJob()];

    await expect(project.read(jobs, "lara-think-low")).resolves.toMatchObject({ costUsd: null });
    mocks.thinkRate = 3_000_000;
    await expect(project.read(jobs, "lara-think-low")).resolves.toMatchObject({ costUsd: 24 });
    await expect(project.read(jobs, "lara")).resolves.toMatchObject({ costUsd: 8 });
    expect((await project.estimate(jobs, undefined, "lara-think-max")).status).toBe(400);
  });

  it("leaves out exact memory matches unless the job ignores the memory", async () => {
    mocks.inMemory = ["Save"];
    const project = await projectWithFile([{ text: "Save" }, { text: "Cancel" }]);

    await expect(project.read([project.fileJob()])).resolves.toMatchObject({
      characters: 12,
      words: 2,
      costUsd: null,
      memory: "excluded",
    });
    await expect(
      project.read([project.fileJob({ ignoreTranslationMemory: true })]),
    ).resolves.toMatchObject({ characters: 20, memory: "ignored" });
  });

  it("follows a string job's selection and its choice to replace unapproved text", async () => {
    const project = await projectWithFile([
      { text: "Save", fr: "Garder", status: "needs_review" },
      { text: "Cancel" },
    ]);
    const job = (overwriteUnapproved: boolean) => ({
      type: "keys",
      keysInput: {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        stringIds: [project.keys.find((key) => key.text === "Save")!.id],
        overwriteUnapproved,
      },
    });

    await expect(project.read([job(false)])).resolves.toMatchObject({ characters: 0, words: 0 });
    await expect(project.read([job(true)])).resolves.toMatchObject({ characters: 4, words: 1 });
  });

  it("says which files have no strings to count yet", async () => {
    const project = await projectWithFile([{ text: "Save" }]);
    const unread = await insertStoredSourceFile({
      organizationId: project.organizationId,
      projectId: project.projectId,
      filename: "new.json",
    });

    await expect(
      project.read([project.fileJob(), project.fileJob({ sourceFileId: unread.id })]),
    ).resolves.toMatchObject({ characters: 8, uncountedFiles: 1 });
  });

  it("refuses a language the project doesn't have", async () => {
    const project = await projectWithFile([{ text: "Save" }]);

    expect((await project.estimate([project.fileJob({ targetLocales: ["ja-JP"] })])).status).toBe(
      400,
    );
  });

  it("hides the project from another workspace", async () => {
    const project = await projectWithFile([{ text: "Save" }]);
    const stranger = await fixture.authHeadersFor(fixture.createWorkosIdentityWithRole("admin"));

    expect((await project.estimate([project.fileJob()], stranger)).status).toBeGreaterThanOrEqual(
      403,
    );
  });
});
