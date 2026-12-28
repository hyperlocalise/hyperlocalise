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
import { PaperclipIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import type { FileProgress } from "@/components/ui/file-progress";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";

import { Text } from "@/components/ui/typography";

import { JOB_REFERENCE_FILE_MAX_BYTES, JOB_REFERENCE_FILES_MAX } from "./job-reference-file-limits";
import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";

/** Once the upload has ended, only a file that failed still says so. The rest are sent again. */
function fileProgress(
  sending: ReadonlyMap<File, FileProgress> | undefined,
  file: File,
  busy: boolean,
): FileProgress {
  const progress = sending?.get(file);
  if (progress?.state === "failed") return progress;
  if (!busy || !sending?.size) return { state: "picked" };
  return progress ?? { state: "waiting" };
}

/** The files that every new job gets for people to read. They upload when the jobs are made. */
export function NewJobReferenceFiles({
  files,
  onFilesChange,
  sending,
  disabled,
}: {
  files: File[];
  onFilesChange: (files: File[]) => void;
  /** How far each file is, once they upload. */
  sending?: ReadonlyMap<File, FileProgress>;
  disabled: boolean;
}) {
  const room = JOB_REFERENCE_FILES_MAX - files.length;
  return (
    <Rows spacing="1u">
      {files.length > 0 ? (
        <>
          <Text size="small">
            <Text tagName="span" size="inherit" weight="medium">
              <FormattedMessage {...messages.title} />
            </Text>{" "}
            <Text tagName="span" size="inherit" tone="subtle">
              <FormattedMessage {...messages.newJobsHint} />
            </Text>
          </Text>
          {files.map((file, index) => (
            <FileRow
              key={`${index}:${file.name}`}
              file={file}
              progress={fileProgress(sending, file, disabled)}
              disabled={disabled}
              onRemove={() => onFilesChange(files.filter((_, other) => other !== index))}
            />
          ))}
        </>
      ) : null}
      {room > 0 ? (
        <Box>
          <FilePickerButton
            variant="outline"
            multiple
            maxFiles={room}
            maxSize={JOB_REFERENCE_FILE_MAX_BYTES}
            disabled={disabled}
            onFiles={(added) => onFilesChange([...files, ...added])}
          >
            <PaperclipIcon data-icon="inline-start" />
            <FormattedMessage {...messages.add} />
          </FilePickerButton>
        </Box>
      ) : null}
    </Rows>
  );
}
