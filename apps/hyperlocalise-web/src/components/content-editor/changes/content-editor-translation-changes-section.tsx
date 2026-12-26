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

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";

import { useContentEditorSavedVersions } from "./content-editor-saved-versions-context";
import { ContentEditorTranslationChanges } from "./content-editor-translation-changes";

/** What changed in the open string's translation, when the person shows changes. */
export const ContentEditorTranslationChangesSection = observer(
  function ContentEditorTranslationChangesSection({ segment }: { segment: ContentEditorSegment }) {
    const versions = useContentEditorSavedVersions(segment);
    const ui = useOptionalCatWorkspace()?.ui;
    if (!versions || !ui?.trackChanges) return null;
    return (
      <ContentEditorTranslationChanges
        key={`${segment.id}:${segment.targetLocale}`}
        segment={segment}
        versions={versions}
        baseline={ui.changesBaseline}
        onBaselineChange={(baseline) => ui.setChangesBaseline(baseline)}
        onHide={() => ui.setTrackChanges(false)}
      />
    );
  },
);
