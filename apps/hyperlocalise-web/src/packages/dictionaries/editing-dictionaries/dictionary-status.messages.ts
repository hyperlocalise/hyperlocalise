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

export const dictionaryStatusMessages = defineMessages({
  active: {
    defaultMessage: "Active",
    id: "/mJ+ZFjRw6",
    description: "Dictionary status: spellcheck uses it in assigned projects",
  },
  draft: {
    defaultMessage: "Draft",
    id: "gb8lCCtksK",
    description: "Dictionary status: words can be edited without affecting projects",
  },
  archived: {
    defaultMessage: "Archived",
    id: "KQJvK/3/hy",
    description: "Dictionary status: read-only and off in every project",
  },
  activeDescription: {
    defaultMessage: "Spellcheck uses it in assigned projects.",
    id: "Xo/h9KOBmO",
    description: "Explains the Active dictionary status in the status menu",
  },
  draftDescription: {
    defaultMessage: "Edit words without affecting projects.",
    id: "2nSuQTNiYp",
    description: "Explains the Draft dictionary status in the status menu",
  },
  archivedDescription: {
    defaultMessage: "Read-only and off in every project. Restore anytime.",
    id: "mgHuzCqrjr",
    description: "Explains the Archived dictionary status in the status menu",
  },
  draftTooltip: {
    defaultMessage:
      "Not used by spellcheck yet. Activate it to accept these words in assigned projects.",
    id: "RyYtzzZtJg",
    description: "Tooltip on a Draft status badge in the dictionaries list",
  },
  archivedTooltip: {
    defaultMessage: "Not used by spellcheck. Restore it to edit its words again.",
    id: "7Nl1dLha5v",
    description: "Tooltip on an Archived status badge in the dictionaries list",
  },
  changeStatus: {
    defaultMessage: "Status: {status}. Change status",
    id: "Xg0tEzaenp",
    description: "Accessible label of the dictionary status menu button",
  },
  current: {
    defaultMessage: "Current status",
    id: "Vfr8/ALTCk",
    description: "Accessible label of the check mark on the dictionary's current status",
  },
  draftBannerTitle: {
    defaultMessage: "This dictionary is a draft. Projects won't use it until you activate it.",
    id: "bZK8eHCn2b",
    description: "Banner title on a draft dictionary",
  },
  draftBannerProjects: {
    defaultMessage:
      "{projects} keep flagging {count, plural, one {this word} other {these # words}} until then.",
    id: "FfaFHTIrTL",
    description: "Banner detail on a draft dictionary that is assigned to projects",
  },
  draftBannerNoProjects: {
    defaultMessage: "Spellcheck ignores it until it's active and assigned to a project.",
    id: "8EV7lNSTDF",
    description: "Banner detail on a draft dictionary that is not assigned to any project",
  },
  archivedBannerTitle: {
    defaultMessage: "This dictionary is archived. It's read-only and off in every project.",
    id: "5de8Ig7/Oy",
    description: "Banner title on an archived dictionary",
  },
  archivedBannerDescription: {
    defaultMessage: "Restore it to edit its words or use it in projects again.",
    id: "PbzHVaF6Tb",
    description: "Banner detail on an archived dictionary",
  },
  activate: {
    defaultMessage: "Activate",
    id: "9oa0BkV+3V",
    description: "Button that makes a draft dictionary active",
  },
  restore: {
    defaultMessage: "Restore",
    id: "njZUphIUc0",
    description: "Button that makes an archived dictionary active again",
  },
});
