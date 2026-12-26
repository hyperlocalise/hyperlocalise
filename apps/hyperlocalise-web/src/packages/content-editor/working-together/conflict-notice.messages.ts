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
  saveFailed: {
    defaultMessage: "Couldn't save your translation",
    id: "zSbJtwQFqN",
    description: "Title of the note under a string whose save was refused, over what to do next",
  },
  conflictBy: {
    defaultMessage: "{name} saved this string first. Choose which text stays.",
    id: "9PIxVNVEQO",
    description:
      "In the note under a string after a save was refused. {name} is the person who saved first",
  },
  conflict: {
    defaultMessage: "Someone else saved this string first. Choose which text stays.",
    id: "R6oclJTd+m",
    description:
      "In the note under a string after a save was refused, when it is not known who saved first",
  },
  copiesConflictBy: {
    defaultMessage:
      "{name} changed {changed, number} of these {total, plural, one {# identical string} other {# identical strings}} first. Choose which text stays.",
    id: "cLOHJr+Msx",
    description:
      "In the note under a row that stands for several identical strings, after a save to all of them was refused. {name} is the person who saved first, {changed} how many of the {total} strings they changed",
  },
  copiesConflict: {
    defaultMessage:
      "{changed, plural, one {# of these identical strings was} other {# of these identical strings were}} changed first. Choose which text stays.",
    id: "OcmNcoeiJO",
    description:
      "In the note under a row that stands for several identical strings, after a save to all of them was refused, when it is not known who saved first. {changed} is how many of the strings changed",
  },
  changed: {
    defaultMessage: "Someone else saved a new translation while you were typing",
    id: "Fev0w8VeN6",
    description:
      "Title of the note under a string with unsaved text after someone else saved another text",
  },
  changedDetail: {
    defaultMessage: "Nothing is lost. Your text is still in the field and is not saved yet.",
    id: "jJv6UkfmnQ",
    description:
      "In the note under a string with unsaved text after someone else saved another text",
  },
  sourceChanged: {
    defaultMessage: "The source changed while you were typing",
    id: "96kaHnVdPG",
    description:
      "Title of the note under a string with unsaved text after its source text changed. The change is marked in the source text above it",
  },
  sourceChangedDetail: {
    defaultMessage: "Check that your translation still fits, then keep it or change it.",
    id: "UUeRn5DbXl",
    description: "In the note under a string with unsaved text after its source text changed",
  },
  sourceRefusedDetail: {
    defaultMessage: "The source changed while you were typing. Check that your text still fits.",
    id: "BRz11ku5Is",
    description:
      "In the note under a string whose save was refused because its source text changed",
  },
  stillFits: {
    defaultMessage: "My text still fits",
    id: "EaSc02wtYo",
    description:
      "Button that keeps the person's translation after the source text changed under it. After a refused save it also saves the translation",
  },
  someoneElse: {
    defaultMessage: "Someone else",
    id: "gus2pQmg2i",
    description: "Label beside the text another person saved, when it is not known who it was",
  },
  theirsApproved: {
    defaultMessage: "Approved",
    id: "MDFyE/aHxK",
    description: "Under a person's name beside the translation they approved",
  },
  theirsSaved: {
    defaultMessage: "Saved",
    id: "qVBo//0wXF",
    description: "Under a person's name beside the translation they saved",
  },
  you: {
    defaultMessage: "You",
    id: "BrvgfKbnNy",
    description: "Label beside the person's own text, under the one someone else saved",
  },
  notSaved: {
    defaultMessage: "Not saved",
    id: "MI+bDGitp9",
    description: "Under You, beside the person's own text that is not saved",
  },
  keepMineForAll: {
    defaultMessage: "Keep mine for all {count, number}",
    id: "lSu2XNNqQW",
    description:
      "Button that saves the person's own text to all of several identical strings. {count} is how many there are",
  },
  tookTheirs: {
    defaultMessage: "Your text was replaced with theirs",
    id: "pO7KuZEV2R",
    description: "Shown on a string after the person took the text someone else saved",
  },
  undo: {
    defaultMessage: "Undo",
    id: "spxgbA86Nf",
    description: "Button that puts the person's own text back after they took someone else's",
  },
  chooseText: {
    defaultMessage: "Choose a text",
    id: "SzmZZpFdH2",
    description: "Mark on a closed row whose unsaved text clashes with one that someone else saved",
  },
  checkSource: {
    defaultMessage: "Source changed",
    id: "gGf8jdmlQ9",
    description: "Mark on a closed row with unsaved text whose source text has changed since",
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
