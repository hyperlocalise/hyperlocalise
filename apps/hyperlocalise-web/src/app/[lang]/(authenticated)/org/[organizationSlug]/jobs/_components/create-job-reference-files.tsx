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
import { FormattedMessage, useIntl } from "react-intl";

import { FilePickerButton, FileRow } from "@/components/ui/file-drop-area";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";

import { jobReferenceFilesMessages as messages } from "../../projects/[projectId]/jobs/[jobId]/_components/job-reference-files.messages";
import {
  JOB_REFERENCE_FILE_MAX_BYTES,
  JOB_REFERENCE_FILES_MAX,
} from "../../projects/[projectId]/jobs/[jobId]/_components/job-reference-files-upload";
import { createJobDialogMessages } from "./create-job-dialog.messages";

/** The files that every new job gets for people to read. They upload when the jobs are made. */
export function CreateJobReferenceFiles({
  files,
  onFilesChange,
  disabled,
}: {
  files: File[];
  onFilesChange: (files: File[]) => void;
  disabled: boolean;
}) {
  const intl = useIntl();
  const room = JOB_REFERENCE_FILES_MAX - files.length;
  const addButton =
    room > 0 ? (
      <FilePickerButton
        variant="ghost"
        multiple
        maxFiles={room}
        maxSize={JOB_REFERENCE_FILE_MAX_BYTES}
        disabled={disabled}
        onFiles={(added) => onFilesChange([...files, ...added])}
      >
        <PaperclipIcon data-icon="inline-start" />
        <FormattedMessage {...messages.add} />
      </FilePickerButton>
    ) : null;
  if (files.length === 0) return addButton;

  return (
    <Section
      level="group"
      title={intl.formatMessage(messages.title)}
      description={intl.formatMessage(createJobDialogMessages.referenceFilesHint)}
      actions={addButton}
    >
      <Rows spacing="1u">
        {files.map((file, index) => (
          <FileRow
            key={`${index}:${file.name}`}
            file={file}
            disabled={disabled}
            onRemove={() => onFilesChange(files.filter((_, other) => other !== index))}
          />
        ))}
      </Rows>
    </Section>
  );
}
