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
"use client";

import { defineMessages } from "react-intl";

export const projectTemplateDialogMessages = defineMessages({
  createTitle: {
    defaultMessage: "New project template",
    id: "m43BivQAe+",
    description: "Title of the dialog that creates a project template",
  },
  editTitle: {
    defaultMessage: "Edit project template",
    id: "LWMVGuquEM",
    description: "Title of the dialog that edits a project template",
  },
  dialogDescription: {
    defaultMessage: "New projects made from it start with these settings.",
    id: "L74z64RTDL",
    description: "Description of the project template dialog",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "8GW5T/vK58",
    description: "Label for the project template name field",
  },
  namePlaceholder: {
    defaultMessage: "Template name",
    id: "NoEg5lUy4w",
    description: "Placeholder for the project template name field",
  },
  descriptionLabel: {
    defaultMessage: "What it's for",
    id: "3x1nleFyLO",
    description: "Label for the project template description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "Say what it's for…",
    id: "Ei3WoxRFjz",
    description: "Placeholder for the project template description field",
  },
  teamLabel: {
    defaultMessage: "Team",
    id: "fI6dtloNQI",
    description: "Label for the team new projects from a template belong to",
  },
  creatorTeam: {
    defaultMessage: "Creator's team",
    id: "PZgNN5/qld",
    description: "Team option that puts each new project in the creator's team",
  },
  memoriesLabel: {
    defaultMessage: "Translation memories",
    id: "eE0tsyfxal",
    description: "Label for the translation memories a project template attaches",
  },
  memoriesHint: {
    defaultMessage: "With none, each project gets its own TM.",
    id: "3EK5DYTGBr",
    description: "Under the translation memories of a project template, while there are none",
  },
  usedInOrder: {
    defaultMessage: "The top one is used first.",
    id: "AHcC3qLPIv",
    description: "Under the memories or glossaries of a project template, when there are several",
  },
  glossariesLabel: {
    defaultMessage: "Glossaries",
    id: "EN6yp4irjQ",
    description: "Label for the glossaries a project template attaches",
  },
  glossariesHint: {
    defaultMessage: "Only glossaries in {locale} are listed.",
    id: "YuSLQdmIrp",
    description: "Hint for choosing glossaries in a project template. locale is a code like en-US",
  },
  projectDescriptionLabel: {
    defaultMessage: "Project description",
    id: "PAcb3WMFyK",
    description: "Label for the description copied to each new project",
  },
  translationContextLabel: {
    defaultMessage: "Translation context",
    id: "5/JlWQIS80",
    description: "Label for the translation context copied to each new project",
  },
  translationContextPlaceholder: {
    defaultMessage: "Audience, tone, product terms, and anything else translators should know",
    id: "avLrxSZyM6",
    description: "Placeholder for the project template translation context field",
  },
  sourceReviewRequiredLabel: {
    defaultMessage: "Source review",
    id: "YFkXmbjkOU",
    description: "Label for the project template setting that makes source text wait for approval",
  },
  sourceReviewRequiredHint: {
    defaultMessage: "New and changed source text is approved before anyone translates it",
    id: "wMqHK72gAB",
    description: "Hint for the source text review setting in a project template",
  },
  sourceTextEditableLabel: {
    defaultMessage: "Edit source text",
    id: "jO/O5HS/8M",
    description: "Label for the setting that lets source text be edited in the platform",
  },
  sourceTextEditableHint: {
    defaultMessage: "People can edit it here, and an import keeps their edits",
    id: "Vebqi1TLd8",
    description: "Hint for the source text editing setting in a project template",
  },
  groupingLabel: {
    defaultMessage: "Identical strings",
    id: "R08d/p047B",
    description: "Label for the setting that groups identical strings in the editor",
  },
  groupingHint: {
    defaultMessage: "Translate repeated text once in the editor",
    id: "3kavg8vnck",
    description: "Hint for the identical string grouping setting in a project template",
  },
  sourceChangeLabel: {
    defaultMessage: "Source changes",
    id: "l3bzqxtmao",
    description: "Label for what happens to approved translations when the source changes",
  },
  sourceChangeStayApproved: {
    defaultMessage: "Keep translations approved",
    id: "dsGyHtKeqK",
    description: "Option that keeps approved translations approved when the source changes",
  },
  sourceChangeNeedsReview: {
    defaultMessage: "Send translations back to review",
    id: "GR5L0fi6FA",
    description: "Option that sends approved translations back to review when the source changes",
  },
  deliveryLabel: {
    defaultMessage: "Deliver",
    id: "E7XpJMkaSf",
    description: "Label for what a translation needs before new projects deliver it",
  },
  deliveryHint: {
    defaultMessage: "For downloads, syncs, integrations and releases.",
    id: "dLW8Y3rVzZ",
    description: "Help for what a translation needs before new projects deliver it",
  },
  deliveryAny: {
    defaultMessage: "Any time",
    id: "R/mbwL9S8T",
    description: "Option: the project does not hold translations back from delivery",
  },
  deliveryApproved: {
    defaultMessage: "Once approved",
    id: "pmQ+aBCLGJ",
    description: "Option: only approved translations are delivered",
  },
  deliveryOneReview: {
    defaultMessage: "After one review",
    id: "m2PHfzudl9",
    description: "Option: a translation is delivered once approved and one review task is finished",
  },
  deliveryTwoReviews: {
    defaultMessage: "After two reviews",
    id: "u41qJ7IYKk",
    description:
      "Option: a translation is delivered once approved and two people have each finished a review task",
  },
  save: {
    defaultMessage: "Save template",
    id: "yFzAaaVXTO",
    description: "Button that saves a project template",
  },
  qualityLegend: {
    defaultMessage: "Quality checks",
    id: "QVLGZL6g3n",
    description: "Heading of the QA settings section in the project template editor",
  },
  qaPolicyLabel: {
    defaultMessage: "QA checks",
    id: "tWWlbD+vpJ",
    description: "Label of the QA checks and scoring status in the project template editor",
  },
  qaPolicyUseDefaults: {
    defaultMessage: "Use default QA checks",
    id: "WTN841AE3/",
    description: "Button that clears a project template's custom QA checks and scoring",
  },
  placeholderPatternsLabel: {
    defaultMessage: "Placeholders",
    id: "XBnrO6Ixr3",
    description: "Label of the placeholder patterns field in the project template editor",
  },
  placeholderPatternsHint: {
    defaultMessage:
      "One regular expression per line. Translations must keep the text that matches.",
    id: "1YykJRS+eD",
    description: "Help text under the placeholder patterns field in the project template editor",
  },
  editNote: {
    defaultMessage: "Projects already made from it stay as they are.",
    id: "iNqfsNWH/a",
    description: "In the footer of the dialog that edits a project template",
  },
  checkFields: {
    defaultMessage: "Check {fields}.",
    id: "/C9FpO0FVi",
    description:
      "Above the buttons when a project template can't be saved yet. fields is a list of field names, such as Target locales and Placeholders",
  },
  startWith: {
    defaultMessage: "New projects start with",
    id: "83kPBmfKLI",
    description: "Heading over the locales, team, memories and glossaries of a project template",
  },
  forTranslators: {
    defaultMessage: "For translators and AI",
    id: "9jOrGQQVnR",
    description: "Heading over the project description and translation context of a template",
  },
  inTheEditor: {
    defaultMessage: "Strings",
    id: "Sx3LKIyMLX",
    description: "Heading over what new projects do with source text and approved translations",
  },
  pretranslation: {
    defaultMessage: "Before people translate",
    id: "hEcjaBkaHq",
    description: "Heading over how new projects fill strings from memory and with AI",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "+6zxEiva5A",
    description: "Label of the source locale of a project template",
  },
  targetLocalesLabel: {
    defaultMessage: "Target languages",
    id: "gheyYIgBxw",
    description: "Label of the target locales of a project template",
  },
  targetLocalesPlaceholder: {
    defaultMessage: "Add target languages",
    id: "pIt1ICzpEZ",
    description: "In place of the target locales of a project template, while there are none",
  },
  teamSearch: {
    defaultMessage: "Search teams",
    id: "BcJPn0AgHw",
    description: "Search field above the teams that new projects can belong to",
  },
  jobTemplateLabel: {
    defaultMessage: "Job template",
    id: "OFTLT8472b",
    description: "Label of the job template that new projects pick first for a new job",
  },
  jobTemplateSearch: {
    defaultMessage: "Search job templates",
    id: "oTnl0e62fB",
    description: "Search field above the job templates a project template can have",
  },
  addMemory: {
    defaultMessage: "Add translation memory",
    id: "1kdfqdNDoK",
    description: "Button that opens the list of translation memories to add to a project template",
  },
  memoriesSearch: {
    defaultMessage: "Search translation memories",
    id: "g0+1s+1dzn",
    description: "Search field above the translation memories to add to a project template",
  },
  memoriesNone: {
    defaultMessage: "No translation memories in this workspace yet",
    id: "jaWKEpcRty",
    description: "In the list of translation memories to add to a project template, when empty",
  },
  memoryMissing: {
    defaultMessage: "A TM that isn't in the list",
    id: "VQ9y6mb9ll",
    description: "In place of a name: a translation memory of a template that can't be found",
  },
  addGlossary: {
    defaultMessage: "Add glossary",
    id: "sjfmTu7VNi",
    description: "Button that opens the list of glossaries to add to a project template",
  },
  glossariesSearch: {
    defaultMessage: "Search glossaries",
    id: "srXZ9tdXey",
    description: "Search field above the glossaries to add to a project template",
  },
  glossariesNone: {
    defaultMessage: "No glossaries in {locale} yet",
    id: "p1y6WvfvZg",
    description:
      "In the list of glossaries to add to a project template, when none has the source locale",
  },
  glossaryMissing: {
    defaultMessage: "A glossary that isn't in the list",
    id: "33dRp5vM/V",
    description: "In place of a name: a glossary of a template that can't be found",
  },
  removeResource: {
    defaultMessage: "Remove {name}",
    id: "YiKOKDR6w2",
    description: "Accessible label of the button that takes a memory or glossary off a template",
  },
  projectDescriptionPlaceholder: {
    defaultMessage: "What the project is",
    id: "fvfW5+oRcM",
    description: "Placeholder of the description that new projects copy from a template",
  },
  qaDefault: {
    defaultMessage: "Default checks",
    id: "moWZl4g92u",
    description: "Value of QA checks: new projects start with the default QA checks",
  },
  qaDefaultHelp: {
    defaultMessage: "To use a project's checks, save that project as a template.",
    id: "0slQRo9bz5",
    description: "Under Default checks: how a project template gets other QA checks",
  },
  qaCustomChecks: {
    defaultMessage: "{checks, plural, one {# check on} other {# checks on}}",
    id: "NOtQuNwZAx",
    description: "Value of QA checks: the template has its own checks, and so many are turned on",
  },
  qaCustomScoring: {
    defaultMessage: "Own quality scoring",
    id: "HW2gBNiOm/",
    description: "Value of QA checks: the template has its own quality scoring settings",
  },
});
