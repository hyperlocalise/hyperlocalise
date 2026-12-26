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

export const workspaceSetupMessages = defineMessages({
  genericError: {
    defaultMessage: "Something went wrong. Try again.",
    id: "+eKcGmk3zW",
    description: "Fallback error on the workspace setup screens",
  },
  createProjectFailed: {
    defaultMessage: "We couldn't create the project. Try again.",
    id: "RWQo6YVyUF",
    description: "Error when creating the first project during workspace setup fails",
  },
  glossaryImportFailed: {
    defaultMessage: "We couldn't import this glossary. Check the file and try again.",
    id: "sS4BY2Ed4d",
    description: "Error when importing a glossary file during workspace setup fails",
  },
  memoryImportFailed: {
    defaultMessage: "We couldn't import this translation memory. Check the file and try again.",
    id: "uY4V9GuvLP",
    description: "Error when importing a translation memory file during workspace setup fails",
  },
  memoryFileUnsupported: {
    defaultMessage: "Use a TMX, XLIFF, XLSX, or CSV file.",
    id: "/BM2cJprBw",
    description: "Error when the translation memory file is not a supported format",
  },
  glossaryFileUnsupported: {
    defaultMessage: "Use a CSV, TBX or XLSX file.",
    id: "D1pOzPafnx",
    description: "Error when the glossary file is not CSV, TBX or XLSX",
  },
  fileTooLarge: {
    defaultMessage: "Files can be up to 100 MB.",
    id: "9OUQfTCcFh",
    description: "Error when a glossary or translation memory file is too large",
  },
  inviteFailed: {
    defaultMessage: "We couldn't send this invite.",
    id: "iviIqyHRgB",
    description: "Error when sending one invite during workspace setup fails",
  },
  projectTitle: {
    defaultMessage: "Create your first project.",
    id: "4/oEisRTf/",
    description: "Headline of the create project step",
  },
  projectDetail: {
    defaultMessage: "Name it and pick its languages.",
    id: "PQo7Zus640",
    description: "Muted second line of the create project step headline",
  },
  projectNameLabel: {
    defaultMessage: "Project name",
    id: "ie67/WzgVn",
    description: "Label for the project name field",
  },
  projectNamePlaceholder: {
    defaultMessage: "Web app",
    id: "iRzOOnVVt+",
    description: "Placeholder for the project name field",
  },
  projectNameRequired: {
    defaultMessage: "Give the project a name.",
    id: "7UJ+72Ife6",
    description: "Error when the project name is empty",
  },
  targetLocalesRequired: {
    defaultMessage: "Pick at least one language to translate into.",
    id: "8F18ywW5tc",
    description: "Error when no target language is picked",
  },
  sourceLanguageLabel: {
    defaultMessage: "Source language",
    id: "qSuDyzkA4/",
    description: "Label for the language the project's content is written in",
  },
  sourceLanguageSearch: {
    defaultMessage: "Search languages",
    id: "ojYyr67PJe",
    description: "Placeholder of the search field for the source language",
  },
  targetLanguagesLabel: {
    defaultMessage: "Translate into",
    id: "7JoY+ZkUPH",
    description: "Label for the languages the project is translated into",
  },
  targetLanguagesSearch: {
    defaultMessage: "Search or type a language code",
    id: "fN/xjg++kP",
    description: "Placeholder of the search field for target languages",
  },
  noMatchingLanguages: {
    defaultMessage: "No matching languages",
    id: "yqO8hUtgqI",
    description: "Shown when a language search finds nothing",
  },
  removeLanguage: {
    defaultMessage: "Remove {language}",
    id: "7Cd61hC9Fi",
    description: "Accessible label of the button that removes a target language",
  },
  addLocaleCode: {
    defaultMessage: "Add {code}",
    id: "QrFs9dZK25",
    description: "Option that adds a typed locale code that is not in the list",
  },
  popularNext: {
    defaultMessage: "Popular next",
    id: "9rRUobWDkA",
    description: "Heading above suggested target languages",
  },
  addLocale: {
    defaultMessage: "Add {language}",
    id: "F8gs4QhLEk",
    description: "Accessible label for a button that adds a suggested target language",
  },
  createProject: {
    defaultMessage: "Create project",
    id: "HfBAY5dIPM",
    description: "Button that creates the first project",
  },
  creatingProject: {
    defaultMessage: "Creating project…",
    id: "H9VBJEeMpZ",
    description: "Button text while the first project is being created",
  },
  contentTitle: {
    defaultMessage: "Add content to {project}.",
    id: "FiFYOgm+lS",
    description: "Headline of the setup step that adds source content to the new project",
  },
  contentDetail: {
    defaultMessage: "Upload your source files, or sync them from where they live.",
    id: "fGFUjGMfDi",
    description: "Muted second line of the add content step headline",
  },
  uploadTitle: {
    defaultMessage: "Upload source files",
    id: "dbgYxxoYAT",
    description: "Title of the area to drop or choose source files in during setup",
  },
  uploadHint: {
    defaultMessage: "JSON, XLIFF, PO, CSV and more. Up to 10 files.",
    id: "NuWw/YM4Dw",
    description: "Hint under the title of the area to drop source files in during setup",
  },
  uploadFailed: {
    defaultMessage: "We couldn't upload this file. Try again.",
    id: "aW3Q3OkK50",
    description: "Error under a source file whose upload failed during setup",
  },
  uploading: {
    defaultMessage: "Uploading…",
    id: "ciGhVXtgfL",
    description: "Shown beside a source file and on the button while files upload during setup",
  },
  uploaded: {
    defaultMessage: "Uploaded",
    id: "IBtoE7y+LH",
    description: "Shown beside a source file that is in the project",
  },
  checkingFile: {
    defaultMessage: "Reading…",
    id: "DKekVPjkeJ",
    description: "Shown beside a source file while its language is read, before the upload",
  },
  fileHasTranslations: {
    defaultMessage:
      "Setup uploads the source text only. Import the translations in it from the Files page.",
    id: "Nlm2YjAH2I",
    description: "Shown under a source file that also carries translations",
  },
  fileWrongLanguage: {
    defaultMessage:
      "This file is in {fileLanguage}, but the project's source language is {projectLanguage}. Remove it to go on.",
    id: "6wpE0tcpWh",
    description:
      "Error under a file whose language is not the source language of the project. Both values are language names with a flag",
  },
  syncHeading: {
    defaultMessage: "Or keep it in sync",
    id: "NSR7F9fnhw",
    description: "Heading of the list of services that a project can sync its content with",
  },
  syncHint: {
    defaultMessage:
      "Connecting a service opens Integrations in a new tab. Come back here when you're done.",
    id: "bR/w2Mn4Nl",
    description: "Explains under the heading what the Connect buttons in the list of services do",
  },
  githubHint: {
    defaultMessage: "Source files in a repository",
    id: "a3rid8Cjuw",
    description: "Describes what a GitHub sync brings in",
  },
  gitlabHint: {
    defaultMessage: "GitLab.com or your own server",
    id: "9hY+B8GJIG",
    description: "Describes which GitLab servers a sync works with",
  },
  bitbucketHint: {
    defaultMessage: "Source files in a Bitbucket Cloud repository",
    id: "HdpunnCMie",
    description: "Describes what a Bitbucket sync brings in",
  },
  otherServices: {
    defaultMessage: "Another service",
    id: "q2yDym/dSJ",
    description: "Name of the row for all services that are not code repositories",
  },
  otherServicesHint: {
    defaultMessage: "Contentful, Notion, Google Drive, Mailchimp and more",
    id: "JK1NOxVtWq",
    description: "Examples of the services in the row Another service",
  },
  connect: {
    defaultMessage: "Connect",
    id: "I+ABJJlDEA",
    description: "Button that opens Integrations in a new tab to connect a service",
  },
  connectService: {
    defaultMessage: "Connect {service} in a new tab",
    id: "gzOD0VHVFw",
    description: "Accessible name of the Connect button of one service",
  },
  setUpSync: {
    defaultMessage: "Set up sync",
    id: "MbLltzJ+19",
    description: "Button that opens the form of a new sync with a connected service",
  },
  setUpSyncOf: {
    defaultMessage: "Set up sync: {service}",
    id: "5eKn6Wu2jg",
    description: "Accessible name of the Set up sync button of one service",
  },
  syncFiles: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "HxQ60tz+3Q",
    description: "How many files a sync has brought into the project",
  },
  connectionsFailed: {
    defaultMessage: "Couldn't check which services are connected.",
    id: "L02paigUcW",
    description: "Error above the list of services when their connections did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "f9UpOx++3T",
    description:
      "Button beside an error of the add content step, which loads the services or starts a sync again",
  },
  uploadAndContinue: {
    defaultMessage: "Upload and continue",
    id: "jtJSdKz6lA",
    description: "Button that uploads the picked source files and goes to the next setup step",
  },
  knowledgeTitle: {
    defaultMessage: "Bring your terminology.",
    id: "QF++ucWAJQ",
    description: "Headline of the glossary and translation memory step",
  },
  knowledgeDetail: {
    defaultMessage: "Import a glossary and translation memory so {project} starts consistent.",
    id: "avT/a6v49p",
    description: "Muted second line of the glossary and translation memory step headline",
  },
  glossaryLabel: {
    defaultMessage: "Glossary",
    id: "EX3wwAELtM",
    description: "Label for the glossary file picker",
  },
  glossaryHint: {
    defaultMessage: "CSV, TBX or XLSX",
    id: "dTRJXcK7ii",
    description: "File types accepted for a glossary",
  },
  memoryLabel: {
    defaultMessage: "Translation memory",
    id: "cO4FCyaSTf",
    description: "Label for the translation memory file picker",
  },
  memoryHint: {
    defaultMessage: "TMX, XLIFF, XLSX, or CSV",
    id: "FwGyJ7zVcl",
    description: "File types accepted for a translation memory",
  },
  chooseFile: {
    defaultMessage: "Choose file",
    id: "2uNfXrwCuA",
    description: "Button that opens a file picker",
  },
  removeFile: {
    defaultMessage: "Remove {name}",
    id: "pY6k7w6H0Q",
    description: "Accessible label for removing a picked file",
  },
  importing: {
    defaultMessage: "Importing…",
    id: "AJ2daudYz8",
    description: "Status of a file being imported",
  },
  imported: {
    defaultMessage: "Import started",
    id: "y+4xt2gn4v",
    description:
      "Status of a file whose import was handed to the background import, which finishes later",
  },
  importAndContinue: {
    defaultMessage: "Import and continue",
    id: "iGdFWzgukQ",
    description: "Button that imports the picked files and goes to the next step",
  },
  continue: {
    defaultMessage: "Continue",
    id: "fYI0L2NeW7",
    description: "Button that goes to the next step",
  },
  skipForNow: {
    defaultMessage: "Skip for now",
    id: "j3ea9ELSzg",
    description: "Button that skips an optional setup step",
  },
  back: {
    defaultMessage: "Back",
    id: "u0HSWl0qNf",
    description: "Button that goes to the previous setup step",
  },
  teamTitle: {
    defaultMessage: "Bring your team.",
    id: "0kW8C9VpKz",
    description: "Headline of the invite step",
  },
  teamDetail: {
    defaultMessage: "Translators, reviewers and developers, in one place.",
    id: "CI9pRqh5iy",
    description: "Muted second line of the invite step headline",
  },
  inviteEmailLabel: {
    defaultMessage: "Invite by email",
    id: "HxRXJT+OBb",
    description: "Label for the email field on the invite step",
  },
  inviteEmailPlaceholder: {
    defaultMessage: "name@company.com",
    id: "gyW65VHbLP",
    description: "Placeholder for the email field on the invite step",
  },
  inviteRoleLabel: {
    defaultMessage: "Role",
    id: "yQMJMWga5T",
    description: "Accessible label for the role picker on the invite step",
  },
  addInvite: {
    defaultMessage: "Add",
    id: "wcbeQ6Ps3U",
    description: "Button that adds an email to the invite list",
  },
  inviteEmailInvalid: {
    defaultMessage: "Enter an email address.",
    id: "ODm7kKATEV",
    description: "Error when the invite email is not valid",
  },
  inviteEmailDuplicate: {
    defaultMessage: "That email is already on the list.",
    id: "ggtXcyvsZx",
    description: "Error when the invite email was already added",
  },
  languagesHint: {
    defaultMessage:
      "To limit someone to certain languages, share a project with them and pick their languages there.",
    id: "rnFbFJyZso",
    description: "Hint on the invite step about limiting people to certain languages",
  },
  inviteSending: {
    defaultMessage: "Sending…",
    id: "vHvT00sXqD",
    description: "Status of an invite being sent",
  },
  inviteSent: {
    defaultMessage: "Invited",
    id: "hBkRoIilb7",
    description: "Status of an invite that was sent",
  },
  removeInvite: {
    defaultMessage: "Remove {email}",
    id: "DnAO5sR/DF",
    description: "Accessible label for removing an email from the invite list",
  },
  sendInvites: {
    defaultMessage: "{count, plural, one {Send # invite} other {Send # invites}}",
    id: "69g9AGw3jf",
    description: "Button that sends the invites on the list",
  },
  sendingInvites: {
    defaultMessage: "Sending…",
    id: "BU4bPr4wGQ",
    description: "Button text while invites are being sent",
  },
  doneTitle: {
    defaultMessage: "You're all set.",
    id: "3f7z9dAez7",
    description: "Headline of the last setup screen",
  },
  doneDetail: {
    defaultMessage: "{workspace} is ready for its first strings.",
    id: "/L3JiZP0Fw",
    description: "Muted second line of the last setup screen headline",
  },
  activityHeading: {
    defaultMessage: "What you set up",
    id: "1M4IbzEgVA",
    description: "Heading above the list of what was set up",
  },
  activityProject: {
    defaultMessage: "Created {project} · {count, plural, one {# language} other {# languages}}",
    id: "ZjfOiAZKge",
    description: "Setup summary line for the created project",
  },
  activityFiles: {
    defaultMessage: "{count, plural, one {Uploaded # file} other {Uploaded # files}}",
    id: "90zYgSmbCy",
    description: "Line in the setup summary for the source files uploaded",
  },
  activitySync: {
    defaultMessage: "Started syncing {name}",
    id: "LsdnyxFmsv",
    description:
      "Line in the setup summary for a sync that was added. The name is a repository or a connected service",
  },
  activityGlossary: {
    defaultMessage: "Started importing a glossary",
    id: "evCdCyNRzo",
    description:
      "Setup summary line when a glossary import was started; it finishes in the background",
  },
  activityMemory: {
    defaultMessage: "Started importing a translation memory",
    id: "a2GIb4gUiZ",
    description:
      "Setup summary line when a translation memory import was started; it finishes in the background",
  },
  activityInvites: {
    defaultMessage: "{count, plural, one {Invited # person} other {Invited # people}}",
    id: "nvalCtntdG",
    description: "Setup summary line for invites sent",
  },
  nextHeading: {
    defaultMessage: "Next up",
    id: "5GPyfLBHL6",
    description: "Heading above suggested next steps",
  },
  nextJobTitle: {
    defaultMessage: "Start your first job",
    id: "naWsq6Jmm1",
    description: "Next step in the setup summary once the project has content",
  },
  nextJobDescription: {
    defaultMessage: "Pick the files and languages, and who translates them.",
    id: "uSe9C1WTL3",
    description: "Describes the next step Start your first job",
  },
  previewFilesSection: {
    defaultMessage: "Files",
    id: "7XSV0/88On",
    description: "Title of the project files in the setup preview",
  },
  previewFilesEmpty: {
    defaultMessage: "No files yet",
    id: "4psfnV0U+r",
    description: "Shown in the setup preview before any content is added",
  },
  nextContentTitle: {
    defaultMessage: "Add content to {project}",
    id: "nu7dz9Nk47",
    description: "Suggested next step: add content to the project",
  },
  nextContentDescription: {
    defaultMessage: "Connect a repository or upload files so there are strings to translate.",
    id: "7gQMkVTfpK",
    description: "Description of the add content next step",
  },
  nextGuidelinesTitle: {
    defaultMessage: "Add guidelines",
    id: "e5RVXqTIsz",
    description: "Suggested next step: add style guidelines",
  },
  nextGuidelinesDescription: {
    defaultMessage: "Upload your style guide so translations match your voice.",
    id: "dTOC12nUSb",
    description: "Description of the add guidelines next step",
  },
  nextProviderTitle: {
    defaultMessage: "Use your own AI provider",
    id: "uSB+K2IWlW",
    description: "Suggested next step: connect an AI provider",
  },
  nextProviderDescription: {
    defaultMessage: "Translations use your AI credit until you do.",
    id: "xvR+k/P9b9",
    description: "Description of the AI provider next step",
  },
  openProject: {
    defaultMessage: "Open {project}",
    id: "nLFbg3R6zK",
    description: "Button that opens the created project",
  },
  goToDashboard: {
    defaultMessage: "Go to dashboard",
    id: "IP7Hts3IvR",
    description: "Button that leaves setup for the dashboard",
  },
  previewProjectSection: {
    defaultMessage: "Project",
    id: "eoj4ecW1+k",
    description: "Breadcrumb in the workspace preview on the project step",
  },
  previewUntitledProject: {
    defaultMessage: "Untitled project",
    id: "bWrZJKc7Gu",
    description: "Project name shown in the workspace preview before one is typed",
  },
  previewSourceLocale: {
    defaultMessage: "Source language",
    id: "/PPnBNyl0+",
    description: "Label in the workspace preview",
  },
  previewTargetLocales: {
    defaultMessage: "Target languages",
    id: "pguEn+1E7C",
    description: "Label in the workspace preview",
  },
  previewNone: {
    defaultMessage: "None yet",
    id: "arBn92z5PD",
    description: "Shown in the workspace preview when nothing is picked",
  },
  previewKnowledgeSection: {
    defaultMessage: "Glossaries & memories",
    id: "Tn9Flp7WaQ",
    description: "Breadcrumb and heading in the workspace preview on the glossary step",
  },
  previewKnowledgeEmpty: {
    defaultMessage: "Nothing imported yet",
    id: "36eSh0C+6N",
    description: "Shown in the workspace preview when no file is picked",
  },
  previewMembersSection: {
    defaultMessage: "Members",
    id: "wfJWw4Mgxy",
    description: "Breadcrumb and heading in the workspace preview on the invite step",
  },
  previewYou: {
    defaultMessage: "You",
    id: "siO4UdWa1a",
    description: "Marks the signed-in person in the workspace preview member list",
  },
  previewPending: {
    defaultMessage: "Pending",
    id: "l/uW/3EGTg",
    description: "Status of an invited member in the workspace preview",
  },
});
