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
import { useCallback } from "react";
import { useIntl } from "react-intl";

import { useCopy } from "@/components/ui/use-copy";
import { contentEditorSegmentActionsMessages as messages } from "@/packages/content-editor/changing-strings/string-actions.messages";

import { useContentEditorResults } from "./use-results";

/** Copies the link to a string from a menu, which has closed by then, so the string says it. */
export function useCopyStringLink() {
  const intl = useIntl();
  const { copy } = useCopy();
  const results = useContentEditorResults();

  return useCallback(
    async (segmentId: string | undefined, url: string) => {
      if (await copy(url)) {
        results.showOnString(segmentId, { title: intl.formatMessage(messages.linkCopied) });
      }
    },
    [copy, intl, results],
  );
}
