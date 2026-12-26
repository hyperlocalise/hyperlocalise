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

export const referenceFilesPanelMessages = defineMessages({
  hint: {
    defaultMessage: "To read, not to translate.",
    id: "syDy9d3CtS",
    description:
      "Above the list of files in the editor's Reference files panel, such as a brief for the job",
  },
  back: {
    defaultMessage: "All reference files",
    id: "N7EN1eS+Jm",
    description: "Label of the button that goes from one open reference file back to the list",
  },
  opening: {
    defaultMessage: "Opening {name}",
    id: "+LfLGmQWa+",
    description: "For screen readers, while a reference file loads",
  },
  openFailed: {
    defaultMessage: "Couldn't open {name}.",
    id: "hDrU6YcFd8",
    description: "Error after a reference file did not load. A Try again button follows",
  },
  noPreview: {
    defaultMessage: "This kind of file can't be shown here. Download it to read it.",
    id: "6y1fsLMaVA",
    description: "In place of a reference file that has no viewer. A Download button follows",
  },
  downloadFile: {
    defaultMessage: "Download",
    id: "JCfiP06ET2",
    description: "Button that saves the open reference file to the person's computer",
  },
  cut: {
    defaultMessage: "Only the start is shown. Download the file to read all of it.",
    id: "sonuaN5bC6",
    description: "Above the text of a very long reference file",
  },
});
