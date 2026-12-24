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
import { GitDiffIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import type { ContentEditorWorkspaceUiStore } from "@/components/content-editor/workspace/store/content-editor-workspace-ui-store";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

import { useContentEditorSavedVersions } from "./content-editor-saved-versions-context";
import { contentEditorTranslationChangesMessages as messages } from "./content-editor-translation-changes.messages";

/** The store that shows and hides changes, or null where the string has no saved versions. */
export function useContentEditorChangesToggle(segment: ContentEditorSegment | undefined) {
  const versions = useContentEditorSavedVersions(segment);
  const workspace = useOptionalCatWorkspace();
  return versions && workspace ? workspace.ui : null;
}

/** Shows or hides what changed in the open string's translation. */
export const ContentEditorShowChangesButton = observer(function ContentEditorShowChangesButton({
  segment,
}: {
  segment: ContentEditorSegment;
}) {
  const ui = useContentEditorChangesToggle(segment);
  if (!ui) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      onClick={() => ui.setTrackChanges(!ui.trackChanges)}
    >
      <GitDiffIcon className="size-3" aria-hidden />
      <FormattedMessage {...(ui.trackChanges ? messages.hideChanges : messages.showChanges)} />
    </Button>
  );
});

/** The same choice in the string menu. */
export const ContentEditorShowChangesMenuItem = observer(function ContentEditorShowChangesMenuItem({
  ui,
}: {
  ui: ContentEditorWorkspaceUiStore;
}) {
  return (
    <DropdownMenuItem onClick={() => ui.setTrackChanges(!ui.trackChanges)}>
      <GitDiffIcon className="size-4" aria-hidden />
      <FormattedMessage {...(ui.trackChanges ? messages.hideChanges : messages.showChanges)} />
    </DropdownMenuItem>
  );
});
