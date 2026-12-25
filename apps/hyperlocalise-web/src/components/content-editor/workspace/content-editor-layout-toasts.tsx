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
import { reaction } from "mobx";
import { useEffect } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { formatContentEditorLayoutChange } from "@/packages/content-editor/arranging-panels/layout-labels";
import { contentEditorLayoutMessages as messages } from "@/packages/content-editor/arranging-panels/layout.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/** One toast at a time, so only the latest change offers Undo. */
export const CONTENT_EDITOR_LAYOUT_TOAST_ID = "content-editor-layout-change";

/**
 * Says what each layout change did, with Undo, and offers Unlock when the lock stops a
 * drag or close.
 */
export function ContentEditorLayoutToasts() {
  const intl = useIntl();
  const layout = useContentEditorWorkspace().layout;

  useEffect(() => {
    const disposeChange = reaction(
      () => layout.lastChange,
      (change) => {
        if (!change) {
          toast.dismiss(CONTENT_EDITOR_LAYOUT_TOAST_ID);
          return;
        }
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- A closed or moved panel has no place left to offer Undo.
        toast(formatContentEditorLayoutChange(intl, change.summary), {
          id: CONTENT_EDITOR_LAYOUT_TOAST_ID,
          action: {
            label: intl.formatMessage(messages.undo),
            onClick: () => layout.undoChange(change.id),
          },
        });
      },
    );
    const disposeBlocked = reaction(
      () => layout.blockedChangeCount,
      () => {
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- The panel snapped back and can be small, so it has no room to offer Unlock.
        toast(intl.formatMessage(messages.lockedToast), {
          id: CONTENT_EDITOR_LAYOUT_TOAST_ID,
          action: {
            label: intl.formatMessage(messages.unlock),
            onClick: () => layout.setLocked(false),
          },
        });
      },
    );
    return () => {
      disposeChange();
      disposeBlocked();
    };
  }, [intl, layout]);

  return null;
}
