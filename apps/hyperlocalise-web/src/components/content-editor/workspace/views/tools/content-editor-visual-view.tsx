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
import {
  ContentEditorDetailsVisualSection,
  type ContentEditorDetailsSectionProps,
} from "@/components/content-editor/intelligence/content-editor-details-section-views";
import { ContentEditorLottieContextPanel } from "@/components/content-editor/intelligence/content-editor-lottie-context-panel";
import { Rows } from "@/components/ui/layout/rows";

import { ContentEditorSectionErrorBoundary } from "../../content-editor-section-error-boundary";
import { ContentEditorDetailsToolView } from "./content-editor-details-tool-view";

/** The animation a string of a Lottie file belongs to, then its screenshots and videos. */
function ContentEditorVisualSection(props: ContentEditorDetailsSectionProps) {
  return (
    <Rows spacing="2u">
      <ContentEditorSectionErrorBoundary
        section="intelligence.lottieContext"
        resetKeys={[props.segmentId ?? props.segmentKey ?? null]}
      >
        <ContentEditorLottieContextPanel activeSegmentKey={props.segmentKey} />
      </ContentEditorSectionErrorBoundary>
      <ContentEditorDetailsVisualSection {...props} />
    </Rows>
  );
}

export default function ContentEditorVisualView() {
  return <ContentEditorDetailsToolView section={ContentEditorVisualSection} />;
}
