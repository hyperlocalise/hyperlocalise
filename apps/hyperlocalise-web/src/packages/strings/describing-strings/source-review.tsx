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
import { createContext, useContext } from "react";
import { FormattedMessage } from "react-intl";

import { LockedIcon, LockedLabel } from "@/components/ui/locked";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { contentEditorSourceReviewMessages as messages } from "@/packages/strings/describing-strings/source-review.messages";
import type { ContentEditorSegment } from "./string-types";

export type ContentEditorSourceReview = {
  isPending: boolean;
  /** Approves the strings' source text, and tells the person when it fails. */
  approve: (segmentIds: string[]) => Promise<void>;
};

/**
 * Set by a workspace whose project reviews source text before translation, for people who may
 * approve it; null for everyone else.
 */
export const ContentEditorSourceReviewContext = createContext<ContentEditorSourceReview | null>(
  null,
);

export function useContentEditorSourceReview() {
  return useContext(ContentEditorSourceReviewContext);
}

/** A string whose source text waits for approval, so that nobody can translate it yet. */
export function ContentEditorSourceReviewBadge({ size }: { size?: "sm" | "default" }) {
  return (
    <LockedLabel kind="locked" size={size}>
      <FormattedMessage {...messages.badge} />
    </LockedLabel>
  );
}

type ReviewedSegment = Pick<ContentEditorSegment, "id" | "isLocked" | "sourceReviewPending">;

/** Shown on a waiting string to people who may approve its source text. */
export function ContentEditorApproveSourceButton({ segment }: { segment: ReviewedSegment }) {
  const review = useContentEditorSourceReview();
  if (!review || !segment.sourceReviewPending) return null;
  return (
    <Button
      type="button"
      size="xs"
      pending={review.isPending}
      onClick={() => void review.approve([segment.id])}
    >
      <FormattedMessage {...messages.approve} />
    </Button>
  );
}

/** Says why a waiting string cannot be translated yet, above its translation. */
export function ContentEditorSourceReviewNotice({ segment }: { segment: ReviewedSegment }) {
  if (!segment.sourceReviewPending) return null;
  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
      <LockedIcon kind="locked" size="sm" />
      <Text size="xsmall">
        <FormattedMessage {...messages.banner} />
      </Text>
      <ContentEditorApproveSourceButton segment={segment} />
    </Row>
  );
}
