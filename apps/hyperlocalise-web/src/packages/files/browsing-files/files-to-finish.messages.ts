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

export const filesToFinishMessages = defineMessages({
  heading: {
    defaultMessage: "Files with work left",
    id: "KVs/te2dZQ",
    description: "Heading above the files of a project that are not finished in one language",
  },
  headingCount: {
    defaultMessage: "{count, plural, one {# file with work left} other {# files with work left}}",
    id: "9EoauMJTwb",
    description: "Heading above the files of a project that are not finished in one language",
  },
  loading: {
    defaultMessage: "Loading files…",
    id: "R+7gDKVK2c",
    description: "Screen reader text while the files with work left load",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the files",
    id: "dMNrxZuBDv",
    description: "Shown instead of the files with work left in one language when loading failed",
  },
  allApproved: {
    defaultMessage: "Every file is translated and approved.",
    id: "E7b7Fb6P5R",
    description: "Shown instead of the files with work left in one language when none has any",
  },
  noFiles: {
    defaultMessage: "This project has no files with strings yet.",
    id: "vqnGGky5hg",
    description: "Shown instead of the files with work left when the project has no files",
  },
  moreInFiles: {
    defaultMessage: "{count, plural, one {# more in Files} other {# more in Files}}",
    id: "R5+InsbNK8",
    description:
      "Link below the first files with work left. It opens the Files page, which lists the rest",
  },
});
