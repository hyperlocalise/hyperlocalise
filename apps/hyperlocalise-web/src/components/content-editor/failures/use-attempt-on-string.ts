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
import { useIntl, type MessageDescriptor } from "react-intl";

import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";

import { useContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";

/** Runs an action on one string, such as an upload or an AI request, and says under it if it fails. Resolves when it is over. */
export function useAttemptOnString() {
  const intl = useIntl();
  const failures = useContentEditorFailures();

  return useCallback(
    (segmentId: string, title: MessageDescriptor, run: () => unknown) =>
      failures.attempt(segmentId, intl.formatMessage(title), async () => {
        try {
          await run();
        } catch (error) {
          if (!isAiCreditExhaustedError(error)) throw error;
          throw new Error(intl.formatMessage(aiCreditExhaustedMessages.exhausted), {
            cause: error,
          });
        }
      }),
    [failures, intl],
  );
}
