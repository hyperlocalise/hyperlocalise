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
import { http, HttpResponse } from "msw";

import {
  storyReferenceFileBlob,
  storyReferenceFiles,
} from "@/packages/content-editor/reading-reference-files/reference-files.fixture";

const FILES_PATH = "*/v1/orgs/:organizationSlug/jobs/:jobId/reference-files";

/** A job with sample reference files, for stories of the editor. */
export const contentEditorReferenceFilesMswHandlers = [
  http.get(FILES_PATH, () =>
    HttpResponse.json({
      files: storyReferenceFiles.map((file) => ({
        ...file,
        contentType: "application/octet-stream",
        addedAt: "2026-12-01T09:00:00Z",
        addedBy: null,
        canRemove: false,
      })),
    }),
  ),
  http.get(`${FILES_PATH}/:fileId/download-url`, ({ params }) =>
    HttpResponse.json({
      url: `${window.location.origin}/story-reference-files/${String(params.fileId)}`,
    }),
  ),
  http.get("*/story-reference-files/:fileId", ({ params }) => {
    const file = storyReferenceFiles.find(({ id }) => id === params.fileId);
    const blob = file && storyReferenceFileBlob(file.filename);
    return blob ? new HttpResponse(blob) : new HttpResponse(null, { status: 404 });
  }),
];
