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
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { selectPanelLocaleFocus } from "../content-editor-workspace-view-model";

/** Says which language a panel shows when it follows a Multilingual cell, not the file's. */
export const ContentEditorPanelLocaleNote = observer(function ContentEditorPanelLocaleNote({
  segmentId,
}: {
  segmentId: string;
}) {
  const intl = useIntl();
  const store = useContentEditorWorkspace();
  const focus = selectPanelLocaleFocus(store, segmentId);
  if (!focus) {
    return null;
  }
  return (
    <Box paddingBottom="1u">
      <Text size="small" tone="subtle" data-panel-locale={focus.locale}>
        <FormattedMessage
          {...contentEditorSideBySidePanelMessages.panelLocaleNote}
          values={{ language: formatLocaleDisplayName(intl, focus.locale) }}
        />
      </Text>
    </Box>
  );
});
