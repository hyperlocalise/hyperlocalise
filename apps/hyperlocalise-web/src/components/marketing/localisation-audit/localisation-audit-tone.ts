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
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import type { LocalisationAuditCriterion } from "@/lib/localisation-audit/criteria";
import type { LocalisationAuditTone } from "@/lib/localisation-audit/score-tone";

export const CRITERION_STATUS_TONE = {
  pass: "safe",
  watch: "watch",
  fail: "risk",
  na: "neutral",
} as const satisfies Record<LocalisationAuditCriterion["status"], LocalisationAuditTone>;

export function auditToneTextClass(tone: LocalisationAuditTone) {
  switch (tone) {
    case "safe":
      return "text-success";
    case "watch":
      return "text-warning";
    case "risk":
      return "text-destructive";
    case "info":
      return "text-blue-1000 dark:text-blue-900";
    default:
      return "text-muted-foreground";
  }
}

/** The badge color of a tone. */
export function auditToneIntent(tone: LocalisationAuditTone): SemanticIntent {
  switch (tone) {
    case "safe":
      return "success";
    case "watch":
      return "warning";
    case "risk":
      return "destructive";
    case "info":
      return "info";
    default:
      return "neutral";
  }
}

export function auditToneBadgeClass(tone: LocalisationAuditTone) {
  switch (tone) {
    case "safe":
      return "border-success-border bg-success-muted text-success";
    case "watch":
      return "border-warning-border bg-warning-muted text-warning";
    case "risk":
      return "border-destructive-border bg-destructive-muted text-destructive";
    case "info":
      return "border-blue-700/25 bg-blue-100 text-blue-1000 dark:border-blue-600/30 dark:bg-blue-100 dark:text-blue-900";
    default:
      return "border-border text-muted-foreground";
  }
}

/** Solid fills for bars, rings, and legend swatches. */
export function auditToneFillClass(tone: LocalisationAuditTone) {
  switch (tone) {
    case "safe":
      return "bg-success-solid";
    case "watch":
      return "bg-warning-solid";
    case "risk":
      return "bg-destructive-solid";
    case "info":
      return "bg-blue-700";
    default:
      return "bg-muted-foreground/40";
  }
}

export function auditToneStrokeClass(tone: LocalisationAuditTone) {
  switch (tone) {
    case "safe":
      return "stroke-success";
    case "watch":
      return "stroke-warning";
    case "risk":
      return "stroke-destructive";
    default:
      return "stroke-muted-foreground";
  }
}
