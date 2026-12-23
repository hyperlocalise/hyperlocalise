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

import { contentEditorSourceChangedMessages } from "@/components/content-editor/shared/content-editor.messages";

/** Marks a translation whose source text changed after it was written or approved. */
export function ContentEditorSourceChangedBadge() {
  const intl = useIntl();
  return (
    <Badge
      intent="warning"
      appearance="outline"
      weight="regular"
      title={intl.formatMessage(contentEditorSourceChangedMessages.tooltip)}
    >
      <FormattedMessage {...contentEditorSourceChangedMessages.badge} />
    </Badge>
  );
}
