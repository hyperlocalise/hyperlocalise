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

export const imageLightboxMessages = defineMessages({
  close: {
    defaultMessage: "Close",
    id: "KRRKR3H/tH",
    description: "Accessible label for closing the image lightbox",
  },
  zoomIn: {
    defaultMessage: "Zoom in",
    id: "NERy9XM6Cd",
    description: "Accessible label for zooming in within the image lightbox",
  },
  zoomOut: {
    defaultMessage: "Zoom out",
    id: "mSR1oODTzi",
    description: "Accessible label for zooming out within the image lightbox",
  },
  resetZoom: {
    defaultMessage: "Reset zoom",
    id: "kIG+JJHbzJ",
    description: "Accessible label for resetting zoom and pan in the image lightbox",
  },
  zoomLevel: {
    defaultMessage: "{percent}%",
    id: "xbAzhdR+Tu",
    description: "Current zoom percentage shown in the image lightbox toolbar",
  },
  editLayer: {
    defaultMessage: "Screenshot. Drag to draw a box, or drop a string onto it. Hold Space to pan.",
    id: "eiMpDK7oq5",
    description: "Accessible label for the screenshot area in tagging mode",
  },
  editLayerReadOnly: {
    defaultMessage: "Screenshot with its tagged strings",
    id: "SsZcubKg7j",
    description: "Accessible label for the screenshot area when tags cannot be changed",
  },
  numberedMarkerLabel: {
    defaultMessage: "Box {number, number} for {label}",
    id: "ToUy78xq2Q",
    description: "Accessible label for a numbered box drawn over an image, naming what it marks",
  },
  markerLabel: {
    defaultMessage: "Box for {label}",
    id: "X4yKD9iGKy",
    description: "Accessible label for a box on a screenshot; label is the string's key",
  },
  draftMarker: {
    defaultMessage: "New box, waiting for a string",
    id: "gFYYAQAEwA",
    description: "Accessible label for a box just drawn on a screenshot",
  },
  openPreview: {
    defaultMessage: "Open screenshot preview",
    id: "ODRuwyxRYT",
    description: "Accessible label for opening a screenshot in the lightbox",
  },
});
