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

import { eq, like } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";

import {
  completeAndTrackBillableUsage,
  recordMeterOnlyAiUsage,
  reserveUsageEvent,
  trackAiCreditUsageInAutumn,
} from "./usage-control";

const flag = vi.hoisted(() => ({ on: false }));
vi.mock("./usage-billing-flag", () => ({ isUsageBillingEnabled: async () => flag.on }));

class Rollback extends Error {}

const authFixture = createAuthTestFixture();

afterEach(async () => {
  flag.on = false;
  vi.restoreAllMocks();
  await authFixture.cleanup();
});

const tokenUsage = {
  inputTokens: 40,
  outputTokens: 50,
  cacheReadTokens: 7,
  reasoningTokens: 3,
  totalTokens: 100,
};

type Charge = Parameters<typeof trackAiCreditUsageInAutumn>[0];

/** Runs with a workspace and an operation key of its own; nothing it writes is kept. */
async function inWorkspace(
  run: (context: {
    tx: DatabaseTransaction;
    organizationId: string;
    /** Charges the same operation every time, as a retry does. */
    charge: (extra?: Partial<Charge>) => ReturnType<typeof trackAiCreditUsageInAutumn>;
    recordMeterOnly: (extra?: Partial<Charge>) => ReturnType<typeof recordMeterOnlyAiUsage>;
    trackTokens: ReturnType<typeof vi.fn<NonNullable<Charge["trackTokens"]>>>;
    outbox: () => Promise<(typeof schema.usageOutbox.$inferSelect)[]>;
    usageEvent: () => Promise<typeof schema.usageEvents.$inferSelect | undefined>;
    parentOperationKey: string;
  }) => Promise<void>,
) {
  const { organization } = await authFixture.createLocalWorkosIdentity();
  const parentOperationKey = `usage_${randomUUID()}`;
  const work = db.transaction(async (tx) => {
    const trackTokens = vi.fn<NonNullable<Charge["trackTokens"]>>(async () => ({ value: 0.012 }));
    const usage = {
      db: tx,
      organizationId: organization.id,
      parentOperationKey,
      tokenUsage,
      meter: { lineItemId: "ai.translate.tokens" as const },
      source: "translation_job_complete",
      modelId: "openai/gpt-6-luna",
      credentialSource: "gateway" as const,
    };
    await run({
      tx,
      organizationId: organization.id,
      parentOperationKey,
      trackTokens,
      charge: (extra) =>
        trackAiCreditUsageInAutumn({
          ...usage,
          autumnApiKey: "am_sk_test",
          trackTokens,
          ...extra,
        }),
      recordMeterOnly: (extra) =>
        recordMeterOnlyAiUsage({ ...usage, ...extra } as Parameters<
          typeof recordMeterOnlyAiUsage
        >[0]),
      outbox: () =>
        tx
          .select()
          .from(schema.usageOutbox)
          .where(like(schema.usageOutbox.operationKey, `${parentOperationKey}:%`))
          .orderBy(schema.usageOutbox.operationKey),
      usageEvent: async () => {
        const [event] = await tx
          .select()
          .from(schema.usageEvents)
          .where(eq(schema.usageEvents.operationKey, `${parentOperationKey}:ai_tokens`));
        return event;
      },
    });
    throw new Rollback();
  });
  await work.catch((error: unknown) => {
    if (!(error instanceof Rollback)) throw error;
  });
}

describe("AI charges behind the billing feature flag", () => {
  it("charges the old way and records nothing while the flag is off", async () => {
    await inWorkspace(async ({ charge, trackTokens, outbox, usageEvent }) => {
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });

      expect(trackTokens).toHaveBeenCalledOnce();
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toMatchObject({
        status: "tracking_succeeded",
        amountUsd: "0.012000000",
      });
    });
  });

  it("leaves the charge to the billing service with the flag on, and never repeats it", async () => {
    await inWorkspace(async (workspace) => {
      const { charge, trackTokens, outbox, usageEvent, organizationId } = workspace;
      flag.on = true;
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });
      expect(await usageEvent()).toMatchObject({
        status: "tracking_succeeded",
        amountUsd: null,
        autumnTrackedAt: null,
      });

      expect(await charge()).toEqual({ ok: true, value: { status: "already_tracked" } });
      // The flag may be turned off between two attempts.
      flag.on = false;
      expect(await charge()).toEqual({ ok: true, value: { status: "already_tracked" } });

      expect(trackTokens).not.toHaveBeenCalled();
      expect(await outbox()).toMatchObject([
        {
          operationKey: `${workspace.parentOperationKey}:ai_tokens`,
          organizationId,
          status: "pending",
          payload: {
            lineItemId: "ai.translate.tokens",
            quantity: "100",
            unit: "token",
            modelId: "openai/gpt-6-luna",
            credentialSource: "CREDENTIAL_SOURCE_GATEWAY",
            tokens: {
              inputTokens: "40",
              outputTokens: "50",
              cacheReadTokens: "7",
              reasoningTokens: "3",
            },
          },
        },
      ]);
      expect(await usageEvent()).toMatchObject({ status: "tracking_succeeded" });
    });
  });

  it("finishes a charge the old way when it began before the flag was turned on", async () => {
    await inWorkspace(async ({ charge, trackTokens, outbox, usageEvent }) => {
      trackTokens.mockRejectedValueOnce(new Error("Autumn is down"));
      expect(await charge()).toMatchObject({ ok: false });

      flag.on = true;
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });

      expect(trackTokens).toHaveBeenCalledTimes(2);
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toMatchObject({ amountUsd: "0.012000000" });
    });
  });

  it("charges the old way when the meter refuses the record", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await inWorkspace(async ({ charge, trackTokens, outbox, usageEvent }) => {
      flag.on = true;
      const result = await charge({
        meter: {
          lineItemId: "media.video",
          unit: "second",
          quantity: -1,
          modelId: "google/veo-3.1-generate-001",
        },
      });

      expect(result).toEqual({ ok: true, value: { status: "tracking_succeeded" } });
      expect(trackTokens).toHaveBeenCalledOnce();
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toMatchObject({ amountUsd: "0.012000000" });
      expect(logged).toHaveBeenCalledOnce();
    });
  });

  it("records work on the workspace's own key, at no charge", async () => {
    await inWorkspace(async ({ charge, trackTokens, outbox, usageEvent }) => {
      flag.on = true;
      await charge({ credentialSource: "byok" });

      expect(trackTokens).not.toHaveBeenCalled();
      expect(await outbox()).toMatchObject([
        { payload: { quantity: "100", credentialSource: "CREDENTIAL_SOURCE_BYOK" } },
      ]);
      expect(await usageEvent()).toMatchObject({ amountUsd: "0.000000000" });
    });
  });

  it("records an image or a video by what was made", async () => {
    await inWorkspace(async ({ charge, outbox }) => {
      flag.on = true;
      await charge({
        meter: {
          lineItemId: "media.video",
          unit: "second",
          quantity: 8,
          modelId: "google/veo-3.1-generate-001",
          providerGenerationId: "gen_01",
          hasAudio: true,
        },
      });

      const [row] = await outbox();
      expect(row?.payload).toMatchObject({
        lineItemId: "media.video",
        quantity: "8",
        unit: "second",
        modelId: "google/veo-3.1-generate-001",
        providerGenerationId: "gen_01",
        media: { hasAudio: true },
      });
      expect(row?.payload).not.toHaveProperty("tokens");
    });
  });

  it("adds the project and the chat that started the job", async () => {
    await inWorkspace(async ({ tx, organizationId, charge, outbox }) => {
      flag.on = true;
      const [interaction] = await tx
        .insert(schema.interactions)
        .values({ organizationId, source: "chat_ui", title: "Translate this" })
        .returning();
      const jobId = `job_${randomUUID()}`;
      await tx.insert(schema.jobs).values({
        id: jobId,
        organizationId,
        interactionId: interaction!.id,
        kind: "translation",
        inputPayload: {},
      });
      await charge({ jobId, dimensions: { project_id: "project_1" } });

      expect(await outbox()).toMatchObject([
        { payload: { jobId, interactionId: interaction!.id, projectId: "project_1" } },
      ]);
    });
  });

  it("writes one record per part when several calls add up to a long prompt", async () => {
    await inWorkspace(async ({ charge, outbox, parentOperationKey }) => {
      flag.on = true;
      await charge({
        tokenUsage: { inputTokens: 170_001, outputTokens: 10, totalTokens: 170_011 },
      });

      const rows = await outbox();
      flag.on = false;
      expect(await charge()).toEqual({ ok: true, value: { status: "already_tracked" } });
      expect(rows.map((row) => row.operationKey)).toEqual([
        `${parentOperationKey}:ai_tokens:call:0`,
        `${parentOperationKey}:ai_tokens:call:1`,
      ]);
      expect(rows.reduce((sum, row) => sum + Number(row.payload.quantity), 0)).toBe(170_011);
    });
  });
});

describe("a job on several models", () => {
  it("records each model's tokens once with the flag on", async () => {
    await inWorkspace(async ({ tx, organizationId, parentOperationKey, trackTokens, outbox }) => {
      await reserveUsageEvent({
        db: tx,
        organizationId,
        featureId: "translation_jobs",
        operationKey: parentOperationKey,
        source: "translation_job_create",
        quantity: 1,
      });
      const complete = () =>
        completeAndTrackBillableUsage({
          db: tx,
          organizationId,
          operationKey: parentOperationKey,
          autumnEventName: "translation_job.completed",
          tokenUsage,
          meter: { lineItemId: "ai.translate.tokens" },
          aiCreditModelId: "openai/gpt-6-luna",
          aiCreditCredentialSource: "gateway",
          otherModelUsage: [
            {
              inputTokens: 20,
              outputTokens: 10,
              totalTokens: 30,
              modelId: "anthropic/claude-sonnet-4.6",
              credentialSource: "gateway",
            },
          ],
          autumnApiKey: "am_sk_test",
          fetchFn: async () => new Response("{}"),
          trackTokens,
        });

      flag.on = true;
      expect(await complete()).toMatchObject({ ok: true });
      flag.on = false;
      await complete();

      expect(trackTokens).not.toHaveBeenCalled();
      const rows = await outbox();
      expect(rows.map(({ operationKey, payload }) => [operationKey, payload.modelId])).toEqual([
        [`${parentOperationKey}:ai_tokens`, "openai/gpt-6-luna"],
        [
          `${parentOperationKey}:ai_tokens:gateway:anthropic/claude-sonnet-4.6`,
          "anthropic/claude-sonnet-4.6",
        ],
      ]);
      expect(rows.map(({ payload }) => payload.quantity)).toEqual(["100", "30"]);
    });
  });
});

describe("AI usage that was free before the meter", () => {
  it("stays free while the flag is off", async () => {
    await inWorkspace(async ({ recordMeterOnly, outbox, usageEvent }) => {
      expect(await recordMeterOnly()).toMatchObject({ ok: true });
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toBeUndefined();
    });
  });

  it("is charged once with the flag on", async () => {
    await inWorkspace(async ({ recordMeterOnly, outbox, usageEvent }) => {
      flag.on = true;
      await recordMeterOnly();
      expect(await recordMeterOnly()).toMatchObject({ ok: true });
      expect(await outbox()).toHaveLength(1);
      expect(await usageEvent()).toMatchObject({
        status: "tracking_succeeded",
        amountUsd: null,
      });
    });
  });

  it("is charged once when a second attempt splits into other records", async () => {
    await inWorkspace(async ({ recordMeterOnly, outbox, parentOperationKey }) => {
      flag.on = true;
      await recordMeterOnly();
      const longer = { inputTokens: 170_001, outputTokens: 10, totalTokens: 170_011 };
      expect(await recordMeterOnly({ tokenUsage: longer })).toMatchObject({ ok: true });

      expect((await outbox()).map((row) => row.operationKey)).toEqual([
        `${parentOperationKey}:ai_tokens`,
      ]);
    });
  });

  it("keeps nothing when the meter refuses the record, so a retry can record it", async () => {
    await inWorkspace(async ({ recordMeterOnly, outbox, usageEvent }) => {
      flag.on = true;
      const refused = await recordMeterOnly({
        meter: {
          lineItemId: "media.video",
          unit: "second",
          quantity: -1,
          modelId: "google/veo-3.1-generate-001",
        },
      });
      expect(refused).toMatchObject({ ok: false });
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toBeUndefined();

      expect(await recordMeterOnly()).toMatchObject({ ok: true });
      expect(await outbox()).toHaveLength(1);
    });
  });
});
