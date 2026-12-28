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

import { RejectReason, type Rejected } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import type { RejectedEdit } from "@/lib/harmonia/replica";

import { contentEditorRejectionMessages as messages } from "./content-editor-rejection.messages";

/** Edits to a query, which are not about a string. */
const QUERY_EDITS: readonly (string | undefined)[] = [
  "addQueryReply",
  "updateQuery",
  "setQueryValue",
];

/** Why the server refused an edit that is kept. */
export function refusedEditMessage(intl: IntlShape, { mutation, rejection }: RejectedEdit) {
  return QUERY_EDITS.includes(mutation.intent.case) && rejection.message
    ? intl.formatMessage(messages.refusedBecause, { reason: rejection.message })
    : rejectionMessage(intl, rejection);
}

/** Why the server refused an edit, for the person who made it. */
export function rejectionMessage(intl: IntlShape, rejection: Rejected): string {
  switch (rejection.reason) {
    case RejectReason.CONFLICT:
      return intl.formatMessage(messages.conflict);
    case RejectReason.SOURCE_CHANGED:
      return intl.formatMessage(messages.sourceChanged);
    case RejectReason.LOCKED:
      return intl.formatMessage(messages.locked);
    case RejectReason.NOT_FOUND:
      return intl.formatMessage(messages.deleted);
    case RejectReason.PERMISSION_DENIED:
      return intl.formatMessage(messages.notAllowed);
    default:
      // The failed check, or the rule it broke, in the server's words.
      return rejection.message
        ? intl.formatMessage(messages.refusedBecause, { reason: rejection.message })
        : intl.formatMessage(messages.refused);
  }
}
