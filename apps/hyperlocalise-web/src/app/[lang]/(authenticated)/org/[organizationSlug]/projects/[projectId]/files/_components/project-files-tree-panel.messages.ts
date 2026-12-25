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

export const projectFilesTreePanelMessages = defineMessages({
  progressFailed: {
    defaultMessage: "Couldn't load how much of each file is translated",
    id: "mnVBjLbYG7",
    description: "Above the project's files when their translation progress did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "m7exD0VpxA",
    description: "Loads the translation progress of the project's files again after it failed",
  },
  projectFilesTitle: {
    defaultMessage: "Project files",
    id: "uoCjhyUZ2p",
    description: "Title of the project files tree panel",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "dvQ8V/bntk",
    description: "Short loading status under the project files tree panel title",
  },
  couldNotLoad: {
    defaultMessage: "Couldn't load files",
    id: "6D93qcY2Es",
    description: "Status under the project files tree panel title when loading fails",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "33h6LWiVo9",
    description: "Count of project files shown in the tree panel header",
  },
  fileCountMore: {
    defaultMessage: "{count, plural, one {#+ file} other {#+ files}}",
    id: "FKtF++TJXJ",
    description: "Count when more project files are available beyond the loaded page",
  },
  loadingFiles: {
    defaultMessage: "Loading files…",
    id: "e8ygO/tdr3",
    description: "Loading state body while project files are fetched",
  },
  loadMore: {
    defaultMessage: "Load more files",
    id: "MFBsxdpfed",
    description: "Button to load the next page of project files",
  },
  loadingMore: {
    defaultMessage: "Loading more…",
    id: "YkWm74hjVM",
    description: "Button label while the next page of project files is loading",
  },
  loadFailed: {
    defaultMessage: "Couldn't load project files",
    id: "M133H4wuii",
    description: "Fallback API error when the project files list fails to load",
  },
});
