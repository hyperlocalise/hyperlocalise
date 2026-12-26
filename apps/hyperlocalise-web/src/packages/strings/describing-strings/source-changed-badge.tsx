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
import { FormattedMessage, useIntl } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { contentEditorSourceChangedMessages } from "@/packages/strings/describing-strings/source-changed-badge.messages";

/**
 * Marks a translation whose source changed after it was written or approved. Pass `file` for a
 * translated image or video.
 */
export function ContentEditorSourceChangedBadge({ file = false }: { file?: boolean }) {
  const intl = useIntl();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <StatusBadge status="problem">
            <FormattedMessage {...contentEditorSourceChangedMessages.badge} />
          </StatusBadge>
        }
      />
      <TooltipContent>
        {intl.formatMessage(
          file
            ? contentEditorSourceChangedMessages.fileTooltip
            : contentEditorSourceChangedMessages.tooltip,
        )}
      </TooltipContent>
    </Tooltip>
  );
}
