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

export const guidelineListMessages = defineMessages({
  title: {
    defaultMessage: "Guidelines",
    id: "H7CL9Uh45J",
    description: "Heading for the guideline documents list on org and project pages",
  },
  nameColumn: {
    defaultMessage: "Name",
    id: "82zhKAB5IG",
    description: "Guideline document title column",
  },
  sourceColumn: {
    defaultMessage: "Source",
    id: "fLmZzaPkdA",
    description:
      "Column in the list of guidelines with the file or the Notion page that a guideline comes from",
  },
  charactersColumn: {
    defaultMessage: "Characters",
    id: "UKsBR3cAh9",
    description: "Column in the list of guidelines with how long the text of each one is",
  },
  localesColumn: {
    defaultMessage: "Languages",
    id: "vRsu8kKE2s",
    description: "Guideline document locales column",
  },
  projectsColumn: {
    defaultMessage: "Linked projects",
    id: "Tt5IwM9yLU",
    description: "Guideline linked projects column",
  },
  statusColumn: {
    defaultMessage: "Status",
    id: "R2qUYhn38m",
    description: "Guideline indexing status column",
  },
  actionsColumn: {
    defaultMessage: "Actions",
    id: "b0Xd22aRIL",
    description: "Guideline document actions column",
  },
  searchLabel: {
    defaultMessage: "Search",
    id: "VWt/y7sNMy",
    description: "Label for the guideline search field",
  },
  searchPlaceholder: {
    defaultMessage: "Search guidelines…",
    id: "8W6rl0KC0i",
    description: "Placeholder for searching guidelines by title or filename",
  },
  noResults: {
    defaultMessage: "No guidelines match your search",
    id: "RE7FFeBXeh",
    description: "Empty result after searching guidelines",
  },
  emptyTitle: {
    defaultMessage: "No guidelines yet",
    id: "TgL7Tdom2s",
    description: "Title when the organization has no guideline documents",
  },
  emptyDescription: {
    defaultMessage:
      "Upload a PDF, Word, or text file so Hyperlocalise can use it in guideline checks.",
    id: "zlNzIgAmkU",
    description: "Description in the empty guideline list state",
  },
  emptyProjectTitle: {
    defaultMessage: "No guidelines for this project",
    id: "NPxj2A77E6",
    description: "Title when a project view has no applicable guideline documents",
  },
  emptyProjectDescription: {
    defaultMessage:
      "Guidelines that apply to every project show here once uploaded. Use Assign new guideline below to attach an organization document to this project.",
    id: "8WxVSRLWX8",
    description: "Description when a project view has no applicable guideline documents",
  },
  emptyProjectAssignableTitle: {
    defaultMessage: "No guidelines assigned to this project",
    id: "lazYRIQgCX",
    description: "Title when a project has no guidelines but org documents can be assigned",
  },
  emptyProjectAssignableDescription: {
    defaultMessage:
      "This project does not have any guidelines yet. Assign an existing organization guideline below.",
    id: "V/6qeF00b1",
    description: "Description when assignable org guidelines exist for an empty project list",
  },
  processing: {
    defaultMessage: "Processing",
    id: "XVzHC8py80",
    description: "Status badge for a guideline document that is still being read",
  },
  ready: {
    defaultMessage: "Ready",
    id: "Jx4SYqNfS9",
    description: "Status badge for a guideline document that is ready to use",
  },
  failed: {
    defaultMessage: "Failed",
    id: "F8dRl91XI1",
    description: "Status badge for a guideline document that could not be read",
  },
  allLocales: {
    defaultMessage: "All languages",
    id: "oRJYh9DS7c",
    description: "Label for a guideline document that applies to every target locale",
  },
  allProjects: {
    defaultMessage: "All projects",
    id: "hGfT9UynLz",
    description: "Label for a guideline document that applies to every project",
  },
  noProjects: {
    defaultMessage: "No projects",
    id: "xBWj7BCSI8",
    description: "Label for a guideline document that applies to no project",
  },
  truncated: {
    defaultMessage: "Only the beginning of this file is used because it is very long.",
    id: "XE2fpGArfr",
    description: "Notice that a guideline document was truncated during extraction",
  },
  alwaysApply: {
    defaultMessage: "Always apply",
    id: "Si4jICTmG4",
    description: "Label for the switch that makes a guideline document mandatory",
  },
  delete: {
    defaultMessage: "Delete",
    id: "G8enB0YSsL",
    description: "Button to delete an uploaded guideline document",
  },
  edit: {
    defaultMessage: "Edit",
    id: "ZrgfPj1ehM",
    description: "Button to edit a guideline document",
  },
  deleteAllProjects: {
    defaultMessage: "Every project stops using it",
    id: "U1i9IiEgSI",
    description:
      "In the question before deleting a guideline document that applies to every project",
  },
  deleteProjects: {
    defaultMessage:
      "{count, plural, one {# project stops using it} other {# projects stop using it}}",
    id: "ygJru+Fj9d",
    description:
      "Above the names of the projects, in the question before deleting a guideline document",
  },
  deleteConfirm: {
    defaultMessage: "Delete guideline",
    id: "hOJ0/Rmnbp",
    description: "Button that confirms deleting a guideline document",
  },
  deleteTitle: {
    defaultMessage: "Delete {title}?",
    id: "376birkjzC",
    description: "Title of the dialog confirming deletion of a guideline document",
  },
  deleteBody: {
    defaultMessage: "It is no longer used for guideline checks.",
    id: "fImYc8ozkq",
    description: "Body of the dialog confirming deletion of a guideline document",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "v4m3Kj0t7W",
    description: "Button to close the guideline deletion dialog",
  },
  updateFailed: {
    defaultMessage: "Couldn't update the guideline.",
    id: "sR4KbzsjF5",
    description: "Toast when changing a guideline document setting fails",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the guideline.",
    id: "X1dX91Kp11",
    description: "Toast when deleting a guideline document fails",
  },
  unassignFromProject: {
    defaultMessage: "Unassign",
    id: "MMqixfCiT4",
    description: "Remove a guideline from the current project without deleting the org document",
  },
  undoUnassign: {
    defaultMessage: "Undo unassigning {title}",
    id: "b0oNyCps6P",
    description:
      "Accessible name of the button that gives a guideline back to the project it was just unassigned from",
  },
  restoreFailed: {
    defaultMessage: "Couldn't assign this guideline again.",
    id: "FCt8pnmWLQ",
    description:
      "Title of the notice when Undo could not give an unassigned guideline back to the project",
  },
  addedOutOfView: {
    defaultMessage: "Added to the workspace's guidelines",
    id: "AmHzlcgUAk",
    description:
      "Toast on a project's Guidelines page after someone added a guideline that this project doesn't use, so it isn't in this list",
  },
  unassignFailed: {
    defaultMessage: "Couldn't unassign this guideline.",
    id: "iEdZfPgL/j",
    description: "Toast when detaching a guideline from a project fails",
  },
  errorNoText: {
    defaultMessage: "No readable text was found in this file.",
    id: "HNyt1NxH1D",
    description: "Reason a guideline document failed: the file has no text",
  },
  errorAiDisabled: {
    defaultMessage:
      "Only AI can read an image or a scan, and AI is switched off. The file is read after someone switches AI on again.",
    id: "nuHdGjIdco",
    description:
      "Reason a guideline document failed: it is an image or a scanned PDF, and AI is switched off",
  },
  errorUnsupported: {
    defaultMessage: "This file format is not supported.",
    id: "ZUjeDr0kJm",
    description: "Reason a guideline document failed: unsupported format",
  },
  errorTooLarge: {
    defaultMessage: "This file is too large to process.",
    id: "aqL5Q4cYQs",
    description: "Reason a guideline document failed: the file is too large",
  },
  errorEncrypted: {
    defaultMessage: "This file is password protected.",
    id: "qjq5t+YcOG",
    description: "Reason a guideline document failed: the file is encrypted",
  },
  errorMalformed: {
    defaultMessage: "This file appears to be damaged.",
    id: "r+yexMeuDZ",
    description: "Reason a guideline document failed: the file is malformed",
  },
  errorEnqueueRetrying: {
    defaultMessage: "Processing will retry automatically.",
    id: "kN0LAIxQ9l",
    description:
      "Reason shown when guideline ingest enqueue failed but the server will retry via sweep",
  },
  errorGeneric: {
    defaultMessage: "Couldn't process this file. Upload it again to try again.",
    id: "+wXVfHfXQ1",
    description: "Reason a guideline document failed for an unknown or transient reason",
  },
  addSources: {
    defaultMessage: "Create Guideline",
    id: "ofo9o9nALD",
    description: "Button linking to the guideline upload page",
  },
});
