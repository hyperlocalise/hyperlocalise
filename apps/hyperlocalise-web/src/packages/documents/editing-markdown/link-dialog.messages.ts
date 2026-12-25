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

export const linkDialogMessages = defineMessages({
  linkDialogDescription: {
    defaultMessage: "Links the selected text to an address.",
    id: "y7pJaroMeh",
    description: "Read out to screen readers when the text editor's link dialog opens",
  },
  linkDialogTitle: {
    defaultMessage: "Add link",
    id: "zs3alXb+lv",
    description: "Title of the dialog that asks for the address of a link in the text editor",
  },
  linkDialogUrlLabel: {
    defaultMessage: "Link address",
    id: "rMRqm0mG9v",
    description: "Label of the address field in the text editor's link dialog",
  },
  linkDialogSave: {
    defaultMessage: "Save link",
    id: "WlEjuvaIJI",
    description: "Button that adds the link in the text editor's link dialog",
  },
});
