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
import { FormattedMessage } from "react-intl";

import { Badge, type BadgeProps } from "@/components/ui/badge";

import { contentEditorHiddenStringMessages } from "@/packages/strings/describing-strings/hidden-string-badge.messages";

export function ContentEditorHiddenStringBadge({ size }: { size?: BadgeProps["size"] }) {
  return (
    <Badge intent="neutral" appearance="outline" weight="regular" size={size}>
      <FormattedMessage {...contentEditorHiddenStringMessages.hidden} />
    </Badge>
  );
}
