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

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/primitives/cn";

import { contentEditorSourceChangedMessages } from "@/components/content-editor/shared/content-editor.messages";

/** Marks a translation whose source text changed after it was written or approved. */
export function ContentEditorSourceChangedBadge({ className }: { className?: string }) {
  const intl = useIntl();
  return (
    <Badge
      variant="outline"
      title={intl.formatMessage(contentEditorSourceChangedMessages.tooltip)}
      className={cn(
        "border-amber-500/40 font-normal text-amber-700 dark:text-amber-400",
        className,
      )}
    >
      <FormattedMessage {...contentEditorSourceChangedMessages.badge} />
    </Badge>
  );
}
