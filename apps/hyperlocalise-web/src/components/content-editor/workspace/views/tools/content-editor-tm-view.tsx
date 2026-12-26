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
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import {
  ContentEditorDetailsTmSection,
  tmFragmentsForDisplay,
  tmMatchesForDisplay,
} from "@/components/content-editor/intelligence/content-editor-details-section-views";
import type { ContentEditorIntelligencePanelProps } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";
import { ContentEditorWorkspaceTmSearch } from "@/components/content-editor/workspace/content-editor-workspace-tm-search";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Text } from "@/components/ui/typography";

import { ContentEditorDetailsToolView } from "./content-editor-details-tool-view";
import { ContentEditorPanelLocaleNote } from "./content-editor-panel-locale-note";

/**
 * The string's TM matches under the search box for TM, glossaries and past translations,
 * as the Details panel's header has it. The search shortcut opens this tab.
 */
function ContentEditorTmWithSearch(props: ContentEditorIntelligencePanelProps) {
  const canUseMatches = props.canEditTranslations !== false && !props.isTranslationLocked;
  return (
    <>
      {props.segmentId ? <ContentEditorPanelLocaleNote segmentId={props.segmentId} /> : null}
      <Box paddingBottom="1.5u">
        <ContentEditorWorkspaceTmSearch
          panel="tm"
          onInsert={canUseMatches ? props.onInsertCharacter : undefined}
        />
      </Box>
      <ContentEditorDetailsTmSection {...props} />
      {/* The section hides itself without matches; the tab says why instead of standing empty. */}
      {!props.isConcordanceLoading && props.isConcordanceFailed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...contentEditorSideBySidePanelMessages.tmLookupFailed} />}
          onRetry={props.onRetryConcordance}
        />
      ) : !props.isConcordanceLoading &&
        tmMatchesForDisplay(props).length === 0 &&
        tmFragmentsForDisplay(props).length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...contentEditorSideBySidePanelMessages.noTmMatches} />
        </Text>
      ) : null}
    </>
  );
}

export default function ContentEditorTmView() {
  return <ContentEditorDetailsToolView section={ContentEditorTmWithSearch} />;
}
