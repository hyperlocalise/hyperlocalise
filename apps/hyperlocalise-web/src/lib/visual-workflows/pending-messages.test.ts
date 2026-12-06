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

import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import type { VisualWorkflowPendingMessageTarget } from "@/lib/database/schema/visual-workflow-infrastructure";
import { isErr } from "@/lib/primitives/result/results";

import {
  PENDING_MESSAGE_RETRY_LIMIT_MS,
  PENDING_MESSAGE_SLACK_TEXT_LIMIT,
  buildPendingMessageGatherKey,
  composeGatheredEmail,
  composeGatheredSlackMessage,
  computePendingMessageDueAt,
  queuePendingWorkflowMessage,
  sweepPendingWorkflowMessages,
  type GatheredNotifySend,
} from "./pending-messages";
import type { VisualWorkflowDefinition } from "./schema/types";
import { createVisualWorkflow } from "./visual-workflows";

const fixture = createAuthTestFixture();
const table = schema.visualWorkflowPendingMessages;

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

const DEFINITION: VisualWorkflowDefinition = {
  schemaVersion: 2,
  name: "Gathered messages test",
  nodes: [{ id: "trigger", type: "trigger.manual", config: { kind: "trigger.manual" } }],
  edges: [],
  editor: { positions: { trigger: { x: 0, y: 0 } } },
};

async function seedWorkflow() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  const { user, organization } = await syncWorkosIdentity(db, identity);
  const workflow = await createVisualWorkflow({
    organizationId: organization.id,
    authorUserId: user.id,
    name: "Gathered messages test",
    definition: DEFINITION,
  });
  if (isErr(workflow)) throw new Error(workflow.error.code);
  return { organizationId: organization.id, workflowId: workflow.value.id };
}

const SLACK: VisualWorkflowPendingMessageTarget = { kind: "slack", channelId: "C0GATHER" };
const EMAIL: VisualWorkflowPendingMessageTarget = {
  kind: "email",
  provider: "resend",
  workosUserId: "user_workos_1",
  from: "bot@example.com",
  recipients: "a@example.com, b@example.com",
  subject: "Sync finished",
};

const T0 = new Date("2026-03-10T10:20:30.000Z");
const minutes = (count: number) => new Date(T0.getTime() + count * 60_000);

function queueWith(seed: { organizationId: string; workflowId: string }) {
  return (input: {
    stepKey: string;
    message?: string;
    target?: VisualWorkflowPendingMessageTarget;
    send?: GatheredNotifySend;
    nodeId?: string;
    now?: Date;
  }) =>
    queuePendingWorkflowMessage({
      ...seed,
      nodeId: input.nodeId ?? "notify",
      stepKey: input.stepKey,
      target: input.target ?? SLACK,
      message: input.message ?? `message ${input.stepKey}`,
      send: input.send ?? { mode: "gather", minutes: 5 },
      now: input.now ?? T0,
    });
}

function rowsOf(workflowId: string) {
  return db
    .select()
    .from(table)
    .where(eq(table.workflowId, workflowId))
    .orderBy(asc(table.createdAt), asc(table.stepKey));
}

function recordingSenders(outcome: () => { ok: true } | { ok: false; error: { code: string } }) {
  const slack = vi.fn(async (_input: { channelId: string; message: string }) => outcome());
  const email = vi.fn(async (_input: { subject: string; message: string }) => outcome());
  return { slack, email };
}

describe("computePendingMessageDueAt", () => {
  it("opens a gather window from now, or joins the open one", () => {
    expect(computePendingMessageDueAt({ mode: "gather", minutes: 5 }, T0)).toEqual(minutes(5));
    expect(computePendingMessageDueAt({ mode: "gather", minutes: 5 }, T0, minutes(2))).toEqual(
      minutes(2),
    );
  });

  it("sends hourly at the next top of the hour", () => {
    expect(computePendingMessageDueAt({ mode: "hourly" }, T0)).toEqual(
      new Date("2026-03-10T11:00:00.000Z"),
    );
    expect(
      computePendingMessageDueAt({ mode: "hourly" }, new Date("2026-03-10T11:00:00.000Z")),
    ).toEqual(new Date("2026-03-10T12:00:00.000Z"));
  });

  it("sends daily at the next time the UTC clock reads the hour", () => {
    expect(computePendingMessageDueAt({ mode: "daily", hourUtc: 17 }, T0)).toEqual(
      new Date("2026-03-10T17:00:00.000Z"),
    );
    expect(computePendingMessageDueAt({ mode: "daily", hourUtc: 9 }, T0)).toEqual(
      new Date("2026-03-11T09:00:00.000Z"),
    );
    expect(
      computePendingMessageDueAt({ mode: "daily", hourUtc: 0 }, new Date("2026-12-31T23:30:00Z")),
    ).toEqual(new Date("2027-01-01T00:00:00.000Z"));
  });
});

describe("composing a gathered message", () => {
  it("sends a lone message as it is", () => {
    expect(composeGatheredSlackMessage(["only"])).toBe("only");
    expect(composeGatheredEmail("Subject", ["only"])).toEqual({
      subject: "Subject",
      message: "only",
    });
  });

  it("joins several under a count, a blank line apart", () => {
    expect(composeGatheredSlackMessage(["one", "two", "three"])).toBe(
      "3 updates\n\none\n\ntwo\n\nthree",
    );
    expect(composeGatheredEmail("Subject", ["one", "two"])).toEqual({
      subject: "Subject (2 updates)",
      message: "2 updates\n\none\n\ntwo",
    });
  });

  it("sends the first that fit Slack's limit and counts the rest", () => {
    const messages = Array.from({ length: 10 }, (_, index) => `${index}`.repeat(1_000));
    const text = composeGatheredSlackMessage(messages);

    expect(text.length).toBeLessThanOrEqual(PENDING_MESSAGE_SLACK_TEXT_LIMIT);
    expect(text).toBe(
      ["10 updates", messages[0], messages[1], messages[2], "and 7 more"].join("\n\n"),
    );
  });

  it("cuts a first message that alone is over the limit", () => {
    const text = composeGatheredSlackMessage(["x".repeat(5_000), "short"]);

    expect(text.length).toBeLessThanOrEqual(PENDING_MESSAGE_SLACK_TEXT_LIMIT);
    expect(text.startsWith("2 updates\n\nxxx")).toBe(true);
    expect(text.endsWith("…\n\nand 1 more")).toBe(true);
  });
});

describe("buildPendingMessageGatherKey", () => {
  it("is one key per workflow, step and target, and holds no address", () => {
    const base = { workflowId: "wf", nodeId: "notify" };
    const key = buildPendingMessageGatherKey({ ...base, target: EMAIL });

    expect(key).toBe(buildPendingMessageGatherKey({ ...base, target: { ...EMAIL } }));
    expect(key).not.toContain("example.com");
    expect(key).not.toBe(
      buildPendingMessageGatherKey({ ...base, target: { ...EMAIL, subject: "Other" } }),
    );
    expect(key).not.toBe(buildPendingMessageGatherKey({ ...base, nodeId: "other", target: EMAIL }));
    expect(buildPendingMessageGatherKey({ ...base, target: SLACK })).not.toBe(
      buildPendingMessageGatherKey({ ...base, target: { kind: "slack", channelId: "C0OTHER" } }),
    );
  });
});

describe("queuePendingWorkflowMessage", () => {
  it("queues a retried step once and gives the same due time back", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);

    const first = await queue({ stepKey: "run-1/notify/-1" });
    const again = await queue({ stepKey: "run-1/notify/-1", message: "changed", now: minutes(3) });

    expect(first).toEqual({ dueAt: minutes(5), alreadyQueued: false });
    expect(again).toEqual({ dueAt: minutes(5), alreadyQueued: true });
    const rows = await rowsOf(seed.workflowId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.message).toBe("message run-1/notify/-1");
  });

  it("queues a retried step once when both attempts arrive together", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => queue({ stepKey: "run-1/notify/-1" })),
    );

    expect(results.filter((result) => !result.alreadyQueued)).toHaveLength(1);
    expect(await rowsOf(seed.workflowId)).toHaveLength(1);
  });

  it("puts later runs of a gathering step in the window the first opened", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);

    await queue({ stepKey: "run-1" });
    const second = await queue({ stepKey: "run-2", now: minutes(4) });
    const otherChannel = await queue({
      stepKey: "run-3",
      now: minutes(4),
      target: { kind: "slack", channelId: "C0OTHER" },
    });
    const otherStep = await queue({ stepKey: "run-4", now: minutes(4), nodeId: "notify_2" });

    expect(second.dueAt).toEqual(minutes(5));
    expect(otherChannel.dueAt).toEqual(minutes(9));
    expect(otherStep.dueAt).toEqual(minutes(9));
  });

  it("opens a new window once the earlier one was sent", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-1" });
    await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders: recordingSenders(() => ({ ok: true })),
    });

    const next = await queue({ stepKey: "run-2", now: minutes(6) });

    expect(next.dueAt).toEqual(minutes(11));
  });

  it("gives every run of the hour the same hourly time", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);

    const first = await queue({ stepKey: "run-1", send: { mode: "hourly" } });
    const second = await queue({ stepKey: "run-2", send: { mode: "hourly" }, now: minutes(30) });

    expect(first.dueAt).toEqual(new Date("2026-03-10T11:00:00.000Z"));
    expect(second.dueAt).toEqual(first.dueAt);
  });
});

describe("sweepPendingWorkflowMessages", () => {
  it("leaves what is not due and sends a lone message as it is", async () => {
    const seed = await seedWorkflow();
    await queueWith(seed)({ stepKey: "run-1", message: "File a.json synced" });
    const senders = recordingSenders(() => ({ ok: true }));

    const early = await sweepPendingWorkflowMessages({
      now: minutes(4),
      organizationId: seed.organizationId,
      senders,
    });
    expect(early).toEqual({ sent: 0, messages: 0, retried: 0, abandoned: 0 });
    expect(senders.slack).not.toHaveBeenCalled();

    const due = await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders,
    });
    expect(due).toEqual({ sent: 1, messages: 1, retried: 0, abandoned: 0 });
    expect(senders.slack).toHaveBeenCalledExactlyOnceWith({
      organizationId: seed.organizationId,
      channelId: "C0GATHER",
      message: "File a.json synced",
    });
    expect((await rowsOf(seed.workflowId))[0]!.sentAt).toEqual(minutes(5));

    await sweepPendingWorkflowMessages({
      now: minutes(6),
      organizationId: seed.organizationId,
      senders,
    });
    expect(senders.slack).toHaveBeenCalledTimes(1);
  });

  it("sends one message per target, joined in the order the steps queued", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-2", message: "second", now: minutes(1) });
    await queue({ stepKey: "run-1", message: "first", now: T0 });
    await queue({ stepKey: "run-3", message: "third", now: minutes(2) });
    await queue({
      stepKey: "run-4",
      message: "elsewhere",
      target: { kind: "slack", channelId: "C0OTHER" },
    });
    const senders = recordingSenders(() => ({ ok: true }));

    const result = await sweepPendingWorkflowMessages({
      now: minutes(10),
      organizationId: seed.organizationId,
      senders,
    });

    expect(result).toEqual({ sent: 2, messages: 4, retried: 0, abandoned: 0 });
    const sent = Object.fromEntries(
      senders.slack.mock.calls.map(([input]) => [input.channelId, input.message]),
    );
    expect(sent).toEqual({
      C0GATHER: "3 updates\n\nfirst\n\nsecond\n\nthird",
      C0OTHER: "elsewhere",
    });
  });

  it("sends one email with the count on the subject", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-1", message: "first", target: EMAIL, send: { mode: "hourly" } });
    await queue({
      stepKey: "run-2",
      message: "second",
      target: EMAIL,
      send: { mode: "hourly" },
      now: minutes(1),
    });
    const senders = recordingSenders(() => ({ ok: true }));

    await sweepPendingWorkflowMessages({
      now: new Date("2026-03-10T11:00:00.000Z"),
      organizationId: seed.organizationId,
      senders,
    });

    expect(senders.email).toHaveBeenCalledExactlyOnceWith({
      organizationId: seed.organizationId,
      target: EMAIL,
      subject: "Sync finished (2 updates)",
      message: "2 updates\n\nfirst\n\nsecond",
    });
    expect(senders.slack).not.toHaveBeenCalled();
  });

  it("sends each message once when two sweeps run together", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-1" });
    await queue({ stepKey: "run-2" });
    const senders = recordingSenders(() => ({ ok: true }));
    const sweep = () =>
      sweepPendingWorkflowMessages({
        now: minutes(5),
        organizationId: seed.organizationId,
        senders,
      });

    const results = await Promise.all([sweep(), sweep(), sweep()]);

    expect(senders.slack).toHaveBeenCalledTimes(1);
    expect(results.reduce((sum, result) => sum + result.messages, 0)).toBe(2);
  });

  it("puts the messages back when the send fails, and sends them next time", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-1", message: "first" });
    await queue({ stepKey: "run-2", message: "second", now: minutes(1) });
    let fail = true;
    const senders = recordingSenders(() =>
      fail ? { ok: false, error: { code: "slack_send_failed" } } : { ok: true },
    );

    const failed = await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders,
    });
    expect(failed).toEqual({ sent: 0, messages: 0, retried: 1, abandoned: 0 });
    expect((await rowsOf(seed.workflowId)).map((row) => row.sentAt)).toEqual([null, null]);

    fail = false;
    const retried = await sweepPendingWorkflowMessages({
      now: minutes(6),
      organizationId: seed.organizationId,
      senders,
    });
    expect(retried).toEqual({ sent: 1, messages: 2, retried: 0, abandoned: 0 });
    expect(senders.slack).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: "2 updates\n\nfirst\n\nsecond" }),
    );
  });

  it("puts the messages back when the sender throws", async () => {
    const seed = await seedWorkflow();
    await queueWith(seed)({ stepKey: "run-1" });

    const result = await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders: {
        slack: async () => {
          throw new Error("network");
        },
      },
    });

    expect(result).toEqual({ sent: 0, messages: 0, retried: 1, abandoned: 0 });
    expect((await rowsOf(seed.workflowId))[0]!.sentAt).toBeNull();
  });

  it("retries a message that keeps failing less often, then drops it after a day", async () => {
    const seed = await seedWorkflow();
    await queueWith(seed)({ stepKey: "run-1" });
    const senders = recordingSenders(() => ({ ok: false, error: { code: "slack_send_failed" } }));
    const sweepAt = (now: Date) =>
      sweepPendingWorkflowMessages({ now, organizationId: seed.organizationId, senders });

    // Due at 10:25:30. Late by 12 minutes at 10:37, which is not a quarter-hour tick.
    await sweepAt(new Date("2026-03-10T10:37:10.000Z"));
    expect(senders.slack).not.toHaveBeenCalled();
    await sweepAt(new Date("2026-03-10T10:45:10.000Z"));
    expect(senders.slack).toHaveBeenCalledTimes(1);
    expect((await rowsOf(seed.workflowId))[0]!.sentAt).toBeNull();

    const late = new Date(
      Math.ceil((minutes(5).getTime() + PENDING_MESSAGE_RETRY_LIMIT_MS + 1) / 900_000) * 900_000,
    );
    const dropped = await sweepAt(late);
    expect(dropped).toEqual({ sent: 0, messages: 0, retried: 0, abandoned: 1 });
    expect((await rowsOf(seed.workflowId))[0]!.sentAt).toEqual(late);
  });

  it("still sends for a paused workflow, and nothing for a deleted one", async () => {
    const paused = await seedWorkflow();
    const deleted = await seedWorkflow();
    await queueWith(paused)({ stepKey: "run-1" });
    await queueWith(deleted)({ stepKey: "run-1" });
    await db
      .update(schema.visualWorkflows)
      .set({ status: "paused" })
      .where(eq(schema.visualWorkflows.id, paused.workflowId));
    await db
      .delete(schema.visualWorkflows)
      .where(eq(schema.visualWorkflows.id, deleted.workflowId));
    const senders = recordingSenders(() => ({ ok: true }));

    const pausedResult = await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: paused.organizationId,
      senders,
    });
    const deletedResult = await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: deleted.organizationId,
      senders,
    });

    expect(pausedResult.sent).toBe(1);
    expect(deletedResult.sent).toBe(0);
    expect(await rowsOf(deleted.workflowId)).toHaveLength(0);
  });
});
