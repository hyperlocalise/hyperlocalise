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
import { contentLang } from "@/lib/i18n/content-language";
import { FormattedMessage } from "react-intl";

import { Text } from "@/components/ui/typography";
import type { MemoryEntry } from "@/packages/memories/describing-entries/memory-entry";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { memoryEntryPairMessages as messages } from "./memory-entry-pair.messages";

/** An entry in the question that deletes it. */
export function MemoryEntryPair({
  entry,
}: {
  entry: Pick<MemoryEntry, "sourceText" | "targetText"> &
    Partial<Pick<MemoryEntry, "sourceLocale" | "targetLocale">>;
}) {
  return (
    <Text tagName="span" size="inherit" lineClamp={2}>
      <FormattedMessage
        {...messages.deletePreviewPair}
        values={{
          sourceText: (
            <Text
              tagName="span"
              weight="medium"
              size="inherit"
              dir="auto"
              lang={contentLang(entry.sourceLocale)}
            >
              <MessageText text={entry.sourceText} />
            </Text>
          ),
          targetText: (
            <Text tagName="span" size="inherit" dir="auto" lang={contentLang(entry.targetLocale)}>
              <MessageText text={entry.targetText} />
            </Text>
          ),
        }}
      />
    </Text>
  );
}
