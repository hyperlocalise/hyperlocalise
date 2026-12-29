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
import { Rows } from "@/components/ui/layout/rows";

import type { BrowsedFile } from "./browsed-file";
import { ProjectFilesEmpty } from "./project-files-empty";
import { projectFilesListMessages as messages } from "./project-files-list.messages";
import { ProjectFilesTable } from "./project-files-table";

/** A project's files with what goes around them: what failed, and the files not loaded yet. */
export function ProjectFilesList<File extends BrowsedFile>({
  isProviderProject,
  canUpload,
  syncLink,
  openFailure,
  progressFailure,
  more,
  ...table
}: ComponentProps<typeof ProjectFilesTable<File>> & {
  isProviderProject: boolean;
  /** Whether the person may upload files, so an empty list says how. */
  canUpload: boolean;
  /** An empty link to the project's Sync page, shown while there are no files. */
  syncLink?: ComponentProps<typeof ProjectFilesEmpty>["syncLink"];
  /** Why the file someone just pressed did not open. */
  openFailure?: ReactNode;
  /** The files are here, but not how much of each is translated. */
  progressFailure?: { retrying: boolean; onRetry: () => void };
  /** The project has more files than these. */
  more?: { loading: boolean; onLoad: () => void };
}) {
  const intl = useIntl();
  return (
    <Rows spacing="1.5u">
      {openFailure}
      {progressFailure ? (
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
      ) : null}
      {table.files.length === 0 ? (
        <ProjectFilesEmpty
          isProviderProject={isProviderProject}
          canUpload={canUpload}
          syncLink={syncLink}
        />
      ) : (
        <ProjectFilesTable {...table} />
      )}
      {more ? (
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
      ) : null}
    </Rows>
  );
}
