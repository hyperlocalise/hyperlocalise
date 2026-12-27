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

export const uploadsSignMessages = defineMessages({
  uploading: {
    defaultMessage: "Uploading {count, plural, one {# file} other {# files}}",
    id: "/JZekdFyCt",
    description: "Title of the files that still upload after their page was left, in the header",
  },
  finishing: {
    defaultMessage: "Finishing",
    id: "Be4Xhgpk79",
    description: "In the header once every byte of an upload was sent and the server still works",
  },
  uploaded: {
    defaultMessage: "{count, plural, one {# file uploaded} other {# files uploaded}}",
    id: "UVXd3wXTLm",
    description: "In the header after an upload whose page was left went well",
  },
  failed: {
    defaultMessage: "Couldn't upload {count, plural, one {# file} other {# files}}",
    id: "9kSuzUfOva",
    description: "In the header after files of an upload whose page was left failed",
  },
  noReason: {
    defaultMessage: "Couldn't upload this file",
    id: "X3SlT/dbKo",
    description: "Under a file that failed to upload when the server gave no reason",
  },
  addAgain: {
    defaultMessage: "To try again, add the failed files on that page.",
    id: "OMCugllEdL",
    description: "Below files that failed to upload, above a link to the page to add them on",
  },
  openFiles: {
    defaultMessage: "Open Files",
    id: "k9TpnPA4pN",
    description: "Link to the project's Files page, where the upload was started",
  },
  openScreenshots: {
    defaultMessage: "Open Screenshots",
    id: "iNwCsdCyjZ",
    description: "Link to the project's Screenshots page, where the upload was started",
  },
  clear: {
    defaultMessage: "Clear",
    id: "AV3gNgA7ft",
    description: "Button that takes an upload that ended out of the header",
  },
});
