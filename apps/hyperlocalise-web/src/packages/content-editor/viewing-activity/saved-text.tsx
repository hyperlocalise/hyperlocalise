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

import { Text } from "@/components/ui/typography";
import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";

import { stringHistoryMessages as messages } from "./string-history.messages";

/** A text marked against the one before it, when that one is known. */
export function SavedText({
  before,
  after,
  locale,
}: {
  before: string | undefined;
  after: string;
  locale: string;
}) {
  if (!after && !before) {
    return (
      <Text size="small" fontStyle="italic" tone="subtle">
        <FormattedMessage {...messages.emptyText} />
      </Text>
    );
  }
  return (
    <Text
      size="small"
      lineHeight="relaxed"
      breakBehavior="word"
      preserveWhitespace
      lang={locale}
      dir="auto"
    >
      <RevisionDiffText before={before ?? after} after={after} locale={locale} />
    </Text>
  );
}
