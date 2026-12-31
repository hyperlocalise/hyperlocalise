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

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Section } from "@/components/ui/section";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

import type { EmailLayout, EmailPreview } from "./emails";
import { writingEmailsMessages as messages } from "./writing-emails.messages";

/** The email as its reader gets it, about made-up work. */
export function EmailPreviewSection({
  preview,
  isError,
  onRetry,
  layout,
  onLayoutChange,
}: {
  preview: EmailPreview | null;
  isError: boolean;
  onRetry: () => void;
  layout: EmailLayout;
  onLayoutChange: (layout: EmailLayout) => void;
}) {
  const intl = useIntl();
  return (
    <Section
      level="group"
      title={<FormattedMessage {...messages.previewTitle} />}
      actions={
        <SegmentedControl
          size="compact"
          aria-label={intl.formatMessage(messages.previewLayout)}
          value={layout}
          onValueChange={onLayoutChange}
        >
          <SegmentedControlItem value="single">
            <FormattedMessage {...messages.previewAlone} />
          </SegmentedControlItem>
          <SegmentedControlItem value="grouped">
            <FormattedMessage {...messages.previewGrouped} />
          </SegmentedControlItem>
        </SegmentedControl>
      }
    >
      <Rows spacing="1u">
        {layout === "grouped" ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.groupedHelp} />
          </Text>
        ) : null}
        {isError ? (
          <LoadError title={<FormattedMessage {...messages.previewFailed} />} onRetry={onRetry} />
        ) : preview ? (
          <Box border="standard" borderRadius="large" overflow="hidden">
            <Box padding="1.5u" border="bottom">
              <Text size="small" weight="medium" breakBehavior="word">
                {preview.subject}
              </Text>
            </Box>
            {/* Nothing in the email can run, and its links open nothing. */}
            <iframe
              title={intl.formatMessage(messages.previewFrame)}
              sandbox=""
              srcDoc={preview.html}
              className="block h-120 w-full border-0"
            />
          </Box>
        ) : (
          <Skeleton
            role="status"
            aria-label={intl.formatMessage(messages.previewLoading)}
            height={120}
            width="full"
          />
        )}
      </Rows>
    </Section>
  );
}
