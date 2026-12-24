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

export const useTranslationAsSourceDialogMessages = defineMessages({
  title: {
    defaultMessage: "Use translation as source",
    id: "dI5ymCilup",
    description: "Title of the dialog that sends a file's translation to another project",
  },
  description: {
    defaultMessage:
      "Sends this file's approved translation to another project as a source file. Sending again updates the same strings.",
    id: "/yX5hT0FrB",
    description: "Explains what sending a file's translation to another project does",
  },
  fileLabel: {
    defaultMessage: "File",
    id: "pjL8M2ouPW",
    description: "Label of the file whose translation is sent to another project",
  },
  translationLabel: {
    defaultMessage: "Translation",
    id: "cPnSQmLo15",
    description:
      "Label of the language whose translation is sent, which is the source language of the chosen project",
  },
  searchProjects: {
    defaultMessage: "Search projects",
    id: "9p8YTeTqKG",
    description: "Search box in the project list of the use translation as source dialog",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "QR0w++0y/H",
    description: "Checks again what the chosen project has, after that failed",
  },
  close: {
    defaultMessage: "Close",
    id: "1g2nWanTRe",
    description: "Closes the use translation as source dialog when nothing can be sent",
  },
  projectLabel: {
    defaultMessage: "Project",
    id: "oVwZVHATKc",
    description: "Label of the project picker in the use translation as source dialog",
  },
  noDestinations: {
    defaultMessage: "No project has one of this project's languages as its source language.",
    id: "Dp1kVgZalR",
    description: "Shown when no project can take this file's translation as its source",
  },
  keepsApprovedNote: {
    defaultMessage:
      "When this text changes later, approved translations in {project} stay approved. To change this, use “When source text changes” in that project's settings.",
    id: "V2KbNrUrJg",
    description:
      "Note shown when the chosen project keeps approved translations approved after its source text changes",
  },
  notApproved: {
    defaultMessage:
      "{missingCount, plural, one {# of {totalCount} strings has} other {# of {totalCount} strings have}} no approved translation in {language} yet.",
    id: "VTqQowaju6",
    description:
      "Shown when the file cannot be sent because some strings have no approved translation",
  },
  moreMissing: {
    defaultMessage: "and {count} more",
    id: "O50a0IrZ5J",
    description: "Ends the list of strings without an approved translation when it is cut short",
  },
  destinationSentFromFile: {
    defaultMessage: "{project} has {file}, sent there from {sourceFile} in this project on {date}.",
    id: "lf7+6Z8f2F",
    description:
      "Before sending: the chosen project already has a file at this path, sent there from another file of this project",
  },
  destinationSentFromProject: {
    defaultMessage: "{project} has {file}, sent there from {fromProject} on {date}.",
    id: "+r4OeUKzzR",
    description:
      "Before sending: the chosen project already has a file at this path, sent there from the named other project",
  },
  destinationSentFromAnotherProject: {
    defaultMessage: "{project} has {file}, sent there from another project on {date}.",
    id: "dBVCW5AO9t",
    description:
      "Before sending: the chosen project already has a file at this path, sent there from a project the person cannot open",
  },
  destinationUploadedBy: {
    defaultMessage: "{project} has {file}, uploaded by {person} on {date}.",
    id: "1hEhoxNYST",
    description:
      "Before sending: the chosen project already has a file at this path, uploaded there by the named person",
  },
  destinationAdded: {
    defaultMessage: "{project} has {file}, added there on {date}.",
    id: "E9W4QQQObO",
    description:
      "Before sending: the chosen project already has a file at this path, added there by an integration or the app",
  },
  destinationReplaceConsequence: {
    defaultMessage:
      "Sending replaces it. Strings it has that this file lacks are hidden there, with their translations. If someone corrected text in that file there, make the same corrections here first, or this send undoes them.",
    id: "dVX1RKVbeC",
    description:
      "Before sending, after where the chosen project's file came from: what replacing it does",
  },
  destinationFromSync: {
    defaultMessage:
      "{project} has {file}, added on {date} by its connection to a repository, which may put its copy back the next time it runs.",
    id: "qKKPab5pTz",
    description:
      "Before sending: the chosen project's file at this path came from its repository sync or GitHub automation",
  },
  destinationFileLoadFailed: {
    defaultMessage:
      "Couldn't check what {project} has at this path, so the file can't be sent yet.",
    id: "4HjGTRY3cQ",
    description:
      "Shown when the dialog could not read what the chosen project has at the path a send writes to",
  },
  destinationChanged: {
    defaultMessage:
      "The file in that project changed since this dialog opened. Check what it has now, then send again.",
    id: "TOVA9GIvAK",
    description:
      "Shown when a send is refused because the chosen project's file at this path changed after the dialog showed it",
  },
  cannotBeWritten: {
    defaultMessage: "Couldn't create this file in that language, so it was not sent.",
    id: "RX5nAwE/Dl",
    description:
      "Shown when a file cannot be sent because the app cannot write the file in the other project's source language",
  },
  readsDifferently: {
    defaultMessage:
      "This file was not sent, because the other project would not read it as the same strings. For an Excel file, the usual causes are a first-row cell that is just the name of that project's source language, a formula in that language's column, or Import filters saved without a source column. The Files guide lists the others.",
    id: "XR2kKN8gAW",
    description:
      "Shown when a file cannot be sent because the other project would split it into different strings",
  },
  checkUnavailable: {
    defaultMessage:
      "Couldn't check the file before sending, so it was not sent. Try again in a moment.",
    id: "TWqOXqSkki",
    description:
      "Shown when a file is not sent because the app could not read the translated file back to check it; sending again may work",
  },
  notReady: {
    defaultMessage: "The file is still being read. Try again in a moment.",
    id: "AyjfFUnUax",
    description: "Shown when a file cannot be sent because its newest upload is still being read",
  },
  readFailed: {
    defaultMessage:
      "Couldn't read the newest upload of this file. Upload the file again, then send it.",
    id: "OPulC8KTLM",
    description: "Shown when a file cannot be sent because its newest upload failed to be read",
  },
  noStrings: {
    defaultMessage: "This file has no strings to send.",
    id: "lzBzhUGbTB",
    description: "Shown when a file cannot be sent because it has no strings",
  },
  destinationBranchProtected: {
    defaultMessage: "That project's default branch is protected, so files cannot be sent to it.",
    id: "9vyJJBOGUU",
    description:
      "Shown when a send is refused because the chosen project's default branch, which sends are written to, is protected",
  },
  roleCannotSend: {
    defaultMessage: "Your role cannot send files to another project.",
    id: "aVCtNPy4Tq",
    description: "Shown when the person's workspace role may not send a file to another project",
  },
  loadFailed: {
    defaultMessage: "Couldn't load projects.",
    id: "ziVTLIqfwL",
    description: "Shown when the projects that can take this file's translation fail to load",
  },
  sendFailed: {
    defaultMessage: "Couldn't send the file.",
    id: "0K5vBEDr0e",
    description: "Shown when sending a file's translation to another project fails",
  },
  sendSuccess: {
    defaultMessage: "File sent to {project}.",
    id: "kVuoK77keH",
    description: "Toast after a file's translation is sent to another project as its source",
  },
  lastSentLabel: {
    defaultMessage: "Last sent",
    id: "b24/h0kPt5",
    description: "Label of when this file's translation was last sent to the chosen project",
  },
  lastSentChanged: {
    defaultMessage: "The {language} translation has changed since, or the file was uploaded again.",
    id: "xTzwAWHaSg",
    description:
      "Under the date this file was last sent to the chosen project: its translation in that language or the file itself changed afterwards",
  },
  replace: {
    defaultMessage: "Send and replace",
    id: "vEt/FzUweg",
    description:
      "Send button label when the send replaces a file the chosen project has from elsewhere",
  },
  send: {
    defaultMessage: "Send",
    id: "bh+4Gvynlp",
    description: "Button that sends a file's translation to the chosen project",
  },
});
