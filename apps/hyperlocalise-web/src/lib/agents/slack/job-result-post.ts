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
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  postSlackChannelMessage,
  type SlackOutboundFile,
} from "@/lib/agents/slack/post-channel-message";
import { SlackNotConnectedError } from "@/lib/agents/slack/slack-not-connected-error";
import {
  SLACK_DOTS,
  slackFacts,
  slackLanguage,
  type SlackTone,
} from "@/lib/agents/slack/slack-look";
import { parseSlackThreadId } from "@/lib/agents/slack/slack-thread";
import { addInteractionMessage } from "@/lib/conversations/interactions";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { getStoredFileContent, getStoredFileForJobScope } from "@/lib/file-storage/records";
import { storedFileAppUrl } from "@/lib/file-storage/stored-file-app-path";
import type { JobChangeEventRecord } from "@/lib/job-change-events/job-change-events-contract";
import { createLogger } from "@/lib/log";
import {
  loadProjectDeliveryRequirement,
  requiresApproval,
} from "@/lib/projects/delivery/delivery-requirement";

const logger = createLogger("slack-job-result");

/** Follow-up jobs of follow-up jobs are rare: a job tries its failed languages again a few times. */
const MAX_PARENT_JOBS = 5;
const MAX_FILES = 10;
/** Held in memory while they are uploaded, so the rest are linked instead. */
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
/** Slack refuses a message over 12,000 characters of Markdown. */
const MAX_TRANSLATIONS_LENGTH = 8_000;

/** Slack's refusals that trying again will not change. */
const PERMANENT_SLACK_ERRORS = new Set([
  "account_inactive",
  "channel_not_found",
  "invalid_auth",
  "is_archived",
  "missing_scope",
  "not_in_channel",
  "restricted_action",
  "token_expired",
  "token_revoked",
]);

const outcomeSchema = z.object({
  outputFiles: z
    .array(z.object({ fileId: z.string(), locale: z.string(), filename: z.string() }))
    .catch([]),
  translations: z.array(z.object({ locale: z.string(), text: z.string() })).catch([]),
  failedLocales: z.array(z.string()).catch([]),
  followUpJobId: z.string().optional().catch(undefined),
});

const inputSchema = z.object({
  sourceFileId: z.string().optional().catch(undefined),
  metadata: z
    .object({ parentJobId: z.string().optional().catch(undefined) })
    .optional()
    .catch(undefined),
});

type Outcome = z.infer<typeof outcomeSchema>;
type OutputFile = Outcome["outputFiles"][number];
type Job = typeof schema.jobs.$inferSelect;
type StoredFile = NonNullable<Awaited<ReturnType<typeof getStoredFileForJobScope>>>;
type LoadedFile = { stored: StoredFile; content: Buffer; locale: string };

export type SlackJobResultPost = "posted" | "skipped";

async function loadJob(organizationId: string, jobId: string): Promise<Job | null> {
  const [job] = await db
    .select()
    .from(schema.jobs)
    .where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.organizationId, organizationId)))
    .limit(1);
  return job ?? null;
}

/**
 * The Slack conversation the job was asked for in. The job that tries failed languages again is
 * not tied to a conversation itself, only to the job before it.
 */
async function findSlackInteraction(job: Job) {
  let current: Job | null = job;
  for (let step = 0; current && !current.interactionId && step < MAX_PARENT_JOBS; step += 1) {
    const parentJobId: string | undefined = inputSchema.safeParse(current.inputPayload).data
      ?.metadata?.parentJobId;
    current = parentJobId ? await loadJob(job.organizationId, parentJobId) : null;
  }
  if (!current?.interactionId) return null;

  const [interaction] = await db
    .select({
      id: schema.interactions.id,
      source: schema.interactions.source,
      sourceThreadId: schema.interactions.sourceThreadId,
      organizationSlug: schema.organizations.slug,
    })
    .from(schema.interactions)
    .innerJoin(
      schema.organizations,
      eq(schema.interactions.organizationId, schema.organizations.id),
    )
    .where(
      and(
        eq(schema.interactions.id, current.interactionId),
        eq(schema.interactions.organizationId, job.organizationId),
      ),
    )
    .limit(1);
  return interaction?.source === "slack_agent" ? interaction : null;
}

/** The files the thread has already been given: a job's outcome repeats those of earlier runs. */
async function postedFileIds(interactionId: string): Promise<Set<string>> {
  const messages = await db
    .select({ attachments: schema.interactionMessages.attachments })
    .from(schema.interactionMessages)
    .where(
      and(
        eq(schema.interactionMessages.interactionId, interactionId),
        eq(schema.interactionMessages.senderType, "agent"),
      ),
    );
  return new Set(messages.flatMap(({ attachments }) => (attachments ?? []).map(({ id }) => id)));
}

function code(value: string) {
  return `\`${value.replaceAll("`", "'")}\``;
}

function languages(locales: readonly string[]) {
  return slackFacts([...new Set(locales)].map((locale) => slackLanguage(locale)));
}

/** "🟢 **Translated:** `home.json`", with the languages on the next line. */
function headline(tone: SlackTone, status: string, name: string | null, locales: string[] = []) {
  const line = `${SLACK_DOTS[tone]} ${name ? `**${status}:** ${code(name)}` : `**${status}**`}`;
  return locales.length > 0 ? `${line}\n${languages(locales)}` : line;
}

function jobUrl(organizationSlug: string | null, job: Job): string | null {
  if (!organizationSlug || !job.projectId || !env.HYPERLOCALISE_PUBLIC_APP_URL) return null;
  const base = env.HYPERLOCALISE_PUBLIC_APP_URL.replace(/\/$/, "");
  const path = [organizationSlug, "projects", job.projectId, "jobs", job.id].map(
    encodeURIComponent,
  );
  return `${base}/org/${path.join("/")}`;
}

/** Reads files up to the limits. Those left out stay in the app. */
async function loadFiles(job: Job, files: readonly OutputFile[]) {
  const loaded: LoadedFile[] = [];
  let totalBytes = 0;
  for (const file of files) {
    if (loaded.length >= MAX_FILES || !job.projectId) break;
    const scope = {
      fileId: file.fileId,
      organizationId: job.organizationId,
      projectId: job.projectId,
    };
    const stored = await getStoredFileForJobScope(scope);
    if (!stored || totalBytes + stored.byteSize > MAX_TOTAL_BYTES) continue;
    const { content } = await getStoredFileContent(scope);
    totalBytes += stored.byteSize;
    loaded.push({ stored, content, locale: file.locale });
  }
  return loaded;
}

function describeTranslations(translations: readonly { locale: string; text: string }[]) {
  const lines: string[] = [];
  let length = 0;
  for (const { locale, text } of translations) {
    const quoted = text.replaceAll("\n", "\n> ");
    length += quoted.length;
    if (length > MAX_TRANSLATIONS_LENGTH) break;
    lines.push(`${slackLanguage(locale)}\n> ${quoted}`);
  }
  return { lines, leftOut: translations.length - lines.length };
}

const TRYING_AGAIN = "I'm trying again and will post here.";

function describeFailedLocales({ failedLocales, followUpJobId }: Outcome) {
  if (failedLocales.length === 0) return null;
  return followUpJobId
    ? `${headline("amber", "Not finished yet", null, failedLocales)}\n${TRYING_AGAIN}`
    : headline("red", "Couldn't translate", null, failedLocales);
}

async function sourceFilename(job: Job): Promise<string | null> {
  const sourceFileId = inputSchema.safeParse(job.inputPayload).data?.sourceFileId;
  if (!sourceFileId || !job.projectId) return null;
  const source = await getStoredFileForJobScope({
    fileId: sourceFileId,
    organizationId: job.organizationId,
    projectId: job.projectId,
  });
  return source?.filename ?? null;
}

function isPermanentSlackError(error: unknown) {
  if (error instanceof SlackNotConnectedError) return true;
  const reason = (error as { data?: { error?: unknown } } | null)?.data?.error;
  return typeof reason === "string" && PERMANENT_SLACK_ERRORS.has(reason);
}

/**
 * Tells the Slack thread a translation job was asked for in that it is finished: the translated
 * files or text, or that it failed. Every way a job can finish writes a job change, so this is
 * the one place that posts.
 *
 * Throws when Slack may take the message later, so the change is dispatched again.
 */
export async function postJobResultToSlackThread(
  event: JobChangeEventRecord,
): Promise<SlackJobResultPost> {
  if (
    event.type !== "job.status_changed" ||
    event.kind !== "translation" ||
    (event.toStatus !== "succeeded" && event.toStatus !== "failed")
  ) {
    return "skipped";
  }

  const job = await loadJob(event.organizationId, event.jobId);
  // Started again since: the next change tells how that went.
  if (!job || job.status !== event.toStatus) return "skipped";
  // It never started. The bot's own answer said so.
  if (job.status === "failed" && !job.workflowRunId) return "skipped";

  const interaction = await findSlackInteraction(job);
  const thread = parseSlackThreadId(interaction?.sourceThreadId);
  if (!interaction || !thread) return "skipped";

  const outcome = outcomeSchema.parse(job.outcomePayload ?? {});
  const url = jobUrl(interaction.organizationSlug, job);
  const source = await sourceFilename(job);
  const lines: string[] = [];
  let files: LoadedFile[] = [];

  if (job.status === "failed") {
    const { failedLocales, followUpJobId } = outcome;
    lines.push(
      followUpJobId
        ? `${headline("amber", "Not finished yet", source, failedLocales)}\n${TRYING_AGAIN}`
        : headline("red", "Couldn't translate", source, failedLocales),
    );
    if (url && !followUpJobId) lines.push("Open the job to see why or to try again.");
  } else {
    const posted = await postedFileIds(interaction.id);
    const newFiles = outcome.outputFiles.filter(({ fileId }) => !posted.has(fileId));
    const failed = describeFailedLocales(outcome);
    if (newFiles.length === 0 && outcome.translations.length === 0 && !failed) return "skipped";

    const heldBack =
      job.projectId !== null &&
      requiresApproval(
        await loadProjectDeliveryRequirement({
          organizationId: job.organizationId,
          projectId: job.projectId,
        }),
      );
    if (heldBack) {
      const locales = [...newFiles, ...outcome.translations].map(({ locale }) => locale);
      if (locales.length > 0) {
        lines.push(
          `${headline("amber", "Waiting for approval", source, locales)}\nThis project only delivers approved translations, so please review it in Hyperlocalise first.`,
        );
      }
    } else {
      files = await loadFiles(job, newFiles);
      const translations = describeTranslations(outcome.translations);
      if (files.length > 0) {
        const locales = files.map(({ locale }) => locale);
        lines.push(headline("green", "Translated", source, locales));
      }
      if (translations.lines.length > 0) {
        if (files.length === 0) lines.push(headline("green", "Translated", source));
        lines.push(...translations.lines);
      }
      const leftOut = newFiles.length - files.length + translations.leftOut;
      if (leftOut > 0) {
        lines.push(
          leftOut === 1
            ? "1 translation didn't fit here. You'll find it in Hyperlocalise."
            : `${leftOut} translations didn't fit here. You'll find them in Hyperlocalise.`,
        );
      }
    }
    if (failed) lines.push(failed);
  }

  const text = lines.join("\n\n");
  try {
    await postSlackChannelMessage({
      organizationId: job.organizationId,
      ...thread,
      text,
      ...(url ? { button: { text: "Open the job", url } } : {}),
      files: files.map(({ stored, content }): SlackOutboundFile => ({
        data: content,
        filename: stored.filename,
        mimeType: stored.contentType,
      })),
    });
  } catch (error) {
    if (!isPermanentSlackError(error)) throw error;
    logger.warn(
      { jobId: job.id, interactionId: interaction.id },
      "job result not posted: the bot can no longer write in the Slack thread",
    );
    return "skipped";
  }

  // The thread has its answer. Failing here would send it again.
  try {
    await addInteractionMessage({
      interactionId: interaction.id,
      senderType: "agent",
      text: url ? `${text}\n\n[Open the job](${url})` : text,
      attachments: files.map(({ stored }) => ({
        id: stored.id,
        filename: stored.filename,
        contentType: stored.contentType,
        url: interaction.organizationSlug
          ? storedFileAppUrl(interaction.organizationSlug, stored.id)
          : "",
      })),
    });
  } catch (error) {
    logger.warn(
      {
        jobId: job.id,
        interactionId: interaction.id,
        error: error instanceof Error ? error.name : "unknown",
      },
      "job result posted to Slack but not recorded in the conversation",
    );
  }
  return "posted";
}
