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

export const workspaceSetupLayoutMessages = defineMessages({
  logoAlt: {
    defaultMessage: "Hyperlocalise logo",
    id: "VBXublWSxS",
    description: "Alt text for the logo at the top of the workspace setup screens",
  },
  brandName: {
    defaultMessage: "Hyperlocalise",
    id: "6Mrct2Wkhu",
    description: "Product name next to the logo at the top of the workspace setup screens",
  },
  progressLabel: {
    defaultMessage: "Setup progress",
    id: "JmrPk7AVfM",
    description: "Accessible label for the step progress bar on the workspace setup screens",
  },
  stepOf: {
    defaultMessage: "Step {current} of {total}",
    id: "Bh2rbtTqw4",
    description: "Progress text on the workspace setup screens, for example Step 2 of 4",
  },
  stepOfOptional: {
    defaultMessage: "Step {current} of {total} · Optional",
    id: "GkstGp4m+Z",
    description: "Progress text on a workspace setup step that can be skipped",
  },
  signedInAs: {
    defaultMessage: "Signed in as {name}",
    id: "UPLyJumoCo",
    description: "Footer of the workspace setup screens naming the signed-in person",
  },
  needHelp: {
    defaultMessage: "Need help? <link>Talk to us</link>",
    id: "wtBJzP7jFc",
    description: "Footer of the workspace setup screens with a link to contact the team",
  },
  sceneCaption: {
    defaultMessage: "Your workspace, so far",
    id: "xhWzGp+Yis",
    description: "Caption over the illustration beside the workspace setup steps",
  },
});
