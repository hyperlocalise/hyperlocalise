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
import { useState } from "react";

import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import { Box } from "@/components/ui/layout/box";
import { useViewToolbarExtension } from "@/components/ui/view-toolbar-connected";
import type { ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { savedViewsExtension } from "@/packages/workspace/saving-views/view-toolbar-saved-views";

import {
  contentEditorQueueViewFormat,
  type ContentEditorQueueViewState,
} from "@/packages/content-editor/filtering-strings/saved-view-format";

/**
 * The person's saved views of the strings in this project, shared by all its files. It adds them to
 * the editor's toolbar, and shows the form for a view where it is placed.
 */
export function ContentEditorSavedViews({
  toolbar,
  organizationSlug,
  projectId,
  state,
  onOpen,
}: {
  toolbar: ViewToolbarStore;
  organizationSlug: string;
  projectId: string;
  state: ContentEditorQueueViewState;
  onOpen: (state: ContentEditorQueueViewState) => void;
}) {
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    projectId,
    list: "content-editor",
    format: contentEditorQueueViewFormat,
    state,
    onOpen,
  });
  const [extension] = useState(() => savedViewsExtension(savedViews));
  useViewToolbarExtension(toolbar, extension);
  return (
    <Box paddingX="2u">
      <SavedViewEditor savedViews={savedViews} />
    </Box>
  );
}
