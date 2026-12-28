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

export const jobFilesMessages = defineMessages({
  heading: {
    defaultMessage: "Files in this job",
    id: "Sfa7IfkkuL",
    description: "Heading over the files that the chosen strings of a job are in",
  },
  strings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "G+kS6Ywt6l",
    description: "How many strings of a file are in the job",
  },
  showAll: {
    defaultMessage: "{count, plural, one {Show # file} other {Show all # files}}",
    id: "IGtPtUjuW9",
    description: "Button under a long list of the files in a job",
  },
});
