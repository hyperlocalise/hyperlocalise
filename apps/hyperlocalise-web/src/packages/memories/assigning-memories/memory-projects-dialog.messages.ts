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

export const memoryProjectsDialogMessages = defineMessages({
  title: {
    defaultMessage: "Projects using {memoryName}",
    id: "ZCuuhSVpDi",
    description: "Heading of the dialog that sets which projects use a translation memory",
  },
  description: {
    defaultMessage:
      "Choose which projects get matches from this memory and whether they add to it.",
    id: "7QWJoEbdx3",
    description: "Description of the dialog that sets which projects use a translation memory",
  },
  search: {
    defaultMessage: "Search projects to add",
    id: "WY8ILRBN9W",
    description: "Label of the project search field in a translation memory's projects dialog",
  },
  add: {
    defaultMessage: "Add {name}",
    id: "Q1tfzXON/m",
    description: "Accessible label of the button that adds a project to a translation memory",
  },
  otherMemories: {
    defaultMessage:
      "{count, plural, =0 {No memories yet} one {Uses # memory} other {Uses # memories}}",
    id: "I8vPyplxVr",
    description: "Project to add: how many translation memories the project uses",
  },
  noLanguages: {
    defaultMessage: "No target languages",
    id: "s9i/Us7uIm",
    description: "Project line: the project has no target languages",
  },
  noResults: {
    defaultMessage: "No projects to add match your search.",
    id: "S/CNKl0AHn",
    description: "Shown when the project search of a translation memory finds nothing",
  },
  noAvailable: {
    defaultMessage: "Every project already uses this memory.",
    id: "8iOs28B/PA",
    description: "Shown when there is no project left to add to a translation memory",
  },
  moreResults: {
    defaultMessage:
      "{count, plural, one {Search to find # more project.} other {Search to find # more projects.}}",
    id: "T/jbxlnI1P",
    description: "Shown when the list of projects to add is cut short",
  },
  searchFailed: {
    defaultMessage: "Couldn't load projects to add",
    id: "dmRfcb7ib5",
    description: "Error when the projects that can use a translation memory fail to load",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the projects using this memory",
    id: "+/sO6ij7+N",
    description: "Error when the projects of a translation memory fail to load",
  },
  assigned: {
    defaultMessage: "Assigned ({count, number})",
    id: "Ozc8TzK2YK",
    description: "Heading over the projects that use the translation memory",
  },
  empty: {
    defaultMessage: "No project uses this memory yet.",
    id: "9BMFvXTif0",
    description: "Shown when a translation memory has no projects",
  },
  priority: {
    defaultMessage: "Priority {rank, number} of {total, number}",
    id: "0VC8ZJbexS",
    description: "Place of this translation memory among the memories of a project",
  },
  onlyMemory: {
    defaultMessage: "Only memory",
    id: "Fye4P7qGq0",
    description: "The project uses no other translation memory",
  },
  showOrder: {
    defaultMessage: "Show memory order for {name}",
    id: "gVLvnlTOWg",
    description: "Accessible label of the button that opens a project's memory order",
  },
  orderHelp: {
    defaultMessage: "The order in which this project uses its memories. Drag to change it.",
    id: "0dp5P94Ee5",
    description: "Help over the translation memory order of a project",
  },
  orderHelpReadOnly: {
    defaultMessage: "The order in which this project uses its memories.",
    id: "dmrqT6ORhp",
    description:
      "Help over the translation memory order of a project that the person cannot change",
  },
  thisMemory: {
    defaultMessage: "This memory",
    id: "mZ2cEaJQim",
    description: "Marks the translation memory being edited in the order",
  },
  drag: {
    defaultMessage: "Drag {name} to a new place",
    id: "g5VwXXvWi/",
    description: "Tooltip of the drag handle of a translation memory",
  },
  moveUp: {
    defaultMessage: "Move {name} up",
    id: "nzWYo+m+GC",
    description: "Accessible label of the button that raises a translation memory's priority",
  },
  moveDown: {
    defaultMessage: "Move {name} down",
    id: "CYTlhU1DY/",
    description: "Accessible label of the button that lowers a translation memory's priority",
  },
  newProject: {
    defaultMessage: "Added when you save",
    id: "4FDYYOWyqD",
    description: "A project picked in the dialog but not saved yet",
  },
  remove: {
    defaultMessage: "Remove",
    id: "kAtvtqPn9b",
    description: "Button that takes the translation memory off a project",
  },
  removeLabel: {
    defaultMessage: "Remove {name}",
    id: "eVjs1uejz5",
    description: "Accessible label of the button that takes the translation memory off a project",
  },
  priorityTitle: {
    defaultMessage: "When memories have an equally good match, the higher one wins",
    id: "aZ9fuuWu5a",
    description: "Heading of the note on how a project picks between translation memories",
  },
  priorityDescription: {
    defaultMessage:
      "Each project has its own order. A better match always comes first, whatever the order.",
    id: "KwmeeTyBVl",
    description: "Note on how a project picks between translation memories",
  },
  accessDescription: {
    defaultMessage:
      "Every role gives a project matches. Working projects also add translations as they're approved, and Master projects when they're promoted. Reference is read-only.",
    id: "5jw1Q0kwBX",
    description: "Note on what the roles of a translation memory let a project do",
  },
  close: {
    defaultMessage: "Close",
    id: "31lK18Pbbr",
    description: "Closes the projects of a translation memory for people who can't change them",
  },
  save: {
    defaultMessage: "Save changes",
    id: "HeUb12SQo5",
    description: "Button that saves every change of the projects dialog at once",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the projects",
    id: "v+NYa7FHdH",
    description: "Warning when the projects of a translation memory could not be saved",
  },
  stale: {
    defaultMessage:
      "Someone else changed these projects. The list is up to date now, so make your changes again.",
    id: "+5tOcDS1np",
    description:
      "Warning when the projects of a translation memory changed while the person was editing them",
  },
  viewOnly: {
    defaultMessage:
      "Ask an admin or localization manager to change which projects use this memory.",
    id: "NkrEMiixDa",
    description:
      "Follows 'View only.' in the dialog that lists the projects of a translation memory, for people who can't change them",
  },
});
