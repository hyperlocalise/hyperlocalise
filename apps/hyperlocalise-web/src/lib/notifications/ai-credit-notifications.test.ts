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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { aiCreditState, runAiCreditSweep, type AiCreditState } from "./ai-credit-notifications";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

const now = new Date("2026-12-25T10:00:00Z");

describe("aiCreditState", () => {
  const balance = {
    granted: 100,
    remaining: 50,
    unlimited: false,
    overageAllowed: false,
    nextResetAt: 1_798_000_000_000,
  };
  const state = (allowed: boolean, changes: Partial<typeof balance> = {}) =>
    aiCreditState({ allowed, balance: { ...balance, ...changes } }, now)?.level;

  it("is low below a fifth of the period's credit, and used up once AI is refused", () => {
    expect(state(true)).toBe("enough");
    expect(state(true, { remaining: 20 })).toBe("enough");
    expect(state(true, { remaining: 19.9 })).toBe("low");
    expect(state(false, { remaining: 0 })).toBe("used_up");
  });

  it("is never low when there is no limit to reach", () => {
    expect(state(true, { remaining: 1, unlimited: true })).toBe("enough");
    expect(state(true, { remaining: 1, overageAllowed: true })).toBe("enough");
  });

  it("has nothing to say about a plan without AI credit", () => {
    expect(aiCreditState({ allowed: false, balance: null }, now)).toBeNull();
    expect(state(false, { granted: 0, remaining: 0 })).toBeUndefined();
  });

  it("names the billing period by its renewal, or else the month", () => {
    expect(aiCreditState({ allowed: true, balance }, now)?.period).toBe("1798000000000");
    expect(
      aiCreditState({ allowed: true, balance: { ...balance, nextResetAt: null } as never }, now)
        ?.period,
    ).toBe("2026-12");
  });
});

async function setup() {
  const { identity, organization, user: owner } = await fixture.createStoredProjectFixture();
  await fixture.createLocalWorkosIdentity(
    fixture.createWorkosIdentityForOrganization(identity.organization, "localization_manager"),
  );
  const useAi = (values: Partial<typeof schema.usageEvents.$inferInsert> = {}) =>
    db.insert(schema.usageEvents).values({
      organizationId: organization.id,
      featureId: "ai_tokens",
      operationKey: randomUUID(),
      source: "test",
      credentialSource: "gateway",
      ...values,
    });
  /** Other tests' workspaces may be in the same database, so they are always fine. */
  const sweep = (credit: AiCreditState | null | Error) => {
    const readAiCredit = vi.fn(async (organizationId: string) => {
      if (organizationId !== organization.id) return null;
      if (credit instanceof Error) throw credit;
      return credit;
    });
    return runAiCreditSweep({ readAiCredit }).then((result) => ({
      ...result,
      asked: readAiCredit.mock.calls.some(([id]) => id === organization.id),
    }));
  };
  const notifications = async () =>
    (
      await db
        .select()
        .from(schema.issueNotifications)
        .where(eq(schema.issueNotifications.organizationId, organization.id))
        .orderBy(schema.issueNotifications.createdAt)
    ).map(({ type, recipientUserId, readAt }) => ({
      type,
      recipientUserId,
      unread: readAt === null,
    }));
  return { ownerId: owner.id, useAi, sweep, notifications };
}

describe("runAiCreditSweep", () => {
  it("tells the admins once per period when credit is low, then when it is used up", async () => {
    const { ownerId, useAi, sweep, notifications } = await setup();
    await useAi();
    await sweep({ level: "low", period: "1" });
    await sweep({ level: "low", period: "1" });
    const low = { type: "ai_credit_low", recipientUserId: ownerId };
    expect(await notifications()).toEqual([{ ...low, unread: true }]);

    await sweep({ level: "used_up", period: "1" });
    const usedUp = { type: "ai_credit_used_up", recipientUserId: ownerId };
    expect(await notifications()).toEqual([
      { ...low, unread: false },
      { ...usedUp, unread: true },
    ]);

    await sweep({ level: "enough", period: "2" });
    expect((await notifications()).every(({ unread }) => !unread)).toBe(true);

    await sweep({ level: "low", period: "2" });
    expect(await notifications()).toHaveLength(3);
  });

  it("only asks about workspaces that used managed AI in the last hour", async () => {
    const { useAi, sweep } = await setup();
    await useAi({ credentialSource: "byok" });
    await useAi({ createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) });
    expect((await sweep(null)).asked).toBe(false);
    await useAi();
    expect((await sweep(null)).asked).toBe(true);
  });

  it("goes on when a workspace can't be checked", async () => {
    const { useAi, sweep, notifications } = await setup();
    await useAi();
    expect(await sweep(new Error("timeout"))).toMatchObject({ failed: 1 });
    expect(await notifications()).toEqual([]);
  });
});
