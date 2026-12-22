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
import { toast } from "sonner";

import { contentEditorSyncStatusMessages as messages } from "./content-editor-sync-status.messages";

/** Copies text the server refused, and says whether that worked. */
export function useCopyText() {
  const intl = useIntl();
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(intl.formatMessage(messages.copied));
    } catch {
      toast.error(intl.formatMessage(messages.copyFailed));
    }
  };
}
