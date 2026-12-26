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

export const deleteDialogMessages = defineMessages({
  cancel: {
    defaultMessage: "Cancel",
    id: "Y0siNzLgP9",
    description: "Closes the question before something is deleted, and keeps it",
  },
  permanent: {
    defaultMessage: "You can't undo this.",
    id: "TttUcm3uaX",
    description:
      "Beside a warning icon, above the buttons of the question before something is deleted for good",
  },
  typeName: {
    defaultMessage: "Type <name>{thing}</name> to confirm",
    id: "4v9S37V/Ih",
    description:
      "Label of the field where people type the name of a project, translation memory or glossary before they can delete it. {thing} is that name, shown in bold",
  },
});
