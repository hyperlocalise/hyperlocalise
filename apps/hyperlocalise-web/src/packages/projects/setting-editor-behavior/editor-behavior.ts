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
/** What happens to approved translations when their source text changes. */
export type ApprovedTranslationsOnSourceChange = "stay_approved" | "needs_review";

/** What a translation needs before the project delivers it. */
export type ProjectDeliveryRequirement = "any" | "approved" | "one_review" | "two_reviews";

/** How the content editor of a project behaves. */
export type EditorBehavior = {
  automaticallyGroupIdenticalStrings: boolean;
  approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange;
  /** An older server leaves it out; treat that as `any`. */
  deliveryRequirement?: ProjectDeliveryRequirement;
  sourceTextEditable: boolean;
  /** An older server leaves it out; treat that as off. */
  sourceReviewRequired?: boolean;
};

/** Each setting saves by itself. */
export type EditorBehaviorChange =
  | { automaticallyGroupIdenticalStrings: boolean }
  | { approvedTranslationsOnSourceChange: ApprovedTranslationsOnSourceChange }
  | { deliveryRequirement: ProjectDeliveryRequirement }
  | { sourceTextEditable: boolean }
  | { sourceReviewRequired: boolean };

/** How many strings merging identical ones would bring together. */
export type GroupingPreview = { affectedOccurrences: number; groups: number };
