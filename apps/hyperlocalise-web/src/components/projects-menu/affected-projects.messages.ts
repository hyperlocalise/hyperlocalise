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

export const affectedProjectsMessages = defineMessages({
  failed: {
    defaultMessage: "The projects that use it didn't load",
    id: "08hUINWaJb",
    description:
      "Error in the dialog that asks before a translation memory or glossary is deleted. It cannot be deleted until its projects are shown",
  },
  loading: {
    defaultMessage: "Loading the projects that use it",
    id: "MzFg1cRg34",
    description:
      "Screen reader label while the dialog that asks before a translation memory or glossary is deleted loads its projects",
  },
});
