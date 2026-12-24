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

export const dictionaryDeleteDialogMessages = defineMessages({
  title: {
    defaultMessage: "Delete this dictionary?",
    id: "C2iu08RHFt",
    description: "Title of the dialog that confirms deleting a dictionary",
  },
  deletes: {
    defaultMessage:
      "{count, plural, =0 {This permanently deletes {dictionaryName}, which has no words.} one {This permanently deletes {dictionaryName} and its # accepted word.} other {This permanently deletes {dictionaryName} and its # accepted words.}}",
    id: "SxcHe3p7qe",
    description: "What deleting a dictionary removes. The count covers the words of every locale",
  },
  flagsAgain: {
    defaultMessage:
      "Spellcheck may start flagging {count, plural, one {this word} other {these words}} again in {projects}.",
    id: "mTGFuAS/YG",
    description:
      "What deleting an active dictionary does to the projects that use it. {projects} is a list of project names",
  },
  moreProjects: {
    defaultMessage: "{count, plural, one {# more project} other {# more projects}}",
    id: "pZ1ltD7Opw",
    description: "Last item of a list of project names, for the projects not named",
  },
  noProjects: {
    defaultMessage: "No project uses it, so spellcheck results won't change.",
    id: "XUP9dN293B",
    description: "What deleting a dictionary that is not assigned to any project does",
  },
  projectsLoading: {
    defaultMessage:
      "Spellcheck may start flagging {count, plural, one {this word} other {these words}} again in the projects that use it.",
    id: "/Ut+1JZN4d",
    description:
      "What deleting an active dictionary does, while the projects that use it are still loading",
  },
  projectsFailed: {
    defaultMessage:
      "We couldn't check which projects use it. Spellcheck may start flagging {count, plural, one {this word} other {these words}} again in those projects.",
    id: "PQt8l1+GdY",
    description:
      "What deleting an active dictionary does, when the projects that use it failed to load",
  },
  notInUseInProjects: {
    defaultMessage:
      "It's assigned to {projects}, but spellcheck only uses active dictionaries, so results there won't change.",
    id: "Z3/83bAila",
    description:
      "What deleting a draft or archived dictionary does. {projects} is a list of project names",
  },
  notInUse: {
    defaultMessage: "Spellcheck only uses active dictionaries, so results won't change.",
    id: "75zTshWfQ+",
    description:
      "What deleting a draft or archived dictionary does, when its projects are not known",
  },
  permanent: {
    defaultMessage: "This can't be undone.",
    id: "AWJf6KdKSn",
    description: "Last sentence of the dialog that confirms deleting a dictionary",
  },
  archiveInstead: {
    defaultMessage: "Archive instead",
    id: "Fl3JDmzEU/",
    description:
      "Button that archives the dictionary, so it can be restored, instead of deleting it",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "aKw2VjeAS4",
    description: "Closes the dialog and keeps the dictionary as it is",
  },
  confirm: {
    defaultMessage: "Delete dictionary",
    id: "4VMpbjlnKQ",
    description: "Button that deletes the dictionary for good",
  },
});
