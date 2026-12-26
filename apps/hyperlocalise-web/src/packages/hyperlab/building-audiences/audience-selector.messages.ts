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

export const audienceSelectorMessages = defineMessages({
  audienceEveryone: {
    defaultMessage: "Everyone",
    id: "DXZGjGAKdK",
    description: "Audience selector option for no audience",
  },
  editAudience: {
    defaultMessage: "Edit audience",
    id: "dxFuzry7hR",
    description: "Link to edit the selected audience",
  },
  audienceOptional: {
    defaultMessage: "Audience",
    id: "Q3VYIeO77d",
    description: "Label for an optional audience selector",
  },
  viewAudience: {
    defaultMessage: "View audience",
    id: "yH4TlcNXMB",
    description: "Link to the chosen audience of an experiment, for people who can't change it",
  },
});
