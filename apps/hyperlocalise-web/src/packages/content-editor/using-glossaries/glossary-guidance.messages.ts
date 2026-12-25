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

export const glossaryGuidanceMessages = defineMessages({
  glossaryGuidance: {
    defaultMessage: "Glossary guidance",
    id: "ee60kiAN7Z",
    description: "Section heading for glossary term guidance in the intelligence panel",
  },
  glossaryGuidanceDescription: {
    defaultMessage: "Matched concepts from the project glossary.",
    id: "h6wm+58u19",
    description: "Description for the glossary guidance dialog",
  },
  glossaryGuidanceLoading: {
    defaultMessage: "Checking the glossary for matches",
    id: "5E00egt9p4",
    description: "Accessible label for the loading state of the glossary guidance panel",
  },
  glossaryGuidanceClose: {
    defaultMessage: "Close glossary guidance",
    id: "pQttDyq4Mr",
    description: "Accessible label for closing the glossary guidance panel",
  },
  glossaryGuidanceEmptyTitle: {
    defaultMessage: 'No glossary matches for "{source}"',
    id: "+KL8RSQ32r",
    description: "Empty state title naming the CAT source text when no glossary concepts match",
  },
  glossaryGuidanceEmptyDescription: {
    defaultMessage: 'No project glossary concepts match "{source}".',
    id: "9dnrQOGzUr",
    description:
      "Empty state description naming the CAT source text when no glossary concepts match",
  },
  glossaryGuidanceEmptyTitleUnnamed: {
    defaultMessage: "No glossary matches",
    id: "fdAK5CKbNL",
    description: "Empty state title for the glossary guidance panel",
  },
  glossaryGuidanceEmptyDescriptionUnnamed: {
    defaultMessage: "No project glossary concepts match this string.",
    id: "4DQSOq1CB0",
    description: "Empty state description for the glossary guidance panel",
  },
  addToGlossaryBack: {
    defaultMessage: "Back to glossary guidance",
    id: "lWnvtdmY79",
    description: "Accessible label to leave the CAT add-concept panel",
  },
  addToGlossaryEmpty: {
    defaultMessage: "Attach a team glossary to this project.",
    id: "InXVW1Cy4C",
    description: "Hint next to Add concept when this team has no glossary attached to the project",
  },
  addToGlossaryTeamEmpty: {
    defaultMessage: "No matching terms for {teamName}.",
    id: "sjTUZFh0+J",
    description: "Empty state when a team section has no matching glossary concepts",
  },
  addToGlossaryLocked: {
    defaultMessage: "This string is locked. Unlock it to add a concept.",
    id: "lYqWI3Hv5b",
    description: "Tooltip on a disabled CAT Add concept button when the current string is locked",
  },
});
