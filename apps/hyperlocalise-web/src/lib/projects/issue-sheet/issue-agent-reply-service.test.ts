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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ lookupString: vi.fn(), lookupQuestion: vi.fn() }));

vi.mock("@/lib/projects/string-context/project-string-context-service", () => ({
  lookupProjectFileStringRepositoryContext: mocks.lookupString,
  lookupProjectStringContextForQuestion: mocks.lookupQuestion,
}));
vi.mock("./issue-notification-email-service", () => ({
  issueNotificationEmailService: { scheduleImmediateDelivery: vi.fn() },
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { issueAgentReplyService } from "./issue-agent-reply-service";

const authFixture = createAuthTestFixture();
const found = ok({ summary: "**What it is:** The cart.", cached: false, results: [] });

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(async () => {
  await authFixture.cleanup();
});

async function askAgent(options: { linkedString?: boolean } = {}) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const scope = { organizationId: organization.id, projectId: `project_${randomUUID()}` };
  await db.insert(schema.projects).values({
    id: scope.projectId,
    organizationId: organization.id,
    teamId: team.id,
    createdByUserId: user.id,
    name: "Agent replies",
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });
  let translationKeyId: string | null = null;
  if (options.linkedString) {
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath: "locales/en.json" })
      .returning();
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        ...scope,
        repositorySourceFileId: file.id,
        key: "cart.basket",
        sourceText: "Basket",
        normalizedSourceText: "basket",
      })
      .returning();
    translationKeyId = key.id;
  }
  const [issue] = await db
    .insert(schema.issueSheetIssues)
    .values({ ...scope, title: "Basket", number: 1, identifier: "Q-1", translationKeyId })
    .returning();
  const [comment] = await db
    .insert(schema.issueSheetComments)
    .values({
      ...scope,
      issueId: issue.id,
      path: "root",
      authorUserId: user.id,
      body: "Where does it show?",
    })
    .returning();
  const [reply] = await db
    .insert(schema.issueCommentAgentReplies)
    .values({
      ...scope,
      issueId: issue.id,
      requestCommentId: comment.id,
      requestedByUserId: user.id,
    })
    .returning();
  return {
    user,
    issue,
    comment,
    reply,
    event: { replyId: reply.id, organizationId: organization.id, attempt: 1 },
  };
}

async function loadReply(id: string) {
  const [row] = await db
    .select()
    .from(schema.issueCommentAgentReplies)
    .where(eq(schema.issueCommentAgentReplies.id, id));
  return row;
}

function agentComments(issueId: string) {
  return db
    .select()
    .from(schema.issueSheetComments)
    .where(eq(schema.issueSheetComments.issueId, issueId))
    .then((rows) => rows.filter((row) => row.authorKind === "agent"));
}

describe("IssueAgentReplyService", () => {
  it("posts the linked string's context under the comment and tells the person who asked", async () => {
    const { user, issue, comment, reply, event } = await askAgent({ linkedString: true });
    mocks.lookupString.mockResolvedValue(found);

    const result = await issueAgentReplyService.run(event);

    expect(result.status).toBe("done");
    expect(mocks.lookupString).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "cart.basket",
        text: "Basket",
        sourcePath: "locales/en.json",
        branchName: "main",
        localUserId: user.id,
      }),
    );
    expect(mocks.lookupQuestion).not.toHaveBeenCalled();
    const [posted] = await agentComments(issue.id);
    expect(posted).toMatchObject({
      parentId: comment.id,
      depth: 1,
      authorUserId: null,
      body: "**What it is:** The cart.",
    });
    expect(posted.path).toMatch(/^root\.\d{20}_/);
    expect(await loadReply(reply.id)).toMatchObject({
      status: "done",
      replyCommentId: posted.id,
    });
    const notifications = await db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.issueId, issue.id));
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      recipientUserId: user.id,
      actorUserId: null,
      type: "comment",
      payload: { actorKind: "agent", commentId: posted.id },
    });
  });

  it("searches for what the comment names when the query has no string", async () => {
    const { event } = await askAgent();
    mocks.lookupQuestion.mockResolvedValue(found);
    await issueAgentReplyService.run(event);
    expect(mocks.lookupQuestion).toHaveBeenCalledWith(
      expect.objectContaining({
        question: expect.objectContaining({ comment: "Where does it show?", title: "Basket" }),
      }),
    );
  });

  it("posts one reply when it is started twice", async () => {
    const { issue, event } = await askAgent();
    mocks.lookupQuestion.mockResolvedValue(found);
    const results = await Promise.all([
      issueAgentReplyService.run(event),
      issueAgentReplyService.run(event),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["done", "skipped"]);
    expect(await agentComments(issue.id)).toHaveLength(1);
  });

  it("does not post after a retry replaced it", async () => {
    const { issue, reply, event } = await askAgent();
    mocks.lookupQuestion.mockImplementation(async () => {
      await db
        .update(schema.issueCommentAgentReplies)
        .set({ attempt: 2, status: "queued" })
        .where(eq(schema.issueCommentAgentReplies.id, reply.id));
      return found;
    });
    expect(await issueAgentReplyService.run(event)).toEqual({ status: "skipped" });
    expect(await agentComments(issue.id)).toHaveLength(0);
    expect((await loadReply(reply.id)).status).toBe("queued");
  });

  it("stops when the comment is deleted during the search", async () => {
    const { issue, comment, event } = await askAgent();
    mocks.lookupQuestion.mockImplementation(async () => {
      await db
        .delete(schema.issueSheetComments)
        .where(eq(schema.issueSheetComments.id, comment.id));
      return found;
    });
    expect(await issueAgentReplyService.run(event)).toEqual({ status: "skipped" });
    expect(await agentComments(issue.id)).toHaveLength(0);
  });

  it("saves why a search failed", async () => {
    const { issue, reply, event } = await askAgent();
    mocks.lookupQuestion.mockResolvedValue(err({ code: "repository_not_enabled", message: "" }));
    expect(await issueAgentReplyService.run(event)).toEqual({
      status: "failed",
      errorCode: "repository_not_enabled",
    });
    expect(await loadReply(reply.id)).toMatchObject({
      status: "failed",
      errorCode: "repository_not_enabled",
    });
    expect(await agentComments(issue.id)).toHaveLength(0);
  });
});
