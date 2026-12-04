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

export const jobOpenQueriesNoticeMessages = defineMessages({
  title: {
    defaultMessage:
      "{count, plural, one {# open query} other {# open queries}} on this task's languages",
    id: "YHT7TsRjgp",
    description: "Job page notice title: how many queries are still open for the job's languages",
  },
  description: {
    defaultMessage:
      "Translators asked these for {locales}. Answer them before the task is finished so the translation uses the answers.",
    id: "Y8o8hfWc7f",
    description:
      "Job page notice body explaining why open queries matter. {locales} is a list of language codes",
  },
  viewQueries: {
    defaultMessage: "View queries",
    id: "gQhzG+7BaI",
    description: "Link from the job page notice to the project's queries",
  },
});
