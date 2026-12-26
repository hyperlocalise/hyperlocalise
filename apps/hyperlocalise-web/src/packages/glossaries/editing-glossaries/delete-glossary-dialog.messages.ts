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

export const deleteGlossaryDialogMessages = defineMessages({
  title: {
    defaultMessage: "Delete {glossaryName}?",
    id: "mSVkSW/rxR",
    description: "Title of the dialog that asks before a glossary is deleted",
  },
  terms: {
    defaultMessage:
      "{count, plural, =0 {It has no terms.} one {Its # term is deleted too, with its history.} other {Its # terms are deleted too, with their history.}}",
    id: "XkPQqlTduy",
    description: "What deleting a glossary takes with it, in the dialog that asks before",
  },
  allTerms: {
    defaultMessage: "All of its terms are deleted too, with their history.",
    id: "qIaqhLvmCd",
    description:
      "What deleting a glossary takes with it, in the dialog that asks before, when the number of terms is not known",
  },
  affectedProjects: {
    defaultMessage:
      "{count, plural, one {# project} other {# projects}} will stop getting terms and checks from it",
    id: "iRAs7hQgMx",
    description: "Title above the projects that use a glossary, in the dialog that deletes it",
  },
  translationsStay: {
    defaultMessage: "Translations in those projects stay as they are.",
    id: "pURL0GSX3a",
    description:
      "Reassurance below the projects that use a glossary, in the dialog that deletes it",
  },
  noProjects: {
    defaultMessage: "No project uses this glossary.",
    id: "C1c+Fr4lC9",
    description: "Shown in the dialog that deletes a glossary when no project is attached to it",
  },
  exportHint: {
    defaultMessage: "Want a copy? Export it before you delete it.",
    id: "m/lBTU7WH0",
    description:
      "Suggests exporting a glossary before deleting it. Next to the Export first button",
  },
  exportFirst: {
    defaultMessage: "Export first",
    id: "47GNkoZHoS",
    description: "Button in the delete glossary dialog that opens the export instead of deleting",
  },
  confirm: {
    defaultMessage: "Delete glossary",
    id: "+WLC+hhBi3",
    description: "Button that deletes a glossary for good, after its name was typed",
  },
  failed: {
    defaultMessage: "Couldn't delete the glossary",
    id: "WxYQswagxY",
    description:
      "Title above the reason when deleting a glossary failed, in the dialog that asks before",
  },
});
