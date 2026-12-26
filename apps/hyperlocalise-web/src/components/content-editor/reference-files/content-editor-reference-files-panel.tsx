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
import { useEffect, useRef } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import type { GoSvcJobReferenceFile } from "@/lib/go-svc/go-svc-job-api";
import { fetchJobReferenceFile } from "@/lib/go-svc/job-reference-files";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ReferenceFilesPanel } from "@/packages/content-editor/reading-reference-files/reference-files-panel";
import { jobReferenceFilesMessages } from "@/packages/jobs/attaching-files/job-reference-files.messages";

import type { OpenReferenceFileStore } from "./open-reference-file-store";
import { useJobReferenceFiles } from "./use-job-reference-files";

/** `ReferenceFilesPanel` for a job, which loads its files. */
export const ContentEditorReferenceFilesPanel = observer(function ContentEditorReferenceFilesPanel({
  organizationSlug,
  jobId,
  store,
  onStartReading,
  onEndReading,
}: {
  organizationSlug: string;
  jobId: string;
  store: OpenReferenceFileStore;
  /** A file is open and this panel is on screen, maybe too narrow to read it. */
  onStartReading: (panel: HTMLElement) => void;
  onEndReading: () => void;
}) {
  const { client } = useGoSvcClient();
  const panelRef = useRef<HTMLDivElement>(null);
  const filesQuery = useJobReferenceFiles(organizationSlug, jobId);
  const files = filesQuery.data;

  const openFile = (file: GoSvcJobReferenceFile) =>
    void store.openFile(file, () => fetchJobReferenceFile(client, organizationSlug, jobId, file));

  // There is nothing to choose from, so the job's only file opens with the panel.
  const onlyFile = files?.length === 1 ? files[0] : undefined;
  const opensOnlyFile = onlyFile !== undefined && store.open?.fileId !== onlyFile.id;
  const latest = useRef({ openFile, onStartReading, onEndReading });
  useEffect(() => {
    latest.current = { openFile, onStartReading, onEndReading };
  });
  useEffect(() => {
    if (opensOnlyFile && onlyFile) latest.current.openFile(onlyFile);
  }, [opensOnlyFile, onlyFile]);

  // Also when the panel is hidden and shown again, which runs effects anew.
  const isReading = store.open !== null;
  useEffect(() => {
    if (!isReading || !panelRef.current) return;
    latest.current.onStartReading(panelRef.current);
    return () => latest.current.onEndReading();
  }, [isReading]);

  return (
    <Box ref={panelRef} display="flex" flexDirection="column" height="full" minHeight="0">
      {files ? (
        <ReferenceFilesPanel
          files={files}
          open={store.open}
          onOpen={openFile}
          onClose={() => store.close()}
          onDownload={async (file) =>
            saveGoSvcDownload(
              {
                blob: await fetchJobReferenceFile(client, organizationSlug, jobId, file),
                filename: file.filename,
              },
              file.filename,
            )
          }
        />
      ) : filesQuery.isError ? (
        <LoadError
          frame="none"
          title={<FormattedMessage {...jobReferenceFilesMessages.loadFailed} />}
          retrying={filesQuery.isFetching}
          onRetry={() => void filesQuery.refetch()}
        />
      ) : null}
    </Box>
  );
});
