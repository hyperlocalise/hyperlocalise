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

export const projectFileCatValidationMessages = defineMessages({
  requestFailed: {
    defaultMessage: "String validation request failed.",
    id: "YScKYt/AST",
    description: "Error when the CAT segment validation network request fails",
  },
  invalidJson: {
    defaultMessage: "String validation returned invalid JSON.",
    id: "flAPtGMirv",
    description: "Error when the CAT segment validation response body is not valid JSON",
  },
  invalidResponse: {
    defaultMessage: "String validation returned an invalid response.",
    id: "652D4zUolb",
    description: "Error when the CAT segment validation response fails schema validation",
  },
});
