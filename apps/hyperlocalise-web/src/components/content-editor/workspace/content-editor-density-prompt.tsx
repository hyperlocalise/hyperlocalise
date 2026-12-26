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

import { useEditorRowPreferences } from "@/components/user-preferences/user-preferences-provider";
import { ContentEditorCompactRowsPrompt } from "@/packages/content-editor/choosing-row-size/compact-rows-prompt";

import { useContentEditorRowPreferenceActions } from "./content-editor-row-preferences";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";

/**
 * One-time card for people whose account is on Comfortable rows (everyone who used
 * the editor before Compact existed). Either answer closes it for good.
 */
export const ContentEditorDensityPrompt = observer(function ContentEditorDensityPrompt({
  className,
}: {
  className?: string;
}) {
  const store = useContentEditorWorkspace();
  const account = useEditorRowPreferences();
  const { setDensity } = useContentEditorRowPreferenceActions();

  // Wait for the account: the browser's copy may be stale, and new accounts start Compact.
  if (
    !account ||
    account.editorDensity !== "comfortable" ||
    store.guidance.hasSeen(CONTENT_EDITOR_TIPS.densityPrompt)
  ) {
    return null;
  }
  const markSeen = () => store.guidance.markSeen(CONTENT_EDITOR_TIPS.densityPrompt);

  return (
    <ContentEditorCompactRowsPrompt
      className={className}
      onKeep={markSeen}
      onTry={() => {
        markSeen();
        setDensity("compact");
      }}
    />
  );
});
