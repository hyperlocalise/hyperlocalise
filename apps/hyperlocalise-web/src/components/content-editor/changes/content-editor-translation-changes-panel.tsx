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
import { observer } from "mobx-react-lite";

import { useHasGroupTranslationVariants } from "@/components/content-editor/groups/use-content-editor-group-variants";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";

import { showsChangesInPanel } from "./content-editor-changes-place";
import { ContentEditorTranslationChangesSection } from "./content-editor-translation-changes-section";

/** What changed in the open string's translation, at the top of the Activity panel in Compact. */
export const ContentEditorTranslationChangesPanel = observer(
  function ContentEditorTranslationChangesPanel({ segment }: { segment: ContentEditorSegment }) {
    const workspace = useContentEditorWorkspace();
    // Identical strings whose translations differ have no single text to compare.
    const hasTranslationVariants = useHasGroupTranslationVariants(segment, segment.targetLocale);
    if (
      !showsChangesInPanel(workspace) ||
      hasTranslationVariants ||
      workspace.loadingSegmentIds.has(segment.id)
    ) {
      return null;
    }
    return <ContentEditorTranslationChangesSection segment={segment} />;
  },
);
