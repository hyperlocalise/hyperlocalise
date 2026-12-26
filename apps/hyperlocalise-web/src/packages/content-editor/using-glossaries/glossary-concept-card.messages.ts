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

export const glossaryConceptCardMessages = defineMessages({
  copyGlossaryTerm: {
    defaultMessage: "Copy",
    id: "Rw5WXF50Q2",
    description: "Button to copy an approved glossary target term to the clipboard",
  },
  glossaryTermCopied: {
    defaultMessage: "Copied",
    id: "K+AvrhTOJl",
    description: "Button label after a glossary target term was copied to the clipboard",
  },
  glossaryTermCopyFailed: {
    defaultMessage: "Copy failed",
    id: "Ya0t4KyDVG",
    description: "Button label when copying a glossary target term fails",
  },
  glossaryPreferred: {
    defaultMessage: "Preferred",
    id: "h1gQeaJchd",
    description: "Status badge for a preferred glossary term",
  },
  glossaryNotRecommended: {
    defaultMessage: "Not recommended",
    id: "Q/u6jDht8H",
    description: "Status badge for a discouraged glossary term",
  },
  glossaryAdmitted: {
    defaultMessage: "Admitted",
    id: "T03AFW0QvU",
    description: "Status badge for an admitted glossary term",
  },
  glossaryDraft: {
    defaultMessage: "Draft",
    id: "8bfW3Jqg2b",
    description: "Status badge for a draft glossary term",
  },
  glossaryObsolete: {
    defaultMessage: "Obsolete",
    id: "+pwP0Po+Io",
    description: "Status badge for an obsolete glossary term",
  },
  glossaryUntranslatable: {
    defaultMessage: "Untranslatable",
    id: "IKexpxBOZ5",
    description: "Status badge for a glossary concept marked as untranslatable",
  },
  glossaryNote: {
    defaultMessage: "Note",
    id: "IMrWlYRD57",
    description:
      "Label above the note of a glossary concept or term, shown beside the string being translated",
  },
  openGlossary: {
    defaultMessage: "Open glossary",
    id: "oa7ed0lrAe",
    description: "Link to the in-app glossary detail page from glossary guidance",
  },
  openConcept: {
    defaultMessage: "Open concept",
    id: "6Lm9EGksM9",
    description: "Link to the in-app glossary concept detail page from glossary guidance",
  },
});
