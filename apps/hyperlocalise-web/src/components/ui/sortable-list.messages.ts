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

export const sortableListMessages = defineMessages({
  handle: {
    defaultMessage: "Move {name}, {position, number} of {total, number}",
    id: "JMl2m2Dj28",
    description:
      "Name of the button at the start of a row that people drag, press or tap to change the order of a list",
  },
  handleHint: {
    defaultMessage: "Drag to move, or press for more ways",
    id: "EbcX2dHlpF",
    description:
      "Tooltip on the button at the start of a row that people drag to change the order of a list",
  },
  menu: {
    defaultMessage: "Move {name}",
    id: "kN7INebNl+",
    description: "Name of the menu that moves a row in a list",
  },
  up: {
    defaultMessage: "Move up",
    id: "1E9N5MTraZ",
    description: "Menu item that moves a row one place up in its list",
  },
  down: {
    defaultMessage: "Move down",
    id: "Hys/xQzznd",
    description: "Menu item that moves a row one place down in its list",
  },
  top: {
    defaultMessage: "Move to top",
    id: "5uO1N32i2x",
    description: "Menu item that makes a row the first in its list",
  },
  bottom: {
    defaultMessage: "Move to bottom",
    id: "+V//KVrYJw",
    description: "Menu item that makes a row the last in its list",
  },
  upNamed: {
    defaultMessage: "Move {name} up",
    id: "W2nazHoOrr",
    description: "Name of the arrow button that moves a row one place up in its list",
  },
  downNamed: {
    defaultMessage: "Move {name} down",
    id: "/uXb1bEev0",
    description: "Name of the arrow button that moves a row one place down in its list",
  },
  pickedUp: {
    defaultMessage: "Picked up {name}, {position, number} of {total, number}",
    id: "Hl3tBYxQqX",
    description: "Read by screen readers when a drag of a row starts",
  },
  movedTo: {
    defaultMessage: "{name}, {position, number} of {total, number}",
    id: "QGwoKvSLZL",
    description: "Read by screen readers after a row moved to another place in its list",
  },
  putBack: {
    defaultMessage: "{name} is back at {position, number} of {total, number}",
    id: "ao1xserYJn",
    description: "Read by screen readers when a drag was given up and the row went back",
  },
});
