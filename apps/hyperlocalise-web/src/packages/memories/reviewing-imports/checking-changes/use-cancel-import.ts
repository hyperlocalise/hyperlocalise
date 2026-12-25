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
import { useState } from "react";
import { useIntl } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";

import { memoryImportReviewMessages as messages } from "../memory-import-review.messages";

/** Cancels an import. The page is left after that, so its buttons stay off. */
export function useCancelImport(onCancel: () => Promise<unknown>, failure: FailureNoticeState) {
  const intl = useIntl();
  const [isCancelled, setIsCancelled] = useState(false);
  const cancelling = useAction({
    onStart: failure.clear,
    run: onCancel,
    onDone: () => setIsCancelled(true),
    onFail: (_, error) => failure.show(intl.formatMessage(messages.cancelFailed), error),
  });
  return { start: () => cancelling.start(undefined), isPending: cancelling.isPending, isCancelled };
}
