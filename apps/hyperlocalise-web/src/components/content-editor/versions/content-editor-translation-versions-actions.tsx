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
import { CopySimpleIcon, GitDiffIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { isContentEditorSegmentReadOnly } from "@/components/content-editor/shared/content-editor-segment-read-only";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Button } from "@/components/ui/button";
import { DropdownMenuGroup, DropdownMenuItem } from "@/components/ui/dropdown-menu";

import {
  useContentEditorTranslationVersions,
  type ContentEditorTranslationVersions,
} from "./content-editor-translation-versions-context";
import { contentEditorTranslationVersionsMessages as messages } from "./content-editor-translation-versions.messages";
import { useKeepTranslationAlternative } from "./use-translation-alternatives";

/** Shows or hides what changed in the open string's translation. */
export const ContentEditorShowChangesButton = observer(function ContentEditorShowChangesButton({
  segment,
}: {
  segment: ContentEditorSegment;
}) {
  const versions = useContentEditorTranslationVersions(segment);
  const ui = useOptionalCatWorkspace()?.ui;
  if (!versions || !ui) return null;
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

/** The string menu's items for its versions. Render them only where the string has versions. */
export const ContentEditorTranslationVersionsMenuItems = observer(
  function ContentEditorTranslationVersionsMenuItems({
    segment,
    versions,
  }: {
    segment: ContentEditorSegment;
    versions: ContentEditorTranslationVersions;
  }) {
    const intl = useIntl();
    const ui = useOptionalCatWorkspace()?.ui;
    const keep = useKeepTranslationAlternative(versions, segment);
    const { targetText } = segment;
    const canKeep = versions.canEdit && !isContentEditorSegmentReadOnly(segment);
    const keepCurrent = async () => {
      try {
        await keep.mutateAsync(targetText);
        toast.success(intl.formatMessage(messages.kept));
      } catch {
        // The mutation says what went wrong.
      }
    };
    return (
      <DropdownMenuGroup>
        {ui ? (
          <DropdownMenuItem onClick={() => ui.setTrackChanges(!ui.trackChanges)}>
            <GitDiffIcon className="size-4" aria-hidden />
            <FormattedMessage
              {...(ui.trackChanges ? messages.hideChanges : messages.showChanges)}
            />
          </DropdownMenuItem>
        ) : null}
        {canKeep ? (
          <DropdownMenuItem disabled={targetText.trim() === ""} onClick={() => void keepCurrent()}>
            <CopySimpleIcon className="size-4" aria-hidden />
            <FormattedMessage {...messages.keepAlternative} />
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuGroup>
    );
  },
);
