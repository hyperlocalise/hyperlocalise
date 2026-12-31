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

export const undoResultNoticeMessages = defineMessages({
  restored: {
    defaultMessage:
      "{count, plural, one {# translation went back} other {# translations went back}}",
    id: "7RjwaJlVSQ",
    description:
      "Result of undoing a job or a change to many strings: how many translations have their earlier text again",
  },
  skipped: {
    defaultMessage:
      "{count, plural, one {# translation was left as it is} other {# translations were left as they are}}",
    id: "Z/IU+up/2p",
    description:
      "Second line of the result of an undo, above the list of those translations with the reason for each",
  },
  changed: {
    defaultMessage: "Changed since",
    id: "LifAOkOYNa",
    description: "Why an undo left a translation alone: someone changed it after the job",
  },
  locked: {
    defaultMessage: "Locked",
    id: "B6uTPM4tD2",
    description: "Why an undo left a translation alone: the string is locked",
  },
  sourceReview: {
    defaultMessage: "Source text waits for approval",
    id: "RBXmL8IfgP",
    description: "Why an undo left a translation alone: its source text has not been approved yet",
  },
  more: {
    defaultMessage: "{count, plural, one {# more} other {# more}}",
    id: "fbWNfahIVJ",
    description: "Button that shows the other translations an undo left alone",
  },
  notListed: {
    defaultMessage: "{count, plural, one {And # more} other {And # more}}",
    id: "4KiUflwOJT",
    description:
      "Last line of a long list of translations an undo left alone, with how many are not listed",
  },
});
