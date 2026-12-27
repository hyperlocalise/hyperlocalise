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
import { useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { howTranslatedQueryKey } from "@/components/content-editor/shared/how-translated-query-key";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { ContentEditorFindContextButton } from "@/packages/content-editor/describing-keys/find-context-button";
import { contentEditorStringQuestionsMessages as questionMessages } from "@/packages/content-editor/describing-keys/string-questions.messages";
import { HowTranslated } from "@/packages/content-editor/explaining-translations/how-translated";
import { HowTranslatedSkeleton } from "@/packages/content-editor/explaining-translations/how-translated-skeleton";
import { howTranslatedMessages as messages } from "@/packages/content-editor/explaining-translations/how-translated.messages";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectDetailsPanelProps,
  selectDetailsSegment,
} from "../content-editor-workspace-view-model";

/** Who or what wrote the translation of the string the Details tools follow, and what AI used. */
const ContentEditorHowTranslatedView = observer(function ContentEditorHowTranslatedView() {
  const store = useContentEditorWorkspace();
  const { client } = useGoSvcClient();
  const segment = selectDetailsSegment(store);
  const { organizationSlug, projectId, shell } = readViewInputs(store);
  const sourcePath = segment?.sourcePath ?? shell.fileContext.sourcePath;
  const version = segment ? store.getServerTarget(segment.id)?.version : undefined;
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    // The version makes a save, a job or a teammate's edit read it again.
    queryKey: howTranslatedQueryKey({
      organizationSlug,
      projectId,
      sourcePath,
      segmentId: segment?.id,
      targetLocale: segment?.targetLocale,
      version,
    }),
    enabled: Boolean(
      segment &&
      organizationSlug &&
      projectId &&
      sourcePath &&
      !isContentEditorAllFilesSourcePath(sourcePath),
    ),
    queryFn: ({ signal }) =>
      client.cat.howTranslated(
        organizationSlug!,
        projectId!,
        segment!.id,
        { sourcePath: sourcePath!, targetLocale: segment!.targetLocale },
        { signal },
      ),
  });
  if (!segment) {
    return null;
  }

  const details = selectDetailsPanelProps(store, segment);
  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <ScrollArea height="fill">
        <Box paddingX="2u" paddingY="1.5u">
          {isPending ? (
            <HowTranslatedSkeleton />
          ) : isError ? (
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.loadError} />}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : (
            <HowTranslated
              how={data.howTranslated}
              sourceLocale={segment.sourceLocale}
              targetLocale={segment.targetLocale}
              contextActions={
                <>
                  {details.onFindContext ? (
                    <ContentEditorFindContextButton
                      size="xs"
                      showShortcut={false}
                      isRefreshMode={false}
                      isLookingUpContext={details.isLookingUpContext}
                      canLookupFreshContext={details.canLookupFreshContext}
                      canTriggerFindContext={details.canTriggerFindContext}
                      onFindContext={details.onFindContext}
                    />
                  ) : null}
                  {details.stringQueries?.onAsk ? (
                    <Button variant="outline" size="xs" onClick={details.stringQueries.onAsk}>
                      <FormattedMessage {...questionMessages.ask} />
                    </Button>
                  ) : null}
                </>
              }
            />
          )}
        </Box>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorHowTranslatedView;
