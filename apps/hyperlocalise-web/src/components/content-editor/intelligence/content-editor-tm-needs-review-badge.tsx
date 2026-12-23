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
import { useIntl } from "react-intl";

import { contentEditorTmNeedsReviewBadgeMessages as messages } from "@/components/content-editor/intelligence/content-editor-tm-needs-review-badge.messages";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Marks a translation memory match from an entry that is pending review. */
export function ContentEditorTmNeedsReviewBadge({ className }: { className?: string }) {
  const intl = useIntl();
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Badge variant="warning" className={className} data-tm-needs-review="" />}
      >
        {intl.formatMessage(messages.needsReview)}
      </TooltipTrigger>
      <TooltipContent>{intl.formatMessage(messages.needsReviewHint)}</TooltipContent>
    </Tooltip>
  );
}
