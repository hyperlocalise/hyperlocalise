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

export const memoryTargetLocalesFieldMessages = defineMessages({
  label: {
    defaultMessage: "Target locales",
    id: "BzRRtnklRQ",
    description: "Label of the target languages of a translation memory",
  },
  placeholder: {
    defaultMessage: "Add a locale",
    id: "p+XmAVYFdD",
    description: "Placeholder of the field that adds target languages to a translation memory",
  },
  noMatches: {
    defaultMessage: "No matching locales",
    id: "USxb8dghHF",
    description:
      "Shown when no language matches what was typed in the target languages of a translation memory",
  },
  remove: {
    defaultMessage: "Remove {locale}",
    id: "YlpLPPMwRT",
    description:
      "Accessible label of the button that takes a target language off a translation memory",
  },
});
