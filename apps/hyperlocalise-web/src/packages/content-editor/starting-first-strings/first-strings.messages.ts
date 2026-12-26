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

export const firstStringsMessages = defineMessages({
  title: {
    defaultMessage: "Your first strings",
    id: "UoMP1ChMS0",
    description: "Name of the bar with four things a new translator tries in the content editor",
  },
  progress: {
    defaultMessage: "{done, number} of {total, number}",
    id: "1xBfM8S3En",
    description: "How many of the first steps in the content editor are done, such as 1 of 4",
  },
  memoryMatch: {
    defaultMessage: "Use a memory match",
    id: "MenJb3yw1S",
    description: "First step in the content editor: use a match from the translation memory",
  },
  qaCheck: {
    defaultMessage: "Fix a QA check",
    id: "Toyzm6MHEq",
    description: "First step in the content editor: correct a problem a QA check found",
  },
  draft: {
    defaultMessage: "Save a draft",
    id: "sgpTha5BCX",
    description: "First step in the content editor: save a translation as a draft",
  },
  query: {
    defaultMessage: "Ask a query",
    id: "eZktG0MAgW",
    description: "First step in the content editor: ask the team a question about a string",
  },
  done: {
    defaultMessage: "Done",
    id: "tuTm7krf/H",
    description: "Beside a first step in the content editor that is finished",
  },
  hide: {
    defaultMessage: "Hide",
    id: "cSOkrjKGMO",
    description: "Button that closes the bar with first steps in the content editor for good",
  },
  close: {
    defaultMessage: "Close",
    id: "CPmYPeZJxi",
    description: "Button that closes the bar once every first step in the content editor is done",
  },
});
