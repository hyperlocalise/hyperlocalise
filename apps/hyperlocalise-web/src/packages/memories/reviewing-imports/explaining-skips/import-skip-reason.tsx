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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { memoryImportReviewMessages as messages } from "../memory-import-review.messages";

const REASONS: Partial<Record<string, MessageDescriptor>> = {
  same_locale: messages.reasonSameLocale,
  source_exists: messages.reasonSourceExists,
  repeated_in_file: messages.reasonRepeated,
  key_conflict: messages.reasonKeyConflict,
  missing_text: messages.reasonMissingText,
  invalid_locale: messages.reasonInvalidLocale,
  invalid_tu: messages.reasonInvalidUnit,
  over_limit: messages.reasonOverLimit,
  changed_meanwhile: messages.reasonChangedMeanwhile,
};

/** Why an import leaves a unit out, in words. */
export function ImportSkipReason({ reason, locale }: { reason: string; locale?: string }) {
  const intl = useIntl();
  if (reason === "locale_skipped" && locale) {
    return (
      <FormattedMessage
        {...messages.reasonLocaleSkipped}
        values={{ language: formatLocaleDisplayName(intl, locale) }}
      />
    );
  }
  return <FormattedMessage {...(REASONS[reason] ?? messages.reasonOther)} />;
}
