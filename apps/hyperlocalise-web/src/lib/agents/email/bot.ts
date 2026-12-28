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
import { createHash, randomUUID } from "node:crypto";
import { Chat } from "chat";
import type { Message, Thread } from "chat";
import { and, eq } from "drizzle-orm";

import { createChatStateAdapter } from "@/lib/agents/runtime/state";
import { wrapThreadPostForInteraction } from "@/lib/agent-runtime/runs/agent-run-events";
import {
  formatUsageControlError,
  reserveUsageEvent,
  usageFeatureIds,
} from "@/lib/billing/usage-control";
import { ensureAiFeaturesAllowed, formatAiFeaturesRefusal } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";
import {
  enqueueJobCreatedActivity,
  enqueueJobFailedActivity,
} from "@/lib/activity-log/job-automation-events";
import { env } from "@/lib/env";
import { createChatLogger, createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { createResendAdapter } from "@/lib/resend/adapter";
import type { EmailAgentTask, EmailAgentTaskQueue } from "@/lib/workflow/types";
import { createEmailAgentTaskQueue } from "@/workflows/adapters";

import { fetchAttachmentDownloadUrls } from "./attachments";
import { handleImageAttachment } from "./image-attachments";
import {
  type EmailRequestIntent,
  interpretClarificationReply,
  interpretEmailRequest,
} from "./intent";
import {
  addInteractionMessage,
  createInteraction,
  findInteractionBySourceThreadId,
  linkJobToInteraction,
} from "@/lib/conversations/interactions";
import { resolveInboundEmailOrganization } from "./organizations";
import type {
  EmailAttachment,
  EmailBotState,
  PendingEmailAgentTask,
  RawEmailMessage,
} from "./types";
import { isInboundSenderAuthenticated } from "./sender-authentication";
import { lookupUserByEmail } from "./users";

export { interpretClarificationReply };

let botInstance: Chat<{ resend: ReturnType<typeof createResendAdapter> }, EmailBotState> | null =
  null;
let botQueue: EmailAgentTaskQueue | null = null;

const logger = createLogger("email-bot");

export type EmailHandlerDependencies = {
  queue: EmailAgentTaskQueue;
  lookupUserByEmail: typeof lookupUserByEmail;
  resolveInboundEmailOrganization: typeof resolveInboundEmailOrganization;
  interpretEmailRequest: typeof interpretEmailRequest;
  interpretClarificationReply: typeof interpretClarificationReply;
  fetchAttachmentDownloadUrls: typeof fetchAttachmentDownloadUrls;
  handleImageAttachment: typeof handleImageAttachment;
  createTranslationJob: typeof createEmailTranslationJob;
  setTranslationJobWorkflowRun: typeof setEmailTranslationJobWorkflowRun;
  failTranslationJobBeforeRun: typeof failEmailTranslationJobBeforeRun;
  trackConversation?: {
    create: typeof createInteraction;
    addMessage: typeof addInteractionMessage;
    findBySourceThreadId: typeof findInteractionBySourceThreadId;
    linkJob: typeof linkJobToInteraction;
  };
};

const intentConfirmationThreshold = 0.85;
const maxProcessedKeys = 100;

function createRequestId(input: string) {
  return `eml_${createHash("sha256").update(input).digest("hex").slice(0, 16)}`;
}

type CreateEmailTranslationJobInput = {
  organizationId: string;
  conversationId?: string;
  requestId: string;
  subject: string;
  senderEmail: string;
  attachment: {
    id: string;
    filename: string;
    contentType: string;
    downloadUrl: string;
  };
  sourceLocale: string | null;
  targetLocale: string;
  instructions: string | null;
};

async function createEmailTranslationJob(input: CreateEmailTranslationJobInput) {
  const jobId = `job_${randomUUID()}`;
  const inputPayload = {
    source: "email_agent",
    requestId: input.requestId,
    subject: input.subject,
    senderEmail: input.senderEmail,
    sourceLocale: input.sourceLocale,
    targetLocales: [input.targetLocale],
    instructions: input.instructions,
    attachment: input.attachment,
  };

  const [job] = await db.transaction(async (tx) => {
    const [createdJob] = await insertJobs(tx, {
      values: {
        id: jobId,
        organizationId: input.organizationId,
        kind: "translation",
        status: "queued",
        inputPayload,
        interactionId: input.conversationId ?? null,
      },
      returning: "all",
    });

    await tx.insert(schema.translationJobDetails).values({
      jobId,
      type: "file",
    });

    const usageEventResult = await reserveUsageEvent({
      db: tx,
      organizationId: input.organizationId,
      featureId: usageFeatureIds.translationJobs,
      operationKey: `job:${jobId}:translation_jobs`,
      source: "email_translation_job_create",
      jobId,
      interactionId: input.conversationId ?? undefined,
      quantity: 1,
    });
    if (isErr(usageEventResult)) {
      throw new Error(formatUsageControlError(usageEventResult.error));
    }

    return [createdJob];
  });

  if (!job) {
    throw new Error("failed to create email translation job");
  }

  await enqueueJobCreatedActivity({
    actorCredentialId: null,
    actorKind: "agent",
    actorUserId: null,
    jobId: job.id,
    kind: job.kind,
    organizationId: job.organizationId,
    projectId: job.projectId,
    status: job.status,
  });

  return { jobId: job.id };
}

async function setEmailTranslationJobWorkflowRun(input: {
  organizationId: string;
  jobId: string;
  workflowRunId: string | null;
}) {
  await updateJobs(db, {
    set: { workflowRunId: input.workflowRunId },
    where: and(
      eq(schema.jobs.id, input.jobId),
      eq(schema.jobs.organizationId, input.organizationId),
    ),
  });
}

async function failEmailTranslationJobBeforeRun(input: {
  organizationId: string;
  jobId: string;
  reason: string;
}) {
  await updateJobs(db, {
    set: {
      status: "failed",
      lastError: input.reason,
      outcomePayload: {
        kind: "email_file_error",
        message: input.reason,
      },
      completedAt: new Date(),
    },
    where: and(
      eq(schema.jobs.id, input.jobId),
      eq(schema.jobs.organizationId, input.organizationId),
    ),
  });

  await enqueueJobFailedActivity({
    actorCredentialId: null,
    actorKind: "agent",
    actorUserId: null,
    errorCode: "email_file_error",
    jobId: input.jobId,
    kind: "translation",
    organizationId: input.organizationId,
    status: "failed",
  });
}

function createEmailAgentTaskKey(input: {
  kind: EmailAgentTask["kind"];
  emailId: string;
  attachmentId: string;
  sourceLocale: string | null;
  targetLocale: string;
  instructions: string | null;
}) {
  return [
    input.kind,
    input.emailId,
    input.attachmentId,
    (input.sourceLocale ?? "auto").toLowerCase(),
    input.targetLocale.toLowerCase(),
    (input.instructions?.trim() || "default").toLowerCase(),
  ].join(":");
}

function attachmentName(att: { filename: string | null; id: string }) {
  return att.filename ?? `attachment-${att.id}`;
}

function formatPendingAttachmentList(pending: PendingEmailAgentTask) {
  const fileLines = pending.attachments.map((att) => `- ${attachmentName(att)}`);
  const imageLines =
    pending.imageAttachments?.map((att, index) => `- ${att.filename ?? `image-${index + 1}`}`) ??
    [];
  return [...imageLines, ...fileLines].join("\n");
}

function isAffirmative(text: string) {
  return /^(yes|y|confirm|confirmed|correct|go ahead|start|proceed|ok|okay)\.?$/i.test(text.trim());
}

function buildSupportedRequestHelp() {
  return [
    "I'm here to help with translations. Just send one or more supported files and let me know the languages in the subject or body.",
    "",
    "Examples:",
    "- Translate from en-US to fr-FR",
    "- Source: English, target: Japanese",
    "- en to pt-BR, keep the tone casual",
    "",
    "Supported files include documents, spreadsheets, JSON, or text files.",
    "",
    "Hyperlocalise Agent",
  ].join("\n");
}

function buildUnsupportedCapabilityMessage(intent: EmailRequestIntent) {
  const label =
    intent.kind === "check"
      ? "localization checks"
      : intent.kind === "keyword_research"
        ? "localized keyword research"
        : "that request";

  return [
    `I can't handle ${label} by email yet.`,
    "",
    "For now, this inbox can translate supported files and localize images when you include a target language.",
    "",
    "Hyperlocalise Agent",
  ].join("\n");
}

function buildImageStateLostMessage(pending: PendingEmailAgentTask) {
  return [
    "I couldn't recover the image attachment after confirmation, so I can't localize that image from this reply.",
    "",
    "Please resend the image with the target language if you still need the image localized.",
    "",
    "Hyperlocalise Agent",
    `Request ID: ${pending.requestId}`,
  ].join("\n");
}

function buildClarificationMessage(pending: PendingEmailAgentTask) {
  const missing = [pending.targetLocale ? null : "target language"].filter(Boolean);

  return [
    `Thanks for sending ${pending.attachments.length === 1 ? "that file" : "those files"}. Before I can start, could you let me know the ${missing.join(" and ")}?`,
    "",
    "Files:",
    formatPendingAttachmentList(pending),
    "",
    "Just reply with something like:",
    "- Target: Vietnamese",
    "- English to Vietnamese",
    "- source: en-US, target: vi-VN",
    "",
    "Hyperlocalise Agent",
    `Request ID: ${pending.requestId}`,
  ].join("\n");
}

function buildConfirmationMessage(pending: PendingEmailAgentTask) {
  return [
    'I think I understood your request. Please reply "yes" to start, or send corrected locales if anything looks off.',
    "",
    "Files:",
    formatPendingAttachmentList(pending),
    "",
    pending.sourceLocale ? `Source: ${pending.sourceLocale}` : "Source: auto-detect",
    `Target: ${pending.targetLocale}`,
    pending.instructions ? `Instructions: ${pending.instructions}` : null,
    "",
    "Hyperlocalise Agent",
    `Request ID: ${pending.requestId}`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function buildIntakeReceipt(input: {
  pending: PendingEmailAgentTask;
  skippedDuplicateCount: number;
}) {
  const lines = [
    `Thanks. I've queued ${input.pending.attachments.length === 1 ? "the file" : "the files"} for translation into ${input.pending.targetLocale}. You should receive the finished ${input.pending.attachments.length === 1 ? "file" : "files"} in this thread shortly, usually within a minute or two.`,
    "",
    "Files:",
    formatPendingAttachmentList(input.pending),
    "",
    input.pending.sourceLocale ? `Source: ${input.pending.sourceLocale}` : "Source: auto-detect",
    `Target: ${input.pending.targetLocale}`,
    input.pending.instructions ? `Instructions applied: ${input.pending.instructions}` : null,
    input.skippedDuplicateCount > 0
      ? `I skipped ${input.skippedDuplicateCount} duplicate file request${input.skippedDuplicateCount === 1 ? "" : "s"} that were already in progress.`
      : null,
    "",
    "Hyperlocalise Agent",
    `Request ID: ${input.pending.requestId}`,
  ];

  return lines.filter((line): line is string => line !== null).join("\n");
}

function buildImageFailureMessage(imageName: string | null | undefined) {
  return [
    `Sorry, I couldn't localize ${imageName ?? "your image"}.`,
    "",
    "Could you send it again? If it fails a second time, try another image file.",
    "",
    "Hyperlocalise Agent",
  ].join("\n");
}

function buildUnexpectedFailureMessage() {
  return [
    "Sorry, something went wrong on our end and I couldn't finish this request.",
    "",
    "Could you send it again in a few minutes?",
    "",
    "Hyperlocalise Agent",
  ].join("\n");
}

/** Localizes each image. When one fails the sender is told, and the others still go on. */
async function localizeImages(input: {
  thread: Thread<EmailBotState>;
  messageText: string;
  images: Message["attachments"];
  raw: Pick<RawEmailMessage, "emailId" | "subject" | "messageId">;
  intent: EmailRequestIntent;
  organizationId: string;
  conversationId?: string;
  handleImageAttachment: typeof handleImageAttachment;
}) {
  const { thread, images, raw, intent, organizationId, conversationId } = input;
  for (const image of images) {
    try {
      await input.handleImageAttachment(thread, { text: input.messageText }, image, raw, intent, {
        organizationId,
        interactionId: conversationId,
      });
    } catch (error) {
      logger.error(
        { thread: thread.id, error: error instanceof Error ? error.message : String(error) },
        "image localization failed",
      );
      await thread.post(buildImageFailureMessage(image.name));
    }
  }
}

/** The images of a request that waited for an answer, which Resend still holds. */
async function fetchPendingImages(
  pending: PendingEmailAgentTask,
  fetchDownloadUrls: typeof fetchAttachmentDownloadUrls,
): Promise<Message["attachments"] | null> {
  try {
    const files = await fetchDownloadUrls(pending.emailId, pending.imageAttachments ?? []);
    return files.map(({ filename, contentType, downloadUrl }) => ({
      type: "image" as const,
      name: filename,
      mimeType: contentType,
      fetchData: async () => {
        const response = await fetch(downloadUrl, { redirect: "error" });
        if (!response.ok) {
          throw new Error(`Failed to download attachment: ${response.status}`);
        }
        return Buffer.from(await response.arrayBuffer());
      },
    }));
  } catch (error) {
    logger.warn(
      { req: pending.requestId, error: error instanceof Error ? error.message : String(error) },
      "pending images could not be fetched again",
    );
    return null;
  }
}

async function enqueuePendingTranslation(input: {
  thread: Thread<EmailBotState>;
  queue: EmailAgentTaskQueue;
  fetchAttachmentDownloadUrls: typeof fetchAttachmentDownloadUrls;
  handleImageAttachment: typeof handleImageAttachment;
  pending: PendingEmailAgentTask;
  organizationId?: string;
  conversationId?: string;
  createTranslationJob: typeof createEmailTranslationJob;
  setTranslationJobWorkflowRun: typeof setEmailTranslationJobWorkflowRun;
  failTranslationJobBeforeRun: typeof failEmailTranslationJobBeforeRun;
}) {
  const {
    thread,
    queue,
    fetchAttachmentDownloadUrls,
    handleImageAttachment,
    pending,
    organizationId,
    conversationId,
    createTranslationJob,
    setTranslationJobWorkflowRun,
    failTranslationJobBeforeRun,
  } = input;
  const log = logger.child({ req: pending.requestId });
  log.info(
    {
      attachmentCount: pending.attachments.length,
      sourceLocale: pending.sourceLocale,
      targetLocale: pending.targetLocale,
    },
    "enqueueing pending translation",
  );

  if (!organizationId) {
    log.error("missing organization for pending translation");
    await thread.post(
      [
        "This inbound email address isn't active for one of your organizations.",
        "",
        "Please use the active email address shown in Hyperlocalise, or ask an admin to enable the email agent.",
        "",
        "Hyperlocalise Agent",
        `Request ID: ${pending.requestId}`,
      ].join("\n"),
    );
    return;
  }

  if (!pending.targetLocale) {
    log.info("missing target locale, requesting clarification");
    await thread.post(buildClarificationMessage(pending));
    await thread.setState({ pendingEmailAgentTask: pending });
    return;
  }

  let pendingForReceipt = pending;
  if (pending.imageAttachments && pending.imageAttachments.length > 0) {
    log.info({ count: pending.imageAttachments.length }, "handling pending image attachments");
    const images = await fetchPendingImages(pending, fetchAttachmentDownloadUrls);
    if (images) {
      await localizeImages({
        thread,
        messageText: pending.imageMessageText ?? "",
        images,
        raw: {
          emailId: pending.emailId,
          messageId: pending.originalMessageId,
          subject: pending.subject,
        },
        intent: {
          kind: "translate",
          sourceLocale: pending.sourceLocale,
          targetLocale: pending.targetLocale,
          instructions: pending.instructions,
          confidence: 1,
          missingFields: [],
        },
        organizationId,
        conversationId,
        handleImageAttachment,
      });
    } else {
      await thread.post(buildImageStateLostMessage(pending));
    }
    // The images are done, so the receipt below is about the files only.
    pendingForReceipt = { ...pending, imageAttachments: undefined };
  }

  let attachmentUrls: Awaited<ReturnType<typeof fetchAttachmentDownloadUrls>> = [];
  try {
    attachmentUrls = await fetchAttachmentDownloadUrls(pending.emailId, pending.attachments);
  } catch (error) {
    log.error(
      { error: error instanceof Error ? error.message : String(error) },
      "failed to retrieve attachment URLs",
    );
  }
  if (attachmentUrls.length === 0) {
    await thread.post(
      [
        `Sorry, I couldn't retrieve the attachments for this request. This sometimes happens when the file is too large or the download link expired.`,
        "",
        "Could you resend the file and try again?",
        "",
        "Hyperlocalise Agent",
        `Request ID: ${pending.requestId}`,
      ].join("\n"),
    );
    // The files sent again are a new request, not more files for this one.
    await thread.setState({ pendingEmailAgentTask: undefined });
    return;
  }

  const state = await thread.state;
  const processedKeys = new Set(state?.processedEmailAgentTaskKeys ?? []);
  const nextProcessedKeys = [...processedKeys];
  const queuedTasks: Array<{ task: EmailAgentTask; jobId: string }> = [];
  let skippedDuplicateCount = 0;

  for (const att of attachmentUrls) {
    const key = createEmailAgentTaskKey({
      kind: pending.kind,
      emailId: pending.emailId,
      attachmentId: att.id,
      sourceLocale: pending.sourceLocale,
      targetLocale: pending.targetLocale,
      instructions: pending.instructions,
    });

    if (processedKeys.has(key)) {
      log.info({ attachmentId: att.id }, "skipping duplicate translation");
      skippedDuplicateCount += 1;
      continue;
    }

    processedKeys.add(key);
    nextProcessedKeys.push(key);
    const { jobId } = await createTranslationJob({
      organizationId,
      conversationId,
      requestId: pending.requestId,
      subject: pending.subject,
      senderEmail: pending.senderEmail,
      attachment: {
        id: att.id,
        filename: att.filename,
        contentType: att.contentType,
        downloadUrl: att.downloadUrl,
      },
      sourceLocale: pending.sourceLocale,
      targetLocale: pending.targetLocale,
      instructions: pending.instructions,
    });

    queuedTasks.push({
      jobId,
      task: {
        kind: "translate",
        jobId,
        requestId: pending.requestId,
        senderEmail: pending.senderEmail,
        subject: pending.subject,
        originalMessageId: pending.originalMessageId,
        inboundEmailAddress: pending.inboundEmailAddress,
        inputs: {
          attachments: [
            {
              id: att.id,
              filename: att.filename,
              contentType: att.contentType,
              downloadUrl: att.downloadUrl,
            },
          ],
        },
        parameters: {
          translate: {
            sourceLocale: pending.sourceLocale,
            targetLocale: pending.targetLocale,
            instructions: pending.instructions,
          },
        },
        replyPolicy: {
          type: "threaded_email",
        },
      },
    });
  }

  if (queuedTasks.length === 0) {
    log.info("all attachments were duplicates");
    await thread.post(
      [
        "I already accepted this translation request, so I didn't start it again.",
        "",
        "If you meant to send a different file or change the language, just reply with the new details.",
        "",
        "Hyperlocalise Agent",
        `Request ID: ${pending.requestId}`,
      ].join("\n"),
    );
    await thread.setState({ pendingEmailAgentTask: undefined });
    return;
  }

  for (const [index, { task, jobId }] of queuedTasks.entries()) {
    let result: { ids: string[] };
    try {
      result = await queue.enqueue(task);
    } catch (error) {
      // Neither this job nor the ones after it will run.
      for (const { jobId: failedJobId } of queuedTasks.slice(index)) {
        await failTranslationJobBeforeRun({
          organizationId,
          jobId: failedJobId,
          reason: error instanceof Error ? error.message : "email translation queue unavailable",
        });
      }
      throw error;
    }
    if (result.ids.length > 0) {
      await setTranslationJobWorkflowRun({
        organizationId,
        jobId,
        workflowRunId: result.ids[0] ?? null,
      });
    }
  }

  log.info({ taskCount: queuedTasks.length, skippedDuplicateCount }, "email agent tasks enqueued");

  await thread.setState({
    lastEmailEvent: {
      senderEmail: pending.senderEmail,
      subject: pending.subject,
      originalMessageId: pending.originalMessageId,
    },
    pendingEmailAgentTask: undefined,
    processedEmailAgentTaskKeys: nextProcessedKeys.slice(-maxProcessedKeys),
  });

  await thread.post(buildIntakeReceipt({ pending: pendingForReceipt, skippedDuplicateCount }));
}

function createPendingRequest(input: {
  senderEmail: string;
  raw: RawEmailMessage;
  inboundEmailAddress: string;
  attachments: EmailAttachment[];
  imageAttachments?: EmailAttachment[];
  imageMessageText?: string;
  intent: EmailRequestIntent;
}) {
  const subject = input.raw.subject ?? "";
  const emailId = input.raw.emailId ?? "";
  const originalMessageId = input.raw.messageId ?? "";

  return {
    kind: "translate",
    requestId: createRequestId(`${emailId}:${originalMessageId}:${subject}`),
    senderEmail: input.senderEmail,
    subject,
    originalMessageId,
    emailId,
    inboundEmailAddress: input.inboundEmailAddress,
    attachments: input.attachments,
    imageAttachments: input.imageAttachments,
    imageMessageText: input.imageMessageText,
    sourceLocale: input.intent.sourceLocale,
    targetLocale: input.intent.targetLocale,
    instructions: input.intent.instructions,
  } satisfies PendingEmailAgentTask;
}

async function handlePendingClarification(input: {
  thread: Thread<EmailBotState>;
  message: Message;
  pending: PendingEmailAgentTask;
  dependencies: EmailHandlerDependencies;
  organizationId: string;
  conversationId?: string;
}) {
  const { thread, message, pending, dependencies, organizationId, conversationId } = input;
  const log = logger.child({ req: pending.requestId });
  log.info("handling pending clarification");

  if (isAffirmative(message.text) && pending.targetLocale) {
    log.info("affirmative response, proceeding with translation");
    await enqueuePendingTranslation({
      thread,
      queue: dependencies.queue,
      fetchAttachmentDownloadUrls: dependencies.fetchAttachmentDownloadUrls,
      handleImageAttachment: dependencies.handleImageAttachment,
      pending,
      organizationId,
      conversationId,
      createTranslationJob: dependencies.createTranslationJob,
      setTranslationJobWorkflowRun: dependencies.setTranslationJobWorkflowRun,
      failTranslationJobBeforeRun: dependencies.failTranslationJobBeforeRun,
    });
    return;
  }

  const intent = await dependencies.interpretClarificationReply({
    text: message.text,
    organizationId,
  });
  log.info(
    {
      confidence: intent.confidence,
      missingFields: intent.missingFields,
    },
    "clarification intent interpreted",
  );

  const nextPending = {
    ...pending,
    sourceLocale: intent.sourceLocale ?? pending.sourceLocale,
    targetLocale: intent.targetLocale ?? pending.targetLocale,
    instructions: intent.instructions ?? pending.instructions,
  };

  if (!nextPending.targetLocale) {
    log.info("still missing target locale after clarification");
    await thread.post(buildClarificationMessage(nextPending));
    await thread.setState({ pendingEmailAgentTask: nextPending });
    return;
  }

  if (intent.confidence < intentConfirmationThreshold && !isAffirmative(message.text)) {
    log.info(
      { confidence: intent.confidence },
      "low confidence after clarification, requesting confirmation",
    );
    await thread.post(buildConfirmationMessage(nextPending));
    await thread.setState({ pendingEmailAgentTask: nextPending });
    return;
  }

  await enqueuePendingTranslation({
    thread,
    queue: dependencies.queue,
    fetchAttachmentDownloadUrls: dependencies.fetchAttachmentDownloadUrls,
    handleImageAttachment: dependencies.handleImageAttachment,
    pending: nextPending,
    organizationId,
    conversationId,
    createTranslationJob: dependencies.createTranslationJob,
    setTranslationJobWorkflowRun: dependencies.setTranslationJobWorkflowRun,
    failTranslationJobBeforeRun: dependencies.failTranslationJobBeforeRun,
  });
}

export function createEmailHandler(dependencies: EmailHandlerDependencies) {
  return async function handleEmail(thread: Thread<EmailBotState>, message: Message) {
    const senderEmail = message.author.userId;
    const raw = message.raw as RawEmailMessage;
    const log = logger.child({ thread: thread.id });
    log.info(
      {
        messageId: raw.messageId,
        attachmentCount: raw.attachments?.length ?? 0,
      },
      "handling email",
    );

    try {
      const user = await dependencies.lookupUserByEmail(senderEmail);

      if (
        user &&
        !isInboundSenderAuthenticated({
          claimedFromEmail: senderEmail,
          headers: raw.headers,
        })
      ) {
        log.warn("inbound email failed sender authentication");
        await thread.post(
          [
            "We could not verify that this message was sent from your mailbox.",
            "",
            "Please send from an address that passes SPF, DKIM, or DMARC for your domain, or reply in an existing thread you started from your workspace email.",
            "",
            "Hyperlocalise Agent",
          ].join("\n"),
        );
        return;
      }

      if (!user) {
        log.warn("unknown sender");
        await thread.post(
          [
            "This inbox only accepts requests from members of the Hyperlocalise workspace that owns it.",
            "",
            "If you already have an account, try sending from your workspace email address, or ask an admin to invite you.",
            "",
            "Hyperlocalise Agent",
          ].join("\n"),
        );
        return;
      }

      const state = await thread.state;
      let pending = state?.pendingEmailAgentTask;
      const attachments = raw.attachments ?? [];

      if (pending && pending.senderEmail === senderEmail) {
        if (attachments.length > 0) {
          const fileAttachments = attachments.filter(
            (att) => !att.contentType.startsWith("image/"),
          );
          if (fileAttachments.length > 0) {
            log.info(
              { newAttachmentCount: fileAttachments.length },
              "merging new attachments into pending clarification",
            );
            pending = {
              ...pending,
              attachments: [
                ...pending.attachments,
                // Resend keeps them with this email, not with the one that started the request.
                ...fileAttachments.map((att) => ({ ...att, emailId: raw.emailId })),
              ],
            };
          }
        }
        // Conversation tracking for pending clarification
        let conversationId: string | undefined;
        let conversationOrganizationId: string | undefined;
        try {
          const organization = await dependencies.resolveInboundEmailOrganization({
            senderUserId: user.id,
            recipientAddresses: raw.to ?? [],
          });
          if (organization) {
            conversationOrganizationId = organization.id;
          }
        } catch (resolveError) {
          log.error(
            { error: resolveError instanceof Error ? resolveError.message : String(resolveError) },
            "failed to resolve organization for pending clarification",
          );
        }

        const track = dependencies.trackConversation;
        if (track && conversationOrganizationId) {
          try {
            const existing = await track.findBySourceThreadId({
              organizationId: conversationOrganizationId,
              source: "email_agent",
              sourceThreadId: thread.id,
            });
            if (existing) {
              conversationId = existing.id;
              await track.addMessage({
                interactionId: conversationId,
                senderType: "user",
                text: message.text,
                senderEmail,
              });
            }
          } catch (trackError) {
            log.error(
              { error: trackError instanceof Error ? trackError.message : String(trackError) },
              "conversation tracking failed",
            );
          }
        }

        if (track && conversationId) {
          wrapThreadPostForInteraction(thread, conversationId, track.addMessage);
        }

        if (!conversationOrganizationId) {
          log.warn("no organization found for pending clarification");
          await thread.post(
            [
              "This inbound email address isn't active for one of your organizations.",
              "",
              "Please use the active email address shown in Hyperlocalise, or ask an admin to enable the email agent.",
              "",
              "Hyperlocalise Agent",
            ].join("\n"),
          );
          return;
        }

        const pendingAiFeatures = await ensureAiFeaturesAllowed({
          organizationId: conversationOrganizationId,
          projectId: null,
        });
        if (!pendingAiFeatures.ok) {
          await thread.post(
            [formatAiFeaturesRefusal(pendingAiFeatures.error), "", "Hyperlocalise Agent"].join(
              "\n",
            ),
          );
          return;
        }

        log.info("resuming pending clarification");
        await handlePendingClarification({
          thread,
          message,
          pending,
          dependencies,
          organizationId: conversationOrganizationId,
          conversationId,
        });
        return;
      }

      const organization = await dependencies.resolveInboundEmailOrganization({
        senderUserId: user.id,
        recipientAddresses: raw.to ?? [],
      });

      if (!organization) {
        log.warn("no organization found");
        await thread.post(
          [
            "This inbound email address isn't active for one of your organizations.",
            "",
            "Please use the active email address shown in Hyperlocalise, or ask an admin to enable the email agent.",
            "",
            "Hyperlocalise Agent",
          ].join("\n"),
        );
        return;
      }

      const aiFeatures = await ensureAiFeaturesAllowed({
        organizationId: organization.id,
        projectId: null,
      });
      if (!aiFeatures.ok) {
        await thread.post(
          [formatAiFeaturesRefusal(aiFeatures.error), "", "Hyperlocalise Agent"].join("\n"),
        );
        return;
      }

      // Conversation tracking
      let conversationId: string | undefined;
      const track = dependencies.trackConversation;
      if (track) {
        try {
          const existing = await track.findBySourceThreadId({
            organizationId: organization.id,
            source: "email_agent",
            sourceThreadId: thread.id,
          });
          if (existing) {
            conversationId = existing.id;
          } else {
            const created = await track.create({
              organizationId: organization.id,
              source: "email_agent",
              title: raw.subject ?? "Email request",
              sourceThreadId: thread.id,
            });
            conversationId = created.id;
          }
          await track.addMessage({
            interactionId: conversationId,
            senderType: "user",
            text: message.text,
            senderEmail,
          });
        } catch (trackError) {
          log.error(
            { error: trackError instanceof Error ? trackError.message : String(trackError) },
            "conversation tracking failed",
          );
        }
      }

      if (track && conversationId) {
        wrapThreadPostForInteraction(thread, conversationId, track.addMessage);
      }

      const intent = await dependencies.interpretEmailRequest({
        subject: raw.subject ?? "",
        text: message.text,
        organizationId: organization.id,
      });
      log.info(
        {
          kind: intent.kind,
          confidence: intent.confidence,
          missingFields: intent.missingFields,
        },
        "intent interpreted",
      );

      if (intent.kind !== "translate") {
        log.info({ kind: intent.kind }, "unsupported email agent task kind");
        await thread.post(buildUnsupportedCapabilityMessage(intent));
        return;
      }

      if (attachments.length === 0) {
        log.info("no attachments, sending help");
        await thread.post(buildSupportedRequestHelp());
        return;
      }

      if (!raw.emailId || !raw.messageId) {
        log.error({ messageId: raw.messageId }, "missing email metadata");
        await thread.post(
          [
            "Sorry, I couldn't process this email because some technical metadata was missing.",
            "",
            "Please resend the request. If this keeps happening, contact support and include the original message.",
            "",
            "Hyperlocalise Agent",
          ].join("\n"),
        );
        return;
      }

      const imageAttachments = message.attachments.filter((att) => att.type === "image");
      const fileAttachments = attachments.filter((att) => !att.contentType.startsWith("image/"));
      const rawImageAttachments = attachments.filter((att) => att.contentType.startsWith("image/"));
      if (imageAttachments.length === 0 && fileAttachments.length === 0) {
        log.info("no supported attachments found");
        return;
      }

      if (imageAttachments.length > 0) {
        if (!intent.targetLocale) {
          log.info("missing target locale for image localization");
          if (fileAttachments.length > 0) {
            const pendingRequest = createPendingRequest({
              senderEmail,
              raw,
              inboundEmailAddress: organization.inboundEmailAddress,
              attachments: fileAttachments,
              imageAttachments: rawImageAttachments,
              imageMessageText: message.text,
              intent,
            });
            await thread.post(buildClarificationMessage(pendingRequest));
            await thread.setState({ pendingEmailAgentTask: pendingRequest });
            return;
          }

          await thread.post(
            [
              "I received your image, but I need the target language before I can localize it.",
              "",
              "Please resend the image with a target language. For example:",
              "- Target: Japanese",
              "- English to Vietnamese",
              "",
              "Hyperlocalise Agent",
            ].join("\n"),
          );
          return;
        } else if (intent.confidence < intentConfirmationThreshold) {
          log.info(
            { confidence: intent.confidence },
            "low confidence for image localization, requesting resend with clearer intent",
          );
          if (fileAttachments.length === 0) {
            await thread.post(
              [
                "I received your image, but I'm not quite sure about the localization request.",
                "",
                "Please resend it with the target language and any specific instructions you have in mind.",
                "",
                "Hyperlocalise Agent",
              ].join("\n"),
            );
            return;
          }
        } else {
          log.info({ count: imageAttachments.length }, "handling image attachments");
          await localizeImages({
            thread,
            messageText: message.text,
            images: imageAttachments,
            raw,
            intent,
            organizationId: organization.id,
            conversationId,
            handleImageAttachment: dependencies.handleImageAttachment,
          });
        }
      }

      if (fileAttachments.length === 0) {
        log.info("no file attachments after filtering images");
        return;
      }

      const imagesWait =
        rawImageAttachments.length > 0 &&
        (!intent.targetLocale || intent.confidence < intentConfirmationThreshold);
      const pendingRequest = createPendingRequest({
        senderEmail,
        raw,
        inboundEmailAddress: organization.inboundEmailAddress,
        attachments: fileAttachments,
        imageAttachments: imagesWait ? rawImageAttachments : undefined,
        imageMessageText: imagesWait ? message.text : undefined,
        intent,
      });

      if (!pendingRequest.targetLocale) {
        log.info("missing target locale, requesting clarification");
        await thread.post(buildClarificationMessage(pendingRequest));
        await thread.setState({ pendingEmailAgentTask: pendingRequest });
        return;
      }

      if (intent.confidence < intentConfirmationThreshold) {
        log.info({ confidence: intent.confidence }, "low confidence, requesting confirmation");
        await thread.post(buildConfirmationMessage(pendingRequest));
        await thread.setState({ pendingEmailAgentTask: pendingRequest });
        return;
      }

      await enqueuePendingTranslation({
        thread,
        queue: dependencies.queue,
        fetchAttachmentDownloadUrls: dependencies.fetchAttachmentDownloadUrls,
        handleImageAttachment: dependencies.handleImageAttachment,
        pending: pendingRequest,
        organizationId: organization.id,
        conversationId,
        createTranslationJob: dependencies.createTranslationJob,
        setTranslationJobWorkflowRun: dependencies.setTranslationJobWorkflowRun,
        failTranslationJobBeforeRun: dependencies.failTranslationJobBeforeRun,
      });
    } catch (error) {
      log.error(
        { error: error instanceof Error ? error.message : String(error) },
        "unhandled error in email handler",
      );
      try {
        await thread.post(buildUnexpectedFailureMessage());
      } catch {
        // The sender can't be reached either. Keep the original error.
      }
      throw error;
    }
  };
}

export async function getEmailBot(options?: { emailAgentTaskQueue?: EmailAgentTaskQueue }) {
  if (botInstance) {
    return botInstance;
  }

  botQueue = options?.emailAgentTaskQueue ?? createEmailAgentTaskQueue();
  const handleEmail = createEmailHandler({
    queue: botQueue,
    lookupUserByEmail,
    resolveInboundEmailOrganization,
    interpretEmailRequest,
    interpretClarificationReply,
    fetchAttachmentDownloadUrls,
    handleImageAttachment,
    createTranslationJob: createEmailTranslationJob,
    setTranslationJobWorkflowRun: setEmailTranslationJobWorkflowRun,
    failTranslationJobBeforeRun: failEmailTranslationJobBeforeRun,
    trackConversation: {
      create: createInteraction,
      addMessage: addInteractionMessage,
      findBySourceThreadId: findInteractionBySourceThreadId,
      linkJob: linkJobToInteraction,
    },
  });

  if (!env.RESEND_API_KEY || !env.RESEND_WEBHOOK_SECRET || !env.RESEND_FROM_ADDRESS) {
    throw new Error("missing Resend email bot configuration");
  }

  botInstance = new Chat({
    adapters: {
      resend: createResendAdapter({
        apiKey: env.RESEND_API_KEY,
        webhookSecret: env.RESEND_WEBHOOK_SECRET,
        fromAddress: env.RESEND_FROM_ADDRESS,
        fromName: env.RESEND_FROM_NAME ?? "Hyperlocalise",
        userName: "hyperlocalise",
        logger: createChatLogger("resend"),
      }),
    },
    logger: createChatLogger("chat"),
    state: createChatStateAdapter(),
    userName: "hyperlocalise",
  });

  botInstance.onNewMention(async (thread, message) => {
    await thread.subscribe();
    await handleEmail(thread, message);
  });

  botInstance.onSubscribedMessage(async (thread, message) => {
    await handleEmail(thread, message);
  });

  return botInstance;
}
