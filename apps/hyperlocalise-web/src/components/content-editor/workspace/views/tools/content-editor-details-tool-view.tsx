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
import type { ComponentType } from "react";
import { observer } from "mobx-react-lite";

import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ContentEditorDetailsSectionProps } from "@/components/content-editor/intelligence/content-editor-details-section-views";
import { ContentEditorDetailsSectionsProvider } from "@/components/content-editor/intelligence/content-editor-details-sections";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  selectDetailsPanelProps,
  selectDetailsSegment,
} from "../content-editor-workspace-view-model";

/** One Details section on its own, for the string the Details tools follow. */
export const ContentEditorDetailsToolView = observer(function ContentEditorDetailsToolView({
  section: Section,
}: {
  section: ComponentType<ContentEditorDetailsSectionProps>;
}) {
  const store = useContentEditorWorkspace();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  return (
    <ContentEditorPanelErrorBoundary
      scope="intelligence"
      resetKeys={[segment.id, segment.targetText]}
    >
      <ScrollArea className="h-full min-h-0">
        <ContentEditorDetailsSectionsProvider resetKey={segment.id} standalone>
          <Box paddingX="2u" paddingTop="1.5u" paddingBottom="2u">
            <Section {...selectDetailsPanelProps(store, segment)} />
          </Box>
        </ContentEditorDetailsSectionsProvider>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});
