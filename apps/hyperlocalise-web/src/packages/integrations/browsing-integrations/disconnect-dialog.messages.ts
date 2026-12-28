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

export const connectionDisconnectDialogMessages = defineMessages({
  label: {
    defaultMessage: "Disconnect {name}",
    id: "kYzWp9FCSb",
    description:
      "Name for screen readers of the icon button that disconnects one connection in a list",
  },
  title: {
    defaultMessage: "Disconnect {name}?",
    id: "nSA3zmBE6L",
    description:
      "Question before a connection to another service is removed; name is the connection",
  },
  confirm: {
    defaultMessage: "Disconnect {service}",
    id: "zXAwqIaIZ9",
    description: "Button that removes a connection after the question; service is such as Figma",
  },
  failed: {
    defaultMessage: "Couldn't disconnect {name}",
    id: "pY8QGy5VM3",
    description: "Title of the failure in the question before a connection is removed",
  },
  tryAgain: {
    defaultMessage: "Check your internet connection and try again.",
    id: "9MvU2eHC5D",
    description: "Reason under a failed disconnect when the server gave none",
  },
});
