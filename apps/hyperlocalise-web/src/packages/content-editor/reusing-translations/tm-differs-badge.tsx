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

import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { contentEditorTmDiffersBadgeMessages as messages } from "./tm-differs-badge.messages";

/** Marks an exact translation memory match that says something else than the translation. */
export function ContentEditorTmDiffersBadge({ size }: { size?: BadgeProps["size"] }) {
  const intl = useIntl();
  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant="warning" size={size} data-tm-differs="" />}>
        {intl.formatMessage(messages.differs)}
      </TooltipTrigger>
      <TooltipContent>{intl.formatMessage(messages.differsHint)}</TooltipContent>
    </Tooltip>
  );
}
