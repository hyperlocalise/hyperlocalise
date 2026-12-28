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
import { GearIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";

import { contentEditorStyleGuidePanelMessages as messages } from "./style-guide-panel.messages";

import type { GuidanceState } from "./guideline-panel";

/** The style guide alone, for plans without guidelines. */
export function StyleGuidePanel({
  isRefreshing,
  styleGuide: { content, isPending, isError, refetch },
  settingsLink,
}: {
  isRefreshing: boolean;
  styleGuide: GuidanceState & { content: string };
  /** A link to where the style guide is edited, for people who can. */
  settingsLink?: ReactElement;
}) {
  const intl = useIntl();

  return (
    <ScrollArea height="fill">
      <Box
        display="flex"
        flexDirection="column"
        spacing="2u"
        paddingX="2u"
        paddingY="1.5u"
        aria-busy={isRefreshing}
      >
        {isPending ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </Text>
        ) : isError ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.loadError} />}
            onRetry={refetch}
          />
        ) : (
          <MarkdownPreview
            value={content}
            emptyMessage={intl.formatMessage(messages.empty)}
            variant="minimal"
            className="bg-transparent"
          />
        )}
        {settingsLink ? (
          <Box>
            <Button variant="outline" size="sm" render={settingsLink}>
              <GearIcon data-icon="inline-start" />
              <FormattedMessage {...messages.editInSettings} />
            </Button>
          </Box>
        ) : null}
      </Box>
    </ScrollArea>
  );
}
