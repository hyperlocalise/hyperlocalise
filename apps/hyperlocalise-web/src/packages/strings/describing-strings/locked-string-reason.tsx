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
import { useIntl, type IntlShape } from "react-intl";

import { contentEditorLockedStringMessages } from "./locked-string.messages";
import { contentEditorOutsideTaskMessages } from "./outside-task-badge.messages";
import { contentEditorSourceReviewMessages } from "./source-review.messages";
import type { ContentEditorSegment } from "./string-types";
import { formatDay } from "@/lib/time-zone/format-timestamp";

type ReadOnlySegment = Pick<
  ContentEditorSegment,
  "isLocked" | "lockedBy" | "outsideTask" | "sourceReviewPending"
>;

/**
 * Why a string can't be translated now, as one sentence. A locked string says who locked it when
 * we know, and otherwise who can unlock it.
 */
export function formatLockedStringReason(
  intl: IntlShape,
  segment: ReadOnlySegment,
  canUnlock: boolean,
): string {
  if (segment.isLocked && segment.lockedBy) {
    return intl.formatMessage(contentEditorLockedStringMessages.lockedBy, {
      name: segment.lockedBy.name,
      date: formatDay(segment.lockedBy.at, intl),
    });
  }
  if (segment.isLocked) {
    return intl.formatMessage(
      canUnlock
        ? contentEditorLockedStringMessages.lockedBanner
        : contentEditorLockedStringMessages.lockedAskToUnlock,
    );
  }
  return intl.formatMessage(
    segment.sourceReviewPending
      ? contentEditorSourceReviewMessages.banner
      : contentEditorOutsideTaskMessages.banner,
  );
}

/** Why a string can't be translated now, and who locked it when we know. */
export function LockedStringReason({
  segment,
  canUnlock = false,
}: {
  segment: ReadOnlySegment;
  /** The person has an Unlock button beside this text. */
  canUnlock?: boolean;
}) {
  return formatLockedStringReason(useIntl(), segment, canUnlock);
}
