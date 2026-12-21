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

import { z } from "zod";

import {
  disposeWorkspace,
  getOrCreateEphemeralVercelSandboxWorkspace,
} from "@/lib/agent-runtime/workspaces/vercel-sandbox-runtime";
import { createLogger, serializeErrorForLog, type Logger } from "@/lib/log";
import { installQaSpellingSandboxCommand } from "@/lib/vercel-sandbox-config";
import type { AcceptedSpellcheckWords } from "@/lib/spellcheck-dictionary/accepted-words";
import type { QaCheckPolicy } from "./qa-policy";
import type { TranslationQaGlossaryTerm } from "./types";

const logger = createLogger("translation-qa-sandbox");

const QA_WORKSPACE_DIR = ".hyperlocalise-qa";
const SANDBOX_TIMEOUT_MS = 10 * 60 * 1000;
const QA_CLI_FAILURE_REASON_MAX_LENGTH = 180;
/** Policy and input errors are emitted before any segment is checked. */
const QA_CLI_SAFE_FAILURE_REASON =
  /^(?:load QA policy|decode QA policy|decode validation input|unsupported QA policy version|unknown QA check|QA policy is missing|invalid severity for|guideline severity must be warning|targetLocale is required)\b/;

export class QaCliUnavailableError extends Error {
  constructor() {
    super("The sandbox CLI does not support hl validate yet");
    this.name = "QaCliUnavailableError";
  }
}

/**
 * The sandbox every page of one scan shares. Pages are steps that may run in different
 * invocations, so they find it by this name rather than by a handle.
 */
export function qaScanSandboxName(runId: string) {
  return `qa-scan-${runId}`;
}

/** Deletes the scan's sandbox once its pages are checked. A missing sandbox is fine. */
export async function releaseQaScanSandbox(runId: string, log: Logger = logger) {
  const sandboxId = qaScanSandboxName(runId);
  try {
    await disposeWorkspace(sandboxId);
    log.info({ phase: "dispose", sandboxId }, "qa sandbox workspace disposed");
  } catch (error) {
    // It may never have been created, or already timed out; the cleanup cron deletes leftovers.
    log.info(
      { phase: "dispose", sandboxId, err: serializeErrorForLog(error) },
      "qa sandbox workspace dispose skipped",
    );
  }
}

const findingSchema = z.object({
  checkType: z.string(),
  severity: z.enum(["error", "warning"]),
  category: z.enum(["qa", "length", "placeholder", "glossary", "syntax", "spelling"]),
  message: z.string(),
  relatedTokens: z.array(z.string()),
});

const outputSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      checks: z.array(findingSchema),
      skippedChecks: z.array(z.string()).optional(),
    }),
  ),
});

export type QaPageSegment = {
  id: string;
  sourceText: string;
  targetText: string;
  sourcePath: string;
  targetLocale: string;
  maxLength: number;
  /** auto | icu | i18next; omitted means auto. */
  messageFormat?: string;
  /** The file's custom placeholder regular expressions. */
  placeholderPatterns?: string[];
};

/**
 * Each validate call gets its own directory. Every page of a scan shares one sandbox, and a
 * command keeps running after the function that started it is killed, so a leftover
 * `hl validate` from an earlier page must not write into this page's results.
 */
export function qaValidateCallPaths(page: number | undefined, callId: string = randomUUID()) {
  const dir = `${QA_WORKSPACE_DIR}/${page === undefined ? "page" : `page-${page}`}-${callId}`;
  return {
    dir,
    input: `${dir}/segments.json`,
    policy: `${dir}/policy.json`,
    output: `${dir}/results.json`,
  };
}

async function cleanupQaWorkspaceFiles(
  workspace: {
    runCommand: (command: string, args: string[]) => Promise<{ exitCode: number }>;
  },
  dir: string,
) {
  // Only this call's files: another page's directory is not ours to delete.
  await workspace.runCommand("bash", ["-lc", `rm -rf -- ${dir}`]).catch(() => undefined);
}

function utf8Bytes(value: string) {
  return Buffer.byteLength(value, "utf8");
}

function outputBytes(output: string | undefined) {
  return output ? utf8Bytes(output) : 0;
}

/**
 * Older sandbox CLIs reject an error severity on guidelines; go-svc runs that check, not the CLI.
 * The CLI rejects `quality_estimate` as an unknown check: the scan's estimate phase runs it.
 */
function cliQaPolicy(policy: QaCheckPolicy): Omit<QaCheckPolicy, "quality_estimate"> {
  const { quality_estimate: _qualityEstimate, ...checks } = policy;
  // The CLI reads only a check's level; dismissible and per-locale levels stay in the app.
  const levels = Object.fromEntries(
    Object.entries(checks).map(([checkType, setting]) => [
      checkType,
      { enabled: setting.enabled, severity: setting.severity },
    ]),
  ) as Omit<QaCheckPolicy, "quality_estimate">;
  return {
    ...levels,
    guideline: { enabled: policy.guideline.enabled, severity: "warning" },
  };
}

function qaCliFailureReason(output: string | undefined) {
  const line = output
    ?.split("\n")
    .map((entry) => entry.trim().replace(/^Error:\s+/, ""))
    .find(Boolean);
  if (
    !line ||
    line.length > QA_CLI_FAILURE_REASON_MAX_LENGTH ||
    !QA_CLI_SAFE_FAILURE_REASON.test(line)
  ) {
    return null;
  }
  return line;
}

export async function validateQaPageInSandbox(input: {
  segments: QaPageSegment[];
  policy: QaCheckPolicy;
  glossaryTerms: TranslationQaGlossaryTerm[];
  acceptedWordsByLocale: Record<string, AcceptedSpellcheckWords>;
  /** The scan's shared sandbox, from {@link qaScanSandboxName}. */
  sandboxName: string;
  logContext?: {
    runId?: string;
    projectId?: string;
    page?: number;
  };
}) {
  const acceptedByLocale = Object.entries(input.acceptedWordsByLocale);
  const caseSensitiveByLocale = acceptedByLocale.filter(
    ([, accepted]) => accepted.caseSensitiveWords.length > 0,
  );
  const policyJson = JSON.stringify({
    version: 1,
    checks: cliQaPolicy(input.policy),
    glossaryTerms: input.glossaryTerms,
    acceptedWordsByLocale: Object.fromEntries(
      acceptedByLocale.map(([locale, accepted]) => [locale, accepted.words]),
    ),
    // An older sandbox CLI rejects a policy with a field it does not know, so send it only when used.
    ...(caseSensitiveByLocale.length > 0
      ? {
          caseSensitiveWordsByLocale: Object.fromEntries(
            caseSensitiveByLocale.map(([locale, accepted]) => [
              locale,
              accepted.caseSensitiveWords,
            ]),
          ),
        }
      : {}),
  });
  const segmentsJson = JSON.stringify({ segments: input.segments });
  const locales = new Set(input.segments.map((segment) => segment.targetLocale));
  const acceptedWordCount = acceptedByLocale.reduce(
    (count, [, accepted]) => count + accepted.words.length,
    0,
  );
  const log = logger.child({
    runId: input.logContext?.runId,
    projectId: input.logContext?.projectId,
    page: input.logContext?.page,
  });
  const paths = qaValidateCallPaths(input.logContext?.page);
  const pageStartedAt = Date.now();
  let phase = "create_workspace";
  let sandboxId: string | undefined;

  log.info(
    {
      phase,
      segmentCount: input.segments.length,
      localeCount: locales.size,
      glossaryTermCount: input.glossaryTerms.length,
      acceptedWordCount,
      acceptedWordLocaleCount: acceptedByLocale.length,
      policyBytes: utf8Bytes(policyJson),
      segmentBytes: utf8Bytes(segmentsJson),
    },
    "qa sandbox page validate started",
  );

  let workspace: Awaited<ReturnType<typeof getOrCreateEphemeralVercelSandboxWorkspace>> | undefined;
  try {
    const createStartedAt = Date.now();
    workspace = await getOrCreateEphemeralVercelSandboxWorkspace({
      name: input.sandboxName,
      timeoutMs: SANDBOX_TIMEOUT_MS,
      imageScope: "qa",
    });
    sandboxId = workspace.id;
    log.info(
      { phase, sandboxId, durationMs: Date.now() - createStartedAt },
      "qa sandbox workspace ready",
    );

    phase = "cli_availability";
    const availabilityStartedAt = Date.now();
    const availability = await workspace.runCommand("hl", ["validate", "--help"], {
      output: "stdout",
    });
    log.info(
      {
        phase,
        sandboxId,
        exitCode: availability.exitCode,
        outputBytes: outputBytes(availability.output),
        durationMs: Date.now() - availabilityStartedAt,
      },
      "qa sandbox cli_availability completed",
    );
    if (availability.exitCode !== 0) throw new QaCliUnavailableError();

    phase = "spelling_install";
    const spellingStartedAt = Date.now();
    const spellingInstall = await workspace.runCommand("bash", [
      "-lc",
      `export DICPATH=/usr/share/hunspell; ${installQaSpellingSandboxCommand}`,
    ]);
    log.info(
      {
        phase,
        sandboxId,
        exitCode: spellingInstall.exitCode,
        outputBytes: outputBytes(spellingInstall.output),
        durationMs: Date.now() - spellingStartedAt,
      },
      "qa sandbox spelling_install completed",
    );
    if (spellingInstall.exitCode !== 0) {
      throw new Error("QA sandbox spelling dependency installation failed");
    }

    phase = "write_policy";
    const policyStartedAt = Date.now();
    await workspace.writeFile(paths.policy, policyJson);
    log.info(
      {
        phase,
        sandboxId,
        path: paths.policy,
        bytes: utf8Bytes(policyJson),
        durationMs: Date.now() - policyStartedAt,
      },
      "qa sandbox write_policy completed",
    );

    phase = "write_segments";
    const segmentsStartedAt = Date.now();
    await workspace.writeFile(paths.input, segmentsJson);
    log.info(
      {
        phase,
        sandboxId,
        path: paths.input,
        bytes: utf8Bytes(segmentsJson),
        durationMs: Date.now() - segmentsStartedAt,
      },
      "qa sandbox write_segments completed",
    );

    phase = "validate";
    const validateStartedAt = Date.now();
    const command = await workspace.runCommand("bash", [
      "-lc",
      `export PATH="$HOME/.local/bin:$PATH"; export DICPATH=/usr/share/hunspell; hl validate --input-file ${paths.input} --policy-file ${paths.policy} --format json > ${paths.output}`,
    ]);
    log.info(
      {
        phase,
        sandboxId,
        exitCode: command.exitCode,
        outputBytes: outputBytes(command.output),
        durationMs: Date.now() - validateStartedAt,
      },
      "qa sandbox validate completed",
    );
    if (command.exitCode !== 0) {
      const reason = qaCliFailureReason(command.output);
      throw new Error(
        reason
          ? `QA CLI validation failed (exit ${command.exitCode}): ${reason}`
          : `QA CLI validation failed (exit ${command.exitCode})`,
      );
    }

    phase = "read_results";
    const readStartedAt = Date.now();
    const reportJson = await workspace.readFile(paths.output);
    const parsed = outputSchema.safeParse(JSON.parse(reportJson));
    if (!parsed.success || parsed.data.results.length !== input.segments.length) {
      log.warn(
        {
          phase,
          sandboxId,
          reportBytes: utf8Bytes(reportJson),
          resultCount: parsed.success ? parsed.data.results.length : 0,
          expectedResultCount: input.segments.length,
          parseSuccess: parsed.success,
          durationMs: Date.now() - readStartedAt,
        },
        "qa sandbox read_results invalid",
      );
      throw new Error("QA CLI returned an invalid validation report");
    }
    for (const [index, result] of parsed.data.results.entries()) {
      if (result.id !== input.segments[index]?.id) {
        throw new Error("QA CLI returned out-of-order validation results");
      }
    }
    const findingCount = parsed.data.results.reduce(
      (count, result) => count + result.checks.length,
      0,
    );
    log.info(
      {
        phase,
        sandboxId,
        reportBytes: utf8Bytes(reportJson),
        resultCount: parsed.data.results.length,
        findingCount,
        durationMs: Date.now() - readStartedAt,
        pageDurationMs: Date.now() - pageStartedAt,
      },
      "qa sandbox page validate completed",
    );
    // Keep the sandbox for the scan's next page; releaseQaScanSandbox deletes it at the end.
    await cleanupQaWorkspaceFiles(workspace, paths.dir);
    return parsed.data.results;
  } catch (error) {
    if (error instanceof QaCliUnavailableError) {
      log.warn(
        {
          phase,
          sandboxId,
          pageDurationMs: Date.now() - pageStartedAt,
        },
        "qa sandbox cli unavailable",
      );
    } else {
      log.error(
        {
          phase,
          sandboxId,
          err: serializeErrorForLog(error),
          pageDurationMs: Date.now() - pageStartedAt,
        },
        "qa sandbox page validate failed",
      );
    }
    if (workspace) {
      // A session that failed may be broken. Stop it: the sandbox keeps no filesystem, so this
      // saves no snapshot, and the next page starts a fresh session under the same name. Pages
      // of a scan run one at a time and a retried page checks in-process, so the only other
      // command this can end is one left over from a page that was killed.
      try {
        await workspace.stop();
      } catch (stopError) {
        log.warn(
          { phase: "stop", sandboxId, err: serializeErrorForLog(stopError) },
          "qa sandbox workspace stop failed",
        );
      }
    }
    throw error;
  }
}
