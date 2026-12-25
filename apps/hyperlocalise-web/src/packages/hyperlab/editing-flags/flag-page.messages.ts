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

export const flagPageMessages = defineMessages({
  flagsTitle: {
    defaultMessage: "Flags",
    id: "mnIDIyLJHl",
    description: "Flags list page title",
  },
  workspaceBadge: {
    defaultMessage: "Workspace",
    id: "QDjT4jGHvt",
    description: "Badge of a page whose changes apply to the whole workspace",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "lX+aFDS5eM",
    description: "Leaves an editor or closes a dialog",
  },
  saveChanges: {
    defaultMessage: "Save changes",
    id: "rL1zVOJzb3",
    description: "Saves an edit",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "uAC0YIWHX7",
    description: "Shown while an edit is being saved",
  },
  copyKey: {
    defaultMessage: "Copy flag key",
    id: "OzmENhIddU",
    description: "Copies the key of a flag",
  },
  jsonTitle: {
    defaultMessage: "JSON value",
    id: "P5bHJqgbmj",
    description: "Heading and label of the always-on JSON editor",
  },
  unsaved: {
    defaultMessage: "Unsaved changes",
    id: "kxvpcdem7k",
    description: "Badge of an editor with changes",
  },
  currentValue: {
    defaultMessage: "Current value: {value}",
    id: "g8bvX9b/IG",
    description: "The saved value of an always-on setting",
  },
  configNotice: {
    defaultMessage:
      "Saving updates the value returned to every app that reads this flag, within a minute. No experiment is required.",
    id: "2rqZDH2l5f",
    description: "Notice above the always-on JSON editor",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change this flag.",
    id: "5sWXCi2GNZ",
    description: "Follows 'View only.' under the title of a flag, for people who can't change it",
  },
});
