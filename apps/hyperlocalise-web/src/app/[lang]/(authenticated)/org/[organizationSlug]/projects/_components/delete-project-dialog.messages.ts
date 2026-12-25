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

export const deleteProjectDialogMessages = defineMessages({
  title: {
    defaultMessage: "Delete {projectName}?",
    id: "P5DwdV6hEu",
    description: "Title of the dialog that asks before a project is deleted",
  },
  description: {
    defaultMessage:
      "Its files, strings, translations, screenshots, queries and releases are deleted too, and apps that load translations from it stop getting new ones. Its jobs stay in the list, without a project.",
    id: "eD/+JXAlFF",
    description: "What deleting a project takes with it, in the dialog that asks before",
  },
  delete: {
    defaultMessage: "Delete project",
    id: "9urVtmbh0j",
    description: "Button that deletes a project for good, after its name was typed",
  },
  failed: {
    defaultMessage: "Couldn't delete the project",
    id: "OrzkZ4A8YX",
    description:
      "Title above the reason when deleting a project failed, in the dialog that asks before",
  },
});
