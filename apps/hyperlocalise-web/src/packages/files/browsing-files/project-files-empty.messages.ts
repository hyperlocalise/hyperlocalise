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
import { defineMessages } from "react-intl";

export const projectFilesEmptyMessages = defineMessages({
  noFilesYet: {
    defaultMessage: "No files yet",
    id: "0DSwLmDrDB",
    description: "Empty-state title when the project has no files",
  },
  noProviderFiles: {
    defaultMessage: "No provider files were found for this project.",
    id: "rh4QHX9qYb",
    description: "Empty-state description for provider projects with no files",
  },
  noNativeFiles: {
    defaultMessage:
      "Use Add files above to upload JSON, YAML, XLIFF, PO, Qt TS, images, Office files, and other supported formats.",
    id: "fBUXcsxgXO",
    description: "Empty-state description for native projects with no uploaded files",
  },
  openSync: {
    defaultMessage: "Or bring files in from a repository or another service",
    id: "GBGhM68dJq",
    description: "Link from a project without files to its Sync page",
  },
});
