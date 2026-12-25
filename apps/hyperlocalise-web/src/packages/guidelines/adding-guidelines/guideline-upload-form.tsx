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
import type { ReactElement, ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress, type OperationProgressProps } from "@/components/ui/operation-progress";
import { PageHeader } from "@/components/ui/page-header";
import { useAction } from "@/hooks/use-action";

import { GuidelineScopeBar, type ProjectOption } from "./guideline-scope-bar";
import { guidelineUploadFormMessages as messages } from "./guideline-upload-form.messages";
import { GuidelineUploadSection } from "./guideline-upload-section";
import type { GuidelineUploadStore } from "./guideline-upload-store";

/** The page that adds a guideline: where it applies, and its file, text or Notion pages. */
export const GuidelineUploadForm = observer(function GuidelineUploadForm({
  store,
  localeSuggestions,
  projects,
  loadingProjects,
  backLink,
  isSaved,
  assigning,
  onUpload,
  children,
}: {
  store: GuidelineUploadStore;
  /** The locales of the projects, offered beside the common ones. */
  localeSuggestions: string[];
  projects: ProjectOption[];
  loadingProjects: boolean;
  /** Leads back to the list. Also what Cancel does. */
  backLink: ReactElement;
  /** Set once a guideline is saved, because sending the form again would save it twice. */
  isSaved: boolean;
  /** The projects that a saved guideline is being given to. */
  assigning?:
    | (Pick<OperationProgressProps, "completed" | "failed" | "onStop" | "isStopping"> & {
        total: number;
      })
    | null;
  /** Saves the chosen file. */
  onUpload: (file: File) => Promise<void>;
  /** The dialogs for text and Notion pages, which the store opens. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const upload = useAction({
    onStart: failure.clear,
    run: onUpload,
    onFail: (file, error) =>
      failure.show(intl.formatMessage(messages.uploadFailed, { filename: file.name }), error),
  });
  const uploading = upload.isPending || isSaved;

  return (
    <Box
      data-testid="page-guideline-upload"
      display="flex"
      centered
      width="full"
      maxWidth="detail"
      flexDirection="column"
      spacing="3u"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToGuideline} />,
          link: backLink,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />

      <GuidelineScopeBar
        store={store}
        localeSuggestions={localeSuggestions}
        projects={projects}
        loadingProjects={loadingProjects}
      />

      <GuidelineUploadSection
        showTitle={false}
        className="space-y-4"
        selectedFile={store.stagedFile}
        onStartMarkdownText={() => {
          if (!uploading) store.startMarkdownText();
        }}
        onStartNotion={() => {
          if (!uploading) store.startNotion();
        }}
        onFilesSelected={(files) => {
          failure.clear();
          store.stageFile(files[0] ?? null);
        }}
      />
      {failure.notice}

      {assigning && assigning.total > 1 ? (
        <OperationProgress label={<FormattedMessage {...messages.assigning} />} {...assigning} />
      ) : null}

      <footer className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t border-border bg-background/85 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        {store.canUploadFile ? null : (
          <p className="me-auto text-xs text-muted-foreground">
            <FormattedMessage {...messages.chooseFileHint} />
          </p>
        )}
        <Button type="button" variant="outline" render={backLink}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button
          type="button"
          pending={uploading}
          disabled={!store.canUploadFile}
          onClick={() => {
            if (store.stagedFile && store.validateScope()) upload.start(store.stagedFile);
          }}
        >
          <FormattedMessage {...messages.uploadFile} />
        </Button>
      </footer>

      {children}
    </Box>
  );
});
