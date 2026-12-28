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

export const issueRowMenuMessages = defineMessages({
  actionsFor: {
    defaultMessage: "Actions for {name}",
    id: "Z8hfamHV9Z",
    description: "Name of the menu of a query, and of the button that opens it",
  },
  actionsForMany: {
    defaultMessage:
      "{count, plural, one {Actions for # selected query} other {Actions for # selected queries}}",
    id: "bLP/56QjHD",
    description:
      "Name of the menu of a query while it and others are selected. The menu changes all of them.",
  },
  selectedQueries: {
    defaultMessage: "{count, plural, one {# selected query} other {# selected queries}}",
    id: "LKf7SV07lF",
    description:
      "First line in the menu of a query while several are selected: how many queries it changes",
  },
  openQuery: {
    defaultMessage: "Open query",
    id: "WcyRBK//ni",
    description: "In the menu of a query: opens its page",
  },
  openEditor: {
    defaultMessage: "Open in editor",
    id: "3pMMXqGeZM",
    description: "In the menu of a query about a string: opens the string in the content editor",
  },
  status: {
    defaultMessage: "Status",
    id: "soE9N7uf9P",
    description: "In the menu of a query: the field that says if it is open or resolved",
  },
  assignee: {
    defaultMessage: "Assignee",
    id: "xamXr58rMF",
    description: "In the menu of a query: the field that says who answers it",
  },
  priority: {
    defaultMessage: "Priority",
    id: "IoUmlc5Ehi",
    description: "In the menu of a query: the field that says how urgent it is",
  },
  type: {
    defaultMessage: "Type",
    id: "CitlFngdRz",
    description: "In the menu of a query: the field that says what kind of question it is",
  },
  mixed: {
    defaultMessage: "Mixed",
    id: "AB8IcsL4ie",
    description: "In the menu of several queries: they have different values for this field",
  },
  none: {
    defaultMessage: "None",
    id: "eurjzNMia3",
    description: "In the menu of a query: this field has no value",
  },
  nobody: {
    defaultMessage: "Nobody",
    id: "qrUWxlnVW2",
    description: "In the menu of a query: no person has it",
  },
  peopleLoading: {
    defaultMessage: "Loading people…",
    id: "hAjbUPKyyz",
    description: "In the menu of a query, while the list of people loads",
  },
  peopleFailed: {
    defaultMessage: "Couldn't load the people",
    id: "xf6uu0Qlia",
    description: "In the menu of a query, when the list of people didn't load",
  },
  peopleEmpty: {
    defaultMessage: "No people to assign",
    id: "q1aYgrCGN0",
    description: "In the menu of a query, when the project has nobody to give it to",
  },
});
