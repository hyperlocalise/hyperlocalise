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
import {
  SLACK_DOTS,
  slackFacts,
  slackLanguage,
  type SlackTone,
} from "@/lib/agents/slack/slack-look";

import type { WorkspaceOrchestratorSession } from "./context";

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(
    (entry): entry is string => typeof entry === "string" && entry.trim().length > 0,
  );
}

/**
 * `notify_slack` / `notify_email` / `notify_github_comment` run inside the tool loop, before
 * `deriveTerminalStatus` persists the final run status. Prefer explicit
 * terminal signals; treat still-queued/running as completed for the summary.
 */
export function resolveNotificationOutcome(
  session: Pick<WorkspaceOrchestratorSession, "terminalStatus" | "terminalError" | "run">,
): "completed" | "failed" | "skipped" | "cancelled" {
  if (session.terminalError || session.run.error) {
    return "failed";
  }

  const status = session.terminalStatus ?? session.run.status;
  if (status === "failed") {
    return "failed";
  }
  if (status === "skipped") {
    return "skipped";
  }
  if (status === "cancelled") {
    return "cancelled";
  }

  return "completed";
}

export type RunOutcome = ReturnType<typeof resolveNotificationOutcome>;

/** What a message says about a run besides what the run knows itself. */
export type RunMessageContext = {
  workspaceName: string;
  /** The automation with its runs, or null when it can't be linked. */
  automationUrl: string | null;
  projectName: string | null;
  sourceFilename: string | null;
};

export const RUN_OUTCOMES: Record<RunOutcome, { tone: SlackTone; label: string }> = {
  completed: { tone: "green", label: "Automation done" },
  failed: { tone: "red", label: "Automation failed" },
  skipped: { tone: "grey", label: "Automation skipped" },
  cancelled: { tone: "grey", label: "Automation cancelled" },
};

const CONTENT_SERVICES: Record<string, string> = {
  braze: "Braze",
  customer_io: "Customer.io",
  google_drive: "Google Drive",
  hubspot: "HubSpot",
  intercom: "Intercom",
  iterable: "Iterable",
  loops: "Loops",
  mailchimp: "Mailchimp",
  notion: "Notion",
  sanity: "Sanity",
  storyblok: "Storyblok",
  webflow: "Webflow",
  zendesk: "Zendesk",
};

const RUN_ERRORS: Record<string, string> = {
  native_tms_job_missing: "The job it made can't be found any more.",
  github_repository_automation_job_poll_timeout: "GitHub didn't finish in time.",
  github_repository_automation_job_not_found: "The GitHub job it started can't be found any more.",
};

/** Why a run failed, in words. Tools write a code such as `braze_import_failed`, or a sentence. */
export function describeRunError(error: string): string {
  const known = RUN_ERRORS[error];
  if (known) return known;
  const [, service, step] = /^(\w+?)_(import|push)_failed$/.exec(error) ?? [];
  const name = service && CONTENT_SERVICES[service];
  if (name) {
    return step === "import"
      ? `Couldn't import the content from ${name}.`
      : `Couldn't send the translations to ${name}.`;
  }
  if (!/^[a-z0-9_]+$/.test(error)) return error;
  const words = error.replaceAll("_", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
}

export type RunSummary = {
  outcome: RunOutcome;
  name: string;
  why: string | null;
  /** What happens now. */
  next: string | null;
  sourceFilename: string | null;
  locales: string[];
  projectName: string | null;
};

export function summarizeRun(
  session: WorkspaceOrchestratorSession,
  context: RunMessageContext | null = null,
): RunSummary {
  const createdJob = session.stepResults.create_native_tms_job;
  const { message, code } = session.run.error ?? {};
  const error = session.terminalError ?? asString(message) ?? asString(code);
  return {
    outcome: resolveNotificationOutcome(session),
    name: session.automation.name,
    why: error ? describeRunError(error) : null,
    next:
      session.stepResults.assign_translate_with_agent?.enqueued === true
        ? "The agent is translating it now."
        : null,
    sourceFilename: context?.sourceFilename ?? null,
    locales: asStringArray(createdJob?.targetLocales),
    projectName: context?.projectName ?? null,
  };
}

/** What the run itself wrote for people to read, in Markdown. It goes out as it is. */
export function runDigest(session: WorkspaceOrchestratorSession): string | null {
  const { stepResults } = session;
  return (
    asString(stepResults.use_github_repository?.digest) ??
    asString(stepResults.use_gitlab_repository?.digest) ??
    asString(stepResults.use_bitbucket_repository?.digest) ??
    asString(stepResults.use_crowdin?.summary)
  );
}

/** The message about a run in Markdown, for when neither the agent nor a tool wrote one. */
export function buildOrchestratorRunSummaryMessage(
  session: WorkspaceOrchestratorSession,
  context: RunMessageContext | null = null,
): string {
  const digest = runDigest(session);
  if (digest) return digest;

  const { outcome, name, why, next, sourceFilename, locales, projectName } = summarizeRun(
    session,
    context,
  );
  const { tone, label } = RUN_OUTCOMES[outcome];
  const facts = slackFacts([
    sourceFilename && `\`${sourceFilename.replaceAll("`", "'")}\``,
    ...locales.map((locale) => slackLanguage(locale)),
    projectName,
  ]);
  return [`${SLACK_DOTS[tone]} **${label}:** ${name}`, why, next, facts]
    .filter(Boolean)
    .join("\n\n");
}
