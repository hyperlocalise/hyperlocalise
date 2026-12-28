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

export const commentMessages = defineMessages({
  unknownAuthor: {
    defaultMessage: "Unknown person",
    id: "iQ/Z5EWOMe",
    description: "Who wrote a comment, when their name is not known",
  },
  edited: {
    defaultMessage: "edited",
    id: "NQXbZL6zkg",
    description: "After the time of a comment that its author changed later, as in: 2h · edited",
  },
  moreReplies: {
    defaultMessage: "{count, plural, one {Show # more reply} other {Show # more replies}}",
    id: "GmVn9RLcVc",
    description: "Button in the middle of a long comment thread that shows the replies left out",
  },
  resolved: {
    defaultMessage: "Resolved",
    id: "p0Ob+E7lGF",
    description: "On a folded comment thread that someone resolved, when it is not known who",
  },
  resolvedBy: {
    defaultMessage: "Resolved by {name}",
    id: "RshsY83A0A",
    description: "On a folded comment thread: who resolved it",
  },
  replyCount: {
    defaultMessage: "{count, plural, one {# reply} other {# replies}}",
    id: "6LsLOCsXpT",
    description: "On a folded comment thread, after who resolved it: how many replies it has",
  },
});
