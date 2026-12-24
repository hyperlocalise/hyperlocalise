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

export const projectContentEditorBehaviorMessages = defineMessages({
  title: {
    defaultMessage: "Translation & Content Editor behavior",
    id: "/nKOFEgkYN",
    description: "Content Editor settings section title",
  },
  description: {
    defaultMessage: "How strings are grouped, updated and delivered.",
    id: "NFQV8kSZyf",
    description: "Content Editor settings section description",
  },
  settingLabel: {
    defaultMessage: "Automatically merge identical strings",
    id: "OSxEF0/gz3",
    description: "Identical string merging setting label",
  },
  settingDescription: {
    defaultMessage:
      "Merge exact source-text duplicates into one string when the Content Editor refreshes. Translate it once to update every copy.",
    id: "mRVnNMtRYk",
    description: "Identical string merging setting description",
  },
  sourceChangeLabel: {
    defaultMessage: "When source text changes",
    id: "VsdA5eGvzy",
    description:
      "Label of the setting for approved translations when a string's source text changes",
  },
  sourceChangeDescription: {
    defaultMessage: "What happens to approved translations when a string's source text changes.",
    id: "26D7HBTpAx",
    description: "Description of the setting for approved translations when source text changes",
  },
  sourceChangeStayApproved: {
    defaultMessage: "Stays approved",
    id: "Rozd9vYg28",
    description: "Option: approved translations stay approved when source text changes",
  },
  sourceChangeNeedsReview: {
    defaultMessage: "Needs review",
    id: "Rss3gdu7jV",
    description: "Option: approved translations go back to review when source text changes",
  },
  deliveryLabel: {
    defaultMessage: "Deliver translations",
    id: "/b5ELHnn+A",
    description: "Label of the setting for what a translation needs before it leaves the project",
  },
  deliveryDescription: {
    defaultMessage:
      "What a translation needs before downloads, syncs and releases send it. Each reviewer finishes a Proofread task on it.",
    id: "l9IOleif50",
    description: "Description of the setting for what a translation needs before it is delivered",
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
  managerOnly: {
    defaultMessage: "Only admins and localization managers can change these settings.",
    id: "uv1LlzZgUw",
    description: "CAT setting permission help",
  },
  enableTitle: {
    defaultMessage: "Merge identical strings?",
    id: "dbIHLj/rDN",
    description: "Enable merging confirmation title",
  },
  enableDescription: {
    defaultMessage:
      "This will merge an estimated {occurrences, plural, one {# occurrence} other {# occurrences}} into {groups, number} strings. Existing translations will not be changed.",
    id: "x3dYkhFiKt",
    description: "Enable merging confirmation description",
  },
  disableTitle: {
    defaultMessage: "Stop merging identical strings?",
    id: "pTIEJcqBFe",
    description: "Disable merging confirmation title",
  },
  disableDescription: {
    defaultMessage:
      "Merged strings will split back out after Content Editor drafts are saved or discarded. Translations, approvals, comments, and saved separation exceptions will stay unchanged.",
    id: "6uHZwOPqkd",
    description: "Disable merging confirmation description",
  },
  cancel: { defaultMessage: "Cancel", id: "E/lJPiTTAo", description: "Cancel CAT behavior change" },
  confirmEnable: {
    defaultMessage: "Enable merging",
    id: "CPgNVBCSrU",
    description: "Confirm enabling identical string merging",
  },
  confirmDisable: {
    defaultMessage: "Disable merging",
    id: "HtM5Jg2cRQ",
    description: "Confirm disabling identical string merging",
  },
  saved: {
    defaultMessage: "Content Editor behavior updated",
    id: "jX3Wpfqfza",
    description: "Content Editor behavior save success",
  },
  loadError: {
    defaultMessage: "Couldn't load the Content Editor behavior",
    id: "oEAkPAoRan",
    description: "Content Editor behavior load failure",
  },
  updateError: {
    defaultMessage: "Couldn't update the Content Editor behavior",
    id: "rL/jfdS4Yp",
    description: "Content Editor behavior update failure",
  },
  sourceReviewRequiredLabel: {
    defaultMessage: "Review source text before translation",
    id: "rVQ3OWHfe7",
    description:
      "Label for the setting that makes source text wait for approval before translation",
  },
  sourceReviewRequiredDescription: {
    defaultMessage:
      "New and changed source text waits for an admin, localization manager or developer to approve it. AI, automations and translators can't translate it until then.",
    id: "+pHHdcaRsj",
    description: "Description of the setting that makes source text wait for approval",
  },
  sourceTextEditableLabel: {
    defaultMessage: "Allow source text editing",
    id: "0f1vRHyb/+",
    description: "Source text editing setting label",
  },
  sourceTextEditableDescription: {
    defaultMessage:
      "Works for JSON, JSONC and ARB files. Uploads and syncs keep edits made in Hyperlocalise, and GitLab syncs send them back.",
    id: "IpqFY41m31",
    description: "Source text editing setting description",
  },
  sourceTextEditableDisableTitle: {
    defaultMessage: "Stop editing source text here?",
    id: "LHGEza5UBX",
    description: "Disable source text editing confirmation title",
  },
  sourceTextEditableDisableDescription: {
    defaultMessage:
      "Edits not yet in the file will be replaced by the file's text on its next import or sync.",
    id: "Cz/PpwoKv+",
    description: "Disable source text editing confirmation description",
  },
  confirmDisableSourceTextEditing: {
    defaultMessage: "Stop editing here",
    id: "8hvKYJwbIf",
    description: "Confirm disabling source text editing",
  },
});
