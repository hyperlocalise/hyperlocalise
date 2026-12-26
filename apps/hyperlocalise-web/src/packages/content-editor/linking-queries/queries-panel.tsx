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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { PlusIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { emptyStateSourceLabel } from "@/packages/strings/describing-strings/empty-state-source-label";

import { contentEditorEditorIssuesSectionMessages as messages } from "./queries-panel.messages";

/** Says that the string has no queries yet. */
export function ContentEditorNoQueries({ sourceText }: { sourceText?: string }) {
  const source = emptyStateSourceLabel(sourceText);

  return (
    <Box display="flex" flexDirection="column" spacing="0.5u" paddingX="0.5u" paddingY="1u">
      <Text size="small" weight="medium" tone="content">
        {source ? (
          <FormattedMessage {...messages.emptyTitle} values={{ source }} />
        ) : (
          <FormattedMessage {...messages.emptyTitleUnnamed} />
        )}
      </Text>
      <Text size="small" tone="subtle">
        {source ? (
          <FormattedMessage {...messages.emptyDescription} values={{ source }} />
        ) : (
          <FormattedMessage {...messages.emptyDescriptionUnnamed} />
        )}
      </Text>
    </Box>
  );
}

/** The queries of the open string, filling the Queries panel. */
export function ContentEditorQueriesPanel({
  available,
  onCreate,
  children,
}: {
  /** False for a string that queries can't be linked to. */
  available: boolean;
  /** Left out for people who can't create queries. */
  onCreate?: () => void;
  /** The list of queries. */
  children: ReactNode;
}) {
  const intl = useIntl();

  return (
    <ScrollArea height="fill">
      <Box
        tagName="section"
        aria-label={intl.formatMessage(messages.title)}
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        paddingX="2u"
        paddingY="1.5u"
      >
        {available ? (
          <>
            {onCreate ? (
              <Box>
                <Button type="button" variant="outline" size="sm" onClick={onCreate}>
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.createIssue} />
                </Button>
              </Box>
            ) : null}
            {children}
          </>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.unavailable} />
          </Text>
        )}
      </Box>
    </ScrollArea>
  );
}
