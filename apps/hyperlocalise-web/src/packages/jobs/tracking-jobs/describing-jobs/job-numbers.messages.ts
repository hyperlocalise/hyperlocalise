"use client";

import { defineMessages } from "react-intl";

export const jobNumbersMessages = defineMessages({
  progress: {
    defaultMessage: "{translated}% translated, {approved}% approved",
    id: "R+bkpV4onb",
    description: "Read by screen readers for the progress bar of a job in the jobs list",
  },
  translated: {
    defaultMessage: "{percent}% translated",
    id: "Ai0k3rBmd9",
    description: "Under the name of a job in the jobs list on a phone",
  },
  words: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "2k/eYcJ13D",
    description: "Under the name of a job in the jobs list on a phone: its source words",
  },
  openComments: {
    defaultMessage: "{count, plural, one {# open comment} other {# open comments}}",
    id: "IBJBK5MDtB",
    description:
      "Under the name of a job in the jobs list on a phone: comments that are not resolved",
  },
});
