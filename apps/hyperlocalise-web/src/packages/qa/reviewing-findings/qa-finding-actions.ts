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
import type { MqmDimension, MqmSeverity, MqmSubcategory } from "@/packages/qa/setting-checks/mqm";

/** What kind of error it is, and how bad. */
export type QaFindingClassification = {
  dimension: MqmDimension;
  subcategory: MqmSubcategory | null;
  severity: MqmSeverity;
};

/** An error a reviewer marks in a translation. */
export type QaFindingAnnotation = QaFindingClassification & {
  /** UTF-16 offsets in the translation; without both, the error is in the whole string. */
  spanStart?: number;
  spanEnd?: number;
  comment?: string;
};

/** What people can do with findings. Each one rejects when it didn't work. */
export type QaFindingActions = {
  /** Asks AI why it flagged the string. */
  explain: (findingId: string) => Promise<unknown>;
  /** Marks an error in the string that the finding is about. */
  annotate: (findingId: string, annotation: QaFindingAnnotation) => Promise<unknown>;
  /** `reset` puts an automatic finding back on its check's default. */
  classify: (
    findingId: string,
    classification: QaFindingClassification | { reset: true },
  ) => Promise<unknown>;
  removeAnnotation: (findingId: string) => Promise<unknown>;
  review: (
    findingId: string,
    review: { status: "open" | "ignored"; reason: string },
  ) => Promise<unknown>;
  reviewMany: (review: {
    findingIds: string[];
    status: "ignored";
    reason: string;
  }) => Promise<unknown>;
  /** Turns the findings into queries. */
  createQueries: (findingIds: string[]) => Promise<unknown>;
  /** Loads the findings again, after something changed them. */
  refresh: () => Promise<void>;
};
