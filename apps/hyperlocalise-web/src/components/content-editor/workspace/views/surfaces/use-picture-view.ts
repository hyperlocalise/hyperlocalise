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
import { useEffect, useMemo } from "react";

import type { StudioView } from "@/packages/content-editor/arranging-pictures/use-studio-keys";
import type { ContentEditorWorkspaceOrchestrator } from "../../content-editor-workspace-orchestrator";

/**
 * How much room the open image or video gets. The wide view also takes the room of the other
 * panels. `isPicture` is unknown while a string loads, such as after a change of language.
 */
export function usePictureView(
  { ui, layout }: ContentEditorWorkspaceOrchestrator,
  isPicture: boolean | undefined,
) {
  const onViewChange = useMemo(
    () => (view: StudioView) => {
      ui.setPictureView(view);
      layout.setWideForPicture(view !== "studio");
    },
    [ui, layout],
  );
  // Only a picture has the way back, so another file or panel gets its usual place.
  useEffect(() => {
    if (isPicture === false) onViewChange("studio");
  }, [isPicture, onViewChange]);
  useEffect(() => () => onViewChange("studio"), [onViewChange]);
  return { view: ui.pictureView, onViewChange };
}
