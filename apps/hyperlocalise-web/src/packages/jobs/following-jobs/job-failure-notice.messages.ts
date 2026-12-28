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

export const jobFailureNoticeMessages = defineMessages({
  failedTitle: {
    defaultMessage: "This job failed",
    id: "I6LgL+Y3rV",
    description: "Heading on the job detail failure notice",
  },
  partialTitle: {
    defaultMessage: "Some languages still need translation",
    id: "9V91zCSRBF",
    description: "Heading when a job finished some locales and left others for retry",
  },
  failedLocales: {
    defaultMessage: "Unfinished languages: {locales}",
    id: "+J2Mtr2eCz",
    description: "Lists locales that did not finish in a file translation job",
  },
  incompleteFile: {
    defaultMessage:
      "{language}: {failed, number} of {total, plural, one {# string} other {# strings}} not translated",
    id: "hDyQdcHuX8",
    description:
      "A language whose file can be downloaded although a few of its strings have no translation",
  },
  incompleteFilesHint: {
    defaultMessage:
      "These files have untranslated strings. You can download them, but they aren't sent to integrations.",
    id: "AhEc8MUIWT",
    description: "Above the files of languages where a few strings failed",
  },
  downloadIncomplete: {
    defaultMessage: "Download {name}",
    id: "qugdGpqFLy",
    description: "Label of the button that downloads the incomplete file of a language",
  },
  downloadIncompleteFailed: {
    defaultMessage: "Couldn't download {name}",
    id: "K+1lMxUSaU",
    description: "Shown when the incomplete file of a language could not be downloaded",
  },
  followUpLink: {
    defaultMessage: "Open retry job",
    id: "taC1Y4ZVNm",
    description: "Link to the automatic follow-up job for leftover locales",
  },
  technicalDetails: {
    defaultMessage: "Technical details",
    id: "Rjw14XFQ0k",
    description: "Disclosure on the job failure notice showing the recorded error text",
  },
});
