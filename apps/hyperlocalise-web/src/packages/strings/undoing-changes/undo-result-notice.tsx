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
import { CaretDownIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, type IntlShape, type MessageDescriptor } from "react-intl";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { LockedIcon } from "@/components/ui/locked";
import { SelectionResultNotice, type SelectionResult } from "@/components/ui/selection-result";
import { Text } from "@/components/ui/typography";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import type { SkippedString, SkippedStringReason } from "./skipped-string";
import { undoResultNoticeMessages as messages } from "./undo-result-notice.messages";

/** How many translations show before the rest is folded away. */
const STRINGS_SHOWN = 3;

const REASONS: Record<SkippedStringReason, { icon: ReactNode; label: MessageDescriptor }> = {
  changed: { icon: <PencilSimpleIcon aria-hidden weight="bold" />, label: messages.changed },
  locked: { icon: <LockedIcon kind="locked" size="sm" />, label: messages.locked },
  source_review: { icon: <LockedIcon kind="locked" size="sm" />, label: messages.sourceReview },
};

/** What an undo did, for `useSelectionResult`. */
export function undoSelectionResult(
  intl: IntlShape,
  { restoredCount, skippedCount }: { restoredCount: number; skippedCount: number },
): SelectionResult {
  return {
    title: intl.formatMessage(messages.restored, { count: restoredCount }),
    reasons:
      skippedCount > 0 ? [intl.formatMessage(messages.skipped, { count: skippedCount })] : [],
  };
}

/** What an undo did, with the translations it left alone and why. */
export function UndoResultNotice({
  result,
  skippedStrings,
  skippedCount,
  onDismiss,
}: {
  /** From `undoSelectionResult`. */
  result: SelectionResult;
  /** The first of them. The server names no more than 50. */
  skippedStrings: readonly SkippedString[];
  skippedCount: number;
  onDismiss: () => void;
}) {
  const shown =
    skippedStrings.length <= STRINGS_SHOWN + 1
      ? skippedStrings
      : skippedStrings.slice(0, STRINGS_SHOWN);
  const rest = skippedStrings.slice(shown.length);
  const notListed = skippedCount - skippedStrings.length;
  return (
    <Rows spacing="1u">
      <SelectionResultNotice result={result} onDismiss={onDismiss} />
      {shown.length > 0 ? (
        <Box paddingStart="3u">
          <Rows spacing="1u">
            <SkippedStrings strings={shown} />
            {rest.length > 0 ? (
              <Collapsible>
                <CollapsibleTrigger variant="text" size="xsmall">
                  <FormattedMessage
                    {...messages.more}
                    values={{ count: skippedCount - shown.length }}
                  />
                  <CaretDownIcon aria-hidden className="size-3.5 group-aria-expanded:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent paddingTop="1u">
                  <Rows spacing="1u">
                    <SkippedStrings strings={rest} />
                    {notListed > 0 ? (
                      <Text size="xsmall" tone="subtle">
                        <FormattedMessage {...messages.notListed} values={{ count: notListed }} />
                      </Text>
                    ) : null}
                  </Rows>
                </CollapsibleContent>
              </Collapsible>
            ) : null}
          </Rows>
        </Box>
      ) : null}
    </Rows>
  );
}

function SkippedStrings({ strings }: { strings: readonly SkippedString[] }) {
  return (
    <List spacing="1u">
      {strings.map((string) => {
        const { icon, label } = REASONS[string.reason];
        return (
          <Box key={`${string.externalStringId}:${string.targetLocale}`} tagName="li">
            <Row spacing="1u" wrap="wrap" alignY="center">
              <Text tagName="span" size="xsmall" tone="subtle" font="mono" breakBehavior="anywhere">
                {string.key}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                <Language locale={string.targetLocale} show="code" />
              </Text>
              <Text tagName="span" size="xsmall" tone="warn">
                <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                  {icon}
                  <FormattedMessage {...label} />
                </Row>
              </Text>
            </Row>
            <Text
              size="small"
              breakBehavior="word"
              preserveWhitespace
              lineClamp={2}
              lineHeight="loose"
              dir="auto"
              lang=""
            >
              <MessageText text={string.sourceText} />
            </Text>
          </Box>
        );
      })}
    </List>
  );
}
