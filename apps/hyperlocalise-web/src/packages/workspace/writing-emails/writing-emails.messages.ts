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

export const writingEmailsMessages = defineMessages({
  variableRecipient: {
    defaultMessage: "First name",
    id: "XXuyJ5Z/0A",
    description:
      "Something filled in for each notification email: the first name of the person who gets the email. Shown as a chip inside the text",
  },
  variableTitle: {
    defaultMessage: "What it is about",
    id: "HaEMWiaD5r",
    description:
      "Something filled in for each notification email: the name of the job, query, project or other thing the email is about. Shown as a chip inside the text",
  },
  variableActor: {
    defaultMessage: "Who did it",
    id: "1V8qAtDmli",
    description:
      "Something filled in for each notification email: the name of the person who did what the email is about. Shown as a chip inside the text",
  },
  variableProject: {
    defaultMessage: "Project",
    id: "CcYfwReR20",
    description:
      "Something filled in for each notification email: the name of the project. Shown as a chip inside the text",
  },
  variableWords: {
    defaultMessage: "Word count",
    id: "vrb3lnc80W",
    description:
      "Something filled in for each notification email: how many words the job has, such as 1,240 words. Shown as a chip inside the text",
  },
  variableDue: {
    defaultMessage: "Due date",
    id: "awtOSw0B9P",
    description:
      "Something filled in for each notification email: the due date. Shown as a chip inside the text",
  },
  variableWorkspace: {
    defaultMessage: "Workspace",
    id: "Am84GgDdAF",
    description:
      "Something filled in for each notification email: the name of the workspace. Shown as a chip inside the text",
  },
  pageTitle: {
    defaultMessage: "Notification emails",
    id: "dFVmqim7S+",
    description: "Title of the settings page for a workspace's own words in notification emails",
  },
  pageDescription: {
    defaultMessage: "Write the subject and message of the emails people get about their work.",
    id: "eDIrMjvUyX",
    description:
      "Description of the settings page for a workspace's own words in notification emails",
  },
  loading: {
    defaultMessage: "Loading emails…",
    id: "KlG/T9ym9e",
    description: "Shown while the list of notification emails loads",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the emails",
    id: "sHMzs441G1",
    description: "Shown when the list of notification emails could not be loaded",
  },
  edit: {
    defaultMessage: "Edit",
    id: "ifEGq5cZZy",
    description: "Button that opens a notification email to write it",
  },
  editNamed: {
    defaultMessage: "Edit {email}",
    id: "11iskSYoLE",
    description:
      "Name of the button that opens a notification email, for screen readers. email is its name, such as Job assigned",
  },
  ownWords: {
    defaultMessage: "Your words",
    id: "lok8iTzrU7",
    description: "Badge on a notification email that the workspace has written itself",
  },
  everyLanguage: {
    defaultMessage: "Every language",
    id: "nodHmo7TMT",
    description: "The text of a notification email for readers of every language",
  },
  sheetDescription: {
    defaultMessage: "The logo, the details, the button and the link to unsubscribe always stay.",
    id: "FFQtQKJkXv",
    description:
      "Under the name of a notification email that people are writing: what they cannot change",
  },
  languageLabel: {
    defaultMessage: "Language of the reader",
    id: "gO4Uy4wXVb",
    description: "Label of the choice whose readers get this text of a notification email",
  },
  languageHelp: {
    defaultMessage: "Used for readers whose language has no words of its own.",
    id: "S149TQpl4x",
    description: "Under the choice Every language of a notification email",
  },
  subjectLabel: {
    defaultMessage: "Subject",
    id: "8wVVrFK0so",
    description: "Label of the subject of a notification email",
  },
  messageLabel: {
    defaultMessage: "Message",
    id: "6J7y7jnpea",
    description: "Label of the message at the top of a notification email",
  },
  messagePlaceholder: {
    defaultMessage: "Shown above the details. Leave it blank for none.",
    id: "uesm5AUk80",
    description: "Placeholder of the message of a notification email",
  },
  insert: {
    defaultMessage: "Insert",
    id: "AbSHysesea",
    description: "Button that lists what can be filled in for each email, such as the due date",
  },
  insertNamed: {
    defaultMessage: "Insert into {field}",
    id: "YFC/83NkLY",
    description: "Name of the Insert button for screen readers. field is Subject or Message",
  },
  insertEmpty: {
    defaultMessage: "Nothing with this name",
    id: "J8US37xXZI",
    description: "Shown when typing finds nothing to fill in",
  },
  insertGroup: {
    defaultMessage: "Filled in for each email",
    id: "shafJbgi2a",
    description: "Heading of the list of what can be filled in, such as the due date",
  },
  unknownChip: {
    defaultMessage: "{name} can't be filled in here",
    id: "4DUrCqbylT",
    description:
      "Explains a chip in the text of a notification email that this email cannot fill in",
  },
  tooLong: {
    defaultMessage: "Use {limit, plural, one {# character} other {# characters}} or fewer.",
    id: "VScTdQVr/U",
    description: "Error under a text of a notification email",
  },
  webAddress: {
    defaultMessage:
      "Take out “{found}”. The email comes from our address, so it can't have web addresses. Its button opens the work.",
    id: "hGdc5gdasj",
    description: "Error under a text of a notification email that has a web address in it",
  },
  unknownVariable: {
    defaultMessage: "This email can't fill in “{found}”. Take it out, or choose one from Insert.",
    id: "8SH2nKEs6C",
    description:
      "Error under a text of a notification email that has an unknown field in double braces",
  },
  previewTitle: {
    defaultMessage: "Preview",
    id: "Hin71EBinU",
    description: "Heading of the preview of a notification email",
  },
  previewAlone: {
    defaultMessage: "On its own",
    id: "UQt/3+JD5F",
    description: "Choice of the preview: an email about one update",
  },
  previewGrouped: {
    defaultMessage: "Grouped",
    id: "phlIfrc5mV",
    description: "Choice of the preview: an email with several updates",
  },
  previewLayout: {
    defaultMessage: "Email shown",
    id: "4+96gM2Rev",
    description: "Name of the choice between an email about one update and a grouped one",
  },
  groupedHelp: {
    defaultMessage:
      "Most people get their updates grouped. A grouped email has our subject, and your message above its update.",
    id: "fER0TaCMWs",
    description: "Under the preview of a grouped notification email",
  },
  previewFrame: {
    defaultMessage: "Preview of the email",
    id: "95hO+gp5Ep",
    description: "Name of the frame that shows a notification email, for screen readers",
  },
  previewLoading: {
    defaultMessage: "Loading the preview…",
    id: "j8PtaLOBtU",
    description: "Shown while the preview of a notification email loads for the first time",
  },
  previewFailed: {
    defaultMessage: "Couldn't load the preview",
    id: "gam0KZt93R",
    description: "Shown when the preview of a notification email could not be loaded",
  },
  sendTest: {
    defaultMessage: "Send me a test",
    id: "WWK9GF7feK",
    description: "Button that sends a notification email to the person who writes it",
  },
  testSent: {
    defaultMessage: "Sent",
    id: "v8fShUFYMw",
    description: "On the button Send me a test, once the email is on its way",
  },
  sendTestFailed: {
    defaultMessage: "Couldn't send the test",
    id: "6Bg4MDnLHP",
    description: "Shown when the test of a notification email could not be sent",
  },
  testHelp: {
    defaultMessage: "The test goes to {email} only.",
    id: "QC4XGMjtZc",
    description: "Beside the button Send me a test",
  },
  useOurWords: {
    defaultMessage: "Use our words",
    id: "Bep+tb/LWT",
    description:
      "Button that clears the subject and the message, so that the email is sent in our standard words",
  },
  save: {
    defaultMessage: "Save",
    id: "sqvMPqbCfh",
    description: "Button that saves a notification email",
  },
  close: {
    defaultMessage: "Close",
    id: "VElrke31Hi",
    description: "Button that closes a notification email",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the email",
    id: "+bk0wWP5bc",
    description: "Shown when a notification email could not be saved",
  },
  changedReason: {
    defaultMessage:
      "Someone else changed it after you opened it. Save again to replace their words.",
    id: "sjHPOsEkUh",
    description: "Why a notification email was not saved",
  },
  showTheirs: {
    defaultMessage: "Show their words",
    id: "LhPbCJ7SN+",
    description: "Button that replaces what people typed with what someone else saved",
  },
  discardTitle: {
    defaultMessage: "Discard your changes?",
    id: "uj2oB3Q29v",
    description: "Question when people leave a notification email without saving",
  },
  discardDescription: {
    defaultMessage: "What you wrote is not saved yet.",
    id: "vsawTZQjxm",
    description: "Under the question whether to discard changes to a notification email",
  },
  discard: {
    defaultMessage: "Discard changes",
    id: "hzeuBhuBAd",
    description: "Button that leaves a notification email without saving",
  },
  keepWriting: {
    defaultMessage: "Keep writing",
    id: "R0My3895dK",
    description: "Button that goes back to an unsaved notification email",
  },
});
