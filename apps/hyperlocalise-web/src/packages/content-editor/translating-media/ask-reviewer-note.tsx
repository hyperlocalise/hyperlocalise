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
import { FormattedMessage } from "react-intl";

import { LockedNote } from "@/components/ui/locked";

import { translatingMediaMessages } from "./media.messages";

/** Says that an approved file can only be changed by someone who can approve in its language. */
export function AskReviewerNote() {
  return (
    <LockedNote kind="viewOnly">
      <FormattedMessage {...translatingMediaMessages.askReviewer} />
    </LockedNote>
  );
}
