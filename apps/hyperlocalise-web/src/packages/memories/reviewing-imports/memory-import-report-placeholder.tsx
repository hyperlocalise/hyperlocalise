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
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";

import { memoryImportReportMessages as messages } from "./memory-import-report.messages";

/** Holds the place of the report while it loads, or says why there is none. */
export function MemoryImportReportPlaceholder({
  state,
  onRetry,
}: {
  /** "unavailable" when the report is gone or people may not see it. */
  state: "loading" | "unavailable" | "failed";
  onRetry: () => void;
}) {
  const intl = useIntl();
  if (state === "loading") {
    return (
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="wide"
        display="grid"
        spacing="2u"
        aria-label={intl.formatMessage(messages.loading)}
      >
        <Skeleton height={8} width={48} />
        <Columns spacing="4u" collapseBelow="large">
          <Column width="fluid">
            <Rows spacing="3u">
              <Skeleton height={16} width="full" />
              <Skeleton height={20} width="full" />
              <Skeleton height={56} width="full" />
            </Rows>
          </Column>
          <Column width="19rem">
            <Skeleton height={56} width="full" />
          </Column>
        </Columns>
      </Box>
    );
  }
  const unavailable = state === "unavailable";
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="article"
      display="flex"
      flexDirection="column"
      spacing="2u"
      paddingY="6u"
    >
      <LoadError
        titleTagName="h1"
        title={
          <FormattedMessage {...(unavailable ? messages.unavailableTitle : messages.errorTitle)} />
        }
        description={
          <FormattedMessage
            {...(unavailable ? messages.unavailableDescription : messages.errorDescription)}
          />
        }
        onRetry={unavailable ? undefined : onRetry}
      />
    </Box>
  );
}
