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

export const notionSettingsMessages = defineMessages({
  sources: {
    defaultMessage: "Pages and databases to translate",
    id: "uFXoD95qsk",
    description: "Label of the list of chosen pages in the Notion settings of an automation",
  },
  none: {
    defaultMessage: "Nothing chosen yet.",
    id: "A0oUHkN42G",
    description:
      "Shown while no Notion page or database is chosen in the settings of an automation",
  },
  database: {
    defaultMessage: "Database",
    id: "G4W5oYm3n4",
    description: "Label on a chosen Notion database, beside chosen pages that have no label",
  },
  remove: {
    defaultMessage: "Remove {title}",
    id: "V2vescYllh",
    description:
      "Screen reader name of the button that takes a page or database off the list. {title} is its name",
  },
  choose: {
    defaultMessage: "Choose pages or databases",
    id: "9MXRxsS0km",
    description: "Button that opens the dialog to choose what to translate from Notion",
  },
  dialogTitle: {
    defaultMessage: "Choose what to translate",
    id: "rQbrxgryCr",
    description: "Title of the dialog to choose Notion pages and databases",
  },
  dialogDescription: {
    defaultMessage: "Choose the Notion pages and databases that this automation translates.",
    id: "l+lT3YAyfV",
    description: "Description of the dialog to choose Notion pages and databases",
  },
  kind: {
    defaultMessage: "Show",
    id: "kMXTKOIhve",
    description: "Accessible name of the switch between Notion pages and databases",
  },
  pages: {
    defaultMessage: "Pages",
    id: "rcLA26GlTT",
    description: "Option that lists Notion pages to choose from",
  },
  databases: {
    defaultMessage: "Databases",
    id: "4bza9galWp",
    description: "Option that lists Notion databases to choose from",
  },
  chosen: {
    defaultMessage: "{count, plural, =0 {Nothing chosen} one {# chosen} other {# chosen}}",
    id: "XnDIt7Tc0k",
    description: "How many Notion pages and databases are chosen, beside the buttons of the dialog",
  },
  tooMany: {
    defaultMessage:
      "Choose up to {max, number} pages and databases. To translate more, choose a page that holds them and include the pages inside it.",
    id: "Nx9Eudud9k",
    description: "Shown when too many Notion pages and databases are chosen",
  },
  submit: {
    defaultMessage: "Save selection",
    id: "Ptp7EBGaT7",
    description: "Button that keeps the chosen Notion pages and databases",
  },
  includeSubpages: {
    defaultMessage: "Translate the pages inside them too",
    id: "sNL72Rehgs",
    description: "Checkbox in the Notion settings of an automation",
  },
  includeSubpagesHint: {
    defaultMessage:
      "Pages that are added later are found on the next import. Each row of a chosen database is always translated.",
    id: "uMcJvaPSSx",
    description: "Help text of the checkbox that adds the pages inside the chosen ones",
  },
  overwrite: {
    defaultMessage: "Replace translated pages that were changed in Notion",
    id: "P4cDWaBsRH",
    description: "Checkbox in the Notion settings of an automation",
  },
  overwriteHint: {
    defaultMessage:
      "When off, a push skips a translated page that someone edited since the last push.",
    id: "6r8wo9jRV4",
    description: "Help text of the checkbox that lets a push replace changed pages",
  },
  subpages: {
    defaultMessage: "Subpages",
    id: "Q4rBqgZ3MK",
    description: "Names the checkbox that also translates the pages inside the chosen Notion pages",
  },
  result: {
    defaultMessage:
      "Your own pages are never changed. Each translation is a page of its own: inside the page it translates, or a new row in the same database.",
    id: "6zk000le/g",
    description: "Says where translations go in Notion, in the settings of an automation",
  },
  account: {
    defaultMessage: "Runs use the Notion account of the person who last saved this automation.",
    id: "XR4zh4PuD2",
    description: "Says whose access is used, in the Notion settings of an automation",
  },
});
