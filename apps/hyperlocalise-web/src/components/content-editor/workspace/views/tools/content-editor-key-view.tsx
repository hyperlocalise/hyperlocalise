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
import { ContentEditorDetailsKeySection } from "@/components/content-editor/intelligence/content-editor-details-section-views";
import type { ContentEditorIntelligencePanelProps } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";

import { ContentEditorDetailsToolView } from "./content-editor-details-tool-view";

function ContentEditorKeySectionWithFindContext(props: ContentEditorIntelligencePanelProps) {
  return <ContentEditorDetailsKeySection {...props} showFindContextButton />;
}

export default function ContentEditorKeyView() {
  return <ContentEditorDetailsToolView section={ContentEditorKeySectionWithFindContext} />;
}
