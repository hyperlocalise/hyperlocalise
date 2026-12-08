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

export const integrationSyncVisualMessages = defineMessages({
  importLabel: {
    defaultMessage: "Import",
    id: "G2TVjdH5Cf",
    description:
      "Label on the integration page hero animation for content moving from the connected tool into Hyperlocalise",
  },
  pushLabel: {
    defaultMessage: "Push approved",
    id: "SSioIhhAMc",
    description:
      "Label on the integration page hero animation for approved translations moving back to the connected tool",
  },
  localeCount: {
    defaultMessage: "{count, plural, one {# locale} other {# locales}}",
    id: "tapRQNsGYo",
    description: "Number of target locales in the integration page hero job panel",
  },
  pushedTo: {
    defaultMessage: "Pushed to {name}",
    id: "+qXz15tEvB",
    description:
      "Confirmation shown in the integration page hero animation after approved locales go back to the connected tool",
  },
  glossaryApplied: {
    defaultMessage: "Glossary and memory applied",
    id: "An2sfhwotu",
    description: "Footer note in the integration page hero job panel",
  },
});
