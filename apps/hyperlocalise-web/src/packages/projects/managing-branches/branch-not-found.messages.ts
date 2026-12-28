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

export const branchNotFoundMessages = defineMessages({
  branchNotFoundTitle: {
    defaultMessage: "Branch not found",
    id: "UhfJUXvBj9",
    description: "Title on the project files page when the branch in the link does not exist",
  },
  branchNotFoundDescription: {
    defaultMessage:
      "This project has no branch named “{branch}”. It may have been merged, renamed, or deleted.",
    id: "o/iHN1210F",
    description: "Description on the project files page when the branch in the link does not exist",
  },
  viewDefaultBranch: {
    defaultMessage: "View {branch}",
    id: "/OVelg95+D",
    description:
      "Button that opens the project files of the default branch when the requested branch does not exist",
  },
});
