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
import { observer } from "mobx-react-lite";

import { useContentEditorTmMatchUse } from "@/components/content-editor/intelligence/content-editor-tm-match-shortcuts";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { selectDetailsPanelProps } from "./views/content-editor-workspace-view-model";

/**
 * The 1–3 shortcuts that use the string's first TM matches. They live with the workspace,
 * not the TM panel, so they keep working while that panel is in a hidden tab or a
 * collapsed sidebar, where its effects are paused.
 */
export const ContentEditorWorkspaceTmMatchShortcuts = observer(
  function ContentEditorWorkspaceTmMatchShortcuts({ segment }: { segment: ContentEditorSegment }) {
    const store = useContentEditorWorkspace();
    const props = selectDetailsPanelProps(store, segment);
    const canUseMatches =
      props.canEditTranslations !== false &&
      !props.isTranslationLocked &&
      !props.isConcordanceLoading;
    const { confirmDialog } = useContentEditorTmMatchUse({
      matches: props.intelligence.translationMemoryMatches,
      onUse: canUseMatches ? props.onUseTmMatch : undefined,
      hotkeys: true,
    });
    return confirmDialog;
  },
);
