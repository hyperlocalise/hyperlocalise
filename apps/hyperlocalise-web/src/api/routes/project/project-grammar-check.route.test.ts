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
import { testClient } from "hono/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import * as agentRuntimeUsage from "@/lib/billing/agent-runtime-usage";
import * as aiFeatures from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { err } from "@/lib/primitives/result/results";
import { hyperlocaliseProofreadingModelId } from "@/lib/providers/managed-model-ids";
import * as grammarCheck from "@/lib/qa/grammar-check";
import type { GrammarMistake } from "@/lib/qa/grammar-mistake";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { createProjectTestFixture } from "./project.fixture";

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: (options: never) =>
    globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
    globalThis.__testApiAuthContext ??
    null,
}));
vi.mock("@/lib/qa/grammar-check", { spy: true });
vi.mock("@/lib/billing/agent-runtime-usage", { spy: true });
vi.mock("@/lib/billing/ai-features", { spy: true });

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

afterEach(async () => {
  vi.resetAllMocks();
  await fixture.cleanup();
});

const SOURCE = "Save the file";
const SAVED = "Speichern Sie der Datei";
const MISTAKE: GrammarMistake = {
  text: "der",
  spanStart: 14,
  spanEnd: 17,
  suggestion: "die",
  explanation: "Wrong case.",
};
const TOKENS = { inputTokens: 40, outputTokens: 12, totalTokens: 52 };

async function setUp(
  options: { grammar?: boolean; answered?: boolean; aiSpelling?: boolean } = {},
) {
  const { identity, organization, project } = await fixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };
  await db
    .update(schema.projects)
    .set({
      sourceLocale: "en-US",
      targetLocales: ["de-DE", "ja-JP"],
      qaCheckPolicy: {
        ...DEFAULT_QA_POLICY,
        grammar: { enabled: options.grammar ?? true, severity: "warning" },
        spelling: { enabled: true, severity: "warning", ai: options.aiSpelling ?? false },
      },
    })
    .where(eq(schema.projects.id, project.id));
  const [key] = await db
    .insert(schema.projectTranslationKeys)
    .values({ ...scope, key: "save", sourceText: SOURCE, normalizedSourceText: SOURCE })
    .returning({ id: schema.projectTranslationKeys.id });
  await db
    .insert(schema.projectTranslations)
    .values({ ...scope, translationKeyId: key!.id, targetLocale: "de-DE", text: SAVED });
  vi.mocked(aiFeatures.ensureAiFeaturesAllowed).mockResolvedValue({
    ok: true,
    value: undefined,
  } as never);
  vi.mocked(agentRuntimeUsage.trackAiCallTokenUsage).mockResolvedValue(undefined);
  vi.mocked(grammarCheck.findGrammarMistakes).mockImplementation(async ({ segments }) => ({
    mistakes: options.answered === false ? new Map() : new Map([[segments[0]!.id, [MISTAKE]]]),
    tokenUsage: TOKENS,
  }));
  const headers = await fixture.authHeadersFor(identity);
  const check = (json: Record<string, string> = {}, projectId = project.id) =>
    client.api.orgs[":organizationSlug"].projects[":projectId"].files.detail.cat.grammar.$post(
      {
        param: { organizationSlug: identity.organization.slug ?? "", projectId },
        json: {
          translationKeyId: key!.id,
          targetLocale: "de-DE",
          sourceText: SOURCE,
          targetText: SAVED,
          ...json,
        },
      },
      { headers },
    );
  return { scope, check };
}

describe("grammar check of an open text", () => {
  it("answers for the saved translation once, and bills it", async () => {
    const { scope, check } = await setUp();
    const first = await check();
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ mistakes: [MISTAKE] });
    expect(await (await check()).json()).toEqual({ mistakes: [MISTAKE] });

    expect(grammarCheck.findGrammarMistakes).toHaveBeenCalledTimes(1);
    expect(agentRuntimeUsage.trackAiCallTokenUsage).toHaveBeenCalledTimes(1);
    expect(agentRuntimeUsage.trackAiCallTokenUsage).toHaveBeenCalledWith(
      {
        ...scope,
        source: "content_editor_grammar",
        lineItemId: "ai.check.tokens",
        tokenUsage: TOKENS,
        modelId: hyperlocaliseProofreadingModelId,
        credentialSource: "gateway",
      },
      expect.anything(),
    );
  });

  it("does not store the answer for a text that is not saved", async () => {
    const { scope, check } = await setUp();
    expect((await check({ targetText: "Speichern Sie der Datei jetzt" })).status).toBe(200);
    const stored = await db
      .select()
      .from(schema.translationGrammarChecks)
      .where(eq(schema.translationGrammarChecks.projectId, scope.projectId));
    expect(stored).toEqual([]);
  });

  it("checks a row that has no stored string", async () => {
    const { check } = await setUp();
    expect((await check({ translationKeyId: "row-1" })).status).toBe(200);
  });

  it("does not ask about a single word", async () => {
    const { check } = await setUp();
    const response = await check({ targetText: "Speichern" });
    expect(await response.json()).toEqual({ mistakes: [] });
    expect(grammarCheck.findGrammarMistakes).not.toHaveBeenCalled();
  });

  it("refuses when the project has the check off", async () => {
    const { check } = await setUp({ grammar: false });
    const response = await check();
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "grammar_check_off" });
    expect(grammarCheck.findGrammarMistakes).not.toHaveBeenCalled();
  });

  it("checks Japanese with the grammar check off once AI may read its spelling", async () => {
    const { check } = await setUp({ grammar: false, aiSpelling: true });
    expect((await check({ targetLocale: "ja-JP" })).status).toBe(200);
    expect((await check()).status).toBe(400);
  });

  it("does not ask without AI credit", async () => {
    const { check } = await setUp();
    vi.mocked(aiFeatures.ensureAiFeaturesAllowed).mockResolvedValue(
      err({ code: "ai_credit_exhausted", message: "No AI credit left" }),
    );
    expect((await check()).status).toBe(402);
    expect(grammarCheck.findGrammarMistakes).not.toHaveBeenCalled();
  });

  it("bills a failed check, and says that it failed", async () => {
    const { check } = await setUp({ answered: false });
    expect((await check()).status).toBe(503);
    expect(agentRuntimeUsage.trackAiCallTokenUsage).toHaveBeenCalledTimes(1);
  });

  it("does not open another workspace's project", async () => {
    const other = await setUp();
    const { check } = await setUp();
    expect((await check({}, other.scope.projectId)).status).toBe(404);
    expect(grammarCheck.findGrammarMistakes).not.toHaveBeenCalled();
  });
});
