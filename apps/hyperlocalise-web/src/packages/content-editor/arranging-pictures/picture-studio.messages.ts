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

export const pictureStudioMessages = defineMessages({
  zoom: {
    defaultMessage: "Zoom",
    id: "QlyS8XNgBn",
    description: "Accessible name of the buttons that make a picture larger or smaller",
  },
  zoomIn: {
    defaultMessage: "Zoom in",
    id: "J6b81HAv41",
    description: "Accessible name of the button that makes a picture larger",
  },
  zoomOut: {
    defaultMessage: "Zoom out",
    id: "o1X2wOfikl",
    description: "Accessible name of the button that makes a picture smaller",
  },
  fit: {
    defaultMessage: "Fit",
    id: "Qt4G2L9nuT",
    description: "Between the zoom buttons, when the whole picture fits its place",
  },
  fitAt: {
    defaultMessage: "Fit the picture. Zoom is {zoom}",
    id: "8UfrCsa+8+",
    description: "Accessible name of the button that makes the whole picture fit its place again",
  },
  wide: {
    defaultMessage: "Wide view",
    id: "rlIYf5BtnC",
    description: "Button that gives a picture as much room as possible, with its panels floating",
  },
  onlyPicture: {
    defaultMessage: "Only the picture",
    id: "FLg0y8jSvS",
    description: "Button that hides everything around a picture",
  },
  showPanels: {
    defaultMessage: "Show panels",
    id: "T8yFa8pf38",
    description: "Button that shows the panels around a picture again",
  },
});
