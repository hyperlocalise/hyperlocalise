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
import { testClient } from "hono/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import type { AiCreditLeft } from "@/lib/billing/ai-credit-left";
import { db, schema } from "@/lib/database/client";

import { insertStoredSourceFile } from "../public-jobs/public-jobs.fixture";
import { createProjectTestFixture } from "./project.fixture";

const mocks = vi.hoisted(() => ({
  rate: undefined as number | undefined,
  thinkRate: undefined as number | undefined,
  credit: null as AiCreditLeft | null,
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
vi.mock("@/lib/billing/ai-credit-left", () => ({ readAiCreditLeft: async () => mocks.credit }));
vi.mock("@/lib/translation/file-memory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/file-memory")>()),
  reuseFileTranslationMemoryEntries: mocks.reuse,
}));

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

type StringSpec = { text: string; fr?: string; status?: "approved" | "needs_review" };

type Answer = {
  languages: { locale: string; characters: number; words: number; costUsd: number | null }[];
  amounts: { costUsd: number | null; leftUsd: number | null; grantedUsd: number | null } | null;
  credit: { level: string; enough: boolean | null } | null;
  basis: string[];
  canChangePlan: boolean;
  memory: string;
  uncountedFiles: number;
};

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
  const estimateParts = (parts: unknown[], asHeaders = headers) =>
    client.api.orgs[":organizationSlug"].projects[":projectId"]["job-cost-estimates"].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project!.id,
        },
        json: { parts } as never,
      },
      { headers: asHeaders },
    );
  const estimate = (jobs: unknown[], asHeaders = headers, engine = "lara") =>
    estimateParts(
      [{ model: { source: "managed", provider: "lara", id: engine }, jobs }],
      asHeaders,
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
    const { estimate: answer } = (await response.json()) as { estimate: Answer };
    const sum = (size: "characters" | "words") =>
      answer.languages.reduce((total, language) => total + language[size], 0);
    return {
      ...answer,
      characters: sum("characters"),
      words: sum("words"),
      costUsd: answer.amounts?.costUsd,
    };
  };
  return { ...scope, identity, keys, stored, estimate, estimateParts, fileJob, read };
}

describe("job cost estimates", () => {
  beforeEach(() => {
    mocks.rate = undefined;
    mocks.thinkRate = undefined;
    mocks.credit = null;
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

    await expect(project.read([project.fileJob()])).resolves.toMatchObject({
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
    // Nothing counted yet is not the same as free.
    await expect(
      project.read([project.fileJob({ sourceFileId: unread.id })]),
    ).resolves.toMatchObject({ costUsd: null, uncountedFiles: 1 });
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

  describe("with an LLM", () => {
    const MODEL = { source: "managed", provider: "openai", id: "gpt-6-luna" };

    /** A finished job that translated "Cancel" to French, charged what `charges` say. */
    async function pastJob(
      project: Awaited<ReturnType<typeof projectWithFile>>,
      charges: { modelId?: string; amountUsd: string | null }[],
    ) {
      const scope = { organizationId: project.organizationId, projectId: project.projectId };
      const jobId = `job_${randomUUID()}`;
      await db
        .insert(schema.jobs)
        .values({ id: jobId, ...scope, kind: "translation", inputPayload: {} });
      const key = project.keys.find(({ text }) => text === "Cancel")!;
      const [translation] = await db
        .insert(schema.projectTranslations)
        .values({ ...scope, translationKeyId: key.id, targetLocale: "fr-FR", text: "Annuler" })
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: { text: "Annuler" },
        })
        .returning({ id: schema.projectTranslations.id });
      await db.insert(schema.projectTranslationRevisions).values({
        ...scope,
        translationId: translation!.id,
        translationKeyId: key.id,
        targetLocale: "fr-FR",
        text: "Annuler",
        status: "needs_review",
        provenance: "agent",
        origin: "machine",
        sourceJobId: jobId,
        actorKind: "agent",
      });
      await db.insert(schema.usageEvents).values(
        charges.map(({ modelId = "openai/gpt-6-luna", amountUsd }, index) => ({
          organizationId: project.organizationId,
          featureId: "ai_tokens" as const,
          status: amountUsd ? ("tracking_succeeded" as const) : ("reserved" as const),
          operationKey: `${jobId}:${index}`,
          amountUsd,
          modelId,
          credentialSource: "gateway",
          source: "translation_job_complete",
          jobId,
        })),
      );
    }

    async function ask(project: Awaited<ReturnType<typeof projectWithFile>>) {
      const response = await project.estimateParts([
        { model: MODEL, jobs: [project.fileJob({ targetLocales: ["de-DE"] })] },
      ]);
      expect(response.status).toBe(200);
      return ((await response.json()) as { estimate: Answer }).estimate;
    }

    it("has no cost before the workspace used the model", async () => {
      const project = await projectWithFile([{ text: "Cancel" }]);

      await expect(ask(project)).resolves.toMatchObject({
        amounts: { costUsd: null },
        basis: [],
      });
    });

    it("costs what the workspace's last jobs did for each character", async () => {
      const project = await projectWithFile([{ text: "Cancel" }]);
      await pastJob(project, [{ amountUsd: "0.02" }, { amountUsd: "0.01" }]);

      const answer = await ask(project);
      expect(answer.basis).toEqual(["past_jobs"]);
      // The same 6 characters again, in another language.
      expect(answer.amounts!.costUsd).toBeCloseTo(0.03);
    });

    it("leaves out jobs that used several models or have a charge without a price", async () => {
      const project = await projectWithFile([{ text: "Cancel" }]);
      await pastJob(project, [
        { amountUsd: "0.02" },
        { amountUsd: "5", modelId: "anthropic/claude-sonnet-4-6" },
      ]);
      await pastJob(project, [{ amountUsd: "0.02" }, { amountUsd: null }]);

      expect((await ask(project)).amounts!.costUsd).toBeNull();
    });
  });

  it("adds up languages on several models, and has no total when one has no price", async () => {
    mocks.rate = 1_000_000;
    const project = await projectWithFile([{ text: "Save" }]);
    const lara = { source: "managed", provider: "lara", id: "lara" };
    const think = { ...lara, id: "lara-think-low" };
    const parts = [
      { model: lara, jobs: [project.fileJob({ targetLocales: ["fr-FR"] })] },
      { model: think, jobs: [project.fileJob({ targetLocales: ["de-DE"] })] },
    ];
    const total = async () => {
      const response = await project.estimateParts(parts);
      return ((await response.json()) as { estimate: Answer }).estimate.amounts!.costUsd;
    };

    await expect(total()).resolves.toBeNull();
    mocks.thinkRate = 3_000_000;
    await expect(total()).resolves.toBe(4 + 12);
  });

  it("shows no amounts to people who can't see billing", async () => {
    mocks.rate = 1_000_000;
    mocks.credit = { level: "left", leftUsd: 5, grantedUsd: 50, resetAt: null };
    const project = await projectWithFile([{ text: "Save" }]);
    const jobs = [project.fileJob()];

    await expect(project.read(jobs)).resolves.toMatchObject({
      amounts: { costUsd: 8, leftUsd: 5, grantedUsd: 50 },
      credit: { level: "left", enough: false },
      canChangePlan: true,
    });

    const developer = {
      ...fixture.createWorkosIdentityWithRole("developer"),
      organization: project.identity.organization,
    };
    const headers = await fixture.authHeadersFor(developer);
    const [{ teamId }] = await db
      .select({ teamId: schema.projects.teamId })
      .from(schema.projects)
      .where(eq(schema.projects.id, project.projectId));
    await db.insert(schema.teamMemberships).values({
      teamId: teamId!,
      userId: await fixture.getLocalUserId(developer.user.workosUserId),
      role: "member",
    });
    const response = await project.estimate(jobs, headers);
    expect(response.status).toBe(200);
    const { estimate } = (await response.json()) as { estimate: Answer };
    expect(estimate).toMatchObject({
      amounts: null,
      credit: { level: "left", enough: false },
      canChangePlan: false,
    });
    expect(estimate.languages.map(({ costUsd }) => costUsd)).toEqual([null, null]);
  });
});
