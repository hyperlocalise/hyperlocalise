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

export const packSelectMessages = defineMessages({
  variantOtaNone: {
    defaultMessage: "None",
    id: "fpxDVs2F1Y",
    description: "Option to leave a Hyperlab variant unbound from a CDN distribution",
  },
  variantOtaTitle: {
    defaultMessage: "String distribution",
    id: "dnMi8xOjl4",
    description: "Heading for the OTA distribution bound to a Hyperlab variant",
  },
  variantOtaEmpty: {
    defaultMessage: "No CDN distributions in this workspace yet. Create one on a native project.",
    id: "MlwSNmFoXs",
    description: "Empty state when Hyperlab has no OTA distributions to bind",
  },
});
