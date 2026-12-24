"use client";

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
import { StatusBadge, StatusMark, type StatusKind } from "@/components/ui/status-badge";
import type { MessageDescriptor } from "react-intl";
import { FormattedMessage, useIntl } from "react-intl";

import { contentEditorSegmentStatusMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegmentStatus } from "@/components/content-editor/shared/types";

export function getSegmentStatusMessage(status: ContentEditorSegmentStatus): MessageDescriptor {
  switch (status) {
    case "reviewed":
      return contentEditorSegmentStatusMessages.reviewed;
    case "needs_review":
      return contentEditorSegmentStatusMessages.needsReview;
    case "skipped":
      return contentEditorSegmentStatusMessages.skipped;
    default:
      return contentEditorSegmentStatusMessages.pending;
  }
}

const SEGMENT_STATUS_KINDS = {
  pending: "queued",
  needs_review: "waiting",
  reviewed: "done",
  skipped: "stopped",
} as const satisfies Record<ContentEditorSegmentStatus, StatusKind>;

/**
 * Hidden TMS strings are not translator work. Prefer the Hidden badge over
 * the Untranslated (pending) status label so they are not confused.
 */
export function shouldShowSegmentStatusBadge(
  status: ContentEditorSegmentStatus,
  isHidden?: boolean,
) {
  return !(isHidden === true && status === "pending");
}

/** The status of a string as a circle, for narrow rows. */
export function SegmentStatusMark({ status }: { status: ContentEditorSegmentStatus }) {
  const intl = useIntl();
  const statusLabel = intl.formatMessage(getSegmentStatusMessage(status));

  return (
    <StatusMark
      status={SEGMENT_STATUS_KINDS[status]}
      label={intl.formatMessage(contentEditorSegmentStatusMessages.statusDotAria, {
        status: statusLabel,
      })}
    />
  );
}

export function SegmentStatusBadge({ status }: { status: ContentEditorSegmentStatus }) {
  return (
    <StatusBadge status={SEGMENT_STATUS_KINDS[status]}>
      <FormattedMessage {...getSegmentStatusMessage(status)} />
    </StatusBadge>
  );
}
