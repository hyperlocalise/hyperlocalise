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
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { slackNotificationMock, emailNotificationMock } = vi.hoisted(() => ({
  slackNotificationMock: vi.fn(),
  emailNotificationMock: vi.fn(),
}));

vi.mock("@/lib/agents/workspace-automation/notification-tools", () => ({
  runWorkspaceAutomationSlackNotificationTool: (...args: unknown[]) =>
    slackNotificationMock(...args),
  runWorkspaceAutomationEmailNotificationTool: (...args: unknown[]) =>
    emailNotificationMock(...args),
}));

import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, isErr, ok } from "@/lib/primitives/result/results";

import { createMockWorkflowExecutor } from "./mock-executor";
import { sweepPendingWorkflowMessages } from "../pending-messages";
import type {
  CanonicalVisualWorkflowNode,
  VisualNotifySend,
  VisualWorkflowDefinition,
} from "../schema/types";
import { createVisualWorkflow } from "../visual-workflows";
import { createVisualWorkflowExecutionContext } from "./context";
import { executeVisualWorkflowNode } from "./execute-node";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  slackNotificationMock.mockReset();
  emailNotificationMock.mockReset();
  let posted = 0;
  slackNotificationMock.mockImplementation(async () => ok({ ts: `1700000000.00010${posted++}` }));
  emailNotificationMock.mockResolvedValue(ok(undefined));
});

afterEach(async () => {
  await fixture.cleanup();
});

const DEFINITION: VisualWorkflowDefinition = {
  schemaVersion: 2,
  name: "Notify step test",
  nodes: [{ id: "trigger", type: "trigger.manual", config: { kind: "trigger.manual" } }],
  edges: [],
  editor: { positions: { trigger: { x: 0, y: 0 } } },
};

async function seed() {
  const identity = fixture.createWorkosIdentityWithRole("admin");
  const { user, organization } = await syncWorkosIdentity(db, identity);
  const workflow = await createVisualWorkflow({
    organizationId: organization.id,
    authorUserId: user.id,
    name: "Notify step test",
    definition: DEFINITION,
  });
  if (isErr(workflow)) throw new Error(workflow.error.code);
  const organizationId = organization.id;
  const visualWorkflowId = workflow.value.id;
  const createRun = async (mode: "live" | "mock" = "live") => {
    const [run] = await db
      .insert(schema.visualWorkflowRuns)
      .values({
        organizationId,
        visualWorkflowId,
        triggerSource: "manual",
        mode,
        ...(mode === "mock" ? { realNodeIds: ["slack", "email"] } : {}),
      })
      .returning({ id: schema.visualWorkflowRuns.id });
    return run!.id;
  };
  return { organizationId, visualWorkflowId, createRun };
}

type Seed = Awaited<ReturnType<typeof seed>>;

function slackNode(
  id: string,
  options: {
    channelId?: string;
    message?: string;
    send?: VisualNotifySend;
    replyInThread?: boolean;
  },
): CanonicalVisualWorkflowNode {
  return {
    id,
    type: "action.notify_slack",
    config: {
      kind: "action.notify_slack",
      channelId: options.channelId ?? "C0RUN",
      message: options.message ?? `from ${id}`,
      ...(options.send ? { send: options.send } : {}),
      ...(options.replyInThread ? { replyInThread: true } : {}),
    },
  };
}

function emailNode(send?: VisualNotifySend): CanonicalVisualWorkflowNode {
  return {
    id: "email",
    type: "action.notify_email",
    config: {
      kind: "action.notify_email",
      provider: "resend",
      workosUserId: "user_workos_1",
      from: "bot@example.com",
      recipients: "b@example.com; a@example.com",
      subject: "Sync finished",
      message: "3 files synced",
      ...(send ? { send } : {}),
    },
  };
}

function runStep(seeded: Seed, runId: string, node: CanonicalVisualWorkflowNode) {
  return executeVisualWorkflowNode({
    node,
    context: createVisualWorkflowExecutionContext({}),
    organizationId: seeded.organizationId,
    visualWorkflowId: seeded.visualWorkflowId,
    visualWorkflowRunId: runId,
    inputsResolved: true,
    idempotencyKey: `${runId}/${node.id}/-1`,
  });
}

function pendingRows(workflowId: string) {
  return db
    .select()
    .from(schema.visualWorkflowPendingMessages)
    .where(eq(schema.visualWorkflowPendingMessages.workflowId, workflowId));
}

function threads(runId: string) {
  return db
    .select()
    .from(schema.visualWorkflowSlackThreads)
    .where(eq(schema.visualWorkflowSlackThreads.runId, runId));
}

describe("Send Slack message step", () => {
  it("sends at once when the step names no send mode, or each", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();

    const plain = await runStep(seeded, runId, slackNode("slack", {}));
    const each = await runStep(seeded, runId, slackNode("slack_2", { send: { mode: "each" } }));

    expect(plain).toEqual({ ok: true, output: { sent: true, channelId: "C0RUN" } });
    expect(each).toEqual({ ok: true, output: { sent: true, channelId: "C0RUN" } });
    expect(slackNotificationMock).toHaveBeenNthCalledWith(1, {
      organizationId: seeded.organizationId,
      channelId: "C0RUN",
      message: "from slack",
    });
    expect(await pendingRows(seeded.visualWorkflowId)).toHaveLength(0);
  });

  it("holds a gathered message instead of sending it, once per step run", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();
    const node = slackNode("slack", { send: { mode: "gather", minutes: 10 }, replyInThread: true });

    const first = await runStep(seeded, runId, node);
    const retried = await runStep(seeded, runId, node);

    expect(slackNotificationMock).not.toHaveBeenCalled();
    const rows = await pendingRows(seeded.visualWorkflowId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      organizationId: seeded.organizationId,
      runId,
      nodeId: "slack",
      stepKey: `${runId}/slack/-1`,
      target: { kind: "slack", channelId: "C0RUN" },
      message: "from slack",
      sentAt: null,
    });
    expect(first).toEqual({
      ok: true,
      output: {
        sent: false,
        queued: true,
        dueAt: rows[0]!.dueAt.toISOString(),
        channelId: "C0RUN",
      },
    });
    expect(retried).toEqual(first);
    // Held messages may carry several runs: they start no thread.
    expect(await threads(runId)).toHaveLength(0);
  });

  it("sends the held messages of several runs as one message", async () => {
    const seeded = await seed();
    const node = slackNode("slack", { send: { mode: "gather", minutes: 10 } });
    for (const message of ["a.json synced", "b.json synced"]) {
      const runId = await seeded.createRun();
      await runStep(seeded, runId, {
        ...node,
        config: { ...node.config, message } as typeof node.config,
      });
    }
    const slack = vi.fn(async (_input: { message: string }) => ({ ok: true }) as const);

    await sweepPendingWorkflowMessages({
      now: new Date(Date.now() + 11 * 60_000),
      organizationId: seeded.organizationId,
      senders: { slack },
    });

    expect(slack).toHaveBeenCalledTimes(1);
    expect(slack.mock.calls[0]![0].message).toBe("2 updates\n\na.json synced\n\nb.json synced");
  });

  it("remembers the first message a run posts to a channel and replies in its thread", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();

    // The first asks for a thread too, but there is none yet.
    await runStep(seeded, runId, slackNode("first", { replyInThread: true }));
    const reply = await runStep(seeded, runId, slackNode("second", { replyInThread: true }));
    await runStep(seeded, runId, slackNode("third", {}));
    await runStep(seeded, runId, slackNode("other", { channelId: "C0OTHER", replyInThread: true }));

    expect(slackNotificationMock.mock.calls.map(([input]) => input)).toEqual([
      { organizationId: seeded.organizationId, channelId: "C0RUN", message: "from first" },
      {
        organizationId: seeded.organizationId,
        channelId: "C0RUN",
        message: "from second",
        threadTs: "1700000000.000100",
      },
      { organizationId: seeded.organizationId, channelId: "C0RUN", message: "from third" },
      { organizationId: seeded.organizationId, channelId: "C0OTHER", message: "from other" },
    ]);
    expect(reply).toEqual({
      ok: true,
      output: {
        sent: true,
        channelId: "C0RUN",
        threadTs: "1700000000.000100",
        repliedInThread: true,
      },
    });
    const stored = await threads(runId);
    expect(
      stored
        .map((thread) => [thread.channelId, thread.threadTs])
        .sort(([a], [b]) => a!.localeCompare(b!)),
    ).toEqual([
      ["C0OTHER", "1700000000.000103"],
      ["C0RUN", "1700000000.000100"],
    ]);
  });

  it("records the thread of a first message that did not ask to reply", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();

    await runStep(seeded, runId, slackNode("first", { channelId: "slack:C0RUN" }));
    await runStep(seeded, runId, slackNode("second", { replyInThread: true }));

    expect(slackNotificationMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ channelId: "C0RUN", threadTs: "1700000000.000100" }),
    );
  });

  it("keeps threads apart between runs", async () => {
    const seeded = await seed();
    const firstRun = await seeded.createRun();
    const secondRun = await seeded.createRun();

    await runStep(seeded, firstRun, slackNode("first", {}));
    await runStep(seeded, secondRun, slackNode("second", { replyInThread: true }));

    expect(slackNotificationMock).toHaveBeenLastCalledWith({
      organizationId: seeded.organizationId,
      channelId: "C0RUN",
      message: "from second",
    });
  });

  it("fails the step and remembers no thread when Slack refuses the message", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();
    slackNotificationMock.mockResolvedValueOnce(
      err({ code: "slack_send_failed", message: "channel_not_found" }),
    );

    const result = await runStep(seeded, runId, slackNode("slack", {}));

    expect(result).toEqual({
      ok: false,
      error: { code: "slack_send_failed", message: "channel_not_found" },
    });
    expect(await threads(runId)).toHaveLength(0);
  });

  it("checks the channel and the message before queueing", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();
    const send: VisualNotifySend = { mode: "hourly" };

    const noChannel = await runStep(seeded, runId, slackNode("a", { channelId: " ", send }));
    const noMessage = await runStep(seeded, runId, slackNode("b", { message: " ", send }));

    expect(noChannel).toMatchObject({ ok: false, error: { code: "missing_channel" } });
    expect(noMessage).toMatchObject({ ok: false, error: { code: "missing_message" } });
    expect(await pendingRows(seeded.visualWorkflowId)).toHaveLength(0);
  });
});

describe("Send email step", () => {
  it("sends at once without a send mode", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();

    const result = await runStep(seeded, runId, emailNode());

    expect(result).toEqual({
      ok: true,
      output: { sent: true, provider: "resend", recipientCount: 2 },
    });
    expect(emailNotificationMock).toHaveBeenCalledExactlyOnceWith({
      organizationId: seeded.organizationId,
      provider: "resend",
      workosUserId: "user_workos_1",
      from: "bot@example.com",
      recipients: ["b@example.com", "a@example.com"],
      subject: "Sync finished",
      message: "3 files synced",
    });
  });

  it("holds a daily email with what it needs to be sent later", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();

    const result = await runStep(seeded, runId, emailNode({ mode: "daily", hourUtc: 9 }));

    expect(emailNotificationMock).not.toHaveBeenCalled();
    const rows = await pendingRows(seeded.visualWorkflowId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.target).toEqual({
      kind: "email",
      provider: "resend",
      workosUserId: "user_workos_1",
      from: "bot@example.com",
      recipients: "a@example.com, b@example.com",
      subject: "Sync finished",
    });
    expect(rows[0]!.dueAt.getUTCHours()).toBe(9);
    expect(rows[0]!.dueAt.getTime()).toBeGreaterThan(Date.now());
    expect(result).toEqual({
      ok: true,
      output: {
        sent: false,
        queued: true,
        dueAt: rows[0]!.dueAt.toISOString(),
        provider: "resend",
        recipientCount: 2,
      },
    });
  });

  it("refuses a bad address before queueing", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun();
    const node = emailNode({ mode: "hourly" });

    const result = await runStep(seeded, runId, {
      ...node,
      config: { ...node.config, recipients: "not-an-address" } as typeof node.config,
    });

    expect(result).toMatchObject({ ok: false, error: { code: "missing_recipients" } });
    expect(await pendingRows(seeded.visualWorkflowId)).toHaveLength(0);
  });
});

describe("test runs", () => {
  it("sends a gathered step's message at once when the step runs for real", async () => {
    const seeded = await seed();
    const runId = await seeded.createRun("mock");

    const slack = await runStep(
      seeded,
      runId,
      slackNode("slack", { send: { mode: "daily", hourUtc: 9 } }),
    );
    const email = await runStep(seeded, runId, emailNode({ mode: "gather", minutes: 30 }));

    expect(slack).toEqual({ ok: true, output: { sent: true, channelId: "C0RUN" } });
    expect(email).toMatchObject({ ok: true, output: { sent: true } });
    expect(slackNotificationMock).toHaveBeenCalledTimes(1);
    expect(emailNotificationMock).toHaveBeenCalledTimes(1);
    expect(await pendingRows(seeded.visualWorkflowId)).toHaveLength(0);
  });

  it("queues and sends nothing for a step that uses its test data", async () => {
    const seeded = await seed();
    const mock = createMockWorkflowExecutor();

    const result = await mock({
      node: slackNode("slack", { send: { mode: "gather", minutes: 5 } }),
      context: createVisualWorkflowExecutionContext({}),
      organizationId: seeded.organizationId,
    } as Parameters<typeof mock>[0]);

    expect(result).toMatchObject({ ok: true, output: { sent: true, simulated: true } });
    expect(slackNotificationMock).not.toHaveBeenCalled();
    expect(await pendingRows(seeded.visualWorkflowId)).toHaveLength(0);
  });
});
