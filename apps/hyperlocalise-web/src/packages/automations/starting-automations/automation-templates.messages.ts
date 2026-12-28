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

export const automationTemplatesMessages = defineMessages({
  templatesTitle: {
    defaultMessage: "Templates",
    id: "ohikTQ4AKB",
    description: "Heading of the templates section on the new automation page",
  },
  templatesDescription: {
    defaultMessage:
      "Start from a localisation workflow or an agent template, then adjust it before you publish.",
    id: "RMuiI9ppvA",
    description:
      "Text under the heading of the templates section, which holds workflow and agent templates",
  },
  templatesAgentDescription: {
    defaultMessage: "Each template sets up an agent you can adjust before you save it.",
    id: "vgwbfpoEv8",
    description:
      "Text under the heading of the templates section when it holds only agent templates",
  },
  workflowTemplatesTab: {
    defaultMessage: "Workflows",
    id: "RpSOf2dapi",
    description:
      "Tab in the templates section listing the ready-made localisation workflow templates",
  },
  showAllTemplates: {
    defaultMessage: "Show {count, plural, one {# template} other {all # templates}}",
    id: "52TnZjca3I",
    description: "Button that shows every template in the selected category",
  },
  showFewerTemplates: {
    defaultMessage: "Show fewer",
    id: "UByj1+dqaB",
    description: "Button that collapses the template grid back to the first few",
  },
  categoryPopular: {
    defaultMessage: "Popular",
    id: "EJdAEUdkMf",
    description: "Template category filter tab for popular templates",
  },
  categorySourceContent: {
    defaultMessage: "Source Content",
    id: "DI7vTror/h",
    description: "Template category filter tab for source content templates",
  },
  categoryMarketing: {
    defaultMessage: "Marketing",
    id: "H/CmKBQumj",
    description: "Template category filter tab for marketing templates",
  },
  categoryTranslationDelivery: {
    defaultMessage: "Translation Delivery",
    id: "jCORO6tbhT",
    description: "Template category filter tab for translation delivery templates",
  },
  categoryQuality: {
    defaultMessage: "Quality",
    id: "QZITZRdJzR",
    description: "Template category filter tab for quality templates",
  },
  categoryRelease: {
    defaultMessage: "Release Readiness",
    id: "EvF3cGlK0a",
    description: "Template category filter tab for release readiness templates",
  },
});
