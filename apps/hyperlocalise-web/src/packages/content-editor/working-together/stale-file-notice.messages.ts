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

export const contentEditorStaleFileNoticeMessages = defineMessages({
  fileChanged: {
    defaultMessage:
      "This file changed after you opened it, so your version was not saved. Your edits are still here. Which version do you want?",
    id: "gZnMrIsczF",
    description:
      "In File view, after a save was refused because a newer version of the whole file was saved",
  },
  paragraphsChanged: {
    defaultMessage:
      "{count, plural, one {# paragraph you edited was changed by someone else, so your text there was not saved.} other {# paragraphs you edited were changed by someone else, so your text there was not saved.}} Your other edits were saved. Which text do you want?",
    id: "VdWrQdcJLp",
    description:
      "In File view, after a document save was refused for the paragraphs someone else changed too",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload the file",
    id: "C0MonGFPO5",
    description:
      "Under the header of an open file, when an upload was not saved. The reason follows",
  },
  uploadRefused: {
    defaultMessage:
      "This file changed after you opened it. Check the new version, then upload again.",
    id: "eVbqWfCTMx",
    description:
      "Toast when an uploaded translated file was refused because a newer version was saved",
  },
  imageEditRefused: {
    defaultMessage:
      "This image changed while you were editing it, so your edit was not saved. Check the new version, then edit again.",
    id: "bV9vPQSozH",
    description:
      "Error on a translated image when an AI edit was refused because a newer image was saved",
  },
  downloadTheirs: {
    defaultMessage: "Download theirs",
    id: "2CuXxy/zzE",
    description: "Link that downloads the version of the file someone else saved, to compare it",
  },
});
