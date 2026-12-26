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
import { FormattedDate, FormattedMessage } from "react-intl";

import { contentEditorLockedStringMessages } from "./locked-string.messages";
import { contentEditorOutsideTaskMessages } from "./outside-task-badge.messages";
import { contentEditorSourceReviewMessages } from "./source-review.messages";
import type { ContentEditorSegment } from "./string-types";

type ReadOnlySegment = Pick<
  ContentEditorSegment,
  "isLocked" | "lockedBy" | "outsideTask" | "sourceReviewPending"
>;

/** Why a string can't be translated now, and who locked it when we know. */
export function LockedStringReason({ segment }: { segment: ReadOnlySegment }) {
  if (segment.isLocked && segment.lockedBy) {
    return (
      <FormattedMessage
        {...contentEditorLockedStringMessages.lockedBy}
        values={{
          name: segment.lockedBy.name,
          date: <FormattedDate value={segment.lockedBy.at} month="short" day="numeric" />,
        }}
      />
    );
  }
  return (
    <FormattedMessage
      {...(segment.isLocked
        ? contentEditorLockedStringMessages.lockedBanner
        : segment.sourceReviewPending
          ? contentEditorSourceReviewMessages.banner
          : contentEditorOutsideTaskMessages.banner)}
    />
  );
}
