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

export const undoTranslationsMessages = defineMessages({
  title: {
    defaultMessage: "Undo this job's translations?",
    id: "xvT9/3zUK+",
    description: "Title of the dialog that asks before a job's translations are undone",
  },
  description: {
    defaultMessage:
      "Strings go back to what they were before the job. Those edited, approved or locked by someone since then stay as they are. Files, pull requests and releases that were already delivered don't change.",
    id: "SNRC67n9OE",
    description: "Body of the dialog that asks before a job's translations are undone",
  },
  language: {
    defaultMessage: "Languages",
    id: "VcjNy5iHkv",
    description: "Label of the choice of which language of the job to undo",
  },
  allLanguages: {
    defaultMessage: "All languages of the job",
    id: "wIXDs5eqpm",
    description: "First option of the choice of which language of the job to undo",
  },
  cancel: {
    defaultMessage: "Keep translations",
    id: "XS4JkpcuLp",
    description: "Button that closes the undo dialog without undoing anything",
  },
  confirm: {
    defaultMessage: "Undo translations",
    id: "L1iCNeyGxO",
    description: "Button that undoes the translations a job saved",
  },
  undoing: {
    defaultMessage: "Undoing translations",
    id: "4HM+wkpaxD",
    description: "Shown on the job's page while its translations are being undone",
  },
  undoingSlow: {
    defaultMessage: "You can leave this page. The undo goes on without it.",
    id: "Nsy6GxnjPe",
    description: "Second line shown after ten seconds, while a job's translations are being undone",
  },
  undone: {
    defaultMessage: "{count, plural, one {# translation undone} other {# translations undone}}",
    id: "YdeTuNu8JX",
    description: "Result of undoing a job's translations",
  },
  noneUndone: {
    defaultMessage: "No translations were undone",
    id: "VoR90aL8ph",
    description: "Result of undoing a job's translations when all of them were left as they are",
  },
  keptChanged: {
    defaultMessage:
      "{count, plural, one {# translation changed since then and stays.} other {# translations changed since then and stay.}}",
    id: "hyPc32S9Ty",
    description: "Reason why an undo of a job left translations as they are: edited or approved",
  },
  keptLocked: {
    defaultMessage:
      "{count, plural, one {# translation is locked and stays.} other {# translations are locked and stay.}}",
    id: "bUFjNxvhMw",
    description: "Reason why an undo of a job left translations as they are: locked by a person",
  },
  keptSourceReview: {
    defaultMessage:
      "{count, plural, one {# translation stays because its source text waits for review.} other {# translations stay because their source text waits for review.}}",
    id: "+d4ITFWDOF",
    description: "Reason why an undo of a job left translations as they are: source review",
  },
  failed: {
    defaultMessage: "Couldn't undo all translations",
    id: "HYimHWu9sJ",
    description: "Title when undoing a job's translations failed",
  },
  failedPartly: {
    defaultMessage: "Some may already be back. Undo again to finish the rest.",
    id: "KtawX6Ixwo",
    description: "Reason under the title when undoing a job's translations stopped part way",
  },
  statusUnknown: {
    defaultMessage:
      "The connection was lost. The undo may still finish, so check the strings before you undo again.",
    id: "nhyYE1SZ0o",
    description: "Reason when the page could not follow an undo to its end",
  },
  jobActive: {
    defaultMessage: "The job is still at work. Undo its translations when it has finished.",
    id: "SlKdb1x40n",
    description:
      "Reason when an undo is refused because the job was retried or still saves translations",
  },
  nothingToUndo: {
    defaultMessage: "The job saved no translations.",
    id: "SPQ1o9IJ9W",
    description: "Reason when an undo is refused because the job saved nothing",
  },
  protectedBranch: {
    defaultMessage: "The job's branch is protected.",
    id: "XNnjmxTvB2",
    description: "Reason when an undo is refused because the version branch is protected",
  },
});
