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

export const savedViewEditorMessages = defineMessages({
  newView: {
    defaultMessage: "New view",
    id: "Vy4zrO5BYN",
    description: "Accessible name of the form that saves a list's filters as a new view",
  },
  editView: {
    defaultMessage: "Edit “{name}”",
    id: "Or+9J0LVpf",
    description: "Accessible name of the form that changes a saved view",
  },
  icon: {
    defaultMessage: "Icon and color",
    id: "PSB3xRVnWj",
    description: "Accessible label of the button that picks a saved view's icon and its color",
  },
  name: {
    defaultMessage: "View name",
    id: "oEuo3pXzPF",
    description: "Placeholder and accessible label of the field that names a saved view",
  },
  description: {
    defaultMessage: "Description (optional)",
    id: "ZnM5adcU0g",
    description: "Placeholder and accessible label of the field that describes a saved view",
  },
  savesFilters: {
    defaultMessage:
      "Saves the filters, search and sort you see now. Change them any time before you save.",
    id: "+hLU7qcNej",
    description:
      "Hint in the form for a saved view of a list. The filters are just above and below it",
  },
  savesFiltersAndColumns: {
    defaultMessage:
      "Saves the filters, search, sort and columns you see now. Change them any time before you save.",
    id: "q1buOEhhNp",
    description:
      "Hint in the form for a saved view of a list with columns. The filters and the Columns menu are just above and below it",
  },
  nothingToSave: {
    defaultMessage: "Add a filter or a search to save it in this view.",
    id: "uh8u4tm+c3",
    description:
      "Hint in the form for a saved view while its list has no filters, so there is nothing to save",
  },
  nameTaken: {
    defaultMessage: "You already have a view with this name.",
    id: "4dYBJGW1n7",
    description: "Error under the name of a saved view when another view has the same name",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "F4CbkwxFiQ",
    description: "Closes the form for a saved view without saving it",
  },
  create: {
    defaultMessage: "Create view",
    id: "FbRIStpC5u",
    description: "Saves a new view of a list",
  },
  save: {
    defaultMessage: "Save changes",
    id: "Ltwu4eDdMW",
    description: "Saves an existing view of a list after someone edited it",
  },
});
