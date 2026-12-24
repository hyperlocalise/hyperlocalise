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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";

import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";
import { contentEditorNewStringsMessages as messages } from "./content-editor-new-strings.messages";

/**
 * Offers the strings a filtered or grouped list has gained. The list does not take them in by
 * itself, because its rows would move while someone works in them.
 */
export const ContentEditorNewStringsNotice = observer(function ContentEditorNewStringsNotice() {
  const intl = useIntl();
  const liveSync = useContentEditorLiveSync();
  if (!liveSync) return null;
  const isWaiting = liveSync.newStrings.isWaiting;
  return (
    // Always there, so that the notice is read out when it appears.
    <Box role="status" flexSize="fixed">
      {isWaiting ? (
        <Box
          display="flex"
          flexWrap="wrap"
          alignX="spaceBetween"
          alignY="center"
          spacing="1u"
          border="bottom"
          background="faint"
          paddingX="2u"
          paddingY="0.75u"
          textSize="small"
          textTone="subtle"
        >
          {intl.formatMessage(messages.added)}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void liveSync.showNewStrings()}
          >
            {intl.formatMessage(messages.show)}
          </Button>
        </Box>
      ) : null}
    </Box>
  );
});
