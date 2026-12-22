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

export const glossaryProjectsDialogMessages = defineMessages({
  manage: {
    defaultMessage: "Manage projects",
    id: "67X3scVwJQ",
    description: "Button and heading of the dialog that sets which projects use a glossary",
  },
  description: {
    defaultMessage:
      "Add this glossary to projects, and set which glossary wins when two have the same term.",
    id: "qo17ngwJkp",
    description: "Description of the manage projects dialog",
  },
  search: {
    defaultMessage: "Search projects to add",
    id: "jdfoLkKnL2",
    description: "Label of the project search field",
  },
  add: {
    defaultMessage: "Add {name}",
    id: "D86fJwuP1z",
    description: "Accessible label of the button that adds a project",
  },
  noResults: {
    defaultMessage: "No projects to add match your search.",
    id: "VuU+D4BOHr",
    description: "Shown when the project search finds nothing",
  },
  noAvailable: {
    defaultMessage: "Every project with this source language already uses this glossary.",
    id: "GzO6Ly2uvw",
    description: "Shown when there is no project left to add",
  },
  moreResults: {
    defaultMessage:
      "{count, plural, one {Search to find # more project.} other {Search to find # more projects.}}",
    id: "jSsSNuAsOu",
    description: "Shown when the project list is cut short",
  },
  assigned: {
    defaultMessage: "Projects using this glossary",
    id: "MZCY3ADnJ0",
    description: "Heading over the projects that use the glossary",
  },
  empty: {
    defaultMessage: "No project uses this glossary yet.",
    id: "SEQKxWsAhm",
    description: "Shown when the glossary has no projects",
  },
  coverageAll: {
    defaultMessage: "All languages covered",
    id: "bis+68IoLn",
    description: "Project line: the glossary has terms in every target language",
  },
  coverageNone: {
    defaultMessage: "{missing} missing",
    id: "Zlvw/87FrC",
    description: "Project line: languages without terms, when none has any",
  },
  coverageSome: {
    defaultMessage: "{missing} missing · {covered} covered",
    id: "qFXVhSBgiK",
    description: "Project line: languages without terms, then languages with terms",
  },
  noLanguages: {
    defaultMessage: "No target languages",
    id: "s9i/Us7uIm",
    description: "Project line: the project has no target languages",
  },
  priority: {
    defaultMessage: "Priority {rank, number} of {total, number}",
    id: "H2S1PMLuTU",
    description: "Place of this glossary among the glossaries of a project",
  },
  onlyGlossary: {
    defaultMessage: "Only glossary",
    id: "aI3tr+KIQZ",
    description: "The project uses no other glossary",
  },
  newProject: {
    defaultMessage: "Added when you save",
    id: "4FDYYOWyqD",
    description: "A project picked in the dialog but not saved yet",
  },
  newProjectHelp: {
    defaultMessage:
      "This glossary goes last in the project. You can change the order after you save.",
    id: "7XXX8Mw17i",
    description: "Shown under a project that is not saved yet",
  },
  showOrder: {
    defaultMessage: "Show glossary order for {name}",
    id: "gpGpW+FPNl",
    description: "Accessible label of the button that opens a project’s glossary order",
  },
  orderHelp: {
    defaultMessage:
      "Drag to change the order. When two glossaries have the same term, the higher one wins.",
    id: "TbAC+D08qk",
    description: "Help over the glossary order of a project",
  },
  thisGlossary: {
    defaultMessage: "This glossary",
    id: "RpEDXsm1Ya",
    description: "Marks the glossary being edited in the order",
  },
  drag: {
    defaultMessage: "Drag {name} to a new place",
    id: "CkvkYyTjcn",
    description: "Accessible label of the drag handle of a glossary",
  },
  moveUp: {
    defaultMessage: "Move {name} up",
    id: "1tMsRVCHsc",
    description: "Accessible label of the button that raises a glossary’s priority",
  },
  moveDown: {
    defaultMessage: "Move {name} down",
    id: "WESJpV4NY6",
    description: "Accessible label of the button that lowers a glossary’s priority",
  },
  remove: {
    defaultMessage: "Remove",
    id: "NMEH+kRxRB",
    description: "Button that takes the glossary off a project",
  },
  removeLabel: {
    defaultMessage: "Remove {name}",
    id: "TeJMn5X/rx",
    description: "Accessible label of the button that takes the glossary off a project",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "Qo+4S7AuZj",
    description: "Button that closes the dialog without saving",
  },
  save: {
    defaultMessage: "Save projects",
    id: "Z1gPfmm+vx",
    description: "Button that saves every project change at once",
  },
  saved: {
    defaultMessage: "Projects saved",
    id: "5spQOifiFa",
    description: "Toast after the project changes were saved",
  },
  saveFailed: {
    defaultMessage: "Unable to save the projects",
    id: "/jg1JVAvfb",
    description: "Toast when the project changes could not be saved",
  },
});
