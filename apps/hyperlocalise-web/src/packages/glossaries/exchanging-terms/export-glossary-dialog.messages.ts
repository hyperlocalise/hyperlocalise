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

export const exportGlossaryDialogMessages = defineMessages({
  exportGlossaryTitle: {
    defaultMessage: "Export glossary",
    id: "IdZ/OCkOGH",
    description: "Title of the glossary export dialog",
  },
  exportGlossaryDescription: {
    defaultMessage: "Choose a format and whether to export everything or just the current filters.",
    id: "A/akVJbrwZ",
    description: "Description of the glossary export dialog",
  },
  exportFormatLabel: {
    defaultMessage: "Format",
    id: "MOiNP4mQEn",
    description: "Label for the export format picker",
  },
  exportScopeLabel: {
    defaultMessage: "Content",
    id: "sT0h9owCog",
    description: "Label for the export scope picker",
  },
  exportScopeComplete: {
    defaultMessage: "Complete glossary",
    id: "GQ4/nfQnyH",
    description: "Option to export the complete glossary",
  },
  exportScopeFiltered: {
    defaultMessage: "Current filters",
    id: "9ks0sE9gB3",
    description: "Option to export the filtered glossary",
  },
  exportFilteredHint: {
    defaultMessage: "Apply a search or filter above to enable filtered export.",
    id: "d8sLFKKZce",
    description: "Hint when filtered export is unavailable",
  },
  exportFilteredSummary: {
    defaultMessage: "Exports concepts matching the current search and filters.",
    id: "JwEz/zOZWk",
    description: "Summary for the filtered export scope",
  },
  exportStart: {
    defaultMessage: "Export",
    id: "aLgr7cq8Pf",
    description: "Confirm button in the export dialog",
  },
  cancelEdit: {
    defaultMessage: "Cancel edit",
    id: "eV8dpp9Cb+",
    description: "Button to cancel editing a glossary term",
  },
});
