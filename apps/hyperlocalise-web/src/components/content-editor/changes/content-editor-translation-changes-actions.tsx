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

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

import { useContentEditorSavedVersions } from "./content-editor-saved-versions-context";
import { showsChangesInPanel } from "./content-editor-changes-place";
import { contentEditorTranslationChangesMessages as messages } from "./content-editor-translation-changes.messages";

export type ContentEditorChangesToggle = { shown: boolean; toggle: () => void };

/**
 * Shows and hides changes, or null where the string has no saved versions. Compact rows have no
 * room for them, so there they show in the Activity panel, and only count as shown while that
 * panel is open. Call it from an observer component.
 */
export function useContentEditorChangesToggle(
  segment: ContentEditorSegment | undefined,
): ContentEditorChangesToggle | null {
  const versions = useContentEditorSavedVersions(segment);
  const workspace = useOptionalCatWorkspace();
  if (!versions || !workspace) return null;
  const { ui, layout } = workspace;
  const inPanel = showsChangesInPanel(workspace);
  const shown = ui.trackChanges && (!inPanel || layout.isVisible("activity"));
  return {
    shown,
    toggle: () => {
      ui.setTrackChanges(!shown);
      if (!shown && inPanel) ui.openDetailsTab("activity");
    },
  };
}

/** Shows or hides what changed in the open string's translation. */
export const ContentEditorShowChangesButton = observer(function ContentEditorShowChangesButton({
  segment,
}: {
  segment: ContentEditorSegment;
}) {
  const changes = useContentEditorChangesToggle(segment);
  if (!changes) return null;
  return (
    <Button type="button" variant="ghost" size="xs" onClick={changes.toggle}>
      <GitDiffIcon className="size-3" aria-hidden />
      <FormattedMessage {...(changes.shown ? messages.hideChanges : messages.showChanges)} />
    </Button>
  );
});

/** The same choice in the string menu. */
export function ContentEditorShowChangesMenuItem({
  changes,
}: {
  changes: ContentEditorChangesToggle;
}) {
  return (
    <DropdownMenuItem onClick={changes.toggle}>
      <GitDiffIcon className="size-4" aria-hidden />
      <FormattedMessage {...(changes.shown ? messages.hideChanges : messages.showChanges)} />
    </DropdownMenuItem>
  );
}
