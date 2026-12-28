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

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { postMock, contentMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  contentMock: vi.fn(),
}));

vi.mock("@/lib/agents/slack/post-channel-message", () => ({ postSlackChannelMessage: postMock }));
vi.mock("@/lib/file-storage/records", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/file-storage/records")>()),
  getStoredFileContent: contentMock,
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { SlackNotConnectedError } from "@/lib/agents/slack/slack-not-connected-error";
import { db, schema } from "@/lib/database/client";
import type { JobChangeEventRecord } from "@/lib/job-change-events/job-change-events-contract";

import { postJobResultToSlackThread } from "./job-result-post";

const projectFixture = createProjectTestFixture();
const THREAD = { channelId: "C0123456789", threadTs: "1700000000.000100" };

beforeEach(() => {
  vi.clearAllMocks();
  postMock.mockResolvedValue({ ts: "1700000000.000200" });
  contentMock.mockImplementation(async ({ fileId }: { fileId: string }) => ({
    content: Buffer.from(fileId),
  }));
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function createConversation(
  source: (typeof schema.interactions.$inferInsert)["source"] = "slack_agent",
) {
  const { organization, project } = await projectFixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };
  const [interaction] = await db
    .insert(schema.interactions)
    .values({
      ...scope,
      source,
      title: "Translate this",
      sourceThreadId: `slack:${THREAD.channelId}:${THREAD.threadTs}`,
    })
    .returning();

  const createFile = async (filename: string) => {
    const file = await insertStoredSourceFile({ ...scope, filename });
    return { fileId: file.id, filename, locale: filename.split(".")[0]! };
  };
  const createJob = async (values: Partial<typeof schema.jobs.$inferInsert>) => {
    const [job] = await db
      .insert(schema.jobs)
      .values({
        ...scope,
        id: `job_${randomUUID()}`,
        kind: "translation",
        status: "succeeded",
        interactionId: interaction!.id,
        workflowRunId: "run_1",
        inputPayload: {},
        ...values,
      })
      .returning();
    return job!;
  };
  const readMessages = () =>
    db
      .select()
      .from(schema.interactionMessages)
      .where(eq(schema.interactionMessages.interactionId, interaction!.id));
  return { project, createFile, createJob, readMessages };
}

function changeOf(job: typeof schema.jobs.$inferSelect): JobChangeEventRecord {
  return {
    id: randomUUID(),
    organizationId: job.organizationId,
    jobId: job.id,
    projectId: job.projectId,
    kind: job.kind,
    type: "job.status_changed",
    fromStatus: "running",
    toStatus: job.status,
    assigneeType: null,
    actorUserId: null,
    occurredAt: new Date(),
  };
}

const postedMessage = (call: number) =>
  postMock.mock.calls[call]![0] as {
    text: string;
    button: { url: string };
    files: { filename: string }[];
  };
const postedText = (call = 0) => postedMessage(call).text;
const postedFilenames = (call = 0) => postedMessage(call).files.map(({ filename }) => filename);

describe("postJobResultToSlackThread", () => {
  it("posts the translated files in the thread and records them", async () => {
    const conversation = await createConversation();
    const files = [
      await conversation.createFile("fr-FR.json"),
      await conversation.createFile("de-DE.json"),
    ];
    const job = await conversation.createJob({ outcomePayload: { outputFiles: files } });

    await expect(postJobResultToSlackThread(changeOf(job))).resolves.toBe("posted");

    expect(postMock).toHaveBeenCalledWith(expect.objectContaining(THREAD));
    expect(postedFilenames()).toEqual(["fr-FR.json", "de-DE.json"]);
    expect(postMock.mock.calls[0]?.[0].files[0].data.toString()).toBe(files[0]!.fileId);
    expect(postedText()).toBe("🟢 **Translated**\n🇫🇷 French (France) · 🇩🇪 German (Germany)");
    expect(postedMessage(0).button.url).toContain(`/jobs/${job.id}`);
    expect(await conversation.readMessages()).toMatchObject([
      {
        senderType: "agent",
        text: expect.stringContaining(`/jobs/${job.id})`),
        attachments: files.map(({ fileId, filename }) => ({ id: fileId, filename })),
      },
    ]);
  });

  it("sends a file once, also when a later run's outcome lists it again", async () => {
    const conversation = await createConversation();
    const french = await conversation.createFile("fr-FR.json");
    const job = await conversation.createJob({
      outcomePayload: { outputFiles: [french], failedLocales: ["de-DE"] },
    });
    await postJobResultToSlackThread(changeOf(job));
    expect(postedText()).toContain("🔴 **Couldn't translate**\n🇩🇪 German (Germany)");

    const german = await conversation.createFile("de-DE.json");
    await db
      .update(schema.jobs)
      .set({ outcomePayload: { outputFiles: [french, german] } })
      .where(eq(schema.jobs.id, job.id));
    await postJobResultToSlackThread(changeOf(job));
    expect(postedFilenames(1)).toEqual(["de-DE.json"]);

    await expect(postJobResultToSlackThread(changeOf(job))).resolves.toBe("skipped");
    expect(postMock).toHaveBeenCalledTimes(2);
  });

  it("says when a file could not be translated", async () => {
    const conversation = await createConversation();
    const source = await conversation.createFile("home.json");
    const job = await conversation.createJob({
      status: "failed",
      inputPayload: { sourceFileId: source.fileId },
      outcomePayload: { code: "provider_failed", message: "internal details" },
      lastError: "internal details",
    });

    await expect(postJobResultToSlackThread(changeOf(job))).resolves.toBe("posted");
    expect(postedText()).toContain("🔴 **Couldn't translate:** `home.json`");
    expect(postedText()).not.toContain("internal details");
    expect(postedFilenames()).toEqual([]);
  });

  it("answers in the thread for the job that tries failed languages again", async () => {
    const conversation = await createConversation();
    const first = await conversation.createJob({
      outcomePayload: { outputFiles: [], failedLocales: ["de-DE"], followUpJobId: "job_next" },
    });
    await postJobResultToSlackThread(changeOf(first));
    expect(postedText()).toContain("🟡 **Not finished yet**\n🇩🇪 German (Germany)");
    expect(postedText()).toContain("I'm trying again");

    const followUp = await conversation.createJob({
      interactionId: null,
      inputPayload: { metadata: { parentJobId: first.id } },
      outcomePayload: { outputFiles: [await conversation.createFile("de-DE.json")] },
    });
    await expect(postJobResultToSlackThread(changeOf(followUp))).resolves.toBe("posted");
    expect(postedFilenames(1)).toEqual(["de-DE.json"]);
  });

  it("posts translated text", async () => {
    const conversation = await createConversation();
    const job = await conversation.createJob({
      outcomePayload: { translations: [{ locale: "fr-FR", text: "Bonjour\nà tous" }] },
    });
    await postJobResultToSlackThread(changeOf(job));
    expect(postedText()).toContain("🇫🇷 French (France)\n> Bonjour\n> à tous");
  });

  it("keeps the files back while the project only delivers approved translations", async () => {
    const conversation = await createConversation();
    await db
      .update(schema.projects)
      .set({ deliveryRequirement: "approved" })
      .where(eq(schema.projects.id, conversation.project.id));
    const job = await conversation.createJob({
      outcomePayload: { outputFiles: [await conversation.createFile("fr-FR.json")] },
    });

    await postJobResultToSlackThread(changeOf(job));
    expect(postedFilenames()).toEqual([]);
    expect(postedText()).toContain("only delivers approved translations");
  });

  it("links to the job for files over the limit", async () => {
    const conversation = await createConversation();
    const files = [];
    for (let index = 0; index < 12; index += 1) {
      files.push(await conversation.createFile(`${index}.json`));
    }
    const job = await conversation.createJob({ outcomePayload: { outputFiles: files } });

    await postJobResultToSlackThread(changeOf(job));
    expect(postedFilenames()).toHaveLength(10);
    expect(postedText()).toContain("2 translations didn't fit here");
  });

  it("says nothing when there is nobody to tell or nothing new", async () => {
    const web = await createConversation("chat_ui");
    const webJob = await web.createJob({
      outcomePayload: { outputFiles: [await web.createFile("fr-FR.json")] },
    });
    const slack = await createConversation();
    const neverStarted = await slack.createJob({ status: "failed", workflowRunId: null });
    const startedAgain = await slack.createJob({ status: "running" });
    const notAsked = await slack.createJob({ interactionId: null });
    const cancelled = await slack.createJob({ status: "cancelled" });

    for (const change of [
      changeOf(webJob),
      changeOf(neverStarted),
      { ...changeOf(startedAgain), toStatus: "failed" as const },
      changeOf(notAsked),
      changeOf(cancelled),
    ]) {
      await expect(postJobResultToSlackThread(change)).resolves.toBe("skipped");
    }
    expect(postMock).not.toHaveBeenCalled();
  });

  it("gives up when the bot can no longer write there, and throws when Slack is busy", async () => {
    const conversation = await createConversation();
    const job = await conversation.createJob({
      outcomePayload: { outputFiles: [await conversation.createFile("fr-FR.json")] },
    });

    postMock.mockRejectedValueOnce(new SlackNotConnectedError("not connected"));
    await expect(postJobResultToSlackThread(changeOf(job))).resolves.toBe("skipped");
    postMock.mockRejectedValueOnce(
      Object.assign(new Error("An API error occurred"), { data: { error: "not_in_channel" } }),
    );
    await expect(postJobResultToSlackThread(changeOf(job))).resolves.toBe("skipped");
    postMock.mockRejectedValueOnce(new Error("fetch failed"));
    await expect(postJobResultToSlackThread(changeOf(job))).rejects.toThrow("fetch failed");
    expect(await conversation.readMessages()).toEqual([]);

    await expect(postJobResultToSlackThread(changeOf(job))).resolves.toBe("posted");
  });
});
