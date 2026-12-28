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

export const contentEditorSourceReviewMessages = defineMessages({
  badge: {
    defaultMessage: "Source to review",
    id: "bgsIIKUnk2",
    description: "Badge on a string whose source text waits for approval before translation",
  },
  banner: {
    defaultMessage: "The source text waits for review. You can translate it once it's approved.",
    id: "jlLX7ZZ7vD",
    description:
      "Note under a string that cannot be translated yet because its source text is not approved",
  },
  approve: {
    defaultMessage: "Approve source",
    id: "1EkxWPlE00",
    description: "Button that approves a string's source text, so the string can be translated",
  },
  approved: {
    defaultMessage:
      "{count, plural, =0 {Nothing changed. The source text was already approved.} one {Source text of # string approved.} other {Source text of # strings approved.}}",
    id: "xrA8PTouLB",
    description:
      "Confirmation after approving source text. The count leaves out strings that were already approved",
  },
  incomplete: {
    defaultMessage: "Couldn't approve every source text",
    id: "j56GdKCx/q",
    description:
      "After approving source text, when some of it had just changed and still waits. How many follows",
  },
  changedMeanwhile: {
    defaultMessage:
      "{count, plural, one {# string wasn't approved, because its source text just changed. Read it again.} other {# strings weren't approved, because their source text just changed. Read them again.}}",
    id: "FK+k4AqZ2v",
    description:
      "Warning after approving source text when someone changed it before the approval arrived, so those strings still wait",
  },
  undo: {
    defaultMessage: "Undo",
    id: "el0hWjLI/0",
    description: "Button in the confirmation that takes back the approval of source text",
  },
  failed: {
    defaultMessage: "Couldn't save the source review. Try again.",
    id: "Of7ZJJo6iI",
    description: "Error when approving source text, or taking the approval back, fails",
  },
});
