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
import type { IntlShape } from "react-intl";

import { taskOverlapErrorMessages } from "./task-overlap-error.messages";

/** The web app's STRINGS_IN_ACTIVE_TASK_CODE (task-overlap.ts, which is server-only). */
const STRINGS_IN_ACTIVE_TASK_CODE = "strings_in_active_task";

/**
 * The text to show when making a task, or adding strings to one, failed: the translated clash
 * message for `strings_in_active_task`, else the server's message.
 */
export function taskCreateErrorMessage(
  intl: IntlShape,
  code: string | null | undefined,
  message: string,
): string {
  return code === STRINGS_IN_ACTIVE_TASK_CODE
    ? intl.formatMessage(taskOverlapErrorMessages.stringsInActiveTask)
    : message;
}
