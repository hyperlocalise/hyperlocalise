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

export const experimentPageMessages = defineMessages({
  unsavedChanges: {
    defaultMessage: "Unsaved changes",
    id: "C1osco57de",
    description: "Hint that a Hyperlab form has unsaved edits",
  },
  experimentsTitle: {
    defaultMessage: "Experiments",
    id: "eJvMGD1rKZ",
    description: "Experiments list page title",
  },
  variantsTitle: {
    defaultMessage: "Versions",
    id: "rUU/UrqSO1",
    description: "Heading for the variants list on an experiment",
  },
  noVariants: {
    defaultMessage: "Add at least one version, then attach the site changes it should show.",
    id: "r0tLUePFNr",
    description: "Empty state inside an experiment with no variants",
  },
  issuesRunning: {
    defaultMessage: "This experiment needs attention",
    id: "224WoaDA+t",
    description: "Heading above problems of an experiment that is running",
  },
  tabVariants: {
    defaultMessage: "Versions",
    id: "i2xc0Pz1oT",
    description: "Tab on an experiment",
  },
  tabTraffic: {
    defaultMessage: "Audience and traffic",
    id: "zF1D1Ldog0",
    description: "Tab on an experiment",
  },
  tabActivity: {
    defaultMessage: "Activity",
    id: "gm9PzYlolY",
    description: "Tab on an experiment",
  },
  archivedNotice: {
    defaultMessage: "Restore this experiment to change it.",
    id: "dcHMC1eJLs",
    description: "Follows 'Archived.' under the title of an archived experiment",
  },
  archivedNoticeTitle: {
    defaultMessage: "Archived.",
    id: "Vxt/VeGzHY",
    description:
      "Bold start of the line under the title of an archived experiment, which can't be changed",
  },
  readOnlyNotice: {
    defaultMessage: "Ask an admin or localization manager to change this experiment.",
    id: "oBCq+KypJw",
    description:
      "Follows 'View only.' under the title of an experiment, for members who can't edit it",
  },
  discardChanges: {
    defaultMessage: "Discard",
    id: "LgBOLTsJff",
    description: "Button that drops unsaved edits",
  },
});
