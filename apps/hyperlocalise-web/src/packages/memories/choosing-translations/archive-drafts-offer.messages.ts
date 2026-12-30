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
"use client";

import { defineMessages } from "react-intl";

export const archiveDraftsOfferMessages = defineMessages({
  question: {
    defaultMessage:
      "{count, plural, one {# text has one approved translation. Archive its drafts?} other {# texts have one approved translation. Archive their drafts?}}",
    id: "BDAOewmpRM",
    description:
      "Offers to archive every draft that differs from the only approved translation of its text",
  },
  left: {
    defaultMessage:
      "{count, plural, =0 {Then nothing is left to choose.} one {Then one text is left that needs you.} other {Then # texts are left that need you.}}",
    id: "KHCewSe8VZ",
    description: "How many texts people still have to look at after the drafts are archived",
  },
  archive: {
    defaultMessage: "{count, plural, one {Archive # draft} other {Archive # drafts}}",
    id: "foDq5VuWl6",
    description: "Button that archives all of these drafts",
  },
  archiving: {
    defaultMessage: "Archiving",
    id: "TJ+bkXOZ0G",
    description: "Label of the button while the drafts are archived",
  },
  checkFirst: {
    defaultMessage: "Check them first",
    id: "lQZVbhvO8A",
    description: "Button that shows the texts one by one instead",
  },
  effect: {
    defaultMessage: "Translators stop seeing the drafts as suggestions. You can undo this.",
    id: "0GfJWeF0E3",
    description: "Says what archiving the drafts does",
  },
});
