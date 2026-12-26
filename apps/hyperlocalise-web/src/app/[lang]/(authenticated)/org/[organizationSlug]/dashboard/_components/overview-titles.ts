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
import type { IntlShape } from "react-intl";

import type {
  OverviewJobKind,
  OverviewResolvedTitle,
} from "@/packages/workspace/viewing-overview/overview";

import { jobsPageViewMessages } from "../../jobs/_components/jobs-page-view.messages";

const JOB_KIND_MESSAGES = {
  translation: jobsPageViewMessages.kindTranslation,
  research: jobsPageViewMessages.kindResearch,
  review: jobsPageViewMessages.kindReview,
  proofread: jobsPageViewMessages.kindProofread,
  sync: jobsPageViewMessages.kindSync,
  asset_management: jobsPageViewMessages.kindAssetManagement,
} as const;

export function formatOverviewTitle(title: OverviewResolvedTitle, intl: IntlShape) {
  switch (title.kind) {
    case "text":
      return title.text;
    case "review":
      return intl.formatMessage(jobsPageViewMessages.reviewJobName, { criteria: title.criteria });
    case "sync":
      return intl.formatMessage(jobsPageViewMessages.syncJobName, {
        direction:
          title.direction ?? intl.formatMessage(jobsPageViewMessages.syncDirectionFallback),
        connector: title.connectorKind,
      });
    case "id":
      return title.id;
  }
}

export function formatOverviewJobKind(
  jobKind: OverviewJobKind | null,
  jobType: string | null,
  intl: IntlShape,
) {
  if (!jobKind) {
    return null;
  }

  if (jobKind === "translation" && jobType) {
    return intl.formatMessage(jobsPageViewMessages.kindTranslationWithType, { type: jobType });
  }

  return intl.formatMessage(JOB_KIND_MESSAGES[jobKind]);
}
