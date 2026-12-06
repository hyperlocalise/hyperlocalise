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
  PENDING_MESSAGE_CLAIM_MS,
  compactGatheredMessage,
  composeGatheredEmail,
  planGatheredSlackMessages,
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
  const texts = (messages: string[], limit?: number) =>
    planGatheredSlackMessages(messages, limit).map((part) => part.text);

  it("sends a lone message as it is", () => {
    expect(texts(["only"])).toEqual(["only"]);
    expect(composeGatheredEmail("Subject", ["only"])).toEqual({
      subject: "Subject",
      message: "only",
    });
  });

  it("joins several under a count, a blank line apart", () => {
    expect(texts(["one", "two", "three"])).toEqual(["3 updates\n\none\n\ntwo\n\nthree"]);
    expect(composeGatheredEmail("Subject", ["one", "two"])).toEqual({
      subject: "Subject (2 updates)",
      message: "2 updates\n\none\n\ntwo",
    });
  });

  it("shortens each message to its first line when the whole is too long", () => {
    const messages = Array.from(
      { length: 10 },
      (_, index) => `File ${index} is being translated\n${"detail ".repeat(200)}`,
    );
    const parts = planGatheredSlackMessages(messages);

    expect(parts).toHaveLength(1);
    expect(parts[0]!.indexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(parts[0]!.text.length).toBeLessThanOrEqual(PENDING_MESSAGE_SLACK_TEXT_LIMIT);
    expect(parts[0]!.text.split("\n")).toEqual([
      "10 updates",
      ...messages.map((_, index) => `• File ${index} is being translated …`),
    ]);
  });

  it("continues in further messages when the short lines do not fit either, leaving none out", () => {
    const messages = Array.from({ length: 40 }, (_, index) => `${index} ${"x".repeat(300)}`);
    const parts = planGatheredSlackMessages(messages);

    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.text.length).toBeLessThanOrEqual(PENDING_MESSAGE_SLACK_TEXT_LIMIT);
    }
    expect(parts.flatMap((part) => part.indexes)).toEqual(messages.map((_, index) => index));
    expect(parts[0]!.text.startsWith("40 updates\n• 0 ")).toBe(true);
    expect(parts[1]!.text.startsWith("40 updates (continued)\n• ")).toBe(true);
  });

  it("cuts a long first line and marks a message that lost later lines", () => {
    expect(compactGatheredMessage("short")).toBe("short");
    expect(compactGatheredMessage("\n  first  \nsecond")).toBe("first …");
    expect(compactGatheredMessage("y".repeat(500), 50)).toBe(`${"y".repeat(49)}…`);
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

  it("is one key for a Slack channel written with or without its slack: prefix", () => {
    const base = { workflowId: "wf", nodeId: "notify" };
    expect(
      buildPendingMessageGatherKey({
        ...base,
        target: { kind: "slack", channelId: "slack:C0GATHER" },
      }),
    ).toBe(buildPendingMessageGatherKey({ ...base, target: SLACK }));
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

  it("does not join a window that is already due and failing, and expires each message on its own", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-1" });
    const senders = recordingSenders(() => ({ ok: false, error: { code: "slack_send_failed" } }));
    await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders,
    });
    expect(senders.slack).toHaveBeenCalledTimes(1);

    // The first window is overdue: a new message opens its own instead of inheriting its time.
    const fresh = await queue({ stepKey: "run-2", now: minutes(30) });
    expect(fresh.dueAt).toEqual(minutes(35));

    // A day after the first message was due, it is dropped; the newer one is retried.
    const late = new Date(
      Math.ceil((minutes(5).getTime() + PENDING_MESSAGE_RETRY_LIMIT_MS + 1) / 900_000) * 900_000,
    );
    const result = await sweepPendingWorkflowMessages({
      now: late,
      organizationId: seed.organizationId,
      senders,
    });
    expect(result).toEqual({ sent: 0, messages: 0, retried: 1, abandoned: 1 });
    const rows = await rowsOf(seed.workflowId);
    expect(rows.map((row) => [row.stepKey, row.sentAt])).toEqual([
      ["run-1", late],
      ["run-2", null],
    ]);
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

  it("sends the messages a sweep claimed but died before sending, once its claim lapses", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    await queue({ stepKey: "run-1", message: "first" });
    await queue({ stepKey: "run-2", message: "second", now: minutes(1) });
    // A sweep that took the rows and never came back: claimed, not sent.
    await db
      .update(table)
      .set({ claimedAt: minutes(5) })
      .where(eq(table.workflowId, seed.workflowId));
    const senders = recordingSenders(() => ({ ok: true }));

    const held = await sweepPendingWorkflowMessages({
      now: minutes(6),
      clock: () => minutes(6),
      organizationId: seed.organizationId,
      senders,
    });
    expect(held).toEqual({ sent: 0, messages: 0, retried: 0, abandoned: 0 });
    expect(senders.slack).not.toHaveBeenCalled();

    const later = new Date(minutes(5).getTime() + PENDING_MESSAGE_CLAIM_MS);
    const recovered = await sweepPendingWorkflowMessages({
      now: later,
      clock: () => later,
      organizationId: seed.organizationId,
      senders,
    });
    expect(recovered).toEqual({ sent: 1, messages: 2, retried: 0, abandoned: 0 });
    expect(senders.slack).toHaveBeenCalledWith(
      expect.objectContaining({ message: "2 updates\n\nfirst\n\nsecond" }),
    );
    expect((await rowsOf(seed.workflowId)).map((row) => row.sentAt)).toEqual([later, later]);
  });

  it("stamps a claim with the time it was taken, so a long sweep's sends are not taken again", async () => {
    const seed = await seedWorkflow();
    await queueWith(seed)({ stepKey: "run-1" });
    // The sweep began at 10:25:30 but reaches this target seven minutes later.
    const claimedAt = minutes(12);
    let secondSweep: Awaited<ReturnType<typeof sweepPendingWorkflowMessages>> | undefined;
    let stamped: Date | null | undefined;
    const senders = recordingSenders(() => ({ ok: true }));
    senders.slack.mockImplementationOnce(async () => {
      stamped = (await rowsOf(seed.workflowId))[0]!.claimedAt;
      // The next cron tick, a minute later, while this send is still going.
      secondSweep = await sweepPendingWorkflowMessages({
        now: minutes(13),
        clock: () => minutes(13),
        organizationId: seed.organizationId,
        senders,
      });
      return { ok: true };
    });

    const first = await sweepPendingWorkflowMessages({
      now: minutes(5),
      clock: () => claimedAt,
      organizationId: seed.organizationId,
      senders,
    });

    expect(stamped).toEqual(claimedAt);
    expect(secondSweep).toEqual({ sent: 0, messages: 0, retried: 0, abandoned: 0 });
    expect(first).toEqual({ sent: 1, messages: 1, retried: 0, abandoned: 0 });
    expect(senders.slack).toHaveBeenCalledTimes(1);
  });

  it("marks nothing sent until the send has succeeded", async () => {
    const seed = await seedWorkflow();
    await queueWith(seed)({ stepKey: "run-1" });
    let duringSend: (Date | null)[] = [];

    await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders: {
        slack: async () => {
          duringSend = (await rowsOf(seed.workflowId)).map((row) => row.sentAt);
          return { ok: true };
        },
      },
    });

    expect(duringSend).toEqual([null]);
    expect((await rowsOf(seed.workflowId))[0]!.sentAt).toEqual(minutes(5));
  });

  it("keeps the parts of a long batch that went when a later part fails", async () => {
    const seed = await seedWorkflow();
    const queue = queueWith(seed);
    for (let index = 0; index < 40; index += 1) {
      await queue({
        stepKey: `run-${String(index).padStart(2, "0")}`,
        message: `${index} ${"x".repeat(300)}`,
        now: new Date(T0.getTime() + index),
      });
    }
    let calls = 0;
    const slack = vi.fn(async (_input: { message: string }) => {
      calls += 1;
      return calls === 2
        ? ({ ok: false, error: { code: "slack_send_failed" } } as const)
        : ({ ok: true } as const);
    });

    const first = await sweepPendingWorkflowMessages({
      now: minutes(5),
      organizationId: seed.organizationId,
      senders: { slack },
    });
    const sentAfterFirst = (await rowsOf(seed.workflowId)).filter((row) => row.sentAt).length;
    expect(first.retried).toBe(1);
    expect(sentAfterFirst).toBeGreaterThan(0);
    expect(sentAfterFirst).toBe(first.messages);

    const second = await sweepPendingWorkflowMessages({
      now: minutes(6),
      organizationId: seed.organizationId,
      senders: { slack },
    });
    expect(first.messages + second.messages).toBe(40);
    expect((await rowsOf(seed.workflowId)).every((row) => row.sentAt)).toBe(true);
    // No held message went twice: every numbered line appears once across the sends that went.
    const delivered = slack.mock.calls
      .filter((_, index) => index !== 1)
      .flatMap(([input]) => input.message.split("\n").filter((line) => line.startsWith("• ")));
    expect(new Set(delivered).size).toBe(40);
    expect(delivered).toHaveLength(40);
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
