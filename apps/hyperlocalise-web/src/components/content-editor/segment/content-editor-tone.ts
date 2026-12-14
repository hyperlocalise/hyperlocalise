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
import type {
  ContentEditorFormatCheckStatus,
  ContentEditorGlossaryTerm,
  ContentEditorRiskLevel,
  ContentEditorSegmentStatus,
} from "@/components/content-editor/shared/types";

export type ContentEditorTone = "safe" | "watch" | "risk" | "info";

export function contentEditorToneClass(tone: ContentEditorTone) {
  switch (tone) {
    case "safe":
      return "border-success-border bg-success-muted text-success";
    case "watch":
      return "border-warning-border bg-warning-muted text-warning";
    case "risk":
      return "border-destructive-border bg-destructive-muted text-destructive";
    default:
      return "border-blue-700/25 bg-blue-100 text-blue-1000 dark:border-blue-600/30 dark:bg-blue-100 dark:text-blue-900";
  }
}

export function segmentStatusTone(status: ContentEditorSegmentStatus): ContentEditorTone {
  switch (status) {
    case "reviewed":
      return "safe";
    case "needs_review":
      return "watch";
    case "skipped":
      return "info";
    default:
      return "info";
  }
}

export function segmentStatusLabel(status: ContentEditorSegmentStatus) {
  switch (status) {
    case "reviewed":
      return "Reviewed";
    case "needs_review":
      return "Needs review";
    case "skipped":
      return "Skipped";
    default:
      return "Pending";
  }
}

export function riskLevelTone(level: ContentEditorRiskLevel): ContentEditorTone {
  switch (level) {
    case "good":
    case "low":
      return "safe";
    case "medium":
      return "watch";
    case "high":
      return "risk";
    default:
      return "info";
  }
}

export function formatCheckTone(status: ContentEditorFormatCheckStatus): ContentEditorTone {
  switch (status) {
    case "pass":
      return "safe";
    case "warn":
      return "watch";
    case "fail":
      return "risk";
    default:
      return "info";
  }
}

export function formatCheckRowBackgroundClass(status: ContentEditorFormatCheckStatus) {
  switch (formatCheckTone(status)) {
    case "safe":
      return "bg-success-muted";
    case "watch":
      return "bg-warning-muted";
    case "risk":
      return "bg-destructive-muted";
    default:
      return "bg-muted";
  }
}

export function formatCheckStatusClass(status: ContentEditorFormatCheckStatus) {
  switch (formatCheckTone(status)) {
    case "safe":
      return "text-success";
    case "watch":
      return "text-warning";
    case "risk":
      return "text-destructive";
    default:
      return "text-blue-900";
  }
}

export function formatCheckStatusBadgeVariant(
  status: ContentEditorFormatCheckStatus,
): "success" | "warning" | "destructive" | "outline" {
  switch (formatCheckTone(status)) {
    case "safe":
      return "success";
    case "watch":
      return "warning";
    case "risk":
      return "destructive";
    default:
      return "outline";
  }
}

export function glossaryTermStatusClass(
  term: ContentEditorGlossaryTerm,
  forbiddenInTarget: boolean,
) {
  if (forbiddenInTarget) {
    return "text-destructive";
  }

  if (term.approved && !term.forbidden) {
    return "text-success";
  }

  if (term.forbidden) {
    return "text-warning";
  }

  return "text-muted-foreground";
}

export function suggestionSourceLabel(source: string) {
  switch (source) {
    case "ai":
      return "AI";
    case "glossary":
      return "Glossary";
    case "tm":
      return "TM";
    default:
      return source;
  }
}
