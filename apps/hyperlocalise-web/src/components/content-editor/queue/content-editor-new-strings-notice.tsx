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

import { ContentEditorNewStringsNotice } from "@/packages/content-editor/browsing-strings/new-strings-notice";

import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";

/** The notice of new strings, for the file that is open. */
export const ContentEditorWorkspaceNewStringsNotice = observer(
  function ContentEditorWorkspaceNewStringsNotice() {
    const liveSync = useContentEditorLiveSync();
    if (!liveSync) return null;
    return (
      <ContentEditorNewStringsNotice
        isWaiting={liveSync.newStrings.isWaiting}
        onShow={() => void liveSync.showNewStrings()}
      />
    );
  },
);
