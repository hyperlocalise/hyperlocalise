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
import { ContentEditorDetailsContextSection } from "@/components/content-editor/intelligence/content-editor-details-section-views";

import { ContentEditorDetailsToolView } from "./content-editor-details-tool-view";

export default function ContentEditorContextView() {
  return <ContentEditorDetailsToolView section={ContentEditorDetailsContextSection} />;
}
