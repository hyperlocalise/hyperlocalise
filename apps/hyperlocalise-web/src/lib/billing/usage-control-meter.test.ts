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
import { schema, type DatabaseTransaction } from "@/lib/database/client";

import { rolledBack, turnUsageMeterSwitch } from "./meter-switch.fixture";
import { recordMeterOnlyAiUsage, trackAiCreditUsageInAutumn } from "./usage-control";

const authFixture = createAuthTestFixture();

afterEach(async () => {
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
    recordMeterOnly: () => ReturnType<typeof recordMeterOnlyAiUsage>;
    trackTokens: ReturnType<typeof vi.fn<NonNullable<Charge["trackTokens"]>>>;
    outbox: () => Promise<(typeof schema.usageOutbox.$inferSelect)[]>;
    usageEvent: () => Promise<typeof schema.usageEvents.$inferSelect | undefined>;
    parentOperationKey: string;
  }) => Promise<void>,
) {
  const { organization } = await authFixture.createLocalWorkosIdentity();
  const parentOperationKey = `usage_${randomUUID()}`;
  await rolledBack(async (tx) => {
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
      recordMeterOnly: () => recordMeterOnlyAiUsage(usage),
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
  });
}

describe("AI charges behind the usage meter switch", () => {
  it("charges the old way and records nothing while the switch is off", async () => {
    await inWorkspace(async ({ charge, trackTokens, outbox, usageEvent }) => {
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });

      expect(trackTokens).toHaveBeenCalledOnce();
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toMatchObject({
        status: "tracking_succeeded",
        meterMode: null,
        amountUsd: "0.012000000",
      });
    });
  });

  it("records the usage in shadow and still charges the old way", async () => {
    await inWorkspace(async (workspace) => {
      const { tx, charge, trackTokens, outbox, usageEvent, organizationId } = workspace;
      await turnUsageMeterSwitch(tx, { mode: "shadow" });
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });

      expect(trackTokens).toHaveBeenCalledOnce();
      expect(await usageEvent()).toMatchObject({ meterMode: "shadow", amountUsd: "0.012000000" });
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
    });
  });

  it("leaves the charge to the billing service once live, and never repeats it", async () => {
    await inWorkspace(async ({ tx, charge, trackTokens, outbox, usageEvent }) => {
      await turnUsageMeterSwitch(tx, { mode: "live" });
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });
      expect(await usageEvent()).toMatchObject({
        status: "tracking_succeeded",
        meterMode: "live",
        amountUsd: null,
        autumnTrackedAt: null,
      });

      expect(await charge()).toEqual({ ok: true, value: { status: "already_tracked" } });
      // The switch may be turned back between two attempts.
      await turnUsageMeterSwitch(tx, { mode: "off" });
      expect(await charge()).toEqual({ ok: true, value: { status: "already_tracked" } });

      expect(trackTokens).not.toHaveBeenCalled();
      expect(await outbox()).toHaveLength(1);
      expect(await usageEvent()).toMatchObject({ status: "tracking_succeeded", meterMode: "live" });
    });
  });

  it("finishes a charge the old way when it began before the switch was turned", async () => {
    await inWorkspace(async ({ tx, charge, trackTokens, outbox, usageEvent }) => {
      trackTokens.mockRejectedValueOnce(new Error("Autumn is down"));
      expect(await charge()).toMatchObject({ ok: false });

      await turnUsageMeterSwitch(tx, { mode: "live" });
      expect(await charge()).toEqual({ ok: true, value: { status: "tracking_succeeded" } });

      expect(trackTokens).toHaveBeenCalledTimes(2);
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toMatchObject({ meterMode: null, amountUsd: "0.012000000" });
    });
  });

  it("changes nothing for workspaces that are not on the switch's list", async () => {
    await inWorkspace(async ({ tx, charge, trackTokens, outbox }) => {
      await turnUsageMeterSwitch(tx, { mode: "live", organizationIds: [randomUUID()] });
      await charge();

      expect(trackTokens).toHaveBeenCalledOnce();
      expect(await outbox()).toEqual([]);
    });
  });

  it("charges the old way when the meter refuses the record", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await inWorkspace(async ({ tx, charge, trackTokens, outbox, usageEvent }) => {
      await turnUsageMeterSwitch(tx, { mode: "live" });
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
      expect(await usageEvent()).toMatchObject({ meterMode: null, amountUsd: "0.012000000" });
      expect(logged).toHaveBeenCalledOnce();
    });
  });

  it("records work on the workspace's own key, at no charge", async () => {
    await inWorkspace(async ({ tx, charge, trackTokens, outbox, usageEvent }) => {
      await turnUsageMeterSwitch(tx, { mode: "live" });
      await charge({ credentialSource: "byok" });

      expect(trackTokens).not.toHaveBeenCalled();
      expect(await outbox()).toMatchObject([
        { payload: { quantity: "100", credentialSource: "CREDENTIAL_SOURCE_BYOK" } },
      ]);
      expect(await usageEvent()).toMatchObject({ meterMode: "live", amountUsd: "0.000000000" });
    });
  });

  it("records an image or a video by what was made", async () => {
    await inWorkspace(async ({ tx, charge, outbox }) => {
      await turnUsageMeterSwitch(tx, { mode: "shadow" });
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
      await turnUsageMeterSwitch(tx, { mode: "shadow" });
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
    await inWorkspace(async ({ tx, charge, outbox, parentOperationKey }) => {
      await turnUsageMeterSwitch(tx, { mode: "live" });
      await charge({
        tokenUsage: { inputTokens: 170_001, outputTokens: 10, totalTokens: 170_011 },
      });

      const rows = await outbox();
      expect(rows.map((row) => row.operationKey)).toEqual([
        `${parentOperationKey}:ai_tokens:call:0`,
        `${parentOperationKey}:ai_tokens:call:1`,
      ]);
      expect(rows.reduce((sum, row) => sum + Number(row.payload.quantity), 0)).toBe(170_011);
    });
  });
});

describe("AI usage that was free before the meter", () => {
  it("stays free while the switch is off", async () => {
    await inWorkspace(async ({ recordMeterOnly, outbox, usageEvent }) => {
      expect(await recordMeterOnly()).toMatchObject({ ok: true });
      expect(await outbox()).toEqual([]);
      expect(await usageEvent()).toBeUndefined();
    });
  });

  it("is recorded in shadow without showing in the workspace's Reports", async () => {
    await inWorkspace(async ({ tx, recordMeterOnly, outbox, usageEvent }) => {
      await turnUsageMeterSwitch(tx, { mode: "shadow" });
      expect(await recordMeterOnly()).toMatchObject({ ok: true });
      expect(await outbox()).toHaveLength(1);
      expect(await usageEvent()).toBeUndefined();
    });
  });

  it("is charged once when live", async () => {
    await inWorkspace(async ({ tx, recordMeterOnly, outbox, usageEvent }) => {
      await turnUsageMeterSwitch(tx, { mode: "live" });
      await recordMeterOnly();
      expect(await recordMeterOnly()).toMatchObject({ ok: true });
      expect(await outbox()).toHaveLength(1);
      expect(await usageEvent()).toMatchObject({
        status: "tracking_succeeded",
        meterMode: "live",
        amountUsd: null,
      });
    });
  });
});
