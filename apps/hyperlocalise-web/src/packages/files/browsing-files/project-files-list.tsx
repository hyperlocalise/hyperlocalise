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
import type { ComponentProps, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";

import type { BrowsedFile } from "./browsed-file";
import { ProjectFilesEmpty } from "./project-files-empty";
import { projectFilesListMessages as messages } from "./project-files-list.messages";
import { ProjectFilesTable } from "./project-files-table";

/** Stands where the files will be. */
export function ProjectFilesLoading() {
  return (
    <Box padding="2u">
      <Rows spacing="1u">
        <Skeleton shape="control" height={8} width="full" />
        <LoadingRows
          label={<FormattedMessage {...messages.loadingFiles} />}
          rows={8}
          density="compact"
          icon
          value
        />
      </Rows>
    </Box>
  );
}

/** A project's files with what goes around them: how to open one, and the files not loaded yet. */
export function ProjectFilesList<File extends BrowsedFile>({
  isProviderProject,
  canUpload,
  syncLink,
  openHint,
  progressFailure,
  more,
  ...table
}: ComponentProps<typeof ProjectFilesTable<File>> & {
  isProviderProject: boolean;
  /** Whether the person may upload files, so an empty list says how. */
  canUpload: boolean;
  /** An empty link to the project's Sync page, shown while there are no files. */
  syncLink?: ComponentProps<typeof ProjectFilesEmpty>["syncLink"];
  /** How to open the selected file, and in which language. */
  openHint?: ReactNode;
  /** The files are here, but not how much of each is translated. */
  progressFailure?: { retrying: boolean; onRetry: () => void };
  /** The project has more files than these. */
  more?: { loading: boolean; onLoad: () => void };
}) {
  const intl = useIntl();
  return (
    <>
      {progressFailure ? (
        <Box flexSize="fixed" paddingX="1u" paddingTop="1u">
          <FailureNotice
            title={intl.formatMessage(messages.progressFailed)}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                pending={progressFailure.retrying}
                onClick={progressFailure.onRetry}
              >
                <FormattedMessage {...messages.tryAgain} />
              </Button>
            }
          />
        </Box>
      ) : null}
      {table.files.length === 0 ? (
        <ProjectFilesEmpty
          isProviderProject={isProviderProject}
          canUpload={canUpload}
          syncLink={syncLink}
        />
      ) : (
        <Box
          display="flex"
          minHeight="0"
          flexSize="grow"
          flexDirection="column"
          spacing="1u"
          padding="1u"
        >
          {table.selectedSourcePath && openHint ? (
            <Box
              borderRadius="medium"
              border="standard"
              background="canvas"
              paddingX="2u"
              paddingY="1.5u"
            >
              <TypographyP font="mono" lineClamp={1} size="xsmall" tone="content">
                {table.selectedSourcePath}
              </TypographyP>
              <TypographyP size="xsmall" tone="subtle">
                {openHint}
              </TypographyP>
            </Box>
          ) : null}
          <Box minHeight="0" flexSize="grow">
            <ProjectFilesTable {...table} />
          </Box>
        </Box>
      )}
      {more ? (
        <Box flexSize="fixed" border="top" padding="1u">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            width="full"
            pending={more.loading}
            pendingLabel={<FormattedMessage {...messages.loadingMore} />}
            onClick={more.onLoad}
          >
            <FormattedMessage {...messages.loadMore} />
          </Button>
        </Box>
      ) : null}
    </>
  );
}
