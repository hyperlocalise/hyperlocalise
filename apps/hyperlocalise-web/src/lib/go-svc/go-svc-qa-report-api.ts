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
  ValidateSegmentBody,
  ValidateSegmentResult,
  GoSvcQuery,
  GoSvcRecord,
  GoSvcRequestOptions,
} from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";
import type { MqmDimension, MqmSeverity, MqmSubcategory } from "@/packages/qa/setting-checks/mqm";
import type { QaCustomCheck } from "@/packages/qa/setting-checks/qa-policy";
import type { TranslationQaQuality } from "@/packages/qa/setting-checks/qa-scoring";
import type { ActivityHistoryLimit } from "@/lib/activity-log/activity-history-limit";
import type { QaSegmentHistoryPage } from "@/packages/content-editor/viewing-check-history/check-history-page";

export class GoSvcQaReportApi {
  readonly findings: GoSvcQaReportFindingsApi;
  readonly project: GoSvcProjectQaReportApi;

  constructor(private readonly request: GoSvcRequest) {
    this.findings = new GoSvcQaReportFindingsApi(request);
    this.project = new GoSvcProjectQaReportApi(request);
  }

  validateSegment(body: ValidateSegmentBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<ValidateSegmentResult>("/internal/qa/validate-segment", {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Runs a project's own QA rules; the result has one list of failed checks per segment. */
  runCustomChecks(
    body: {
      checks: readonly QaCustomCheck[];
      segments: readonly { sourceText: string; targetText: string; targetLocale: string }[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ results: GoSvcRecord[][] }>("/internal/qa/custom-checks", {
      method: "POST",
      body,
      ...options,
    });
  }

  /**
   * Scores a finishing scan. go-svc is the only MQM scorer; the workflow stores the result
   * with the run's summary. `quality` is null when the project does not score translations.
   */
  score(body: QaScoreRunBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ quality: TranslationQaQuality | null }>("/internal/qa/score", {
      method: "POST",
      body,
      ...options,
    });
  }

  list(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcRecord>(orgPath(organizationSlug, "qa-reports"), options);
  }
}

export type QaScoreRunBody = {
  organizationId: string;
  projectId: string;
  runId: string;
  /**
   * Source words of each locale's translated segments, counted with the source locale's
   * rules. The score covers these words.
   */
  wordCountByLocale: Record<string, number>;
  /** Source words of every checked segment in each locale, translated or not. */
  totalWordCountByLocale: Record<string, number>;
};

export type QaMqmClassificationBody = {
  dimension: MqmDimension;
  subcategory?: MqmSubcategory | null;
  severity: MqmSeverity;
};

export type QaAnnotationBody = QaMqmClassificationBody & {
  /** UTF-16 offsets in the translation; omit both for an error with no span. */
  spanStart?: number;
  spanEnd?: number;
  comment?: string;
};

export type QaTranslationAnnotationBody = QaAnnotationBody & {
  translationKeyId: string;
  targetLocale: string;
};

export class GoSvcQaReportFindingsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, query: GoSvcQuery = {}, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcRecord>(orgPath(organizationSlug, "qa-reports", "findings"), {
      query,
      ...options,
    });
  }

  review(
    organizationSlug: string,
    findingId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", findingId),
      { method: "PATCH", body, ...options },
    );
  }

  /** Asks Luna to replace a classifier guideline finding with a grounded explanation. */
  explain(organizationSlug: string, findingId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", findingId, "explain"),
      { method: "POST", ...options },
    );
  }

  /** Adds an MQM error a reviewer marked by hand to the segment of `findingId`. */
  annotate(organizationSlug: string, findingId: string, body: QaAnnotationBody) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", findingId, "annotations"),
      { method: "POST", body },
    );
  }

  /** Changes a finding's MQM classification, or puts an automatic finding back on its default. */
  classify(
    organizationSlug: string,
    findingId: string,
    body: QaMqmClassificationBody | { reset: true },
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", findingId, "classification"),
      { method: "PATCH", body },
    );
  }

  /** Removes an error a reviewer marked by hand. */
  removeAnnotation(organizationSlug: string, findingId: string) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", findingId),
      { method: "DELETE" },
    );
  }

  /** Applies one review to up to 100 findings; the server rejects the batch if any is stale. */
  reviewMany(organizationSlug: string, body: GoSvcRecord) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", "review"),
      { method: "POST", body },
    );
  }

  promote(organizationSlug: string, body: GoSvcRecord, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "qa-reports", "findings", "promote"),
      { method: "POST", body, ...options },
    );
  }
}

export class GoSvcProjectQaReportApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** Starts a scan of the whole project; 409 `scan_in_progress` while one is running. */
  start(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ run: { id: string; status: string } }>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports"),
      { method: "POST", ...options },
    );
  }

  list(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports"),
      options,
    );
  }

  lastSuccessful(
    organizationSlug: string,
    projectId: string,
    query: GoSvcQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord | null>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports", "last-successful"),
      { query, ...options },
    );
  }

  get(
    organizationSlug: string,
    projectId: string,
    runId: string,
    query: GoSvcQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports", runId),
      { query, ...options },
    );
  }

  updateSettings(
    organizationSlug: string,
    projectId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports", "settings"),
      { method: "PATCH", body, ...options },
    );
  }

  /** One string's QA history in one locale: scans newest first, with its revisions. */
  segmentHistory(
    organizationSlug: string,
    projectId: string,
    translationKeyId: string,
    query: { locale: string; cursor?: string; limit?: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ history: QaSegmentHistoryPage & ActivityHistoryLimit }>(
      orgPath(
        organizationSlug,
        "projects",
        projectId,
        "qa-reports",
        "segments",
        translationKeyId,
        "history",
      ),
      { query, ...options },
    );
  }

  latestFindings(
    organizationSlug: string,
    projectId: string,
    query: GoSvcQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports", "latest-findings"),
      { query, ...options },
    );
  }

  /**
   * Adds an MQM error a reviewer marked on a translation, with or without a finding, to the
   * project's latest scored project-wide scan. Source and target come from the saved translation.
   */
  annotateTranslation(
    organizationSlug: string,
    projectId: string,
    body: QaTranslationAnnotationBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports", "annotations"),
      { method: "POST", body, ...options },
    );
  }

  promoteFindings(
    organizationSlug: string,
    projectId: string,
    body: GoSvcRecord,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "projects", projectId, "qa-reports", "findings", "promote"),
      { method: "POST", body, ...options },
    );
  }
}
