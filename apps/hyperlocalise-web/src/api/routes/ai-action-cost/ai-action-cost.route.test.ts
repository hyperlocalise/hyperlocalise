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
import { randomUUID } from "node:crypto";

import { testClient } from "hono/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import {
  defaultChoice,
  initialPreferences,
  type LlmModelChoice,
  type ModelPreferences,
} from "@/lib/providers/shared/model-preferences";
import { defaultModelByProvider } from "@/lib/providers/shared/catalog";

import { createProjectTestFixture } from "../project/project.fixture";

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: (options: never) =>
    globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
    globalThis.__testApiAuthContext ??
    null,
}));
vi.mock("@/lib/billing/ai-credit-left", () => ({
  readAiCreditLeft: async () => ({ level: "left", leftUsd: 0.25, grantedUsd: 50, resetAt: null }),
}));

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

type Charge = { source: string; amountUsd: string | null; credentialSource?: string };

async function workspaceWith(charges: Charge[], models?: Partial<ModelPreferences>) {
  const { identity, organization } = await fixture.createStoredProjectFixture();
  if (models) {
    await db.insert(schema.organizationModelPreferences).values({
      organizationId: organization.id,
      preferences: { ...initialPreferences(), ...models },
    });
  }
  if (charges.length > 0) {
    await db.insert(schema.usageEvents).values(
      charges.map(({ source, amountUsd, credentialSource = "gateway" }) => ({
        organizationId: organization.id,
        featureId: "ai_tokens" as const,
        status: amountUsd ? ("tracking_succeeded" as const) : ("reserved" as const),
        operationKey: randomUUID(),
        amountUsd,
        credentialSource,
        source,
      })),
    );
  }
  return async (action: string, locale?: string) => {
    const response = await client.api.orgs[":organizationSlug"]["ai-action-costs"][":action"].$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          action: action as "image",
        },
        query: { locale },
      },
      { headers: await fixture.authHeadersFor(identity) },
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
}

describe("AI action costs", () => {
  afterEach(() => fixture.cleanup());

  it("averages what the workspace's last images were charged, and nothing else", async () => {
    const ask = await workspaceWith([
      { source: "project_image_variant", amountUsd: "0.20" },
      { source: "project_image_url_translation", amountUsd: "0.30" },
      { source: "project_image_variant", amountUsd: null },
      { source: "project_image_variant", amountUsd: "9", credentialSource: "byok" },
      { source: "project_video_variant", amountUsd: "4" },
    ]);

    const { status, body } = await ask("image");
    expect(status).toBe(200);
    expect(body.estimate).toMatchObject({
      amounts: { costUsd: 0.25, leftUsd: 0.25 },
      credit: { level: "left", enough: true },
    });
    expect((await ask("video")).body.estimate).toMatchObject({
      amounts: { costUsd: 4 },
      credit: { enough: false },
    });
  });

  it("has no cost before the first one", async () => {
    const ask = await workspaceWith([]);

    expect((await ask("document")).body.estimate).toMatchObject({
      amounts: { costUsd: null },
      credit: { enough: null },
    });
  });

  describe("small actions", () => {
    const suggestion = { source: "content_editor_ai_suggestion", amountUsd: "0.004" };
    const lookup = { source: "project_file_string_context_lookup", amountUsd: "0.03" };
    const ownKey: LlmModelChoice = {
      source: "byok",
      provider: "openai",
      id: defaultModelByProvider.openai,
    };

    it("prices them from their own past charges", async () => {
      const ask = await workspaceWith([suggestion, lookup]);

      expect((await ask("suggestion", "de")).body.estimate).toMatchObject({
        amounts: { costUsd: 0.004 },
      });
      expect((await ask("context")).body.estimate).toMatchObject({ amounts: { costUsd: 0.03 } });
    });

    it("takes no credit for a language on the workspace's own key", async () => {
      const ask = await workspaceWith([suggestion], { translationByLocale: { de: ownKey } });

      expect((await ask("suggestion", "de-DE")).body).toEqual({
        ownKey: { provider: "OpenAI" },
        estimate: null,
      });
      expect((await ask("suggestion", "fr")).body.ownKey).toBeNull();
    });

    it("takes credit for a passage where the language is on a translation engine", async () => {
      const ask = await workspaceWith([suggestion], {
        translation: { source: "byok", provider: "deepl", id: "deepl" } as never,
      });

      expect((await ask("suggestion", "de")).body.ownKey).toEqual({ provider: "DeepL" });
      expect((await ask("passage", "de")).body).toMatchObject({
        ownKey: null,
        estimate: { amounts: { costUsd: 0.004 } },
      });
    });

    it("never says that a lookup is refused when its check is skipped", async () => {
      const ask = await workspaceWith([lookup], { ask: ownKey, coding: defaultChoice });

      expect((await ask("context")).body.estimate).toMatchObject({
        amounts: { costUsd: 0.03 },
        credit: null,
      });
    });
  });

  it("refuses an action it doesn't know", async () => {
    expect((await (await workspaceWith([]))("song")).status).toBe(400);
  });
});
