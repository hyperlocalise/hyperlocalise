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
import { mcpActivityActor } from "@/api/routes/mcp/mcp-activity-actor";
import {
  analyzeCatMessageFormat,
  compareCatMessageFormats,
  type ContentEditorMessageParityIssue,
} from "@/packages/strings/showing-messages/message-format";
import { extractInternalMarkupSpans } from "@/packages/strings/showing-messages/internal-markup";
import {
  enqueueStringSegmentApprovedActivity,
  enqueueStringSegmentTranslationUpdatedActivity,
} from "@/lib/activity-log/file-segment-events";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { isCatSegmentLocked } from "@/lib/projects/content-editor/content-editor-segment-lock-service";
import {
  getNativeProjectContentEditorSegmentDetail,
  saveNativeProjectContentEditorTranslation,
  updateNativeProjectTranslationStatus,
} from "@/lib/projects/content-editor/native-content-editor-service";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { getRepositorySourceFilePlaceholderSettings } from "@/lib/projects/files/source-file-message-format";
import { taskRuleAllowsStringWrite } from "@/lib/projects/jobs/translator-task-strings";
import {
  isAwaitingSourceReview,
  SOURCE_REVIEW_PENDING_CODE,
  SOURCE_REVIEW_PENDING_MESSAGE,
} from "@/lib/projects/source-review/source-review";
import { findTranslationMustFixViolation } from "@/lib/qa/translation-must-fix";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";

const log = createLogger("mcp-update-translation");

/** What an update that does not approve can leave the translation as. */
export const MCP_SAVED_TRANSLATION_STATUSES = ["draft", "needs_review"] as const;

export type McpSavedTranslationStatus = (typeof MCP_SAVED_TRANSLATION_STATUSES)[number];

export type McpUpdateTranslationDetail = {
  id: string;
  targetText: string;
  status: McpSavedTranslationStatus | "approved";
  updatedAt: string;
};

export type McpTranslationValidationIssue =
  | ContentEditorMessageParityIssue
  | {
      kind: "empty-target";
    };

export type McpTranslationStatus = "needs_review" | "approved" | "rejected";

type McpTranslationMutationError =
  | {
      ok: false;
      error: "translation_not_found" | "translation_locked" | "outside_assigned_task";
    }
  | {
      ok: false;
      error: "invalid_translation";
      issues: McpTranslationValidationIssue[];
      message: string;
      /** The markers of the source text that the translation lacks, ready to copy. */
      missingMarkers?: string[];
    }
  | {
      ok: false;
      error:
        | "qa_must_fix_failed"
        | "qa_check_unavailable"
        | "translation_approved"
        | typeof SOURCE_REVIEW_PENDING_CODE;
      message: string;
    };

type McpUpdateTranslationResult =
  | {
      ok: true;
      value: McpUpdateTranslationDetail;
    }
  | McpTranslationMutationError;

export type McpSetTranslationStatusDetail = {
  targetText: string;
  status: McpTranslationStatus;
  sourcePath: string;
};

type McpSetTranslationStatusResult =
  | {
      ok: true;
      value: McpSetTranslationStatusDetail;
    }
  | McpTranslationMutationError;

const sourceReviewPending: McpTranslationMutationError = {
  ok: false,
  error: SOURCE_REVIEW_PENDING_CODE,
  message: SOURCE_REVIEW_PENDING_MESSAGE,
};

const translationApproved: McpTranslationMutationError = {
  ok: false,
  error: "translation_approved",
  message: "This translation is approved. Ask a reviewer for this language to change it.",
};

/** Same empty-text and placeholder/ICU checks used before save or approve. */
export function validateMcpTranslationTarget(input: {
  sourceText: string;
  targetText: string;
  messageFormat: MessageFormat | null;
  requireNonEmpty: boolean;
}): McpTranslationValidationIssue[] {
  if (input.requireNonEmpty && !input.targetText.trim()) {
    return [{ kind: "empty-target" }];
  }

  return compareCatMessageFormats(
    analyzeCatMessageFormat(input.sourceText, { messageFormat: input.messageFormat }),
    analyzeCatMessageFormat(input.targetText, { messageFormat: input.messageFormat }),
  ).filter((issue) => issue.kind !== "extra-token");
}

const MARKUP_CHECK_TIMEOUT_MS = 5_000;

/** The markers of the source text that the translation lacks. */
function missingMarkupSpans(sourceText: string, targetText: string) {
  const left = extractInternalMarkupSpans(targetText).map((span) => span.literal);
  return extractInternalMarkupSpans(sourceText).filter((span) => {
    const index = left.indexOf(span.literal);
    if (index === -1) return true;
    left.splice(index, 1);
    return false;
  });
}

/**
 * Whether only Markdown markers are missing, which the translation may hold as the Markdown they
 * stand for. The markup can also make the text look like broken ICU, such as a brace in a code span.
 */
function mayHoldMarkdownAsText(
  issues: McpTranslationValidationIssue[],
  missing: ReturnType<typeof missingMarkupSpans>,
) {
  const labels = new Set(missing.map((span) => span.label));
  return (
    missing.length > 0 &&
    missing.every((span) => span.family === "MD") &&
    issues.every(
      (issue) =>
        (issue.kind === "missing-token" && issue.tokens?.every((token) => labels.has(token))) ||
        (issue.kind === "parse-error" && issue.parseTarget === "target"),
    )
  );
}

function isMarkdownFile(sourcePath: string) {
  const format = inferSupportedTranslationFileFormat(sourcePath);
  return format === "markdown" || format === "mdx";
}

type McpTranslationTextProblem =
  | Extract<McpTranslationMutationError, { error: "invalid_translation" }>
  | { ok: false; error: "qa_check_unavailable"; message: string };

/** Holds a translation to its source's placeholders, ICU structure and markup. Null when it fits. */
async function findMcpTranslationTextProblem(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  sourceText: string;
  targetText: string;
  targetLocale: string;
  requireNonEmpty: boolean;
}): Promise<McpTranslationTextProblem | null> {
  const invalid = { ok: false, error: "invalid_translation" } as const;
  if (input.requireNonEmpty && !input.targetText.trim()) {
    return { ...invalid, issues: [{ kind: "empty-target" }], message: "The translation is empty" };
  }

  const settings = await getRepositorySourceFilePlaceholderSettings({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  });
  const messageFormat = settings?.messageFormat ?? null;
  const issues = validateMcpTranslationTarget({
    sourceText: input.sourceText,
    targetText: input.targetText,
    messageFormat,
    requireNonEmpty: false,
  });
  if (issues.length === 0) {
    return null;
  }

  const missing = missingMarkupSpans(input.sourceText, input.targetText);
  if (missing.length === 0) {
    return {
      ...invalid,
      issues,
      message: "Translation has invalid placeholders or ICU syntax",
    };
  }

  // Stored translations often hold Markdown as text, as the lists return it. go-svc, which writes
  // the file, says whether it is the source's. It compares Markdown in Markdown files only.
  if (
    input.targetText.trim() &&
    isMarkdownFile(input.sourcePath) &&
    mayHoldMarkdownAsText(issues, missing)
  ) {
    try {
      const { checks } = await createGoSvcServerClient().qaReport.validateSegment(
        {
          sourceText: input.sourceText,
          targetText: input.targetText,
          sourcePath: input.sourcePath,
          targetLocale: input.targetLocale,
          ...(messageFormat ? { messageFormat } : {}),
          ...(settings?.placeholderPatterns.length
            ? { placeholderPatterns: settings.placeholderPatterns }
            : {}),
          modes: [],
        },
        { signal: AbortSignal.timeout(MARKUP_CHECK_TIMEOUT_MS) },
      );
      const passed = checks.some((check) => check.id === "format-parity");
      if (passed && checks.every((check) => check.status !== "fail")) {
        return null;
      }
    } catch (error) {
      log.error(
        { projectId: input.projectId, error: serializeErrorForLog(error) },
        "markup check failed to run",
      );
      return {
        ok: false,
        error: "qa_check_unavailable",
        message: "The formatting check could not run, so nothing was changed. Try again.",
      };
    }
  }

  return {
    ...invalid,
    issues,
    message:
      "The translation lacks formatting that the source text has, such as a link or inline code. Copy each of missingMarkers into the translation exactly, with its control characters, where that formatting belongs. In a Markdown file, the same Markdown as in the source also works.",
    missingMarkers: missing.map((span) => span.literal),
  };
}

/** Holds a translation to the project's must-fix QA checks, as the content editor does. */
async function checkMcpMustFix(
  input: Parameters<typeof findTranslationMustFixViolation>[0],
): Promise<Extract<McpTranslationMutationError, { message: string }> | null> {
  try {
    const violation = await findTranslationMustFixViolation(input);
    return violation && { ok: false, error: "qa_must_fix_failed", message: violation.message };
  } catch (error) {
    log.error(
      { projectId: input.projectId, error: serializeErrorForLog(error) },
      "must-fix QA check failed to run",
    );
    return {
      ok: false,
      error: "qa_check_unavailable",
      message: "The QA checks could not run, so nothing was changed. Try again.",
    };
  }
}

export async function updateMcpTranslation(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  targetText: string;
  approve?: boolean;
  /** What a save without approval leaves the translation as. Defaults to a draft. */
  status?: McpSavedTranslationStatus;
  /** Whether the person may approve in this language, which changing approved text needs. */
  canApprove: boolean;
  actorUserId: string;
  actorRole: OrganizationMembershipRole;
}): Promise<McpUpdateTranslationResult> {
  const detail = await getNativeProjectContentEditorSegmentDetail({
    organizationId: input.organizationId,
    projectId: input.projectId,
    translationKeyId: input.translationKeyId,
    targetLocale: input.targetLocale,
  });

  if (!detail) {
    return {
      ok: false,
      error: "translation_not_found",
    };
  }

  const inOwnTask = await taskRuleAllowsStringWrite({
    organizationId: input.organizationId,
    projectId: input.projectId,
    userId: input.actorUserId,
    role: input.actorRole,
    translationKeyId: input.translationKeyId,
    targetLocale: input.targetLocale,
  });

  if (!inOwnTask) {
    return {
      ok: false,
      error: "outside_assigned_task",
    };
  }

  const locked = await isCatSegmentLocked({
    organizationId: input.organizationId,
    projectId: input.projectId,
    targetLocale: input.targetLocale,
    externalStringId: input.translationKeyId,
  });

  if (locked) {
    return {
      ok: false,
      error: "translation_locked",
    };
  }

  if (await isAwaitingSourceReview(input)) {
    return sourceReviewPending;
  }

  const textProblem = await findMcpTranslationTextProblem({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: detail.segment.sourcePath,
    sourceText: detail.segment.sourceText,
    targetText: input.targetText,
    targetLocale: input.targetLocale,
    requireNonEmpty: Boolean(input.approve),
  });

  if (textProblem) {
    return textProblem;
  }

  const mustFix = await checkMcpMustFix({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: detail.segment.sourcePath,
    sourceText: detail.segment.sourceText,
    targetText: input.targetText,
    targetLocale: input.targetLocale,
    maxLength: detail.segment.maxLength,
  });

  if (mustFix) {
    return mustFix;
  }

  const status = input.approve ? "approved" : (input.status ?? "draft");
  const saved = await saveNativeProjectContentEditorTranslation({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: detail.segment.sourcePath,
    translationKeyId: input.translationKeyId,
    targetLocale: input.targetLocale,
    text: input.targetText,
    approve: input.approve ?? false,
    ...(input.status ? { status: input.status } : {}),
    keepApproved: !input.canApprove,
    actorUserId: input.actorUserId,
    provenance: "agent",
    actor: mcpActivityActor(input.actorUserId),
  });

  if (!saved) {
    return {
      ok: false,
      error: "translation_not_found",
    };
  }

  // Nothing was written: the translation is approved, and this person cannot approve. As in the
  // editor, sending its current text is no change, and other text is refused.
  if (!input.canApprove && saved.isApproved) {
    if (saved.text !== input.targetText) {
      return translationApproved;
    }
    return {
      ok: true,
      value: {
        id: input.translationKeyId,
        targetText: saved.text,
        status: "approved",
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  }

  await enqueueStringSegmentTranslationUpdatedActivity({
    ...mcpActivityActor(input.actorUserId),
    organizationId: input.organizationId,
    projectId: input.projectId,
    segmentId: input.translationKeyId,
    sourcePath: detail.segment.sourcePath,
    targetLocale: input.targetLocale,
    nextStatus: status,
  });

  if (input.approve) {
    await enqueueStringSegmentApprovedActivity({
      ...mcpActivityActor(input.actorUserId),
      organizationId: input.organizationId,
      projectId: input.projectId,
      segmentId: input.translationKeyId,
      sourcePath: detail.segment.sourcePath,
      targetLocale: input.targetLocale,
    });
  }

  return {
    ok: true,
    value: {
      id: input.translationKeyId,
      targetText: saved.text,
      status,
      updatedAt: saved.updatedAt.toISOString(),
    },
  };
}

export async function setMcpTranslationStatus(input: {
  organizationId: string;
  projectId: string;
  translationKeyId: string;
  targetLocale: string;
  status: McpTranslationStatus;
  /** Whether the person may approve in this language, which changing an approval needs. */
  canApprove: boolean;
  actorUserId: string;
  actorRole: OrganizationMembershipRole;
}): Promise<McpSetTranslationStatusResult> {
  const detail = await getNativeProjectContentEditorSegmentDetail({
    organizationId: input.organizationId,
    projectId: input.projectId,
    translationKeyId: input.translationKeyId,
    targetLocale: input.targetLocale,
  });

  if (!detail?.target) {
    return {
      ok: false,
      error: "translation_not_found",
    };
  }

  const inOwnTask = await taskRuleAllowsStringWrite({
    organizationId: input.organizationId,
    projectId: input.projectId,
    userId: input.actorUserId,
    role: input.actorRole,
    translationKeyId: input.translationKeyId,
    targetLocale: input.targetLocale,
  });

  if (!inOwnTask) {
    return {
      ok: false,
      error: "outside_assigned_task",
    };
  }

  const locked = await isCatSegmentLocked({
    organizationId: input.organizationId,
    projectId: input.projectId,
    targetLocale: input.targetLocale,
    externalStringId: input.translationKeyId,
  });

  if (locked) {
    return {
      ok: false,
      error: "translation_locked",
    };
  }

  if (input.status === "approved") {
    if (await isAwaitingSourceReview(input)) {
      return sourceReviewPending;
    }

    const textProblem = await findMcpTranslationTextProblem({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: detail.segment.sourcePath,
      sourceText: detail.segment.sourceText,
      targetText: detail.target.text,
      targetLocale: input.targetLocale,
      requireNonEmpty: true,
    });

    if (textProblem) {
      return textProblem;
    }

    const mustFix = await checkMcpMustFix({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: detail.segment.sourcePath,
      sourceText: detail.segment.sourceText,
      targetText: detail.target.text,
      targetLocale: input.targetLocale,
      maxLength: detail.segment.maxLength,
    });

    if (mustFix) {
      return mustFix;
    }
  }

  const translation = await updateNativeProjectTranslationStatus({
    organizationId: input.organizationId,
    projectId: input.projectId,
    translationKeyId: input.translationKeyId,
    targetLocale: input.targetLocale,
    status: input.status,
    keepApproved: !input.canApprove,
    actorUserId: input.actorUserId,
    actor: mcpActivityActor(input.actorUserId),
  });

  if (!translation) {
    return {
      ok: false,
      error: "translation_not_found",
    };
  }

  // Nothing was written: the translation is approved, and this person cannot approve.
  if (!input.canApprove && translation.isApproved) {
    return translationApproved;
  }

  return {
    ok: true,
    value: {
      targetText: translation.text,
      status: input.status,
      sourcePath: detail.segment.sourcePath,
    },
  };
}
