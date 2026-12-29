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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  getManagedLaraClient: vi.fn(),
  validateSegment: vi.fn(),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: mocks.generateText,
}));
vi.mock("@/lib/providers/lara/managed-lara-client", () => ({
  getManagedLaraClient: mocks.getManagedLaraClient,
}));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ qaReport: { validateSegment: mocks.validateSegment } }),
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { LaraClient } from "@/lib/providers/lara/lara-client";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import {
  startLaraServer,
  writeLaraError,
  writeTranslations,
} from "@/lib/providers/lara/lara-server.fixture";
import { setModelPreference } from "@/lib/providers/model-preferences";

import { generateContentEditorAiRecommendation } from "./content-editor-core";
import type { ContentEditorAiRecommendationInput } from "./domain";

const projectFixture = createProjectTestFixture();
let server: Awaited<ReturnType<typeof startLaraServer>>;

beforeEach(async () => {
  vi.clearAllMocks();
  server = await startLaraServer();
  mocks.getManagedLaraClient.mockReturnValue(
    new LaraClient({ ...server.options, sleep: async () => undefined }),
  );
  mocks.validateSegment.mockResolvedValue({ checks: [] });
});
afterEach(async () => {
  await server.close();
  await projectFixture.cleanup();
});

async function workspaceOn(engineId: LaraEngineId) {
  const { organization, project, user } = await projectFixture.createStoredProjectFixture();
  await setModelPreference(organization.id, {
    capability: "translation",
    choice: { source: "managed", provider: "lara", id: engineId },
  });
  const suggest = (input: Partial<ContentEditorAiRecommendationInput> = {}) =>
    generateContentEditorAiRecommendation({
      projectId: project.id,
      organizationId: organization.id,
      actorUserId: user.id,
      sourcePath: "locales/en.json",
      filename: "en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      key: "greeting",
      sourceText: "Hello {name}",
      acceptsMachineTranslation: true,
      ...input,
    });
  const usage = async () =>
    (
      await db
        .select()
        .from(schema.usageOutbox)
        .where(eq(schema.usageOutbox.organizationId, organization.id))
    ).map(({ operationKey, payload }) => ({ operationKey, payload }));
  return { organization, project, user, suggest, usage };
}

describe("editor suggestions in a workspace on Lara", () => {
  it.each([
    ["lara", undefined, "mt.lara.characters"],
    ["lara-think-low", "low", "mt.lara_think.low.characters"],
  ] as const)("come from %s, without a reason, and are billed", async (engineId, effort, item) => {
    const { project, user, suggest, usage } = await workspaceOn(engineId);

    expect(await suggest()).toEqual({
      ok: true,
      value: { aiSuggestion: "Hello {name} [fr-FR]" },
    });
    expect(server.requests.map(({ body }) => body.effort)).toEqual([effort]);
    expect(mocks.generateText).not.toHaveBeenCalled();
    expect(await usage()).toEqual([
      {
        operationKey: expect.stringMatching(
          new RegExp(`^editor-suggestion:[0-9a-f-]{36}:${engineId}:fr-FR$`),
        ),
        payload: expect.objectContaining({
          lineItemId: item,
          quantity: "12",
          projectId: project.id,
          actorUserId: user.id,
        }),
      },
    ]);
  });

  it("are checked with the file's own message format and placeholders", async () => {
    const { organization, project, suggest, usage } = await workspaceOn("lara");
    await db.insert(schema.repositorySourceFiles).values({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      messageFormat: "icu",
      placeholderPatterns: ["\\[\\[[A-Z]+\\]\\]"],
    });
    mocks.validateSegment.mockResolvedValue({
      checks: [{ id: "placeholders", status: "fail", message: "missing" }],
    });

    expect(await suggest()).toMatchObject({
      ok: false,
      error: {
        code: "ai_recommendation_failed",
        message: expect.stringContaining("broke a placeholder"),
      },
    });
    expect(mocks.validateSegment).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePath: "locales/en.json",
        messageFormat: "icu",
        placeholderPatterns: ["\\[\\[[A-Z]+\\]\\]"],
      }),
      expect.anything(),
    );
    expect(await usage()).toEqual([]);
  });

  it.each([
    ["is over the string's limit", { maxLength: 5 }, "too long"],
    ["is in a language Lara lacks", { targetLocale: "tlh" }, "doesn't support this language"],
    ["fails", {}, "Lara couldn't translate this string"],
  ])("say why when the translation %s, and cost nothing", async (name, input, message) => {
    server.translate = (body, response) => {
      if (name === "fails") return writeLaraError(response, 400);
      writeTranslations(response, body.q);
      return true;
    };
    const { suggest, usage } = await workspaceOn("lara");

    expect(await suggest(input)).toMatchObject({
      ok: false,
      error: { code: "ai_recommendation_failed", message: expect.stringContaining(message) },
    });
    expect(mocks.generateText).not.toHaveBeenCalled();
    expect(await usage()).toEqual([]);
  });

  it("use the managed LLM when the request needs more than a translation", async () => {
    mocks.generateText.mockResolvedValue({
      response: { modelId: "openai/m" },
      output: { suggestion: "Salut {name}", reasoning: "Shorter." },
    });
    const { suggest, usage } = await workspaceOn("lara");

    expect(await suggest({ acceptsMachineTranslation: undefined })).toEqual({
      ok: true,
      value: { aiSuggestion: "Salut {name}", aiReasoning: "Shorter." },
    });
    expect(server.requests).toEqual([]);
    expect(await usage()).toEqual([]);
  });

  it("fail without our Lara key, and never switch to an LLM", async () => {
    mocks.getManagedLaraClient.mockReturnValue(null);
    const { suggest } = await workspaceOn("lara");

    expect(await suggest()).toMatchObject({
      ok: false,
      error: { code: "machine_translation_not_supported" },
    });
    expect(mocks.generateText).not.toHaveBeenCalled();
  });
});
