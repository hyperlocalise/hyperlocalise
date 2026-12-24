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

import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";

import { ContentEditorTranslationAlternatives } from "./content-editor-translation-alternatives";
import { ContentEditorTranslationChanges } from "./content-editor-translation-changes";
import { useContentEditorTranslationVersions } from "./content-editor-translation-versions-context";

/** What changed in the open string's translation, when that is on, and the string's alternatives. */
export const ContentEditorTranslationVersionsSection = observer(
  function ContentEditorTranslationVersionsSection({
    segment,
    onUseAlternative,
  }: {
    segment: ContentEditorSegment;
    onUseAlternative: (text: string) => void;
  }) {
    const versions = useContentEditorTranslationVersions(segment);
    const ui = useOptionalCatWorkspace()?.ui;
    if (!versions) return null;
    const key = `${segment.id}:${segment.targetLocale}`;
    return (
      <>
        {ui?.trackChanges ? (
          <ContentEditorTranslationChanges
            key={`changes:${key}`}
            segment={segment}
            versions={versions}
            baseline={ui.changesBaseline}
            onBaselineChange={(baseline) => ui.setChangesBaseline(baseline)}
            onHide={() => ui.setTrackChanges(false)}
          />
        ) : null}
        <ContentEditorTranslationAlternatives
          key={`alternatives:${key}`}
          segment={segment}
          versions={versions}
          onUse={onUseAlternative}
        />
      </>
    );
  },
);
