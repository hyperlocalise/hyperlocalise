"use client";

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
import { useCallback } from "react";
import { useIntl } from "react-intl";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";

/** Says why AI work was refused when the AI credit is used up, and null for any other failure. */
export function useAiRefusal() {
  const intl = useIntl();
  return useCallback(
    (cause: unknown) =>
      isAiCreditExhaustedError(cause)
        ? intl.formatMessage(aiCreditExhaustedMessages.exhausted)
        : null,
    [intl],
  );
}
