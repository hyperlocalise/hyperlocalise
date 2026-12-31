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
import { FormattedMessage, useIntl } from "react-intl";

import { contentEditorFailuresMessages as failureMessages } from "@/packages/content-editor/showing-failures/failures.messages";
import { useAttemptOnString } from "@/components/content-editor/failures/use-attempt-on-string";
import { ContentEditorEditorFormatChecksSection } from "@/packages/content-editor/showing-checks/format-checks-section";
import {
  canShowQaHistory,
  ContentEditorQaHistory,
} from "@/components/content-editor/qa-history/content-editor-qa-history";
import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { withCurrentLength } from "@/packages/strings/describing-strings/length-limit";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectDetailsSegment,
  selectIsCheckingFormat,
  selectSegmentFormatChecks,
} from "../content-editor-workspace-view-model";
import { ContentEditorPanelLocaleNote } from "./content-editor-panel-locale-note";

/** The format and QA checks on the string the Details tools follow, with its scan history. */
const ContentEditorQaView = observer(function ContentEditorQaView() {
  const intl = useIntl();
  const store = useContentEditorWorkspace();
  const { taskScoped } = useContentEditorTaskScope();
  const attemptOnString = useAttemptOnString();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const { dependencies, organizationSlug, projectId } = readViewInputs(store);
  const onExplainGuideline = dependencies.review.onExplainGuideline;
  const formatChecks = withCurrentLength(
    selectSegmentFormatChecks(store, segment.id),
    segment,
    intl,
  );
  const isLoading = selectIsCheckingFormat(store, segment.id);
  // Scan history lives on native strings; task-scoped access does not reach project reports.
  const showQaHistory = Boolean(
    !taskScoped &&
    organizationSlug &&
    projectId &&
    isNativeContentEditorProviderKind(store.fileContext.providerKind) &&
    canShowQaHistory(segment.id),
  );

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <ScrollArea height="fill">
        <Box paddingX="2u" paddingY="1.5u" data-qa-details>
          <ContentEditorPanelLocaleNote segmentId={segment.id} />
          <ContentEditorEditorFormatChecksSection
            formatChecks={formatChecks}
            scope={`${segment.id}:${segment.targetLocale}`}
            empty={
              <Text size="small" tone="subtle">
                <FormattedMessage {...contentEditorSideBySidePanelMessages.noQaChecks} />
              </Text>
            }
            isLoading={isLoading}
            explainingCheckId={store.ui.explainingGuidelineCheckId}
            onExplain={
              onExplainGuideline
                ? (check: ContentEditorFormatCheck) => {
                    void attemptOnString(segment.id, failureMessages.explain, () =>
                      onExplainGuideline(segment.id, check),
                    );
                  }
                : undefined
            }
          />
          {showQaHistory && organizationSlug && projectId ? (
            <Box paddingTop="2u">
              <Box border="top" paddingTop="1.5u">
                <ContentEditorQaHistory
                  key={`${segment.id}:${segment.targetLocale}`}
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  translationKeyId={segment.id}
                  targetLocale={segment.targetLocale}
                />
              </Box>
            </Box>
          ) : null}
        </Box>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorQaView;
