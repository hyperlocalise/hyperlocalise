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
import type { IntlShape } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { uploadProjectFile } from "@/lib/projects/files/project-upload-client";

import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";

/** As in go-svc: `projectFileUploadMaxBytes` and `jobReferenceFilesMax`. */
export const JOB_REFERENCE_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const JOB_REFERENCE_FILES_MAX = 20;

export function jobReferenceFilesQueryKey(organizationSlug: string, jobId: string) {
  return ["job-reference-files", organizationSlug, jobId] as const;
}

/** Sends a file to storage. The upload counts once `addReferenceFile` puts it on a job. */
export function uploadJobReferenceFile(
  client: Pick<GoSvcClient, "storedFile">,
  intl: IntlShape,
  input: { organizationSlug: string; projectId: string; file: File },
) {
  const fallbackMessage = intl.formatMessage(messages.uploadFailed, { name: input.file.name });
  return uploadProjectFile(client, { ...input, purpose: "job_reference", fallbackMessage }).catch(
    (error: unknown) => {
      throw new Error(goSvcErrorMessage(error, fallbackMessage), { cause: error });
    },
  );
}
