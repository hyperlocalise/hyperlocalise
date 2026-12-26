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
import { defineMessages, type MessageDescriptor } from "react-intl";

import type { ProjectIconColor } from "./project-icon";

export const projectIconPickerMessages = defineMessages({
  triggerLabel: {
    defaultMessage: "Change project icon",
    id: "21x+AbdGxM",
    description: "Accessible label for the button that opens the project icon picker",
  },
  iconsTab: {
    defaultMessage: "Icons",
    id: "4Vx4gmiAzD",
    description: "Project icon picker tab that lists icons",
  },
  emojisTab: {
    defaultMessage: "Emojis",
    id: "qEXg2zxnSt",
    description: "Project icon picker tab that lists emojis",
  },
  colorsLabel: {
    defaultMessage: "Icon color",
    id: "CR73aFky7A",
    description: "Accessible label for the row of color swatches in the project icon picker",
  },
  searchIcons: {
    defaultMessage: "Search icons…",
    id: "tSE0YNWyyq",
    description: "Placeholder for the search field on the icons tab of the project icon picker",
  },
  searchEmojis: {
    defaultMessage: "Search emojis…",
    id: "TEQiTvdaMq",
    description: "Placeholder for the search field on the emojis tab of the project icon picker",
  },
  noResults: {
    defaultMessage: "Nothing matches “{query}”",
    id: "yYZqWCJgZt",
    description: "Shown in the project icon picker when the search finds nothing",
  },
  useDefault: {
    defaultMessage: "Reset to default",
    id: "FVqOJDmnEa",
    description:
      "Button in the project icon picker that removes the chosen icon so the project shows its automatic one again",
  },
  categoryWork: {
    defaultMessage: "Work",
    id: "bCoLm0rU1a",
    description:
      "Project icon picker category heading, for icons such as a bookmark, a bug and a clock",
  },
  categorySmileysPeople: {
    defaultMessage: "Smileys & People",
    id: "5+FRGWB2Im",
    description: "Project icon picker category heading",
  },
  categoryAnimalsNature: {
    defaultMessage: "Animals & Nature",
    id: "BZ/ksJO6pq",
    description: "Project icon picker category heading",
  },
  categoryFoodDrink: {
    defaultMessage: "Food & Drink",
    id: "lr18cFKv/o",
    description: "Project icon picker category heading",
  },
  categoryActivity: {
    defaultMessage: "Activity",
    id: "Ae23Wkj0sn",
    description: "Project icon picker category heading",
  },
  categoryTravelPlaces: {
    defaultMessage: "Travel & Places",
    id: "QgmPTjFvfK",
    description: "Project icon picker category heading",
  },
  categoryObjects: {
    defaultMessage: "Objects",
    id: "MFGOpEQQzt",
    description: "Project icon picker category heading",
  },
  categorySymbols: {
    defaultMessage: "Symbols",
    id: "Hpg6pInJpR",
    description: "Project icon picker category heading",
  },
  colorRose: {
    defaultMessage: "Rose",
    id: "nQBffM9w0S",
    description: "Name of a pastel pink-red color for project icons",
  },
  colorPeach: {
    defaultMessage: "Peach",
    id: "Qc/9BVCKjZ",
    description: "Name of a pastel orange color for project icons",
  },
  colorButter: {
    defaultMessage: "Butter",
    id: "v3XiHz+qld",
    description: "Name of a pastel yellow color for project icons",
  },
  colorMint: {
    defaultMessage: "Mint",
    id: "cuQXt1v+SI",
    description: "Name of a pastel green color for project icons",
  },
  colorSage: {
    defaultMessage: "Sage",
    id: "7xsaihN6pq",
    description: "Name of a pastel olive green color for project icons",
  },
  colorSky: {
    defaultMessage: "Sky",
    id: "72MWl4mnCZ",
    description: "Name of a pastel light blue color for project icons",
  },
  colorPeriwinkle: {
    defaultMessage: "Periwinkle",
    id: "UCtvfhcVsh",
    description: "Name of a pastel blue-violet color for project icons",
  },
  colorLavender: {
    defaultMessage: "Lavender",
    id: "ZB29dkPd3K",
    description: "Name of a pastel purple color for project icons",
  },
  colorBlush: {
    defaultMessage: "Blush",
    id: "BLCRCaKX+g",
    description: "Name of a pastel pink color for project icons",
  },
  colorStone: {
    defaultMessage: "Stone",
    id: "S3K61/UB4B",
    description: "Name of a pastel warm gray color for project icons",
  },
});

export const PROJECT_ICON_COLOR_MESSAGES: Record<ProjectIconColor, MessageDescriptor> = {
  rose: projectIconPickerMessages.colorRose,
  peach: projectIconPickerMessages.colorPeach,
  butter: projectIconPickerMessages.colorButter,
  mint: projectIconPickerMessages.colorMint,
  sage: projectIconPickerMessages.colorSage,
  sky: projectIconPickerMessages.colorSky,
  periwinkle: projectIconPickerMessages.colorPeriwinkle,
  lavender: projectIconPickerMessages.colorLavender,
  blush: projectIconPickerMessages.colorBlush,
  stone: projectIconPickerMessages.colorStone,
};
