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
  MqmDimension,
  MqmFindingOrigin,
  MqmSeverity,
  MqmSubcategory,
} from "@/packages/qa/setting-checks/mqm";
import type { QaUncountedReason } from "@/packages/qa/setting-checks/qa-scoring";

/** A finding's MQM classification, as go-svc scores it. */
export type QaFindingMqm = {
  dimension: MqmDimension | null;
  subcategory: MqmSubcategory | null;
  severity: MqmSeverity;
  /**
   * Points the finding costs in its scan's score: its severity's points times its dimension's
   * weight, or 0 when `charge` is not `charged`.
   */
  points: number;
  /**
   * How the score counts the finding: charged, a repeat of a charged error, a duplicate of
   * another finding on the segment, or unscored (a missing translation, or a low AI estimate
   * with no marked error). Missing on older go-svc responses.
   */
  charge?: "charged" | QaUncountedReason;
  origin: MqmFindingOrigin;
  /** UTF-16 offsets of the error in the translation. */
  spanStart: number | null;
  spanEnd: number | null;
  /** A reviewer changed the dimension, subcategory or severity. */
  classified: boolean;
  /** The finding's scan has an MQM score. */
  scored: boolean;
};

/** Something a scan, or a reviewer, found wrong in one translation. */
export type ProjectQaFinding = {
  id: string;
  runId: string;
  projectId: string;
  key: string;
  sourcePath: string | null;
  targetLocale: string;
  checkType: string;
  severity: "error" | "warning";
  category: string;
  message: string;
  relatedTokens: string[];
  sourceText: string;
  targetText: string;
  editorHref: string;
  passageId?: string | null;
  /** The guideline text the finding cites, once it is explained. */
  passageText?: string | null;
  reasoningAvailable?: boolean;
  status?: "open" | "ignored" | "resolved";
  ignoreReason?: string | null;
  issueIdentifier?: string | null;
  /** The issue someone sent this finding to Linear as. */
  linearIssue?: { identifier: string; url: string } | null;
  /** The same in Jira. */
  jiraIssue?: { identifier: string; url: string } | null;
  needsRecheck?: boolean;
  mqm?: QaFindingMqm;
};

/** A finding in a list that covers more than one project. */
export type WorkspaceQaFinding = ProjectQaFinding & { projectName: string };
