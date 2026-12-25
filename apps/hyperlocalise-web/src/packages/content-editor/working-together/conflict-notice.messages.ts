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

export const contentEditorConflictNoticeMessages = defineMessages({
  conflictBy: {
    defaultMessage:
      "{name} changed this translation before your save arrived, so yours was not saved. Which text do you want?",
    id: "G6Sa5RIMRZ",
    description:
      "Under a translation field after a save was refused. {name} is the person who saved first",
  },
  conflict: {
    defaultMessage:
      "This translation changed before your save arrived, so yours was not saved. Which text do you want?",
    id: "3kRhBfGDXg",
    description:
      "Under a translation field after a save was refused, when it is not known who saved first",
  },
  conflictSaveAgain: {
    defaultMessage:
      "This translation changed before your save arrived, so yours was not saved. Save again to replace the saved text, or take it.",
    id: "qU3w55pfB+",
    description:
      "Under a translation field after a save was refused, in an editor where the person saves again to keep their own text",
  },
  changed: {
    defaultMessage:
      "This translation changed while you were editing. Your unsaved text is still here.",
    id: "z5GQEHCEKI",
    description:
      "Under a translation field with unsaved text after someone else saved another text",
  },
  viewNew: {
    defaultMessage: "View the new text",
    id: "oUCQNZWm9R",
    description: "Button that shows the text someone else saved while this person was editing",
  },
  hideNew: {
    defaultMessage: "Hide the new text",
    id: "NdW13Uh4rC",
    description: "Button that hides the text someone else saved while this person was editing",
  },
  savedText: {
    defaultMessage: "Saved text",
    id: "ht5NrSrGiD",
    description: "Label over the text someone else saved, next to the person's own unsaved text",
  },
  emptyText: {
    defaultMessage: "The translation was cleared.",
    id: "zcAFBtiKdi",
    description: "Stands in for the saved text when someone else removed the translation",
  },
  keepMine: {
    defaultMessage: "Keep mine",
    id: "Em+TT1ANqS",
    description: "Button that keeps the person's own text over the one someone else saved",
  },
  takeTheirs: {
    defaultMessage: "Take theirs",
    id: "B8g5w0gWzr",
    description: "Button that drops the person's own text for the one someone else saved",
  },
  keepFailed: {
    defaultMessage:
      "Couldn't save your text. It is still in the field, so you can save it from there.",
    id: "oOlG9zv9rU",
    description: "Error after pressing Keep mine when the text could not be stored",
  },
  deleted: {
    defaultMessage: "This string was deleted, so it can no longer be translated.",
    id: "MxgcuDw/Oo",
    description: "Under the translation field of a string that was deleted while it was open",
  },
  deletedWithText: {
    defaultMessage:
      "This string was deleted, so your text can't be saved. Copy it if you still need it.",
    id: "HUKTAOQDAo",
    description:
      "Under the translation field of a string that was deleted while the person had unsaved text",
  },
  copyMine: {
    defaultMessage: "Copy my text",
    id: "qR/6+TnO+C",
    description: "Button that copies the person's unsaved text of a deleted string",
  },
});
