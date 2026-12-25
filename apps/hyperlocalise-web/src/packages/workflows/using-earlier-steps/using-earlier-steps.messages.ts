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

export const usingEarlierStepsMessages = defineMessages({
  insertField: {
    defaultMessage: "Insert a field into {label}",
    id: "7zsudhIRfP",
    description:
      "Accessible name of the button that puts a field of an earlier workflow step into a setting's text; {label} is the setting",
  },
  insertFieldTitle: {
    defaultMessage: "Insert a field from an earlier step",
    id: "it+CxLEVkH",
    description:
      "Tooltip of the button that puts a field of an earlier workflow step into a setting's text",
  },
  insertFieldSearch: {
    defaultMessage: "Find a field",
    id: "V2whWmooom",
    description: "Search box of the menu that lists the fields of earlier workflow steps",
  },
  insertFieldEmpty: {
    defaultMessage: "No fields from earlier steps.",
    id: "u9Qg5J09WM",
    description: "Shown when the menu of fields from earlier workflow steps has nothing to list",
  },
  fieldReferenceUnavailable: {
    defaultMessage: "{reference} cannot be read here: that step does not run before this one.",
    id: "WYSFWtMM/n",
    description:
      "Tooltip of a field pill in a workflow step's setting whose step is gone or runs later; reference is the step and field, such as 'HTTP request › status'",
  },
  connectOnCanvas: {
    defaultMessage: "Connect this on the canvas.",
    id: "hLqs+EeEG8",
    description:
      "Shown in place of the editor of a workflow step setting that only a data wire can feed",
  },
  triggerBadge: {
    defaultMessage: "Trigger",
    id: "vwVyosrRNf",
    description: "Accessible label for the lightning badge on trigger nodes",
  },
});
