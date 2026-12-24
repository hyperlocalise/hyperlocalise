"use client";

import { defineMessages } from "react-intl";

export const contentEditorMqmErrorSectionMessages = defineMessages({
  heading: {
    defaultMessage: "Quality review",
    description: "Content editor: heading of the section where a reviewer marks MQM errors",
    id: "Zv0jr9nrPB",
  },
  hint: {
    defaultMessage: "Mark an error the checks missed. It counts in the latest scan's score.",
    description:
      "Content editor: explains that an MQM error marked on a string counts in the latest QA scan's score",
    id: "trdOLZ16sx",
  },
  scanNotFound: {
    defaultMessage: "Run a QA scan of the whole project before marking errors.",
    description: "Content editor: marking an MQM error failed because the project has no QA scan",
    id: "UoFzmQt+xd",
  },
  scanNotScored: {
    defaultMessage: "The latest QA scan has no score. Turn on Score scans and run a new scan.",
    description:
      "Content editor: marking an MQM error failed because the latest QA scan was not scored",
    id: "HS0HYJHKvE",
  },
  segmentNotScanned: {
    defaultMessage:
      "The latest QA scan did not check this translation. Run a new scan, then try again.",
    description:
      "Content editor: marking an MQM error failed because the translation is newer than the latest QA scan",
    id: "XKtguFBAXd",
  },
  failed: {
    defaultMessage: "Couldn't add the error",
    id: "sSkfYsAcLC",
    description:
      "Content editor: under the form for marking an MQM error, when it was not added. The reason follows",
  },
});
