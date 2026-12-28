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

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { requestErrorReason } from "./request-error";
import { saveErrorAlertMessages as messages } from "./save-error-alert.messages";

/** Why a save failed. What was entered stays in the form. */
export function SaveErrorAlert({ error }: { error: Error }) {
  return (
    <Alert variant="destructive" announce="urgent">
      <AlertTitle>
        <FormattedMessage {...messages.saveFailedTitle} />
      </AlertTitle>
      <AlertDescription>
        {requestErrorReason(error) ?? <FormattedMessage {...messages.saveFailed} />}
      </AlertDescription>
    </Alert>
  );
}
