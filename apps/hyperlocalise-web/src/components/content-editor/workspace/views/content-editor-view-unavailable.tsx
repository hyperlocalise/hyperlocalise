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
import { createElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import type { ContentEditorViewDefinition } from "./content-editor-view-registry";
import { contentEditorViewUnavailableMessages as messages } from "./content-editor-view-registry.messages";

/** Takes a view's place when it doesn't apply to the open file, so the layout stays put. */
export function ContentEditorViewUnavailable({ view }: { view: ContentEditorViewDefinition }) {
  const intl = useIntl();
  return (
    <Box
      role="status"
      data-view-unavailable={view.id}
      display="flex"
      height="full"
      minHeight="0"
      flexDirection="column"
      alignY="center"
      alignX="center"
      spacing="1u"
      paddingX="3u"
      paddingY="4u"
      textAlign="center"
    >
      {createElement(view.icon, { className: "size-5 text-muted-foreground", "aria-hidden": true })}
      <Text size="small" weight="medium" tone="content">
        <FormattedMessage {...messages.title} />
      </Text>
      <p className="max-w-64 text-xs text-muted-foreground">
        <FormattedMessage
          {...messages.description}
          values={{ panel: intl.formatMessage(view.title) }}
        />
      </p>
    </Box>
  );
}
