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
"use client";

import { useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import type {
  ReviewedString,
  ReviewFilters,
} from "@/packages/releases/reviewing-releases/release-review";
import { ReleaseReviewDialog } from "@/packages/releases/reviewing-releases/release-review-dialog";
import { releaseReviewDialogMessages as messages } from "@/packages/releases/reviewing-releases/release-review-dialog.messages";

import type { DistributionsScope } from "./distributions-api";
import { useReleasePublishing, useReleaseReviewQuery } from "./use-release-publishing";

/** Loads a review and publishes it. Mount it when it opens. */
export function WorkspaceReleaseReviewDialog({
  scope,
  distribution,
  filters,
  canPublish,
  onFiltersChange,
  onClose,
  onPublished,
}: {
  scope: DistributionsScope;
  distribution: Pick<Distribution, "id" | "name" | "branchName" | "destinationName">;
  filters: ReviewFilters;
  canPublish: boolean;
  onFiltersChange: (filters: ReviewFilters) => void;
  onClose: () => void;
  onPublished: () => Promise<void>;
}) {
  const intl = useIntl();
  /** The review in which the reviewer agreed to empty languages. A newer one asks again. */
  const [acknowledgedPreviewId, setAcknowledgedPreviewId] = useState<string | null>(null);
  const review = useReleaseReviewQuery(
    scope,
    distribution.id,
    intl.formatMessage(messages.loadFailed),
  );
  const { phase, publish, checkStatus } = useReleasePublishing({
    scope,
    distributionId: distribution.id,
    onStale: () => {
      setAcknowledgedPreviewId(null);
      return review.refetch();
    },
    onPublished,
  });
  const acknowledged = review.data !== undefined && acknowledgedPreviewId === review.data.previewId;

  function renderEditorLink({ sourcePath, locale, keyId }: ReviewedString) {
    const href = buildProjectSourceFileContentEditorHref(
      scope.organizationSlug,
      scope.projectId,
      sourcePath,
      locale,
      distribution.branchName,
    );
    return <OrgNavLink href={keyId ? `${href}&segment=${encodeURIComponent(keyId)}` : href} />;
  }

  return (
    <ReleaseReviewDialog
      distribution={distribution}
      review={review}
      phase={phase}
      acknowledged={acknowledged}
      filters={filters}
      canPublish={canPublish}
      renderEditorLink={renderEditorLink}
      onAcknowledgedChange={(checked) =>
        setAcknowledgedPreviewId(checked ? (review.data?.previewId ?? null) : null)
      }
      onFiltersChange={onFiltersChange}
      onPublish={(current) => void publish(current, acknowledged)}
      onCheckStatus={(previewId) => void checkStatus(previewId)}
      onClose={onClose}
    />
  );
}
